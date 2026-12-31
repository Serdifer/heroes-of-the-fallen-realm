import type { TacticalRangerConfig } from '../types/game';

export const TACTICAL_RANGER_CONFIG: TacticalRangerConfig = {
  id: 'tactical_ranger',
  name: 'THE TACTICAL RANGER',
  title: 'COMMANDO MARKSMAN',
  maxHp: 125,
  invulnerabilityMs: 650,
  movement: {
    maxSpeed: 215,
    groundAccel: 1850,
    groundDecel: 2250,
    airAccel: 1380,
    airDecel: 560,
    jumpVelocity: -505,
    jumpCutMultiplier: 0.48,
    coyoteTimeMs: 120,
    jumpBufferMs: 135,
    maxFallSpeed: 620
  },
  passive: {
    name: "Give 'Em Some Pepper",
    shotsPerPepper: 4,
    splashBonusRatio: 0.65,
    splashRadius: 95
  },
  basicAttack: {
    name: 'RIFLE',
    damage: 15,
    cooldownMs: 370,
    speed: 740,
    range: 410,
    knockbackX: 20
  },
  qAbility: {
    name: 'ROUND',
    cooldownMs: 7500,
    damage: 46,
    speed: 860,
    range: 470,
    knockbackX: 540
  },
  wAbility: {
    name: 'INSPIRE',
    cooldownMs: 10000,
    durationMs: 5000,
    attackSpeedMult: 1.35,
    moveSpeedMult: 1.22
  },
  eAbility: {
    name: 'STIM',
    cooldownMs: 16000,
    healAmount: 30,
    autoTriggerRatio: 0.25
  },
  rAbility: {
    name: 'HYPERION',
    cooldownMs: 24000,
    durationMs: 6500,
    strikeIntervalMs: 380,
    strikeDamage: 28,
    strikeRadius: 88
  },
  shiftAbility: {
    name: 'SLIDE',
    cooldownMs: 3600,
    dashSpeed: 560,
    durationMs: 160,
    iframeMs: 220
  }
};
