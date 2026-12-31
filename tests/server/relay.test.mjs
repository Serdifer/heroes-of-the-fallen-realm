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

test('two players share a room, relay state and events, and migrate host', async () => {
  const a = await client('TEST1', { levelIndex: 3 });
  const b = await client('test1', { heroId: 'stone_guardian' });
  assert.equal(a.joined.hostId, a.socket.id);
  assert.equal(b.joined.hostId, a.socket.id);
  assert.equal(b.joined.levelIndex, 3);
  assert.equal(b.joined.slot, 2);

  const statePromise = nextEvent(a.socket, 'player:state');
  b.socket.emit('player:state', { x: 321, y: 123, hp: 50, maxHp: 100, tex: 'stone_guardian', frame: 2 });
  const state = await statePromise;
  assert.equal(state.id, b.socket.id);
  assert.equal(state.x, 321);
  assert.equal(state.heroId, 'stone_guardian');

  const hitPromise = nextEvent(b.socket, 'game:event');
  a.socket.emit('game:event', { t: 'enemy:hit', id: 'e4', dmg: 12 });
  assert.deepEqual(await hitPromise, { t: 'enemy:hit', id: 'e4', dmg: 12, from: a.socket.id });

  // Unknown event types and non-host world snapshots are dropped; the valid one after them arrives first.
  const onlyValid = nextEvent(a.socket, 'game:event');
  b.socket.emit('game:event', { t: 'admin:kick' });
  b.socket.emit('game:event', { t: 'world', dead: ['e1'] });
  b.socket.emit('game:event', { t: 'switch', id: 's0' });
  assert.equal((await onlyValid).t, 'switch');

  const levelPromise = nextEvent(a.socket, 'room:state', (s) => s.levelIndex === 4);
  b.socket.emit('level:go', { levelIndex: 4 });
  assert.equal((await levelPromise).levelIndex, 4);

  const hostPromise = nextEvent(b.socket, 'room:state', (s) => s.hostId === b.socket.id);
  a.socket.disconnect();
  const afterLeave = await hostPromise;
  assert.equal(afterLeave.players.length, 1);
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
