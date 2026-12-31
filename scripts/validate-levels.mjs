/**
 * Automated 5-Hero Level Design & Reachability Validator
 * Bundles src/config/levels.ts in-memory with esbuild (zero extra dependencies)
 * and checks bounds, terrain clipping, grounded spawns, and worst-case BFS reachability.
 *
 * Usage:
 *   node scripts/validate-levels.mjs              # validates all 6 Acts
 *   node scripts/validate-levels.mjs --acts=1,2   # validates only specified 1-based Acts
 */
import path from 'node:path';
import esbuild from 'esbuild';

const ROOT = 'C:\\Users\\david\\.gemini\\antigravity\\scratch\\heroes-of-the-fallen-realm';

// Worst-case 5-Hero base jump metrics (zero abilities)
const GRAVITY_Y = 1020;
const MIN_JUMP_VEL = 490; // Shadow Hunter
const MIN_MAX_SPEED = 195; // Stone Guardian
const PLAYER_EDGE_LEEWAY = 24;
const MAX_JUMP_H = (MIN_JUMP_VEL * MIN_JUMP_VEL) / (2 * GRAVITY_Y); // ~117.7px
const SAFE_MAX_STEP_UP = Math.floor(MAX_JUMP_H * 0.85); // 100px
const MAX_FLAT_JUMP_D = MIN_MAX_SPEED * ((2 * MIN_JUMP_VEL) / GRAVITY_Y); // ~187.4px
const SAFE_MAX_FLAT_GAP = Math.floor(MAX_FLAT_JUMP_D * 0.80); // ~149px

function maxHorizReachForStep(dy) {
  // dy = b.y - a.y (negative = climbing up)
  if (dy < -SAFE_MAX_STEP_UP) return -1;
  const disc = MIN_JUMP_VEL * MIN_JUMP_VEL + 2 * GRAVITY_Y * dy;
  if (disc < 0) return -1;
  const airTime = (MIN_JUMP_VEL + Math.sqrt(disc)) / GRAVITY_Y;
  return MIN_MAX_SPEED * airTime * 0.85 + PLAYER_EDGE_LEEWAY;
}

function loadLevels() {
  const result = esbuild.buildSync({
    entryPoints: [path.join(ROOT, 'src/config/levels.ts')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node'
  });
  const code = result.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new Function('module', 'exports', 'require', code);
  fn(mod, mod.exports, () => ({}));
  return mod.exports.LEVELS;
}

function getSurfaces(level) {
  const surfaces = [];
  for (const s of level.solidSpans) {
    surfaces.push({ kind: 'solid', x: s.x, y: s.y, w: s.w, h: s.h, minY: s.y, maxY: s.y, minX: s.x, maxX: s.x + s.w });
  }
  for (const v of level.visuals) {
    if (v.oneWay) {
      surfaces.push({ kind: 'oneWay', x: v.x, y: v.y, w: v.w, h: v.h, minY: v.y, maxY: v.y, minX: v.x, maxX: v.x + v.w });
    }
  }
  for (const cp of level.crumblePlatforms) {
    surfaces.push({ kind: 'crumble', x: cp.x, y: cp.y, w: cp.w, h: cp.h, minY: cp.y, maxY: cp.y, minX: cp.x, maxX: cp.x + cp.w });
  }
  for (const mp of level.movingPlatforms) {
    const minX = mp.axis === 'x' ? mp.x - mp.range - mp.w / 2 : mp.x - mp.w / 2;
    const maxX = mp.axis === 'x' ? mp.x + mp.range + mp.w / 2 : mp.x + mp.w / 2;
    const minY = mp.axis === 'y' ? mp.y - mp.range : mp.y;
    const maxY = mp.axis === 'y' ? mp.y + mp.range : mp.y;
    surfaces.push({ kind: 'moving', x: minX, y: mp.y, w: maxX - minX, h: mp.h, minY, maxY, minX, maxX });
  }
  return surfaces;
}

function horizontalGap(a, b) {
  return Math.max(0, b.minX - a.maxX, a.minX - b.maxX);
}

function canReach(a, b, windUpdrafts, gateBlockX) {
  if (gateBlockX !== null) {
    const aLeft = a.maxX <= gateBlockX + 12;
    const bRight = b.minX >= gateBlockX - 12;
    const bLeft = b.maxX <= gateBlockX + 12;
    const aRight = a.minX >= gateBlockX - 12;
    if ((aLeft && bRight) || (aRight && bLeft)) {
      return false;
    }
  }

  const gapX = horizontalGap(a, b);
  // Best vertical launch height from a (either top of a, or elevated via wind updraft)
  let launchY = a.minY;
  for (const u of windUpdrafts) {
    const overlapsX = a.maxX >= u.x && a.minX <= u.x + u.w;
    const overlapsY = a.minY >= u.y && a.minY <= u.y + u.h + 40;
    if (overlapsX && overlapsY) {
      launchY = Math.min(launchY, u.y);
    }
  }

  const targetY = b.maxY; // easiest height to land on (bottom of elevator sweep or fixed floor)
  const dy = targetY - launchY;
  const dyFromBase = b.minY - a.maxY;

  // Easy vertical drop / step down
  if (dy >= 0) {
    if (gapX === 0) return true;
    const reach = maxHorizReachForStep(Math.min(dy, 520));
    return gapX <= Math.max(reach, 95);
  }

  // Climbing up: check standard base jump (or wind-assisted launch)
  const effectiveDy = Math.min(dy, dyFromBase);
  const reach = maxHorizReachForStep(dy);
  if (reach >= 0 && gapX <= reach) return true;

  // Check if a moving elevator bridges the vertical span overlapping X
  if (a.kind === 'moving' || b.kind === 'moving') {
    if (gapX <= 70 && Math.max(a.minY, b.minY) - Math.min(a.maxY, b.maxY) <= 100) {
      return true;
    }
  }

  // Check if stepping from a high wind launch reaches b
  if (launchY < a.minY && effectiveDy <= 0) {
    const uReach = maxHorizReachForStep(b.minY - launchY);
    if (uReach >= 0 && gapX <= uReach) return true;
  }

  return false;
}

function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh, margin = 0) {
  const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
  const oy = Math.min(ay + ah, by + bh) - Math.max(ay, by);
  return ox > margin && oy > margin;
}

function findSupportingSurface(x, y, surfaces, tol = 6) {
  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    if (s.kind === 'moving') continue;
    if (Math.abs(y - s.y) <= tol && x >= s.x + 2 && x <= s.x + s.w - 2) {
      return i;
    }
  }
  return -1;
}

function runBfs(startIdx, surfaces, windUpdrafts, gateBlockX) {
  const visited = new Set();
  if (startIdx < 0) return visited;
  const q = [startIdx];
  visited.add(startIdx);
  while (q.length > 0) {
    const cur = q.shift();
    for (let nxt = 0; nxt < surfaces.length; nxt++) {
      if (visited.has(nxt)) continue;
      if (canReach(surfaces[cur], surfaces[nxt], windUpdrafts, gateBlockX)) {
        visited.add(nxt);
        q.push(nxt);
      }
    }
  }
  return visited;
}

function validateAct(level) {
  const errors = [];
  const warnings = [];
  const surfaces = getSurfaces(level);
  const windUpdrafts = level.hazards.filter((h) => h.kind === 'wind_updraft');

  // 1. Bounds check
  if (level.spawn.x < 0 || level.spawn.x > level.worldWidth || level.spawn.y < 0 || level.spawn.y > level.worldHeight) {
    errors.push(`Spawn (${level.spawn.x},${level.spawn.y}) out of world bounds`);
  }

  // 2. Solid vs Solid overlap check + No Floating Solid Walls check
  for (let i = 0; i < level.solidSpans.length; i++) {
    const a = level.solidSpans[i];
    if (a.y + a.h < level.worldHeight - 2) {
      errors.push(`Floating solidSpan[${i}] (${a.x},${a.y},${a.w}x${a.h}) ends at y=${a.y + a.h} < worldHeight=${level.worldHeight}`);
    }
    for (let j = i + 1; j < level.solidSpans.length; j++) {
      const b = level.solidSpans[j];
      if (rectsOverlap(a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h, 8)) {
        errors.push(`Solid overlap: span[${i}](${a.x},${a.y},${a.w}x${a.h}) vs span[${j}](${b.x},${b.y},${b.w}x${b.h})`);
      }
    }
  }
  for (const v of level.visuals) {
    if (v.style === 'wall' && v.y + v.h < level.worldHeight - 2) {
      errors.push(`Floating visual wall (${v.x},${v.y},${v.w}x${v.h}) must extend to worldHeight or be a pillar-supported balcony`);
    }
  }

  // 3. Moving platforms clipping into solids
  for (const mp of level.movingPlatforms) {
    const minX = mp.axis === 'x' ? mp.x - mp.range - mp.w / 2 : mp.x - mp.w / 2;
    const w = mp.axis === 'x' ? mp.range * 2 + mp.w : mp.w;
    const minY = mp.axis === 'y' ? mp.y - mp.range : mp.y;
    const h = mp.axis === 'y' ? mp.range * 2 + mp.h : mp.h;
    for (const s of level.solidSpans) {
      if (rectsOverlap(minX, minY, w, h, s.x, s.y, s.w, s.h, 2)) {
        errors.push(`Moving platform (${mp.x},${mp.y}, axis=${mp.axis}) clips solid (${s.x},${s.y},${s.w}x${s.h})`);
      }
    }
  }

  // 4. Crumble platforms clipping into solids or each other
  for (let i = 0; i < level.crumblePlatforms.length; i++) {
    const cp = level.crumblePlatforms[i];
    for (const s of level.solidSpans) {
      if (rectsOverlap(cp.x, cp.y, cp.w, cp.h, s.x, s.y, s.w, s.h, 4)) {
        errors.push(`Crumble platform (${cp.x},${cp.y}) clips solid (${s.x},${s.y},${s.w}x${s.h})`);
      }
    }
    for (let j = i + 1; j < level.crumblePlatforms.length; j++) {
      const cp2 = level.crumblePlatforms[j];
      if (rectsOverlap(cp.x, cp.y, cp.w, cp.h, cp2.x, cp2.y, cp2.w, cp2.h, 2)) {
        errors.push(`Crumble platform (${cp.x},${cp.y}) overlaps crumble (${cp2.x},${cp2.y})`);
      }
    }
  }

  // 5. One-way balconies embedded inside solid spans
  for (const v of level.visuals) {
    if (!v.oneWay) continue;
    for (const s of level.solidSpans) {
      if (rectsOverlap(v.x, v.y, v.w, v.h, s.x, s.y, s.w, s.h, 6)) {
        errors.push(`One-way balcony (${v.x},${v.y},${v.w}x${v.h}) clips solid (${s.x},${s.y},${s.w}x${s.h})`);
      }
    }
  }

  // 6. Grounded entity checks (zero floating or wall-clipped spawns)
  const checkInsideSolid = (label, x, y) => {
    for (const s of level.solidSpans) {
      if (x > s.x + 2 && x < s.x + s.w - 2 && y - 24 > s.y + 2 && y - 24 < s.y + s.h - 2) {
        errors.push(`${label} (${x},${y}) body inside solid (${s.x},${s.y},${s.w}x${s.h})`);
      }
    }
  };

  for (const sh of level.shrines) {
    if (findSupportingSurface(sh.x, sh.y, surfaces, 6) < 0) {
      errors.push(`Shrine (${sh.x},${sh.y}) is not grounded on any surface`);
    }
    checkInsideSolid('Shrine', sh.x, sh.y);
  }
  for (const sw of level.runeSwitches) {
    if (findSupportingSurface(sw.x, sw.y, surfaces, 6) < 0) {
      errors.push(`RuneSwitch ${sw.id} (${sw.x},${sw.y}) is not grounded`);
    }
    checkInsideSolid(`RuneSwitch ${sw.id}`, sw.x, sw.y);
  }
  for (const cc of level.crystalCaches) {
    if (findSupportingSurface(cc.x, cc.y, surfaces, 6) < 0) {
      errors.push(`CrystalCache (${cc.x},${cc.y}) is not grounded`);
    }
    checkInsideSolid('CrystalCache', cc.x, cc.y);
  }
  if (findSupportingSurface(level.portal.x, level.portal.y, surfaces, 6) < 0) {
    errors.push(`Portal (${level.portal.x},${level.portal.y}) is not grounded`);
  }
  for (const e of level.enemies) {
    checkInsideSolid(`Enemy ${e.archetype ?? e.type}`, e.x, e.y);
    if (e.type !== 'wisp') {
      if (findSupportingSurface(e.x, e.y, surfaces, 6) < 0) {
        errors.push(`Ground enemy ${e.archetype ?? e.type}${e.isBoss ? ' (BOSS)' : ''} (${e.x},${e.y}) is floating / unsupported`);
      }
    }
  }

  // 7. Reachability BFS from spawn (pre-gate check for Rune Switches, post-gate for boss/portal)
  let spawnSurf = -1;
  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    if (s.kind !== 'solid') continue;
    if (level.spawn.x >= s.x && level.spawn.x <= s.x + s.w && level.spawn.y <= s.y + 4 && s.y - level.spawn.y <= 140) {
      if (spawnSurf < 0 || s.y < surfaces[spawnSurf].y) spawnSurf = i;
    }
  }
  if (spawnSurf < 0) {
    errors.push(`Spawn (${level.spawn.x},${level.spawn.y}) has no floor below within 140px`);
    return { errors, warnings, surfaceCount: surfaces.length };
  }

  const firstGateX = level.runeGates.length > 0 ? Math.min(...level.runeGates.map((g) => g.x)) : null;
  const preGateReach = runBfs(spawnSurf, surfaces, windUpdrafts, firstGateX);
  for (const sw of level.runeSwitches) {
    const idx = findSupportingSurface(sw.x, sw.y, surfaces, 6);
    if (idx < 0 || !preGateReach.has(idx)) {
      errors.push(`RuneSwitch ${sw.id} (${sw.x},${sw.y}) is NOT reachable before the gate`);
    }
  }

  const fullReach = runBfs(spawnSurf, surfaces, windUpdrafts, null);
  for (const sh of level.shrines) {
    const idx = findSupportingSurface(sh.x, sh.y, surfaces, 6);
    if (idx < 0 || !fullReach.has(idx)) warnings.push(`Shrine (${sh.x},${sh.y}) unreachable`);
  }
  for (const cc of level.crystalCaches) {
    const idx = findSupportingSurface(cc.x, cc.y, surfaces, 6);
    if (idx < 0 || !fullReach.has(idx)) warnings.push(`CrystalCache (${cc.x},${cc.y}) unreachable`);
  }
  const boss = level.enemies.find((e) => e.isBoss);
  if (boss) {
    const bIdx = findSupportingSurface(boss.x, boss.y, surfaces, 6);
    if (bIdx < 0 || !fullReach.has(bIdx)) errors.push(`Boss (${boss.x},${boss.y}) is NOT reachable from spawn`);
  }
  const pIdx = findSupportingSurface(level.portal.x, level.portal.y, surfaces, 6);
  if (pIdx < 0 || !fullReach.has(pIdx)) errors.push(`Portal (${level.portal.x},${level.portal.y}) is NOT reachable from spawn`);

  // 8. Bidirectional Climb-Back & Zero-Trap Check
  for (const i of fullReach) {
    if (surfaces[i].kind !== 'solid' && surfaces[i].kind !== 'oneWay') continue;
    const fromI = runBfs(i, surfaces, windUpdrafts, null);
    if (pIdx >= 0 && !fromI.has(pIdx)) {
      errors.push(`One-way trap: surface[${i}] (${surfaces[i].kind} ${surfaces[i].x},${surfaces[i].y}) cannot reach Portal`);
    }
  }
  if (level.runeSwitches.length > 0) {
    for (const i of preGateReach) {
      if (surfaces[i].kind !== 'solid' && surfaces[i].kind !== 'oneWay') continue;
      const fromPre = runBfs(i, surfaces, windUpdrafts, firstGateX);
      for (const sw of level.runeSwitches) {
        const swIdx = findSupportingSurface(sw.x, sw.y, surfaces, 6);
        if (swIdx >= 0 && !fromPre.has(swIdx)) {
          errors.push(`One-way pre-gate trap: surface[${i}] (${surfaces[i].kind} ${surfaces[i].x},${surfaces[i].y}) cannot reach RuneSwitch ${sw.id}`);
        }
      }
    }
  }
  for (const lowIdx of fullReach) {
    const low = surfaces[lowIdx];
    if (low.kind !== 'solid') continue;
    let fromLow = null;
    for (const highIdx of fullReach) {
      const high = surfaces[highIdx];
      if (high.kind !== 'oneWay') continue;
      if (low.y - high.y < 100) continue;
      const overlapX = Math.min(low.maxX, high.maxX) - Math.max(low.minX, high.minX);
      if (overlapX < 80) continue;
      if (fromLow === null) fromLow = runBfs(lowIdx, surfaces, windUpdrafts, null);
      if (!fromLow.has(highIdx)) {
        errors.push(`Cannot climb back up from lower floor (${low.x},${low.y}) to upper balcony (${high.x},${high.y})`);
      }
    }
  }

  // 9. Boss Arena Cleanliness (zero non-boss enemies inside [minX - 240, maxX])
  if (level.bossArena) {
    const { minX, maxX } = level.bossArena;
    for (const e of level.enemies) {
      if (e.isBoss) continue;
      if (e.x >= minX - 240 && e.x <= maxX) {
        errors.push(`Non-boss enemy ${e.archetype ?? e.type} (${e.x},${e.y}) sits inside Boss Arena buffer [${minX - 240}, ${maxX}]`);
      }
    }
  }

  return { errors, warnings, surfaceCount: surfaces.length };
}

const actsArg = process.argv.find((a) => a.startsWith('--acts='));
const filterActs = actsArg
  ? new Set(actsArg.slice(7).split(',').map((n) => parseInt(n.trim(), 10)).filter((n) => Number.isFinite(n)))
  : null;

const levels = loadLevels();
console.log(`5-Hero Jump Metrics: MAX_JUMP_H=${MAX_JUMP_H.toFixed(1)}px, SAFE_STEP_UP=${SAFE_MAX_STEP_UP}px, SAFE_FLAT_GAP=${SAFE_MAX_FLAT_GAP}px\n`);

let totalErrors = 0;
let totalWarnings = 0;

for (const lvl of levels) {
  const actNum = lvl.index + 1;
  if (filterActs && !filterActs.has(actNum)) continue;

  const res = validateAct(lvl);
  totalErrors += res.errors.length;
  totalWarnings += res.warnings.length;

  const status = res.errors.length === 0 ? 'PASS' : 'FAIL';
  console.log(`[${status}] Act ${actNum}: ${lvl.name} (${lvl.worldWidth}x${lvl.worldHeight}, ${res.surfaceCount} surfaces, ${res.errors.length} errors, ${res.warnings.length} warnings)`);
  for (const e of res.errors) console.log(`   ERROR: ${e}`);
  for (const w of res.warnings) console.log(`   WARN:  ${w}`);
}

console.log(`\nSummary: ${totalErrors} error(s), ${totalWarnings} warning(s).`);
process.exit(totalErrors === 0 ? 0 : 1);
