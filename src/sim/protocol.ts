import type { BossVariant, EnemyArchetype, EnemyType } from '../types/game';

/**
 * Wire format between the enemy simulation and the clients that draw it.
 * The same messages are used in-process (solo) and over Socket.IO (co-op).
 */

/** What the simulation knows about a hero. Heroes are simulated by their own client. */
export interface SimPlayer {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingRight: boolean;
  dead: boolean;
  /** Dashing / evading through enemies: breaks tethers and similar. */
  phasing: boolean;
}

export interface EnemyDef {
  id: string;
  type: EnemyType;
  archetype?: EnemyArchetype;
  x: number;
  y: number;
  patrol: number;
  isBoss?: boolean;
  bossVariant?: BossVariant;
  /** Summoned during a boss fight: keeps fighting while the arena is locked. */
  minion?: boolean;
}

export const AI_STATES = ['patrol', 'chase', 'windup', 'attack', 'recover', 'hurt'] as const;
export type AIState = (typeof AI_STATES)[number];

export const FLAG_FACING_RIGHT = 1;
export const FLAG_STUNNED = 2;
export const FLAG_CHILLED = 4;
export const FLAG_PHASE2 = 8;
export const FLAG_DORMANT = 16;
/** Dash-type attack in progress or being telegraphed (boss charge, infernal knight charge). */
export const FLAG_CHARGING = 32;

/** Telegraph details for bosses: the chosen move and up to two numbers describing its target. */
export type SnapAux = [move: string, a: number, b: number];

export type EnemySnap = [
  id: string,
  x: number,
  y: number,
  hp: number,
  state: number,
  flags: number,
  aux?: SnapAux
];

export type DamageKind = 'melee' | 'projectile' | 'hazard';
export type BossEncounterState = 'idle' | 'clearing' | 'locked' | 'defeated';
export type AmbushState = 'waiting' | 'active' | 'cleared';

/** `[VFXSystem method, args]`, same shape the clients already use to mirror hero effects. */
export type SimFx = [method: string, args: Array<string | number | boolean>];

/** Boss attacks that every client flies and collides against its own hero. */
export type HazardSpawn =
  | { k: 'spike'; x: number; gy: number; dmg: number }
  | { k: 'strike'; x: number; gy: number; dmg: number }
  | { k: 'trap'; x: number; gy: number; dmg: number }
  | { k: 'wave'; x: number; y: number; vx: number; dmg: number; tint: number }
  | { k: 'raven'; x: number; y: number; vx: number; dmg: number }
  | { k: 'mortar'; x: number; y: number; vx: number; vy: number; dmg: number; gy: number; lavaDmg: number };

export type SimEvent =
  | { t: 'spawn'; def: EnemyDef }
  | { t: 'edead'; id: string }
  | { t: 'egone'; id: string }
  | { t: 'ehit'; id: string; dmg: number; crit: boolean; by: string }
  | { t: 'phit'; to: string; dmg: number; x: number; k: DamageKind; chill?: number }
  | { t: 'pchill'; to: string; ms: number }
  | { t: 'proj'; x: number; y: number; vx: number; vy: number; dmg: number }
  | { t: 'shock'; x: number; gy: number; dir: -1 | 1; spd: number; dmg: number; color: number }
  | { t: 'icicle'; x: number; top: number; gy: number; dmg: number }
  | { t: 'lava'; x: number; gy: number; dmg: number; ms: number }
  | { t: 'ring'; x: number; y: number; r: number; dmg: number }
  | { t: 'haz'; h: HazardSpawn }
  | { t: 'tether'; id: string; to: string | null }
  | { t: 'tribute'; on: boolean; x: number; gy: number }
  | { t: 'beam'; x1: number; y1: number; x2: number; y2: number; color: number }
  | { t: 'fx'; c: SimFx }
  | { t: 'sfx'; n: string; a: Array<number | boolean> }
  | { t: 'ambush'; id: string; s: AmbushState }
  | { t: 'boss'; s: BossEncounterState; wipe?: boolean }
  | { t: 'switch'; id: string };

export type SimCommand =
  | { t: 'hit'; id: string; dmg: number; kx: number; ky: number; crit: boolean; ir: boolean }
  | { t: 'stun'; id: string; ms: number }
  | { t: 'slow'; id: string; ms: number; label: string; tint: number }
  | { t: 'switch'; id: string };

/** Everything a client needs to draw a world it did not watch from the start. */
export interface SimFullState {
  /** Ids of every enemy still alive. Level enemies missing from this list died earlier. */
  alive: string[];
  /** Spawn data for living enemies that are not part of the level's static list. */
  dyn: EnemyDef[];
  snaps: EnemySnap[];
  switches: string[];
  ambush: Record<string, AmbushState>;
  boss: BossEncounterState;
}
