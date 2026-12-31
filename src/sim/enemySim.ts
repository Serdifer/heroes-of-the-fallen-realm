import { BOSS_SPECS } from '../config/bosses/index.ts';
import { COLORS, GRAVITY_Y } from '../config/gameConfig.ts';
import type { LevelDefinition, SolidFloorSpan } from '../config/levels.ts';
import type { BossVariant, EnemyArchetype, EnemyType } from '../types/game';
import {
  AI_STATES,
  FLAG_CHARGING,
  FLAG_CHILLED,
  FLAG_DORMANT,
  FLAG_FACING_RIGHT,
  FLAG_PHASE2,
  FLAG_STUNNED,
  type AIState,
  type DamageKind,
  type EnemyDef,
  type EnemySnap,
  type HazardSpawn,
  type SimEvent,
  type SimPlayer,
  type SnapAux
} from './protocol.ts';
import { resolveRig, type Rig } from './rigs.ts';

export interface EnemyStats {
  maxHp: number;
  speed: number;
  detectRange: number;
  attackRange: number;
  damage: number;
  attackCooldownMs: number;
  windupMs: number;
  knockbackResist: number;
  accentColor: number;
}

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
    accentColor: COLORS.crimson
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
    accentColor: COLORS.violet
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
    accentColor: COLORS.amber
  }
};

export const ARCHETYPE_TINTS: Partial<Record<EnemyArchetype, number>> = {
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

type BossMove = 'slam' | 'charge' | 'volley' | 'leap';

const BOSS_ROTATIONS: Record<BossVariant, BossMove[]> = {
  bridge_warden: ['slam', 'charge', 'volley'],
  obsidian_overlord: ['slam', 'volley', 'leap', 'charge'],
  glacial_archon: ['slam', 'volley', 'charge', 'leap'],
  infernal_behemoth: ['leap', 'volley', 'slam'],
  grave_keeper: ['slam', 'volley', 'charge'],
  raven_lord: ['charge', 'volley', 'slam'],
  webweaver_queen: ['leap', 'volley', 'slam'],
  garden_terror: ['slam', 'volley', 'charge'],
  sun_temple_guardian: ['volley', 'slam', 'charge']
};

const PHASE2_CALLOUTS: Partial<Record<BossVariant, string>> = {
  obsidian_overlord: 'PHASE II - BLOOD FURY!',
  glacial_archon: 'PHASE II - BLIZZARD!',
  infernal_behemoth: 'PHASE II - MAGMA RAGE!',
  grave_keeper: 'PHASE II - SOUL SURGE!',
  raven_lord: 'PHASE II - DARKNESS FALLS!'
};

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const dist = (x1: number, y1: number, x2: number, y2: number): number => Math.hypot(x2 - x1, y2 - y1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const randInt = (min: number, max: number): number => Math.floor(min + Math.random() * (max - min + 1));

export function resolveArchetype(def: EnemyDef): EnemyArchetype {
  return def.archetype ?? (def.type === 'crawler' ? 'ruin_crawler' : def.type === 'wisp' ? 'ruin_wisp' : 'ruin_sentinel');
}

export function resolveBossVariant(def: EnemyDef): BossVariant | null {
  return def.isBoss ? (def.bossVariant ?? 'bridge_warden') : null;
}

export function resolveScale(def: EnemyDef): number {
  const variant = resolveBossVariant(def);
  const rig = resolveRig(def.type, resolveArchetype(def), variant);
  return rig.bossScale ?? ARCHETYPE_SCALES[resolveArchetype(def)] ?? 1;
}

/** Final stats for a spawn: bosses use their spec, everything else scales with Act difficulty and depth. */
export function buildEnemyStats(def: EnemyDef, level: LevelDefinition): EnemyStats {
  const variant = resolveBossVariant(def);
  if (variant) {
    const spec = BOSS_SPECS[variant];
    return {
      maxHp: spec.maxHp,
      speed: spec.speed,
      detectRange: spec.detectRange,
      attackRange: spec.attackRange,
      damage: spec.damage,
      attackCooldownMs: spec.cooldownP1Ms,
      windupMs: 560,
      knockbackResist: spec.knockbackResist,
      accentColor: spec.accentColor
    };
  }
  const base = ENEMY_STATS[def.type];
  const archetype = resolveArchetype(def);
  const depthBonus = clamp(def.x / Math.max(1, level.worldWidth), 0, 1) * 0.25;
  const diff = level.difficultyMult * (1 + depthBonus);
  const speedMult =
    archetype === 'cinder_imp' ? 1.24 : archetype === 'shadow_stalker' || archetype === 'void_lancer' ? 1.18 : 1.0;
  return {
    ...base,
    maxHp: Math.round(base.maxHp * diff),
    damage: Math.round(base.damage * Math.min(2.2, 0.8 + diff * 0.28)),
    speed: Math.round(base.speed * Math.min(1.4, 0.92 + diff * 0.1) * speedMult),
    attackCooldownMs: Math.round(base.attackCooldownMs / Math.min(1.45, 0.9 + diff * 0.14)),
    accentColor: ARCHETYPE_TINTS[archetype] ?? base.accentColor
  };
}

/** The platform an enemy spawned at `(x, surfaceY)` stands on: solid ground first, then one-way ledges. */
export function findWalkableSpan(level: LevelDefinition, x: number, surfaceY: number): SolidFloorSpan | null {
  const covers = (r: SolidFloorSpan): boolean => x >= r.x && x <= r.x + r.w;
  for (const r of level.solidSpans) {
    if (covers(r) && Math.abs(r.y - surfaceY) <= 12) return r;
  }
  for (const v of level.visuals) {
    if (v.oneWay && covers(v) && Math.abs(v.y - surfaceY) <= 12) return v;
  }
  for (const r of level.solidSpans) {
    if (covers(r)) return r;
  }
  return null;
}

/**
 * Shield / flank rule for obsidian bulwarks. Shared so the attacking client can show the final
 * number immediately while the simulation stays the authority on health.
 */
export function resolveIncomingDamage(
  target: { isBoss: boolean; archetype: EnemyArchetype; stunned: boolean; facingRight: boolean },
  amount: number,
  knockbackX: number
): { amount: number; tag: 'shield' | 'flank' | null } {
  if (target.isBoss || target.archetype !== 'obsidian_bulwark' || target.stunned || Math.abs(knockbackX) <= 1) {
    return { amount, tag: null };
  }
  const fromFront = (target.facingRight && knockbackX < 0) || (!target.facingRight && knockbackX > 0);
  return fromFront
    ? { amount: Math.max(1, Math.round(amount * 0.4)), tag: 'shield' }
    : { amount: Math.round(amount * 1.25), tag: 'flank' };
}

/** What an enemy needs from the world it lives in. Implemented by WorldSim. */
export interface SimHost {
  readonly level: LevelDefinition;
  readonly nowMs: number;
  readonly enemies: EnemySim[];
  alivePlayers(): SimPlayer[];
  getPlayer(id: string): SimPlayer | null;
  emit(event: SimEvent): void;
  summon(type: EnemyType, x: number, y: number): void;
}

/** Stand-in target when no hero is alive, so the AI code never has to special-case "nobody". */
const NOBODY: SimPlayer = { id: '', x: 0, y: 0, vx: 0, vy: 0, facingRight: true, dead: true, phasing: false };

export class EnemySim {
  public readonly id: string;
  public readonly def: EnemyDef;
  public readonly type: EnemyType;
  public readonly archetype: EnemyArchetype;
  public readonly isBoss: boolean;
  public readonly bossVariant: BossVariant | null;
  public readonly minion: boolean;
  public readonly stats: EnemyStats;
  protected readonly rig: Rig;
  protected readonly scale: number;

  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  protected gravity: boolean;
  public hp: number;
  public readonly maxHp: number;
  public dead = false;
  public dormant = false;

  protected readonly spawnX: number;
  protected readonly spawnY: number;
  protected readonly groundY: number;
  protected readonly patrolRadius: number;
  protected terrainMinX: number;
  protected terrainMaxX: number;
  protected patrolDir = 1;
  public facingRight = false;

  public state: AIState = 'patrol';
  protected stateTimerMs = 0;
  protected attackCooldownMs = 0;
  protected stunMs = 0;
  protected chillMs = 0;
  protected aggroTimerMs = 0;
  private hurtStaggerCdMs = 0;
  /** Players already struck by the current attack, for moves that land at most once each. */
  protected struck = new Set<string>();

  protected bossPhase: 1 | 2 = 1;
  private bossMove: BossMove = 'slam';
  private bossCycleIdx = 0;
  private bossChargeDir: -1 | 1 = -1;
  private leapStartX = 0;
  private leapStartY = 0;
  private leapEndX = 0;
  private leapElapsedMs = 0;
  private readonly leapDurationMs = 460;
  private sentinelRangedMode = false;
  private healCooldownMs = 3600;
  private impExploded = false;
  private knightChargeMode = false;
  private knightChargeDir: -1 | 1 = -1;
  private knightCycle = 0;

  constructor(def: EnemyDef, level: LevelDefinition) {
    this.id = def.id;
    this.def = def;
    this.type = def.type;
    this.archetype = resolveArchetype(def);
    this.bossVariant = resolveBossVariant(def);
    this.isBoss = this.bossVariant !== null;
    this.minion = Boolean(def.minion);
    this.rig = resolveRig(def.type, this.archetype, this.bossVariant);
    this.scale = resolveScale(def);
    this.stats = buildEnemyStats(def, level);
    this.maxHp = this.stats.maxHp;
    this.hp = this.stats.maxHp;

    const span = def.type === 'wisp' ? null : findWalkableSpan(level, def.x, def.y);
    const surfaceY = span ? span.y : def.y;
    this.groundY = surfaceY;
    this.gravity = def.type !== 'wisp';
    this.x = def.x;
    this.y = def.type === 'wisp' ? surfaceY : surfaceY - this.rig.footOffset * this.scale;
    this.spawnX = this.x;
    this.spawnY = this.y;
    this.patrolRadius = def.patrol;

    const halfBody = def.type === 'crawler' ? 24 * this.scale + 8 : def.type === 'sentinel' ? 23 * this.scale + 8 : 24;
    this.terrainMinX = (span ? span.x : def.x - def.patrol) + halfBody;
    this.terrainMaxX = (span ? span.x + span.w : def.x + def.patrol) - halfBody;
    if (this.terrainMinX > this.terrainMaxX) {
      this.terrainMinX = def.x;
      this.terrainMaxX = def.x;
    }
  }

  // ---- Helpers -------------------------------------------------------------------------------

  protected get grounded(): boolean {
    return this.gravity && this.y >= this.spawnY - 0.5 && this.vy >= 0;
  }

  protected fx(w: SimHost, method: string, ...args: Array<string | number | boolean>): void {
    w.emit({ t: 'fx', c: [method, args] });
  }

  protected sfx(w: SimHost, name: string, ...args: Array<number | boolean>): void {
    w.emit({ t: 'sfx', n: name, a: args });
  }

  protected hazard(w: SimHost, h: HazardSpawn): void {
    w.emit({ t: 'haz', h });
  }

  protected hitPlayer(w: SimHost, p: SimPlayer, dmg: number, kind: DamageKind = 'melee', chill?: number): void {
    w.emit({ t: 'phit', to: p.id, dmg, x: Math.round(this.x), k: kind, ...(chill ? { chill } : {}) });
  }

  /** Damages every living hero matching `inRange`. With `once`, each hero is hit at most once per attack. */
  protected strike(w: SimHost, inRange: (p: SimPlayer) => boolean, dmg: number, once = true): void {
    for (const p of w.alivePlayers()) {
      if (once && this.struck.has(p.id)) continue;
      if (!inRange(p)) continue;
      this.struck.add(p.id);
      this.hitPlayer(w, p, dmg);
    }
  }

  private fireProjectile(w: SimHost, x: number, y: number, vx: number, vy: number, dmg: number): void {
    w.emit({ t: 'proj', x, y, vx, vy, dmg });
  }

  protected shockwave(w: SimHost, x: number, dir: -1 | 1, spd: number, dmg: number, color: number): void {
    w.emit({ t: 'shock', x, gy: this.groundY, dir, spd, dmg, color });
  }

  protected nearestPlayer(w: SimHost): SimPlayer {
    let best: SimPlayer | null = null;
    let bestD = Infinity;
    for (const p of w.alivePlayers()) {
      const d = dist(this.x, this.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best ?? NOBODY;
  }

  // ---- State changes requested from outside ----------------------------------------------------

  public setDormant(dormant: boolean): void {
    this.dormant = dormant;
    this.vx = 0;
    this.vy = 0;
  }

  public setArenaBounds(minX: number, maxX: number): void {
    const halfBody = this.rig.bodyW * this.scale * 0.45 + 12;
    this.terrainMinX = minX + halfBody;
    this.terrainMaxX = maxX - halfBody;
    if (this.terrainMinX > this.terrainMaxX) {
      const mid = (minX + maxX) * 0.5;
      this.terrainMinX = mid;
      this.terrainMaxX = mid;
    }
  }

  public resetBossEncounter(): void {
    if (!this.isBoss || this.dead) return;
    this.hp = this.maxHp;
    this.bossPhase = 1;
    this.bossCycleIdx = 0;
    this.state = 'patrol';
    this.stateTimerMs = 0;
    this.attackCooldownMs = 900;
    this.stunMs = 0;
    this.chillMs = 0;
    this.x = this.spawnX;
    this.y = this.spawnY;
    this.vx = 0;
    this.vy = 0;
    this.gravity = this.type !== 'wisp';
    this.struck.clear();
    this.onEncounterReset();
  }

  /** Hook for bosses that keep extra per-fight state. */
  protected onEncounterReset(): void {}

  public alertAggro(durationMs = 5500): void {
    if (!this.dead) this.aggroTimerMs = Math.max(this.aggroTimerMs, durationMs);
  }

  public applySlow(w: SimHost, durationMs: number, label: string, tint: number): void {
    if (this.dead || durationMs <= 0) return;
    const effective = this.isBoss ? Math.round(durationMs * 0.7) : durationMs;
    const wasSlowed = this.chillMs > 0;
    this.chillMs = Math.max(this.chillMs, effective);
    if (!wasSlowed) {
      this.fx(w, 'spawnBurst', this.x, this.y, tint, 8, 24);
      this.fx(w, 'spawnFloatingText', this.x, this.y - (this.isBoss ? 70 : 38), label, tint);
    }
  }

  public applyStun(w: SimHost, durationMs: number): void {
    if (this.dead || durationMs <= 0) return;
    // Bosses shake stuns off faster and drop cleanly out of a leap or charge.
    const effective = this.isBoss ? Math.round(durationMs * 0.6) : durationMs;
    this.stunMs = Math.max(this.stunMs, effective);
    this.state = 'hurt';
    this.stateTimerMs = 0;
    if (this.type !== 'wisp') this.gravity = true;
    this.vx *= 0.25;
    this.fx(w, 'spawnFloatingText', this.x, this.y - (this.isBoss ? 70 : 42), 'STUNNED!', 0xffe47a);
  }

  /** @returns the damage actually dealt, or 0 when the hit did not land */
  public takeDamage(
    w: SimHost,
    amount: number,
    knockbackX: number,
    knockbackY: number,
    isCrit: boolean,
    ignoreResist: boolean,
    by: string
  ): number {
    if (this.dead || this.dormant) return 0;

    this.aggroTimerMs = 6500;
    for (const ally of w.enemies) {
      if (ally !== this && !ally.dead && dist(this.x, this.y, ally.x, ally.y) <= 280) ally.alertAggro(5500);
    }

    const final = resolveIncomingDamage(
      { isBoss: this.isBoss, archetype: this.archetype, stunned: this.stunMs > 0, facingRight: this.facingRight },
      amount,
      knockbackX
    ).amount;
    this.hp = Math.max(0, this.hp - final);
    w.emit({ t: 'ehit', id: this.id, dmg: final, crit: isCrit, by });

    const resist = ignoreResist
      ? this.isBoss
        ? 0.25
        : Math.max(0.65, 1 - this.stats.knockbackResist)
      : 1 - this.stats.knockbackResist;
    const lockMovement = ignoreResist
      ? this.isBoss && this.state === 'attack'
      : this.isBoss || this.state === 'attack' || (this.state === 'windup' && this.type === 'sentinel');
    if (!lockMovement) {
      this.vx = knockbackX * resist;
      this.vy = knockbackY * resist;
    } else if (this.isBoss && this.state === 'patrol') {
      this.vx = knockbackX * resist;
    }

    if (!this.isBoss && this.type !== 'sentinel' && this.state !== 'attack' && this.hurtStaggerCdMs <= 0) {
      this.state = 'hurt';
      this.stateTimerMs = 140;
      this.hurtStaggerCdMs = 950;
    }

    if (this.isBoss && this.bossPhase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.triggerBossPhase2(w);
    }
    if (this.hp <= 0) this.die(w);
    return final;
  }

  private triggerBossPhase2(w: SimHost): void {
    if (!this.bossVariant) return;
    this.bossPhase = 2;
    this.attackCooldownMs = 600;
    const accent = this.stats.accentColor;

    this.sfx(w, 'playShadowForm');
    this.fx(w, 'spawnImpactRing', this.x, this.y - 10, accent, 2.6);
    this.fx(w, 'spawnShockwave', this.x, this.groundY - 4, accent, 2.2);
    this.fx(w, 'spawnBurst', this.x, this.y, accent, 24, 62);
    this.fx(w, 'spawnFloatingText', this.x, this.y - 84, PHASE2_CALLOUTS[this.bossVariant] ?? 'PHASE II - ENRAGED!', accent);

    if (this.bossVariant === 'obsidian_overlord') {
      w.summon('crawler', clamp(this.x - 140, this.terrainMinX + 40, this.terrainMaxX - 40), this.groundY);
      w.summon('wisp', clamp(this.x + 125, this.terrainMinX + 40, this.terrainMaxX - 40), this.groundY - 210);
    } else if (this.bossVariant === 'glacial_archon') {
      w.summon('wisp', this.x - 135, this.groundY - 205);
      w.summon('wisp', this.x + 135, this.groundY - 205);
    } else if (this.bossVariant === 'infernal_behemoth') {
      w.summon('crawler', clamp(this.x - 155, this.terrainMinX + 50, this.terrainMaxX - 50), this.groundY);
      w.summon('wisp', this.x + 130, this.groundY - 210);
    }
  }

  private die(w: SimHost): void {
    this.dead = true;
    if (!this.isBoss && this.archetype === 'frost_hopper') {
      const dmg = Math.round(this.stats.damage * 0.75);
      for (const ang of [-2.4, -1.57, -0.74]) {
        this.fireProjectile(w, this.x, this.y - 6, Math.cos(ang) * 210, Math.sin(ang) * 210, dmg);
      }
    } else if (!this.isBoss && this.archetype === 'cinder_imp' && !this.impExploded) {
      this.impExploded = true;
      w.emit({ t: 'ring', x: this.x, y: this.y, r: 92, dmg: Math.round(this.stats.damage * 1.45) });
    }
    w.emit({ t: 'edead', id: this.id });
  }

  // ---- Per-tick update -------------------------------------------------------------------------

  private enforceTerrainBounds(): void {
    if (this.type === 'wisp') return;
    if (this.x < this.terrainMinX) {
      this.x = this.terrainMinX;
      if (this.vx < 0) this.vx = 0;
      this.patrolDir = 1;
    } else if (this.x > this.terrainMaxX) {
      this.x = this.terrainMaxX;
      if (this.vx > 0) this.vx = 0;
      this.patrolDir = -1;
    }
  }

  public update(dtMs: number, w: SimHost): void {
    if (this.dead || this.dormant) return;
    this.think(dtMs, w);
    if (this.dead) return;
    this.integrate(dtMs, w.level);
  }

  private integrate(dtMs: number, level: LevelDefinition): void {
    const dt = dtMs / 1000;
    if (this.gravity) this.vy += GRAVITY_Y * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.gravity && this.y >= this.spawnY) {
      this.y = this.spawnY;
      if (this.vy > 0) this.vy = 0;
    }
    this.x = clamp(this.x, 0, level.worldWidth);
    this.y = clamp(this.y, 0, level.worldHeight + 120);
    this.enforceTerrainBounds();
  }

  private think(dtMs: number, w: SimHost): void {
    this.attackCooldownMs = Math.max(0, this.attackCooldownMs - dtMs);
    this.aggroTimerMs = Math.max(0, this.aggroTimerMs - dtMs);
    this.hurtStaggerCdMs = Math.max(0, this.hurtStaggerCdMs - dtMs);
    this.chillMs = Math.max(0, this.chillMs - dtMs);

    if (this.stunMs > 0) {
      this.stunMs = Math.max(0, this.stunMs - dtMs);
      this.vx *= 0.84;
      if (this.type === 'wisp') this.vy *= 0.84;
      if (this.stunMs <= 0) this.state = 'patrol';
      return;
    }

    if (this.state === 'hurt') {
      this.stateTimerMs -= dtMs;
      if (this.stateTimerMs <= 0) this.state = 'chase';
      return;
    }

    const player = this.nearestPlayer(w);
    const d = player.dead ? Infinity : dist(this.x, this.y, player.x, player.y);
    const dx = player.dead ? 0 : player.x - this.x;
    const dy = player.dead ? 0 : player.y - this.y;

    if (this.isBoss) this.updateBossAI(dtMs, w, player, d, dx, dy);
    else if (this.type === 'wisp') this.updateWispAI(dtMs, w, player, d, dx);
    else if (this.type === 'crawler') this.updateCrawlerAI(dtMs, w, player, d, dx, dy);
    else this.updateSentinelAI(dtMs, w, player, d, dx, dy);
  }

  private patrolWalk(): void {
    const minP = Math.max(this.terrainMinX, this.spawnX - this.patrolRadius);
    const maxP = Math.min(this.terrainMaxX, this.spawnX + this.patrolRadius);
    if (this.x >= maxP) this.patrolDir = -1;
    if (this.x <= minP) this.patrolDir = 1;
    this.facingRight = this.patrolDir > 0;
    this.vx = this.patrolDir * this.stats.speed * 0.65 * (this.chillMs > 0 ? 0.55 : 1);
  }

  private atEdge(moveDir: number): boolean {
    return (moveDir < 0 && this.x <= this.terrainMinX + 2) || (moveDir > 0 && this.x >= this.terrainMaxX - 2);
  }

  // ---- Bosses (generic move set; Acts IV-VI override this) --------------------------------------

  protected updateBossAI(dtMs: number, w: SimHost, player: SimPlayer, d: number, dx: number, dy: number): void {
    if (!this.bossVariant) return;
    const accent = this.stats.accentColor;

    if (this.state === 'windup') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs > 0) return;

      this.state = 'attack';
      this.struck.clear();
      if (this.bossMove === 'slam') {
        this.stateTimerMs = 280;
        const slamX = this.x + (this.facingRight ? 42 : -42);
        this.fx(w, 'spawnShockwave', slamX, this.groundY - 4, accent, 1.8);
        this.fx(w, 'spawnBurst', slamX, this.groundY - 8, accent, 16, 42);
        this.sfx(w, 'playHit', true);
        this.slamStrike(w);
        const waveSpeed = this.bossPhase === 2 ? 330 : 265;
        const waveDmg = Math.round(this.stats.damage * 0.8);
        this.shockwave(w, this.x - 16, -1, waveSpeed, waveDmg, accent);
        this.shockwave(w, this.x + 16, 1, waveSpeed, waveDmg, accent);
      } else if (this.bossMove === 'charge') {
        this.stateTimerMs = 560;
        this.sfx(w, 'playDash', true);
      } else if (this.bossMove === 'volley') {
        this.stateTimerMs = 260;
        this.fireBossVolley(w, player);
      } else {
        this.stateTimerMs = this.leapDurationMs;
        this.leapElapsedMs = 0;
        this.leapStartX = this.x;
        this.leapStartY = this.y;
        this.gravity = false;
        this.vx = 0;
        this.vy = 0;
        this.sfx(w, 'playVault');
      }
      return;
    }

    if (this.state === 'attack') {
      this.stateTimerMs -= dtMs;

      if (this.bossMove === 'slam') {
        this.vx = 0;
        this.slamStrike(w);
      } else if (this.bossMove === 'charge') {
        const chargeSpeed = (this.bossPhase === 2 ? 420 : 350) * (this.chillMs > 0 ? 0.65 : 1);
        this.vx = this.bossChargeDir * chargeSpeed;
        this.facingRight = this.bossChargeDir > 0;
        this.strike(w, (p) => dist(this.x, this.y, p.x, p.y) < 58, this.stats.damage);
        const hitWall =
          (this.bossChargeDir < 0 && this.x <= this.terrainMinX + 4) ||
          (this.bossChargeDir > 0 && this.x >= this.terrainMaxX - 4);
        if (hitWall) {
          this.vx = 0;
          this.stateTimerMs = 0;
        }
      } else if (this.bossMove === 'leap') {
        this.leapElapsedMs += dtMs;
        const t = clamp(this.leapElapsedMs / this.leapDurationMs, 0, 1);
        this.x = lerp(this.leapStartX, this.leapEndX, t);
        this.y = lerp(this.leapStartY, this.spawnY, t) - Math.sin(t * Math.PI) * 170;
        if (t >= 1) {
          this.x = this.leapEndX;
          this.y = this.spawnY;
          this.gravity = true;
          this.fx(w, 'spawnShockwave', this.x, this.groundY - 4, accent, 2.0);
          this.fx(w, 'spawnBurst', this.x, this.groundY - 10, accent, 22, 54);
          this.sfx(w, 'playHit', true);
          this.strike(
            w,
            (p) => Math.abs(p.x - this.x) <= 115 && Math.abs(p.y - this.y) <= 78,
            Math.round(this.stats.damage * 1.15)
          );
          const waveSpeed = this.bossPhase === 2 ? 340 : 280;
          const waveDmg = Math.round(this.stats.damage * 0.85);
          this.shockwave(w, this.x - 18, -1, waveSpeed, waveDmg, accent);
          this.shockwave(w, this.x + 18, 1, waveSpeed, waveDmg, accent);
          this.stateTimerMs = 0;
        }
      } else {
        this.vx = 0;
      }

      if (this.stateTimerMs <= 0) {
        this.gravity = true;
        this.state = 'recover';
        this.stateTimerMs = this.bossPhase === 2 ? 260 : 380;
        this.attackCooldownMs = this.bossPhase === 2 ? 900 : 1250;
      }
      return;
    }

    if (this.state === 'recover') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs <= 0) this.state = 'patrol';
      return;
    }

    if (d <= this.stats.detectRange && Math.abs(dy) < 190) {
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      if (this.attackCooldownMs <= 0 && this.grounded) {
        this.chooseNextBossMove(w, d, dx);
        return;
      }
      const speed = this.stats.speed * (this.bossPhase === 2 ? 1.2 : 1) * (this.chillMs > 0 ? 0.55 : 1);
      this.vx = this.atEdge(moveDir) ? 0 : moveDir * speed;
    } else {
      this.patrolWalk();
    }
  }

  private slamStrike(w: SimHost): void {
    const slamX = this.x + (this.facingRight ? 42 : -42);
    this.strike(w, (p) => Math.abs(p.x - slamX) <= 105 && Math.abs(p.y - this.y) <= 72, this.stats.damage);
  }

  private chooseNextBossMove(w: SimHost, d: number, dx: number): void {
    if (!this.bossVariant) return;
    const rotation = BOSS_ROTATIONS[this.bossVariant];
    if (d < 115) this.bossMove = 'slam';
    else if (this.bossVariant === 'obsidian_overlord' && d > 205 && this.bossCycleIdx % 2 === 0) this.bossMove = 'leap';
    else this.bossMove = rotation[this.bossCycleIdx % rotation.length];
    this.bossCycleIdx++;

    this.facingRight = dx >= 0;
    this.state = 'windup';
    this.fx(w, 'spawnAttackGlint', this.x + (this.facingRight ? 16 : -16), this.y - 34, 0xff7a90);
    const windupFactor = this.bossPhase === 2 ? 0.85 : 1;

    if (this.bossMove === 'slam') {
      this.stateTimerMs = Math.round(600 * windupFactor);
    } else if (this.bossMove === 'charge') {
      this.bossChargeDir = dx >= 0 ? 1 : -1;
      this.stateTimerMs = Math.round(580 * windupFactor);
    } else if (this.bossMove === 'volley') {
      this.stateTimerMs = Math.round(540 * windupFactor);
    } else {
      this.leapEndX = clamp(this.x + dx, this.terrainMinX + 24, this.terrainMaxX - 24);
      this.stateTimerMs = Math.round(640 * windupFactor);
    }
  }

  private fireBossVolley(w: SimHost, player: SimPlayer): void {
    const heavy =
      this.bossVariant === 'obsidian_overlord' ||
      this.bossVariant === 'glacial_archon' ||
      this.bossVariant === 'infernal_behemoth';
    const orbCount = heavy ? (this.bossPhase === 2 ? 7 : 5) : this.bossPhase === 2 ? 5 : 3;
    const baseAngle = player.dead
      ? this.facingRight
        ? 0
        : Math.PI
      : Math.atan2(player.y - (this.y - 10), player.x - this.x);
    const speed = this.bossPhase === 2 ? 355 : 300;
    const dmg = Math.round(this.stats.damage * 0.65);
    const spread = heavy ? 0.85 : 0.56;

    for (let i = 0; i < orbCount; i++) {
      const ang = baseAngle + (i / (orbCount - 1) - 0.5) * spread;
      this.fireProjectile(
        w,
        this.x + Math.cos(ang) * 18,
        this.y - 10 + Math.sin(ang) * 18,
        Math.cos(ang) * speed,
        Math.sin(ang) * speed,
        dmg
      );
    }
    this.fx(w, 'spawnBurst', this.x, this.y - 10, this.stats.accentColor, 10, 26);
    this.sfx(w, 'playEvade');
  }

  // ---- Crawlers --------------------------------------------------------------------------------

  private updateCrawlerAI(dtMs: number, w: SimHost, player: SimPlayer, d: number, dx: number, dy: number): void {
    if (this.state === 'windup') {
      this.stateTimerMs -= dtMs;
      this.vx *= 0.8;
      if (this.stateTimerMs > 0) return;

      this.state = 'attack';
      this.stateTimerMs = this.archetype === 'frost_hopper' ? 360 : this.archetype === 'void_lancer' ? 320 : 240;
      if (this.archetype === 'shadow_stalker' && !player.dead) {
        this.fx(w, 'spawnBurst', this.x, this.y, 0xc864ff, 12, 28);
        this.x = clamp(player.x + (player.facingRight ? -56 : 56), this.terrainMinX + 8, this.terrainMaxX - 8);
        this.facingRight = player.x >= this.x;
        this.fx(w, 'spawnBurst', this.x, this.y, 0xc864ff, 12, 28);
      }
      const dir = this.facingRight ? 1 : -1;
      const hasRoom = dir > 0 ? this.x < this.terrainMaxX - 12 : this.x > this.terrainMinX + 12;
      if (this.archetype === 'frost_hopper') {
        this.vx = hasRoom ? dir * 235 : 0;
        this.vy = -260;
      } else if (this.archetype === 'void_lancer') {
        this.vx = hasRoom ? dir * 420 : 0;
        this.vy = 0;
        this.sfx(w, 'playDash', false);
      } else {
        this.vx = hasRoom ? dir * 255 : 0;
        this.vy = -90;
      }
      return;
    }

    if (this.state === 'attack') {
      this.stateTimerMs -= dtMs;
      for (const p of w.alivePlayers()) {
        if (dist(this.x, this.y, p.x, p.y) < 38) {
          this.hitPlayer(w, p, this.stats.damage, 'melee', this.archetype === 'frost_hopper' ? 1800 : undefined);
        }
      }
      if (this.stateTimerMs <= 0) {
        this.state = 'recover';
        this.stateTimerMs = 320;
        this.attackCooldownMs = this.stats.attackCooldownMs;
      }
      return;
    }

    if (this.archetype === 'cinder_imp' && !this.impExploded && d <= 68) {
      this.impExploded = true;
      w.emit({ t: 'ring', x: this.x, y: this.y, r: 92, dmg: Math.round(this.stats.damage * 1.45) });
      this.fx(w, 'spawnFloatingText', this.x, this.y - 36, 'VOLATILE!', 0xff8c42);
    }

    if (this.state === 'recover') {
      this.stateTimerMs -= dtMs;
      this.vx *= 0.85;
      if (this.stateTimerMs <= 0) this.state = 'patrol';
      return;
    }

    const detect = this.aggroTimerMs > 0 ? 820 : this.stats.detectRange;
    const vertical = this.aggroTimerMs > 0 ? 260 : 96;
    if (d <= detect && Math.abs(dy) < vertical) {
      this.state = 'chase';
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      if (d <= this.stats.attackRange && this.attackCooldownMs <= 0 && this.grounded) {
        this.state = 'windup';
        this.stateTimerMs = this.stats.windupMs;
        this.fx(w, 'spawnAttackGlint', this.x + (this.facingRight ? 12 : -12), this.y - 16, 0xffe47a);
        return;
      }
      this.vx = this.atEdge(moveDir) ? 0 : moveDir * this.stats.speed * 1.12 * (this.chillMs > 0 ? 0.55 : 1);
    } else {
      this.state = 'patrol';
      this.patrolWalk();
    }
  }

  // ---- Wisps -----------------------------------------------------------------------------------

  private updateWispAI(dtMs: number, w: SimHost, player: SimPlayer, d: number, dx: number): void {
    const hover = Math.sin(w.nowMs * 0.004 + this.spawnX) * 12;

    if (this.archetype === 'blood_acolyte') this.updateAcolyteHeal(dtMs, w);

    if (this.state === 'windup') {
      this.stateTimerMs -= dtMs;
      this.vx *= 0.85;
      this.vy *= 0.85;
      if (!player.dead) this.facingRight = dx >= 0;
      if (this.stateTimerMs > 0) return;

      this.state = 'attack';
      this.stateTimerMs = 200;
      this.attackCooldownMs = this.stats.attackCooldownMs;
      if (!player.dead) this.wispCast(w, player);
      return;
    }

    if (this.state === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.stateTimerMs <= 0) this.state = 'patrol';
      return;
    }

    const detect = this.aggroTimerMs > 0 ? 820 : this.stats.detectRange;
    const chillMult = this.chillMs > 0 ? 0.55 : 1;
    if (d <= detect) {
      this.state = 'chase';
      this.facingRight = dx >= 0;
      const desiredDist = 135;
      const desiredY = Math.min(this.spawnY + 75, player.y - 62) + hover * 0.4;
      const dirX = d < desiredDist - 20 ? -Math.sign(dx || 1) : d > desiredDist + 20 ? Math.sign(dx || 1) : 0;
      this.vx = dirX * this.stats.speed * chillMult;
      this.vy = clamp((desiredY - this.y) * 2.2 * chillMult, -62, 62);

      if (d <= this.stats.attackRange && this.attackCooldownMs <= 0) {
        this.state = 'windup';
        this.stateTimerMs = this.stats.windupMs;
        this.fx(w, 'spawnAttackGlint', this.x + (this.facingRight ? 10 : -10), this.y - 18, 0xc77dff);
      }
    } else {
      this.state = 'patrol';
      const targetX = this.spawnX + Math.sin(w.nowMs * 0.0012 + this.spawnY) * this.patrolRadius;
      const targetY = this.spawnY + hover;
      this.facingRight = targetX >= this.x;
      this.vx = clamp((targetX - this.x) * 1.6 * chillMult, -48, 48);
      this.vy = clamp((targetY - this.y) * 2 * chillMult, -44, 44);
    }
  }

  private updateAcolyteHeal(dtMs: number, w: SimHost): void {
    this.healCooldownMs -= dtMs;
    if (this.healCooldownMs > 0) return;

    let bestAlly: EnemySim | null = null;
    let bestRatio = 0.92;
    for (const ally of w.enemies) {
      if (ally.dead || ally.dormant || ally === this) continue;
      const ratio = ally.hp / Math.max(1, ally.maxHp);
      if (dist(this.x, this.y, ally.x, ally.y) <= 420 && ratio < bestRatio) {
        bestRatio = ratio;
        bestAlly = ally;
      }
    }
    if (!bestAlly) {
      this.healCooldownMs = 1200;
      return;
    }
    this.healCooldownMs = 4800;
    const healAmt = Math.max(12, Math.round(bestAlly.maxHp * 0.15));
    bestAlly.hp = Math.min(bestAlly.maxHp, bestAlly.hp + healAmt);
    this.fx(w, 'spawnFloatingText', bestAlly.x, bestAlly.y - 36, `+${healAmt} HEAL`, 0xff7597);
    w.emit({ t: 'beam', x1: this.x, y1: this.y, x2: bestAlly.x, y2: bestAlly.y, color: 0xff4d7d });
  }

  private wispCast(w: SimHost, player: SimPlayer): void {
    const aimAt = (tx: number, ty: number, spd: number, dmg: number, off = 0): void => {
      const ang = Math.atan2(ty - this.y, tx - this.x) + off;
      this.fireProjectile(
        w,
        this.x + Math.cos(ang) * 12,
        this.y + Math.sin(ang) * 12,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        dmg
      );
    };

    if (this.archetype === 'blood_acolyte') {
      for (const off of [-0.22, 0, 0.22]) aimAt(player.x, player.y - 4, 195, Math.round(this.stats.damage * 0.8), off);
      this.fx(w, 'spawnBurst', this.x, this.y, 0xff5277, 8, 20);
    } else if (this.archetype === 'cryo_seer') {
      const groundBelow = player.y + 56;
      const topY = Math.max(20, groundBelow - 330);
      for (const ox of [-64, 0, 64]) {
        w.emit({ t: 'icicle', x: player.x + ox, top: topY, gy: groundBelow, dmg: Math.round(this.stats.damage * 0.9) });
      }
      this.fx(w, 'spawnBurst', this.x, this.y, 0x9ef4ff, 8, 20);
    } else if (this.archetype === 'ember_pyromancer') {
      aimAt(player.x, player.y - 4, 205, this.stats.damage);
      w.emit({ t: 'lava', x: player.x, gy: player.y + 56, dmg: Math.round(this.stats.damage * 0.48), ms: 3500 });
      this.fx(w, 'spawnBurst', this.x, this.y, 0xff9f38, 8, 20);
    } else {
      // Lead the shot a little so strafing heroes still have to dodge.
      aimAt(player.x + player.vx * 0.18, player.y - 4 + player.vy * 0.08, 275, this.stats.damage);
      this.fx(w, 'spawnBurst', this.x, this.y, COLORS.violet, 6, 16);
    }
  }

  // ---- Sentinels -------------------------------------------------------------------------------

  private updateSentinelAI(dtMs: number, w: SimHost, player: SimPlayer, d: number, dx: number, dy: number): void {
    const charging = this.archetype === 'infernal_knight' && this.knightChargeMode;

    if (this.state === 'windup') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs > 0) return;

      this.state = 'attack';
      this.struck.clear();
      if (charging) {
        this.stateTimerMs = 460;
        this.sfx(w, 'playDash', true);
      } else if (this.sentinelRangedMode) {
        // Anti-kite counter: hurl a boulder at a hero who keeps their distance.
        this.stateTimerMs = 240;
        const dir: -1 | 1 = this.facingRight ? 1 : -1;
        if (!player.dead) {
          const ang = Math.atan2(player.y - 6 - (this.y - 8), player.x - this.x);
          this.fireProjectile(
            w,
            this.x + Math.cos(ang) * 24,
            this.y - 8 + Math.sin(ang) * 24,
            Math.cos(ang) * 290,
            Math.sin(ang) * 290,
            Math.round(this.stats.damage * 0.72)
          );
        }
        this.shockwave(w, this.x + dir * 20, dir, 275, Math.round(this.stats.damage * 0.68), this.stats.accentColor);
        this.fx(w, 'spawnBurst', this.x + dir * 22, this.y - 8, this.stats.accentColor, 10, 26);
        this.sfx(w, 'playEvade');
      } else {
        this.stateTimerMs = 280;
        this.sentinelSlam(w);
      }
      return;
    }

    if (this.state === 'attack') {
      this.stateTimerMs -= dtMs;
      if (charging) {
        this.vx = this.knightChargeDir * 330 * (this.chillMs > 0 ? 0.65 : 1);
        this.facingRight = this.knightChargeDir > 0;
        this.strike(w, (p) => dist(this.x, this.y, p.x, p.y) < 48, this.stats.damage);
        const hitWall =
          (this.knightChargeDir < 0 && this.x <= this.terrainMinX + 4) ||
          (this.knightChargeDir > 0 && this.x >= this.terrainMaxX - 4);
        if (hitWall) {
          this.vx = 0;
          this.stateTimerMs = 0;
        }
      } else {
        this.vx = 0;
        const slamX = this.x + (this.facingRight ? 32 : -32);
        this.strike(w, (p) => Math.abs(p.x - slamX) <= 68 && Math.abs(p.y - this.y) <= 58, this.stats.damage);
      }
      if (this.stateTimerMs <= 0) {
        this.knightChargeMode = false;
        this.sentinelRangedMode = false;
        this.state = 'recover';
        this.stateTimerMs = 380;
        this.attackCooldownMs = this.stats.attackCooldownMs;
      }
      return;
    }

    if (this.state === 'recover') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs <= 0) this.state = 'patrol';
      return;
    }

    const detect = this.aggroTimerMs > 0 ? 820 : this.stats.detectRange;
    const vertical = this.aggroTimerMs > 0 ? 260 : 120;
    if (d <= detect && Math.abs(dy) < vertical) {
      this.state = 'chase';
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      const atEdge = this.atEdge(moveDir);
      const glintX = this.x + (this.facingRight ? 14 : -14);

      if (d > 155 && d <= 540 && this.attackCooldownMs <= 0 && (this.aggroTimerMs > 0 || atEdge)) {
        this.sentinelRangedMode = true;
        this.knightChargeMode = false;
        this.state = 'windup';
        this.stateTimerMs = this.stats.windupMs;
        this.fx(w, 'spawnAttackGlint', glintX, this.y - 24, 0xffe47a);
        return;
      }

      const range = this.archetype === 'infernal_knight' ? Math.max(this.stats.attackRange, 190) : this.stats.attackRange;
      if (d <= range && this.attackCooldownMs <= 0) {
        this.sentinelRangedMode = false;
        if (this.archetype === 'infernal_knight') {
          this.knightChargeMode = d > 96 || this.knightCycle % 2 === 1;
          this.knightChargeDir = dx >= 0 ? 1 : -1;
          this.knightCycle++;
        } else {
          this.knightChargeMode = false;
        }
        this.state = 'windup';
        this.stateTimerMs = this.stats.windupMs;
        this.fx(w, 'spawnAttackGlint', glintX, this.y - 24, 0xffe47a);
        return;
      }
      this.vx = atEdge ? 0 : moveDir * this.stats.speed * (this.chillMs > 0 ? 0.55 : 1);
    } else {
      this.state = 'patrol';
      this.patrolWalk();
    }
  }

  private sentinelSlam(w: SimHost): void {
    const dir: -1 | 1 = this.facingRight ? 1 : -1;
    const slamX = this.x + dir * 32;
    const footY = this.y + 42;
    this.fx(w, 'spawnShockwave', slamX, footY, this.stats.accentColor, 1.35);
    this.fx(w, 'spawnBurst', slamX, footY - 4, this.stats.accentColor, 12, 32);
    this.sfx(w, 'playHit', true);

    if (this.archetype === 'obsidian_bulwark') {
      this.shockwave(w, this.x + dir * 20, dir, 250, Math.round(this.stats.damage * 0.72), 0xb075ff);
    } else if (this.archetype === 'glacial_goliath' || this.archetype === 'frost_knight') {
      const dmg = Math.round(this.stats.damage * 0.65);
      this.shockwave(w, this.x - 16, -1, 235, dmg, 0x72e4ff);
      this.shockwave(w, this.x + 16, 1, 235, dmg, 0x72e4ff);
      for (const p of w.alivePlayers()) {
        if (Math.abs(p.x - slamX) <= 95 && Math.abs(p.y - this.y) <= 72) w.emit({ t: 'pchill', to: p.id, ms: 2000 });
      }
    } else if (this.archetype === 'infernal_knight') {
      const baseAng = this.facingRight ? 0 : Math.PI;
      const dmg = Math.round(this.stats.damage * 0.62);
      for (const off of [-0.3, 0, 0.3]) {
        const ang = baseAng + off;
        this.fireProjectile(
          w,
          this.x + Math.cos(ang) * 20,
          this.y - 6 + Math.sin(ang) * 20,
          Math.cos(ang) * 225,
          Math.sin(ang) * 225,
          dmg
        );
      }
    }
  }

  // ---- Snapshot --------------------------------------------------------------------------------

  /** Move name plus two numbers the client needs to draw the telegraph. */
  protected snapAux(): SnapAux | undefined {
    if (!this.isBoss || (this.state !== 'windup' && this.state !== 'attack')) return undefined;
    if (this.bossMove === 'charge') return ['charge', this.bossChargeDir, 0];
    if (this.bossMove === 'leap') return ['leap', Math.round(this.leapEndX), 0];
    return [this.bossMove, 0, 0];
  }

  protected isChargingForSnap(): boolean {
    if (this.state !== 'windup' && this.state !== 'attack') return false;
    if (this.isBoss) return this.bossMove === 'charge';
    return this.archetype === 'infernal_knight' && this.knightChargeMode;
  }

  public snapshot(): EnemySnap {
    const flags =
      (this.facingRight ? FLAG_FACING_RIGHT : 0) |
      (this.stunMs > 0 ? FLAG_STUNNED : 0) |
      (this.chillMs > 0 ? FLAG_CHILLED : 0) |
      (this.bossPhase === 2 ? FLAG_PHASE2 : 0) |
      (this.dormant ? FLAG_DORMANT : 0) |
      (this.isChargingForSnap() ? FLAG_CHARGING : 0);
    const snap: EnemySnap = [
      this.id,
      Math.round(this.x),
      Math.round(this.y),
      Math.ceil(this.hp),
      AI_STATES.indexOf(this.state),
      flags
    ];
    const aux = this.snapAux();
    if (aux) snap.push(aux);
    return snap;
  }

  /** Worth simulating and sending: someone is close enough to see it, or it is already in a fight. */
  public isAwake(players: Iterable<SimPlayer>): boolean {
    if (this.aggroTimerMs > 0 || this.stunMs > 0 || (this.state !== 'patrol' && this.state !== 'chase')) return true;
    for (const p of players) {
      if (Math.abs(p.x - this.x) < 1100 && Math.abs(p.y - this.y) < 700) return true;
    }
    return false;
  }
}
