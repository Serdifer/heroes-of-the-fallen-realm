export type HeroId =
  | 'shadow_hunter'
  | 'frost_sorceress'
  | 'stone_guardian'
  | 'demon_archer'
  | 'tactical_ranger';

export type AbilitySlotKey = 'q' | 'w' | 'e' | 'r' | 'shift';

export type EnemyType = 'crawler' | 'wisp' | 'sentinel';

export type EnemyArchetype =
  | 'ruin_crawler'
  | 'ruin_wisp'
  | 'ruin_sentinel'
  | 'shadow_stalker'
  | 'void_lancer'
  | 'blood_acolyte'
  | 'obsidian_bulwark'
  | 'frost_hopper'
  | 'cryo_seer'
  | 'frost_knight'
  | 'glacial_goliath'
  | 'cinder_imp'
  | 'ember_pyromancer'
  | 'infernal_knight'
  | 'crypt_skeleton';

export type BossVariant =
  | 'bridge_warden'
  | 'obsidian_overlord'
  | 'glacial_archon'
  | 'infernal_behemoth'
  | 'grave_keeper'
  | 'raven_lord'
  | 'webweaver_queen'
  | 'garden_terror'
  | 'sun_temple_guardian';

export type UltimateChoice =
  | 'none'
  | 'metamorphosis'
  | 'nowhere_to_hide'
  | 'water_elemental'
  | 'ring_of_frost'
  | 'avatar'
  | 'haymaker'
  | 'strafe'
  | 'rain_of_vengeance'
  | 'hyperion'
  | 'raiders';

export type TalentId =
  // Shadow Hunter
  | 'ult_metamorphosis'
  | 'ult_nowhere_to_hide'
  | 'immolation'
  | 'hunters_onslaught'
  | 'sixth_sense'
  | 'friend_or_foe'
  | 'unbound'
  | 'blades_of_azzinoth'
  // Frost Sorceress
  | 'ult_water_elemental'
  | 'ult_ring_of_frost'
  | 'fs_ice_lance'
  | 'fs_frost_armor'
  | 'fs_fingers_of_frost'
  | 'fs_snowstorm'
  | 'fs_northern_exposure'
  | 'fs_deep_chill'
  // Stone Guardian
  | 'ult_avatar'
  | 'ult_haymaker'
  | 'sg_perfect_storm'
  | 'sg_third_wind'
  | 'sg_reverberation'
  | 'sg_heavy_impact'
  | 'sg_healing_static'
  | 'sg_give_em_the_axe'
  // Demon Archer
  | 'ult_strafe'
  | 'ult_rain_of_vengeance'
  | 'da_puncturing_arrow'
  | 'da_arsenal'
  | 'da_tempered_by_discipline'
  | 'da_creed_of_the_hunter'
  | 'da_caltrops'
  | 'da_frost_shot'
  // Tactical Ranger
  | 'ult_hyperion'
  | 'ult_raiders'
  | 'tr_exterminator'
  | 'tr_ace_in_the_hole'
  | 'tr_fight_or_flight'
  | 'tr_heavy_slugs'
  | 'tr_giddy_up'
  | 'tr_behemoth_armor';

export interface TalentOptionDef {
  id: TalentId;
  name: string;
  shortDesc: string;
  iconKey: string;
  accentColor: number;
}

export interface TalentTierDef {
  unlockLevel: number;
  title: string;
  isUltimateTier: boolean;
  options: TalentOptionDef[];
}

export interface AbilityCooldownState {
  key: AbilitySlotKey;
  keyLabel: string;
  shortName: string;
  iconKey: string;
  remainingMs: number;
  totalMs: number;
  active?: boolean;
  locked?: boolean;
}

export interface HeroResourceHud {
  label: string;
  current: number;
  max: number;
  style: 'pips' | 'bar';
  color: number;
  fullColor?: number;
}

export interface PlayerCarryoverState {
  heroId?: HeroId;
  level: number;
  xp: number;
  bonusDamage: number;
  baseMaxHp: number;
  ultimateChoice: UltimateChoice;
  selectedTalents: TalentId[];
}

export interface BossHudInfo {
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  accentColor: number;
}

export interface HudSnapshot {
  heroId: HeroId;
  heroName: string;
  portraitKey: string;
  statusBuffs: string[];
  heroResource: HeroResourceHud | null;
  levelIndex: number;
  levelName: string;
  hp: number;
  maxHp: number;
  level: number;
  xp: number;
  xpToNext: number;
  ultimateChoice: UltimateChoice;
  pendingTalentTier: TalentTierDef | null;
  selectedTalents: TalentId[];
  demonFormActive: boolean;
  demonRemainingMs: number;
  demonDurationMs: number;
  evasionActive: boolean;
  evasionRemainingMs: number;
  sweepBuffRemainingMs: number;
  immolationRemainingMs: number;
  huntTargetingMs: number;
  comboCount: number;
  comboTimerRatio: number;
  bossHud: BossHudInfo | null;
  bossDefeated: boolean;
  abilities: AbilityCooldownState[];
  coopLabel: string;
  /** Dead in a boss fight while allies are still alive: no respawn until a kill or a wipe. */
  respawnBlocked: boolean;
  enemiesDefeated: number;
  totalEnemies: number;
  interactHint: string | null;
  objectiveText: string | null;
  muted: boolean;
  isDead: boolean;
  isVictory: boolean;
  hasNextLevel: boolean;
}

export interface HeroMovementConfig {
  maxSpeed: number;
  groundAccel: number;
  groundDecel: number;
  airAccel: number;
  airDecel: number;
  jumpVelocity: number;
  jumpCutMultiplier: number;
  coyoteTimeMs: number;
  jumpBufferMs: number;
  maxFallSpeed: number;
}

export interface ShadowHunterConfig {
  id: 'shadow_hunter';
  name: string;
  title: string;
  maxHp: number;
  maxFury: number;
  invulnerabilityMs: number;
  movement: HeroMovementConfig;
  passive: {
    name: string;
    lifeStealRatio: number;
    cooldownReductionPerHitMs: number;
    furyPerHit: number;
  };
  basicAttack: {
    name: string;
    damages: [number, number, number];
    cooldownMs: number;
    comboWindowMs: number;
    rangeX: number;
    rangeY: number;
    knockbackX: number;
    knockbackY: number;
  };
  qAbility: {
    name: string;
    cooldownMs: number;
    targetRange: number;
    durationMs: number;
    damage: number;
    arcHeight: number;
    fallbackDistance: number;
  };
  wAbility: {
    name: string;
    cooldownMs: number;
    dashSpeed: number;
    durationMs: number;
    damage: number;
    knockbackX: number;
    buffDurationMs: number;
    buffDamageMultiplier: number;
  };
  eAbility: {
    name: string;
    cooldownMs: number;
    durationMs: number;
  };
  rAbility: {
    name: string;
    cooldownMs: number;
    durationMs: number;
    leapDurationMs: number;
    slamDamage: number;
    slamRadius: number;
    slamKnockbackX: number;
    slamKnockbackY: number;
    bonusMaxHp: number;
    attackSpeedMultiplier: number;
    moveSpeedMultiplier: number;
    damageMultiplier: number;
    glideMaxFallSpeed: number;
    doubleJumpVelocity: number;
  };
}

export interface FrostSorceressConfig {
  id: 'frost_sorceress';
  name: string;
  title: string;
  maxHp: number;
  invulnerabilityMs: number;
  movement: HeroMovementConfig;
  passive: {
    name: string;
    chillDurationMs: number;
    chillSlowMultiplier: number;
    bonusDamageRatio: number;
  };
  basicAttack: {
    name: string;
    damage: number;
    cooldownMs: number;
    speed: number;
    range: number;
    knockbackX: number;
  };
  qAbility: {
    name: string;
    cooldownMs: number;
    damage: number;
    speed: number;
    range: number;
    chillDurationMs: number;
    knockbackX: number;
  };
  wAbility: {
    name: string;
    cooldownMs: number;
    waveCount: number;
    waveIntervalMs: number;
    damagePerWave: number;
    radius: number;
    castRange: number;
    chillDurationMs: number;
  };
  eAbility: {
    name: string;
    cooldownMs: number;
    damage: number;
    rangeX: number;
    rangeY: number;
    knockbackX: number;
    knockbackY: number;
    chillDurationMs: number;
  };
  rAbility: {
    name: string;
    cooldownMs: number;
    durationMs: number;
    boltDamage: number;
    boltIntervalMs: number;
    boltSpeed: number;
    attackRange: number;
    chillDurationMs: number;
  };
  shiftAbility: {
    name: string;
    cooldownMs: number;
    dashSpeed: number;
    durationMs: number;
    iframeMs: number;
  };
}

export interface StoneGuardianConfig {
  id: 'stone_guardian';
  name: string;
  title: string;
  maxHp: number;
  invulnerabilityMs: number;
  movement: HeroMovementConfig;
  passive: {
    name: string;
    delayMs: number;
    regenPerSec: number;
    lowHpRegenPerSec: number;
    lowHpThreshold: number;
  };
  basicAttack: {
    name: string;
    damage: number;
    cooldownMs: number;
    rangeX: number;
    rangeY: number;
    knockbackX: number;
    knockbackY: number;
  };
  qAbility: {
    name: string;
    cooldownMs: number;
    damage: number;
    speed: number;
    range: number;
    stunMs: number;
    knockbackX: number;
  };
  wAbility: {
    name: string;
    cooldownMs: number;
    damage: number;
    radius: number;
    slowDurationMs: number;
  };
  eAbility: {
    name: string;
    cooldownMs: number;
    damage: number;
    radius: number;
    distance: number;
    arcHeight: number;
    durationMs: number;
    armorRatio: number;
  };
  rAbility: {
    name: string;
    cooldownMs: number;
    durationMs: number;
    bonusMaxHp: number;
    damageMultiplier: number;
    scaleMultiplier: number;
  };
  shiftAbility: {
    name: string;
    cooldownMs: number;
    dashSpeed: number;
    durationMs: number;
    iframeMs: number;
  };
}

export interface DemonArcherConfig {
  id: 'demon_archer';
  name: string;
  title: string;
  maxHp: number;
  invulnerabilityMs: number;
  movement: HeroMovementConfig;
  passive: {
    name: string;
    maxStacks: number;
    decayMs: number;
    damagePerStack: number;
    speedPerStack: number;
  };
  basicAttack: {
    name: string;
    damage: number;
    cooldownMs: number;
    speed: number;
    range: number;
    knockbackX: number;
  };
  qAbility: {
    name: string;
    cooldownMs: number;
    damage: number;
    bounceDamage: number;
    bounces: number;
    bounceRange: number;
    speed: number;
    range: number;
  };
  wAbility: {
    name: string;
    cooldownMs: number;
    boltCount: number;
    spreadRad: number;
    damage: number;
    speed: number;
    range: number;
  };
  eAbility: {
    name: string;
    cooldownMs: number;
    dashSpeed: number;
    durationMs: number;
    iframeMs: number;
    empoweredMult: number;
  };
  rAbility: {
    name: string;
    cooldownMs: number;
    durationMs: number;
    fireIntervalMs: number;
    boltDamage: number;
    boltSpeed: number;
    range: number;
  };
  shiftAbility: {
    name: string;
    cooldownMs: number;
    dashSpeed: number;
    durationMs: number;
    iframeMs: number;
  };
}

export interface TacticalRangerConfig {
  id: 'tactical_ranger';
  name: string;
  title: string;
  maxHp: number;
  invulnerabilityMs: number;
  movement: HeroMovementConfig;
  passive: {
    name: string;
    shotsPerPepper: number;
    splashBonusRatio: number;
    splashRadius: number;
  };
  basicAttack: {
    name: string;
    damage: number;
    cooldownMs: number;
    speed: number;
    range: number;
    knockbackX: number;
  };
  qAbility: {
    name: string;
    cooldownMs: number;
    damage: number;
    speed: number;
    range: number;
    knockbackX: number;
  };
  wAbility: {
    name: string;
    cooldownMs: number;
    durationMs: number;
    attackSpeedMult: number;
    moveSpeedMult: number;
  };
  eAbility: {
    name: string;
    cooldownMs: number;
    healAmount: number;
    autoTriggerRatio: number;
  };
  rAbility: {
    name: string;
    cooldownMs: number;
    durationMs: number;
    strikeIntervalMs: number;
    strikeDamage: number;
    strikeRadius: number;
  };
  shiftAbility: {
    name: string;
    cooldownMs: number;
    dashSpeed: number;
    durationMs: number;
    iframeMs: number;
  };
}
