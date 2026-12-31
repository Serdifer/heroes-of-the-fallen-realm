import { COLORS } from '../gameConfig.ts';
import type { BossVariant } from '../../types/game';

export interface BossSpec {
  variant: BossVariant;
  name: string;
  title: string;
  maxHp: number;
  damage: number;
  speed: number;
  detectRange: number;
  attackRange: number;
  knockbackResist: number;
  phase2Ratio: number;
  accentColor: number;
  phase2AccentColor: number;
  vanquishedText: string;
  xpReward: number;
  cooldownP1Ms: number;
  cooldownP2Ms: number;
}

/**
 * Modular Boss Roster Specs — every boss has a distinct archetype,
 * silhouette, hitbox, arena mechanic, and Phase 2 transition at 50% HP.
 */
export const BOSS_SPECS: Record<BossVariant, BossSpec> = {
  bridge_warden: {
    variant: 'bridge_warden',
    name: 'KARGATH',
    title: 'BRIDGE WARDEN',
    maxHp: 620,
    damage: 30,
    speed: 78,
    detectRange: 620,
    attackRange: 110,
    knockbackResist: 0.92,
    phase2Ratio: 0.5,
    accentColor: COLORS.felGreen,
    phase2AccentColor: 0x4bffa0,
    vanquishedText: 'KARGATH VANQUISHED!',
    xpReward: 240,
    cooldownP1Ms: 1250,
    cooldownP2Ms: 900
  },
  obsidian_overlord: {
    variant: 'obsidian_overlord',
    name: 'MALAKOR',
    title: 'OBSIDIAN OVERLORD',
    maxHp: 1020,
    damage: 40,
    speed: 84,
    detectRange: 660,
    attackRange: 118,
    knockbackResist: 0.94,
    phase2Ratio: 0.5,
    accentColor: COLORS.crimson,
    phase2AccentColor: 0xff3b6b,
    vanquishedText: 'MALAKOR VANQUISHED!',
    xpReward: 340,
    cooldownP1Ms: 1250,
    cooldownP2Ms: 900
  },
  glacial_archon: {
    variant: 'glacial_archon',
    name: 'VEXARA',
    title: 'GLACIAL ARCHON',
    maxHp: 1520,
    damage: 50,
    speed: 88,
    detectRange: 680,
    attackRange: 122,
    knockbackResist: 0.94,
    phase2Ratio: 0.5,
    accentColor: COLORS.cyan,
    phase2AccentColor: 0x38b6ff,
    vanquishedText: 'VEXARA VANQUISHED!',
    xpReward: 460,
    cooldownP1Ms: 1250,
    cooldownP2Ms: 900
  },
  infernal_behemoth: {
    variant: 'infernal_behemoth',
    name: 'INFERNAL BEHEMOTH',
    title: 'MAGMA BRUTE',
    maxHp: 2200,
    damage: 56,
    speed: 88,
    detectRange: 720,
    attackRange: 132,
    knockbackResist: 0.95,
    phase2Ratio: 0.5,
    accentColor: COLORS.amber,
    phase2AccentColor: 0xff4d3b,
    vanquishedText: 'BEHEMOTH VANQUISHED!',
    xpReward: 620,
    cooldownP1Ms: 1500,
    cooldownP2Ms: 1100
  },
  grave_keeper: {
    variant: 'grave_keeper',
    name: 'THE GRAVE KEEPER',
    title: 'CRYPT REAPER',
    maxHp: 2600,
    damage: 52,
    speed: 78,
    detectRange: 760,
    attackRange: 160,
    knockbackResist: 0.93,
    phase2Ratio: 0.5,
    accentColor: 0x45e8c8,
    phase2AccentColor: 0x52ff9a,
    vanquishedText: 'GRAVE KEEPER VANQUISHED!',
    xpReward: 740,
    cooldownP1Ms: 1650,
    cooldownP2Ms: 1150
  },
  raven_lord: {
    variant: 'raven_lord',
    name: 'THE RAVEN LORD',
    title: 'MASTER OF CURSES',
    maxHp: 3100,
    damage: 54,
    speed: 96,
    detectRange: 800,
    attackRange: 180,
    knockbackResist: 0.92,
    phase2Ratio: 0.5,
    accentColor: 0xb47dff,
    phase2AccentColor: 0xffd25a,
    vanquishedText: 'RAVEN LORD VANQUISHED!',
    xpReward: 900,
    cooldownP1Ms: 1500,
    cooldownP2Ms: 1050
  },
  // Modular optional roster entries (ready for future Acts VII-IX)
  webweaver_queen: {
    variant: 'webweaver_queen',
    name: 'WEBWEAVER QUEEN',
    title: 'TOMB MATRIARCH',
    maxHp: 1950,
    damage: 44,
    speed: 92,
    detectRange: 720,
    attackRange: 140,
    knockbackResist: 0.9,
    phase2Ratio: 0.5,
    accentColor: 0xb86bff,
    phase2AccentColor: 0xffa833,
    vanquishedText: 'WEBWEAVER VANQUISHED!',
    xpReward: 560,
    cooldownP1Ms: 1550,
    cooldownP2Ms: 1150
  },
  garden_terror: {
    variant: 'garden_terror',
    name: 'GARDEN TERROR',
    title: 'OVERGROWN HORROR',
    maxHp: 1750,
    damage: 42,
    speed: 74,
    detectRange: 700,
    attackRange: 135,
    knockbackResist: 0.93,
    phase2Ratio: 0.5,
    accentColor: 0x62ff9e,
    phase2AccentColor: 0xff5ce1,
    vanquishedText: 'GARDEN TERROR VANQUISHED!',
    xpReward: 520,
    cooldownP1Ms: 1650,
    cooldownP2Ms: 1200
  },
  sun_temple_guardian: {
    variant: 'sun_temple_guardian',
    name: 'SUN GUARDIAN',
    title: 'MONOLITH CONSTRUCT',
    maxHp: 2100,
    damage: 48,
    speed: 70,
    detectRange: 740,
    attackRange: 160,
    knockbackResist: 0.96,
    phase2Ratio: 0.5,
    accentColor: 0xffe066,
    phase2AccentColor: 0x52e8ff,
    vanquishedText: 'SUN GUARDIAN VANQUISHED!',
    xpReward: 580,
    cooldownP1Ms: 1600,
    cooldownP2Ms: 1150
  }
};
