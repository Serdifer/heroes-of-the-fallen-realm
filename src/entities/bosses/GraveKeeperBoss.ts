import Phaser from 'phaser';
import { audioSystem } from '../../systems/AudioSystem';
import { Enemy } from '../Enemy';
import type { PlayableHero } from '../Hero';

interface GraveSpike {
  x: number;
  telegraphMs: number;
  activeMs: number;
  sprite: Phaser.GameObjects.Image | null;
  didHit: boolean;
}

interface ReapingWave {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  lifeMs: number;
  didHit: boolean;
}

/**
 * Act V Final Boss #1: THE GRAVE KEEPER.
 * Floating hooded necromancer with cursed lantern & bone scythe:
 * Grave Eruption spikes, Reaping Wave crescent, and breakable Soul Lantern Tether.
 */
export class GraveKeeperBoss extends Enemy {
  private moveIdx = 0;
  private moveKind: 'eruption' | 'reap' | 'tether' = 'eruption';
  private hoverBaseY = 0;
  private spikes: GraveSpike[] = [];
  private waves: ReapingWave[] = [];
  private tetherMs = 0;
  private tetherGfx: Phaser.GameObjects.Graphics | null = null;
  private initializedHover = false;

  protected override updateBossAI(
    dtMs: number,
    body: Phaser.Physics.Arcade.Body,
    player: PlayableHero,
    dist: number,
    dx: number,
    _dy: number
  ): void {
    if (!this.initializedHover) {
      this.initializedHover = true;
      body.setAllowGravity(false);
      this.hoverBaseY = this.groundY - 124;
      this.tetherGfx = this.scene.add.graphics().setDepth(42);
    }

    const dt = dtMs / 1000;
    const hoverTarget = this.bossPhase === 2 && this.moveIdx % 2 === 1 ? this.groundY - 210 : this.hoverBaseY;
    const bobY = hoverTarget + Math.sin(this.scene.time.now * 0.0032) * 10;
    this.y += (bobY - this.y) * Math.min(1, dt * 4);

    if (Math.random() < 0.25) {
      this.vfx.spawnBurst(this.x + Phaser.Math.Between(-20, 20), this.y + 30, this.bossPhase === 2 ? 0x52ff9a : 0x45e8c8, 1, 14);
    }

    this.updateSpikes(dtMs, player);
    this.updateWaves(dtMs, player);
    this.updateTether(dtMs, player);

    if (this.aiState === 'windup') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      this.play(this.rig.windupAnim, true);
      if (this.stateTimerMs <= 0) {
        this.aiState = 'attack';
        this.play(this.rig.attackAnim, true);
        if (this.moveKind === 'eruption') {
          this.spawnGraveEruption();
          this.stateTimerMs = 450;
        } else if (this.moveKind === 'reap') {
          this.spawnReapingWave(player);
          this.stateTimerMs = 340;
        } else {
          this.tetherMs = 2200;
          this.stateTimerMs = 2200;
          this.vfx.spawnFloatingText(this.x, this.y - 118, 'SOUL TETHER! DASH AWAY', 0x7dffec);
        }
      }
      return;
    }

    if (this.aiState === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.stateTimerMs <= 0) {
        this.aiState = 'recover';
        this.stateTimerMs = this.bossPhase === 2 ? 320 : 480;
        this.attackCooldownMs = this.bossPhase === 2 ? 1150 : 1650;
      }
      return;
    }

    if (this.aiState === 'recover') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      if (this.stateTimerMs <= 0) this.aiState = 'patrol';
      return;
    }

    if (dist <= this.stats.detectRange) {
      this.facingRight = dx >= 0;
      const moveDir = this.facingRight ? 1 : -1;
      if (this.attackCooldownMs <= 0) {
        const order: Array<'eruption' | 'reap' | 'tether'> = ['eruption', 'reap', 'tether'];
        this.moveKind = order[this.moveIdx % order.length];
        this.moveIdx++;
        this.aiState = 'windup';
        this.stateTimerMs = this.bossPhase === 2 ? 440 : 580;
        return;
      }
      const desired = dist > 230 ? moveDir * this.stats.speed : dist < 130 ? -moveDir * this.stats.speed * 0.65 : 0;
      body.setVelocityX(desired);
      this.play(this.rig.walkAnim, true);
    } else {
      body.setVelocityX(0);
      this.play(this.rig.walkAnim, true);
    }
  }

  private spawnGraveEruption(): void {
    const count = this.bossPhase === 2 ? 6 : 4;
    const span = this.terrainMaxX - this.terrainMinX;
    for (let i = 0; i < count; i++) {
      const sx = this.terrainMinX + 60 + (i / Math.max(1, count - 1)) * (span - 120);
      this.spikes.push({ x: sx, telegraphMs: 650, activeMs: 420, sprite: null, didHit: false });
    }
    audioSystem.playShadowForm();
  }

  private spawnReapingWave(player: PlayableHero): void {
    const dir = player.x >= this.x ? 1 : -1;
    const spd = this.bossPhase === 2 ? 245 : 205;
    const sprite = this.scene.add
      .image(this.x + dir * 32, this.groundY - 48, 'fx_reaping_wave')
      .setDepth(44)
      .setFlipX(dir < 0);
    if (this.bossPhase === 2) sprite.setTint(0x62ff9e);
    this.waves.push({ sprite, vx: dir * spd, lifeMs: 3600, didHit: false });
    audioSystem.playSlash(2, true);
  }

  private updateSpikes(dtMs: number, player: PlayableHero): void {
    const g = this.telegraphGraphic;
    if (g) g.clear();
    for (let i = this.spikes.length - 1; i >= 0; i--) {
      const sp = this.spikes[i];
      if (sp.telegraphMs > 0) {
        sp.telegraphMs -= dtMs;
        if (g) {
          g.fillStyle(0x45e8c8, 0.36);
          g.fillEllipse(sp.x, this.groundY - 3, 38, 10);
          g.lineStyle(2, 0xa6ffec, 0.9);
          g.strokeEllipse(sp.x, this.groundY - 3, 38, 10);
        }
        if (sp.telegraphMs <= 0) {
          sp.sprite = this.scene.add.image(sp.x, this.groundY - 26, 'fx_grave_spike').setDepth(43);
          this.vfx.spawnBurst(sp.x, this.groundY - 8, 0x45e8c8, 8, 24);
        }
      } else {
        sp.activeMs -= dtMs;
        if (
          !sp.didHit &&
          !player.isDead &&
          !player.isPhasingThroughEnemies() &&
          Math.abs(player.x - sp.x) <= 22 &&
          player.y + 56 >= this.groundY - 48
        ) {
          sp.didHit = true;
          player.takeDamage(Math.round(this.stats.damage * 0.85), sp.x, 'hazard');
        }
        if (sp.activeMs <= 0) {
          sp.sprite?.destroy();
          this.spikes.splice(i, 1);
        }
      }
    }
  }

  private updateWaves(dtMs: number, player: PlayableHero): void {
    const dt = dtMs / 1000;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.lifeMs -= dtMs;
      w.sprite.x += w.vx * dt;
      if (
        !w.didHit &&
        !player.isDead &&
        !player.isPhasingThroughEnemies() &&
        Math.abs(player.x - w.sprite.x) <= 22 &&
        Math.abs(player.y - w.sprite.y) <= 58
      ) {
        w.didHit = true;
        player.takeDamage(Math.round(this.stats.damage * 0.9), w.sprite.x, 'projectile');
      }
      if (w.lifeMs <= 0) {
        w.sprite.destroy();
        this.waves.splice(i, 1);
      }
    }
  }

  private updateTether(dtMs: number, player: PlayableHero): void {
    if (!this.tetherGfx) return;
    this.tetherGfx.clear();
    if (this.tetherMs <= 0) return;

    this.tetherMs -= dtMs;
    const d = Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y);
    if (player.isDead || player.isPhasingThroughEnemies() || d > 340) {
      this.tetherMs = 0;
      this.vfx.spawnFloatingText(player.x, player.y - 54, 'TETHER BROKEN!', 0x8effdc);
      return;
    }

    // Lightly pull player toward the Grave Keeper
    const pBody = player.body as Phaser.Physics.Arcade.Body;
    pBody.velocity.x += Math.sign(this.x - player.x) * (dtMs / 1000) * 185;

    this.tetherGfx.lineStyle(4, this.bossPhase === 2 ? 0x52ff9a : 0x45e8c8, 0.9);
    this.tetherGfx.lineBetween(this.x + (this.facingRight ? -26 : 26), this.y + 6, player.x, player.y);

    if (this.tetherMs <= 0 && this.callbacks.onSummonMinion) {
      this.vfx.spawnFloatingText(this.x, this.y - 78, 'RISE, SERVANTS!', 0x45e8c8);
      this.callbacks.onSummonMinion('crawler', Phaser.Math.Clamp(this.x - 90, this.terrainMinX + 40, this.terrainMaxX - 40), this.groundY);
      this.callbacks.onSummonMinion('crawler', Phaser.Math.Clamp(this.x + 90, this.terrainMinX + 40, this.terrainMaxX - 40), this.groundY);
    }
  }

  public override destroy(fromScene?: boolean): void {
    for (const s of this.spikes) s.sprite?.destroy();
    this.spikes = [];
    for (const w of this.waves) w.sprite.destroy();
    this.waves = [];
    this.tetherGfx?.destroy();
    super.destroy(fromScene);
  }
}
