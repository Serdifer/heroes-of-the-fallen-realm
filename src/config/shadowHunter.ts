import type { ShadowHunterConfig } from '../types/game';

/**
 * Tunable configuration for Hero 1: The Shadow Hunter.
 * Calibrated for crisp 1024x576 1:1 high-detail pixel art.
 * Pure 4-ability kit (Q Dive, W Sweeping Strike, E Evasion, R Ultimate).
 */
export const SHADOW_HUNTER_CONFIG: ShadowHunterConfig = {
  id: 'shadow_hunter',
  name: 'THE SHADOW HUNTER',
  title: 'FEL-MARKED ASSASSIN',
  maxHp: 140,
  maxFury: 100,
  invulnerabilityMs: 650,
  movement: {
    maxSpeed: 245,
    groundAccel: 2050,
    groundDecel: 2400,
    airAccel: 1550,
    airDecel: 600,
    jumpVelocity: -490,
    jumpCutMultiplier: 0.48,
    coyoteTimeMs: 120,
    jumpBufferMs: 135,
    maxFallSpeed: 620
  },
  passive: {
    name: "Betrayer's Thirst",
    lifeStealRatio: 0.28,
    cooldownReductionPerHitMs: 1000,
    furyPerHit: 14
  },
  basicAttack: {
    name: 'TWIN GLAIVES',
    damages: [20, 22, 34],
    cooldownMs: 440,
    comboWindowMs: 900,
    rangeX: 78,
    rangeY: 52,
    knockbackX: 112,
    knockbackY: -60
  },
  qAbility: {
    name: 'DIVE',
    cooldownMs: 6000,
    targetRange: 250,
    durationMs: 265,
    damage: 22,
    arcHeight: 68,
    fallbackDistance: 148
  },
  wAbility: {
    name: 'SLASH',
    cooldownMs: 7000,
    dashSpeed: 640,
    durationMs: 220,
    damage: 34,
    knockbackX: 148,
    buffDurationMs: 4000,
    buffDamageMultiplier: 1.35
  },
  eAbility: {
    name: 'EVADE',
    cooldownMs: 11000,
    durationMs: 2200
  },
  rAbility: {
    name: 'DEMON',
    cooldownMs: 22000,
    durationMs: 10000,
    leapDurationMs: 330,
    slamDamage: 58,
    slamRadius: 128,
    slamKnockbackX: 220,
    slamKnockbackY: -180,
    bonusMaxHp: 60,
    attackSpeedMultiplier: 1.3,
    moveSpeedMultiplier: 1.15,
    damageMultiplier: 1.25,
    glideMaxFallSpeed: 96,
    doubleJumpVelocity: -410
  }
};
