import type { TrackName } from '../systems/MusicSystem';
import type { BossVariant, EnemyArchetype, EnemyType } from '../types/game';
import { expandAllActsWithVerticality } from './expandLevels.ts';

export interface SolidFloorSpan {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface VisualPiece {
  x: number;
  y: number;
  w: number;
  h: number;
  style: 'wall' | 'bridge' | 'balcony';
  oneWay?: boolean;
  pillarOffsets?: number[];
  pillarBottomY?: number;
}

export interface EnemySpawnDef {
  type: EnemyType;
  archetype?: EnemyArchetype;
  x: number;
  y: number;
  patrol: number;
  isBoss?: boolean;
  bossVariant?: BossVariant;
}

export interface MovingPlatformDef {
  x: number;
  y: number;
  w: number;
  h: number;
  axis: 'x' | 'y';
  range: number;
  speed: number;
  tint?: number;
}

export interface CrumblePlatformDef {
  x: number;
  y: number;
  w: number;
  h: number;
  tint?: number;
}

export interface HazardZoneDef {
  kind: 'spikes' | 'ice_floor' | 'wind_updraft' | 'lava_geyser';
  x: number;
  y: number;
  w: number;
  h: number;
  periodMs?: number;
  activeMs?: number;
  offsetMs?: number;
}

export interface RuneSwitchDef {
  id: string;
  gateId: string;
  x: number;
  y: number;
}

export interface RuneGateDef {
  id: string;
  x: number;
  y: number;
  h: number;
  requiredSwitches: number;
  label: string;
}

export interface CrystalCacheDef {
  x: number;
  y: number;
  xpValue: number;
  healValue: number;
}

export interface AmbushArenaDef {
  id: string;
  triggerX: number;
  minX: number;
  maxX: number;
  floorY: number;
  waves: EnemySpawnDef[];
}

export interface LevelLandmarkDef {
  kind: 'archway' | 'banner' | 'torch' | 'rune_trail' | 'obelisk';
  x: number;
  y: number;
  color?: number;
  height?: number;
  dirX?: number;
  dirY?: number;
}

export interface LevelThemeAssets {
  bgKey: string;
  wallKey: string;
  ledgeKey: string;
  bridgeKey: string;
  pillarKey: string;
  crystalSmKey: string;
  shrineKey: string;
  portalKey: string;
  deepStoneKey: string;
  sporeColorA: number;
  sporeColorB: number;
  xpSparkColor: number;
  deepStoneTint: number;
  musicTrack: TrackName;
}

export interface LevelDefinition {
  index: number;
  name: string;
  subtitle: string;
  worldWidth: number;
  worldHeight: number;
  pitDeathY: number;
  difficultyMult: number;
  spawn: { x: number; y: number };
  theme: LevelThemeAssets;
  visuals: VisualPiece[];
  solidSpans: SolidFloorSpan[];
  movingPlatforms: MovingPlatformDef[];
  crumblePlatforms: CrumblePlatformDef[];
  hazards: HazardZoneDef[];
  runeSwitches: RuneSwitchDef[];
  runeGates: RuneGateDef[];
  crystalCaches: CrystalCacheDef[];
  ambushArenas: AmbushArenaDef[];
  landmarks?: LevelLandmarkDef[];
  bossArena?: {
    triggerX: number;
    minX: number;
    maxX: number;
    floorY: number;
  };
  shrines: Array<{ x: number; y: number }>;
  portal: { x: number; y: number };
  enemies: EnemySpawnDef[];
}

/**
 * 4 Extended, Zero-Clipping, 100%-Reachable Multi-Tier Acts (8200–9000px):
 * - Act I:   MOONLIT RUIN BRIDGE    (8200x760, diff 1.00x, Boss: Kargath)
 * - Act II:  THE OBSIDIAN SANCTUM   (8400x960, diff 1.45x, Boss: Malakor)
 * - Act III: THE FROZEN SPIRE       (8600x1120, diff 2.05x, Boss: Vexara)
 * - Act IV:  THE ASHEN CITADEL      (9000x960, diff 2.85x, Boss: Ignis)
 *
 * Clearance rules strictly enforced across every level:
 * - Every 2-story split has a wide >= 240px open drop-shaft at entrance & open exit shaft at end.
 * - Horizontal ferries sweep inside open chasms with >= 24px clearance from walls/slabs.
 * - Vertical elevators travel inside open shafts (>= 20px clearance) flush with lower/upper floors.
 * - Crumbling slabs have >= 24px gap from adjacent slabs and walls.
 */
const BASE_LEVELS: LevelDefinition[] = [
  // ============================================================================
  // ACT I: MOONLIT RUIN BRIDGE (6600x760, difficulty 1.00x — Start LV1)
  // 4-Beat Pacing: Broken Viaduct -> Split Sky Aqueduct/Canyon -> Chasm Ferry & Ambush -> Kargath Arena
  // ============================================================================
  {
    index: 0,
    name: 'MOONLIT RUIN BRIDGE',
    subtitle: 'ACT I - THE FALLEN APPROACH',
    worldWidth: 6600,
    worldHeight: 760,
    pitDeathY: 730,
    difficultyMult: 1.0,
    spawn: { x: 185, y: 396 },
    theme: {
      bgKey: 'bg_moonlit_ruins_wide',
      wallKey: 'env_moss_wall',
      ledgeKey: 'env_moss_ledge',
      bridgeKey: 'env_bridge_arch',
      pillarKey: 'env_pillar_col',
      crystalSmKey: 'env_crystal_sm',
      shrineKey: 'env_shrine',
      portalKey: 'env_portal_l1',
      deepStoneKey: 'tile_deep_l1',
      sporeColorA: 0x52ff88,
      sporeColorB: 0x62d6ff,
      xpSparkColor: 0x7dffaa,
      deepStoneTint: 0xffffff,
      musicTrack: 'bridge'
    },
    visuals: [
      // ZONE 1 (0..1580): Broken Viaduct — Intro & Safe Crumble Teaching
      { x: 0, y: 386, w: 128, h: 374, style: 'wall' },
      { x: 124, y: 468, w: 260, h: 292, style: 'wall' },
      { x: 384, y: 468, w: 280, h: 24, style: 'bridge' },
      { x: 664, y: 468, w: 320, h: 292, style: 'wall' },
      // Terraced climb (72px step) + Wisp sniper balcony (72px step)
      { x: 984, y: 396, w: 240, h: 364, style: 'wall' },
      { x: 760, y: 384, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },
      // Safe sunken terrace under intro crumbling ledge (x=1224..1580)
      { x: 1224, y: 532, w: 356, h: 228, style: 'wall' },

      // ZONE 2 (1580..3460): Split Route — High Sky Aqueduct vs Low Mossy Canyon
      // Entry Plaza (1580..1860, y=468) with clear upward sightline to High Road
      { x: 1580, y: 468, w: 280, h: 292, style: 'wall' },
      // Step-up balcony to High Road (468 -> 376 = 92px; also split step 440 -> 376)
      { x: 1700, y: 396, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 122], pillarBottomY: 472 },

      // High Road (pillar-supported aerial viaduct + sniper Wisp + upper Crystal Cache at x=2640)
      { x: 1880, y: 376, w: 500, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 250, 472], pillarBottomY: 596 },
      { x: 2496, y: 312, w: 320, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [26, 160, 294], pillarBottomY: 596 },
      { x: 2936, y: 376, w: 300, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [26, 274], pillarBottomY: 596 },

      // Low Road (heavy Sentinel/Crawler canyon + spike traps + flanking ledges + lower Cache)
      { x: 1860, y: 592, w: 1380, h: 168, style: 'wall' },
      { x: 2040, y: 516, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 596 },
      { x: 2040, y: 444, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 140], pillarBottomY: 596 },
      { x: 2420, y: 516, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 596 },
      { x: 2440, y: 444, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 140], pillarBottomY: 596 },
      { x: 2860, y: 516, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 596 },
      { x: 2880, y: 444, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 140], pillarBottomY: 596 },
      // Open exit climb (592 -> 516 -> 440) reuniting at Shrine #1
      { x: 3080, y: 516, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 122], pillarBottomY: 596 },

      // Rejoin Terrace & Shrine #1 (3240..3580)
      { x: 3240, y: 440, w: 340, h: 320, style: 'wall' },

      // ZONE 3 (3580..5140): Open Chasm Ferry (3580..4040) -> Optional Cache Perch -> Bridgehead Ambush
      { x: 4040, y: 468, w: 1100, h: 292, style: 'wall' },
      // Optional high crumble cache perch (pillar-supported balcony)
      { x: 4290, y: 268, w: 190, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [22, 168], pillarBottomY: 472 },
      // Tiered Ambush Arena balconies (4340..5100)
      { x: 4440, y: 384, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },
      { x: 4780, y: 384, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },

      // ZONE 4 (5140..6600): Sentinel Viaduct -> Pre-Boss Shrine -> Kargath's Bridge Arena
      { x: 5140, y: 468, w: 280, h: 24, style: 'bridge' },
      { x: 5420, y: 468, w: 1180, h: 292, style: 'wall' },
      // Symmetrical Kargath Arena balconies (dodge ground shockwaves!)
      { x: 5860, y: 380, w: 190, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 170], pillarBottomY: 472 },
      { x: 6180, y: 380, w: 190, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 170], pillarBottomY: 472 }
    ],
    solidSpans: [
      { x: 0, y: 386, w: 124, h: 374 },
      { x: 124, y: 468, w: 860, h: 292 },
      { x: 984, y: 396, w: 240, h: 364 },
      { x: 1224, y: 532, w: 356, h: 228 },
      { x: 1580, y: 468, w: 280, h: 292 },
      // Low Mossy Canyon
      { x: 1860, y: 592, w: 1380, h: 168 },
      // Rejoin Terrace
      { x: 3240, y: 440, w: 340, h: 320 },
      // Ferry landing through Portal
      { x: 4040, y: 468, w: 2560, h: 292 }
    ],
    movingPlatforms: [
      // Open chasm x=3580..4040 (460px wide). Platform w=116, range=120 -> sweeps 3632..3988 (>=52px clearance!)
      { x: 3810, y: 468, w: 116, h: 20, axis: 'x', range: 120, speed: 1.05 }
    ],
    crumblePlatforms: [
      // Zone 1 safe intro crumbling ledge over solid terrace y=532
      { x: 1280, y: 436, w: 96, h: 18 },
      // Zone 3 optional high climb to Crystal Cache (468 -> 392 -> 322 -> 268)
      { x: 4066, y: 392, w: 96, h: 18 },
      { x: 4178, y: 322, w: 96, h: 18 }
    ],
    hazards: [
      { kind: 'spikes', x: 2230, y: 572, w: 128, h: 20 },
      { kind: 'spikes', x: 2680, y: 572, w: 128, h: 20 }
    ],
    runeSwitches: [],
    runeGates: [],
    crystalCaches: [
      { x: 2650, y: 312, xpValue: 110, healValue: 0 },
      { x: 2480, y: 592, xpValue: 90, healValue: 0 },
      { x: 4385, y: 268, xpValue: 125, healValue: 0 }
    ],
    ambushArenas: [
      {
        id: 'l1_bridge_ambush',
        triggerX: 4500,
        minX: 4360,
        maxX: 5080,
        floorY: 468,
        waves: [
          { type: 'crawler', archetype: 'ruin_crawler', x: 4460, y: 468, patrol: 95 },
          { type: 'crawler', archetype: 'ruin_crawler', x: 4960, y: 468, patrol: 95 },
          { type: 'wisp', archetype: 'ruin_wisp', x: 4720, y: 255, patrol: 120 },
          { type: 'sentinel', archetype: 'ruin_sentinel', x: 4860, y: 468, patrol: 90 }
        ]
      }
    ],
    landmarks: [
      { kind: 'archway', x: 185, y: 468, color: 0x52ff88 },
      { kind: 'torch', x: 280, y: 468, color: 0x52ff88 },
      { kind: 'torch', x: 690, y: 468, color: 0xffae33 },
      { kind: 'banner', x: 1020, y: 396, color: 0x2b6e4a },
      // Zone 2 Split Landmark & Sightlines
      { kind: 'obelisk', x: 1640, y: 468, color: 0x62d6ff },
      { kind: 'rune_trail', x: 1740, y: 356, color: 0x62d6ff, dirX: 1, dirY: -0.4 },
      { kind: 'rune_trail', x: 1810, y: 508, color: 0xffae33, dirX: 0.4, dirY: 1 },
      { kind: 'torch', x: 3310, y: 440, color: 0x52ff88 },
      // Optional high crumble sightline
      { kind: 'rune_trail', x: 4088, y: 422, color: 0x62d6ff, dirX: 0.7, dirY: -0.8 },
      // Zone 3 Ambush Framing
      { kind: 'banner', x: 4410, y: 468, color: 0x8c2d3f },
      { kind: 'banner', x: 5030, y: 468, color: 0x8c2d3f },
      { kind: 'torch', x: 4460, y: 468, color: 0xffae33 },
      { kind: 'torch', x: 4980, y: 468, color: 0xffae33 },
      // Zone 4 Pre-Boss Threshold
      { kind: 'torch', x: 5560, y: 468, color: 0x52ff88 },
      { kind: 'archway', x: 5760, y: 468, color: 0xffae33 },
      { kind: 'torch', x: 5710, y: 468, color: 0xffae33 },
      { kind: 'torch', x: 5810, y: 468, color: 0xffae33 }
    ],
    shrines: [
      { x: 3380, y: 440 },
      { x: 5620, y: 468 }
    ],
    portal: { x: 6510, y: 468 },
    enemies: [
      // Zone 1: Broken Viaduct
      { type: 'sentinel', archetype: 'ruin_sentinel', x: 540, y: 468, patrol: 80 },
      { type: 'crawler', archetype: 'ruin_crawler', x: 780, y: 468, patrol: 85 },
      { type: 'wisp', archetype: 'ruin_wisp', x: 850, y: 265, patrol: 100 },
      { type: 'crawler', archetype: 'ruin_crawler', x: 1100, y: 396, patrol: 75 },
      { type: 'crawler', archetype: 'ruin_crawler', x: 1380, y: 532, patrol: 95 },

      // Zone 2: High Aqueduct
      { type: 'crawler', archetype: 'ruin_crawler', x: 2100, y: 376, patrol: 105 },
      { type: 'sentinel', archetype: 'ruin_sentinel', x: 2590, y: 312, patrol: 65 },
      { type: 'wisp', archetype: 'ruin_wisp', x: 2440, y: 210, patrol: 95 },
      { type: 'crawler', archetype: 'ruin_crawler', x: 3070, y: 376, patrol: 80 },

      // Zone 2: Low Canyon
      { type: 'crawler', archetype: 'ruin_crawler', x: 2040, y: 592, patrol: 95 },
      { type: 'wisp', archetype: 'ruin_wisp', x: 2360, y: 445, patrol: 105 },
      { type: 'sentinel', archetype: 'ruin_sentinel', x: 2540, y: 592, patrol: 85 },
      { type: 'sentinel', archetype: 'ruin_sentinel', x: 2940, y: 592, patrol: 95 },
      { type: 'wisp', archetype: 'ruin_wisp', x: 2960, y: 472, patrol: 95 },

      // Zone 3: Ferry Landing
      { type: 'wisp', archetype: 'ruin_wisp', x: 3810, y: 310, patrol: 110 },
      { type: 'crawler', archetype: 'ruin_crawler', x: 4220, y: 468, patrol: 95 },

      // Zone 4: Viaduct & Kargath Boss Arena
      { type: 'sentinel', archetype: 'ruin_sentinel', x: 5280, y: 468, patrol: 85 },
      { type: 'wisp', archetype: 'ruin_wisp', x: 5340, y: 265, patrol: 100 },
      { type: 'sentinel', archetype: 'ruin_sentinel', x: 6260, y: 468, patrol: 185, isBoss: true, bossVariant: 'bridge_warden' }
    ]
  },

  // ============================================================================
  // ACT II: THE OBSIDIAN SANCTUM (6800x960, difficulty 1.45x — Start LV3)
  // 4-Beat Pacing: Blood-Moon Nave -> Twin-Tier Cathedral & 2-Switch Gate -> Choir Ambush -> Malakor Throne
  // ============================================================================
  {
    index: 1,
    name: 'THE OBSIDIAN SANCTUM',
    subtitle: 'ACT II - BLOOD-MOON CATACOMBS',
    worldWidth: 6800,
    worldHeight: 960,
    pitDeathY: 930,
    difficultyMult: 1.45,
    spawn: { x: 185, y: 400 },
    theme: {
      bgKey: 'bg_obsidian_sanctum_wide',
      wallKey: 'l2_stone_wall',
      ledgeKey: 'l2_stone_ledge',
      bridgeKey: 'l2_bridge_arch',
      pillarKey: 'l2_pillar_col',
      crystalSmKey: 'l2_crystal_sm',
      shrineKey: 'l2_shrine',
      portalKey: 'env_portal_l2',
      deepStoneKey: 'tile_deep_l2',
      sporeColorA: 0xd96bff,
      sporeColorB: 0xff6b85,
      xpSparkColor: 0xf48cff,
      deepStoneTint: 0xffffff,
      musicTrack: 'sanctum'
    },
    visuals: [
      // ZONE 1 (0..1460): Blood-Moon Nave
      { x: 0, y: 386, w: 128, h: 574, style: 'wall' },
      { x: 124, y: 468, w: 460, h: 492, style: 'wall' },
      { x: 584, y: 468, w: 280, h: 24, style: 'bridge' },
      { x: 864, y: 468, w: 300, h: 492, style: 'wall' },
      { x: 1164, y: 396, w: 296, h: 564, style: 'wall' },
      { x: 960, y: 312, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 472 },

      // ZONE 2 (1460..4560): Twin-Tier Cathedral & 2-Switch Obsidian Gate
      // Open 300px drop-shaft at x=1460..1760 with stepped climb-back balconies (84px steps)
      { x: 1500, y: 488, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 1530, y: 572, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 1560, y: 656, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },

      // Upper Belfry (pillar-supported balconies, y=468 -> 404 -> 336) leading to Rune Switch #1 (x=3420, y=336)
      { x: 1760, y: 468, w: 580, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 290, 552], pillarBottomY: 744 },
      { x: 2340, y: 404, w: 600, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 220, 410, 572], pillarBottomY: 744 },
      { x: 2940, y: 336, w: 660, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 230, 430, 632], pillarBottomY: 744 },
      // Return upper walkway to lift shaft (x=3600..4020, y=468)
      { x: 3600, y: 468, w: 420, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 210, 392], pillarBottomY: 744 },

      // Lower Blood Crypt (y=740) leading to Rune Switch #2 (x=3520, y=740)
      { x: 1460, y: 740, w: 2840, h: 220, style: 'wall' },
      // Midpoint Blood Crypt climb-back stairwell (x=2500..2740, 84px steps up to Upper Belfry y=404)
      { x: 2520, y: 656, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 2540, y: 572, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 2560, y: 488, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      // Fallback stepped climb balconies in the open lift shaft (x=4020..4300, 84px steps)
      { x: 4060, y: 656, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 4080, y: 572, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 4100, y: 488, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },

      // Obsidian Gate Wing (x=4300..4760)
      { x: 4300, y: 468, w: 460, h: 492, style: 'wall' },

      // ZONE 3 (4760..5480): 3-Tier Cathedral Choir Ambush Arena
      { x: 4760, y: 468, w: 720, h: 492, style: 'wall' },
      { x: 4860, y: 382, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },
      { x: 5200, y: 382, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },
      { x: 5030, y: 304, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },

      // ZONE 4 (5480..6800): Obsidian Bridge -> Pre-Boss Shrine -> Malakor's Throne Hall
      { x: 5480, y: 468, w: 280, h: 24, style: 'bridge' },
      { x: 5760, y: 468, w: 1040, h: 492, style: 'wall' },
      { x: 6100, y: 382, w: 190, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 170], pillarBottomY: 472 },
      { x: 6420, y: 382, w: 190, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 170], pillarBottomY: 472 }
    ],
    solidSpans: [
      { x: 0, y: 386, w: 124, h: 574 },
      { x: 124, y: 468, w: 1040, h: 492 },
      { x: 1164, y: 396, w: 296, h: 564 },
      // Lower Blood Crypt
      { x: 1460, y: 740, w: 2840, h: 220 },
      // Gate through Boss Hall
      { x: 4300, y: 468, w: 2500, h: 492 }
    ],
    movingPlatforms: [
      // Open lift shaft x=4020..4300 (280px wide). Platform w=116, y=604, range=116 -> sweeps 488..720 (top=488, bot=740 -> zero clipping!)
      { x: 4160, y: 604, w: 116, h: 20, axis: 'y', range: 116, speed: 1.15, tint: 0xd98cff }
    ],
    crumblePlatforms: [
      { x: 2220, y: 668, w: 96, h: 18, tint: 0xb089c7 },
      { x: 2920, y: 668, w: 96, h: 18, tint: 0xb089c7 }
    ],
    hazards: [
      { kind: 'spikes', x: 2204, y: 720, w: 128, h: 20 },
      { kind: 'spikes', x: 2904, y: 720, w: 128, h: 20 }
    ],
    runeSwitches: [
      { id: 'l2_sw_upper', gateId: 'l2_gate', x: 3420, y: 336 },
      { id: 'l2_sw_lower', gateId: 'l2_gate', x: 3520, y: 740 }
    ],
    runeGates: [
      { id: 'l2_gate', x: 4460, y: 468, h: 160, requiredSwitches: 2, label: 'OBSIDIAN GATE' }
    ],
    crystalCaches: [
      { x: 3120, y: 336, xpValue: 130, healValue: 0 },
      { x: 2660, y: 740, xpValue: 125, healValue: 0 }
    ],
    ambushArenas: [
      {
        id: 'l2_choir_ambush',
        triggerX: 4960,
        minX: 4780,
        maxX: 5460,
        floorY: 468,
        waves: [
          { type: 'crawler', archetype: 'shadow_stalker', x: 4860, y: 468, patrol: 95 },
          { type: 'crawler', archetype: 'void_lancer', x: 5360, y: 468, patrol: 95 },
          { type: 'wisp', archetype: 'blood_acolyte', x: 5120, y: 215, patrol: 120 },
          { type: 'sentinel', archetype: 'obsidian_bulwark', x: 5260, y: 468, patrol: 90 }
        ]
      }
    ],
    landmarks: [
      { kind: 'archway', x: 185, y: 468, color: 0xd96bff },
      { kind: 'banner', x: 320, y: 468, color: 0x6e1f4c },
      { kind: 'torch', x: 640, y: 468, color: 0xd96bff },
      { kind: 'obelisk', x: 1360, y: 396, color: 0xd96bff },
      // Sightlines pointing up to Switch 1 and down to Switch 2
      { kind: 'rune_trail', x: 1520, y: 396, color: 0x62d6ff, dirX: 1, dirY: 0 },
      { kind: 'rune_trail', x: 1490, y: 470, color: 0xff6b85, dirX: 0.3, dirY: 1 },
      { kind: 'torch', x: 3370, y: 336, color: 0x62d6ff },
      { kind: 'torch', x: 3470, y: 740, color: 0xff6b85 },
      // Gate & Ambush framing
      { kind: 'torch', x: 4410, y: 468, color: 0xd96bff },
      { kind: 'banner', x: 4820, y: 468, color: 0x6e1f4c },
      { kind: 'banner', x: 5420, y: 468, color: 0x6e1f4c },
      // Pre-Boss Threshold
      { kind: 'torch', x: 5830, y: 468, color: 0xd96bff },
      { kind: 'archway', x: 6000, y: 468, color: 0xff6b85 },
      { kind: 'torch', x: 5950, y: 468, color: 0xff6b85 },
      { kind: 'torch', x: 6050, y: 468, color: 0xff6b85 }
    ],
    shrines: [
      { x: 2480, y: 404 },
      { x: 4620, y: 468 },
      { x: 5880, y: 468 }
    ],
    portal: { x: 6700, y: 468 },
    enemies: [
      // Zone 1: Blood-Moon Nave
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 500, y: 468, patrol: 80 },
      { type: 'crawler', archetype: 'shadow_stalker', x: 760, y: 468, patrol: 85 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 1030, y: 215, patrol: 95 },
      { type: 'crawler', archetype: 'void_lancer', x: 1290, y: 396, patrol: 80 },

      // Zone 2: Upper Belfry
      { type: 'crawler', archetype: 'shadow_stalker', x: 1960, y: 468, patrol: 95 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 2180, y: 280, patrol: 95 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 2740, y: 404, patrol: 85 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 3040, y: 220, patrol: 100 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 3260, y: 336, patrol: 80 },

      // Zone 2: Lower Blood Crypt
      { type: 'crawler', archetype: 'shadow_stalker', x: 1900, y: 740, patrol: 105 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 2260, y: 615, patrol: 105 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 2560, y: 740, patrol: 95 },
      { type: 'crawler', archetype: 'void_lancer', x: 3200, y: 740, patrol: 95 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 3760, y: 740, patrol: 95 },

      // Zone 4: Obsidian Bridge & Malakor Throne Hall
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 5620, y: 468, patrol: 85 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 5680, y: 255, patrol: 100 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 6420, y: 468, patrol: 185, isBoss: true, bossVariant: 'obsidian_overlord' }
    ]
  },

  // ============================================================================
  // ACT III: THE FROZEN SPIRE (6800x1120, difficulty 2.05x — Start LV5)
  // 4-Beat Pacing: Glacial Base & Updraft Tower -> Split Frozen Parapets/Vault -> Ice Ferry & Ambush -> Vexara Summit
  // ============================================================================
  {
    index: 2,
    name: 'THE FROZEN SPIRE',
    subtitle: 'ACT III - GLACIAL PARAPETS',
    worldWidth: 6800,
    worldHeight: 1120,
    pitDeathY: 1090,
    difficultyMult: 2.05,
    spawn: { x: 185, y: 860 },
    theme: {
      bgKey: 'bg_frozen_spire_wide',
      wallKey: 'l3_stone_wall',
      ledgeKey: 'l3_stone_ledge',
      bridgeKey: 'l3_bridge_arch',
      pillarKey: 'l3_pillar_col',
      crystalSmKey: 'l3_crystal_sm',
      shrineKey: 'l3_shrine',
      portalKey: 'env_portal_l3',
      deepStoneKey: 'tile_deep_l3',
      sporeColorA: 0x8ceeff,
      sporeColorB: 0xe6fbff,
      xpSparkColor: 0x72e4ff,
      deepStoneTint: 0xffffff,
      musicTrack: 'spire'
    },
    visuals: [
      // ZONE 1 (0..1760): Glacial Base & Vertical Updraft Tower
      { x: 0, y: 858, w: 128, h: 262, style: 'wall' },
      { x: 124, y: 940, w: 1220, h: 180, style: 'wall' },
      // Fallback stepped climb balconies in the updraft shaft (x=1140..1340)
      { x: 1140, y: 852, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 122], pillarBottomY: 944 },
      { x: 1190, y: 764, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 122], pillarBottomY: 944 },
      { x: 1240, y: 676, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 122], pillarBottomY: 944 },

      // ZONE 2 (1760..3960): Mid-Spire Switchback, Optional Sub-Zero Vault & High Frozen Parapets
      { x: 1380, y: 676, w: 480, h: 444, style: 'wall' },
      { x: 1860, y: 648, w: 420, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [26, 210, 394], pillarBottomY: 904 },
      // Optional Low Sub-Zero Vault (x=1860..2480, y=900)
      { x: 1860, y: 900, w: 620, h: 220, style: 'wall' },
      { x: 2300, y: 816, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 142], pillarBottomY: 904 },
      { x: 2300, y: 732, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 142], pillarBottomY: 904 },
      // Open vertical lift shaft fallback ledge (x=2280..2520)
      { x: 2320, y: 560, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 142], pillarBottomY: 732 },

      // High Frozen Parapets (grounded spire cliffs, x=2520..3960, y=468 -> 384)
      { x: 2520, y: 468, w: 660, h: 652, style: 'wall' },
      { x: 3180, y: 384, w: 780, h: 736, style: 'wall' },
      // Optional High Peak Cache perch reachable via updraft (x=3210..3320, pillar-supported balcony)
      { x: 3340, y: 232, w: 220, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [26, 194], pillarBottomY: 388 },

      // ZONE 3 (3960..5480): Open Sky-Chasm Ice Ferry (3960..4420) & Glacial Ambush Arena
      { x: 4420, y: 384, w: 200, h: 736, style: 'wall' },
      { x: 4620, y: 452, w: 140, h: 668, style: 'wall' },
      { x: 4760, y: 520, w: 720, h: 600, style: 'wall' },
      // 3-Tier Glacial Ambush balconies
      { x: 4860, y: 434, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },
      { x: 5200, y: 434, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },
      { x: 5030, y: 354, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },

      // ZONE 4 (5480..6800): Icy Causeway -> Pre-Boss Shrine -> Vexara's Summit Arena
      { x: 5480, y: 520, w: 280, h: 24, style: 'bridge' },
      { x: 5760, y: 520, w: 1040, h: 600, style: 'wall' },
      { x: 6100, y: 432, w: 190, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 170], pillarBottomY: 524 },
      { x: 6420, y: 432, w: 190, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 170], pillarBottomY: 524 }
    ],
    solidSpans: [
      { x: 0, y: 858, w: 124, h: 262 },
      { x: 124, y: 940, w: 1220, h: 180 },
      // Mid-Spire cliff (grounded)
      { x: 1380, y: 676, w: 480, h: 444 },
      // Optional Sub-Zero Vault
      { x: 1860, y: 900, w: 620, h: 220 },
      // High Frozen Parapets (grounded)
      { x: 2520, y: 468, w: 660, h: 652 },
      { x: 3180, y: 384, w: 780, h: 736 },
      // Descent stairs (grounded)
      { x: 4420, y: 384, w: 200, h: 736 },
      { x: 4620, y: 452, w: 140, h: 668 },
      // Ambush & Vexara Summit
      { x: 4760, y: 520, w: 2040, h: 600 }
    ],
    movingPlatforms: [
      // Open vertical frost lift shaft x=2280..2520 (240px wide). Sweeps 482..634 (bottom 654 <= 720, zero clipping!)
      { x: 2400, y: 558, w: 116, h: 20, axis: 'y', range: 76, speed: 1.1, tint: 0x7ceeff },
      // Open chasm x=3960..4420 (460px wide). Sweeps 4012..4368 (>= 52px clearance!)
      { x: 4190, y: 384, w: 116, h: 20, axis: 'x', range: 120, speed: 1.2, tint: 0x7ceeff }
    ],
    crumblePlatforms: [
      { x: 2880, y: 388, w: 96, h: 18, tint: 0x8cd2e8 }
    ],
    hazards: [
      { kind: 'wind_updraft', x: 1160, y: 660, w: 130, h: 280 },
      { kind: 'wind_updraft', x: 3210, y: 190, w: 110, h: 194 },
      { kind: 'ice_floor', x: 2680, y: 460, w: 420, h: 12 },
      { kind: 'ice_floor', x: 3360, y: 376, w: 540, h: 12 },
      { kind: 'ice_floor', x: 5500, y: 512, w: 240, h: 12 },
      { kind: 'spikes', x: 1980, y: 880, w: 128, h: 20 }
    ],
    runeSwitches: [],
    runeGates: [],
    crystalCaches: [
      { x: 2160, y: 900, xpValue: 140, healValue: 0 },
      { x: 3450, y: 232, xpValue: 170, healValue: 0 }
    ],
    ambushArenas: [
      {
        id: 'l3_ice_ambush',
        triggerX: 4960,
        minX: 4780,
        maxX: 5460,
        floorY: 520,
        waves: [
          { type: 'crawler', archetype: 'frost_hopper', x: 4860, y: 520, patrol: 95 },
          { type: 'crawler', archetype: 'frost_hopper', x: 5360, y: 520, patrol: 95 },
          { type: 'wisp', archetype: 'cryo_seer', x: 5120, y: 265, patrol: 120 },
          { type: 'sentinel', archetype: 'frost_knight', x: 5260, y: 520, patrol: 95 }
        ]
      }
    ],
    landmarks: [
      { kind: 'archway', x: 185, y: 940, color: 0x7ceeff },
      { kind: 'torch', x: 280, y: 940, color: 0x7ceeff },
      { kind: 'obelisk', x: 1120, y: 940, color: 0x8ceeff },
      { kind: 'rune_trail', x: 1225, y: 870, color: 0x7ceeff, dirX: 0, dirY: -1 },
      { kind: 'rune_trail', x: 1810, y: 710, color: 0x62d6ff, dirX: 0.4, dirY: 1 },
      { kind: 'torch', x: 2610, y: 468, color: 0x7ceeff },
      { kind: 'rune_trail', x: 3265, y: 340, color: 0xe6fbff, dirX: 0, dirY: -1 },
      { kind: 'banner', x: 4820, y: 520, color: 0x26638c },
      { kind: 'banner', x: 5420, y: 520, color: 0x26638c },
      { kind: 'torch', x: 5830, y: 520, color: 0x7ceeff },
      { kind: 'archway', x: 6000, y: 520, color: 0x8ceeff },
      { kind: 'torch', x: 5950, y: 520, color: 0x8ceeff },
      { kind: 'torch', x: 6050, y: 520, color: 0x8ceeff }
    ],
    shrines: [
      { x: 2660, y: 468 },
      { x: 5880, y: 520 }
    ],
    portal: { x: 6700, y: 520 },
    enemies: [
      // Zone 1: Glacial Base
      { type: 'crawler', archetype: 'frost_hopper', x: 520, y: 940, patrol: 95 },
      { type: 'sentinel', archetype: 'glacial_goliath', x: 820, y: 940, patrol: 90 },
      { type: 'wisp', archetype: 'cryo_seer', x: 960, y: 760, patrol: 105 },

      // Zone 2: Mid-Spire & Sub-Zero Vault
      { type: 'crawler', archetype: 'frost_hopper', x: 1620, y: 676, patrol: 95 },
      { type: 'wisp', archetype: 'cryo_seer', x: 1960, y: 520, patrol: 105 },
      { type: 'sentinel', archetype: 'glacial_goliath', x: 2220, y: 900, patrol: 80 },

      // Zone 2: High Frozen Parapets
      { type: 'sentinel', archetype: 'frost_knight', x: 2940, y: 468, patrol: 90 },
      { type: 'wisp', archetype: 'cryo_seer', x: 3080, y: 290, patrol: 105 },
      { type: 'crawler', archetype: 'frost_hopper', x: 3560, y: 384, patrol: 95 },
      { type: 'sentinel', archetype: 'glacial_goliath', x: 3800, y: 384, patrol: 85 },

      // Zone 3: Sky-Chasm & Causeway
      { type: 'wisp', archetype: 'cryo_seer', x: 4190, y: 230, patrol: 110 },
      { type: 'sentinel', archetype: 'frost_knight', x: 5620, y: 520, patrol: 85 },
      { type: 'wisp', archetype: 'cryo_seer', x: 5680, y: 310, patrol: 100 },

      // Zone 4: Vexara Summit Arena
      { type: 'sentinel', archetype: 'glacial_goliath', x: 6420, y: 520, patrol: 185, isBoss: true, bossVariant: 'glacial_archon' }
    ]
  },

  // ============================================================================
  // ACT IV: THE ASHEN CITADEL (7000x960, difficulty 2.85x — Start LV7)
  // 4-Beat Pacing: Collapsing Causeway & Ferry -> High Rampart/Molten Foundry & Seal Gate -> Ember Gauntlet -> Behemoth Caldera
  // ============================================================================
  {
    index: 3,
    name: 'THE ASHEN CITADEL',
    subtitle: 'ACT IV - THRONE OF EMBERS',
    worldWidth: 7000,
    worldHeight: 960,
    pitDeathY: 930,
    difficultyMult: 2.85,
    spawn: { x: 185, y: 400 },
    theme: {
      bgKey: 'bg_ashen_citadel_wide',
      wallKey: 'l4_stone_wall',
      ledgeKey: 'l4_stone_ledge',
      bridgeKey: 'l4_bridge_arch',
      pillarKey: 'l4_pillar_col',
      crystalSmKey: 'l4_crystal_sm',
      shrineKey: 'l4_shrine',
      portalKey: 'env_portal_l4',
      deepStoneKey: 'tile_deep_l4',
      sporeColorA: 0xffae33,
      sporeColorB: 0xff4d3b,
      xpSparkColor: 0xffcf59,
      deepStoneTint: 0xffffff,
      musicTrack: 'citadel'
    },
    visuals: [
      // ZONE 1 (0..1820): Collapsing Obsidian Causeway & Lava Ferry
      { x: 0, y: 386, w: 128, h: 574, style: 'wall' },
      { x: 124, y: 468, w: 596, h: 492, style: 'wall' },
      // Mid-Bastion Shrine island (x=1500..1820)
      { x: 1500, y: 468, w: 320, h: 492, style: 'wall' },

      // ZONE 2 (1820..4620): Split High Rampart vs Molten Foundry & Citadel Seal Gate
      // Wide open 280px drop-shaft at x=1820..2100 with stepped climb-back balconies (80px steps)
      { x: 1860, y: 500, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 1880, y: 580, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 1900, y: 660, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },

      // High Rampart (two pillar-supported Citadel Rampart balconies split by 90px geyser chasm at x=2630..2720)
      { x: 2100, y: 440, w: 530, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 265, 502], pillarBottomY: 744 },
      { x: 2720, y: 440, w: 1320, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 280, 540, 800, 1060, 1292], pillarBottomY: 744 },

      // Molten Foundry (y=740)
      { x: 1820, y: 740, w: 2500, h: 220, style: 'wall' },
      { x: 2440, y: 656, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 744 },
      // Midpoint Foundry climb-back stairwell (x=3040..3260, 80px steps up to High Rampart y=440)
      { x: 3040, y: 660, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 3060, y: 580, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 3080, y: 500, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },

      // Open vertical lift shaft fallback ledges (x=4040..4320, 80px steps)
      { x: 4080, y: 660, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 4090, y: 580, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 4100, y: 500, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },

      // Gate Chamber (x=4320..4860)
      { x: 4320, y: 440, w: 540, h: 520, style: 'wall' },

      // ZONE 3 (4860..5660): Ember Lockdown Gauntlet Arena
      { x: 4860, y: 520, w: 800, h: 440, style: 'wall' },
      { x: 4960, y: 432, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },
      { x: 5360, y: 432, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },
      { x: 5160, y: 352, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },

      // ZONE 4 (5660..7000): Infernal Bridge -> Pre-Boss Shrine -> Behemoth Caldera
      { x: 5660, y: 520, w: 280, h: 24, style: 'bridge' },
      { x: 5940, y: 520, w: 1060, h: 440, style: 'wall' },
      { x: 6260, y: 430, w: 190, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 170], pillarBottomY: 524 },
      { x: 6580, y: 430, w: 190, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 170], pillarBottomY: 524 }
    ],
    solidSpans: [
      { x: 0, y: 386, w: 124, h: 574 },
      { x: 124, y: 468, w: 596, h: 492 },
      // Mid-Bastion
      { x: 1500, y: 468, w: 320, h: 492 },
      // Molten Foundry
      { x: 1820, y: 740, w: 2500, h: 220 },
      // Gate Chamber through Portal
      { x: 4320, y: 440, w: 540, h: 520 },
      { x: 4860, y: 520, w: 2140, h: 440 }
    ],
    movingPlatforms: [
      // Open lava chasm x=1040..1500 (460px wide). Sweeps 1092..1448 (>= 52px clear!)
      { x: 1270, y: 468, w: 116, h: 20, axis: 'x', range: 120, speed: 1.2, tint: 0xff8c42 },
      // Open lift shaft x=4040..4320 (280px wide). Sweeps 464..712 (bottom 732 <= 740, zero clipping!)
      { x: 4180, y: 588, w: 116, h: 20, axis: 'y', range: 124, speed: 1.15, tint: 0xff8c42 }
    ],
    crumblePlatforms: [
      { x: 756, y: 468, w: 96, h: 18, tint: 0x8f5b4a },
      { x: 892, y: 468, w: 96, h: 18, tint: 0x8f5b4a }
    ],
    hazards: [
      { kind: 'lava_geyser', x: 842, y: 310, w: 44, h: 650, periodMs: 3600, activeMs: 1100, offsetMs: 0 },
      { kind: 'lava_geyser', x: 2660, y: 260, w: 44, h: 180, periodMs: 3600, activeMs: 1050, offsetMs: 1200 },
      { kind: 'lava_geyser', x: 2880, y: 520, w: 44, h: 220, periodMs: 3400, activeMs: 1050, offsetMs: 900 },
      { kind: 'lava_geyser', x: 5770, y: 320, w: 44, h: 200, periodMs: 3500, activeMs: 1000, offsetMs: 600 },
      { kind: 'spikes', x: 2300, y: 720, w: 128, h: 20 },
      { kind: 'spikes', x: 3420, y: 720, w: 128, h: 20 }
    ],
    runeSwitches: [
      { id: 'l4_sw_foundry', gateId: 'l4_gate', x: 3760, y: 740 }
    ],
    runeGates: [
      { id: 'l4_gate', x: 4480, y: 440, h: 160, requiredSwitches: 1, label: 'CITADEL SEAL' }
    ],
    crystalCaches: [
      { x: 3120, y: 440, xpValue: 165, healValue: 0 },
      { x: 2480, y: 740, xpValue: 155, healValue: 0 }
    ],
    ambushArenas: [
      {
        id: 'l4_ember_gauntlet',
        triggerX: 5040,
        minX: 4880,
        maxX: 5620,
        floorY: 520,
        waves: [
          { type: 'crawler', archetype: 'cinder_imp', x: 4960, y: 520, patrol: 95 },
          { type: 'crawler', archetype: 'cinder_imp', x: 5520, y: 520, patrol: 95 },
          { type: 'wisp', archetype: 'ember_pyromancer', x: 5250, y: 295, patrol: 120 },
          { type: 'sentinel', archetype: 'infernal_knight', x: 5400, y: 520, patrol: 100 }
        ]
      }
    ],
    landmarks: [
      { kind: 'archway', x: 185, y: 468, color: 0xff8c42 },
      { kind: 'torch', x: 280, y: 468, color: 0xffae33 },
      { kind: 'obelisk', x: 1740, y: 468, color: 0xff784f },
      // Sightlines pointing down to Foundry Switch and right to Rampart
      { kind: 'rune_trail', x: 1860, y: 470, color: 0xff784f, dirX: 0.3, dirY: 1 },
      { kind: 'rune_trail', x: 1940, y: 400, color: 0xffcf59, dirX: 1, dirY: 0 },
      { kind: 'torch', x: 3710, y: 740, color: 0xffae33 },
      { kind: 'torch', x: 4430, y: 440, color: 0xff8c42 },
      { kind: 'banner', x: 4920, y: 520, color: 0x8a2819 },
      { kind: 'banner', x: 5580, y: 520, color: 0x8a2819 },
      { kind: 'torch', x: 5990, y: 520, color: 0xffae33 },
      { kind: 'archway', x: 6160, y: 520, color: 0xff4d3b },
      { kind: 'torch', x: 6110, y: 520, color: 0xff4d3b },
      { kind: 'torch', x: 6210, y: 520, color: 0xff4d3b }
    ],
    shrines: [
      { x: 1660, y: 468 },
      { x: 4680, y: 440 },
      { x: 6040, y: 520 }
    ],
    portal: { x: 6900, y: 520 },
    enemies: [
      // Zone 1: Causeway
      { type: 'crawler', archetype: 'cinder_imp', x: 460, y: 468, patrol: 95 },
      { type: 'wisp', archetype: 'ember_pyromancer', x: 1270, y: 310, patrol: 105 },

      // Zone 2: High Rampart
      { type: 'crawler', archetype: 'cinder_imp', x: 2440, y: 440, patrol: 95 },
      { type: 'sentinel', archetype: 'infernal_knight', x: 2940, y: 440, patrol: 95 },
      { type: 'wisp', archetype: 'ember_pyromancer', x: 3140, y: 260, patrol: 105 },
      { type: 'sentinel', archetype: 'infernal_knight', x: 3740, y: 440, patrol: 90 },

      // Zone 2: Molten Foundry
      { type: 'crawler', archetype: 'cinder_imp', x: 2140, y: 740, patrol: 95 },
      { type: 'wisp', archetype: 'ember_pyromancer', x: 2520, y: 590, patrol: 100 },
      { type: 'sentinel', archetype: 'infernal_knight', x: 3060, y: 740, patrol: 95 },
      { type: 'crawler', archetype: 'cinder_imp', x: 3600, y: 740, patrol: 90 },

      // Zone 4: Infernal Bridge & Behemoth Caldera
      { type: 'sentinel', archetype: 'infernal_knight', x: 5720, y: 520, patrol: 80 },
      { type: 'wisp', archetype: 'ember_pyromancer', x: 5800, y: 310, patrol: 100 },
      { type: 'sentinel', archetype: 'infernal_knight', x: 6580, y: 520, patrol: 190, isBoss: true, bossVariant: 'infernal_behemoth' }
    ]
  },

  // ============================================================================
  // ACT V: THE HAUNTED CRYPT (6400x960, difficulty 3.1x — Start LV9)
  // 4-Beat Pacing: Ossuary Gatehouse -> Drop-Shaft / Sunken Ossuary & Crypt Seal -> Lockdown Ambush -> Grave Keeper
  // ============================================================================
  {
    index: 4,
    name: 'THE HAUNTED CRYPT',
    subtitle: 'ACT V - SANCTUM OF BONES',
    worldWidth: 6400,
    worldHeight: 960,
    pitDeathY: 930,
    difficultyMult: 3.1,
    spawn: { x: 185, y: 400 },
    theme: {
      bgKey: 'bg_haunted_crypt_wide',
      wallKey: 'l5_stone_wall',
      ledgeKey: 'l5_stone_ledge',
      bridgeKey: 'l5_bridge_arch',
      pillarKey: 'l5_pillar_col',
      crystalSmKey: 'l5_crystal_sm',
      shrineKey: 'l5_shrine',
      portalKey: 'env_portal_l5',
      deepStoneKey: 'tile_deep_l5',
      sporeColorA: 0x45e8c8,
      sporeColorB: 0x52ff9a,
      xpSparkColor: 0x8effdc,
      deepStoneTint: 0xffffff,
      musicTrack: 'crypt'
    },
    visuals: [
      // ZONE 1 (0..1460): Ossuary Gatehouse
      { x: 0, y: 386, w: 128, h: 574, style: 'wall' },
      { x: 124, y: 468, w: 460, h: 492, style: 'wall' },
      { x: 584, y: 468, w: 280, h: 24, style: 'bridge' },
      { x: 864, y: 468, w: 296, h: 492, style: 'wall' },
      { x: 960, y: 382, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 472 },
      // Sunken tomb terrace beneath safe intro crumbling crypt slab
      { x: 1160, y: 540, w: 300, h: 420, style: 'wall' },

      // ZONE 2 (1460..4220): Catacomb Drop-Shaft, Upper Catwalk vs Sunken Ossuary & Crypt Seal
      // Open 280px drop-shaft at x=1460..1740 with stepped climb-back balconies (84px steps)
      { x: 1490, y: 488, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 1515, y: 572, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 1540, y: 656, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },

      // Upper Catwalk (pillar-supported balconies, y=468 -> 404)
      { x: 1740, y: 468, w: 580, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 290, 552], pillarBottomY: 744 },
      { x: 2320, y: 404, w: 940, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 250, 470, 690, 912], pillarBottomY: 744 },
      { x: 3260, y: 468, w: 400, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 200, 372], pillarBottomY: 744 },

      // Sunken Ossuary (y=740)
      { x: 1460, y: 740, w: 2480, h: 220, style: 'wall' },
      { x: 2140, y: 656, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 744 },
      // Midpoint Ossuary climb-back stairwell (x=2700..2940, 84px steps up to Upper Catwalk y=404)
      { x: 2700, y: 656, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 2720, y: 572, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 2740, y: 488, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },

      // Open vertical Ossuary Lift Shaft fallback ledges (x=3660..3940, 84px steps)
      { x: 3700, y: 656, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 3710, y: 572, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },
      { x: 3720, y: 488, w: 170, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 150], pillarBottomY: 744 },

      // Crypt Seal Gate Wing (x=3940..4400)
      { x: 3940, y: 468, w: 460, h: 492, style: 'wall' },

      // ZONE 3 (4400..5140): Ossuary Lockdown Ambush Arena
      { x: 4400, y: 468, w: 740, h: 492, style: 'wall' },
      { x: 4500, y: 382, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },
      { x: 4860, y: 382, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },
      { x: 4680, y: 304, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 472 },

      // ZONE 4 (5140..6400): Lantern Viaduct -> Pre-Boss Shrine -> Grave Keeper's Sanctum
      { x: 5140, y: 468, w: 280, h: 24, style: 'bridge' },
      { x: 5420, y: 468, w: 980, h: 492, style: 'wall' },
      // Grave Keeper multi-balcony arena (dodge Grave Eruption & break Soul Tether!)
      { x: 5720, y: 376, w: 200, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [22, 178], pillarBottomY: 472 },
      { x: 6060, y: 376, w: 200, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [22, 178], pillarBottomY: 472 }
    ],
    solidSpans: [
      { x: 0, y: 386, w: 124, h: 574 },
      { x: 124, y: 468, w: 1036, h: 492 },
      { x: 1160, y: 540, w: 300, h: 420 },
      // Sunken Ossuary
      { x: 1460, y: 740, w: 2480, h: 220 },
      // Gate Chamber through Portal
      { x: 3940, y: 468, w: 2460, h: 492 }
    ],
    movingPlatforms: [
      // Open vertical Ossuary Lift shaft x=3660..3940 (280px wide). Sweeps 464..712 (bottom 732 <= 740, zero clipping!)
      { x: 3800, y: 588, w: 116, h: 20, axis: 'y', range: 124, speed: 1.15, tint: 0x45e8c8 }
    ],
    crumblePlatforms: [
      // Safe intro crumbling crypt slab over sunken terrace y=540
      { x: 1220, y: 436, w: 96, h: 18, tint: 0x5c8079 },
      // Crumbling slabs spanning Sunken Ossuary spike trenches
      { x: 2540, y: 668, w: 96, h: 18, tint: 0x5c8079 },
      { x: 3140, y: 668, w: 96, h: 18, tint: 0x5c8079 }
    ],
    hazards: [
      { kind: 'spikes', x: 2524, y: 720, w: 128, h: 20 },
      { kind: 'spikes', x: 3124, y: 720, w: 128, h: 20 }
    ],
    runeSwitches: [
      { id: 'l5_sw_ossuary', gateId: 'l5_gate', x: 3420, y: 740 }
    ],
    runeGates: [
      { id: 'l5_gate', x: 4100, y: 468, h: 160, requiredSwitches: 1, label: 'CRYPT SEAL' }
    ],
    crystalCaches: [
      { x: 3040, y: 404, xpValue: 180, healValue: 0 },
      { x: 2360, y: 740, xpValue: 170, healValue: 0 }
    ],
    ambushArenas: [
      {
        id: 'l5_ossuary_ambush',
        triggerX: 4580,
        minX: 4420,
        maxX: 5120,
        floorY: 468,
        waves: [
          { type: 'crawler', archetype: 'crypt_skeleton', x: 4500, y: 468, patrol: 95 },
          { type: 'crawler', archetype: 'crypt_skeleton', x: 5020, y: 468, patrol: 95 },
          { type: 'wisp', archetype: 'blood_acolyte', x: 4770, y: 245, patrol: 120 },
          { type: 'sentinel', archetype: 'obsidian_bulwark', x: 4920, y: 468, patrol: 95 }
        ]
      }
    ],
    landmarks: [
      { kind: 'archway', x: 185, y: 468, color: 0x45e8c8 },
      { kind: 'torch', x: 280, y: 468, color: 0x45e8c8 },
      { kind: 'obelisk', x: 1410, y: 540, color: 0x45e8c8 },
      // Sightlines pointing right to Upper Catwalk and down to Ossuary Switch
      { kind: 'rune_trail', x: 1520, y: 400, color: 0x8effdc, dirX: 1, dirY: 0 },
      { kind: 'rune_trail', x: 1490, y: 470, color: 0x45e8c8, dirX: 0.3, dirY: 1 },
      { kind: 'torch', x: 3370, y: 740, color: 0x52ff9a },
      { kind: 'torch', x: 4050, y: 468, color: 0x45e8c8 },
      { kind: 'banner', x: 4460, y: 468, color: 0x1b5e54 },
      { kind: 'banner', x: 5080, y: 468, color: 0x1b5e54 },
      { kind: 'torch', x: 5450, y: 468, color: 0x45e8c8 },
      { kind: 'archway', x: 5620, y: 468, color: 0x52ff9a },
      { kind: 'torch', x: 5570, y: 468, color: 0x52ff9a },
      { kind: 'torch', x: 5670, y: 468, color: 0x52ff9a }
    ],
    shrines: [
      { x: 2420, y: 404 },
      { x: 4260, y: 468 },
      { x: 5500, y: 468 }
    ],
    portal: { x: 6310, y: 468 },
    enemies: [
      // Zone 1: Ossuary Gatehouse
      { type: 'crawler', archetype: 'crypt_skeleton', x: 520, y: 468, patrol: 85 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 1030, y: 240, patrol: 100 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 1320, y: 540, patrol: 85 },

      // Zone 2: Upper Catwalk
      { type: 'crawler', archetype: 'crypt_skeleton', x: 1980, y: 468, patrol: 95 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 2240, y: 280, patrol: 100 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 2820, y: 404, patrol: 90 },
      { type: 'crawler', archetype: 'crypt_skeleton', x: 3440, y: 468, patrol: 85 },

      // Zone 2: Sunken Ossuary
      { type: 'crawler', archetype: 'crypt_skeleton', x: 1940, y: 740, patrol: 100 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 2240, y: 590, patrol: 105 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 2840, y: 740, patrol: 90 },
      { type: 'crawler', archetype: 'crypt_skeleton', x: 3320, y: 740, patrol: 95 },

      // Zone 4: Lantern Viaduct & Grave Keeper's Sanctum
      { type: 'crawler', archetype: 'crypt_skeleton', x: 5260, y: 468, patrol: 85 },
      { type: 'wisp', archetype: 'blood_acolyte', x: 5300, y: 270, patrol: 100 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 6060, y: 468, patrol: 185, isBoss: true, bossVariant: 'grave_keeper' }
    ]
  },

  // ============================================================================
  // ACT VI: THE CURSED SPIRE (6800x1120, difficulty 3.4x — Start LV10)
  // 4-Beat Pacing: Twilight Courtyard/Updraft -> Cursed Cloister & 2-Switch Raven Seal -> Ferry Gauntlet -> Raven Lord
  // ============================================================================
  {
    index: 5,
    name: 'THE CURSED SPIRE',
    subtitle: 'ACT VI - THRONE OF THE RAVEN LORD',
    worldWidth: 6800,
    worldHeight: 1120,
    pitDeathY: 1090,
    difficultyMult: 3.4,
    spawn: { x: 185, y: 860 },
    theme: {
      bgKey: 'bg_cursed_spire_wide',
      wallKey: 'l6_stone_wall',
      ledgeKey: 'l6_stone_ledge',
      bridgeKey: 'l6_bridge_arch',
      pillarKey: 'l6_pillar_col',
      crystalSmKey: 'l6_crystal_sm',
      shrineKey: 'l6_shrine',
      portalKey: 'env_portal_l6',
      deepStoneKey: 'tile_deep_l6',
      sporeColorA: 0xb47dff,
      sporeColorB: 0xffd25a,
      xpSparkColor: 0xd9a8ff,
      deepStoneTint: 0xffffff,
      musicTrack: 'hollow_spire'
    },
    visuals: [
      // ZONE 1 (0..1760): Twilight Courtyard & Vertical Spire Ascent
      { x: 0, y: 858, w: 128, h: 262, style: 'wall' },
      { x: 124, y: 940, w: 1220, h: 180, style: 'wall' },
      // Fallback stepped climb balconies in the wind updraft shaft (x=1140..1340)
      { x: 1140, y: 852, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 122], pillarBottomY: 944 },
      { x: 1190, y: 764, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 122], pillarBottomY: 944 },
      { x: 1240, y: 676, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 122], pillarBottomY: 944 },

      // ZONE 2 (1760..4460): Cursed Cloister, High Raven Belfry & 2-Switch Raven Seal
      { x: 1380, y: 676, w: 480, h: 444, style: 'wall' },
      { x: 1860, y: 648, w: 400, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [26, 200, 374], pillarBottomY: 904 },
      // Lower Cursed Cloister (x=1860..2480, y=900) holding Rune Switch #2 (2220, 900)
      { x: 1860, y: 900, w: 620, h: 220, style: 'wall' },
      { x: 2300, y: 816, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 142], pillarBottomY: 904 },
      { x: 2300, y: 732, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 142], pillarBottomY: 904 },
      // Fallback balcony in open vertical lift shaft (x=2260..2520)
      { x: 2310, y: 560, w: 160, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [18, 142], pillarBottomY: 732 },

      // Upper Sky-Bridge Parapets (grounded spire cliffs, x=2520..4600, y=468 -> 384)
      { x: 2520, y: 468, w: 640, h: 652, style: 'wall' },
      { x: 3160, y: 384, w: 1440, h: 736, style: 'wall' },
      // Step-up balcony alongside wind updraft to High Raven Belfry (68px steps)
      { x: 3200, y: 316, w: 140, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 120], pillarBottomY: 388 },
      // High Raven Belfry (x=3320..3660, y=248) holding Rune Switch #1 (3560, 248, pillar-supported balcony)
      { x: 3320, y: 248, w: 340, h: 18, style: 'balcony', oneWay: true, pillarOffsets: [28, 170, 312], pillarBottomY: 388 },

      // ZONE 3 (4600..5820): Sky-Chasm Ferry & Final Spire Ambush (zero cliff overlap)
      { x: 5060, y: 384, w: 160, h: 736, style: 'wall' },
      { x: 5220, y: 452, w: 120, h: 668, style: 'wall' },
      { x: 5340, y: 520, w: 480, h: 600, style: 'wall' },
      { x: 5390, y: 432, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },
      { x: 5620, y: 432, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },

      // ZONE 4 (5820..6800): Pre-Boss Shrine -> Raven Lord's 3-Tier Spire Throne
      { x: 5820, y: 520, w: 980, h: 600, style: 'wall' },
      // Signature 3-Tier Raven Lord Boss Arena (dodge Flock of Curses & claim Dark Tribute runes!)
      { x: 6060, y: 432, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },
      { x: 6260, y: 368, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 },
      { x: 6460, y: 432, w: 180, h: 16, style: 'balcony', oneWay: true, pillarOffsets: [20, 160], pillarBottomY: 524 }
    ],
    solidSpans: [
      { x: 0, y: 858, w: 124, h: 262 },
      { x: 124, y: 940, w: 1220, h: 180 },
      // Mid-Spire cliff (grounded)
      { x: 1380, y: 676, w: 480, h: 444 },
      // Lower Cursed Cloister (Switch #2)
      { x: 1860, y: 900, w: 620, h: 220 },
      // Upper Sky-Bridge Parapets & Raven Seal Gate (grounded)
      { x: 2520, y: 468, w: 640, h: 652 },
      { x: 3160, y: 384, w: 1440, h: 736 },
      // Ferry landing & Descent (grounded, zero overlap)
      { x: 5060, y: 384, w: 160, h: 736 },
      { x: 5220, y: 452, w: 120, h: 668 },
      // Ambush & Raven Lord Throne Arena
      { x: 5340, y: 520, w: 1460, h: 600 }
    ],
    movingPlatforms: [
      // Open vertical lift shaft x=2260..2520 (260px wide). Sweeps 482..630 (bottom 650, zero clipping!)
      { x: 2390, y: 556, w: 116, h: 20, axis: 'y', range: 74, speed: 1.15, tint: 0xb47dff },
      // Open sky-chasm x=4600..5060 (460px wide). Sweeps 4652..5008 (>= 52px clearance!)
      { x: 4830, y: 384, w: 116, h: 20, axis: 'x', range: 120, speed: 1.25, tint: 0xb47dff }
    ],
    crumblePlatforms: [],
    hazards: [
      { kind: 'wind_updraft', x: 1160, y: 660, w: 130, h: 280 },
      { kind: 'wind_updraft', x: 3180, y: 210, w: 110, h: 174 },
      { kind: 'spikes', x: 2040, y: 880, w: 128, h: 20 }
    ],
    runeSwitches: [
      { id: 'l6_sw_belfry', gateId: 'l6_gate', x: 3560, y: 248 },
      { id: 'l6_sw_cloister', gateId: 'l6_gate', x: 2220, y: 900 }
    ],
    runeGates: [
      { id: 'l6_gate', x: 4340, y: 384, h: 160, requiredSwitches: 2, label: 'RAVEN SEAL' }
    ],
    crystalCaches: [
      { x: 1960, y: 900, xpValue: 190, healValue: 0 },
      { x: 3400, y: 248, xpValue: 200, healValue: 0 }
    ],
    ambushArenas: [
      {
        id: 'l6_spire_ambush',
        triggerX: 5480,
        minX: 5350,
        maxX: 5830,
        floorY: 520,
        waves: [
          { type: 'crawler', archetype: 'void_lancer', x: 5400, y: 520, patrol: 90 },
          { type: 'crawler', archetype: 'shadow_stalker', x: 5760, y: 520, patrol: 90 },
          { type: 'wisp', archetype: 'cryo_seer', x: 5580, y: 290, patrol: 120 },
          { type: 'sentinel', archetype: 'infernal_knight', x: 5680, y: 520, patrol: 90 }
        ]
      }
    ],
    landmarks: [
      { kind: 'archway', x: 185, y: 940, color: 0xb47dff },
      { kind: 'torch', x: 280, y: 940, color: 0xffd25a },
      { kind: 'obelisk', x: 1120, y: 940, color: 0xb47dff },
      { kind: 'rune_trail', x: 1225, y: 870, color: 0xb47dff, dirX: 0, dirY: -1 },
      { kind: 'rune_trail', x: 1810, y: 710, color: 0xffd25a, dirX: 0.4, dirY: 1 },
      { kind: 'torch', x: 2170, y: 900, color: 0xffd25a },
      { kind: 'rune_trail', x: 3235, y: 340, color: 0xb47dff, dirX: 0, dirY: -1 },
      { kind: 'torch', x: 3510, y: 248, color: 0xffd25a },
      { kind: 'torch', x: 4290, y: 384, color: 0xb47dff },
      { kind: 'banner', x: 5380, y: 520, color: 0x3b1f5e },
      { kind: 'banner', x: 5800, y: 520, color: 0x3b1f5e },
      { kind: 'torch', x: 5850, y: 520, color: 0xffd25a },
      { kind: 'archway', x: 6000, y: 520, color: 0xb47dff },
      { kind: 'torch', x: 5950, y: 520, color: 0xb47dff },
      { kind: 'torch', x: 6050, y: 520, color: 0xffd25a }
    ],
    shrines: [
      { x: 2660, y: 468 },
      { x: 4500, y: 384 },
      { x: 5900, y: 520 }
    ],
    portal: { x: 6710, y: 520 },
    enemies: [
      // Zone 1: Twilight Courtyard
      { type: 'crawler', archetype: 'void_lancer', x: 520, y: 940, patrol: 95 },
      { type: 'wisp', archetype: 'cryo_seer', x: 780, y: 740, patrol: 105 },
      { type: 'sentinel', archetype: 'infernal_knight', x: 960, y: 940, patrol: 90 },

      // Zone 2: Mid-Spire & Cursed Cloister
      { type: 'crawler', archetype: 'shadow_stalker', x: 1620, y: 676, patrol: 95 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 2120, y: 900, patrol: 80 },

      // Zone 2: Upper Sky-Bridges & Raven Belfry
      { type: 'sentinel', archetype: 'infernal_knight', x: 2920, y: 468, patrol: 90 },
      { type: 'wisp', archetype: 'ember_pyromancer', x: 3080, y: 270, patrol: 105 },
      { type: 'crawler', archetype: 'void_lancer', x: 3480, y: 248, patrol: 80 },
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 3880, y: 384, patrol: 90 },
      { type: 'wisp', archetype: 'cryo_seer', x: 4080, y: 220, patrol: 105 },

      // Zone 3: Sky-Chasm Ferry
      { type: 'wisp', archetype: 'ember_pyromancer', x: 4830, y: 230, patrol: 110 },

      // Zone 4: Raven Lord's 3-Tier Spire Throne
      { type: 'sentinel', archetype: 'obsidian_bulwark', x: 6480, y: 520, patrol: 185, isBoss: true, bossVariant: 'raven_lord' }
    ]
  }
];

export const LEVELS: LevelDefinition[] = expandAllActsWithVerticality(BASE_LEVELS);
