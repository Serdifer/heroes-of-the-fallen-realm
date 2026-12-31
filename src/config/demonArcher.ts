import type { DemonArcherConfig } from '../types/game';

export const DEMON_ARCHER_CONFIG: DemonArcherConfig = {
  id: 'demon_archer',
  name: 'THE DEMON ARCHER',
  title: 'VENGEFUL MARKSMAN',
  maxHp: 98,
  invulnerabilityMs: 620,
  movement: {
    maxSpeed: 245,
    groundAccel: 2150,
    groundDecel: 2400,
    airAccel: 1550,
    airDecel: 560,
    jumpVelocity: -495,
    jumpCutMultiplier: 0.48,
    coyoteTimeMs: 120,
    jumpBufferMs: 135,
    maxFallSpeed: 600
  },
  passive: {
    name: 'Hatred',
    maxStacks: 10,
    decayMs: 4000,
    damagePerStack: 0.05,
    speedPerStack: 0.025
  },
  basicAttack: {
    name: 'CROSSBOWS',
    damage: 11,
    cooldownMs: 280,
    speed: 680,
    range: 380,
    knockbackX: 16
  },
  qAbility: {
    name: 'ARROW',
    cooldownMs: 7000,
    damage: 38,
    bounceDamage: 24,
    bounces: 2,
    bounceRange: 260,
    speed: 740,
    range: 440
  },
  wAbility: {
    name: 'MULTI',
    cooldownMs: 8000,
    boltCount: 5,
    spreadRad: 0.56,
    damage: 19,
    speed: 640,
    range: 460
  },
  eAbility: {
    name: 'VAULT',
    cooldownMs: 9000,
    dashSpeed: 740,
    durationMs: 195,
    iframeMs: 260,
    empoweredMult: 1.7
  },
  rAbility: {
    name: 'STRAFE',
    cooldownMs: 20000,
    durationMs: 4000,
    fireIntervalMs: 125,
    boltDamage: 18,
    boltSpeed: 700,
    range: 380
  },
  shiftAbility: {
    name: 'STEP',
    cooldownMs: 3400,
    dashSpeed: 540,
    durationMs: 135,
    iframeMs: 180
  }
};
