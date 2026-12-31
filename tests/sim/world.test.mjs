import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from '../../src/config/levels.ts';
import { WorldSim } from '../../src/sim/world.ts';

const TICK_MS = 33;

function hero(id, x, y, extra = {}) {
  return { id, x, y, vx: 0, vy: 0, facingRight: true, dead: false, phasing: false, ...extra };
}

/** Steps the world until `done(events)` is truthy, returning every event seen. */
function run(world, maxMs, done = () => false) {
  const seen = [];
  for (let t = 0; t < maxMs; t += TICK_MS) {
    world.step(TICK_MS);
    const events = world.drainEvents();
    seen.push(...events);
    if (done(events, seen)) break;
  }
  return seen;
}

const kill = (world, id, by = 'p1') =>
  world.command(by, { t: 'hit', id, dmg: 20_000, kx: 0, ky: 0, crit: false, ir: false });

function clearArenaApproach(world) {
  const arena = world.level.bossArena;
  for (const e of world.enemies.slice()) {
    if (!e.isBoss && e.x >= arena.minX - 240 && e.x <= arena.maxX) kill(world, e.id);
  }
  world.drainEvents();
}

test('only enemies near a hero are simulated and reported', () => {
  const world = new WorldSim(0);
  const first = world.enemies.find((e) => !e.isBoss);
  world.setPlayer(hero('p1', first.x - 300, first.y));
  world.step(TICK_MS);
  const ids = world.snapshot().map((s) => s[0]);
  assert.ok(ids.includes(first.id));
  assert.ok(ids.length < world.enemies.length, 'far enemies stay asleep');
  assert.ok(ids.includes(world.enemies.find((e) => e.isBoss).id), 'the boss is always reported');
});

test('a ground enemy chases, winds up and hits the hero it reached', () => {
  const world = new WorldSim(0);
  const crawler = world.enemies.find((e) => e.type === 'crawler');
  const startX = crawler.x;
  world.setPlayer(hero('p1', crawler.x + 60, crawler.y));
  const seen = run(world, 4000, (events) => events.some((e) => e.t === 'phit'));
  const hit = seen.find((e) => e.t === 'phit');
  assert.ok(hit, 'the crawler landed a hit');
  assert.equal(hit.to, 'p1');
  assert.ok(hit.dmg > 0);
  assert.notEqual(crawler.x, startX);
});

test('a wisp fires projectiles at a hero in range', () => {
  const world = new WorldSim(0);
  const wisp = world.enemies.find((e) => e.type === 'wisp');
  world.setPlayer(hero('p1', wisp.x + 200, wisp.y + 80));
  const seen = run(world, 5000, (events) => events.some((e) => e.t === 'proj'));
  assert.ok(seen.some((e) => e.t === 'proj'));
});

test('hits lower health, report the attacker and kill', () => {
  const world = new WorldSim(0);
  const target = world.enemies.find((e) => e.type === 'sentinel' && !e.isBoss);
  world.setPlayer(hero('p1', target.x - 80, target.y));
  world.command('p1', { t: 'hit', id: target.id, dmg: 10, kx: 50, ky: 0, crit: true, ir: false });
  let events = world.drainEvents();
  assert.deepEqual(events.find((e) => e.t === 'ehit'), { t: 'ehit', id: target.id, dmg: 10, crit: true, by: 'p1' });
  assert.equal(target.hp, target.maxHp - 10);

  kill(world, target.id);
  events = world.drainEvents();
  assert.ok(events.some((e) => e.t === 'edead' && e.id === target.id));
  assert.ok(!world.enemies.includes(target));
  assert.ok(!world.fullState().alive.includes(target.id));
});

test('malformed commands are ignored', () => {
  const world = new WorldSim(0);
  const target = world.enemies[0];
  for (const cmd of [
    null,
    'hit',
    { t: 'hit', id: target.id, dmg: 'lots', kx: 0, ky: 0 },
    { t: 'hit', id: target.id, dmg: -5, kx: 0, ky: 0 },
    { t: 'hit', id: target.id, dmg: 10, kx: NaN, ky: 0 },
    { t: 'hit', id: 'nope', dmg: 10, kx: 0, ky: 0 },
    { t: 'stun', id: target.id, ms: Infinity },
    { t: 'switch', id: 'nope' },
    { t: 'unknown', id: target.id }
  ]) {
    world.command('p1', cmd);
  }
  assert.equal(target.hp, target.maxHp);
  assert.deepEqual(world.drainEvents(), []);
});

test('stun and slow are applied and show in the snapshot flags', () => {
  const world = new WorldSim(0);
  const target = world.enemies.find((e) => e.type === 'crawler');
  world.setPlayer(hero('p1', target.x - 500, target.y));
  world.command('p1', { t: 'stun', id: target.id, ms: 1000 });
  world.command('p1', { t: 'slow', id: target.id, ms: 1000, label: 'CHILLED', tint: 0x72e4ff });
  world.step(TICK_MS);
  const snap = world.snapshot().find((s) => s[0] === target.id);
  assert.equal(snap[5] & 2, 2, 'stunned flag');
  assert.equal(snap[5] & 4, 4, 'chilled flag');
});

test('rune switches are shared once', () => {
  const level = LEVELS.findIndex((l) => l.runeSwitches.length > 0);
  const world = new WorldSim(level);
  const id = world.level.runeSwitches[0].id;
  world.command('p1', { t: 'switch', id });
  world.command('p2', { t: 'switch', id });
  assert.deepEqual(world.drainEvents(), [{ t: 'switch', id }]);
  assert.deepEqual(world.fullState().switches, [id]);
});

test('an ambush spawns its wave when a hero walks in and clears when the wave dies', () => {
  const world = new WorldSim(0);
  const arena = world.level.ambushArenas[0];
  world.setPlayer(hero('p1', arena.triggerX + 10, arena.floorY - 60));
  world.step(TICK_MS);
  let events = world.drainEvents();
  assert.ok(events.some((e) => e.t === 'ambush' && e.s === 'active'));
  const spawned = events.filter((e) => e.t === 'spawn').map((e) => e.def.id);
  assert.equal(spawned.length, arena.waves.length);
  assert.equal(world.fullState().dyn.length, arena.waves.length, 'late joiners get the wave definitions');

  for (const id of spawned) kill(world, id);
  world.step(TICK_MS);
  events = world.drainEvents();
  assert.ok(events.some((e) => e.t === 'ambush' && e.s === 'cleared'));
  assert.equal(world.fullState().ambush[arena.id], 'cleared');
});

test('the boss arena waits for nearby enemies, locks, resets on a wipe and ends on a kill', () => {
  const world = new WorldSim(0);
  const arena = world.level.bossArena;
  const boss = world.enemies.find((e) => e.isBoss);
  assert.equal(boss.dormant, true);

  const p1 = hero('p1', arena.triggerX + 40, arena.floorY - 60);
  const p2 = hero('p2', arena.triggerX + 80, arena.floorY - 60);
  world.setPlayer(p1);
  world.setPlayer(p2);

  const blockers = world.enemies.filter((e) => !e.isBoss && e.x >= arena.minX - 240 && e.x <= arena.maxX);
  if (blockers.length > 0) {
    world.step(TICK_MS);
    assert.ok(world.drainEvents().some((e) => e.t === 'boss' && e.s === 'clearing'));
    clearArenaApproach(world);
  }
  world.step(TICK_MS);
  assert.ok(world.drainEvents().some((e) => e.t === 'boss' && e.s === 'locked'));
  assert.equal(boss.dormant, false);

  // Half health triggers phase two.
  world.command('p1', { t: 'hit', id: boss.id, dmg: boss.maxHp * 0.6, kx: 0, ky: 0, crit: false, ir: false });
  assert.equal(world.snapshot().find((s) => s[0] === boss.id)[5] & 8, 8, 'phase 2 flag');

  // One hero down is not a wipe.
  world.setPlayer({ ...p1, dead: true });
  let seen = run(world, 2000);
  assert.ok(!seen.some((e) => e.t === 'boss'));

  // Everyone down is.
  world.setPlayer({ ...p2, dead: true });
  seen = run(world, 2000, (events) => events.some((e) => e.t === 'boss'));
  assert.deepEqual(seen.find((e) => e.t === 'boss'), { t: 'boss', s: 'idle', wipe: true });
  assert.equal(boss.hp, boss.maxHp);
  assert.equal(boss.dormant, true);
  assert.ok(!world.enemies.some((e) => e.minion), 'summoned minions are removed on a wipe');

  // Back on their feet at the checkpoint, then in again.
  world.setPlayer(hero('p1', arena.triggerX - 400, arena.floorY - 60));
  world.setPlayer(hero('p2', arena.triggerX - 400, arena.floorY - 60));
  run(world, 500);
  assert.equal(boss.dormant, true);
  world.setPlayer(p1);
  seen = run(world, 500, (events) => events.some((e) => e.t === 'boss'));
  assert.ok(seen.some((e) => e.t === 'boss' && e.s === 'locked'));

  kill(world, boss.id);
  const events = world.drainEvents();
  assert.ok(events.some((e) => e.t === 'edead' && e.id === boss.id));
  assert.ok(events.some((e) => e.t === 'boss' && e.s === 'defeated'));
  assert.equal(world.fullState().boss, 'defeated');
});

test('every Act boss fights for a minute without errors and uses its signature attacks', () => {
  const expected = { 3: ['mortar'], 4: ['spike', 'wave'], 5: ['raven', 'strike'] };
  LEVELS.forEach((level, index) => {
    const world = new WorldSim(index);
    const arena = level.bossArena;
    const boss = world.enemies.find((e) => e.isBoss);
    world.setPlayer(hero('p1', arena.triggerX + 60, arena.floorY - 60));
    clearArenaApproach(world);

    const seen = [];
    for (let t = 0; t < 60_000; t += TICK_MS) {
      // Circle the arena so every range-dependent move gets picked.
      const phase = Math.sin(t / 2500);
      const x = (arena.minX + arena.maxX) / 2 + phase * (arena.maxX - arena.minX) * 0.38;
      world.setPlayer(hero('p1', x, arena.floorY - 60, { vx: 120 * Math.sign(phase || 1) }));
      world.step(TICK_MS);
      seen.push(...world.drainEvents());
      const snap = world.snapshot().find((s) => s[0] === boss.id);
      assert.ok(Number.isFinite(snap[1]) && Number.isFinite(snap[2]), `${level.name}: boss position stays finite`);
      assert.ok(snap[1] >= arena.minX && snap[1] <= arena.maxX, `${level.name}: boss stays inside its arena`);
    }

    const offensive = seen.filter((e) => ['phit', 'proj', 'shock', 'haz', 'tether', 'tribute'].includes(e.t));
    assert.ok(offensive.length > 10, `${level.name}: the boss attacks (${offensive.length} events)`);
    for (const kind of expected[index] ?? []) {
      assert.ok(seen.some((e) => e.t === 'haz' && e.h.k === kind), `${level.name}: uses ${kind}`);
    }
  });
});

test('every regular enemy in every Act can be woken, fought and killed', () => {
  LEVELS.forEach((level, index) => {
    const world = new WorldSim(index);
    for (const enemy of world.enemies.filter((e) => !e.isBoss)) {
      world.setPlayer(hero('p1', enemy.x + 70, enemy.y));
      for (let t = 0; t < 2500; t += TICK_MS) world.step(TICK_MS);
      assert.ok(Number.isFinite(enemy.x) && Number.isFinite(enemy.y), `${level.name} ${enemy.id}`);
      kill(world, enemy.id);
      assert.equal(enemy.dead, true);
    }
    assert.ok(world.drainEvents().some((e) => e.t === 'phit' || e.t === 'proj'), `${level.name}: enemies fight back`);
  });
});
