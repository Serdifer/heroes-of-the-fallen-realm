import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { createGameServer } from '../../server/index.mjs';

let server;
let url;
const sockets = [];

before(async () => {
  server = createGameServer();
  server.httpServer.listen(0, '127.0.0.1');
  await once(server.httpServer, 'listening');
  url = `http://127.0.0.1:${server.httpServer.address().port}`;
});

after(async () => {
  for (const s of sockets) s.disconnect();
  await new Promise((resolve) => server.io.close(resolve));
});

async function client(roomCode, extra = {}) {
  const socket = connect(url, { transports: ['websocket'], forceNew: true });
  sockets.push(socket);
  await once(socket, 'connect');
  socket.emit('room:join', { roomCode, heroId: 'shadow_hunter', levelIndex: 0, ...extra });
  const [joined] = await once(socket, 'room:joined');
  return { socket, joined };
}

const nextEvent = (socket, name, predicate = () => true) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${name}`)), 2000);
    const handler = (payload) => {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(name, handler);
      resolve(payload);
    };
    socket.on(name, handler);
  });

test('health endpoint reports room count', async () => {
  const res = await fetch(`${url}/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal((await res.json()).ok, true);
});

test('static handler blocks traversal and non-GET methods', async () => {
  assert.equal((await fetch(`${url}/..%2f..%2fpackage.json`)).status, 403);
  assert.equal((await fetch(`${url}/missing.png`)).status, 404);
  assert.equal((await fetch(`${url}/`, { method: 'POST' })).status, 405);
});

test('two players share a room, relay state and change Act', async () => {
  const a = await client('TEST1', { levelIndex: 3 });
  const b = await client('test1', { heroId: 'stone_guardian' });
  assert.equal(b.joined.levelIndex, 3);
  assert.equal(b.joined.slot, 2);

  const statePromise = nextEvent(a.socket, 'player:state');
  b.socket.emit('player:state', { x: 321, y: 123, hp: 50, maxHp: 100, tex: 'stone_guardian', frame: 2 });
  const state = await statePromise;
  assert.equal(state.id, b.socket.id);
  assert.equal(state.x, 321);
  assert.equal(state.heroId, 'stone_guardian');

  const levelPromise = nextEvent(a.socket, 'room:state', (s) => s.levelIndex === 4);
  b.socket.emit('level:go', { levelIndex: 4 });
  assert.equal((await levelPromise).levelIndex, 4);

  const leftPromise = nextEvent(b.socket, 'room:state', (s) => s.players.length === 1);
  a.socket.disconnect();
  assert.equal((await leftPromise).players[0].id, b.socket.id);
});

test('the server simulates enemies for the room and applies validated commands', async () => {
  const a = await client('SIM01');
  const b = await client('SIM01');

  // Requests for another Act are ignored; the right one gets the whole world.
  a.socket.emit('sim:hello', { lv: 5 });
  const fullPromise = nextEvent(a.socket, 'sim:full');
  a.socket.emit('sim:hello', { lv: 0 });
  const full = await fullPromise;
  assert.equal(full.lv, 0);
  assert.ok(full.state.alive.includes('e0'));
  assert.equal(full.state.boss, 'idle');

  // Enemies near a reported hero show up in the position snapshots.
  const target = full.state.snaps.find((s) => s[0] === 'e0');
  const snapPromise = nextEvent(b.socket, 'sim:snap', (p) => p.e.some((s) => s[0] === 'e0'));
  a.socket.emit('player:state', { x: target[1] - 200, y: target[2], hp: 100, maxHp: 100, facingRight: true });
  const snap = await snapPromise;
  assert.equal(snap.lv, 0);

  // A hit is applied by the server and announced to everyone, attributed to the attacker.
  const hitSeen = nextEvent(b.socket, 'sim:ev', (p) => p.ev.some((e) => e.t === 'ehit'));
  a.socket.emit('sim:cmd', { lv: 3, c: { t: 'hit', id: 'e0', dmg: 99_999, kx: 0, ky: 0 } });
  a.socket.emit('sim:cmd', { lv: 0, c: { t: 'hit', id: 'e0', dmg: 7, kx: 0, ky: 0, crit: false, ir: false } });
  const hit = (await hitSeen).ev.find((e) => e.t === 'ehit');
  assert.deepEqual(hit, { t: 'ehit', id: 'e0', dmg: 7, crit: false, by: a.socket.id });

  const deathSeen = nextEvent(a.socket, 'sim:ev', (p) => p.ev.some((e) => e.t === 'edead' && e.id === 'e0'));
  b.socket.emit('sim:cmd', { lv: 0, c: { t: 'hit', id: 'e0', dmg: 20_000, kx: 0, ky: 0, crit: true, ir: false } });
  await deathSeen;

  // A late joiner learns that e0 is gone.
  const c = await client('SIM01');
  const lateFull = nextEvent(c.socket, 'sim:full');
  c.socket.emit('sim:hello', { lv: 0 });
  assert.ok(!(await lateFull).state.alive.includes('e0'));

  // Changing Act swaps the world.
  const nextAct = nextEvent(a.socket, 'sim:full', (p) => p.lv === 1);
  b.socket.emit('level:go', { levelIndex: 1 });
  await nextEvent(a.socket, 'room:state', (s) => s.levelIndex === 1);
  a.socket.emit('sim:hello', { lv: 1 });
  assert.ok((await nextAct).state.alive.includes('e0'));
});

test('fourth player is told the room is full', async () => {
  for (let i = 0; i < 3; i++) await client('FULL9');
  const socket = connect(url, { transports: ['websocket'], forceNew: true });
  sockets.push(socket);
  await once(socket, 'connect');
  socket.emit('room:join', { roomCode: 'FULL9' });
  const [payload] = await once(socket, 'room:full');
  assert.equal(payload.maxPlayers, 3);
});
