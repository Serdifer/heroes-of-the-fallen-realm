import type { FrostSorceressConfig } from '../types/game';

/**
 * Tunable configuration for Hero 2: The Frost Sorceress.
 * Tall arcane cryomancer with ranged frost bolts, Blizzard storms, Cone of Cold,
 * Water Elemental summon, and Frostbite Chill synergy.
 */
export const FROST_SORCERESS_CONFIG: FrostSorceressConfig = {
  id: 'frost_sorceress',
  name: 'THE FROST SORCERESS',
  title: 'ARCANE CRYOMANCER',
  maxHp: 100,
  invulnerabilityMs: 650,
  movement: {
    maxSpeed: 225,
    groundAccel: 1800,
    groundDecel: 2200,
    airAccel: 1400,
    airDecel: 560,
    jumpVelocity: -500,
    jumpCutMultiplier: 0.48,
    coyoteTimeMs: 120,
    jumpBufferMs: 135,
    maxFallSpeed: 600
  },
  passive: {
    name: 'Frostbite',
    chillDurationMs: 3000,
    chillSlowMultiplier: 0.55,
    bonusDamageRatio: 0.4
  },
  basicAttack: {
    name: 'FROST BOLT',
    damage: 13,
    cooldownMs: 560,
    speed: 340,
    range: 400,
    knockbackX: 22
  },
  qAbility: {
    name: 'BOLT',
    cooldownMs: 5500,
    damage: 38,
    speed: 520,
    range: 480,
    chillDurationMs: 3500,
    knockbackX: 110
  },
  wAbility: {
    name: 'BLIZZARD',
    cooldownMs: 9500,
    waveCount: 3,
    waveIntervalMs: 460,
    damagePerWave: 26,
    radius: 115,
    castRange: 280,
    chillDurationMs: 3200
  },
  eAbility: {
    name: 'CONE',
    cooldownMs: 10000,
    damage: 46,
    rangeX: 245,
    rangeY: 135,
    knockbackX: 185,
    knockbackY: -95,
    chillDurationMs: 3600
  },
  rAbility: {
    name: 'ELEMENTAL',
    cooldownMs: 24000,
    durationMs: 12000,
    boltDamage: 20,
    boltIntervalMs: 880,
    boltSpeed: 480,
    attackRange: 440,
    chillDurationMs: 2500
  },
  shiftAbility: {
    name: 'STEP',
    cooldownMs: 3600,
    dashSpeed: 540,
    durationMs: 145,
    iframeMs: 250
  }
};
