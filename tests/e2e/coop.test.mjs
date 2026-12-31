/**
 * End-to-end co-op check: real browsers against the real server and the production build.
 * Needs `npm run build` first and a Chromium binary (CHROMIUM_PATH, default /usr/bin/chromium).
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { createGameServer } from '../../server/index.mjs';

const CHROMIUM_PATH = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const DIST_INDEX = path.resolve(import.meta.dirname, '../../dist/index.html');
const skip = !fs.existsSync(CHROMIUM_PATH)
  ? `no Chromium at ${CHROMIUM_PATH}`
  : !fs.existsSync(DIST_INDEX)
    ? 'dist/ missing, run "npm run build" first'
    : false;

let server;
let browser;
let baseUrl;
const pageErrors = [];

before(async () => {
  if (skip) return;
  server = createGameServer();
  server.httpServer.listen(0, '127.0.0.1');
  await once(server.httpServer, 'listening');
  baseUrl = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    args: ['--no-sandbox', '--mute-audio', '--enable-unsafe-swiftshader']
  });
});

after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve) => server.io.close(resolve));
});

/** Opens the game through the invite link and walks Title -> Hero Select -> Game with the keyboard. */
async function openPlayer(room, label) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 576 } });
  const page = await context.newPage();
  page.on('pageerror', (err) => pageErrors.push(`${label}: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') pageErrors.push(`${label} console: ${msg.text()}`);
  });
  await page.goto(`${baseUrl}/?room=${room}&debug`);
  await page.waitForFunction(() => window.__HOTFR__?.game.scene.isActive('TitleScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__HOTFR__.game.scene.isActive('CharacterSelectScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const { game, multiplayerClient } = window.__HOTFR__;
    const gameScene = game.scene.getScene('GameScene');
    // Online, rebuilt against the server's simulation, and caught up with it.
    return game.scene.isActive('GameScene') && multiplayerClient.isOnline() && gameScene.sim?.remote && gameScene.sim.synced;
  });
  return page;
}

const scene = (page, fn, arg) =>
  page.evaluate(
    ([source, a]) => {
      const { game, multiplayerClient } = window.__HOTFR__;
      return new Function('s', 'mp', 'a', `return (${source})(s, mp, a)`)(game.scene.getScene('GameScene'), multiplayerClient, a);
    },
    [fn.toString(), arg]
  );

const until = (page, fn, arg) =>
  page.waitForFunction(
    ([source, a]) => {
      const { game, multiplayerClient } = window.__HOTFR__;
      return new Function('s', 'mp', 'a', `return (${source})(s, mp, a)`)(game.scene.getScene('GameScene'), multiplayerClient, a);
    },
    [fn.toString(), arg],
    { timeout: 20_000 }
  );

test('the server runs the enemies for everyone: positions, health, boss fight and Act changes', { skip, timeout: 120_000 }, async () => {
  const a = await openPlayer('E2E1', 'A');
  const b = await openPlayer('E2E1', 'B');

  await until(a, (s, mp) => mp.getRemotePlayers().length === 1 && mp.getRemotePlayers()[0].tex !== '');
  await until(b, (s, mp) => mp.getRemotePlayers().length === 1 && mp.getRemotePlayers()[0].tex !== '');
  assert.equal(await scene(b, (s) => s.remotePlayers.entries.size), 1, 'B draws A');
  assert.match(await scene(b, (s, mp) => mp.getHudLabel()), /^ROOM E2E1 {2}2\/3$/);

  // The server's AI notices A, walks the enemy over and hurts A; B watches the same enemy in the same place.
  const target = await scene(a, (s) => {
    const e = s.enemies.find((en) => en.enemyType === 'crawler');
    s.player.setPosition(e.x - 90, e.y - 20);
    s.player.snapAboveSolidFloor();
    return { id: e.netId, x: e.x, maxHp: e.maxHp };
  });
  await until(a, (s) => s.player.hp < s.player.maxHp);
  const seenByA = await scene(a, (s, mp, id) => s.enemies.find((e) => e.netId === id).x, target.id);
  assert.notEqual(Math.round(seenByA), Math.round(target.x), 'the enemy left its spawn point');
  await until(
    b,
    (s, mp, t) => {
      const mine = s.enemies.find((e) => e.netId === t.id);
      const ally = mp.getRemotePlayers()[0];
      return mine && ally && Math.abs(mine.x - ally.x) < 160;
    },
    target
  );

  // Shared enemy health: A hits, B's copy loses the same amount.
  const afterHit = await scene(a, (s, mp, id) => {
    const e = s.enemies.find((en) => en.netId === id);
    e.takeDamage(10, 0, 0);
    return e.hp;
  }, target.id);
  assert.equal(afterHit, target.maxHp - 10);
  await until(b, (s, mp, t) => s.enemies.find((e) => e.netId === t.id)?.hp === t.hp, { id: target.id, hp: afterHit });

  // Shared deaths: B finishes it and it dies for A too.
  const before = await scene(a, (s) => s.enemiesDefeated);
  await scene(b, (s, mp, id) => s.enemies.find((e) => e.netId === id).takeDamage(99999, 0, 0), target.id);
  await until(a, (s, mp, id) => !s.enemies.some((e) => e.netId === id), target.id);
  assert.equal(await scene(a, (s) => s.enemiesDefeated), before + 1);

  // Rune switches open gates for everyone.
  const switchId = await scene(b, (s) => {
    const sw = s.runeSwitches[0];
    if (!sw) return null;
    s.sim.send({ t: 'switch', id: sw.id });
    return sw.id;
  });
  if (switchId) {
    await until(a, (s, mp, id) => s.runeSwitches.find((sw) => sw.id === id).activated, switchId);
    await until(b, (s, mp, id) => s.runeSwitches.find((sw) => sw.id === id).activated, switchId);
  }

  // A walks into the boss arena: once the approach is clear the server seals it for both and pulls B inside.
  const enterArena = (page) =>
    scene(page, (s) => {
      const arena = s.bossArenaBounds;
      for (const e of s.enemies.filter((en) => !en.isBoss && en.x >= arena.minX - 240 && en.x <= arena.maxX)) {
        e.takeDamage(99999, 0, 0);
      }
      s.player.setPosition(arena.triggerX + 60, arena.floorY - 60);
      s.player.snapAboveSolidFloor();
    });
  await enterArena(a);
  await until(a, (s) => s.bossEncounterState === 'locked' && !s.levelBoss.isBossDormant());
  await until(b, (s) => s.bossEncounterState === 'locked' && !s.levelBoss.isBossDormant());
  await until(b, (s) => s.player.x > s.bossArenaBounds.minX && s.player.x < s.bossArenaBounds.maxX);

  // A fallen player waits while an ally is alive, and a full wipe resets the fight for both.
  const dieNow = (page) =>
    until(page, (s) => {
      s.player.takeDamage(99999, s.player.x, 'hazard');
      return s.player.isDead;
    });
  await dieNow(b);
  await until(a, (s, mp) => mp.getRemotePlayers()[0].dead === true);
  assert.equal(await scene(b, (s) => s.isRespawnBlocked()), true);
  await dieNow(a);
  await until(a, (s) => s.bossEncounterState === 'idle' && s.levelBoss.isBossDormant());
  await until(b, (s) => s.bossEncounterState === 'idle' && s.isRespawnBlocked() === false);
  await scene(a, (s) => s.handleRespawn());
  await scene(b, (s) => s.handleRespawn());
  await until(a, (s) => !s.player.isDead && s.levelBoss.hp === s.levelBoss.maxHp);

  // Boss kill is shared and unlocks the portal everywhere.
  await enterArena(a);
  await until(b, (s) => s.bossEncounterState === 'locked' && !s.levelBoss.isBossDormant());
  await scene(b, (s) => s.levelBoss.takeDamage(9_999_999, 0, 0));
  await until(a, (s) => s.bossDefeated === true && s.bossEncounterState === 'defeated');
  await until(b, (s) => s.bossDefeated === true && s.bossEncounterState === 'defeated');

  // Taking the portal moves the whole party, onto a fresh server world.
  await scene(b, (s) => s.advanceToNextLevel());
  await until(a, (s) => s.levelIndex === 1 && s.sim.remote && s.sim.synced);
  await until(b, (s) => s.levelIndex === 1 && s.sim.remote && s.sim.synced);

  // A late joiner lands on the party's Act and catches up on what is already dead.
  const killed = await scene(a, (s) => {
    const e = s.enemies.find((en) => !en.isBoss);
    e.takeDamage(99999, 0, 0);
    return e.netId;
  });
  await until(a, (s, mp, id) => !s.enemies.some((e) => e.netId === id), killed);
  const c = await openPlayer('E2E1', 'C');
  await until(c, (s) => s.levelIndex === 1 && s.sim.remote && s.sim.synced);
  await until(c, (s, mp, id) => !s.enemies.some((e) => e.netId === id) && s.enemiesDefeated === 1, killed);
  assert.match(await scene(c, (s, mp) => mp.getHudLabel()), /3\/3$/);

  // Someone leaving does not disturb the others.
  await a.context().close();
  await until(b, (s, mp) => mp.getRemotePlayers().length === 1 && s.sim.remote);

  assert.deepEqual(pageErrors, []);
});

test('solo play never opens a socket', { skip, timeout: 30_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 576 } });
  const page = await context.newPage();
  const sockets = [];
  page.on('websocket', (ws) => sockets.push(ws.url()));
  page.on('request', (req) => {
    if (req.url().includes('/socket.io')) sockets.push(req.url());
  });
  await page.goto(`${baseUrl}/?debug`);
  await page.waitForFunction(() => window.__HOTFR__?.game.scene.isActive('TitleScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__HOTFR__.game.scene.isActive('CharacterSelectScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__HOTFR__.game.scene.isActive('GameScene'));
  assert.equal(await page.evaluate(() => window.__HOTFR__.multiplayerClient.getHudLabel()), 'SOLO');

  // Real input: run right while attacking and using abilities, and expect the hero to move without errors.
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const startX = await scene(page, (s) => s.player.x);
  await page.keyboard.down('d');
  for (const key of ['j', 'q', 'j', 'w', 'Space', 'e', 'j', 'Shift']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(180);
  }
  await page.keyboard.up('d');
  assert.ok((await scene(page, (s) => s.player.x)) > startX + 40, 'hero moved right');

  // The same simulation runs inside the tab: an enemy next to the hero attacks it.
  assert.equal(await scene(page, (s) => s.sim.remote), false);
  await scene(page, (s) => {
    const e = s.enemies.find((en) => en.enemyType === 'crawler');
    s.player.setPosition(e.x - 90, e.y - 20);
    s.player.snapAboveSolidFloor();
  });
  await until(page, (s) => s.player.hp < s.player.maxHp);
  assert.deepEqual(errors, []);
  assert.deepEqual(sockets, []);
  await context.close();
});

test('every hero fights, levels up, dies, respawns and carries over to the next Act', { skip, timeout: 240_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 576 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(`${baseUrl}/?debug`);
  await page.waitForFunction(() => window.__HOTFR__?.game.scene.isActive('TitleScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__HOTFR__.game.scene.isActive('CharacterSelectScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__HOTFR__.game.scene.isActive('GameScene'));

  for (const heroId of ['shadow_hunter', 'frost_sorceress', 'stone_guardian', 'demon_archer', 'tactical_ranger']) {
    await scene(page, (s, mp, id) => s.scene.restart({ heroId: id, levelIndex: 0 }), heroId);
    await until(page, (s, mp, id) => s.player?.heroId === id && s.player.active && s.levelIndex === 0, heroId);

    // Every ability key, next to an enemy so hits, projectiles and combo tracking all run.
    await scene(page, (s) => {
      const e = s.enemies.find((en) => !en.isBoss);
      s.player.setPosition(e.x - 70, e.y - 20);
      s.player.snapAboveSolidFloor();
    });
    // Software-rendered frames make each key press slow, so one press per ability is enough.
    for (const key of ['j', 'q', 'w', 'e', 'r', 'Shift']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(120);
    }

    const stats = await scene(page, (s) => {
      const p = s.player;
      const levelBefore = p.level;
      p.gainXp(100000);
      let picked = 0;
      for (let tier = p.getPendingTalentTier(); tier; tier = p.getPendingTalentTier()) {
        if (!p.chooseTalent(tier.options[0].id)) break;
        picked += 1;
      }
      p.takeDamage(1, p.x - 10, 'hazard');
      p.heal(5);
      p.reduceAllCooldowns(60000);
      p.registerCombatHit();
      return {
        leveled: p.level > levelBefore,
        picked,
        combo: p.getComboCount(),
        hpOk: p.hp > 0 && p.hp <= p.maxHp,
        abilities: p.getAbilityStates().length,
        carry: p.getCarryoverState().heroId
      };
    });
    assert.equal(stats.leveled, true, `${heroId} levels up`);
    assert.ok(stats.picked > 0, `${heroId} picks talents`);
    assert.ok(stats.combo >= 1, `${heroId} tracks combo`);
    assert.equal(stats.hpOk, true);
    assert.ok(stats.abilities >= 4);

    // Retried every frame: hit invulnerability and defensive abilities legitimately block a single blow.
    await until(page, (s) => {
      s.player.takeDamage(99999, s.player.x, 'hazard');
      return s.player.isDead;
    });
    await scene(page, (s) => s.handleRespawn());
    await until(page, (s) => !s.player.isDead && s.player.hp > 0);

    const level = await scene(page, (s) => {
      const lv = s.player.level;
      s.advanceToNextLevel();
      return lv;
    });
    await until(page, (s, mp, a) => s.levelIndex === 1 && s.player.heroId === a.heroId && s.player.level >= a.level, { heroId, level });
    await page.waitForTimeout(300);
  }

  assert.deepEqual(errors, []);
  await context.close();
});

test('the signature attacks of the Act IV-VI bosses reach the screen', { skip, timeout: 180_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 576 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(`${baseUrl}/?debug`);
  await page.waitForFunction(() => window.__HOTFR__?.game.scene.isActive('TitleScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__HOTFR__.game.scene.isActive('CharacterSelectScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__HOTFR__.game.scene.isActive('GameScene'));

  // Which client-side hazard lists each boss must fill at some point during its rotation.
  const expected = { 3: ['mortars'], 4: ['pillars', 'sweepers'], 5: ['sweepers', 'pillars'] };
  for (const [levelIndex, lists] of Object.entries(expected)) {
    await scene(page, (s, mp, lv) => s.scene.restart({ heroId: 'stone_guardian', levelIndex: Number(lv) }), levelIndex);
    await until(page, (s, mp, lv) => s.levelIndex === Number(lv) && s.player?.active && s.levelBoss, levelIndex);
    await scene(page, (s) => {
      const arena = s.bossArenaBounds;
      for (const e of s.enemies.filter((en) => !en.isBoss && en.x >= arena.minX - 240 && en.x <= arena.maxX)) {
        e.takeDamage(99999, 0, 0);
      }
      s.player.setPosition(arena.triggerX + 200, arena.floorY - 60);
      s.player.snapAboveSolidFloor();
      // Keep the hero alive for the whole rotation and record what the boss throws at it.
      s.player.takeDamage = () => false;
      s.__seen = new Set();
      // Keep away from the boss: up close it only ever uses its melee move.
      s.events.on('update', () => {
        const boss = s.levelBoss;
        if (!boss) return;
        const gap = Math.abs(boss.x - s.player.x);
        if (gap > 260 && gap < 520) return;
        const mid = (arena.minX + arena.maxX) / 2;
        s.player.setX(boss.x + (boss.x < mid ? 400 : -400));
      });
      const spawn = s.bossHazards.spawn.bind(s.bossHazards);
      s.bossHazards.spawn = (h) => {
        spawn(h);
        for (const list of ['pillars', 'sweepers', 'mortars', 'traps']) {
          if (s.bossHazards[list].length > 0) s.__seen.add(list);
        }
      };
    });
    await until(page, (s) => s.bossEncounterState === 'locked' && s.levelBoss.visible);
    await until(page, (s, mp, wanted) => wanted.every((l) => s.__seen.has(l)), lists);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, `boss-act${Number(levelIndex) + 1}.png`) });
    assert.equal(await scene(page, (s) => s.levelBoss.getBossHudInfo() !== null), true);
  }

  assert.deepEqual(errors, []);
  await context.close();
});
