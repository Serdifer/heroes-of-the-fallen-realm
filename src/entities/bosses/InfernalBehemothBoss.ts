import Phaser from 'phaser';
import { COLORS } from '../../config/gameConfig';
import { audioSystem } from '../../systems/AudioSystem';
import { Enemy } from '../Enemy';
import type { PlayableHero } from '../Hero';

interface MortarOrb {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  damage: number;
}

/**
 * Act IV Boss: THE INFERNAL BEHEMOTH (replaces Ignis sword-knight).
 * Wide brute magma beast with Molten Leap, Mortar Barrage, and 2-hit Claw Cleave.
 */
export class InfernalBehemothBoss extends Enemy {
  private moveIdx = 0;
  private moveKind: 'leap' | 'mortar' | 'cleave' = 'leap';
  private leapSX = 0;
  private leapSY = 0;
  private leapEX = 0;
  private leapEY = 0;
  private leapElapsed = 0;
  private readonly leapDur = 540;
  private cleaveStage = 0;
  private mortars: MortarOrb[] = [];

  protected override updateBossAI(
    dtMs: number,
    body: Phaser.Physics.Arcade.Body,
    player: PlayableHero,
    dist: number,
    dx: number,
    dy: number
  ): void {
    this.updateMortars(dtMs, player);

    if (this.aiState === 'windup') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      this.play(this.rig.windupAnim, true);

      if (this.moveKind === 'leap' && this.telegraphGraphic) {
        this.telegraphGraphic.clear();
        const pulse = 0.45 + 0.4 * Math.abs(Math.sin(this.scene.time.now * 0.025));
        this.telegraphGraphic.fillStyle(0xff3b24, pulse * 0.35);
        this.telegraphGraphic.fillEllipse(this.leapEX, this.groundY - 3, 150, 20);
        this.telegraphGraphic.lineStyle(2, 0xffae33, pulse);
        this.telegraphGraphic.strokeEllipse(this.leapEX, this.groundY - 3, 150, 20);
      }

      if (this.stateTimerMs <= 0) {
        this.clearBossTelegraph();
        this.aiState = 'attack';
        this.cleaveStage = 0;
        if (this.moveKind === 'leap') {
          this.leapSX = this.x;
          this.leapSY = this.y;
          this.leapElapsed = 0;
          body.setAllowGravity(false);
          body.setVelocity(0, 0);
          audioSystem.playVault();
        } else if (this.moveKind === 'mortar') {
          this.stateTimerMs = 280;
          this.play(this.rig.attackAnim, true);
          this.launchMortars(player);
        } else {
          this.stateTimerMs = 520;
          this.play(this.rig.attackAnim, true);
          this.doClawHit(player, 108, 1.0);
        }
      }
      return;
    }

    if (this.aiState === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.moveKind === 'leap') {
        this.leapElapsed += dtMs;
        const t = Phaser.Math.Clamp(this.leapElapsed / this.leapDur, 0, 1);
        this.setPosition(
          Phaser.Math.Linear(this.leapSX, this.leapEX, t),
          Phaser.Math.Linear(this.leapSY, this.leapEY, t) - Math.sin(t * Math.PI) * 195
        );
        if (t >= 1) {
          this.setPosition(this.leapEX, this.leapEY);
          body.setAllowGravity(true);
          body.setVelocity(0, 0);
          this.play(this.rig.attackAnim, true);
          this.vfx.spawnShockwave(this.x, this.groundY - 4, COLORS.amber, 2.2);
          this.vfx.spawnBurst(this.x, this.groundY - 8, 0xff6a1a, 22, 54);
          audioSystem.playHit(true);
          if (!player.isDead && Math.abs(player.x - this.x) <= 145 && Math.abs(player.y - this.y) <= 125) {
            player.takeDamage(Math.round(this.stats.damage * 1.1), this.x, 'melee');
          }
          if (this.callbacks.onSpawnShockwave) {
            const spd = this.bossPhase === 2 ? 320 : 265;
            const dmg = Math.round(this.stats.damage * 0.8);
            this.callbacks.onSpawnShockwave(this.x - 20, this.groundY, -1, spd, dmg, COLORS.amber);
            this.callbacks.onSpawnShockwave(this.x + 20, this.groundY, 1, spd, dmg, COLORS.amber);
          }
          this.finishMove();
        }
      } else if (this.moveKind === 'cleave') {
        body.setVelocityX(0);
        if (this.cleaveStage === 0 && this.stateTimerMs <= 260) {
          this.cleaveStage = 1;
          this.doClawHit(player, 134, 1.15);
        }
        if (this.stateTimerMs <= 0) this.finishMove();
      } else if (this.stateTimerMs <= 0) {
        this.finishMove();
      }
      return;
    }

    if (this.aiState === 'recover') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      if (this.stateTimerMs <= 0) this.aiState = 'patrol';
      return;
    }

    if (dist <= this.stats.detectRange && Math.abs(dy) < 220) {
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      if (this.attackCooldownMs <= 0 && body.blocked.down) {
        const order: Array<'leap' | 'mortar' | 'cleave'> = ['leap', 'mortar', 'cleave'];
        this.moveKind = dist < 125 ? 'cleave' : order[this.moveIdx % order.length];
        this.moveIdx++;
        if (this.moveKind === 'leap') {
          this.leapEX = Phaser.Math.Clamp(player.x, this.terrainMinX + 42, this.terrainMaxX - 42);
          this.leapEY = this.groundY - this.rig.footOffset * (this.rig.defaultScale ?? 2.0);
        }
        this.aiState = 'windup';
        this.stateTimerMs = this.bossPhase === 2 ? 480 : 620;
        return;
      }
      const speed = this.stats.speed * (this.bossPhase === 2 ? 1.18 : 1) * (this.chillMs > 0 ? 0.6 : 1);
      body.setVelocityX(moveDir * speed);
      this.play(this.rig.walkAnim, true);
    } else {
      body.setVelocityX(0);
      this.play(this.rig.walkAnim, true);
    }
  }

  private doClawHit(player: PlayableHero, reach: number, mult: number): void {
    const dir = this.facingRight ? 1 : -1;
    this.vfx.spawnBurst(this.x + dir * 56, this.y + 8, 0xff8c24, 12, 34);
    audioSystem.playHit(true);
    if (!player.isDead && Math.abs(player.x - (this.x + dir * 64)) <= reach && Math.abs(player.y - this.y) <= 125) {
      player.takeDamage(Math.round(this.stats.damage * mult), this.x, 'melee');
    }
  }

  private launchMortars(player: PlayableHero): void {
    const count = this.bossPhase === 2 ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 95;
      const targetX = Phaser.Math.Clamp(player.x + spread, this.terrainMinX + 20, this.terrainMaxX - 20);
      const flightSec = 0.85;
      const vx = (targetX - this.x) / flightSec;
      const vy = -380;
      const sprite = this.scene.add.image(this.x, this.y - 36, 'fx_mortar_orb').setDepth(45);
      this.mortars.push({ sprite, vx, vy, damage: Math.round(this.stats.damage * 0.68) });
    }
    audioSystem.playEvade();
  }

  private updateMortars(dtMs: number, player: PlayableHero): void {
    const dt = dtMs / 1000;
    for (let i = this.mortars.length - 1; i >= 0; i--) {
      const m = this.mortars[i];
      m.vy += 880 * dt;
      m.sprite.x += m.vx * dt;
      m.sprite.y += m.vy * dt;
      m.sprite.angle += dt * 320;
      if (
        !player.isDead &&
        !player.isPhasingThroughEnemies() &&
        Phaser.Math.Distance.Between(m.sprite.x, m.sprite.y, player.x, player.y) <= 28
      ) {
        player.takeDamage(m.damage, m.sprite.x, 'projectile');
      }
      if (m.sprite.y >= this.groundY - 6) {
        this.callbacks.onSpawnLavaPool?.(m.sprite.x, this.groundY, Math.round(this.stats.damage * 0.35), 3200);
        this.vfx.spawnBurst(m.sprite.x, this.groundY - 8, 0xff6a1a, 10, 26);
        m.sprite.destroy();
        this.mortars.splice(i, 1);
      }
    }
  }

  private finishMove(): void {
    this.aiState = 'recover';
    this.stateTimerMs = this.bossPhase === 2 ? 320 : 460;
    this.attackCooldownMs = this.bossPhase === 2 ? 1100 : 1500;
  }

  public override destroy(fromScene?: boolean): void {
    for (const m of this.mortars) m.sprite.destroy();
    this.mortars = [];
    super.destroy(fromScene);
  }
}
