import Phaser from 'phaser';
import { COLORS } from '../config/gameConfig';
import { BOSS_SPECS } from '../config/bosses';
import { audioSystem } from '../systems/AudioSystem';
import type { VFXSystem } from '../systems/VFXSystem';
import type { BossHudInfo, BossVariant, EnemyArchetype, EnemyType } from '../types/game';
import type { PlayableHero } from './Hero';

interface EnemyStats {
  maxHp: number;
  speed: number;
  detectRange: number;
  attackRange: number;
  damage: number;
  attackCooldownMs: number;
  windupMs: number;
  knockbackResist: number;
  accentColor: number;
  scale: number;
}

interface BossProfile {
  name: string;
  title: string;
  maxHp: number;
  scale: number;
  baseTint: number;
  phase2Tint: number;
  accentColor: number;
  damage: number;
  speed: number;
  detectRange: number;
  attackRange: number;
  knockbackResist: number;
  rotation: BossMove[];
}

type BossMove = 'slam' | 'charge' | 'volley' | 'leap';

const BOSS_PROFILES: Record<BossVariant, BossProfile> = {
  bridge_warden: {
    name: BOSS_SPECS.bridge_warden.name,
    title: BOSS_SPECS.bridge_warden.title,
    maxHp: BOSS_SPECS.bridge_warden.maxHp,
    scale: 2.0,
    baseTint: 0x7cffc4,
    phase2Tint: 0x4bffa0,
    accentColor: BOSS_SPECS.bridge_warden.accentColor,
    damage: BOSS_SPECS.bridge_warden.damage,
    speed: BOSS_SPECS.bridge_warden.speed,
    detectRange: BOSS_SPECS.bridge_warden.detectRange,
    attackRange: BOSS_SPECS.bridge_warden.attackRange,
    knockbackResist: BOSS_SPECS.bridge_warden.knockbackResist,
    rotation: ['slam', 'charge', 'volley']
  },
  obsidian_overlord: {
    name: BOSS_SPECS.obsidian_overlord.name,
    title: BOSS_SPECS.obsidian_overlord.title,
    maxHp: BOSS_SPECS.obsidian_overlord.maxHp,
    scale: 2.0,
    baseTint: 0xff6b9d,
    phase2Tint: 0xff3b6b,
    accentColor: BOSS_SPECS.obsidian_overlord.accentColor,
    damage: BOSS_SPECS.obsidian_overlord.damage,
    speed: BOSS_SPECS.obsidian_overlord.speed,
    detectRange: BOSS_SPECS.obsidian_overlord.detectRange,
    attackRange: BOSS_SPECS.obsidian_overlord.attackRange,
    knockbackResist: BOSS_SPECS.obsidian_overlord.knockbackResist,
    rotation: ['slam', 'volley', 'leap', 'charge']
  },
  glacial_archon: {
    name: BOSS_SPECS.glacial_archon.name,
    title: BOSS_SPECS.glacial_archon.title,
    maxHp: BOSS_SPECS.glacial_archon.maxHp,
    scale: 2.0,
    baseTint: 0x72d8ff,
    phase2Tint: 0x38b6ff,
    accentColor: BOSS_SPECS.glacial_archon.accentColor,
    damage: BOSS_SPECS.glacial_archon.damage,
    speed: BOSS_SPECS.glacial_archon.speed,
    detectRange: BOSS_SPECS.glacial_archon.detectRange,
    attackRange: BOSS_SPECS.glacial_archon.attackRange,
    knockbackResist: BOSS_SPECS.glacial_archon.knockbackResist,
    rotation: ['slam', 'volley', 'charge', 'leap']
  },
  infernal_behemoth: {
    name: BOSS_SPECS.infernal_behemoth.name,
    title: BOSS_SPECS.infernal_behemoth.title,
    maxHp: BOSS_SPECS.infernal_behemoth.maxHp,
    scale: 1.0,
    baseTint: 0xffffff,
    phase2Tint: 0xffb8a8,
    accentColor: BOSS_SPECS.infernal_behemoth.accentColor,
    damage: BOSS_SPECS.infernal_behemoth.damage,
    speed: BOSS_SPECS.infernal_behemoth.speed,
    detectRange: BOSS_SPECS.infernal_behemoth.detectRange,
    attackRange: BOSS_SPECS.infernal_behemoth.attackRange,
    knockbackResist: BOSS_SPECS.infernal_behemoth.knockbackResist,
    rotation: ['leap', 'volley', 'slam']
  },
  grave_keeper: {
    name: BOSS_SPECS.grave_keeper.name,
    title: BOSS_SPECS.grave_keeper.title,
    maxHp: BOSS_SPECS.grave_keeper.maxHp,
    scale: 1.0,
    baseTint: 0xffffff,
    phase2Tint: 0xa6ffec,
    accentColor: BOSS_SPECS.grave_keeper.accentColor,
    damage: BOSS_SPECS.grave_keeper.damage,
    speed: BOSS_SPECS.grave_keeper.speed,
    detectRange: BOSS_SPECS.grave_keeper.detectRange,
    attackRange: BOSS_SPECS.grave_keeper.attackRange,
    knockbackResist: BOSS_SPECS.grave_keeper.knockbackResist,
    rotation: ['slam', 'volley', 'charge']
  },
  raven_lord: {
    name: BOSS_SPECS.raven_lord.name,
    title: BOSS_SPECS.raven_lord.title,
    maxHp: BOSS_SPECS.raven_lord.maxHp,
    scale: 1.0,
    baseTint: 0xffffff,
    phase2Tint: 0xe6c8ff,
    accentColor: BOSS_SPECS.raven_lord.accentColor,
    damage: BOSS_SPECS.raven_lord.damage,
    speed: BOSS_SPECS.raven_lord.speed,
    detectRange: BOSS_SPECS.raven_lord.detectRange,
    attackRange: BOSS_SPECS.raven_lord.attackRange,
    knockbackResist: BOSS_SPECS.raven_lord.knockbackResist,
    rotation: ['charge', 'volley', 'slam']
  },
  webweaver_queen: {
    name: BOSS_SPECS.webweaver_queen.name,
    title: BOSS_SPECS.webweaver_queen.title,
    maxHp: BOSS_SPECS.webweaver_queen.maxHp,
    scale: 1.0,
    baseTint: 0xffffff,
    phase2Tint: 0xd9a8ff,
    accentColor: BOSS_SPECS.webweaver_queen.accentColor,
    damage: BOSS_SPECS.webweaver_queen.damage,
    speed: BOSS_SPECS.webweaver_queen.speed,
    detectRange: BOSS_SPECS.webweaver_queen.detectRange,
    attackRange: BOSS_SPECS.webweaver_queen.attackRange,
    knockbackResist: BOSS_SPECS.webweaver_queen.knockbackResist,
    rotation: ['leap', 'volley', 'slam']
  },
  garden_terror: {
    name: BOSS_SPECS.garden_terror.name,
    title: BOSS_SPECS.garden_terror.title,
    maxHp: BOSS_SPECS.garden_terror.maxHp,
    scale: 1.0,
    baseTint: 0xffffff,
    phase2Tint: 0xc2ffdb,
    accentColor: BOSS_SPECS.garden_terror.accentColor,
    damage: BOSS_SPECS.garden_terror.damage,
    speed: BOSS_SPECS.garden_terror.speed,
    detectRange: BOSS_SPECS.garden_terror.detectRange,
    attackRange: BOSS_SPECS.garden_terror.attackRange,
    knockbackResist: BOSS_SPECS.garden_terror.knockbackResist,
    rotation: ['slam', 'volley', 'charge']
  },
  sun_temple_guardian: {
    name: BOSS_SPECS.sun_temple_guardian.name,
    title: BOSS_SPECS.sun_temple_guardian.title,
    maxHp: BOSS_SPECS.sun_temple_guardian.maxHp,
    scale: 1.0,
    baseTint: 0xffffff,
    phase2Tint: 0xb8f4ff,
    accentColor: BOSS_SPECS.sun_temple_guardian.accentColor,
    damage: BOSS_SPECS.sun_temple_guardian.damage,
    speed: BOSS_SPECS.sun_temple_guardian.speed,
    detectRange: BOSS_SPECS.sun_temple_guardian.detectRange,
    attackRange: BOSS_SPECS.sun_temple_guardian.attackRange,
    knockbackResist: BOSS_SPECS.sun_temple_guardian.knockbackResist,
    rotation: ['volley', 'slam', 'charge']
  }
};

const ENEMY_STATS: Record<EnemyType, EnemyStats> = {
  crawler: {
    maxHp: 84,
    speed: 145,
    detectRange: 420,
    attackRange: 105,
    damage: 18,
    attackCooldownMs: 1050,
    windupMs: 300,
    knockbackResist: 0.35,
    accentColor: COLORS.crimson,
    scale: 1.0
  },
  wisp: {
    maxHp: 74,
    speed: 118,
    detectRange: 520,
    attackRange: 460,
    damage: 19,
    attackCooldownMs: 1550,
    windupMs: 400,
    knockbackResist: 0.35,
    accentColor: COLORS.violet,
    scale: 1.0
  },
  sentinel: {
    maxHp: 240,
    speed: 82,
    detectRange: 440,
    attackRange: 88,
    damage: 29,
    attackCooldownMs: 1650,
    windupMs: 520,
    knockbackResist: 0.82,
    accentColor: COLORS.amber,
    scale: 1.0
  }
};

export interface EnemyCallbacks {
  onFireProjectile: (x: number, y: number, vx: number, vy: number, damage: number) => void;
  onSpawnShockwave?: (
    x: number,
    groundY: number,
    dir: -1 | 1,
    speed: number,
    damage: number,
    color: number
  ) => void;
  onSummonMinion?: (type: EnemyType, x: number, y: number) => void;
  getAllies?: () => Enemy[];
  onSpawnFallingIcicle?: (targetX: number, topY: number, groundY: number, damage: number) => void;
  onSpawnLavaPool?: (x: number, groundY: number, damage: number, durationMs: number) => void;
  onApplyPlayerChill?: (durationMs: number) => void;
  onSpawnExplosiveRing?: (x: number, y: number, radius: number, damage: number) => void;
  /** Fired for damage dealt by the local simulation only (never for damage replayed from the network). */
  onDamaged?: (enemy: Enemy, amount: number, isCrit: boolean) => void;
  onDeath: (enemy: Enemy) => void;
}

export interface EnemySpawnOptions {
  terrainMinX?: number;
  terrainMaxX?: number;
  isBoss?: boolean;
  bossVariant?: BossVariant;
  archetype?: EnemyArchetype;
  difficultyMult?: number;
  depthBonus?: number;
}

const ARCHETYPE_TINTS: Partial<Record<EnemyArchetype, number>> = {
  shadow_stalker: 0xd99eff,
  blood_acolyte: 0xff708d,
  obsidian_bulwark: 0xc29eff,
  frost_hopper: 0x8cf0ff,
  frost_knight: 0x8cf0ff,
  cinder_imp: 0xff8a5c,
  infernal_knight: 0xff7052
};

const ARCHETYPE_SCALES: Partial<Record<EnemyArchetype, number>> = {
  obsidian_bulwark: 1.04,
  frost_knight: 1.04,
  cinder_imp: 0.96,
  infernal_knight: 1.06
};

interface VisualRig {
  texKey: string;
  walkAnim: string;
  windupAnim: string;
  attackAnim: string;
  hurtAnim: string;
  footOffset: number;
  bodyW: number;
  bodyH: number;
  offX: number;
  offY: number;
  isCustomBoss?: boolean;
  defaultScale?: number;
}

function resolveVisualRig(
  scene: Phaser.Scene,
  type: EnemyType,
  archetype: EnemyArchetype,
  isBoss: boolean,
  bossVariant: BossVariant | null
): VisualRig {
  if (isBoss && bossVariant === 'bridge_warden' && scene.textures.exists('boss_kargath')) {
    return {
      texKey: 'boss_kargath',
      walkAnim: 'kargath_walk',
      windupAnim: 'kargath_windup',
      attackAnim: 'kargath_attack',
      hurtAnim: 'kargath_hurt',
      footOffset: 64,
      bodyW: 72,
      bodyH: 98,
      offX: 40,
      offY: 34,
      isCustomBoss: true,
      defaultScale: 2.0
    };
  }
  if (isBoss && bossVariant === 'obsidian_overlord' && scene.textures.exists('boss_malakor')) {
    return {
      texKey: 'boss_malakor',
      walkAnim: 'malakor_walk',
      windupAnim: 'malakor_windup',
      attackAnim: 'malakor_attack',
      hurtAnim: 'malakor_hurt',
      footOffset: 64,
      bodyW: 54,
      bodyH: 96,
      offX: 47,
      offY: 36,
      isCustomBoss: true,
      defaultScale: 1.98
    };
  }
  if (isBoss && bossVariant === 'glacial_archon' && scene.textures.exists('boss_vexara')) {
    return {
      texKey: 'boss_vexara',
      walkAnim: 'vexara_walk',
      windupAnim: 'vexara_windup',
      attackAnim: 'vexara_attack',
      hurtAnim: 'vexara_hurt',
      footOffset: 62,
      bodyW: 56,
      bodyH: 102,
      offX: 46,
      offY: 18,
      isCustomBoss: true,
      defaultScale: 2.0
    };
  }
  if (isBoss && bossVariant === 'infernal_behemoth' && scene.textures.exists('boss_infernal_behemoth')) {
    return {
      texKey: 'boss_infernal_behemoth',
      walkAnim: 'behemoth_walk',
      windupAnim: 'behemoth_windup',
      attackAnim: 'behemoth_attack',
      hurtAnim: 'behemoth_hurt',
      footOffset: 64,
      bodyW: 80,
      bodyH: 98,
      offX: 40,
      offY: 34,
      isCustomBoss: true,
      defaultScale: 2.0
    };
  }
  if (isBoss && bossVariant === 'grave_keeper' && scene.textures.exists('boss_grave_keeper')) {
    return {
      texKey: 'boss_grave_keeper',
      walkAnim: 'gravekeeper_walk',
      windupAnim: 'gravekeeper_windup',
      attackAnim: 'gravekeeper_attack',
      hurtAnim: 'gravekeeper_hurt',
      footOffset: 60,
      bodyW: 52,
      bodyH: 100,
      offX: 38,
      offY: 20,
      isCustomBoss: true,
      defaultScale: 1.98
    };
  }
  if (isBoss && bossVariant === 'raven_lord' && scene.textures.exists('boss_raven_lord')) {
    return {
      texKey: 'boss_raven_lord',
      walkAnim: 'ravenlord_walk',
      windupAnim: 'ravenlord_windup',
      attackAnim: 'ravenlord_attack',
      hurtAnim: 'ravenlord_hurt',
      footOffset: 65,
      bodyW: 46,
      bodyH: 108,
      offX: 61,
      offY: 26,
      isCustomBoss: true,
      defaultScale: 1.95
    };
  }
  if (isBoss && bossVariant === 'webweaver_queen' && scene.textures.exists('boss_webweaver_queen')) {
    return {
      texKey: 'boss_webweaver_queen',
      walkAnim: 'webweaver_walk',
      windupAnim: 'webweaver_windup',
      attackAnim: 'webweaver_attack',
      hurtAnim: 'webweaver_hurt',
      footOffset: 54,
      bodyW: 92,
      bodyH: 74,
      offX: 30,
      offY: 36,
      isCustomBoss: true,
      defaultScale: 1.98
    };
  }
  if (isBoss && bossVariant === 'garden_terror' && scene.textures.exists('boss_garden_terror')) {
    return {
      texKey: 'boss_garden_terror',
      walkAnim: 'gardenterror_walk',
      windupAnim: 'gardenterror_windup',
      attackAnim: 'gardenterror_attack',
      hurtAnim: 'gardenterror_hurt',
      footOffset: 64,
      bodyW: 72,
      bodyH: 100,
      offX: 38,
      offY: 32,
      isCustomBoss: true,
      defaultScale: 1.98
    };
  }
  if (isBoss && bossVariant === 'sun_temple_guardian' && scene.textures.exists('boss_sun_guardian')) {
    return {
      texKey: 'boss_sun_guardian',
      walkAnim: 'sunguardian_walk',
      windupAnim: 'sunguardian_windup',
      attackAnim: 'sunguardian_attack',
      hurtAnim: 'sunguardian_hurt',
      footOffset: 60,
      bodyW: 58,
      bodyH: 88,
      offX: 37,
      offY: 24,
      isCustomBoss: true,
      defaultScale: 1.98
    };
  }

  if (!isBoss) {
    if (archetype === 'glacial_goliath' && scene.textures.exists('enemy_glacial_goliath')) {
      return {
        texKey: 'enemy_glacial_goliath',
        walkAnim: 'goliath_walk',
        windupAnim: 'goliath_windup',
        attackAnim: 'goliath_attack',
        hurtAnim: 'goliath_hurt',
        footOffset: 48,
        bodyW: 54,
        bodyH: 82,
        offX: 31,
        offY: 18
      };
    }
    if (archetype === 'void_lancer' && scene.textures.exists('enemy_void_lancer')) {
      return {
        texKey: 'enemy_void_lancer',
        walkAnim: 'lancer_walk',
        windupAnim: 'lancer_windup',
        attackAnim: 'lancer_attack',
        hurtAnim: 'lancer_hurt',
        footOffset: 40,
        bodyW: 38,
        bodyH: 62,
        offX: 37,
        offY: 22
      };
    }
    if (archetype === 'cryo_seer' && scene.textures.exists('enemy_cryo_seer')) {
      return {
        texKey: 'enemy_cryo_seer',
        walkAnim: 'cryoseer_walk',
        windupAnim: 'cryoseer_windup',
        attackAnim: 'cryoseer_attack',
        hurtAnim: 'cryoseer_hurt',
        footOffset: 0,
        bodyW: 38,
        bodyH: 62,
        offX: 29,
        offY: 15
      };
    }
    if (archetype === 'ember_pyromancer' && scene.textures.exists('enemy_ember_pyro')) {
      return {
        texKey: 'enemy_ember_pyro',
        walkAnim: 'emberpyro_walk',
        windupAnim: 'emberpyro_windup',
        attackAnim: 'emberpyro_attack',
        hurtAnim: 'emberpyro_hurt',
        footOffset: 0,
        bodyW: 38,
        bodyH: 62,
        offX: 29,
        offY: 15
      };
    }
    if ((archetype === 'shadow_stalker' || archetype === 'void_lancer') && scene.textures.exists('enemy_assassin')) {
      return {
        texKey: 'enemy_assassin',
        walkAnim: 'assassin_walk',
        windupAnim: 'assassin_windup',
        attackAnim: 'assassin_attack',
        hurtAnim: 'assassin_hurt',
        footOffset: 38,
        bodyW: 36,
        bodyH: 60,
        offX: 26,
        offY: 19
      };
    }
    if (archetype === 'crypt_skeleton' && scene.textures.exists('enemy_skeleton')) {
      return {
        texKey: 'enemy_skeleton',
        walkAnim: 'skeleton_walk',
        windupAnim: 'skeleton_windup',
        attackAnim: 'skeleton_attack',
        hurtAnim: 'skeleton_hurt',
        footOffset: 38,
        bodyW: 34,
        bodyH: 58,
        offX: 27,
        offY: 21
      };
    }
    if ((archetype === 'blood_acolyte' || archetype === 'cryo_seer' || archetype === 'ember_pyromancer') && scene.textures.exists('enemy_mage')) {
      return {
        texKey: 'enemy_mage',
        walkAnim: 'mage_walk',
        windupAnim: 'mage_windup',
        attackAnim: 'mage_attack',
        hurtAnim: 'mage_hurt',
        footOffset: 0,
        bodyW: 36,
        bodyH: 58,
        offX: 26,
        offY: 16
      };
    }
    if ((archetype === 'obsidian_bulwark' || archetype === 'frost_knight' || archetype === 'infernal_knight') && scene.textures.exists('enemy_knight')) {
      return {
        texKey: 'enemy_knight',
        walkAnim: 'knight_walk',
        windupAnim: 'knight_windup',
        attackAnim: 'knight_attack',
        hurtAnim: 'knight_hurt',
        footOffset: 47,
        bodyW: 44,
        bodyH: 76,
        offX: 34,
        offY: 21
      };
    }
    if ((archetype === 'frost_hopper' || archetype === 'cinder_imp') && scene.textures.exists('enemy_imp')) {
      return {
        texKey: 'enemy_imp',
        walkAnim: 'imp_walk',
        windupAnim: 'imp_windup',
        attackAnim: 'imp_attack',
        hurtAnim: 'imp_hurt',
        footOffset: 31,
        bodyW: 36,
        bodyH: 48,
        offX: 22,
        offY: 17
      };
    }
  }

  // Fallback classic Act I / Vexara rigs
  if (type === 'crawler') {
    return {
      texKey: 'enemy_crawler',
      walkAnim: 'crawler_walk',
      windupAnim: 'crawler_windup',
      attackAnim: 'crawler_lunge',
      hurtAnim: 'crawler_hurt',
      footOffset: 21,
      bodyW: 48,
      bodyH: 32,
      offX: 14,
      offY: 13
    };
  }
  if (type === 'wisp') {
    return {
      texKey: 'enemy_wisp',
      walkAnim: 'wisp_float',
      windupAnim: 'wisp_charge',
      attackAnim: 'wisp_cast',
      hurtAnim: 'wisp_hurt',
      footOffset: 0,
      bodyW: 34,
      bodyH: 40,
      offX: 20,
      offY: 11
    };
  }
  return {
    texKey: 'enemy_sentinel',
    walkAnim: 'sentinel_walk',
    windupAnim: 'sentinel_windup',
    attackAnim: 'sentinel_slam',
    hurtAnim: 'sentinel_hurt',
    footOffset: 44,
    bodyW: 46,
    bodyH: 74,
    offX: 27,
    offY: 17
  };
}

type AIState = 'patrol' | 'chase' | 'windup' | 'attack' | 'recover' | 'hurt';

export class Enemy extends Phaser.Physics.Arcade.Sprite {
  public readonly enemyType: EnemyType;
  public readonly archetype: EnemyArchetype;
  public readonly stats: EnemyStats;
  public readonly isBoss: boolean;
  public readonly bossVariant: BossVariant | null;
  /** Stable id shared by every co-op client for the same level spawn; null for client-local enemies. */
  public netId: string | null = null;
  protected rig: VisualRig;
  public hp: number;
  public maxHp: number;
  public isDead = false;

  protected vfx: VFXSystem;
  protected callbacks: EnemyCallbacks;
  protected spawnX: number;
  protected spawnY: number;
  protected groundY: number;
  protected patrolRadius: number;
  protected terrainMinX: number;
  protected terrainMaxX: number;
  protected patrolDir = 1;
  protected facingRight = false;

  protected aiState: AIState = 'patrol';
  protected stateTimerMs = 0;
  protected attackCooldownMs = 0;
  private hitFlashMs = 0;
  private stunMs = 0;
  protected chillMs = 0;
  private chillSparkTimerMs = 0;
  private slamDidHit = false;

  // Boss state
  protected bossPhase: 1 | 2 = 1;
  protected bossDormant = false;
  private bossMove: BossMove = 'slam';
  private bossCycleIdx = 0;
  private bossChargeDir: -1 | 1 = -1;
  private bossHitApplied = false;
  private bossAfterimageMs = 0;
  private leapStartX = 0;
  private leapStartY = 0;
  private leapEndX = 0;
  private leapEndY = 0;
  private leapElapsedMs = 0;
  private readonly leapDurationMs = 460;
  private auraTimerMs = 0;
  private aggroTimerMs = 0;
  private hurtStaggerCdMs = 0;
  private sentinelRangedMode = false;
  protected telegraphGraphic: Phaser.GameObjects.Graphics | null = null;
  private healCooldownMs = 3600;
  private impExploded = false;
  private knightChargeMode = false;
  private knightChargeDir: -1 | 1 = -1;
  private knightCycle = 0;
  private knightChargeAfterimageMs = 0;

  private hpBarBg: Phaser.GameObjects.Rectangle;
  private hpBarTrail: Phaser.GameObjects.Rectangle;
  private hpBarFill: Phaser.GameObjects.Rectangle;
  private hpTrailRatio = 1;
  private telegraphText: Phaser.GameObjects.BitmapText;
  private stunStars: Phaser.GameObjects.Image[];

  constructor(
    scene: Phaser.Scene,
    type: EnemyType,
    x: number,
    surfaceOrHoverY: number,
    patrolRadius: number,
    vfx: VFXSystem,
    callbacks: EnemyCallbacks,
    opts: EnemySpawnOptions = {}
  ) {
    const baseStats = ENEMY_STATS[type];
    const isBoss = Boolean(opts.isBoss);
    const bossVariant: BossVariant | null = isBoss ? (opts.bossVariant ?? 'bridge_warden') : null;
    const profile = bossVariant ? BOSS_PROFILES[bossVariant] : null;
    const defaultArchetype: EnemyArchetype =
      type === 'crawler' ? 'ruin_crawler' : type === 'wisp' ? 'ruin_wisp' : 'ruin_sentinel';
    const archetype: EnemyArchetype = opts.archetype ?? defaultArchetype;
    const rig = resolveVisualRig(scene, type, archetype, isBoss, bossVariant);
    const scale = rig.isCustomBoss && rig.defaultScale
      ? rig.defaultScale
      : profile
        ? profile.scale
        : ARCHETYPE_SCALES[archetype] ?? baseStats.scale;

    const initialY = type === 'wisp' ? surfaceOrHoverY : surfaceOrHoverY - rig.footOffset * scale;

    super(scene, x, initialY, rig.texKey, 0);

    this.rig = rig;
    this.enemyType = type;
    this.archetype = archetype;
    this.isBoss = isBoss;
    this.bossVariant = bossVariant;
    const diff = (opts.difficultyMult ?? 1) * (1 + (opts.depthBonus ?? 0));
    const speedMult =
      archetype === 'cinder_imp' ? 1.24 : archetype === 'shadow_stalker' || archetype === 'void_lancer' ? 1.18 : 1.0;
    this.stats = profile
      ? {
          maxHp: profile.maxHp,
          speed: profile.speed,
          detectRange: profile.detectRange,
          attackRange: profile.attackRange,
          damage: profile.damage,
          attackCooldownMs: bossVariant ? BOSS_SPECS[bossVariant].cooldownP1Ms : 1650,
          windupMs: 560,
          knockbackResist: profile.knockbackResist,
          accentColor: profile.accentColor,
          scale: profile.scale
        }
      : {
          ...baseStats,
          maxHp: Math.round(baseStats.maxHp * diff),
          damage: Math.round(baseStats.damage * Math.min(2.2, 0.8 + diff * 0.28)),
          speed: Math.round(baseStats.speed * Math.min(1.4, 0.92 + diff * 0.1) * speedMult),
          attackCooldownMs: Math.round(baseStats.attackCooldownMs / Math.min(1.45, 0.9 + diff * 0.14)),
          accentColor: ARCHETYPE_TINTS[archetype] ?? baseStats.accentColor
        };

    this.maxHp = this.stats.maxHp;
    this.hp = this.stats.maxHp;
    this.spawnX = x;
    this.spawnY = initialY;
    this.groundY = surfaceOrHoverY;
    this.patrolRadius = patrolRadius;
    this.vfx = vfx;
    this.callbacks = callbacks;

    const halfBodyScaled = type === 'crawler' ? 24 * scale + 8 : type === 'sentinel' ? 23 * scale + 8 : 24;
    this.terrainMinX = (opts.terrainMinX ?? x - patrolRadius) + halfBodyScaled;
    this.terrainMaxX = (opts.terrainMaxX ?? x + patrolRadius) - halfBodyScaled;
    if (this.terrainMinX > this.terrainMaxX) {
      this.terrainMinX = x;
      this.terrainMaxX = x;
    }

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(isBoss ? 32 : 30);
    this.setScale(scale);
    if (rig.isCustomBoss) {
      // Custom Nano Banana boss art shines cleanly with zero flat tint wash
      this.clearTint();
    } else if (profile) {
      this.setTint(profile.baseTint);
    } else if (ARCHETYPE_TINTS[archetype]) {
      this.setTint(ARCHETYPE_TINTS[archetype]!);
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setCollideWorldBounds(true);

    if (type === 'wisp') {
      body.setAllowGravity(false);
    }
    body.setSize(rig.bodyW, rig.bodyH, false);
    body.setOffset(rig.offX, rig.offY);
    this.play(rig.walkAnim);

    const barW = type === 'sentinel' ? 46 : 32;
    this.hpBarBg = scene.add
      .rectangle(x, initialY - 46, barW + 2, 6, 0x0b0f17, 0.9)
      .setDepth(50)
      .setVisible(false);
    this.hpBarTrail = scene.add
      .rectangle(x - barW / 2, initialY - 46, barW, 4, 0xffe49c, 0.9)
      .setOrigin(0, 0.5)
      .setDepth(50.5)
      .setVisible(false);
    this.hpBarFill = scene.add
      .rectangle(x - barW / 2, initialY - 46, barW, 4, this.stats.accentColor, 1)
      .setOrigin(0, 0.5)
      .setDepth(51)
      .setVisible(false);

    // Clear '!' telegraph indicator above any enemy/boss winding up an attack
    this.telegraphText = scene.add
      .bitmapText(x, initialY - 48, 'pixel_font', '!')
      .setOrigin(0.5)
      .setScale(isBoss ? 2.1 : 1.6)
      .setTint(isBoss ? this.stats.accentColor : 0xffe066)
      .setDepth(60)
      .setVisible(false);

    if (isBoss || archetype === 'infernal_knight') {
      this.telegraphGraphic = scene.add.graphics().setDepth(28);
    }

    this.stunStars = [0, 1, 2].map(() =>
      scene.add
        .image(x, initialY - 38, 'fx_particle')
        .setDepth(56)
        .setTint(0xffe066)
        .setScale(isBoss ? 1.35 : 1.15)
        .setVisible(false)
    );
  }

  public setBossDormant(dormant: boolean): void {
    if (!this.isBoss) return;
    this.bossDormant = dormant;
    this.setVisible(!dormant);
    this.setAlpha(dormant ? 0 : 1);
    const body = this.body as Phaser.Physics.Arcade.Body | null;
    if (body) {
      body.setVelocity(0, 0);
      body.enable = !dormant;
    }
    this.telegraphText.setVisible(false);
    this.clearBossTelegraph();
    for (const s of this.stunStars) s.setVisible(false);
  }

  public isBossDormant(): boolean {
    return this.bossDormant;
  }

  public setArenaBounds(minX: number, maxX: number): void {
    const halfBody = this.rig.bodyW * this.scaleX * 0.45 + 12;
    this.terrainMinX = minX + halfBody;
    this.terrainMaxX = maxX - halfBody;
    if (this.terrainMinX > this.terrainMaxX) {
      const mid = (minX + maxX) * 0.5;
      this.terrainMinX = mid;
      this.terrainMaxX = mid;
    }
  }

  public resetBossEncounter(): void {
    if (!this.isBoss || this.isDead) return;
    this.hp = this.maxHp;
    this.bossPhase = 1;
    this.bossCycleIdx = 0;
    this.aiState = 'patrol';
    this.stateTimerMs = 0;
    this.attackCooldownMs = 900;
    this.stunMs = 0;
    this.chillMs = 0;
    this.hitFlashMs = 0;
    this.clearBossTelegraph();
    this.telegraphText.setVisible(false);
    for (const s of this.stunStars) s.setVisible(false);
    this.setPosition(this.spawnX, this.spawnY);
    const body = this.body as Phaser.Physics.Arcade.Body | null;
    if (body) {
      body.setVelocity(0, 0);
      if (this.enemyType !== 'wisp') body.setAllowGravity(true);
    }
    this.applyRestTint();
  }

  public getBossHudInfo(): BossHudInfo | null {
    if (!this.isBoss || !this.bossVariant || this.isDead || !this.active || this.bossDormant) return null;
    const profile = BOSS_PROFILES[this.bossVariant];
    return {
      name: profile.name,
      title: profile.title,
      hp: this.hp,
      maxHp: this.maxHp,
      phase: this.bossPhase,
      accentColor: this.bossPhase === 2 ? profile.phase2Tint : profile.accentColor
    };
  }

  private getRestTint(): number | null {
    if (this.rig.isCustomBoss) {
      return this.bossPhase === 2 ? 0xffc8c8 : null;
    }
    if (this.bossVariant) {
      const profile = BOSS_PROFILES[this.bossVariant];
      return this.bossPhase === 2 ? profile.phase2Tint : profile.baseTint;
    }
    return ARCHETYPE_TINTS[this.archetype] ?? null;
  }

  private applyRestTint(): void {
    if (this.chillMs > 0) {
      this.setTint(0x72e4ff);
      return;
    }
    const t = this.getRestTint();
    if (t !== null) this.setTint(t);
    else this.clearTint();
  }

  public isChilled(): boolean {
    return this.chillMs > 0;
  }

  public applyChill(durationMs: number): void {
    this.applySlowInternal(durationMs, 'CHILLED', 0x72e4ff);
  }

  public applySlow(durationMs: number, label = 'SLOWED', tint = 0xffc85c): void {
    this.applySlowInternal(durationMs, label, tint);
  }

  private applySlowInternal(durationMs: number, label: string, tint: number): void {
    if (this.isDead || durationMs <= 0) return;
    const effective = this.isBoss ? Math.round(durationMs * 0.7) : durationMs;
    const wasSlowed = this.chillMs > 0;
    this.chillMs = Math.max(this.chillMs, effective);
    if (!wasSlowed) {
      this.vfx.spawnBurst(this.x, this.y, tint, 8, 24);
      this.vfx.spawnFloatingText(this.x, this.y - (this.isBoss ? 70 : 38), label, tint);
    }
    if (this.hitFlashMs <= 0 && this.stunMs <= 0) {
      this.setTint(tint);
    }
  }

  public isStunned(): boolean {
    return this.stunMs > 0;
  }

  public applyStun(durationMs: number): void {
    if (this.isDead || durationMs <= 0) return;
    // Bosses recover slightly faster from stun (60% duration) and drop mid-air/charge cleanly
    const effective = this.isBoss ? Math.round(durationMs * 0.6) : durationMs;
    this.stunMs = Math.max(this.stunMs, effective);
    this.aiState = 'hurt';
    this.stateTimerMs = 0;
    this.telegraphText.setVisible(false);
    this.clearBossTelegraph();

    const body = this.body as Phaser.Physics.Arcade.Body;
    if (this.enemyType !== 'wisp') {
      body.setAllowGravity(true);
    }
    body.setVelocityX(body.velocity.x * 0.25);
    this.vfx.spawnFloatingText(this.x, this.y - (this.isBoss ? 70 : 42), 'STUNNED!', 0xffe47a);
  }

  public alertAggro(durationMs = 5500): void {
    if (this.isDead) return;
    this.aggroTimerMs = Math.max(this.aggroTimerMs, durationMs);
  }

  public takeDamage(
    amount: number,
    knockbackX: number,
    knockbackY: number,
    isCrit = false,
    ignoreResist = false
  ): boolean {
    if (this.isDead || this.bossDormant) return false;

    this.aggroTimerMs = 6500;
    if (this.callbacks.getAllies) {
      for (const ally of this.callbacks.getAllies()) {
        if (ally === this || ally.isDead || !ally.active) continue;
        if (Phaser.Math.Distance.Between(this.x, this.y, ally.x, ally.y) <= 280) {
          ally.alertAggro(5500);
        }
      }
    }

    let finalAmount = amount;
    if (!this.isBoss && this.archetype === 'obsidian_bulwark' && this.stunMs <= 0 && Math.abs(knockbackX) > 1) {
      const fromFront = (this.facingRight && knockbackX < 0) || (!this.facingRight && knockbackX > 0);
      if (fromFront) {
        finalAmount = Math.max(1, Math.round(amount * 0.4));
        this.vfx.spawnFloatingText(this.x, this.y - 54, 'SHIELDED', 0xc9a3ff);
        this.vfx.spawnBurst(this.x + (this.facingRight ? 26 : -26), this.y, 0xc9a3ff, 5, 18);
      } else {
        finalAmount = Math.round(amount * 1.25);
        this.vfx.spawnFloatingText(this.x, this.y - 54, 'FLANK!', 0xffe066);
      }
    }

    this.hp = Math.max(0, this.hp - finalAmount);
    this.hitFlashMs = 115;
    this.setTintFill(0xffffff);
    this.callbacks.onDamaged?.(this, finalAmount, isCrit);

    const resist = ignoreResist
      ? this.isBoss
        ? 0.25
        : Math.max(0.65, 1 - this.stats.knockbackResist)
      : 1 - this.stats.knockbackResist;
    const body = this.body as Phaser.Physics.Arcade.Body;
    const lockMovement = ignoreResist
      ? this.isBoss && this.aiState === 'attack'
      : this.isBoss || this.aiState === 'attack' || (this.aiState === 'windup' && this.enemyType === 'sentinel');
    if (!lockMovement) {
      body.setVelocity(knockbackX * resist, knockbackY * resist);
    } else if (this.isBoss && this.aiState === 'patrol') {
      body.setVelocityX(knockbackX * resist);
    }

    if (!this.isBoss && this.enemyType !== 'sentinel' && this.aiState !== 'attack' && this.hurtStaggerCdMs <= 0) {
      this.aiState = 'hurt';
      this.stateTimerMs = 140;
      this.hurtStaggerCdMs = 950;
      this.telegraphText.setVisible(false);
    }

    audioSystem.playHit(isCrit || this.enemyType === 'sentinel');
    this.vfx.spawnDamageNumber(this.x, this.y - (this.isBoss ? 38 : 22), finalAmount, isCrit ? 'crit' : 'damage');
    this.vfx.spawnBurst(this.x, this.y, isCrit ? COLORS.felBright : this.stats.accentColor, isCrit ? 9 : 6, 24);
    this.vfx.spawnDirectionalSparks(
      this.x,
      this.y - 6,
      knockbackX !== 0 ? Math.sign(knockbackX) : 1,
      isCrit ? 0xffe47a : 0xdff6ff,
      isCrit ? 9 : 5
    );
    if (isCrit || this.hp <= 0) {
      this.vfx.spawnImpactRing(
        this.x,
        this.y - 6,
        this.hp <= 0 ? 0xffffff : 0xffe47a,
        this.isBoss ? 1.55 : this.hp <= 0 ? 1.2 : 0.95
      );
    }
    this.resolveHealthChange();
    return true;
  }

  private resolveHealthChange(): void {
    this.updateHealthBar(true);
    if (this.isBoss && this.bossPhase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.triggerBossPhase2();
    }
    if (this.hp <= 0) this.die();
  }

  /** Damage dealt by another co-op player: shared health and feedback, but no knockback or stagger. */
  public applyRemoteDamage(amount: number, isCrit: boolean): void {
    if (this.isDead || this.bossDormant) return;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashMs = 115;
    this.setTintFill(0xffffff);
    this.vfx.spawnDamageNumber(this.x, this.y - (this.isBoss ? 38 : 22), Math.round(amount), isCrit ? 'crit' : 'damage');
    this.resolveHealthChange();
  }

  /** Lowers health to the host's value. Never raises it, so late or reordered snapshots cannot heal. */
  public syncHealthFromHost(hostHp: number): void {
    if (this.isDead || this.bossDormant || hostHp >= this.hp) return;
    this.hp = Math.max(1, hostHp);
    this.resolveHealthChange();
  }

  /** Another co-op client saw this enemy die: run the normal death (effects, loot, callbacks). */
  public dieFromNetwork(): void {
    if (this.isDead) return;
    this.hp = 0;
    this.die();
  }

  /** Removes an enemy that died before this client joined: no loot, effects or death callback. */
  public removeSilently(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.destroy();
  }

  protected triggerBossPhase2(): void {
    if (!this.bossVariant) return;
    this.bossPhase = 2;
    this.attackCooldownMs = 600;
    const profile = BOSS_PROFILES[this.bossVariant];

    audioSystem.playShadowForm();
    this.vfx.triggerHitstop(60);
    this.vfx.spawnImpactRing(this.x, this.y - 10, profile.accentColor, 2.6);
    this.vfx.spawnShockwave(this.x, this.groundY - 4, profile.accentColor, 2.2);
    this.vfx.spawnBurst(this.x, this.y, profile.accentColor, 24, 62);
    this.vfx.cameraShake(0.011, 260);
    this.vfx.spawnFloatingText(
      this.x,
      this.y - 84,
        this.bossVariant === 'obsidian_overlord'
          ? 'PHASE II - BLOOD FURY!'
          : this.bossVariant === 'glacial_archon'
            ? 'PHASE II - BLIZZARD!'
            : this.bossVariant === 'infernal_behemoth'
              ? 'PHASE II - MAGMA RAGE!'
              : this.bossVariant === 'grave_keeper'
                ? 'PHASE II - SOUL SURGE!'
                : this.bossVariant === 'raven_lord'
                  ? 'PHASE II - DARKNESS FALLS!'
                  : 'PHASE II - ENRAGED!',
      profile.accentColor
    );

    if (this.callbacks.onSummonMinion) {
      if (this.bossVariant === 'obsidian_overlord') {
        const crawlerX = Phaser.Math.Clamp(this.x - 140, this.terrainMinX + 40, this.terrainMaxX - 40);
        const wispX = Phaser.Math.Clamp(this.x + 125, this.terrainMinX + 40, this.terrainMaxX - 40);
        this.callbacks.onSummonMinion('crawler', crawlerX, this.groundY);
        this.callbacks.onSummonMinion('wisp', wispX, this.groundY - 210);
      } else if (this.bossVariant === 'glacial_archon') {
        this.callbacks.onSummonMinion('wisp', this.x - 135, this.groundY - 205);
        this.callbacks.onSummonMinion('wisp', this.x + 135, this.groundY - 205);
      } else if (this.bossVariant === 'infernal_behemoth') {
        const guardX = Phaser.Math.Clamp(this.x - 155, this.terrainMinX + 50, this.terrainMaxX - 50);
        this.callbacks.onSummonMinion('crawler', guardX, this.groundY);
        this.callbacks.onSummonMinion('wisp', this.x + 130, this.groundY - 210);
      }
    }
  }

  private die(): void {
    this.isDead = true;
    this.clearBossTelegraph();
    this.telegraphText.destroy();
    this.telegraphGraphic?.destroy();

    if (!this.isBoss && this.archetype === 'frost_hopper') {
      const spd = 210;
      const dmg = Math.round(this.stats.damage * 0.75);
      for (const ang of [-2.4, -1.57, -0.74]) {
        this.callbacks.onFireProjectile(this.x, this.y - 6, Math.cos(ang) * spd, Math.sin(ang) * spd, dmg);
      }
      this.vfx.spawnBurst(this.x, this.y, 0x8ceeff, 14, 34);
    } else if (!this.isBoss && this.archetype === 'cinder_imp' && !this.impExploded) {
      this.impExploded = true;
      this.callbacks.onSpawnExplosiveRing?.(this.x, this.y, 92, Math.round(this.stats.damage * 1.45));
    }

    audioSystem.playEnemyDeath();
    this.vfx.spawnBurst(
      this.x,
      this.y,
      this.stats.accentColor,
      this.isBoss ? 34 : this.enemyType === 'sentinel' ? 18 : 10,
      this.isBoss ? 68 : this.enemyType === 'sentinel' ? 38 : 26
    );
    if (this.chillMs > 0) {
      this.vfx.spawnBurst(this.x, this.y, 0x9ef4ff, this.isBoss ? 22 : 14, this.isBoss ? 58 : 34);
      this.vfx.spawnBurst(this.x, this.y, 0x42c6ff, this.isBoss ? 14 : 8, 28);
      this.vfx.spawnShockwave(this.x, this.y + 14, 0x8ceeff, this.isBoss ? 1.8 : 1.15);
      this.vfx.spawnFloatingText(this.x, this.y - 24, 'SHATTER!', 0x9ef4ff);
    }
    if (this.enemyType === 'sentinel') {
      this.vfx.spawnShockwave(this.x, this.y + 22, this.stats.accentColor, this.isBoss ? 2.1 : 1.25);
      this.vfx.cameraShake(this.isBoss ? 0.013 : 0.007, this.isBoss ? 280 : 170);
      this.vfx.triggerHitstop(this.isBoss ? 72 : 46);
    }
    this.hpBarBg.destroy();
    this.hpBarTrail.destroy();
    this.hpBarFill.destroy();
    for (const s of this.stunStars) s.destroy();
    this.callbacks.onDeath(this);
    this.destroy();
  }

  protected clearBossTelegraph(): void {
    this.telegraphGraphic?.clear();
  }

  private enforceTerrainBounds(body: Phaser.Physics.Arcade.Body): void {
    if (this.enemyType === 'wisp') return;

    if (this.x < this.terrainMinX) {
      this.setX(this.terrainMinX);
      if (body.velocity.x < 0) body.setVelocityX(0);
      this.patrolDir = 1;
    } else if (this.x > this.terrainMaxX) {
      this.setX(this.terrainMaxX);
      if (body.velocity.x > 0) body.setVelocityX(0);
      this.patrolDir = -1;
    }
  }

  private updateTelegraphIndicator(): void {
    if (this.aiState === 'windup' && this.stunMs <= 0 && !this.isDead) {
      const headOffset = this.isBoss ? 134 : this.enemyType === 'sentinel' ? 54 : 32;
      const pulse = 1 + Math.sin(this.scene.time.now * 0.025) * 0.16;
      this.telegraphText
        .setVisible(true)
        .setPosition(Math.round(this.x), Math.round(this.y - headOffset))
        .setScale((this.isBoss ? 2.4 : 1.6) * pulse);
    } else {
      this.telegraphText.setVisible(false);
    }
  }

  public updateEnemy(dtMs: number, player: PlayableHero): void {
    if (this.isDead || !this.active || this.bossDormant) return;

    this.attackCooldownMs = Math.max(0, this.attackCooldownMs - dtMs);
    this.aggroTimerMs = Math.max(0, this.aggroTimerMs - dtMs);
    this.hurtStaggerCdMs = Math.max(0, this.hurtStaggerCdMs - dtMs);

    if (this.chillMs > 0) {
      this.chillMs = Math.max(0, this.chillMs - dtMs);
      this.chillSparkTimerMs -= dtMs;
      if (this.chillSparkTimerMs <= 0) {
        this.chillSparkTimerMs = 180;
        this.vfx.spawnBurst(
          this.x + Phaser.Math.Between(-16, 16),
          this.y + Phaser.Math.Between(-18, 16),
          0x8ceeff,
          1,
          12
        );
      }
      if (this.chillMs <= 0) {
        this.applyRestTint();
      }
    }

    if (this.hitFlashMs > 0) {
      this.hitFlashMs -= dtMs;
      if (this.hitFlashMs <= 0) {
        this.applyRestTint();
      }
    } else if (this.chillMs > 0 && this.stunMs <= 0) {
      this.setTint(0x72e4ff);
    }

    if (this.isBoss) {
      this.auraTimerMs -= dtMs;
      if (this.auraTimerMs <= 0) {
        this.auraTimerMs = this.bossPhase === 2 ? 120 : 240;
        this.vfx.spawnBurst(
          this.x + Phaser.Math.Between(-28, 28),
          this.y + Phaser.Math.Between(-36, 40),
          this.stats.accentColor,
          1,
          20
        );
      }
    } else if (ARCHETYPE_TINTS[this.archetype]) {
      this.auraTimerMs -= dtMs;
      if (this.auraTimerMs <= 0) {
        this.auraTimerMs = 340;
        this.vfx.spawnBurst(
          this.x + Phaser.Math.Between(-18, 18),
          this.y + Phaser.Math.Between(-20, 18),
          this.stats.accentColor,
          1,
          12
        );
      }
    }

    const body = this.body as Phaser.Physics.Arcade.Body;

    if (this.stunMs > 0) {
      this.stunMs = Math.max(0, this.stunMs - dtMs);
      body.setVelocityX(body.velocity.x * 0.84);
      if (this.enemyType === 'wisp') body.setVelocityY(body.velocity.y * 0.84);
      this.enforceTerrainBounds(body);
      if (this.hitFlashMs <= 0) {
        this.setTint(Math.floor(this.scene.time.now / 110) % 2 === 0 ? 0xffe699 : 0xffffff);
      }
      const headOffset = this.isBoss ? 124 : this.enemyType === 'sentinel' ? 46 : 24;
      const t = this.scene.time.now * 0.008;
      this.stunStars.forEach((star, i) => {
        const ang = t + (i * Math.PI * 2) / 3;
        star.setVisible(true);
        star.setPosition(this.x + Math.cos(ang) * (this.isBoss ? 28 : 18), this.y - headOffset + Math.sin(ang) * 5);
      });
      this.telegraphText.setVisible(false);
      this.playHurtAnim();
      this.updateHealthBar(false);
      if (this.stunMs <= 0) {
        this.applyRestTint();
        for (const s of this.stunStars) s.setVisible(false);
        this.aiState = 'patrol';
      }
      return;
    } else {
      for (const s of this.stunStars) s.setVisible(false);
    }

    const dist = player.isDead ? Infinity : Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y);
    const dx = player.x - this.x;
    const dy = player.y - this.y;

    if (this.aiState === 'hurt') {
      this.stateTimerMs -= dtMs;
      this.enforceTerrainBounds(body);
      this.playHurtAnim();
      this.updateTelegraphIndicator();
      if (this.stateTimerMs <= 0) this.aiState = 'chase';
      this.updateHealthBar(false);
      return;
    }

    if (this.isBoss) {
      this.updateBossAI(dtMs, body, player, dist, dx, dy);
    } else if (this.enemyType === 'wisp') {
      this.updateWispAI(dtMs, body, player, dist, dx);
    } else if (this.enemyType === 'crawler') {
      this.updateCrawlerAI(dtMs, body, player, dist, dx, dy);
    } else {
      this.updateSentinelAI(dtMs, body, player, dist, dx, dy);
    }

    this.enforceTerrainBounds(body);
    this.setFlipX(!this.facingRight);
    this.updateTelegraphIndicator();
    this.updateHealthBar(false);
  }

  protected updateBossAI(
    dtMs: number,
    body: Phaser.Physics.Arcade.Body,
    player: PlayableHero,
    dist: number,
    dx: number,
    dy: number
  ): void {
    if (!this.bossVariant) return;
    const profile = BOSS_PROFILES[this.bossVariant];

    if (this.aiState === 'windup') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      this.play(this.rig.windupAnim, true);
      this.drawBossTelegraph(profile.accentColor);

      if (this.stateTimerMs <= 0) {
        this.clearBossTelegraph();
        this.aiState = 'attack';
        this.bossHitApplied = false;

        if (this.bossMove === 'slam') {
          this.stateTimerMs = 280;
          this.play(this.rig.attackAnim, true);
          const slamX = this.x + (this.facingRight ? 42 : -42);
          const waveSpeed = this.bossPhase === 2 ? 330 : 265;
          this.vfx.spawnShockwave(slamX, this.groundY - 4, profile.accentColor, 1.8);
          this.vfx.spawnBurst(slamX, this.groundY - 8, profile.accentColor, 16, 42);
          this.vfx.cameraShake(0.009, 170);
          audioSystem.playHit(true);

          if (!player.isDead && Math.abs(player.x - slamX) <= 105 && Math.abs(player.y - this.y) <= 72) {
            this.bossHitApplied = true;
            player.takeDamage(this.stats.damage, this.x, 'melee');
          }
          if (this.callbacks.onSpawnShockwave) {
            const waveDmg = Math.round(this.stats.damage * 0.8);
            this.callbacks.onSpawnShockwave(this.x - 16, this.groundY, -1, waveSpeed, waveDmg, profile.accentColor);
            this.callbacks.onSpawnShockwave(this.x + 16, this.groundY, 1, waveSpeed, waveDmg, profile.accentColor);
          }
        } else if (this.bossMove === 'charge') {
          this.stateTimerMs = 560;
          this.bossAfterimageMs = 0;
          this.play(this.rig.walkAnim, true);
          audioSystem.playDash(true);
        } else if (this.bossMove === 'volley') {
          this.stateTimerMs = 260;
          this.play(this.rig.attackAnim, true);
          this.fireBossVolley(player);
        } else if (this.bossMove === 'leap') {
          this.stateTimerMs = this.leapDurationMs;
          this.leapElapsedMs = 0;
          this.leapStartX = this.x;
          this.leapStartY = this.y;
          body.setAllowGravity(false);
          body.setVelocity(0, 0);
          this.play(this.rig.windupAnim, true);
          audioSystem.playVault();
        }
      }
      return;
    }

    if (this.aiState === 'attack') {
      this.stateTimerMs -= dtMs;

      if (this.bossMove === 'slam') {
        body.setVelocityX(0);
        if (!this.bossHitApplied && !player.isDead) {
          const slamX = this.x + (this.facingRight ? 42 : -42);
          if (Math.abs(player.x - slamX) <= 105 && Math.abs(player.y - this.y) <= 72) {
            this.bossHitApplied = true;
            player.takeDamage(this.stats.damage, this.x, 'melee');
          }
        }
      } else if (this.bossMove === 'charge') {
        const chillMult = this.chillMs > 0 ? 0.65 : 1;
        const chargeSpeed = (this.bossPhase === 2 ? 420 : 350) * chillMult;
        body.setVelocityX(this.bossChargeDir * chargeSpeed);
        this.facingRight = this.bossChargeDir > 0;
        this.bossAfterimageMs -= dtMs;
        if (this.bossAfterimageMs <= 0) {
          this.bossAfterimageMs = 45;
          this.vfx.spawnAfterimage(this, profile.accentColor, 0.55);
        }
        if (!this.bossHitApplied && !player.isDead && Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) < 58) {
          this.bossHitApplied = true;
          player.takeDamage(this.stats.damage, this.x, 'melee');
        }
        const hitWall =
          (this.bossChargeDir < 0 && this.x <= this.terrainMinX + 4) ||
          (this.bossChargeDir > 0 && this.x >= this.terrainMaxX - 4);
        if (hitWall) {
          body.setVelocityX(0);
          this.vfx.cameraShake(0.006, 110);
          this.stateTimerMs = 0;
        }
      } else if (this.bossMove === 'leap') {
        this.leapElapsedMs += dtMs;
        const t = Phaser.Math.Clamp(this.leapElapsedMs / this.leapDurationMs, 0, 1);
        const nx = Phaser.Math.Linear(this.leapStartX, this.leapEndX, t);
        const ny = Phaser.Math.Linear(this.leapStartY, this.leapEndY, t) - Math.sin(t * Math.PI) * 170;
        this.setPosition(nx, ny);
        if (t >= 1) {
          this.setPosition(this.leapEndX, this.leapEndY);
          body.setAllowGravity(true);
          body.setVelocity(0, 0);
          this.play(this.rig.attackAnim, true);
          this.vfx.spawnShockwave(this.x, this.groundY - 4, profile.accentColor, 2.0);
          this.vfx.spawnBurst(this.x, this.groundY - 10, profile.accentColor, 22, 54);
          this.vfx.cameraShake(0.012, 220);
          this.vfx.triggerHitstop(44);
          audioSystem.playHit(true);

          if (!player.isDead && Math.abs(player.x - this.x) <= 115 && Math.abs(player.y - this.y) <= 78) {
            player.takeDamage(Math.round(this.stats.damage * 1.15), this.x, 'melee');
          }
          if (this.callbacks.onSpawnShockwave) {
            const waveSpeed = this.bossPhase === 2 ? 340 : 280;
            const waveDmg = Math.round(this.stats.damage * 0.85);
            this.callbacks.onSpawnShockwave(this.x - 18, this.groundY, -1, waveSpeed, waveDmg, profile.accentColor);
            this.callbacks.onSpawnShockwave(this.x + 18, this.groundY, 1, waveSpeed, waveDmg, profile.accentColor);
          }
          this.stateTimerMs = 0;
        }
      } else {
        body.setVelocityX(0);
      }

      if (this.stateTimerMs <= 0) {
        body.setAllowGravity(true);
        this.aiState = 'recover';
        this.stateTimerMs = this.bossPhase === 2 ? 260 : 380;
        this.attackCooldownMs = this.bossPhase === 2 ? 900 : 1250;
      }
      return;
    }

    if (this.aiState === 'recover') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      if (this.stateTimerMs <= 0) this.aiState = 'patrol';
      return;
    }

    // Idle / Chase / Choose next boss move
    if (dist <= this.stats.detectRange && Math.abs(dy) < 190) {
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;

      if (this.attackCooldownMs <= 0 && body.blocked.down) {
        this.chooseNextBossMove(dist, dx);
        return;
      }

      const atEdge = (moveDir < 0 && this.x <= this.terrainMinX + 2) || (moveDir > 0 && this.x >= this.terrainMaxX - 2);
      const chillMult = this.chillMs > 0 ? 0.55 : 1;
      const speed = this.stats.speed * (this.bossPhase === 2 ? 1.2 : 1) * chillMult;
      body.setVelocityX(atEdge ? 0 : moveDir * speed);
      this.play(this.rig.walkAnim, true);
    } else {
      const minP = Math.max(this.terrainMinX, this.spawnX - this.patrolRadius);
      const maxP = Math.min(this.terrainMaxX, this.spawnX + this.patrolRadius);
      if (this.x >= maxP || body.blocked.right) this.patrolDir = -1;
      if (this.x <= minP || body.blocked.left) this.patrolDir = 1;
      this.facingRight = this.patrolDir > 0;
      const chillMult = this.chillMs > 0 ? 0.55 : 1;
      body.setVelocityX(this.patrolDir * this.stats.speed * 0.65 * chillMult);
      this.play(this.rig.walkAnim, true);
    }
  }

  private chooseNextBossMove(dist: number, dx: number): void {
    if (!this.bossVariant) return;
    const profile = BOSS_PROFILES[this.bossVariant];

    if (dist < 115) {
      this.bossMove = 'slam';
    } else if (this.bossVariant === 'obsidian_overlord' && dist > 205 && this.bossCycleIdx % 2 === 0) {
      this.bossMove = 'leap';
    } else {
      this.bossMove = profile.rotation[this.bossCycleIdx % profile.rotation.length];
    }
    this.bossCycleIdx++;

    this.facingRight = dx >= 0;
    this.aiState = 'windup';
    this.vfx.spawnAttackGlint(this.x + (this.facingRight ? 16 : -16), this.y - 34, 0xff7a90);
    const windupFactor = this.bossPhase === 2 ? 0.85 : 1;

    if (this.bossMove === 'slam') {
      this.stateTimerMs = Math.round(600 * windupFactor);
    } else if (this.bossMove === 'charge') {
      this.bossChargeDir = dx >= 0 ? 1 : -1;
      this.stateTimerMs = Math.round(580 * windupFactor);
    } else if (this.bossMove === 'volley') {
      this.stateTimerMs = Math.round(540 * windupFactor);
    } else {
      // Leap onto player's arena X
      this.leapEndX = Phaser.Math.Clamp(this.x + dx, this.terrainMinX + 24, this.terrainMaxX - 24);
      this.leapEndY = this.groundY - this.rig.footOffset * (this.rig.isCustomBoss && this.rig.defaultScale ? this.rig.defaultScale : profile.scale);
      this.stateTimerMs = Math.round(640 * windupFactor);
    }
  }

  private drawBossTelegraph(color: number): void {
    if (!this.telegraphGraphic) return;
    this.telegraphGraphic.clear();
    const pulse = 0.45 + 0.35 * Math.abs(Math.sin(this.scene.time.now * 0.02));

    if (this.bossMove === 'charge') {
      const len = 300;
      const startX = this.x;
      const endX = Phaser.Math.Clamp(startX + this.bossChargeDir * len, this.terrainMinX, this.terrainMaxX);
      const yLine = this.groundY - 4;
      this.telegraphGraphic.lineStyle(3, color, pulse * 0.8);
      this.telegraphGraphic.lineBetween(startX, yLine, endX, yLine);
      for (let i = 1; i <= 3; i++) {
        const cx = startX + ((endX - startX) * i) / 4;
        const backX = cx - this.bossChargeDir * 10;
        this.telegraphGraphic.lineBetween(backX, yLine - 6, cx, yLine);
        this.telegraphGraphic.lineBetween(backX, yLine + 6, cx, yLine);
      }
    } else if (this.bossMove === 'leap') {
      this.telegraphGraphic.fillStyle(color, pulse * 0.35);
      this.telegraphGraphic.fillEllipse(this.leapEndX, this.groundY - 3, 130, 18);
      this.telegraphGraphic.lineStyle(2, color, pulse);
      this.telegraphGraphic.strokeEllipse(this.leapEndX, this.groundY - 3, 130, 18);
    }
  }

  private fireBossVolley(player: PlayableHero): void {
    if (!this.bossVariant) return;
    const heavyVolley =
      this.bossVariant === 'obsidian_overlord' ||
      this.bossVariant === 'glacial_archon' ||
      this.bossVariant === 'infernal_behemoth';
    const orbCount = heavyVolley ? (this.bossPhase === 2 ? 7 : 5) : this.bossPhase === 2 ? 5 : 3;
    const baseAngle = player.isDead
      ? this.facingRight
        ? 0
        : Math.PI
      : Phaser.Math.Angle.Between(this.x, this.y - 10, player.x, player.y);
    const speed = this.bossPhase === 2 ? 355 : 300;
    const dmg = Math.round(this.stats.damage * 0.65);
    const spread = heavyVolley ? 0.85 : 0.56;

    for (let i = 0; i < orbCount; i++) {
      const ratio = i / (orbCount - 1) - 0.5;
      const ang = baseAngle + ratio * spread;
      this.callbacks.onFireProjectile(
        this.x + Math.cos(ang) * 18,
        this.y - 10 + Math.sin(ang) * 18,
        Math.cos(ang) * speed,
        Math.sin(ang) * speed,
        dmg
      );
    }
    this.vfx.spawnBurst(this.x, this.y - 10, this.stats.accentColor, 10, 26);
    audioSystem.playEvade();
  }

  private updateCrawlerAI(
    dtMs: number,
    body: Phaser.Physics.Arcade.Body,
    player: PlayableHero,
    dist: number,
    dx: number,
    dy: number
  ): void {
    if (this.aiState === 'windup') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(body.velocity.x * 0.8);
      this.play(this.rig.windupAnim, true);
      if (this.stateTimerMs <= 0) {
        this.aiState = 'attack';
        this.stateTimerMs = this.archetype === 'frost_hopper' ? 360 : this.archetype === 'void_lancer' ? 320 : 240;
        if (this.archetype === 'shadow_stalker' && !player.isDead) {
          this.vfx.spawnBurst(this.x, this.y, 0xc864ff, 12, 28);
          const behindX = Phaser.Math.Clamp(
            player.x + (player.facingRight ? -56 : 56),
            this.terrainMinX + 8,
            this.terrainMaxX - 8
          );
          this.setX(behindX);
          this.facingRight = player.x >= this.x;
          this.vfx.spawnBurst(this.x, this.y, 0xc864ff, 12, 28);
        }
        const dir = this.facingRight ? 1 : -1;
        const hasRoom = dir > 0 ? this.x < this.terrainMaxX - 12 : this.x > this.terrainMinX + 12;
        if (this.archetype === 'frost_hopper') {
          body.setVelocity(hasRoom ? dir * 235 : 0, -260);
        } else if (this.archetype === 'void_lancer') {
          body.setVelocity(hasRoom ? dir * 420 : 0, 0);
          audioSystem.playDash(false);
        } else {
          body.setVelocity(hasRoom ? dir * 255 : 0, -90);
        }
        this.play(this.rig.attackAnim, true);
      }
      return;
    }

    if (this.aiState === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.archetype === 'void_lancer' && Math.random() < 0.6) {
        this.vfx.spawnAfterimage(this, 0x8cf0ff, 0.45);
      }
      if (!player.isDead && Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) < 38) {
        const hit = player.takeDamage(this.stats.damage, this.x, 'melee');
        if (hit && this.archetype === 'frost_hopper') {
          this.callbacks.onApplyPlayerChill?.(1800);
        }
      }
      if (this.stateTimerMs <= 0) {
        this.aiState = 'recover';
        this.stateTimerMs = 320;
        this.attackCooldownMs = this.stats.attackCooldownMs;
      }
      return;
    }

    if (this.archetype === 'cinder_imp' && !this.impExploded && !player.isDead && dist <= 68) {
      this.impExploded = true;
      this.callbacks.onSpawnExplosiveRing?.(this.x, this.y, 92, Math.round(this.stats.damage * 1.45));
      this.vfx.spawnFloatingText(this.x, this.y - 36, 'VOLATILE!', 0xff8c42);
    }

    if (this.aiState === 'recover') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(body.velocity.x * 0.85);
      if (this.stateTimerMs <= 0) this.aiState = 'patrol';
      return;
    }

    const effDetectCrawler = this.aggroTimerMs > 0 ? 820 : this.stats.detectRange;
    const effVertCrawler = this.aggroTimerMs > 0 ? 260 : 96;
    if (dist <= effDetectCrawler && Math.abs(dy) < effVertCrawler) {
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      const atEdge = (moveDir < 0 && this.x <= this.terrainMinX + 2) || (moveDir > 0 && this.x >= this.terrainMaxX - 2);

      if (dist <= this.stats.attackRange && this.attackCooldownMs <= 0 && body.blocked.down) {
        this.aiState = 'windup';
        this.stateTimerMs = this.stats.windupMs;
        this.vfx.spawnAttackGlint(this.x + (this.facingRight ? 12 : -12), this.y - 16, 0xffe47a);
        return;
      }
      if (atEdge) {
        body.setVelocityX(0);
        this.play(this.rig.windupAnim, true);
      } else {
        const chillMult = this.chillMs > 0 ? 0.55 : 1;
        body.setVelocityX(moveDir * this.stats.speed * 1.12 * chillMult);
        this.play(this.rig.walkAnim, true);
      }
    } else {
      const minP = Math.max(this.terrainMinX, this.spawnX - this.patrolRadius);
      const maxP = Math.min(this.terrainMaxX, this.spawnX + this.patrolRadius);
      if (this.x >= maxP || body.blocked.right) this.patrolDir = -1;
      if (this.x <= minP || body.blocked.left) this.patrolDir = 1;
      this.facingRight = this.patrolDir > 0;
      const chillMult = this.chillMs > 0 ? 0.55 : 1;
      body.setVelocityX(this.patrolDir * this.stats.speed * 0.65 * chillMult);
      this.play(this.rig.walkAnim, true);
    }
  }

  private updateWispAI(
    dtMs: number,
    body: Phaser.Physics.Arcade.Body,
    player: PlayableHero,
    dist: number,
    dx: number
  ): void {
    const hover = Math.sin(this.scene.time.now * 0.004 + this.spawnX) * 12;

    if (this.archetype === 'blood_acolyte' && this.callbacks.getAllies) {
      this.healCooldownMs -= dtMs;
      if (this.healCooldownMs <= 0) {
        let bestAlly: Enemy | null = null;
        let bestRatio = 0.92;
        for (const ally of this.callbacks.getAllies()) {
          if (!ally.active || ally.isDead || ally === this) continue;
          const d = Phaser.Math.Distance.Between(this.x, this.y, ally.x, ally.y);
          const ratio = ally.hp / Math.max(1, ally.maxHp);
          if (d <= 420 && ratio < bestRatio) {
            bestRatio = ratio;
            bestAlly = ally;
          }
        }
        if (bestAlly) {
          this.healCooldownMs = 4800;
          const healAmt = Math.max(12, Math.round(bestAlly.maxHp * 0.15));
          bestAlly.hp = Math.min(bestAlly.maxHp, bestAlly.hp + healAmt);
          bestAlly.updateHealthBar(true);
          this.vfx.spawnFloatingText(bestAlly.x, bestAlly.y - 36, `+${healAmt} HEAL`, 0xff7597);
          const line = this.scene.add.graphics().setDepth(48);
          line.lineStyle(3, 0xff4d7d, 0.9);
          line.lineBetween(this.x, this.y, bestAlly.x, bestAlly.y);
          this.scene.tweens.add({
            targets: line,
            alpha: 0,
            duration: 320,
            onComplete: () => line.destroy()
          });
        } else {
          this.healCooldownMs = 1200;
        }
      }
    }

    if (this.aiState === 'windup') {
      this.stateTimerMs -= dtMs;
      body.setVelocity(body.velocity.x * 0.85, body.velocity.y * 0.85);
      this.facingRight = dx >= 0;
      this.play(this.rig.windupAnim, true);
      if (this.stateTimerMs <= 0) {
        this.aiState = 'attack';
        this.stateTimerMs = 200;
        this.attackCooldownMs = this.stats.attackCooldownMs;
        this.play(this.rig.attackAnim, true);
        if (!player.isDead) {
          if (this.archetype === 'blood_acolyte') {
            const baseAng = Phaser.Math.Angle.Between(this.x, this.y, player.x, player.y - 4);
            const spd = 195;
            for (const off of [-0.22, 0, 0.22]) {
              const ang = baseAng + off;
              this.callbacks.onFireProjectile(
                this.x + Math.cos(ang) * 12,
                this.y + Math.sin(ang) * 12,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd,
                Math.round(this.stats.damage * 0.8)
              );
            }
            this.vfx.spawnBurst(this.x, this.y, 0xff5277, 8, 20);
          } else if (this.archetype === 'cryo_seer' && this.callbacks.onSpawnFallingIcicle) {
            const groundBelow = player.y + 56;
            const topY = Math.max(20, groundBelow - 330);
            for (const ox of [-64, 0, 64]) {
              this.callbacks.onSpawnFallingIcicle(player.x + ox, topY, groundBelow, Math.round(this.stats.damage * 0.9));
            }
            this.vfx.spawnBurst(this.x, this.y, 0x9ef4ff, 8, 20);
          } else if (this.archetype === 'ember_pyromancer') {
            const ang = Phaser.Math.Angle.Between(this.x, this.y, player.x, player.y - 4);
            const spd = 205;
            this.callbacks.onFireProjectile(
              this.x + Math.cos(ang) * 12,
              this.y + Math.sin(ang) * 12,
              Math.cos(ang) * spd,
              Math.sin(ang) * spd,
              this.stats.damage
            );
            this.callbacks.onSpawnLavaPool?.(player.x, player.y + 56, Math.round(this.stats.damage * 0.48), 3500);
            this.vfx.spawnBurst(this.x, this.y, 0xff9f38, 8, 20);
          } else {
            const pBody = player.body as Phaser.Physics.Arcade.Body;
            const leadX = player.x + (pBody?.velocity.x ?? 0) * 0.18;
            const leadY = player.y - 4 + (pBody?.velocity.y ?? 0) * 0.08;
            const ang = Phaser.Math.Angle.Between(this.x, this.y, leadX, leadY);
            const spd = 275;
            this.callbacks.onFireProjectile(
              this.x + Math.cos(ang) * 12,
              this.y + Math.sin(ang) * 12,
              Math.cos(ang) * spd,
              Math.sin(ang) * spd,
              this.stats.damage
            );
            this.vfx.spawnBurst(this.x, this.y, COLORS.violet, 6, 16);
          }
        }
      }
      return;
    }

    if (this.aiState === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.stateTimerMs <= 0) this.aiState = 'patrol';
      return;
    }

    const effDetectWisp = this.aggroTimerMs > 0 ? 820 : this.stats.detectRange;
    if (dist <= effDetectWisp) {
      this.facingRight = dx >= 0;
      const desiredDist = 135;
      const desiredY = Math.min(this.spawnY + 75, player.y - 62) + hover * 0.4;
      const dirX = dist < desiredDist - 20 ? -Math.sign(dx || 1) : dist > desiredDist + 20 ? Math.sign(dx || 1) : 0;
      const chillMult = this.chillMs > 0 ? 0.55 : 1;
      body.setVelocity(
        dirX * this.stats.speed * chillMult,
        Phaser.Math.Clamp((desiredY - this.y) * 2.2 * chillMult, -62, 62)
      );
      this.play(this.rig.walkAnim, true);

      if (dist <= this.stats.attackRange && this.attackCooldownMs <= 0) {
        this.aiState = 'windup';
        this.stateTimerMs = this.stats.windupMs;
        this.vfx.spawnAttackGlint(this.x + (this.facingRight ? 10 : -10), this.y - 18, 0xc77dff);
      }
    } else {
      const targetX = this.spawnX + Math.sin(this.scene.time.now * 0.0012 + this.spawnY) * this.patrolRadius;
      const targetY = this.spawnY + hover;
      this.facingRight = targetX >= this.x;
      const chillMult = this.chillMs > 0 ? 0.55 : 1;
      body.setVelocity(
        Phaser.Math.Clamp((targetX - this.x) * 1.6 * chillMult, -48, 48),
        Phaser.Math.Clamp((targetY - this.y) * 2 * chillMult, -44, 44)
      );
      this.play(this.rig.walkAnim, true);
    }
  }

  private updateSentinelAI(
    dtMs: number,
    body: Phaser.Physics.Arcade.Body,
    player: PlayableHero,
    dist: number,
    dx: number,
    dy: number
  ): void {
    if (this.aiState === 'windup') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      this.play(this.rig.windupAnim, true);
      if (this.archetype === 'infernal_knight' && this.knightChargeMode && this.telegraphGraphic) {
        this.telegraphGraphic.clear();
        const len = 260;
        const startX = this.x;
        const endX = Phaser.Math.Clamp(startX + this.knightChargeDir * len, this.terrainMinX, this.terrainMaxX);
        const yLine = this.groundY - 4;
        this.telegraphGraphic.lineStyle(3, 0xff4d3b, 0.78);
        this.telegraphGraphic.lineBetween(startX, yLine, endX, yLine);
        this.telegraphGraphic.lineStyle(2, 0xffae33, 0.92);
        for (let i = 1; i <= 3; i++) {
          const cx = startX + ((endX - startX) * i) / 4;
          const backX = cx - this.knightChargeDir * 10;
          this.telegraphGraphic.lineBetween(backX, yLine - 6, cx, yLine);
          this.telegraphGraphic.lineBetween(backX, yLine + 6, cx, yLine);
        }
      }
      if (this.stateTimerMs <= 0) {
        this.clearBossTelegraph();
        this.aiState = 'attack';
        this.slamDidHit = false;
        if (this.archetype === 'infernal_knight' && this.knightChargeMode) {
          this.stateTimerMs = 460;
          this.knightChargeAfterimageMs = 0;
          this.play(this.rig.walkAnim, true);
          audioSystem.playDash(true);
        } else if (this.sentinelRangedMode) {
          // Anti-kite ranged counter: hurl a fast arcane boulder toward the distant player
          this.stateTimerMs = 240;
          this.play(this.rig.attackAnim, true);
          const dir: -1 | 1 = this.facingRight ? 1 : -1;
          if (!player.isDead) {
            const ang = Phaser.Math.Angle.Between(this.x, this.y - 8, player.x, player.y - 6);
            this.callbacks.onFireProjectile(
              this.x + Math.cos(ang) * 24,
              this.y - 8 + Math.sin(ang) * 24,
              Math.cos(ang) * 290,
              Math.sin(ang) * 290,
              Math.round(this.stats.damage * 0.72)
            );
          }
          if (this.callbacks.onSpawnShockwave) {
            this.callbacks.onSpawnShockwave(
              this.x + dir * 20,
              this.groundY,
              dir,
              275,
              Math.round(this.stats.damage * 0.68),
              this.stats.accentColor
            );
          }
          this.vfx.spawnBurst(this.x + dir * 22, this.y - 8, this.stats.accentColor, 10, 26);
          audioSystem.playEvade();
        } else {
          this.stateTimerMs = 280;
          this.play(this.rig.attackAnim, true);
          const slamX = this.x + (this.facingRight ? 32 : -32);
          const footY = this.y + 42;
          this.vfx.spawnShockwave(slamX, footY, this.stats.accentColor, 1.35);
          this.vfx.spawnBurst(slamX, footY - 4, this.stats.accentColor, 12, 32);
          this.vfx.cameraShake(0.005, 125);
          audioSystem.playHit(true);

          if (this.archetype === 'obsidian_bulwark' && this.callbacks.onSpawnShockwave) {
            const dir: -1 | 1 = this.facingRight ? 1 : -1;
            this.callbacks.onSpawnShockwave(this.x + dir * 20, this.groundY, dir, 250, Math.round(this.stats.damage * 0.72), 0xb075ff);
          } else if ((this.archetype === 'glacial_goliath' || this.archetype === 'frost_knight')) {
            if (this.callbacks.onSpawnShockwave) {
              const dmg = Math.round(this.stats.damage * 0.65);
              this.callbacks.onSpawnShockwave(this.x - 16, this.groundY, -1, 235, dmg, 0x72e4ff);
              this.callbacks.onSpawnShockwave(this.x + 16, this.groundY, 1, 235, dmg, 0x72e4ff);
            }
            if (!player.isDead && Math.abs(player.x - slamX) <= 95 && Math.abs(player.y - this.y) <= 72) {
              this.callbacks.onApplyPlayerChill?.(2000);
            }
          } else if (this.archetype === 'infernal_knight') {
            const baseAng = this.facingRight ? 0 : Math.PI;
            const spd = 225;
            const dmg = Math.round(this.stats.damage * 0.62);
            for (const off of [-0.3, 0, 0.3]) {
              const ang = baseAng + off;
              this.callbacks.onFireProjectile(
                this.x + Math.cos(ang) * 20,
                this.y - 6 + Math.sin(ang) * 20,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd,
                dmg
              );
            }
          }
        }
      }
      return;
    }

    if (this.aiState === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.archetype === 'infernal_knight' && this.knightChargeMode) {
        const chillMult = this.chillMs > 0 ? 0.65 : 1;
        body.setVelocityX(this.knightChargeDir * 330 * chillMult);
        this.facingRight = this.knightChargeDir > 0;
        this.knightChargeAfterimageMs -= dtMs;
        if (this.knightChargeAfterimageMs <= 0) {
          this.knightChargeAfterimageMs = 48;
          this.vfx.spawnAfterimage(this, 0xff5a36, 0.5);
        }
        if (!this.slamDidHit && !player.isDead && Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) < 48) {
          this.slamDidHit = true;
          player.takeDamage(this.stats.damage, this.x, 'melee');
        }
        const hitWall =
          (this.knightChargeDir < 0 && this.x <= this.terrainMinX + 4) ||
          (this.knightChargeDir > 0 && this.x >= this.terrainMaxX - 4);
        if (hitWall) {
          body.setVelocityX(0);
          this.stateTimerMs = 0;
        }
      } else {
        body.setVelocityX(0);
        if (!this.slamDidHit && !player.isDead) {
          const slamX = this.x + (this.facingRight ? 32 : -32);
          if (Math.abs(player.x - slamX) <= 68 && Math.abs(player.y - this.y) <= 58) {
            this.slamDidHit = true;
            player.takeDamage(this.stats.damage, this.x, 'melee');
          }
        }
      }
      if (this.stateTimerMs <= 0) {
        this.knightChargeMode = false;
        this.sentinelRangedMode = false;
        this.aiState = 'recover';
        this.stateTimerMs = 380;
        this.attackCooldownMs = this.stats.attackCooldownMs;
      }
      return;
    }

    if (this.aiState === 'recover') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      if (this.stateTimerMs <= 0) this.aiState = 'patrol';
      return;
    }

    const effDetectSent = this.aggroTimerMs > 0 ? 820 : this.stats.detectRange;
    const effVertSent = this.aggroTimerMs > 0 ? 260 : 120;
    if (dist <= effDetectSent && Math.abs(dy) < effVertSent) {
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      const atEdge = (moveDir < 0 && this.x <= this.terrainMinX + 2) || (moveDir > 0 && this.x >= this.terrainMaxX - 2);

      // Anti-kite ranged counter for ALL Sentinels when aggroed by distant ranged heroes
      if (dist > 155 && dist <= 540 && this.attackCooldownMs <= 0 && (this.aggroTimerMs > 0 || atEdge)) {
        this.sentinelRangedMode = true;
        this.knightChargeMode = false;
        this.aiState = 'windup';
        this.stateTimerMs = this.stats.windupMs;
        this.vfx.spawnAttackGlint(this.x + (this.facingRight ? 14 : -14), this.y - 24, 0xffe47a);
        return;
      }

      const effectiveRange = this.archetype === 'infernal_knight' ? Math.max(this.stats.attackRange, 190) : this.stats.attackRange;
      if (dist <= effectiveRange && this.attackCooldownMs <= 0) {
        this.sentinelRangedMode = false;
        if (this.archetype === 'infernal_knight') {
          this.knightChargeMode = dist > 96 || this.knightCycle % 2 === 1;
          this.knightChargeDir = dx >= 0 ? 1 : -1;
          this.knightCycle++;
        } else {
          this.knightChargeMode = false;
        }
        this.aiState = 'windup';
        this.stateTimerMs = this.stats.windupMs;
        this.vfx.spawnAttackGlint(this.x + (this.facingRight ? 14 : -14), this.y - 24, this.isBoss ? 0xff7a90 : 0xffe47a);
        return;
      }
      const chillMult = this.chillMs > 0 ? 0.55 : 1;
      body.setVelocityX(atEdge ? 0 : moveDir * this.stats.speed * chillMult);
      this.play(this.rig.walkAnim, true);
    } else {
      const minP = Math.max(this.terrainMinX, this.spawnX - this.patrolRadius);
      const maxP = Math.min(this.terrainMaxX, this.spawnX + this.patrolRadius);
      if (this.x >= maxP || body.blocked.right) this.patrolDir = -1;
      if (this.x <= minP || body.blocked.left) this.patrolDir = 1;
      this.facingRight = this.patrolDir > 0;
      const chillMult = this.chillMs > 0 ? 0.55 : 1;
      body.setVelocityX(this.patrolDir * this.stats.speed * 0.65 * chillMult);
      this.play(this.rig.walkAnim, true);
    }
  }

  private playHurtAnim(): void {
    this.play(this.rig.hurtAnim, true);
  }

  private updateHealthBar(forceShow: boolean): void {
    // Bosses use the dedicated Top-Center Boss Health Bar in UIScene
    if (this.isBoss) {
      this.hpBarBg.setVisible(false);
      this.hpBarTrail.setVisible(false);
      this.hpBarFill.setVisible(false);
      return;
    }

    const offset = this.enemyType === 'sentinel' ? 50 : 28;
    const barW = this.enemyType === 'sentinel' ? 46 : 32;
    const ratio = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);

    if (ratio >= this.hpTrailRatio) {
      this.hpTrailRatio = ratio;
    } else {
      this.hpTrailRatio = Math.max(ratio, this.hpTrailRatio - 0.018);
    }

    if (forceShow || this.hp < this.maxHp) {
      this.hpBarBg.setVisible(true);
      this.hpBarTrail.setVisible(true);
      this.hpBarFill.setVisible(true);
    }
    const bx = Math.round(this.x - barW / 2);
    const by = Math.round(this.y - offset);
    this.hpBarBg.setPosition(Math.round(this.x), by);
    this.hpBarTrail.setPosition(bx, by);
    this.hpBarTrail.width = Math.round(barW * this.hpTrailRatio);
    this.hpBarFill.setPosition(bx, by);
    this.hpBarFill.width = Math.round(barW * ratio);
  }

  public override destroy(fromScene?: boolean): void {
    if (this.hpBarBg?.scene) this.hpBarBg.destroy();
    if (this.hpBarTrail?.scene) this.hpBarTrail.destroy();
    if (this.hpBarFill?.scene) this.hpBarFill.destroy();
    if (this.telegraphText?.scene) this.telegraphText.destroy();
    if (this.telegraphGraphic?.scene) this.telegraphGraphic.destroy();
    for (const s of this.stunStars) {
      if (s?.scene) s.destroy();
    }
    super.destroy(fromScene);
  }
}
