import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../config/gameConfig';
import { audioSystem } from '../../systems/AudioSystem';
import { Enemy } from '../Enemy';
import type { PlayableHero } from '../Hero';

interface ShadowRaven {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  lifeMs: number;
  didHit: boolean;
}

interface CurseStrike {
  x: number;
  warnMs: number;
  activeMs: number;
  pillar: Phaser.GameObjects.Image | null;
  didHit: boolean;
}

interface FeatherTrap {
  sprite: Phaser.GameObjects.Image;
  lifeMs: number;
  tickMs: number;
}

/**
 * Act VI Final Boss: THE RAVEN LORD.
 * Tall feather-cloaked sorcerer with Shadow Blink, Flock of Curses,
 * and signature Dark Tribute blackout + lightning pillars cleared by Tribute runes!
 */
export class RavenLordBoss extends Enemy {
  private moveIdx = 0;
  private moveKind: 'blink' | 'flock' | 'tribute' = 'flock';
  private blinkTargetX = 0;
  private blinkTargetY = 0;
  private ravens: ShadowRaven[] = [];
  private strikes: CurseStrike[] = [];
  private featherTraps: FeatherTrap[] = [];

  private dimOverlay: Phaser.GameObjects.Rectangle | null = null;
  private tributeRune: Phaser.GameObjects.Image | null = null;
  private tributeMs = 0;
  private tributeStrikeTimer = 0;

  protected override updateBossAI(
    dtMs: number,
    body: Phaser.Physics.Arcade.Body,
    player: PlayableHero,
    dist: number,
    dx: number,
    _dy: number
  ): void {
    // Continuous drifting black shadow feathers
    if (Math.random() < 0.22) {
      this.vfx.spawnBurst(this.x + Phaser.Math.Between(-18, 18), this.y + Phaser.Math.Between(-30, 30), 0x3b2452, 1, 18);
    }

    this.updateRavens(dtMs, player);
    this.updateTribute(dtMs, player);
    this.updateStrikes(dtMs, player);
    this.updateFeatherTraps(dtMs, player);

    if (this.aiState === 'windup') {
      this.stateTimerMs -= dtMs;
      body.setVelocityX(0);
      this.play(this.rig.windupAnim, true);

      if (this.moveKind === 'blink' && this.telegraphGraphic) {
        this.telegraphGraphic.clear();
        this.telegraphGraphic.fillStyle(0xb47dff, 0.45);
        this.telegraphGraphic.fillEllipse(this.blinkTargetX, this.blinkTargetY + 40, 64, 18);
      }

      if (this.stateTimerMs <= 0) {
        this.clearBossTelegraph();
        this.aiState = 'attack';
        this.play(this.rig.attackAnim, true);
        if (this.moveKind === 'blink') {
          if (this.bossPhase === 2) {
            const trap = this.scene.add.image(this.x, this.groundY - 8, 'fx_feather_hazard').setDepth(26);
            this.featherTraps.push({ sprite: trap, lifeMs: 4000, tickMs: 250 });
          }
          this.vfx.spawnBurst(this.x, this.y, 0x2d1c3d, 16, 40);
          this.setPosition(this.blinkTargetX, this.blinkTargetY);
          this.vfx.spawnBurst(this.x, this.y, 0xb47dff, 16, 40);
          audioSystem.playEvade();
          this.stateTimerMs = 260;
        } else if (this.moveKind === 'flock') {
          this.spawnRavenFlock();
          this.stateTimerMs = 420;
        } else {
          this.startDarkTribute();
          this.stateTimerMs = 360;
        }
      }
      return;
    }

    if (this.aiState === 'attack') {
      this.stateTimerMs -= dtMs;
      if (this.stateTimerMs <= 0) {
        this.aiState = 'recover';
        this.stateTimerMs = this.bossPhase === 2 ? 320 : 460;
        this.attackCooldownMs = this.bossPhase === 2 ? 1050 : 1500;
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
      if (this.attackCooldownMs <= 0) {
        const order: Array<'flock' | 'blink' | 'tribute'> = ['flock', 'blink', 'tribute'];
        this.moveKind = order[this.moveIdx % order.length];
        this.moveIdx++;
        if (this.moveKind === 'blink') {
          const leftSpot = this.terrainMinX + 120;
          const rightSpot = this.terrainMaxX - 120;
          this.blinkTargetX = Math.abs(this.x - leftSpot) > Math.abs(this.x - rightSpot) ? leftSpot : rightSpot;
          this.blinkTargetY = this.groundY - this.rig.footOffset * (this.rig.defaultScale ?? 1.04);
        }
        this.aiState = 'windup';
        this.stateTimerMs = this.bossPhase === 2 ? 420 : 540;
        return;
      }
      body.setVelocityX(0);
      this.play(this.rig.walkAnim, true);
    }
  }

  private spawnRavenFlock(): void {
    const lowLane = this.moveIdx % 2 === 0;
    const laneY = lowLane ? this.groundY - 28 : this.groundY - 94;
    const spawnLane = (fromRight: boolean, yOff: number): void => {
      const sx = fromRight ? this.terrainMaxX - 20 : this.terrainMinX + 20;
      const vx = fromRight ? -310 : 310;
      for (let i = 0; i < 4; i++) {
        const sp = this.scene.add
          .image(sx + (fromRight ? i * 54 : -i * 54), yOff + (i % 2) * 14, 'fx_shadow_raven')
          .setDepth(45)
          .setFlipX(fromRight);
        this.ravens.push({ sprite: sp, vx, lifeMs: 3600, didHit: false });
      }
    };
    spawnLane(this.x > (this.terrainMinX + this.terrainMaxX) / 2, laneY);
    if (this.bossPhase === 2) {
      spawnLane(this.x <= (this.terrainMinX + this.terrainMaxX) / 2, lowLane ? this.groundY - 98 : this.groundY - 28);
    }
    audioSystem.playDash(true);
  }

  private startDarkTribute(): void {
    this.tributeMs = 4500;
    this.tributeStrikeTimer = 600;
    if (!this.dimOverlay) {
      this.dimOverlay = this.scene.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x160726, 0.48)
        .setScrollFactor(0)
        .setDepth(38);
    }
    this.dimOverlay.setVisible(true);

    const midX = (this.terrainMinX + this.terrainMaxX) / 2 + Phaser.Math.Between(-140, 140);
    if (this.tributeRune) this.tributeRune.destroy();
    this.tributeRune = this.scene.add.image(midX, this.groundY - 8, 'fx_tribute_rune').setDepth(41);
    this.vfx.spawnFloatingText(this.x, this.y - 84, 'DARK TRIBUTE! CLAIM THE RUNE', 0xffd25a);
    audioSystem.playShadowForm();
  }

  private updateTribute(dtMs: number, player: PlayableHero): void {
    if (this.tributeMs <= 0) return;
    this.tributeMs -= dtMs;
    this.tributeStrikeTimer -= dtMs;

    if (this.tributeStrikeTimer <= 0) {
      this.tributeStrikeTimer = 1150;
      this.strikes.push({ x: player.x, warnMs: 600, activeMs: 280, pillar: null, didHit: false });
    }

    if (
      this.tributeRune &&
      !player.isDead &&
      Phaser.Math.Distance.Between(player.x, player.y + 44, this.tributeRune.x, this.tributeRune.y) <= 44
    ) {
      this.vfx.spawnFloatingText(player.x, player.y - 60, 'TRIBUTE CLAIMED!', 0xffe066);
      this.vfx.spawnBurst(this.tributeRune.x, this.tributeRune.y, 0xffe066, 18, 40);
      audioSystem.playChime();
      this.clearDarkTribute();
      return;
    }

    if (this.tributeMs <= 0) {
      this.clearDarkTribute();
    }
  }

  private clearDarkTribute(): void {
    this.tributeMs = 0;
    this.dimOverlay?.setVisible(false);
    this.tributeRune?.destroy();
    this.tributeRune = null;
  }

  private updateRavens(dtMs: number, player: PlayableHero): void {
    const dt = dtMs / 1000;
    for (let i = this.ravens.length - 1; i >= 0; i--) {
      const r = this.ravens[i];
      r.lifeMs -= dtMs;
      r.sprite.x += r.vx * dt;
      if (
        !r.didHit &&
        !player.isDead &&
        !player.isPhasingThroughEnemies() &&
        Phaser.Math.Distance.Between(r.sprite.x, r.sprite.y, player.x, player.y) <= 30
      ) {
        r.didHit = true;
        player.takeDamage(Math.round(this.stats.damage * 0.72), r.sprite.x, 'projectile');
      }
      if (r.lifeMs <= 0) {
        r.sprite.destroy();
        this.ravens.splice(i, 1);
      }
    }
  }

  private updateStrikes(dtMs: number, player: PlayableHero): void {
    const g = this.telegraphGraphic;
    if (g && this.moveKind !== 'blink') g.clear();
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      if (s.warnMs > 0) {
        s.warnMs -= dtMs;
        if (g) {
          g.lineStyle(2, 0xd9a8ff, 0.55);
          g.lineBetween(s.x, this.groundY - 180, s.x, this.groundY - 4);
          g.fillStyle(0xb47dff, 0.35);
          g.fillEllipse(s.x, this.groundY - 4, 42, 12);
          g.lineStyle(2, 0xffd25a, 0.9);
          g.strokeEllipse(s.x, this.groundY - 4, 42, 12);
        }
        if (s.warnMs <= 0) {
          s.pillar = this.scene.add.image(s.x, this.groundY - 90, 'fx_curse_pillar').setDepth(46);
          audioSystem.playHit(true);
        }
      } else {
        s.activeMs -= dtMs;
        if (
          !s.didHit &&
          !player.isDead &&
          !player.isPhasingThroughEnemies() &&
          Math.abs(player.x - s.x) <= 24 &&
          player.y + 56 >= this.groundY - 170
        ) {
          s.didHit = true;
          player.takeDamage(Math.round(this.stats.damage * 0.92), s.x, 'hazard');
        }
        if (s.activeMs <= 0) {
          s.pillar?.destroy();
          this.strikes.splice(i, 1);
        }
      }
    }
  }

  private updateFeatherTraps(dtMs: number, player: PlayableHero): void {
    for (let i = this.featherTraps.length - 1; i >= 0; i--) {
      const ft = this.featherTraps[i];
      ft.lifeMs -= dtMs;
      ft.tickMs -= dtMs;
      if (
        ft.tickMs <= 0 &&
        !player.isDead &&
        !player.isPhasingThroughEnemies() &&
        Math.abs(player.x - ft.sprite.x) <= 26 &&
        Math.abs(player.y + 56 - this.groundY) <= 22
      ) {
        ft.tickMs = 600;
        player.takeDamage(Math.round(this.stats.damage * 0.4), ft.sprite.x, 'hazard');
      }
      if (ft.lifeMs <= 0) {
        ft.sprite.destroy();
        this.featherTraps.splice(i, 1);
      }
    }
  }

  public override destroy(fromScene?: boolean): void {
    this.clearDarkTribute();
    this.dimOverlay?.destroy();
    for (const r of this.ravens) r.sprite.destroy();
    this.ravens = [];
    for (const s of this.strikes) s.pillar?.destroy();
    this.strikes = [];
    for (const f of this.featherTraps) f.sprite.destroy();
    this.featherTraps = [];
    super.destroy(fromScene);
  }
}
