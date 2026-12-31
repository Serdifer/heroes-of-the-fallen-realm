import { COLORS } from '../config/gameConfig.ts';
import type { LevelDefinition } from '../config/levels.ts';
import { EnemySim, clamp, dist, lerp, randInt, type SimHost } from './enemySim.ts';
import type { EnemyDef, SimPlayer, SnapAux } from './protocol.ts';

/**
 * Act IV: the Infernal Behemoth. Molten Leap, Mortar Barrage and a two-hit Claw Cleave.
 * Mortars are flown by each client; the simulation only decides when and where they launch.
 */
export class InfernalBehemothSim extends EnemySim {
  private moveIdx = 0;
  private moveKind: 'leap' | 'mortar' | 'cleave' = 'leap';
  private leapSX = 0;
  private leapSY = 0;
  private leapEX = 0;
  private leapElapsed = 0;
  private readonly leapDur = 540;
  private cleaveStage = 0;

  protected override onEncounterReset(): void {
    this.moveIdx = 0;
  }

  protected override updateBossAI(dtMs: number, w: SimHost, player: SimPlayer, d: number, dx: number, dy: number): void {
    if (this.state === 'windup') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs > 0) return;

      this.state = 'attack';
      this.cleaveStage = 0;
      if (this.moveKind === 'leap') {
        this.leapSX = this.x;
        this.leapSY = this.y;
        this.leapElapsed = 0;
        this.gravity = false;
        this.vx = 0;
        this.vy = 0;
        this.sfx(w, 'playVault');
      } else if (this.moveKind === 'mortar') {
        this.stateTimerMs = 280;
        this.launchMortars(w, player);
      } else {
        this.stateTimerMs = 520;
        this.clawHit(w, 108, 1.0);
      }
      return;
    }

    if (this.state === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.moveKind === 'leap') {
        this.leapElapsed += dtMs;
        const t = clamp(this.leapElapsed / this.leapDur, 0, 1);
        this.x = lerp(this.leapSX, this.leapEX, t);
        this.y = lerp(this.leapSY, this.spawnY, t) - Math.sin(t * Math.PI) * 195;
        if (t >= 1) {
          this.x = this.leapEX;
          this.y = this.spawnY;
          this.gravity = true;
          this.fx(w, 'spawnShockwave', this.x, this.groundY - 4, COLORS.amber, 2.2);
          this.fx(w, 'spawnBurst', this.x, this.groundY - 8, 0xff6a1a, 22, 54);
          this.sfx(w, 'playHit', true);
          this.struck.clear();
          this.strike(
            w,
            (p) => Math.abs(p.x - this.x) <= 145 && Math.abs(p.y - this.y) <= 125,
            Math.round(this.stats.damage * 1.1)
          );
          const spd = this.bossPhase === 2 ? 320 : 265;
          const dmg = Math.round(this.stats.damage * 0.8);
          this.shockwave(w, this.x - 20, -1, spd, dmg, COLORS.amber);
          this.shockwave(w, this.x + 20, 1, spd, dmg, COLORS.amber);
          this.finishMove();
        }
      } else if (this.moveKind === 'cleave') {
        this.vx = 0;
        if (this.cleaveStage === 0 && this.stateTimerMs <= 260) {
          this.cleaveStage = 1;
          this.clawHit(w, 134, 1.15);
        }
        if (this.stateTimerMs <= 0) this.finishMove();
      } else if (this.stateTimerMs <= 0) {
        this.finishMove();
      }
      return;
    }

    if (this.state === 'recover') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs <= 0) this.state = 'patrol';
      return;
    }

    if (d <= this.stats.detectRange && Math.abs(dy) < 220) {
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      if (this.attackCooldownMs <= 0 && this.grounded) {
        const order = ['leap', 'mortar', 'cleave'] as const;
        this.moveKind = d < 125 ? 'cleave' : order[this.moveIdx % order.length];
        this.moveIdx++;
        if (this.moveKind === 'leap') this.leapEX = clamp(player.x, this.terrainMinX + 42, this.terrainMaxX - 42);
        this.state = 'windup';
        this.stateTimerMs = this.bossPhase === 2 ? 480 : 620;
        return;
      }
      this.vx = moveDir * this.stats.speed * (this.bossPhase === 2 ? 1.18 : 1) * (this.chillMs > 0 ? 0.6 : 1);
    } else {
      this.vx = 0;
    }
  }

  private clawHit(w: SimHost, reach: number, mult: number): void {
    const dir = this.facingRight ? 1 : -1;
    this.fx(w, 'spawnBurst', this.x + dir * 56, this.y + 8, 0xff8c24, 12, 34);
    this.sfx(w, 'playHit', true);
    this.struck.clear();
    this.strike(
      w,
      (p) => Math.abs(p.x - (this.x + dir * 64)) <= reach && Math.abs(p.y - this.y) <= 125,
      Math.round(this.stats.damage * mult)
    );
  }

  private launchMortars(w: SimHost, player: SimPlayer): void {
    const count = this.bossPhase === 2 ? 5 : 3;
    const aimX = player.dead ? this.x + (this.facingRight ? 220 : -220) : player.x;
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 95;
      const targetX = clamp(aimX + spread, this.terrainMinX + 20, this.terrainMaxX - 20);
      this.hazard(w, {
        k: 'mortar',
        x: this.x,
        y: this.y - 36,
        vx: (targetX - this.x) / 0.85,
        vy: -380,
        dmg: Math.round(this.stats.damage * 0.68),
        gy: this.groundY,
        lavaDmg: Math.round(this.stats.damage * 0.35)
      });
    }
    this.sfx(w, 'playEvade');
  }

  private finishMove(): void {
    this.state = 'recover';
    this.stateTimerMs = this.bossPhase === 2 ? 320 : 460;
    this.attackCooldownMs = this.bossPhase === 2 ? 1100 : 1500;
  }

  protected override snapAux(): SnapAux | undefined {
    if (this.state !== 'windup' && this.state !== 'attack') return undefined;
    return [this.moveKind, Math.round(this.leapEX), 0];
  }

  protected override isChargingForSnap(): boolean {
    return false;
  }
}

/**
 * Act V: the Grave Keeper. A hovering necromancer with Grave Eruption spikes, a Reaping Wave and
 * a Soul Tether that pulls one hero in until they dash out of range.
 */
export class GraveKeeperSim extends EnemySim {
  private moveIdx = 0;
  private moveKind: 'eruption' | 'reap' | 'tether' = 'eruption';
  private tetherMs = 0;
  private tetherTarget: string | null = null;

  constructor(def: EnemyDef, level: LevelDefinition) {
    super(def, level);
    this.gravity = false;
  }

  protected override onEncounterReset(): void {
    this.moveIdx = 0;
    this.tetherMs = 0;
    this.tetherTarget = null;
    this.gravity = false;
  }

  protected override updateBossAI(dtMs: number, w: SimHost, player: SimPlayer, d: number, dx: number): void {
    this.gravity = false;
    this.vy = 0;
    const hoverTarget = this.bossPhase === 2 && this.moveIdx % 2 === 1 ? this.groundY - 210 : this.groundY - 124;
    const bobY = hoverTarget + Math.sin(w.nowMs * 0.0032) * 10;
    this.y += (bobY - this.y) * Math.min(1, (dtMs / 1000) * 4);

    this.updateTether(dtMs, w);

    if (this.state === 'windup') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs > 0) return;

      this.state = 'attack';
      if (this.moveKind === 'eruption') {
        this.spawnGraveEruption(w);
        this.stateTimerMs = 450;
      } else if (this.moveKind === 'reap') {
        this.spawnReapingWave(w, player);
        this.stateTimerMs = 340;
      } else {
        this.stateTimerMs = 2200;
        if (!player.dead) {
          this.tetherMs = 2200;
          this.tetherTarget = player.id;
          w.emit({ t: 'tether', id: this.id, to: player.id });
          this.fx(w, 'spawnFloatingText', this.x, this.y - 118, 'SOUL TETHER! DASH AWAY', 0x7dffec);
        }
      }
      return;
    }

    if (this.state === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.stateTimerMs <= 0) {
        this.state = 'recover';
        this.stateTimerMs = this.bossPhase === 2 ? 320 : 480;
        this.attackCooldownMs = this.bossPhase === 2 ? 1150 : 1650;
      }
      return;
    }

    if (this.state === 'recover') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs <= 0) this.state = 'patrol';
      return;
    }

    if (d <= this.stats.detectRange) {
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      if (this.attackCooldownMs <= 0) {
        const order = ['eruption', 'reap', 'tether'] as const;
        this.moveKind = order[this.moveIdx % order.length];
        this.moveIdx++;
        this.state = 'windup';
        this.stateTimerMs = this.bossPhase === 2 ? 440 : 580;
        return;
      }
      this.vx = d > 230 ? moveDir * this.stats.speed : d < 130 ? -moveDir * this.stats.speed * 0.65 : 0;
    } else {
      this.vx = 0;
    }
  }

  private spawnGraveEruption(w: SimHost): void {
    const count = this.bossPhase === 2 ? 6 : 4;
    const span = this.terrainMaxX - this.terrainMinX;
    const dmg = Math.round(this.stats.damage * 0.85);
    for (let i = 0; i < count; i++) {
      const x = this.terrainMinX + 60 + (i / Math.max(1, count - 1)) * (span - 120);
      this.hazard(w, { k: 'spike', x, gy: this.groundY, dmg });
    }
    this.sfx(w, 'playShadowForm');
  }

  private spawnReapingWave(w: SimHost, player: SimPlayer): void {
    const dir = player.dead ? (this.facingRight ? 1 : -1) : player.x >= this.x ? 1 : -1;
    this.hazard(w, {
      k: 'wave',
      x: this.x + dir * 32,
      y: this.groundY - 48,
      vx: dir * (this.bossPhase === 2 ? 245 : 205),
      dmg: Math.round(this.stats.damage * 0.9),
      tint: this.bossPhase === 2 ? 0x62ff9e : 0xffffff
    });
    this.sfx(w, 'playSlash', 2, true);
  }

  private updateTether(dtMs: number, w: SimHost): void {
    if (this.tetherMs <= 0 || !this.tetherTarget) return;
    this.tetherMs -= dtMs;

    const target = w.getPlayer(this.tetherTarget);
    if (!target || target.dead || target.phasing || dist(this.x, this.y, target.x, target.y) > 340) {
      if (target) this.fx(w, 'spawnFloatingText', target.x, target.y - 54, 'TETHER BROKEN!', 0x8effdc);
      this.endTether(w);
      return;
    }
    if (this.tetherMs <= 0) {
      this.endTether(w);
      this.fx(w, 'spawnFloatingText', this.x, this.y - 78, 'RISE, SERVANTS!', 0x45e8c8);
      w.summon('crawler', clamp(this.x - 90, this.terrainMinX + 40, this.terrainMaxX - 40), this.groundY);
      w.summon('crawler', clamp(this.x + 90, this.terrainMinX + 40, this.terrainMaxX - 40), this.groundY);
    }
  }

  private endTether(w: SimHost): void {
    this.tetherMs = 0;
    this.tetherTarget = null;
    w.emit({ t: 'tether', id: this.id, to: null });
  }

  protected override snapAux(): SnapAux | undefined {
    if (this.state !== 'windup' && this.state !== 'attack') return undefined;
    return [this.moveKind, 0, 0];
  }

  protected override isChargingForSnap(): boolean {
    return false;
  }
}

/**
 * Act VI: the Raven Lord. Shadow Blink, a Flock of Curses, and Dark Tribute: lightning pillars
 * keep falling on every hero until one of them claims the tribute rune.
 */
export class RavenLordSim extends EnemySim {
  private moveIdx = 0;
  private moveKind: 'blink' | 'flock' | 'tribute' = 'flock';
  private blinkTargetX = 0;
  private tributeMs = 0;
  private tributeStrikeTimer = 0;
  private tributeRuneX = 0;

  protected override onEncounterReset(): void {
    this.moveIdx = 0;
    this.tributeMs = 0;
  }

  protected override updateBossAI(dtMs: number, w: SimHost, _player: SimPlayer, d: number, dx: number): void {
    this.updateTribute(dtMs, w);

    if (this.state === 'windup') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs > 0) return;

      this.state = 'attack';
      if (this.moveKind === 'blink') {
        if (this.bossPhase === 2) {
          this.hazard(w, { k: 'trap', x: this.x, gy: this.groundY, dmg: Math.round(this.stats.damage * 0.4) });
        }
        this.fx(w, 'spawnBurst', this.x, this.y, 0x2d1c3d, 16, 40);
        this.x = this.blinkTargetX;
        this.y = this.spawnY;
        this.fx(w, 'spawnBurst', this.x, this.y, 0xb47dff, 16, 40);
        this.sfx(w, 'playEvade');
        this.stateTimerMs = 260;
      } else if (this.moveKind === 'flock') {
        this.spawnRavenFlock(w);
        this.stateTimerMs = 420;
      } else {
        this.startDarkTribute(w);
        this.stateTimerMs = 360;
      }
      return;
    }

    if (this.state === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.stateTimerMs <= 0) {
        this.state = 'recover';
        this.stateTimerMs = this.bossPhase === 2 ? 320 : 460;
        this.attackCooldownMs = this.bossPhase === 2 ? 1050 : 1500;
      }
      return;
    }

    if (this.state === 'recover') {
      this.stateTimerMs -= dtMs;
      this.vx = 0;
      if (this.stateTimerMs <= 0) this.state = 'patrol';
      return;
    }

    this.vx = 0;
    if (d > this.stats.detectRange) return;
    this.facingRight = dx >= 0;
    if (this.attackCooldownMs > 0) return;

    const order = ['flock', 'blink', 'tribute'] as const;
    this.moveKind = order[this.moveIdx % order.length];
    this.moveIdx++;
    if (this.moveKind === 'blink') {
      const leftSpot = this.terrainMinX + 120;
      const rightSpot = this.terrainMaxX - 120;
      this.blinkTargetX = Math.abs(this.x - leftSpot) > Math.abs(this.x - rightSpot) ? leftSpot : rightSpot;
    }
    this.state = 'windup';
    this.stateTimerMs = this.bossPhase === 2 ? 420 : 540;
  }

  private spawnRavenFlock(w: SimHost): void {
    const lowLane = this.moveIdx % 2 === 0;
    const dmg = Math.round(this.stats.damage * 0.72);
    const mid = (this.terrainMinX + this.terrainMaxX) / 2;
    const spawnLane = (fromRight: boolean, laneY: number): void => {
      const sx = fromRight ? this.terrainMaxX - 20 : this.terrainMinX + 20;
      for (let i = 0; i < 4; i++) {
        this.hazard(w, {
          k: 'raven',
          x: sx + (fromRight ? i * 54 : -i * 54),
          y: laneY + (i % 2) * 14,
          vx: fromRight ? -310 : 310,
          dmg
        });
      }
    };
    spawnLane(this.x > mid, lowLane ? this.groundY - 28 : this.groundY - 94);
    if (this.bossPhase === 2) spawnLane(this.x <= mid, lowLane ? this.groundY - 98 : this.groundY - 28);
    this.sfx(w, 'playDash', true);
  }

  private startDarkTribute(w: SimHost): void {
    this.tributeMs = 4500;
    this.tributeStrikeTimer = 600;
    this.tributeRuneX = (this.terrainMinX + this.terrainMaxX) / 2 + randInt(-140, 140);
    w.emit({ t: 'tribute', on: true, x: this.tributeRuneX, gy: this.groundY });
    this.fx(w, 'spawnFloatingText', this.x, this.y - 84, 'DARK TRIBUTE! CLAIM THE RUNE', 0xffd25a);
    this.sfx(w, 'playShadowForm');
  }

  private updateTribute(dtMs: number, w: SimHost): void {
    if (this.tributeMs <= 0) return;
    this.tributeMs -= dtMs;
    this.tributeStrikeTimer -= dtMs;

    if (this.tributeStrikeTimer <= 0) {
      this.tributeStrikeTimer = 1150;
      const dmg = Math.round(this.stats.damage * 0.92);
      for (const p of w.alivePlayers()) this.hazard(w, { k: 'strike', x: p.x, gy: this.groundY, dmg });
    }

    const runeY = this.groundY - 8;
    const claimer = w.alivePlayers().find((p) => dist(p.x, p.y + 44, this.tributeRuneX, runeY) <= 44);
    if (claimer) {
      this.fx(w, 'spawnFloatingText', claimer.x, claimer.y - 60, 'TRIBUTE CLAIMED!', 0xffe066);
      this.fx(w, 'spawnBurst', this.tributeRuneX, runeY, 0xffe066, 18, 40);
      this.sfx(w, 'playChime');
      this.tributeMs = 0;
    }
    if (this.tributeMs <= 0) w.emit({ t: 'tribute', on: false, x: 0, gy: 0 });
  }

  protected override snapAux(): SnapAux | undefined {
    if (this.state !== 'windup' && this.state !== 'attack') return undefined;
    return [this.moveKind, Math.round(this.blinkTargetX), Math.round(this.spawnY)];
  }

  protected override isChargingForSnap(): boolean {
    return false;
  }
}

export function createEnemySim(def: EnemyDef, level: LevelDefinition): EnemySim {
  if (def.isBoss && def.bossVariant === 'infernal_behemoth') return new InfernalBehemothSim(def, level);
  if (def.isBoss && def.bossVariant === 'grave_keeper') return new GraveKeeperSim(def, level);
  if (def.isBoss && def.bossVariant === 'raven_lord') return new RavenLordSim(def, level);
  return new EnemySim(def, level);
}
