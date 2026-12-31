import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/gameConfig';
import type { PlayableHero } from '../entities/Hero';
import type { HazardSpawn } from '../sim/protocol';
import { audioSystem } from './AudioSystem';
import type { VFXSystem } from './VFXSystem';

interface Point {
  x: number;
  y: number;
}

export interface BossHazardDeps {
  getPlayer: () => PlayableHero;
  /** Sprite position of an enemy, for drawing the tether from the boss. */
  getEnemy: (id: string) => (Point & { facingRight: boolean }) | null;
  /** Position of any hero in the room, local or remote. */
  getHero: (playerId: string) => Point | null;
  isLocalPlayer: (playerId: string) => boolean;
  spawnLavaPool: (x: number, groundY: number, damage: number, durationMs: number) => void;
}

/** Telegraphed column that erupts from the ground: grave spikes and curse lightning. */
interface Pillar {
  kind: 'spike' | 'strike';
  x: number;
  gy: number;
  dmg: number;
  warnMs: number;
  activeMs: number;
  sprite: Phaser.GameObjects.Image | null;
  didHit: boolean;
}

/** Sprite crossing the arena horizontally: reaping wave and shadow ravens. */
interface Sweeper {
  kind: 'wave' | 'raven';
  sprite: Phaser.GameObjects.Image;
  vx: number;
  dmg: number;
  lifeMs: number;
  didHit: boolean;
}

interface Mortar {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  dmg: number;
  gy: number;
  lavaDmg: number;
}

interface Trap {
  sprite: Phaser.GameObjects.Image;
  gy: number;
  dmg: number;
  lifeMs: number;
  tickMs: number;
}

/**
 * Boss attacks that live in the world for a while. The simulation decides when and where they
 * start; every client then flies them and checks them against its own hero, so dodging is judged
 * on what that player actually saw.
 */
export class BossHazards {
  private pillars: Pillar[] = [];
  private sweepers: Sweeper[] = [];
  private mortars: Mortar[] = [];
  private traps: Trap[] = [];
  private telegraphs: Phaser.GameObjects.Graphics;
  private tetherGfx: Phaser.GameObjects.Graphics;
  private tether: { bossId: string; to: string } | null = null;
  private dimOverlay: Phaser.GameObjects.Rectangle | null = null;
  private tributeRune: Phaser.GameObjects.Image | null = null;

  constructor(
    private scene: Phaser.Scene,
    private vfx: VFXSystem,
    private deps: BossHazardDeps
  ) {
    this.telegraphs = scene.add.graphics().setDepth(28);
    this.tetherGfx = scene.add.graphics().setDepth(42);
  }

  public spawn(h: HazardSpawn): void {
    const add = this.scene.add;
    switch (h.k) {
      case 'spike':
        this.pillars.push({ kind: 'spike', x: h.x, gy: h.gy, dmg: h.dmg, warnMs: 650, activeMs: 420, sprite: null, didHit: false });
        break;
      case 'strike':
        this.pillars.push({ kind: 'strike', x: h.x, gy: h.gy, dmg: h.dmg, warnMs: 600, activeMs: 280, sprite: null, didHit: false });
        break;
      case 'wave': {
        const sprite = add.image(h.x, h.y, 'fx_reaping_wave').setDepth(44).setFlipX(h.vx < 0);
        if (h.tint !== 0xffffff) sprite.setTint(h.tint);
        this.sweepers.push({ kind: 'wave', sprite, vx: h.vx, dmg: h.dmg, lifeMs: 3600, didHit: false });
        break;
      }
      case 'raven': {
        const sprite = add.image(h.x, h.y, 'fx_shadow_raven').setDepth(45).setFlipX(h.vx < 0);
        this.sweepers.push({ kind: 'raven', sprite, vx: h.vx, dmg: h.dmg, lifeMs: 3600, didHit: false });
        break;
      }
      case 'mortar': {
        const sprite = add.image(h.x, h.y, 'fx_mortar_orb').setDepth(45);
        this.mortars.push({ sprite, vx: h.vx, vy: h.vy, dmg: h.dmg, gy: h.gy, lavaDmg: h.lavaDmg });
        break;
      }
      case 'trap': {
        const sprite = add.image(h.x, h.gy - 8, 'fx_feather_hazard').setDepth(26);
        this.traps.push({ sprite, gy: h.gy, dmg: h.dmg, lifeMs: 4000, tickMs: 250 });
        break;
      }
    }
  }

  public setTether(bossId: string, to: string | null): void {
    this.tether = to ? { bossId, to } : null;
    if (!this.tether) this.tetherGfx.clear();
  }

  public setTribute(on: boolean, x: number, groundY: number): void {
    this.tributeRune?.destroy();
    this.tributeRune = null;
    if (!on) {
      this.dimOverlay?.setVisible(false);
      return;
    }
    this.dimOverlay ??= this.scene.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x160726, 0.48)
      .setScrollFactor(0)
      .setDepth(38);
    this.dimOverlay.setVisible(true);
    this.tributeRune = this.scene.add.image(x, groundY - 8, 'fx_tribute_rune').setDepth(41);
  }

  private canHit(player: PlayableHero): boolean {
    return !player.isDead && !player.isPhasingThroughEnemies();
  }

  public update(dtMs: number): void {
    const dt = dtMs / 1000;
    const player = this.deps.getPlayer();
    const vulnerable = this.canHit(player);
    const g = this.telegraphs;
    g.clear();

    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      const spike = p.kind === 'spike';
      if (p.warnMs > 0) {
        p.warnMs -= dtMs;
        if (spike) {
          g.fillStyle(0x45e8c8, 0.36);
          g.fillEllipse(p.x, p.gy - 3, 38, 10);
          g.lineStyle(2, 0xa6ffec, 0.9);
          g.strokeEllipse(p.x, p.gy - 3, 38, 10);
        } else {
          g.lineStyle(2, 0xd9a8ff, 0.55);
          g.lineBetween(p.x, p.gy - 180, p.x, p.gy - 4);
          g.fillStyle(0xb47dff, 0.35);
          g.fillEllipse(p.x, p.gy - 4, 42, 12);
          g.lineStyle(2, 0xffd25a, 0.9);
          g.strokeEllipse(p.x, p.gy - 4, 42, 12);
        }
        if (p.warnMs <= 0) {
          if (spike) {
            p.sprite = this.scene.add.image(p.x, p.gy - 26, 'fx_grave_spike').setDepth(43);
            this.vfx.spawnBurst(p.x, p.gy - 8, 0x45e8c8, 8, 24);
          } else {
            p.sprite = this.scene.add.image(p.x, p.gy - 90, 'fx_curse_pillar').setDepth(46);
            audioSystem.playHit(true);
          }
        }
        continue;
      }

      p.activeMs -= dtMs;
      const reach = spike ? 22 : 24;
      const top = spike ? p.gy - 48 : p.gy - 170;
      if (!p.didHit && vulnerable && Math.abs(player.x - p.x) <= reach && player.y + 56 >= top) {
        p.didHit = true;
        player.takeDamage(p.dmg, p.x, 'hazard');
      }
      if (p.activeMs <= 0) {
        p.sprite?.destroy();
        this.pillars.splice(i, 1);
      }
    }

    for (let i = this.sweepers.length - 1; i >= 0; i--) {
      const s = this.sweepers[i];
      s.lifeMs -= dtMs;
      s.sprite.x += s.vx * dt;
      const touching =
        s.kind === 'wave'
          ? Math.abs(player.x - s.sprite.x) <= 22 && Math.abs(player.y - s.sprite.y) <= 58
          : Phaser.Math.Distance.Between(s.sprite.x, s.sprite.y, player.x, player.y) <= 30;
      if (!s.didHit && vulnerable && touching) {
        s.didHit = true;
        player.takeDamage(s.dmg, s.sprite.x, 'projectile');
      }
      if (s.lifeMs <= 0) {
        s.sprite.destroy();
        this.sweepers.splice(i, 1);
      }
    }

    for (let i = this.mortars.length - 1; i >= 0; i--) {
      const m = this.mortars[i];
      m.vy += 880 * dt;
      m.sprite.x += m.vx * dt;
      m.sprite.y += m.vy * dt;
      m.sprite.angle += dt * 320;
      if (vulnerable && Phaser.Math.Distance.Between(m.sprite.x, m.sprite.y, player.x, player.y) <= 28) {
        player.takeDamage(m.dmg, m.sprite.x, 'projectile');
      }
      if (m.sprite.y >= m.gy - 6) {
        this.deps.spawnLavaPool(m.sprite.x, m.gy, m.lavaDmg, 3200);
        this.vfx.spawnBurst(m.sprite.x, m.gy - 8, 0xff6a1a, 10, 26);
        m.sprite.destroy();
        this.mortars.splice(i, 1);
      }
    }

    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i];
      t.lifeMs -= dtMs;
      t.tickMs -= dtMs;
      if (t.tickMs <= 0 && vulnerable && Math.abs(player.x - t.sprite.x) <= 26 && Math.abs(player.y + 56 - t.gy) <= 22) {
        t.tickMs = 600;
        player.takeDamage(t.dmg, t.sprite.x, 'hazard');
      }
      if (t.lifeMs <= 0) {
        t.sprite.destroy();
        this.traps.splice(i, 1);
      }
    }

    this.updateTether(dt, player);
  }

  private updateTether(dt: number, player: PlayableHero): void {
    this.tetherGfx.clear();
    if (!this.tether) return;
    const boss = this.deps.getEnemy(this.tether.bossId);
    const target = this.deps.getHero(this.tether.to);
    if (!boss || !target) return;

    this.tetherGfx.lineStyle(4, 0x45e8c8, 0.9);
    this.tetherGfx.lineBetween(boss.x + (boss.facingRight ? -26 : 26), boss.y + 6, target.x, target.y);

    // The tethered hero is dragged towards the boss until they dash out of range.
    if (this.deps.isLocalPlayer(this.tether.to) && !player.isDead) {
      const body = player.body as Phaser.Physics.Arcade.Body;
      body.velocity.x += Math.sign(boss.x - player.x) * dt * 185;
    }
  }

  /** Removes everything: the fight ended, was reset, or the scene is shutting down. */
  public clear(): void {
    for (const p of this.pillars) p.sprite?.destroy();
    for (const s of this.sweepers) s.sprite.destroy();
    for (const m of this.mortars) m.sprite.destroy();
    for (const t of this.traps) t.sprite.destroy();
    this.pillars = [];
    this.sweepers = [];
    this.mortars = [];
    this.traps = [];
    this.telegraphs.clear();
    this.setTether('', null);
    this.setTribute(false, 0, 0);
  }
}
