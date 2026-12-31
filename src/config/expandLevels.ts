import type {
  EnemyArchetype,
  EnemyType
} from '../types/game';
import type {
  CrystalCacheDef,
  EnemySpawnDef,
  HazardZoneDef,
  LevelDefinition,
  LevelLandmarkDef,
  MovingPlatformDef,
  SolidFloorSpan,
  VisualPiece
} from './levels';

const EXPAND_WING_WIDTH = 6260;

const ACT_Y_SHIFT = [360, 260, 140, 260, 260, 140];

const ACT_ENEMY_ROSTER: Array<{
  crawler: EnemyArchetype;
  wisp: EnemyArchetype;
  sentinel: EnemyArchetype;
}> = [
  { crawler: 'ruin_crawler', wisp: 'ruin_wisp', sentinel: 'ruin_sentinel' },
  { crawler: 'shadow_stalker', wisp: 'blood_acolyte', sentinel: 'obsidian_bulwark' },
  { crawler: 'frost_hopper', wisp: 'cryo_seer', sentinel: 'glacial_goliath' },
  { crawler: 'cinder_imp', wisp: 'ember_pyromancer', sentinel: 'infernal_knight' },
  { crawler: 'crypt_skeleton', wisp: 'blood_acolyte', sentinel: 'obsidian_bulwark' },
  { crawler: 'void_lancer', wisp: 'cryo_seer', sentinel: 'obsidian_bulwark' }
];

function balcony(x: number, y: number, w: number, floorY: number): VisualPiece {
  const offsets: number[] = [];
  if (w >= 260) {
    offsets.push(36, Math.round(w - 36));
  } else if (w >= 140) {
    offsets.push(Math.round(w / 2));
  }
  return {
    x,
    y,
    w,
    h: 22,
    style: 'balcony',
    oneWay: true,
    pillarOffsets: offsets,
    pillarBottomY: floorY
  };
}

function makeEnemy(
  type: EnemyType,
  archetype: EnemyArchetype,
  x: number,
  y: number,
  patrol: number
): EnemySpawnDef {
  return { type, archetype, x, y, patrol };
}

/**
 * Expands every Act to ~2x length with a multi-story vertical climb tower,
 * high-altitude sky-bridge ferry, split canyon with 3 bidirectional <= 76px
 * stairwells, a calm Pre-Boss Sanctuary Shrine, and a dedicated 1024px locked Boss Arena.
 */
export function expandAllActsWithVerticality(baseLevels: LevelDefinition[]): LevelDefinition[] {
  return baseLevels.map((lvl, idx) => {
    const yShift = ACT_Y_SHIFT[idx] ?? 260;
    const newWorldHeight = lvl.worldHeight + yShift;
    const oldBoss = lvl.enemies.find((e) => e.isBoss);
    const oldFloorY = oldBoss ? oldBoss.y : lvl.portal.y;
    const F = oldFloorY + yShift;

    // Pick splice point just before the original boss chamber
    const spliceX = Math.max(2400, (oldBoss ? oldBoss.x : lvl.worldWidth - 600) - 520);
    const newWorldWidth = spliceX + EXPAND_WING_WIDTH;
    const roster = ACT_ENEMY_ROSTER[idx] ?? ACT_ENEMY_ROSTER[0];

    // Shift & clamp existing solid spans
    const solidSpans: SolidFloorSpan[] = [];
    for (const s of lvl.solidSpans) {
      if (s.x >= spliceX) continue;
      const clampedW = Math.min(s.w, spliceX - s.x);
      if (clampedW <= 20) continue;
      const newY = s.y + yShift;
      solidSpans.push({
        x: s.x,
        y: newY,
        w: clampedW,
        h: newWorldHeight - newY
      });
    }

    // Shift & clamp existing visuals
    const visuals: VisualPiece[] = [];
    for (const v of lvl.visuals) {
      if (v.x >= spliceX) continue;
      const clampedW = Math.min(v.w, spliceX - v.x);
      if (clampedW <= 20) continue;
      const newY = v.y + yShift;
      const copy: VisualPiece = {
        ...v,
        y: newY,
        w: clampedW,
        h: v.style === 'wall' ? newWorldHeight - newY : v.h
      };
      if (v.pillarBottomY !== undefined) {
        copy.pillarBottomY = v.pillarBottomY + yShift;
      }
      if (v.pillarOffsets) {
        copy.pillarOffsets = v.pillarOffsets.filter((off) => off > 12 && off < clampedW - 12);
      }
      visuals.push(copy);
    }

    // Shift existing interactive elements strictly before spliceX
    const movingPlatforms: MovingPlatformDef[] = lvl.movingPlatforms
      .filter((m) => m.x < spliceX - 180)
      .map((m) => ({ ...m, y: m.y + yShift }));

    const crumblePlatforms = lvl.crumblePlatforms
      .filter((c) => c.x + c.w < spliceX - 24)
      .map((c) => ({ ...c, y: c.y + yShift }));

    const hazards: HazardZoneDef[] = lvl.hazards
      .filter((h) => h.x + h.w < spliceX - 20)
      .map((h) => ({ ...h, y: h.y + yShift }));

    const runeSwitches = lvl.runeSwitches
      .filter((sw) => sw.x < spliceX - 20)
      .map((sw) => ({ ...sw, y: sw.y + yShift }));

    const runeGates = lvl.runeGates
      .filter((g) => g.x < spliceX - 20)
      .map((g) => ({ ...g, y: g.y + yShift }));

    const crystalCaches: CrystalCacheDef[] = lvl.crystalCaches
      .filter((cc) => cc.x < spliceX - 20)
      .map((cc) => ({ ...cc, y: cc.y + yShift }));

    const ambushArenas = lvl.ambushArenas
      .filter((a) => a.maxX < spliceX - 20)
      .map((a) => ({
        ...a,
        floorY: a.floorY + yShift,
        waves: a.waves.map((w) => ({ ...w, y: w.y + yShift }))
      }));

    const landmarks: LevelLandmarkDef[] = (lvl.landmarks ?? [])
      .filter((l) => l.x < spliceX - 20)
      .map((l) => ({ ...l, y: l.y + yShift }));

    const shrines = lvl.shrines
      .filter((sh) => sh.x < spliceX - 40)
      .map((sh) => ({ x: sh.x, y: sh.y + yShift }));

    // Keep pre-splice non-boss enemies only
    const enemies: EnemySpawnDef[] = lvl.enemies
      .filter((e) => !e.isBoss && e.x < spliceX - 60)
      .map((e) => ({ ...e, y: e.y + yShift }));

    // ------------------------------------------------------------------------
    // NEW +6260px MULTI-STORY VERTICAL WING
    // ------------------------------------------------------------------------
    const B = spliceX;
    const wingFloorW = EXPAND_WING_WIDTH;
    solidSpans.push({ x: B, y: F, w: wingFloorW, h: newWorldHeight - F });
    visuals.push({ x: B, y: F, w: wingFloorW, h: newWorldHeight - F, style: 'wall' });

    // Segment A (B..B+1360): 5-Story Vertical Climb Tower
    visuals.push(
      balcony(B + 120, F - 76, 300, F),
      balcony(B + 880, F - 76, 300, F),
      balcony(B + 240, F - 152, 300, F),
      balcony(B + 760, F - 152, 300, F),
      balcony(B + 120, F - 228, 320, F),
      balcony(B + 840, F - 228, 320, F),
      balcony(B + 260, F - 304, 320, F),
      balcony(B + 720, F - 304, 320, F),
      balcony(B + 380, F - 380, 600, F)
    );
    hazards.push({
      kind: 'wind_updraft',
      x: B + 36,
      y: F - 420,
      w: 68,
      h: 420
    });
    shrines.push({ x: B + 680, y: F - 380 });
    crystalCaches.push({
      x: B + 540,
      y: F - 380,
      xpValue: Math.round(140 * lvl.difficultyMult),
      healValue: 35
    });
    landmarks.push(
      { kind: 'archway', x: B + 60, y: F, height: 150 },
      { kind: 'banner', x: B + 440, y: F - 380, color: lvl.theme.xpSparkColor },
      { kind: 'banner', x: B + 920, y: F - 380, color: lvl.theme.xpSparkColor },
      { kind: 'rune_trail', x: B + 70, y: F - 120, dirX: 0, dirY: -1, color: lvl.theme.xpSparkColor }
    );
    enemies.push(
      makeEnemy('crawler', roster.crawler, B + 280, F, 140),
      makeEnemy('sentinel', roster.sentinel, B + 680, F, 120),
      makeEnemy('crawler', roster.crawler, B + 1020, F - 76, 95),
      makeEnemy('wisp', roster.wisp, B + 620, F - 210, 120),
      makeEnemy('crawler', roster.crawler, B + 380, F - 228, 95),
      makeEnemy('wisp', roster.wisp, B + 960, F - 350, 110)
    );

    // Segment B (B+1360..B+2900): High-Altitude Sky-Bridge & Ferry
    visuals.push(
      // Left stairwell climb-back (F -> F-380)
      balcony(B + 1400, F - 76, 200, F),
      balcony(B + 1500, F - 152, 200, F),
      balcony(B + 1600, F - 228, 200, F),
      balcony(B + 1700, F - 304, 200, F),
      // Upper sky-bridges with ferry gap
      balcony(B + 1460, F - 380, 420, F),
      balcony(B + 2360, F - 380, 460, F),
      // Right stairwell climb-back (F -> F-380)
      balcony(B + 2420, F - 304, 200, F),
      balcony(B + 2520, F - 228, 200, F),
      balcony(B + 2620, F - 152, 200, F),
      balcony(B + 2720, F - 76, 200, F)
    );
    movingPlatforms.push({
      x: B + 2120,
      y: F - 304,
      w: 120,
      h: 22,
      axis: 'x',
      range: 180,
      speed: 1.15,
      tint: lvl.theme.xpSparkColor
    });
    landmarks.push(
      { kind: 'torch', x: B + 1500, y: F - 380, color: lvl.theme.sporeColorA },
      { kind: 'torch', x: B + 2780, y: F - 380, color: lvl.theme.sporeColorA },
      { kind: 'obelisk', x: B + 2120, y: F, color: lvl.theme.xpSparkColor }
    );
    enemies.push(
      makeEnemy('crawler', roster.crawler, B + 1850, F, 160),
      makeEnemy('sentinel', roster.sentinel, B + 2180, F, 130),
      makeEnemy('wisp', roster.wisp, B + 2060, F - 180, 140),
      makeEnemy('crawler', roster.crawler, B + 1660, F - 380, 120),
      makeEnemy('crawler', roster.crawler, B + 2590, F - 380, 130),
      makeEnemy('wisp', roster.wisp, B + 2300, F - 430, 110)
    );

    // Segment C (B+2900..B+4480): Multi-Tier Split Canyon (3 Bidirectional Stairwells)
    visuals.push(
      // Stairwell 1
      balcony(B + 2980, F - 76, 200, F),
      balcony(B + 3100, F - 152, 260, F),
      balcony(B + 3240, F - 228, 200, F),
      // Upper ridge span
      balcony(B + 3380, F - 304, 600, F),
      // Mid canyon walkway
      balcony(B + 3500, F - 152, 380, F),
      // Stairwell 2 (center)
      balcony(B + 3620, F - 76, 200, F),
      balcony(B + 3620, F - 228, 200, F),
      // Stairwell 3 (right)
      balcony(B + 3980, F - 228, 200, F),
      balcony(B + 4080, F - 152, 220, F),
      balcony(B + 4220, F - 76, 200, F)
    );
    shrines.push({ x: B + 3680, y: F });
    crystalCaches.push({
      x: B + 3680,
      y: F - 304,
      xpValue: Math.round(160 * lvl.difficultyMult),
      healValue: 40
    });
    landmarks.push(
      { kind: 'archway', x: B + 3680, y: F, height: 120 },
      { kind: 'torch', x: B + 3420, y: F - 304, color: lvl.theme.sporeColorB },
      { kind: 'torch', x: B + 3940, y: F - 304, color: lvl.theme.sporeColorB }
    );
    enemies.push(
      makeEnemy('crawler', roster.crawler, B + 3280, F, 140),
      makeEnemy('sentinel', roster.sentinel, B + 4020, F, 130),
      makeEnemy('crawler', roster.crawler, B + 3220, F - 152, 85),
      makeEnemy('wisp', roster.wisp, B + 3520, F - 210, 120),
      makeEnemy('crawler', roster.crawler, B + 3820, F - 304, 100),
      makeEnemy('wisp', roster.wisp, B + 4180, F - 230, 110)
    );

    // Segment D (B+4480..B+5160): Calm Pre-Boss Sanctuary & Shrine (ZERO enemies)
    shrines.push({ x: B + 4760, y: F });
    landmarks.push(
      { kind: 'obelisk', x: B + 4580, y: F, color: lvl.theme.xpSparkColor },
      { kind: 'torch', x: B + 4700, y: F, color: lvl.theme.sporeColorA },
      { kind: 'torch', x: B + 4820, y: F, color: lvl.theme.sporeColorA },
      { kind: 'rune_trail', x: B + 4920, y: F - 44, dirX: 1, dirY: 0, color: lvl.theme.xpSparkColor }
    );

    // Segment E (B+5160..B+6184): Dedicated 1024px Locked Boss Arena (ZERO non-boss enemies)
    const arenaMinX = B + 5160;
    const arenaMaxX = B + 6184;
    const arenaTriggerX = B + 5280;
    visuals.push(
      balcony(arenaMinX + 70, F - 82, 180, F),
      balcony(arenaMaxX - 250, F - 82, 180, F)
    );
    landmarks.push(
      { kind: 'archway', x: arenaMinX, y: F, height: 180 },
      { kind: 'banner', x: arenaMinX + 120, y: F, color: lvl.theme.xpSparkColor },
      { kind: 'banner', x: arenaMaxX - 120, y: F, color: lvl.theme.xpSparkColor },
      { kind: 'torch', x: arenaMinX + 260, y: F, color: lvl.theme.sporeColorA },
      { kind: 'torch', x: arenaMaxX - 260, y: F, color: lvl.theme.sporeColorA }
    );

    if (oldBoss) {
      enemies.push({
        ...oldBoss,
        x: arenaMinX + 740,
        y: F,
        patrol: 220
      });
    }

    return {
      ...lvl,
      worldWidth: newWorldWidth,
      worldHeight: newWorldHeight,
      pitDeathY: newWorldHeight - 30,
      spawn: { x: lvl.spawn.x, y: lvl.spawn.y + yShift },
      bossArena: {
        triggerX: arenaTriggerX,
        minX: arenaMinX,
        maxX: arenaMaxX,
        floorY: F
      },
      visuals,
      solidSpans,
      movingPlatforms,
      crumblePlatforms,
      hazards,
      runeSwitches,
      runeGates,
      crystalCaches,
      ambushArenas,
      landmarks,
      shrines,
      portal: { x: arenaMinX + 910, y: F },
      enemies
    };
  });
}
