import Phaser from 'phaser';
import { COLORS } from '../config/gameConfig';

interface ActiveFxEntry {
  obj: Phaser.GameObjects.GameObject & {
    x?: number;
    y?: number;
    alpha?: number;
    scaleX?: number;
    scaleY?: number;
    angle?: number;
    destroy: () => void;
    active: boolean;
  };
  elapsedMs: number;
  durationMs: number;
  startX: number;
  endX: number;
  startY: number;
  endY: number;
  startAlpha: number;
  endAlpha: number;
  startScaleX: number;
  endScaleX: number;
  startScaleY: number;
  endScaleY: number;
  startAngle: number;
  endAngle: number;
  ease: 'outCubic' | 'outQuad' | 'inCubic' | 'linear';
  followTarget?: { x: number; y: number };
}

function applyEase(t: number, mode: ActiveFxEntry['ease']): number {
  if (mode === 'outCubic') return 1 - Math.pow(1 - t, 3);
  if (mode === 'outQuad') return 1 - (1 - t) * (1 - t);
  if (mode === 'inCubic') return t * t * t;
  return t;
}

export class VFXSystem {
  private scene: Phaser.Scene;
  private hitstopMs = 0;
  private hitstopSuppressed = false;
  private physicsPausedForHitstop = false;
  private activeFx: ActiveFxEntry[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Runs `fn` with hitstop disabled, for effects caused by other co-op players. */
  public withoutHitstop(fn: () => void): void {
    this.hitstopSuppressed = true;
    try {
      fn();
    } finally {
      this.hitstopSuppressed = false;
    }
  }

  public triggerHitstop(durationMs: number): void {
    if (this.hitstopSuppressed) return;
    this.hitstopMs = Math.max(this.hitstopMs, durationMs);
    if (!this.physicsPausedForHitstop && this.scene.physics?.world) {
      this.scene.physics.world.pause();
      this.physicsPausedForHitstop = true;
    }
  }

  public update(deltaMs: number): boolean {
    // Always advance & clean up VFX even during hitstop so particles NEVER freeze on screen!
    for (let i = this.activeFx.length - 1; i >= 0; i--) {
      const fx = this.activeFx[i];
      if (!fx.obj.active) {
        this.activeFx.splice(i, 1);
        continue;
      }
      fx.elapsedMs += deltaMs;
      const rawT = Phaser.Math.Clamp(fx.elapsedMs / Math.max(1, fx.durationMs), 0, 1);
      const t = applyEase(rawT, fx.ease);

      const targetX = fx.followTarget ? fx.followTarget.x : fx.endX;
      const targetY = fx.followTarget ? fx.followTarget.y - 4 : fx.endY;

      if (typeof fx.obj.x === 'number') fx.obj.x = fx.startX + (targetX - fx.startX) * t;
      if (typeof fx.obj.y === 'number') fx.obj.y = fx.startY + (targetY - fx.startY) * t;
      if (typeof fx.obj.alpha === 'number') fx.obj.alpha = fx.startAlpha + (fx.endAlpha - fx.startAlpha) * t;
      if (typeof fx.obj.scaleX === 'number') fx.obj.scaleX = fx.startScaleX + (fx.endScaleX - fx.startScaleX) * t;
      if (typeof fx.obj.scaleY === 'number') fx.obj.scaleY = fx.startScaleY + (fx.endScaleY - fx.startScaleY) * t;
      if (typeof fx.obj.angle === 'number') fx.obj.angle = fx.startAngle + (fx.endAngle - fx.startAngle) * t;

      if (rawT >= 1) {
        fx.obj.destroy();
        this.activeFx.splice(i, 1);
      }
    }

    if (this.hitstopMs > 0) {
      this.hitstopMs -= deltaMs;
      if (this.hitstopMs <= 0) {
        this.hitstopMs = 0;
        if (this.physicsPausedForHitstop && this.scene.physics?.world) {
          this.scene.physics.world.resume();
          this.physicsPausedForHitstop = false;
        }
      }
      return true;
    }
    return false;
  }

  public cameraShake(_intensity = 0.005, _durationMs = 95): void {
    // Disabled per user feedback (jarring camera shake feels bad)
  }

  private pushFx(entry: ActiveFxEntry): void {
    // Hard cap safety so particle spam can never hurt frame rate
    if (this.activeFx.length > 260) {
      const oldest = this.activeFx.shift();
      if (oldest?.obj.active) oldest.obj.destroy();
    }
    this.activeFx.push(entry);
  }

  public spawnDamageNumber(
    x: number,
    y: number,
    amount: number,
    kind: 'damage' | 'crit' | 'heal' | 'playerHurt' = 'damage'
  ): void {
    const tintMap = {
      damage: 0xffffff,
      crit: 0xe6fff0,
      heal: 0x6eff98,
      playerHurt: 0xff6b7f
    };
    const prefix = kind === 'heal' || kind === 'crit' ? '+' : kind === 'playerHurt' ? '-' : '';
    const sx = Math.round(x + Phaser.Math.Between(-6, 6));
    const sy = Math.round(y - 16);
    const sc = kind === 'crit' ? 1.5 : 1.25;
    const text = this.scene.add
      .bitmapText(sx, sy, 'pixel_font', `${prefix}${Math.round(amount)}`)
      .setOrigin(0.5)
      .setScale(sc)
      .setTint(tintMap[kind])
      .setDepth(95);

    this.pushFx({
      obj: text,
      elapsedMs: 0,
      durationMs: 520,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy - (kind === 'crit' ? 26 : 18),
      startAlpha: 1,
      endAlpha: 0,
      startScaleX: sc,
      endScaleX: sc,
      startScaleY: sc,
      endScaleY: sc,
      startAngle: 0,
      endAngle: 0,
      ease: 'outCubic'
    });
  }

  public spawnFloatingText(x: number, y: number, message: string, tint = 0x85ffac): void {
    const sx = Math.round(x);
    const sy = Math.round(y);
    const text = this.scene.add
      .bitmapText(sx, sy, 'pixel_font', message.toUpperCase())
      .setOrigin(0.5)
      .setTint(tint)
      .setDepth(96);

    this.pushFx({
      obj: text,
      elapsedMs: 0,
      durationMs: 820,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy - 22,
      startAlpha: 1,
      endAlpha: 0,
      startScaleX: 1,
      endScaleX: 1,
      startScaleY: 1,
      endScaleY: 1,
      startAngle: 0,
      endAngle: 0,
      ease: 'outQuad'
    });
  }

  public spawnSlashArc(
    x: number,
    y: number,
    facingRight: boolean,
    comboStep: number,
    empowered: boolean
  ): void {
    const sx = Math.round(x + (facingRight ? 28 : -28));
    const sy = Math.round(y - 4);
    const baseScale = empowered ? 1.18 : comboStep === 2 ? 1.1 : 1.0;
    const slash = this.scene.add
      .image(sx, sy, 'fx_slash_arc')
      .setDepth(45)
      .setFlipX(!facingRight)
      .setFlipY(comboStep === 1)
      .setScale(baseScale)
      .setAlpha(0.96);

    const startAngle = facingRight ? -20 : 20;
    const endAngle = facingRight ? 14 : -14;
    const a0 = comboStep === 1 ? endAngle : startAngle;
    const a1 = comboStep === 1 ? startAngle : endAngle;
    slash.setAngle(a0);

    this.pushFx({
      obj: slash,
      elapsedMs: 0,
      durationMs: 210,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: 0.96,
      endAlpha: 0,
      startScaleX: baseScale,
      endScaleX: baseScale * 1.15,
      startScaleY: baseScale,
      endScaleY: baseScale,
      startAngle: a0,
      endAngle: a1,
      ease: 'outQuad'
    });
  }

  public spawnSweepSmear(x: number, y: number, facingRight: boolean): void {
    const sx = Math.round(x);
    const sy = Math.round(y);
    if (this.scene.anims.exists('fx_sweep_smear_anim')) {
      const anim = this.scene.add
        .sprite(sx, sy, 'fx_sweep_smear_sheet', 0)
        .setDepth(45)
        .setFlipX(!facingRight)
        .setScale(1.15);
      anim.play('fx_sweep_smear_anim');
      anim.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => anim.destroy());
      return;
    }
    const smear = this.scene.add
      .image(sx, sy, 'fx_sweep_smear')
      .setDepth(45)
      .setFlipX(!facingRight)
      .setAlpha(0.95);

    this.pushFx({
      obj: smear,
      elapsedMs: 0,
      durationMs: 190,
      startX: sx,
      endX: sx + (facingRight ? 26 : -26),
      startY: sy,
      endY: sy,
      startAlpha: 0.95,
      endAlpha: 0,
      startScaleX: 1,
      endScaleX: 1,
      startScaleY: 1,
      endScaleY: 1,
      startAngle: 0,
      endAngle: 0,
      ease: 'outQuad'
    });
  }

  public spawnAfterimage(source: Phaser.GameObjects.Sprite, tint: number = COLORS.felGreen, alpha = 0.58): void {
    const sx = Math.round(source.x);
    const sy = Math.round(source.y);
    const ghost = this.scene.add
      .sprite(sx, sy, source.texture.key, source.frame.name)
      .setScale(source.scaleX, source.scaleY)
      .setFlipX(source.flipX)
      .setDepth(source.depth - 1)
      .setTint(tint)
      .setAlpha(alpha);

    this.pushFx({
      obj: ghost,
      elapsedMs: 0,
      durationMs: 195,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: alpha,
      endAlpha: 0,
      startScaleX: source.scaleX,
      endScaleX: source.scaleX,
      startScaleY: source.scaleY,
      endScaleY: source.scaleY,
      startAngle: 0,
      endAngle: 0,
      ease: 'outQuad'
    });
  }

  public spawnBurst(
    x: number,
    y: number,
    color: number = COLORS.felGreen,
    count = 8,
    radius = 24
  ): void {
    const sx = Math.round(x);
    const sy = Math.round(y);
    for (let i = 0; i < count; i++) {
      const p = this.scene.add
        .image(sx, sy, 'fx_particle')
        .setDepth(55)
        .setTint(color)
        .setAlpha(0.95);

      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.FloatBetween(radius * 0.35, radius);
      this.pushFx({
        obj: p,
        elapsedMs: 0,
        durationMs: Phaser.Math.Between(180, 320),
        startX: sx,
        endX: Math.round(sx + Math.cos(angle) * dist),
        startY: sy,
        endY: Math.round(sy + Math.sin(angle) * dist - 4),
        startAlpha: 0.95,
        endAlpha: 0,
        startScaleX: 1,
        endScaleX: 1,
        startScaleY: 1,
        endScaleY: 1,
        startAngle: 0,
        endAngle: 0,
        ease: 'outCubic'
      });
    }
  }

  public spawnShockwave(x: number, y: number, color: number = COLORS.amber, scale = 1): void {
    const sx = Math.round(x);
    const sy = Math.round(y);
    if (this.scene.anims.exists('fx_shockwave_anim')) {
      const anim = this.scene.add
        .sprite(sx, sy, 'fx_shockwave_sheet', 0)
        .setDepth(44)
        .setTint(color)
        .setScale(scale * 0.92);
      anim.play('fx_shockwave_anim');
      anim.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => anim.destroy());
      return;
    }
    const wave = this.scene.add
      .image(sx, sy, 'fx_shockwave')
      .setDepth(44)
      .setTint(color)
      .setScale(0.45 * scale, 0.65 * scale)
      .setAlpha(0.95);

    this.pushFx({
      obj: wave,
      elapsedMs: 0,
      durationMs: 240,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: 0.95,
      endAlpha: 0,
      startScaleX: 0.45 * scale,
      endScaleX: 1.35 * scale,
      startScaleY: 0.65 * scale,
      endScaleY: 0.9 * scale,
      startAngle: 0,
      endAngle: 0,
      ease: 'outQuad'
    });
  }

  public spawnLifeStealOrb(fromX: number, fromY: number, target: { x: number; y: number }): void {
    const sx = Math.round(fromX);
    const sy = Math.round(fromY);
    const orb = this.scene.add
      .image(sx, sy, 'fx_particle')
      .setDepth(60)
      .setTint(0x6eff98);

    this.pushFx({
      obj: orb,
      elapsedMs: 0,
      durationMs: 220,
      startX: sx,
      endX: target.x,
      startY: sy,
      endY: target.y - 4,
      startAlpha: 1,
      endAlpha: 0.15,
      startScaleX: 1,
      endScaleX: 1,
      startScaleY: 1,
      endScaleY: 1,
      startAngle: 0,
      endAngle: 0,
      ease: 'inCubic',
      followTarget: target
    });
  }

  public spawnConeBlast(x: number, y: number, facingRight: boolean): void {
    const sx = Math.round(x);
    const sy = Math.round(y);
    if (this.scene.anims.exists('fx_cone_cold_anim')) {
      const anim = this.scene.add
        .sprite(sx, sy, 'fx_cone_cold_sheet', 0)
        .setDepth(46)
        .setFlipX(!facingRight)
        .setScale(1.35);
      anim.play('fx_cone_cold_anim');
      anim.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => anim.destroy());
      return;
    }
    const cone = this.scene.add
      .image(sx, sy, 'fx_cone_cold')
      .setDepth(46)
      .setFlipX(!facingRight)
      .setAlpha(0.95)
      .setScale(1.1, 1.05);

    this.pushFx({
      obj: cone,
      elapsedMs: 0,
      durationMs: 280,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: 0.95,
      endAlpha: 0,
      startScaleX: 1.1,
      endScaleX: 2.15,
      startScaleY: 1.05,
      endScaleY: 1.9,
      startAngle: 0,
      endAngle: 0,
      ease: 'outQuad'
    });
  }

  public spawnLaserBeam(x: number, topY: number, bottomY: number, color = 0xffae33): void {
    const sx = Math.round(x);
    const beamH = Math.max(40, bottomY - topY);
    const cy = Math.round((topY + bottomY) / 2);
    const beam = this.scene.add.rectangle(sx, cy, 10, beamH, color, 0.78).setDepth(53);

    this.pushFx({
      obj: beam,
      elapsedMs: 0,
      durationMs: 220,
      startX: sx,
      endX: sx,
      startY: cy,
      endY: cy,
      startAlpha: 0.78,
      endAlpha: 0,
      startScaleX: 1,
      endScaleX: 2.4,
      startScaleY: 1,
      endScaleY: 1,
      startAngle: 0,
      endAngle: 0,
      ease: 'outQuad'
    });
  }

  public spawnDirectionalSparks(
    x: number,
    y: number,
    dirX: number,
    color = 0xffe49c,
    count = 6
  ): void {
    const sx = Math.round(x);
    const sy = Math.round(y);
    const baseAngle = dirX >= 0 ? 0 : Math.PI;
    const spread = (38 * Math.PI) / 180;
    for (let i = 0; i < count; i++) {
      const p = this.scene.add
        .image(sx, sy, 'fx_particle')
        .setDepth(56)
        .setTint(color)
        .setAlpha(1);
      const angle = baseAngle + Phaser.Math.FloatBetween(-spread, spread);
      const dist = Phaser.Math.FloatBetween(18, 46);
      this.pushFx({
        obj: p,
        elapsedMs: 0,
        durationMs: Phaser.Math.Between(150, 250),
        startX: sx,
        endX: Math.round(sx + Math.cos(angle) * dist),
        startY: sy,
        endY: Math.round(sy + Math.sin(angle) * dist),
        startAlpha: 1,
        endAlpha: 0,
        startScaleX: 1.1,
        endScaleX: 0.5,
        startScaleY: 1.1,
        endScaleY: 0.5,
        startAngle: 0,
        endAngle: 0,
        ease: 'outCubic'
      });
    }
  }

  /** Crisp 4-point attack telegraph glint (Dead Cells / Hollow Knight style, zero tweens / shake). */
  public spawnAttackGlint(x: number, y: number, color = 0xffe47a): void {
    const sx = Math.round(x);
    const sy = Math.round(y);
    const hBar = this.scene.add.rectangle(sx, sy, 22, 3, color, 1).setDepth(62);
    const vBar = this.scene.add.rectangle(sx, sy, 3, 22, color, 1).setDepth(62);
    const core = this.scene.add.image(sx, sy, 'fx_particle').setTint(0xffffff).setDepth(63).setScale(1.3);

    this.pushFx({
      obj: hBar,
      elapsedMs: 0,
      durationMs: 190,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: 1,
      endAlpha: 0,
      startScaleX: 0.45,
      endScaleX: 1.6,
      startScaleY: 1.1,
      endScaleY: 0.25,
      startAngle: 0,
      endAngle: 0,
      ease: 'outQuad'
    });
    this.pushFx({
      obj: vBar,
      elapsedMs: 0,
      durationMs: 190,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: 1,
      endAlpha: 0,
      startScaleX: 1.1,
      endScaleX: 0.25,
      startScaleY: 0.45,
      endScaleY: 1.6,
      startAngle: 0,
      endAngle: 0,
      ease: 'outQuad'
    });
    this.pushFx({
      obj: core,
      elapsedMs: 0,
      durationMs: 180,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: 1,
      endAlpha: 0,
      startScaleX: 1.4,
      endScaleX: 0.3,
      startScaleY: 1.4,
      endScaleY: 0.3,
      startAngle: 0,
      endAngle: 45,
      ease: 'outCubic'
    });
  }

  /** Crisp expanding diamond impact ring for crits, lethal blows, and boss phase shifts (zero tweens / shake). */
  public spawnImpactRing(x: number, y: number, color = 0xffe47a, scale = 1): void {
    const sx = Math.round(x);
    const sy = Math.round(y);
    const outer = this.scene.add
      .rectangle(sx, sy, 22, 22, 0x000000, 0)
      .setStrokeStyle(2, color, 1)
      .setAngle(45)
      .setDepth(61);
    const inner = this.scene.add
      .rectangle(sx, sy, 14, 14, 0x000000, 0)
      .setStrokeStyle(1, 0xffffff, 0.95)
      .setAngle(45)
      .setDepth(62);

    this.pushFx({
      obj: outer,
      elapsedMs: 0,
      durationMs: 210,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: 1,
      endAlpha: 0,
      startScaleX: 0.55 * scale,
      endScaleX: 2.35 * scale,
      startScaleY: 0.55 * scale,
      endScaleY: 2.35 * scale,
      startAngle: 45,
      endAngle: 45,
      ease: 'outCubic'
    });
    this.pushFx({
      obj: inner,
      elapsedMs: 0,
      durationMs: 170,
      startX: sx,
      endX: sx,
      startY: sy,
      endY: sy,
      startAlpha: 0.95,
      endAlpha: 0,
      startScaleX: 0.45 * scale,
      endScaleX: 1.75 * scale,
      startScaleY: 0.45 * scale,
      endScaleY: 1.75 * scale,
      startAngle: 45,
      endAngle: 45,
      ease: 'outQuad'
    });
  }
}
