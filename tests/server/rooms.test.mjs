import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RoomRegistry, createRateLimiter, normalizeRoomCode } from '../../server/rooms.mjs';

test('normalizeRoomCode accepts 4-8 alphanumerics and uppercases them', () => {
  assert.equal(normalizeRoomCode('ab12'), 'AB12');
  assert.equal(normalizeRoomCode('  wolf2026 '), 'WOLF2026');
  assert.equal(normalizeRoomCode('abc'), null);
  assert.equal(normalizeRoomCode('toolongcode'), null);
  assert.equal(normalizeRoomCode('ab-12'), null);
  assert.equal(normalizeRoomCode(4812), null);
});

test('first player creates the room, becomes host and fixes the level', () => {
  const reg = new RoomRegistry();
  const a = reg.join('a', { roomCode: 'room1', heroId: 'frost_sorceress', levelIndex: 2 });
  assert.equal(a.ok, true);
  assert.equal(a.room.hostId, 'a');
  assert.equal(a.room.levelIndex, 2);
  assert.equal(a.player.slot, 1);
  assert.equal(a.player.heroId, 'frost_sorceress');

  const b = reg.join('b', { roomCode: 'ROOM1', heroId: 'nope', levelIndex: 5 });
  assert.equal(b.ok, true);
  assert.equal(b.room.levelIndex, 2, 'joiners adopt the room level');
  assert.equal(b.player.slot, 2);
  assert.equal(b.player.heroId, 'shadow_hunter', 'unknown heroes fall back to the default');
});

test('rooms reject invalid codes and a fourth player', () => {
  const reg = new RoomRegistry();
  assert.deepEqual(reg.join('x', { roomCode: '!!' }), { ok: false, reason: 'invalid_code' });
  for (const id of ['a', 'b', 'c']) assert.equal(reg.join(id, { roomCode: 'FULL' }).ok, true);
  assert.deepEqual(reg.join('d', { roomCode: 'FULL' }), { ok: false, reason: 'full' });
  assert.equal(reg.join('a', { roomCode: 'FULL' }).ok, true, 'rejoining a room you are in is allowed');
});

test('a full target room does not evict the player from the current one', () => {
  const reg = new RoomRegistry();
  for (const id of ['a', 'b', 'c']) reg.join(id, { roomCode: 'FULL' });
  reg.join('d', { roomCode: 'MINE' });
  assert.equal(reg.join('d', { roomCode: 'FULL' }).ok, false);
  assert.equal(reg.roomOf('d').code, 'MINE');
});

test('host migrates to the lowest slot and empty rooms are deleted', () => {
  const reg = new RoomRegistry();
  for (const id of ['a', 'b', 'c']) reg.join(id, { roomCode: 'HOST' });
  const left = reg.leave('a');
  assert.equal(left.hostChanged, true);
  assert.equal(left.room.hostId, 'b');
  assert.equal(reg.join('z', { roomCode: 'HOST' }).player.slot, 1, 'freed slot is reused');
  reg.leave('b');
  reg.leave('c');
  assert.equal(reg.leave('z').removed, true);
  assert.equal(reg.roomCount, 0);
  assert.equal(reg.leave('ghost'), null);
});

test('switching rooms leaves the previous one', () => {
  const reg = new RoomRegistry();
  reg.join('a', { roomCode: 'ONE1' });
  const moved = reg.join('a', { roomCode: 'TWO2' });
  assert.equal(moved.left.removed, true);
  assert.equal(reg.roomCount, 1);
  assert.equal(reg.roomOf('a').code, 'TWO2');
});

test('updateState clamps numbers, ignores junk and filters fx', () => {
  const reg = new RoomRegistry();
  reg.join('a', { roomCode: 'STAT' });
  const res = reg.updateState('a', {
    x: 1e12,
    y: 'NaN',
    hp: -5,
    maxHp: 200,
    flip: true,
    tex: 'x'.repeat(100),
    frame: 3,
    dead: 'yes',
    fx: [
      ['spawnBurst', [10, 20, 0xff00ff, 6, 24]],
      ['constructor', []],
      ['spawnBurst', [{ evil: true }]],
      ['spawnFloatingText', [1, 2, 'x'.repeat(200)]],
      'garbage'
    ]
  });
  assert.equal(res.player.x, 100_000);
  assert.equal(res.player.y, 0);
  assert.equal(res.player.hp, 0);
  assert.equal(res.player.maxHp, 200);
  assert.equal(res.player.flip, true);
  assert.equal(res.player.tex, '');
  assert.equal(res.player.frame, 3);
  assert.equal(res.player.dead, false);
  assert.deepEqual(res.fx, [['spawnBurst', [10, 20, 0xff00ff, 6, 24]]]);
  assert.equal(reg.updateState('nobody', { x: 1 }), null);
  assert.equal(reg.updateState('a', null), null);
});

test('setLevel only reports real changes with valid indexes', () => {
  const reg = new RoomRegistry();
  reg.join('a', { roomCode: 'LEVL', levelIndex: 1 });
  assert.equal(reg.setLevel('a', 1), null);
  assert.equal(reg.setLevel('a', -1), null);
  assert.equal(reg.setLevel('a', 2.5), null);
  assert.equal(reg.setLevel('a', 3).levelIndex, 3);
  assert.equal(reg.setLevel('ghost', 2), null);
});

test('rate limiter drops messages over budget and recovers next window', () => {
  let now = 0;
  const allow = createRateLimiter(2, 1000, () => now);
  assert.equal(allow(), true);
  assert.equal(allow(), true);
  assert.equal(allow(), false);
  now = 1000;
  assert.equal(allow(), true);
});
