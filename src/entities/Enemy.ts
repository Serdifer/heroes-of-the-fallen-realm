import Phaser from 'phaser';
import { COLORS } from '../config/gameConfig';
import { BOSS_SPECS } from '../config/bosses';
import type { LevelDefinition } from '../config/levels';
import {
  ARCHETYPE_TINTS,
  buildEnemyStats,
  resolveArchetype,
  resolveBossVariant,
  resolveIncomingDamage,
  resolveScale,
  type EnemyStats
} from '../sim/enemySim';
import {
  AI_STATES,
  FLAG_CHARGING,
  FLAG_CHILLED,
  FLAG_DORMANT,
  FLAG_FACING_RIGHT,
  FLAG_PHASE2,
  FLAG_STUNNED,
  type AIState,
  type EnemyDef,
  type EnemySnap,
  type SimCommand,
  type SnapAux
} from '../sim/protocol';
import { resolveRig, type Rig } from '../sim/rigs';
import { audioSystem } from '../systems/AudioSystem';
import type { VFXSystem } from '../systems/VFXSystem';
import type { BossHudInfo, BossVariant, EnemyArchetype, EnemyType } from '../types/game';

const CHILL_TINT = 0x72e4ff;
/** Positions from the server arrive ~15 times a second; ease towards them instead of jumping. */
const SMOOTHING_PER_MS = 0.02;
const TELEPORT_DISTANCE = 150;
/** After a local hit, ignore older snapshots that would briefly show the health going back up. */
const HP_PREDICTION_HOLD_MS = 400;

/**
 * What a hero sees of an enemy. All decisions (movement, attacks, health) are made by the
 * simulation; this class draws the latest snapshot, plays the matching animation and effects,
 * and forwards what heroes do to it (hits, stuns, slows) back to the simulation.
 */
export class Enemy extends Phaser.GameObjects.Sprite {
  public readonly netId: string;
  public readonly enemyType: EnemyType;
  public readonly archetype: EnemyArchetype;
  public readonly stats: EnemyStats;
  public readonly isBoss: boolean;
  public readonly bossVariant: BossVariant | null;
  public readonly isMinion: boolean;
  public hp: number;
  public maxHp: number;
  public isDead = false;

  private rig: Rig;
  private vfx: VFXSystem;
  private send: (command: SimCommand) => void;
  private groundY: number;

  private targetX: number;
  private targetY: number;
  private aiState: AIState = 'patrol';
  private flags = 0;
  private aux: SnapAux | undefined;
  private hasSnapshot = false;

  private hitFlashMs = 0;
  private hpHoldMs = 0;
  private auraTimerMs = 0;
  private chillSparkTimerMs = 0;
  private afterimageMs = 0;
  private hpTrailRatio = 1;

  private hpBarBg: Phaser.GameObjects.Rectangle;
  private hpBarTrail: Phaser.GameObjects.Rectangle;
  private hpBarFill: Phaser.GameObjects.Rectangle;
  private telegraphText: Phaser.GameObjects.BitmapText;
  private telegraphGraphic: Phaser.GameObjects.Graphics | null = null;
  private stunStars: Phaser.GameObjects.Image[];

  constructor(
    scene: Phaser.Scene,
    def: EnemyDef,
    level: LevelDefinition,
    vfx: VFXSystem,
    send: (command: SimCommand) => void
  ) {
    const archetype = resolveArchetype(def);
    const bossVariant = resolveBossVariant(def);
    const rig = resolveRig(def.type, archetype, bossVariant);
    const scale = resolveScale(def);
    const y = def.type === 'wisp' ? def.y : def.y - rig.footOffset * scale;

    super(scene, def.x, y, rig.texKey, 0);

    this.netId = def.id;
    this.rig = rig;
    this.enemyType = def.type;
    this.archetype = archetype;
    this.bossVariant = bossVariant;
    this.isBoss = bossVariant !== null;
    this.isMinion = Boolean(def.minion);
    this.stats = buildEnemyStats(def, level);
    this.maxHp = this.stats.maxHp;
    this.hp = this.stats.maxHp;
    this.vfx = vfx;
    this.send = send;
    this.groundY = def.y;
    this.targetX = def.x;
    this.targetY = y;
    // Arena bosses sleep until the fight starts; the first snapshot confirms it.
    if (this.isBoss && level.bossArena) this.flags = FLAG_DORMANT;

    scene.add.existing(this);
    this.setDepth(this.isBoss ? 32 : 30);
    this.setScale(scale);
    this.applyRestTint();
    this.play(rig.walkAnim);

    const barW = def.type === 'sentinel' ? 46 : 32;
    this.hpBarBg = scene.add.rectangle(def.x, y - 46, barW + 2, 6, 0x0b0f17, 0.9).setDepth(50).setVisible(false);
    this.hpBarTrail = scene.add
      .rectangle(def.x - barW / 2, y - 46, barW, 4, 0xffe49c, 0.9)
      .setOrigin(0, 0.5)
      .setDepth(50.5)
      .setVisible(false);
    this.hpBarFill = scene.add
      .rectangle(def.x - barW / 2, y - 46, barW, 4, this.stats.accentColor, 1)
      .setOrigin(0, 0.5)
      .setDepth(51)
      .setVisible(false);

    this.telegraphText = scene.add
      .bitmapText(def.x, y - 48, 'pixel_font', '!')
      .setOrigin(0.5)
      .setScale(this.isBoss ? 2.1 : 1.6)
      .setTint(this.isBoss ? this.stats.accentColor : 0xffe066)
      .setDepth(60)
      .setVisible(false);

    if (this.isBoss || archetype === 'infernal_knight') {
      this.telegraphGraphic = scene.add.graphics().setDepth(28);
    }

    this.stunStars = [0, 1, 2].map(() =>
      scene.add
        .image(def.x, y - 38, 'fx_particle')
        .setDepth(56)
        .setTint(0xffe066)
        .setScale(this.isBoss ? 1.35 : 1.15)
        .setVisible(false)
    );
  }

  // ---- State read by heroes and the scene ------------------------------------------------------

  private has(flag: number): boolean {
    return (this.flags & flag) !== 0;
  }

  public get facingRight(): boolean {
    return this.has(FLAG_FACING_RIGHT);
  }

  public isChilled(): boolean {
    return this.has(FLAG_CHILLED);
  }

  public isStunned(): boolean {
    return this.has(FLAG_STUNNED);
  }

  public isBossDormant(): boolean {
    return this.has(FLAG_DORMANT);
  }

  public getBossHudInfo(): BossHudInfo | null {
    if (!this.bossVariant || this.isDead || !this.active || this.isBossDormant()) return null;
    const spec = BOSS_SPECS[this.bossVariant];
    const phase2 = this.has(FLAG_PHASE2);
    return {
      name: spec.name,
      title: spec.title,
      hp: this.hp,
      maxHp: this.maxHp,
      phase: phase2 ? 2 : 1,
      accentColor: phase2 ? spec.phase2AccentColor : spec.accentColor
    };
  }

  // ---- What heroes do to enemies ---------------------------------------------------------------

  /** Shows the hit immediately and reports it to the simulation, which owns the health. */
  public takeDamage(amount: number, knockbackX: number, knockbackY: number, isCrit = false, ignoreResist = false): boolean {
    if (this.isDead || this.isBossDormant()) return false;

    const { amount: finalAmount, tag } = resolveIncomingDamage(
      { isBoss: this.isBoss, archetype: this.archetype, stunned: this.isStunned(), facingRight: this.facingRight },
      amount,
      knockbackX
    );
    if (tag === 'shield') {
      this.vfx.spawnFloatingText(this.x, this.y - 54, 'SHIELDED', 0xc9a3ff);
      this.vfx.spawnBurst(this.x + (this.facingRight ? 26 : -26), this.y, 0xc9a3ff, 5, 18);
    } else if (tag === 'flank') {
      this.vfx.spawnFloatingText(this.x, this.y - 54, 'FLANK!', 0xffe066);
    }

    this.hp = Math.max(0, this.hp - finalAmount);
    this.hpHoldMs = HP_PREDICTION_HOLD_MS;
    this.flash();

    audioSystem.playHit(isCrit || this.enemyType === 'sentinel');
    this.vfx.spawnDamageNumber(this.x, this.y - (this.isBoss ? 38 : 22), finalAmount, isCrit ? 'crit' : 'damage');
    this.vfx.spawnBurst(this.x, this.y, isCrit ? COLORS.felBright : this.stats.accentColor, isCrit ? 9 : 6, 24);
    this.vfx.spawnDirectionalSparks(
      this.x,
      this.y - 6,
      knockbackX !== 0 ? Math.sign(knockbackX) : 1,
      isCrit ? 0xffe47a : 0xdff6ff,
      isCrit ? 9 : 5
    );
    if (isCrit || this.hp <= 0) {
      this.vfx.spawnImpactRing(
        this.x,
        this.y - 6,
        this.hp <= 0 ? 0xffffff : 0xffe47a,
        this.isBoss ? 1.55 : this.hp <= 0 ? 1.2 : 0.95
      );
    }
    this.updateHealthBar(true);

    // Last: in solo play the simulation answers synchronously and may destroy this sprite.
    this.send({ t: 'hit', id: this.netId, dmg: amount, kx: knockbackX, ky: knockbackY, crit: isCrit, ir: ignoreResist });
    return true;
  }

  /** Feedback for a hit landed by an ally. Health follows with the next snapshot. */
  public showRemoteHit(amount: number, isCrit: boolean): void {
    if (this.isDead) return;
    this.flash();
    this.vfx.spawnDamageNumber(this.x, this.y - (this.isBoss ? 38 : 22), Math.round(amount), isCrit ? 'crit' : 'damage');
    this.updateHealthBar(true);
  }

  public applyChill(durationMs: number): void {
    this.applySlow(durationMs, 'CHILLED', CHILL_TINT);
  }

  public applySlow(durationMs: number, label = 'SLOWED', tint = 0xffc85c): void {
    if (this.isDead || durationMs <= 0) return;
    this.flags |= FLAG_CHILLED;
    this.send({ t: 'slow', id: this.netId, ms: durationMs, label, tint });
  }

  public applyStun(durationMs: number): void {
    if (this.isDead || durationMs <= 0) return;
    this.flags |= FLAG_STUNNED;
    this.send({ t: 'stun', id: this.netId, ms: durationMs });
  }

  // ---- What the simulation tells the view -------------------------------------------------------

  public applySnapshot(snap: EnemySnap): void {
    if (this.isDead) return;
    this.targetX = snap[1];
    this.targetY = snap[2];
    // While a local hit is fresh, never let an older snapshot raise the health again.
    this.hp = this.hpHoldMs > 0 ? Math.min(this.hp, snap[3]) : snap[3];
    this.aiState = AI_STATES[snap[4]] ?? 'patrol';
    this.flags = snap[5];
    this.aux = snap[6];
    if (!this.hasSnapshot) {
      this.hasSnapshot = true;
      this.setPosition(this.targetX, this.targetY);
    }
  }

  /** Normal death: effects now, loot handled by the scene. */
  public die(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.hp = 0;
    const boss = this.isBoss;
    const heavy = this.enemyType === 'sentinel';

    if (!boss && this.archetype === 'frost_hopper') this.vfx.spawnBurst(this.x, this.y, 0x8ceeff, 14, 34);
    audioSystem.playEnemyDeath();
    this.vfx.spawnBurst(this.x, this.y, this.stats.accentColor, boss ? 34 : heavy ? 18 : 10, boss ? 68 : heavy ? 38 : 26);
    if (this.isChilled()) {
      this.vfx.spawnBurst(this.x, this.y, 0x9ef4ff, boss ? 22 : 14, boss ? 58 : 34);
      this.vfx.spawnBurst(this.x, this.y, 0x42c6ff, boss ? 14 : 8, 28);
      this.vfx.spawnShockwave(this.x, this.y + 14, 0x8ceeff, boss ? 1.8 : 1.15);
      this.vfx.spawnFloatingText(this.x, this.y - 24, 'SHATTER!', 0x9ef4ff);
    }
    if (heavy) {
      this.vfx.spawnShockwave(this.x, this.y + 22, this.stats.accentColor, boss ? 2.1 : 1.25);
      this.vfx.triggerHitstop(boss ? 72 : 46);
    }
    this.destroy();
  }

  /** Gone without a death scene: died before this client arrived, or dismissed after a wipe. */
  public removeSilently(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.destroy();
  }

  // ---- Drawing ---------------------------------------------------------------------------------

  private flash(): void {
    this.hitFlashMs = 115;
    this.setTintFill(0xffffff);
  }

  private applyRestTint(): void {
    if (this.isChilled()) {
      this.setTint(CHILL_TINT);
    } else if (this.isBoss) {
      // Boss art is drawn in full colour; only the enraged phase gets a wash.
      if (this.has(FLAG_PHASE2)) this.setTint(0xffc8c8);
      else this.clearTint();
    } else {
      const tint = ARCHETYPE_TINTS[this.archetype];
      if (tint !== undefined) this.setTint(tint);
      else this.clearTint();
    }
  }

  private pickAnimation(): string | null {
    if (this.isStunned() || this.aiState === 'hurt') return this.rig.hurtAnim;
    if (this.aiState === 'windup') return this.rig.windupAnim;
    if (this.aiState === 'attack') {
      if (this.has(FLAG_CHARGING)) return this.rig.walkAnim;
      // Leaping bosses hold the wind-up pose until they land.
      if (this.aux?.[0] === 'leap' && this.targetY < this.groundY - this.rig.footOffset * this.scaleY - 12) {
        return this.rig.windupAnim;
      }
      return this.rig.attackAnim;
    }
    // Keep the last attack frame while recovering.
    return this.aiState === 'recover' ? null : this.rig.walkAnim;
  }

  /** @param smooth ease towards the latest position (server simulation) instead of snapping (local) */
  public updateView(dtMs: number, nowMs: number, smooth: boolean): void {
    if (this.isDead || !this.active) return;

    const dormant = this.isBossDormant();
    this.setVisible(!dormant);
    if (dormant) {
      this.setPosition(this.targetX, this.targetY);
      this.hideOverlays();
      return;
    }

    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    if (!smooth || Math.abs(dx) > TELEPORT_DISTANCE || Math.abs(dy) > TELEPORT_DISTANCE) {
      this.setPosition(this.targetX, this.targetY);
    } else {
      const k = Math.min(1, dtMs * SMOOTHING_PER_MS);
      this.setPosition(this.x + dx * k, this.y + dy * k);
    }
    this.setFlipX(!this.facingRight);

    const anim = this.pickAnimation();
    if (anim) this.play(anim, true);

    this.hpHoldMs = Math.max(0, this.hpHoldMs - dtMs);
    if (this.hitFlashMs > 0) {
      this.hitFlashMs -= dtMs;
      if (this.hitFlashMs <= 0) this.applyRestTint();
    } else if (this.isStunned()) {
      this.setTint(Math.floor(nowMs / 110) % 2 === 0 ? 0xffe699 : 0xffffff);
    } else {
      this.applyRestTint();
    }

    this.updateAmbientEffects(dtMs);
    this.updateStunStars(nowMs);
    this.updateTelegraph(nowMs);
    this.updateHealthBar(false);
  }

  private updateAmbientEffects(dtMs: number): void {
    if (this.isChilled()) {
      this.chillSparkTimerMs -= dtMs;
      if (this.chillSparkTimerMs <= 0) {
        this.chillSparkTimerMs = 180;
        this.vfx.spawnBurst(this.x + Phaser.Math.Between(-16, 16), this.y + Phaser.Math.Between(-18, 16), 0x8ceeff, 1, 12);
      }
    }

    const hasAura = this.isBoss || ARCHETYPE_TINTS[this.archetype] !== undefined;
    if (hasAura) {
      this.auraTimerMs -= dtMs;
      if (this.auraTimerMs <= 0) {
        this.auraTimerMs = this.isBoss ? (this.has(FLAG_PHASE2) ? 120 : 240) : 340;
        const spread = this.isBoss ? 28 : 18;
        this.vfx.spawnBurst(
          this.x + Phaser.Math.Between(-spread, spread),
          this.y + Phaser.Math.Between(this.isBoss ? -36 : -20, this.isBoss ? 40 : 18),
          this.stats.accentColor,
          1,
          this.isBoss ? 20 : 12
        );
      }
    }

    const dashing =
      this.aiState === 'attack' && (this.has(FLAG_CHARGING) || (!this.isBoss && this.archetype === 'void_lancer'));
    if (dashing) {
      this.afterimageMs -= dtMs;
      if (this.afterimageMs <= 0) {
        this.afterimageMs = 46;
        const tint = this.isBoss ? this.stats.accentColor : this.archetype === 'void_lancer' ? 0x8cf0ff : 0xff5a36;
        this.vfx.spawnAfterimage(this, tint, 0.5);
      }
    }
  }

  private updateStunStars(nowMs: number): void {
    const stunned = this.isStunned();
    const headOffset = this.isBoss ? 124 : this.enemyType === 'sentinel' ? 46 : 24;
    const t = nowMs * 0.008;
    this.stunStars.forEach((star, i) => {
      star.setVisible(stunned);
      if (!stunned) return;
      const ang = t + (i * Math.PI * 2) / 3;
      star.setPosition(this.x + Math.cos(ang) * (this.isBoss ? 28 : 18), this.y - headOffset + Math.sin(ang) * 5);
    });
  }

  private updateTelegraph(nowMs: number): void {
    const windingUp = this.aiState === 'windup' && !this.isStunned();
    if (windingUp) {
      const headOffset = this.isBoss ? 134 : this.enemyType === 'sentinel' ? 54 : 32;
      const pulse = 1 + Math.sin(nowMs * 0.025) * 0.16;
      this.telegraphText
        .setVisible(true)
        .setPosition(Math.round(this.x), Math.round(this.y - headOffset))
        .setScale((this.isBoss ? 2.4 : 1.6) * pulse);
    } else {
      this.telegraphText.setVisible(false);
    }

    const g = this.telegraphGraphic;
    if (!g) return;
    g.clear();
    if (!windingUp) return;

    const color = this.stats.accentColor;
    const pulse = 0.45 + 0.35 * Math.abs(Math.sin(nowMs * 0.02));
    const yLine = this.groundY - 4;
    const move = this.aux?.[0];

    if (this.has(FLAG_CHARGING)) {
      const dir = this.isBoss ? (this.aux?.[1] ?? 1) : this.facingRight ? 1 : -1;
      const endX = this.x + dir * (this.isBoss ? 300 : 260);
      g.lineStyle(3, this.isBoss ? color : 0xff4d3b, pulse * 0.8);
      g.lineBetween(this.x, yLine, endX, yLine);
      for (let i = 1; i <= 3; i++) {
        const cx = this.x + ((endX - this.x) * i) / 4;
        const backX = cx - dir * 10;
        g.lineBetween(backX, yLine - 6, cx, yLine);
        g.lineBetween(backX, yLine + 6, cx, yLine);
      }
    } else if (move === 'leap' && this.aux) {
      const wide = this.bossVariant === 'infernal_behemoth';
      g.fillStyle(wide ? 0xff3b24 : color, pulse * 0.35);
      g.fillEllipse(this.aux[1], this.groundY - 3, wide ? 150 : 130, wide ? 20 : 18);
      g.lineStyle(2, wide ? 0xffae33 : color, pulse);
      g.strokeEllipse(this.aux[1], this.groundY - 3, wide ? 150 : 130, wide ? 20 : 18);
    } else if (move === 'blink' && this.aux) {
      g.fillStyle(0xb47dff, 0.45);
      g.fillEllipse(this.aux[1], this.aux[2] + 40, 64, 18);
    }
  }

  private hideOverlays(): void {
    this.hpBarBg.setVisible(false);
    this.hpBarTrail.setVisible(false);
    this.hpBarFill.setVisible(false);
    this.telegraphText.setVisible(false);
    this.telegraphGraphic?.clear();
    for (const s of this.stunStars) s.setVisible(false);
  }

  private updateHealthBar(forceShow: boolean): void {
    // Bosses use the dedicated top-centre bar in UIScene.
    if (this.isBoss) return;

    const offset = this.enemyType === 'sentinel' ? 50 : 28;
    const barW = this.enemyType === 'sentinel' ? 46 : 32;
    const ratio = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    this.hpTrailRatio = ratio >= this.hpTrailRatio ? ratio : Math.max(ratio, this.hpTrailRatio - 0.018);

    if (forceShow || this.hp < this.maxHp) {
      this.hpBarBg.setVisible(true);
      this.hpBarTrail.setVisible(true);
      this.hpBarFill.setVisible(true);
    }
    const bx = Math.round(this.x - barW / 2);
    const by = Math.round(this.y - offset);
    this.hpBarBg.setPosition(Math.round(this.x), by);
    this.hpBarTrail.setPosition(bx, by);
    this.hpBarTrail.width = Math.round(barW * this.hpTrailRatio);
    this.hpBarFill.setPosition(bx, by);
    this.hpBarFill.width = Math.round(barW * ratio);
  }

  public override destroy(fromScene?: boolean): void {
    if (this.hpBarBg?.scene) this.hpBarBg.destroy();
    if (this.hpBarTrail?.scene) this.hpBarTrail.destroy();
    if (this.hpBarFill?.scene) this.hpBarFill.destroy();
    if (this.telegraphText?.scene) this.telegraphText.destroy();
    if (this.telegraphGraphic?.scene) this.telegraphGraphic.destroy();
    for (const s of this.stunStars ?? []) {
      if (s?.scene) s.destroy();
    }
    super.destroy(fromScene);
  }
}
