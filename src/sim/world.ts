import { LEVELS, type AmbushArenaDef, type LevelDefinition } from '../config/levels.ts';
import type { EnemyArchetype, EnemyType } from '../types/game';
import { createEnemySim } from './bosses.ts';
import type { EnemySim, SimHost } from './enemySim.ts';
import type {
  AmbushState,
  BossEncounterState,
  EnemyDef,
  EnemySnap,
  SimCommand,
  SimEvent,
  SimFullState,
  SimPlayer
} from './protocol.ts';

/** Whole party down in a locked boss arena for this long counts as a wipe. */
const WIPE_DELAY_MS = 800;
const MAX_STEP_MS = 100;

interface AmbushRuntime {
  def: AmbushArenaDef;
  state: AmbushState;
  enemyIds: Set<string>;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const bounded = (v: unknown, min: number, max: number): number | null =>
  finite(v) ? Math.min(max, Math.max(min, v)) : null;

/** Stable ids for the enemies listed in the level data, in level order. */
export function levelEnemyDefs(level: LevelDefinition): EnemyDef[] {
  return level.enemies.map((e, i) => ({ ...e, id: `e${i}` }));
}

/**
 * Authoritative enemy simulation for one Act: AI, enemy health, ambushes, the boss encounter and
 * rune switches. Heroes are not simulated here; each client reports its own hero and resolves
 * the hits this world sends it.
 *
 * Runs on the server for co-op rooms and inside the browser for solo play.
 */
export class WorldSim implements SimHost {
  public readonly levelIndex: number;
  public readonly level: LevelDefinition;
  public nowMs = 0;
  public enemies: EnemySim[] = [];

  private players = new Map<string, SimPlayer>();
  private events: SimEvent[] = [];
  private ambushes: AmbushRuntime[];
  private switches = new Set<string>();
  private boss: EnemySim | null = null;
  private bossState: BossEncounterState = 'idle';
  private wipeTimerMs = 0;
  private minionSeq = 0;

  constructor(levelIndex: number) {
    this.levelIndex = Math.min(LEVELS.length - 1, Math.max(0, Math.trunc(levelIndex) || 0));
    this.level = LEVELS[this.levelIndex];
    this.ambushes = this.level.ambushArenas.map((def) => ({ def, state: 'waiting', enemyIds: new Set() }));

    for (const def of levelEnemyDefs(this.level)) {
      const enemy = createEnemySim(def, this.level);
      this.enemies.push(enemy);
      if (enemy.isBoss) this.boss = enemy;
    }
    const arena = this.level.bossArena;
    if (this.boss && arena) {
      this.boss.setDormant(true);
      this.boss.setArenaBounds(arena.minX + 20, arena.maxX - 20);
    }
    if (!this.boss) this.bossState = 'defeated';
  }

  // ---- SimHost -----------------------------------------------------------------------------------

  public alivePlayers(): SimPlayer[] {
    const out: SimPlayer[] = [];
    for (const p of this.players.values()) if (!p.dead) out.push(p);
    return out;
  }

  public getPlayer(id: string): SimPlayer | null {
    return this.players.get(id) ?? null;
  }

  public emit(event: SimEvent): void {
    this.events.push(event);
  }

  public summon(type: EnemyType, x: number, y: number): void {
    const archetype: EnemyArchetype | undefined = this.levelIndex === 4 && type === 'crawler' ? 'crypt_skeleton' : undefined;
    this.spawn({ id: `m${this.minionSeq++}`, type, archetype, x, y, patrol: 95, minion: true });
  }

  // ---- Inputs ------------------------------------------------------------------------------------

  public setPlayer(player: SimPlayer): void {
    this.players.set(player.id, player);
  }

  public removePlayer(id: string): void {
    this.players.delete(id);
  }

  /** Applies a client request. Input is untrusted: anything malformed is dropped. */
  public command(playerId: string, raw: unknown): void {
    if (raw === null || typeof raw !== 'object') return;
    const cmd = raw as Partial<Record<string, unknown>> & { t?: SimCommand['t'] };

    if (cmd.t === 'switch') {
      const sw = this.level.runeSwitches.find((s) => s.id === cmd.id);
      if (sw && !this.switches.has(sw.id)) {
        this.switches.add(sw.id);
        this.emit({ t: 'switch', id: sw.id });
      }
      return;
    }

    const enemy = this.enemies.find((e) => e.id === cmd.id && !e.dead);
    if (!enemy) return;

    if (cmd.t === 'hit') {
      const dmg = bounded(cmd.dmg, 0, 20_000);
      const kx = bounded(cmd.kx, -2000, 2000);
      const ky = bounded(cmd.ky, -2000, 2000);
      if (dmg === null || dmg <= 0 || kx === null || ky === null) return;
      enemy.takeDamage(this, dmg, kx, ky, cmd.crit === true, cmd.ir === true, playerId);
      if (enemy.dead) this.onEnemyDeath(enemy);
    } else if (cmd.t === 'stun') {
      const ms = bounded(cmd.ms, 0, 15_000);
      if (ms) enemy.applyStun(this, ms);
    } else if (cmd.t === 'slow') {
      const ms = bounded(cmd.ms, 0, 15_000);
      const tint = bounded(cmd.tint, 0, 0xffffff);
      const label = typeof cmd.label === 'string' && /^[A-Z !]{1,16}$/.test(cmd.label) ? cmd.label : 'SLOWED';
      if (ms && tint !== null) enemy.applySlow(this, ms, label, Math.trunc(tint));
    }
  }

  // ---- Simulation --------------------------------------------------------------------------------

  public step(rawDtMs: number): void {
    const dtMs = Math.min(MAX_STEP_MS, Math.max(0, rawDtMs));
    if (dtMs <= 0) return;
    this.nowMs += dtMs;

    this.updateAmbushes();
    this.updateBossEncounter(dtMs);

    const locked = this.bossState === 'locked';
    const players = Array.from(this.players.values());
    for (const enemy of this.enemies.slice()) {
      if (enemy.dead) continue;
      // Everything outside a locked boss fight holds still until it is over.
      if (locked && !enemy.isBoss && !enemy.minion) {
        enemy.vx = 0;
        continue;
      }
      if (!enemy.isBoss && !enemy.isAwake(players)) continue;
      enemy.update(dtMs, this);
      if (enemy.dead) this.onEnemyDeath(enemy);
    }
  }

  private spawn(def: EnemyDef): EnemySim {
    const enemy = createEnemySim(def, this.level);
    this.enemies.push(enemy);
    this.emit({ t: 'spawn', def });
    return enemy;
  }

  private onEnemyDeath(enemy: EnemySim): void {
    this.enemies = this.enemies.filter((e) => e !== enemy);
    for (const ar of this.ambushes) ar.enemyIds.delete(enemy.id);
    if (enemy === this.boss) {
      this.boss = null;
      this.bossState = 'defeated';
      this.emit({ t: 'boss', s: 'defeated' });
    }
  }

  private updateAmbushes(): void {
    const alive = this.alivePlayers();
    for (const ar of this.ambushes) {
      if (ar.state === 'waiting') {
        if (!alive.some((p) => p.x >= ar.def.triggerX && p.x <= ar.def.maxX)) continue;
        ar.state = 'active';
        this.emit({ t: 'ambush', id: ar.def.id, s: 'active' });
        ar.def.waves.forEach((wave, i) => {
          const id = `${ar.def.id}:${i}`;
          ar.enemyIds.add(id);
          this.spawn({ ...wave, id });
        });
      } else if (ar.state === 'active' && ar.enemyIds.size === 0) {
        ar.state = 'cleared';
        this.emit({ t: 'ambush', id: ar.def.id, s: 'cleared' });
      }
    }
  }

  private updateBossEncounter(dtMs: number): void {
    const arena = this.level.bossArena;
    const boss = this.boss;
    if (!arena || !boss) return;

    if (this.bossState === 'idle' || this.bossState === 'clearing') {
      const blocked = this.enemies.some(
        (e) => !e.dead && !e.isBoss && !e.minion && e.x >= arena.minX - 240 && e.x <= arena.maxX
      );
      if (this.bossState === 'idle') {
        if (!this.alivePlayers().some((p) => p.x >= arena.triggerX)) return;
        if (blocked) {
          this.bossState = 'clearing';
          this.emit({ t: 'boss', s: 'clearing' });
          return;
        }
      } else if (blocked) {
        return;
      }
      this.bossState = 'locked';
      this.wipeTimerMs = 0;
      boss.setDormant(false);
      boss.setArenaBounds(arena.minX + 24, arena.maxX - 24);
      boss.resetBossEncounter();
      this.emit({ t: 'boss', s: 'locked' });
      return;
    }

    if (this.bossState === 'locked') {
      this.wipeTimerMs = this.alivePlayers().length === 0 ? this.wipeTimerMs + dtMs : 0;
      if (this.wipeTimerMs < WIPE_DELAY_MS) return;
      this.bossState = 'idle';
      boss.resetBossEncounter();
      boss.setDormant(true);
      for (const minion of this.enemies.filter((e) => e.minion)) {
        minion.dead = true;
        this.emit({ t: 'egone', id: minion.id });
      }
      this.enemies = this.enemies.filter((e) => !e.dead);
      this.emit({ t: 'boss', s: 'idle', wipe: true });
    }
  }

  // ---- Outputs -----------------------------------------------------------------------------------

  public drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Positions of everything currently worth drawing; sleeping enemies are left where they were. */
  public snapshot(): EnemySnap[] {
    const players = Array.from(this.players.values());
    const out: EnemySnap[] = [];
    for (const e of this.enemies) {
      if (!e.dead && (e.isBoss || e.isAwake(players))) out.push(e.snapshot());
    }
    return out;
  }

  public fullState(): SimFullState {
    const living = this.enemies.filter((e) => !e.dead);
    const ambush: Record<string, AmbushState> = {};
    for (const ar of this.ambushes) ambush[ar.def.id] = ar.state;
    return {
      alive: living.map((e) => e.id),
      dyn: living.filter((e) => !/^e\d+$/.test(e.id)).map((e) => e.def),
      snaps: living.map((e) => e.snapshot()),
      switches: Array.from(this.switches),
      ambush,
      boss: this.bossState
    };
  }
}
