import type { StoneGuardianConfig } from '../types/game';

export const STONE_GUARDIAN_CONFIG: StoneGuardianConfig = {
  id: 'stone_guardian',
  name: 'THE STONE GUARDIAN',
  title: 'MOUNTAIN BREAKER',
  maxHp: 210,
  invulnerabilityMs: 700,
  movement: {
    maxSpeed: 195,
    groundAccel: 1700,
    groundDecel: 2300,
    airAccel: 1250,
    airDecel: 580,
    jumpVelocity: -500,
    jumpCutMultiplier: 0.48,
    coyoteTimeMs: 125,
    jumpBufferMs: 135,
    maxFallSpeed: 640
  },
  passive: {
    name: 'Second Wind',
    delayMs: 3500,
    regenPerSec: 6,
    lowHpRegenPerSec: 12,
    lowHpThreshold: 0.4
  },
  basicAttack: {
    name: 'HAMMER',
    damage: 30,
    cooldownMs: 520,
    rangeX: 84,
    rangeY: 58,
    knockbackX: 165,
    knockbackY: -80
  },
  qAbility: {
    name: 'BOLT',
    cooldownMs: 6500,
    damage: 44,
    speed: 620,
    range: 540,
    stunMs: 1600,
    knockbackX: 120
  },
  wAbility: {
    name: 'CLAP',
    cooldownMs: 7500,
    damage: 38,
    radius: 150,
    slowDurationMs: 3000
  },
  eAbility: {
    name: 'TOSS',
    cooldownMs: 8500,
    damage: 36,
    radius: 112,
    distance: 220,
    arcHeight: 88,
    durationMs: 360,
    armorRatio: 0.5
  },
  rAbility: {
    name: 'AVATAR',
    cooldownMs: 22000,
    durationMs: 10000,
    bonusMaxHp: 90,
    damageMultiplier: 1.35,
    scaleMultiplier: 1.22
  },
  shiftAbility: {
    name: 'GUARD',
    cooldownMs: 2800,
    dashSpeed: 420,
    durationMs: 145,
    iframeMs: 220
  }
};
