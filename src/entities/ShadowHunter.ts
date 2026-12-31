import Phaser from 'phaser';
import { COLORS, HERO_DEMON_SCALE, HERO_NORMAL_SCALE } from '../config/gameConfig';
import { SHADOW_HUNTER_CONFIG } from '../config/shadowHunter';
import { getXpForLevel, TALENT_TIERS } from '../config/talents';
import { audioSystem } from '../systems/AudioSystem';
import { musicSystem } from '../systems/MusicSystem';
import type { VFXSystem } from '../systems/VFXSystem';
import type {
  AbilityCooldownState,
  PlayerCarryoverState,
  ShadowHunterConfig,
  TalentId,
  TalentTierDef,
  UltimateChoice
} from '../types/game';
import type { Enemy } from './Enemy';
import type { DamageKind, PlayableHero, PlayerInputState } from './Hero';

export type { DamageKind, PlayerInputState };

export class ShadowHunter extends Phaser.Physics.Arcade.Sprite implements PlayableHero {
  public readonly heroId = 'shadow_hunter' as const;
  public readonly heroName = 'THE SHADOW HUNTER';
  public readonly cfg: ShadowHunterConfig = SHADOW_HUNTER_CONFIG;

  public baseMaxHp: number;
  public maxHp: number;
  public hp: number;
  public level = 1;
  public xp = 0;
  public bonusDamage = 0;
  public ultimateChoice: UltimateChoice = 'none';
  public selectedTalents = new Set<TalentId>();
  public facingRight = true;
  public isDead = false;

  private vfx: VFXSystem;
  private getEnemies: () => Enemy[];
  private getFloorTopAt: (x: number, refBottomY: number) => number | null;

  private coyoteTimerMs = 0;
  private jumpBufferTimerMs = 0;
  private dropThroughTimerMs = 0;
  private demonAirJumpAvailable = false;
  private runSparkTimerMs = 0;

  private invulnTimerMs = 0;
  private hurtLockMs = 0;
  private nextAttackHand: 'right' | 'left' = 'right';
  private attackSwingCounter = 0;
  private attackAnimLockMs = 0;

  // Combat feel: 125ms input buffering & live hit-combo tracker
  private attackBufferMs = 0;
  private qBufferMs = 0;
  private wBufferMs = 0;
  private eBufferMs = 0;
  private comboCount = 0;
  private comboTimerMs = 0;
  private readonly comboMaxMs = 3200;

  private basicCooldownMs = 0;
  private qCooldownMs = 0;
  private wCooldownMs = 0;
  private eCooldownMs = 0;
  private rCooldownMs = 0;

  // Q — Dive
  private diveActiveMs = 0;
  private diveDurationMs = 0;
  private diveStartX = 0;
  private diveStartY = 0;
  private diveEndX = 0;
  private diveEndY = 0;
  private diveTargetEnemy: Enemy | null = null;
  private diveHitApplied = false;
  private diveLandFacingRight = true;

  // W — Sweeping Strike (+ Immolation Talent)
  private sweepActiveMs = 0;
  private sweepDir = 1;
  private sweepHitEnemies = new Set<Enemy>();
  private sweepBuffMs = 0;
  private immolationMs = 0;
  private immolationTickMs = 0;

  // E — Evasion
  private evasionActiveMs = 0;
  private evasionRing: Phaser.GameObjects.Sprite;

  // R Option 1 — Metamorphosis (Demon Form)
  private metaLeapMs = 0;
  private metaLeapStartX = 0;
  private metaLeapStartY = 0;
  private metaLeapEndX = 0;
  private metaLeapEndY = 0;
  private demonFormMs = 0;

  // R Option 2 — Nowhere to Hide (Instant "YOU ARE NOT PREPARED!" + 1.0s Target Selection -> Charge!)
  private huntTargetSelectMs = 0;
  private readonly huntTargetDurationMs = 1050;
  private huntChargeMs = 0;
  private huntTarget: Enemy | null = null;
  private huntDestX = 0;
  private huntDestY = 0;
  private huntReticle: Phaser.GameObjects.Image | null = null;
  private huntCandidateMarks: Phaser.GameObjects.Arc[] = [];
  private huntBarBg: Phaser.GameObjects.Rectangle | null = null;
  private huntBarFill: Phaser.GameObjects.Rectangle | null = null;
  private huntPromptText: Phaser.GameObjects.BitmapText | null = null;

  private afterimageTimerMs = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    vfx: VFXSystem,
    getEnemies: () => Enemy[],
    getFloorTopAt: (x: number, refBottomY: number) => number | null
  ) {
    super(scene, x, y, 'shadow_hunter', 0);
    this.vfx = vfx;
    this.getEnemies = getEnemies;
    this.getFloorTopAt = getFloorTopAt;
    this.baseMaxHp = this.cfg.maxHp;
    this.maxHp = this.cfg.maxHp;
    this.hp = this.cfg.maxHp;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(35);
    this.setScale(HERO_NORMAL_SCALE);
    this.applyBodySize(false);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setCollideWorldBounds(true);
    body.setMaxVelocity(1050, this.cfg.movement.maxFallSpeed);

    this.evasionRing = scene.add
      .sprite(x, y, scene.textures.exists('fx_evasion_ring_sheet') ? 'fx_evasion_ring_sheet' : 'fx_evasion_ring', 0)
      .setDepth(37)
      .setScale(1.18)
      .setAlpha(0);
    if (scene.anims.exists('fx_evasion_ring_anim')) {
      this.evasionRing.play('fx_evasion_ring_anim');
    }

    this.play('sh_idle');
  }

  public getCarryoverState(): PlayerCarryoverState {
    return {
      level: this.level,
      xp: this.xp,
      bonusDamage: this.bonusDamage,
      baseMaxHp: this.baseMaxHp,
      ultimateChoice: this.ultimateChoice,
      selectedTalents: Array.from(this.selectedTalents)
    };
  }

  public applyCarryoverState(state: PlayerCarryoverState): void {
    this.level = state.level;
    this.xp = state.xp;
    this.bonusDamage = state.bonusDamage;
    this.baseMaxHp = state.baseMaxHp;
    this.maxHp = state.baseMaxHp;
    this.hp = state.baseMaxHp;
    this.ultimateChoice = state.ultimateChoice;
    this.selectedTalents = new Set(state.selectedTalents);
  }

  private getHeroScale(): number {
    return this.demonFormMs > 0 ? HERO_DEMON_SCALE : HERO_NORMAL_SCALE;
  }

  private applyBodySize(demon: boolean): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (demon) {
      body.setSize(42, 84, false);
      body.setOffset(57, 49);
    } else {
      body.setSize(34, 72, false);
      body.setOffset(59, 43);
    }
  }

  private getFootOffsetFromCenter(): number {
    return this.demonFormMs > 0 ? 65 * HERO_DEMON_SCALE : 56 * HERO_NORMAL_SCALE;
  }

  private getBodyBottomFromSpriteY(spriteY: number): number {
    return spriteY + this.getFootOffsetFromCenter();
  }

  private getSpriteYForFloor(floorTopY: number): number {
    return floorTopY - this.getFootOffsetFromCenter();
  }

  public snapAboveSolidFloor(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (!body || !body.enable) return;
    const bottomY = this.getBodyBottomFromSpriteY(this.y);
    const floorTop = this.getFloorTopAt(this.x, bottomY);
    if (floorTop !== null && bottomY > floorTop && bottomY <= floorTop + 40) {
      const safeY = this.getSpriteYForFloor(floorTop);
      this.setY(safeY);
      body.updateFromGameObject();
      if (body.velocity.y > 0) body.setVelocityY(0);
    }
  }

  private resetBodyTransform(): void {
    this.scene.tweens.killTweensOf(this);
    this.setScale(this.getHeroScale());
    this.setAngle(0);
  }

  public registerCombatHit(): void {
    this.comboCount += 1;
    this.comboTimerMs = this.comboMaxMs;
  }

  public getComboCount(): number {
    return this.comboCount;
  }

  public getComboTimerRatio(): number {
    return this.comboCount > 0 ? Phaser.Math.Clamp(this.comboTimerMs / this.comboMaxMs, 0, 1) : 0;
  }

  public hasTalent(id: TalentId): boolean {
    return this.selectedTalents.has(id);
  }

  public getXpToNextLevel(): number {
    return getXpForLevel(this.level);
  }

  public getPendingTalentTier(): TalentTierDef | null {
    for (const tier of TALENT_TIERS) {
      if (this.level < tier.unlockLevel) continue;
      const alreadyPicked = tier.options.some((opt) => this.selectedTalents.has(opt.id));
      if (!alreadyPicked) return tier;
    }
    return null;
  }

  public ensureMinimumLevel(minLevel: number): void {
    if (this.level >= minLevel) return;
    while (this.level < minLevel) {
      this.level += 1;
      this.baseMaxHp += 18;
      this.maxHp += 18;
      this.bonusDamage += 3;
    }
    this.hp = this.maxHp;
  }

  public gainXp(amount: number): void {
    if (this.isDead || amount <= 0) return;
    this.xp += amount;
    let needed = this.getXpToNextLevel();
    while (this.xp >= needed) {
      this.xp -= needed;
      this.level += 1;
      this.baseMaxHp += 18;
      this.maxHp += 18;
      this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.35));
      this.bonusDamage += 3;

      audioSystem.playChime();
      this.vfx.spawnShockwave(this.x, this.y + 34, COLORS.gold, 1.45);
      this.vfx.spawnBurst(this.x, this.y - 6, COLORS.gold, 18, 44);
      this.vfx.spawnFloatingText(this.x, this.y - 54, `LEVEL ${this.level}!`, 0xffe47a);
      needed = this.getXpToNextLevel();
    }
  }

  public chooseTalent(id: TalentId): boolean {
    const pending = this.getPendingTalentTier();
    if (!pending) return false;
    const opt = pending.options.find((o) => o.id === id);
    if (!opt) return false;

    this.selectedTalents.add(id);
    if (id === 'ult_metamorphosis') {
      this.ultimateChoice = 'metamorphosis';
      this.rCooldownMs = 0;
    } else if (id === 'ult_nowhere_to_hide') {
      this.ultimateChoice = 'nowhere_to_hide';
      this.rCooldownMs = 0;
    }

    audioSystem.playChime();
    this.vfx.spawnBurst(this.x, this.y - 8, opt.accentColor, 16, 38);
    this.vfx.spawnFloatingText(this.x, this.y - 50, opt.name, opt.accentColor);
    return true;
  }

  public isDropThroughActive(): boolean {
    return this.dropThroughTimerMs > 0;
  }

  public isPhasingThroughEnemies(): boolean {
    return (
      this.diveActiveMs > 0 ||
      this.sweepActiveMs > 0 ||
      this.metaLeapMs > 0 ||
      this.huntTargetSelectMs > 0 ||
      this.huntChargeMs > 0 ||
      this.invulnTimerMs > 0
    );
  }

  public isDemonFormActive(): boolean {
    return this.demonFormMs > 0;
  }

  public getDemonFormRemainingMs(): number {
    return Math.max(0, this.demonFormMs);
  }

  public isEvasionActive(): boolean {
    return this.evasionActiveMs > 0;
  }

  public getEvasionRemainingMs(): number {
    return Math.max(0, this.evasionActiveMs);
  }

  public getSweepBuffRemainingMs(): number {
    return Math.max(0, this.sweepBuffMs);
  }

  public getImmolationRemainingMs(): number {
    return Math.max(0, this.immolationMs);
  }

  public getHuntTargetingMs(): number {
    return Math.max(0, this.huntTargetSelectMs);
  }

  public getDemonDurationMs(): number {
    return this.cfg.rAbility.durationMs;
  }

  public getPortraitKey(): string {
    return this.demonFormMs > 0 ? 'hud_portrait_demon' : 'hud_portrait_normal';
  }

  public getStatusBuffs(): string[] {
    const buffs: string[] = [];
    if (this.demonFormMs > 0) buffs.push(`DEMON ${(this.demonFormMs / 1000).toFixed(0)}S`);
    if (this.evasionActiveMs > 0) buffs.push(`EVADE ${(this.evasionActiveMs / 1000).toFixed(1)}S`);
    if (this.sweepBuffMs > 0) buffs.push('+35% DMG');
    if (this.immolationMs > 0) buffs.push('BURN');
    return buffs;
  }

  public getHeroResourceHud(): null {
    return null;
  }

  public heal(amount: number, showNumber = true): void {
    if (this.isDead || amount <= 0) return;
    const prev = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    const gained = this.hp - prev;
    if (gained > 0 && showNumber) {
      this.vfx.spawnDamageNumber(this.x, this.y - 24, gained, 'heal');
    }
  }

  public reduceAllCooldowns(amountMs: number): void {
    this.qCooldownMs = Math.max(0, this.qCooldownMs - amountMs);
    this.wCooldownMs = Math.max(0, this.wCooldownMs - amountMs);
    this.eCooldownMs = Math.max(0, this.eCooldownMs - amountMs);
    this.rCooldownMs = Math.max(0, this.rCooldownMs - amountMs);
  }

  public respawnAt(x: number, y: number): void {
    this.isDead = false;
    this.clearHuntVisuals();
    if (this.demonFormMs > 0) this.endDemonForm(false);
    this.resetBodyTransform();
    this.maxHp = this.baseMaxHp;
    this.hp = this.maxHp;
    this.setPosition(x, y);
    this.setVisible(true);
    this.setAlpha(1);
    this.clearTint();
    this.invulnTimerMs = 900;
    this.hurtLockMs = 0;
    this.attackAnimLockMs = 0;
    this.attackBufferMs = 0;
    this.qBufferMs = 0;
    this.wBufferMs = 0;
    this.eBufferMs = 0;
    this.comboCount = 0;
    this.comboTimerMs = 0;
    this.diveActiveMs = 0;
    this.sweepActiveMs = 0;
    this.metaLeapMs = 0;
    this.huntTargetSelectMs = 0;
    this.huntChargeMs = 0;
    this.evasionActiveMs = 0;
    this.sweepBuffMs = 0;
    this.immolationMs = 0;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setEnable(true);
    body.setAllowGravity(true);
    body.setVelocity(0, 0);
    this.snapAboveSolidFloor();
    this.vfx.spawnBurst(x, y, COLORS.felBright, 14, 28);
  }

  public takeDamage(amount: number, sourceX: number, kind: DamageKind = 'melee'): boolean {
    if (
      this.isDead ||
      this.invulnTimerMs > 0 ||
      this.diveActiveMs > 0 ||
      this.metaLeapMs > 0 ||
      this.huntTargetSelectMs > 0 ||
      this.huntChargeMs > 0
    ) {
      return false;
    }

    const canEvade =
      this.evasionActiveMs > 0 && (kind === 'melee' || (kind === 'projectile' && this.hasTalent('sixth_sense')));
    if (canEvade) {
      this.invulnTimerMs = 220;
      audioSystem.playEvade();
      this.vfx.spawnAfterimage(this, COLORS.felBright, 0.72);
      this.vfx.spawnBurst(this.x, this.y, COLORS.felGreen, 8, 22);
      this.vfx.spawnFloatingText(this.x, this.y - 36, 'EVADED', 0x85ffac);
      return false;
    }

    this.hp = Math.max(0, this.hp - amount);
    this.resetBodyTransform();
    this.invulnTimerMs = this.cfg.invulnerabilityMs;
    this.hurtLockMs = 155;
    this.attackAnimLockMs = 0;
    this.sweepActiveMs = 0;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(true);
    const knockDir = this.x >= sourceX ? 1 : -1;
    body.setVelocity(knockDir * 135, -135);

    audioSystem.playHurt();
    this.vfx.spawnDamageNumber(this.x, this.y - 26, amount, 'playerHurt');
    this.vfx.spawnBurst(this.x, this.y, COLORS.crimson, 8, 24);
    this.vfx.cameraShake(0.006, 110);
    this.vfx.triggerHitstop(34);
    this.playHeroAnim('hurt', true);

    if (this.hp <= 0) this.die();
    return true;
  }

  private die(): void {
    this.isDead = true;
    this.comboCount = 0;
    this.comboTimerMs = 0;
    this.evasionRing.setAlpha(0);
    this.clearHuntVisuals();
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.setEnable(false);
    this.setVisible(false);
    this.vfx.spawnBurst(this.x, this.y, COLORS.felGreen, 18, 36);
    audioSystem.playEnemyDeath();
  }

  public getAbilityStates(): AbilityCooldownState[] {
    const wTotalCd = this.hasTalent('unbound')
      ? Math.max(3000, this.cfg.wAbility.cooldownMs - 2000)
      : this.cfg.wAbility.cooldownMs;

    const ultLocked = this.ultimateChoice === 'none';
    const isHunt = this.ultimateChoice === 'nowhere_to_hide';

    return [
      {
        key: 'q',
        keyLabel: 'Q',
        shortName: this.cfg.qAbility.name,
        iconKey: 'icon_dive',
        remainingMs: Math.max(0, this.qCooldownMs),
        totalMs: this.cfg.qAbility.cooldownMs,
        active: this.diveActiveMs > 0
      },
      {
        key: 'w',
        keyLabel: 'W',
        shortName: this.cfg.wAbility.name,
        iconKey: 'icon_slash',
        remainingMs: Math.max(0, this.wCooldownMs),
        totalMs: wTotalCd,
        active: this.sweepActiveMs > 0 || this.sweepBuffMs > 0 || this.immolationMs > 0
      },
      {
        key: 'e',
        keyLabel: 'E',
        shortName: this.cfg.eAbility.name,
        iconKey: 'icon_evade',
        remainingMs: Math.max(0, this.eCooldownMs),
        totalMs: this.cfg.eAbility.cooldownMs,
        active: this.evasionActiveMs > 0
      },
      {
        key: 'r',
        keyLabel: 'R',
        shortName: ultLocked ? 'LVL 2' : isHunt ? 'HUNT' : 'DEMON',
        iconKey: isHunt ? 'icon_hunt' : 'icon_demon',
        remainingMs: Math.max(0, this.rCooldownMs),
        totalMs: this.cfg.rAbility.cooldownMs,
        active:
          this.demonFormMs > 0 ||
          this.metaLeapMs > 0 ||
          this.huntTargetSelectMs > 0 ||
          this.huntChargeMs > 0,
        locked: ultLocked
      }
    ];
  }

  public updateHero(dtMs: number, input: PlayerInputState): void {
    if (this.isDead) return;

    const dt = dtMs / 1000;
    const body = this.body as Phaser.Physics.Arcade.Body;

    this.basicCooldownMs = Math.max(0, this.basicCooldownMs - dtMs);
    this.qCooldownMs = Math.max(0, this.qCooldownMs - dtMs);
    this.wCooldownMs = Math.max(0, this.wCooldownMs - dtMs);
    this.eCooldownMs = Math.max(0, this.eCooldownMs - dtMs);
    this.rCooldownMs = Math.max(0, this.rCooldownMs - dtMs);

    this.invulnTimerMs = Math.max(0, this.invulnTimerMs - dtMs);
    this.hurtLockMs = Math.max(0, this.hurtLockMs - dtMs);
    this.attackAnimLockMs = Math.max(0, this.attackAnimLockMs - dtMs);
    this.dropThroughTimerMs = Math.max(0, this.dropThroughTimerMs - dtMs);
    this.sweepBuffMs = Math.max(0, this.sweepBuffMs - dtMs);

    // 125ms combat input buffers so inputs pressed right before cooldowns finish trigger cleanly
    if (input.attackJustPressed) this.attackBufferMs = 125;
    else this.attackBufferMs = Math.max(0, this.attackBufferMs - dtMs);
    if (input.qJustPressed) this.qBufferMs = 125;
    else this.qBufferMs = Math.max(0, this.qBufferMs - dtMs);
    if (input.wJustPressed) this.wBufferMs = 125;
    else this.wBufferMs = Math.max(0, this.wBufferMs - dtMs);
    if (input.eJustPressed) this.eBufferMs = 125;
    else this.eBufferMs = Math.max(0, this.eBufferMs - dtMs);

    // Hit-combo decay
    if (this.comboCount > 0) {
      this.comboTimerMs -= dtMs;
      if (this.comboTimerMs <= 0) {
        this.comboCount = 0;
        this.comboTimerMs = 0;
      }
    }

    if (this.immolationMs > 0) {
      this.immolationMs = Math.max(0, this.immolationMs - dtMs);
      this.immolationTickMs -= dtMs;
      if (Math.random() < 0.32) {
        this.vfx.spawnBurst(this.x + Phaser.Math.Between(-24, 24), this.y + Phaser.Math.Between(-18, 18), COLORS.felGreen, 1, 14);
      }
      if (this.immolationTickMs <= 0) {
        this.immolationTickMs = 500;
        for (const enemy of this.getEnemies()) {
          if (!enemy.active || enemy.isDead) continue;
          if (Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y) <= 88) {
            if (enemy.takeDamage(12, 0, 0, false)) {
              this.registerCombatHit();
            }
          }
        }
      }
    }

    if (this.evasionActiveMs > 0) {
      this.evasionActiveMs = Math.max(0, this.evasionActiveMs - dtMs);
      this.evasionRing.setPosition(Math.round(this.x), Math.round(this.y));
      this.evasionRing.angle += dtMs * 0.65;
      this.evasionRing.setAlpha(0.8);
    } else {
      this.evasionRing.setAlpha(0);
    }

    if (this.demonFormMs > 0) {
      this.demonFormMs = Math.max(0, this.demonFormMs - dtMs);
      if (Math.random() < 0.22) {
        this.vfx.spawnBurst(this.x + Phaser.Math.Between(-14, 14), this.y + Phaser.Math.Between(-12, 12), COLORS.felGreen, 1, 16);
      }
      if (this.demonFormMs <= 0) this.endDemonForm(true);
    }

    if (
      this.invulnTimerMs > 0 &&
      this.diveActiveMs <= 0 &&
      this.sweepActiveMs <= 0 &&
      this.metaLeapMs <= 0 &&
      this.huntTargetSelectMs <= 0 &&
      this.huntChargeMs <= 0
    ) {
      this.setAlpha(Math.floor(this.scene.time.now / 55) % 2 === 0 ? 0.45 : 1);
    } else {
      this.setAlpha(1);
    }

    const onGround = body.blocked.down;
    if (onGround) {
      this.coyoteTimerMs = this.cfg.movement.coyoteTimeMs;
      this.demonAirJumpAvailable = this.demonFormMs > 0;
    } else {
      this.coyoteTimerMs = Math.max(0, this.coyoteTimerMs - dtMs);
    }

    if (input.jumpJustPressed) {
      if (input.down && onGround) {
        this.dropThroughTimerMs = 220;
        body.setVelocityY(85);
      } else {
        this.jumpBufferTimerMs = this.cfg.movement.jumpBufferMs;
      }
    } else {
      this.jumpBufferTimerMs = Math.max(0, this.jumpBufferTimerMs - dtMs);
    }

    // Active special states
    if (this.huntTargetSelectMs > 0) {
      this.updateNowhereToHideTargetSelect(dtMs, input);
      return;
    }
    if (this.huntChargeMs > 0) {
      this.updateNowhereToHideCharge(dtMs);
      return;
    }
    if (this.metaLeapMs > 0) {
      this.updateMetamorphosisLeap(dtMs);
      return;
    }
    if (this.diveActiveMs > 0) {
      this.updateDive(dtMs);
      return;
    }
    if (this.sweepActiveMs > 0) {
      this.updateSweepingStrike(dtMs);
      return;
    }

    // Trigger buffered abilities & attacks
    if (this.hurtLockMs <= 0) {
      if (this.eBufferMs > 0 && this.eCooldownMs <= 0) {
        this.eBufferMs = 0;
        this.activateEvasion();
      }
      if (input.rJustPressed && this.rCooldownMs <= 0) {
        if (this.ultimateChoice === 'metamorphosis') {
          this.startMetamorphosis(input);
          return;
        } else if (this.ultimateChoice === 'nowhere_to_hide') {
          if (this.startNowhereToHideTargetSelect(input)) {
            return;
          }
        } else {
          this.vfx.spawnFloatingText(this.x, this.y - 48, 'UNLOCK AT LVL 2', 0xffb86c);
        }
      }
      if (this.qBufferMs > 0 && this.qCooldownMs <= 0) {
        this.qBufferMs = 0;
        this.startDive(input);
        return;
      }
      if (this.wBufferMs > 0 && this.wCooldownMs <= 0) {
        this.wBufferMs = 0;
        this.startSweepingStrike(input);
        return;
      }
      if ((this.attackBufferMs > 0 || input.attackHeld) && this.basicCooldownMs <= 0) {
        this.attackBufferMs = 0;
        this.performBasicAttack(input.aimWorldX);
      }
    }

    // FULL movement & jump freedom even while attacking
    if (this.hurtLockMs <= 0) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const speedMult = this.demonFormMs > 0 ? this.cfg.rAbility.moveSpeedMultiplier : 1;
      const maxSpeed = this.cfg.movement.maxSpeed * speedMult;
      const accel = onGround ? this.cfg.movement.groundAccel : this.cfg.movement.airAccel;
      const decel = onGround ? this.cfg.movement.groundDecel : this.cfg.movement.airDecel;

      if (moveDir !== 0) {
        if (this.attackAnimLockMs <= 0) this.facingRight = moveDir > 0;
        const targetVx = moveDir * maxSpeed;
        const delta = targetVx - body.velocity.x;
        const maxDelta = accel * dt;
        body.setVelocityX(Math.abs(delta) <= maxDelta ? targetVx : body.velocity.x + Math.sign(delta) * maxDelta);

        if (onGround && Math.abs(body.velocity.x) > 95) {
          this.runSparkTimerMs -= dtMs;
          if (this.runSparkTimerMs <= 0) {
            this.runSparkTimerMs = 105;
            this.vfx.spawnBurst(this.x - moveDir * 10, this.y + 44, COLORS.felGreen, 2, 12);
          }
        }
      } else {
        const vx = body.velocity.x;
        const drop = decel * dt;
        body.setVelocityX(Math.abs(vx) <= drop ? 0 : vx - Math.sign(vx) * drop);
      }

      if (this.jumpBufferTimerMs > 0 && this.coyoteTimerMs > 0) {
        body.setVelocityY(this.cfg.movement.jumpVelocity);
        this.coyoteTimerMs = 0;
        this.jumpBufferTimerMs = 0;
        audioSystem.playJump();
        this.vfx.spawnBurst(this.x, this.y + 46, COLORS.felBright, 4, 16);
      } else if (this.jumpBufferTimerMs > 0 && !onGround && this.demonFormMs > 0 && this.demonAirJumpAvailable) {
        this.demonAirJumpAvailable = false;
        this.jumpBufferTimerMs = 0;
        body.setVelocityY(this.cfg.rAbility.doubleJumpVelocity);
        audioSystem.playVault();
        this.vfx.spawnShockwave(this.x, this.y + 38, COLORS.felBright, 0.9);
      }

      if (input.jumpJustReleased && body.velocity.y < -70) {
        body.setVelocityY(body.velocity.y * this.cfg.movement.jumpCutMultiplier);
      }

      if (this.demonFormMs > 0 && !onGround && input.jumpPressed && body.velocity.y > this.cfg.rAbility.glideMaxFallSpeed) {
        body.setVelocityY(this.cfg.rAbility.glideMaxFallSpeed);
      }
    }

    this.setFlipX(!this.facingRight);
    this.updateAnimation(body, onGround);
  }

  private getEffectiveBasicCooldownMs(): number {
    return this.demonFormMs > 0
      ? Math.round(this.cfg.basicAttack.cooldownMs / this.cfg.rAbility.attackSpeedMultiplier)
      : this.cfg.basicAttack.cooldownMs;
  }

  private getBasicDamageMultiplier(): number {
    return (
      (this.demonFormMs > 0 ? this.cfg.rAbility.damageMultiplier : 1) *
      (this.sweepBuffMs > 0 ? this.cfg.wAbility.buffDamageMultiplier : 1)
    );
  }

  private applyBetrayersThirst(damageDealt: number, targetX: number, targetY: number, shaveCooldowns = true): void {
    const ratio = this.hasTalent('hunters_onslaught') ? 0.45 : this.cfg.passive.lifeStealRatio;
    const healAmt = Math.max(2, Math.round(damageDealt * ratio));
    this.heal(healAmt, false);
    this.vfx.spawnLifeStealOrb(targetX, targetY, this);

    if (shaveCooldowns) {
      const cdr = this.cfg.passive.cooldownReductionPerHitMs;
      this.qCooldownMs = Math.max(0, this.qCooldownMs - cdr);
      this.wCooldownMs = Math.max(0, this.wCooldownMs - cdr);
      this.eCooldownMs = Math.max(0, this.eCooldownMs - cdr);
      this.rCooldownMs = Math.max(0, this.rCooldownMs - cdr);
    }
  }

  private performBasicAttack(aimWorldX: number | null): void {
    if (aimWorldX !== null) {
      this.facingRight = aimWorldX >= this.x;
      this.setFlipX(!this.facingRight);
    }

    const hand = this.nextAttackHand;
    this.nextAttackHand = hand === 'right' ? 'left' : 'right';
    this.attackSwingCounter += 1;
    const isThirdCrit = this.attackSwingCounter % 3 === 0;

    const baseDmg = (hand === 'right' ? 20 : 22) + this.bonusDamage;
    const critMult = isThirdCrit && this.hasTalent('blades_of_azzinoth') ? 1.65 : isThirdCrit ? 1.35 : 1;
    const finalDamage = Math.round(baseDmg * this.getBasicDamageMultiplier() * critMult);

    const cd = this.getEffectiveBasicCooldownMs();
    this.basicCooldownMs = cd;
    this.attackAnimLockMs = Math.round(cd * 0.88);

    const dir = this.facingRight ? 1 : -1;
    const empowered = this.demonFormMs > 0 || this.sweepBuffMs > 0 || isThirdCrit;
    const comboStep = isThirdCrit ? 2 : hand === 'right' ? 0 : 1;

    this.resetBodyTransform();
    this.playHeroAnim(hand === 'right' ? 'attack_right' : 'attack_left', false);

    const impactDelayMs = Math.round(cd * 0.34);
    this.scene.time.delayedCall(impactDelayMs, () => {
      if (this.isDead || !this.active) return;
      audioSystem.playSlash(comboStep, empowered);
      this.resolveSingleHandHit(comboStep, dir, finalDamage, isThirdCrit, empowered);
    });
  }

  private resolveSingleHandHit(
    comboStep: number,
    dir: number,
    finalDamage: number,
    isThirdCrit: boolean,
    empowered: boolean
  ): void {
    this.vfx.spawnSlashArc(this.x + dir * 14, this.y - 2, this.facingRight, comboStep, empowered);

    const rangeX = this.cfg.basicAttack.rangeX * (this.demonFormMs > 0 ? 1.15 : 1) * (isThirdCrit ? 1.14 : 1);
    const rangeY = this.cfg.basicAttack.rangeY * (isThirdCrit ? 1.1 : 1);
    const centerX = this.x + dir * (rangeX * 0.48);
    let landedHit = false;
    let firstX = this.x;
    let firstY = this.y;

    for (const enemy of this.getEnemies()) {
      if (!enemy.active || enemy.isDead) continue;
      if (Math.abs(enemy.x - centerX) <= rangeX * 0.72 && Math.abs(enemy.y - this.y) <= rangeY) {
        const hit = enemy.takeDamage(
          finalDamage,
          dir * this.cfg.basicAttack.knockbackX * (isThirdCrit ? 1.2 : 1),
          this.cfg.basicAttack.knockbackY,
          isThirdCrit || empowered
        );
        if (hit) {
          this.registerCombatHit();
          if (isThirdCrit) {
            this.vfx.spawnBurst(enemy.x, enemy.y - 6, COLORS.felBright, 8, 28);
          }
          if (!landedHit) {
            firstX = enemy.x;
            firstY = enemy.y;
          }
          landedHit = true;
        }
      }
    }

    if (landedHit) {
      this.applyBetrayersThirst(finalDamage, firstX, firstY, true);
      if (isThirdCrit) {
        this.vfx.triggerHitstop(36);
        this.vfx.cameraShake(0.005, 85);
      } else {
        this.vfx.cameraShake(0.002, 45);
      }
    }
  }

  private findNearestDiveTarget(dir: number): Enemy | null {
    const maxRange = this.hasTalent('friend_or_foe')
      ? this.cfg.qAbility.targetRange * 1.45
      : this.cfg.qAbility.targetRange;
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const enemy of this.getEnemies()) {
      if (!enemy.active || enemy.isDead) continue;
      const dx = enemy.x - this.x;
      const dy = Math.abs(enemy.y - this.y);
      const dist = Math.hypot(dx, dy);
      if (dist > maxRange || dy > 130) continue;
      const score = dist + (dx * dir >= -12 ? 0 : 85);
      if (score < bestScore) {
        bestScore = score;
        best = enemy;
      }
    }
    return best;
  }

  private startDive(input: PlayerInputState): void {
    this.resetBodyTransform();
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const dir = moveDir !== 0 ? moveDir : this.facingRight ? 1 : -1;
    this.facingRight = dir > 0;
    this.setFlipX(!this.facingRight);

    const target = this.findNearestDiveTarget(dir);
    this.qCooldownMs = this.cfg.qAbility.cooldownMs;
    this.diveDurationMs = this.cfg.qAbility.durationMs;
    this.diveActiveMs = this.diveDurationMs;
    this.diveStartX = this.x;
    this.diveStartY = this.y;
    this.diveTargetEnemy = target;
    this.diveHitApplied = false;
    this.afterimageTimerMs = 0;

    if (target) {
      const jumpDir = target.x >= this.x ? 1 : -1;
      this.diveEndX = Phaser.Math.Clamp(target.x + jumpDir * 52, 42, this.scene.physics.world.bounds.width - 42);
      const floorAtDest = this.getFloorTopAt(this.diveEndX, target.y + 64);
      const maxSafeY = floorAtDest !== null ? this.getSpriteYForFloor(floorAtDest) - 2 : target.y - 16;
      this.diveEndY = Math.min(target.y - 10, maxSafeY);
      this.diveLandFacingRight = jumpDir < 0;
      this.facingRight = jumpDir > 0;
      this.setFlipX(!this.facingRight);
    } else {
      this.diveEndX = Phaser.Math.Clamp(
        this.x + dir * this.cfg.qAbility.fallbackDistance,
        42,
        this.scene.physics.world.bounds.width - 42
      );
      const floorAtDest = this.getFloorTopAt(this.diveEndX, this.y + 68);
      const maxSafeY = floorAtDest !== null ? this.getSpriteYForFloor(floorAtDest) - 2 : this.y - 14;
      this.diveEndY = Math.min(this.y - 14, maxSafeY);
      this.diveLandFacingRight = dir > 0;
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(0, 0);

    audioSystem.playVault();
    this.vfx.spawnBurst(this.x, this.y + 14, COLORS.felBright, 6, 18);
    this.playHeroAnim('dive', true);
  }

  private updateDive(dtMs: number): void {
    this.diveActiveMs -= dtMs;
    this.afterimageTimerMs -= dtMs;

    const t = Phaser.Math.Clamp(1 - this.diveActiveMs / this.diveDurationMs, 0, 1);
    const nx = Phaser.Math.Linear(this.diveStartX, this.diveEndX, t);
    const ny = Phaser.Math.Linear(this.diveStartY, this.diveEndY, t) - Math.sin(t * Math.PI) * this.cfg.qAbility.arcHeight;
    this.setPosition(nx, ny);

    if (this.afterimageTimerMs <= 0) {
      this.afterimageTimerMs = 28;
      this.vfx.spawnAfterimage(this, COLORS.felBright, 0.6);
    }

    if (!this.diveHitApplied && t >= 0.45 && this.diveTargetEnemy?.active && !this.diveTargetEnemy.isDead) {
      this.diveHitApplied = true;
      const talentMult = this.hasTalent('friend_or_foe') ? 1.4 : 1;
      const dmg = Math.round(
        (this.cfg.qAbility.damage + this.bonusDamage) *
          talentMult *
          (this.demonFormMs > 0 ? this.cfg.rAbility.damageMultiplier : 1)
      );
      if (this.diveTargetEnemy.takeDamage(dmg, 0, -40, false)) {
        this.registerCombatHit();
      }
      if (this.hasTalent('hunters_onslaught')) {
        this.applyBetrayersThirst(dmg, this.diveTargetEnemy.x, this.diveTargetEnemy.y, false);
      }
      this.vfx.spawnBurst(this.diveTargetEnemy.x, this.diveTargetEnemy.y - 8, COLORS.felBright, 7, 20);
    }

    if (this.diveActiveMs <= 0) {
      this.diveActiveMs = 0;
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(true);
      body.setVelocity(0, 15);
      this.snapAboveSolidFloor();
      this.facingRight = this.diveLandFacingRight;
      this.setFlipX(!this.facingRight);
      this.invulnTimerMs = Math.max(this.invulnTimerMs, 120);
    }
  }

  private startSweepingStrike(input: PlayerInputState): void {
    this.resetBodyTransform();
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (moveDir !== 0) this.facingRight = moveDir > 0;
    else if (input.aimWorldX !== null) this.facingRight = input.aimWorldX >= this.x;

    this.sweepDir = this.facingRight ? 1 : -1;
    this.setFlipX(!this.facingRight);
    this.wCooldownMs = this.hasTalent('unbound')
      ? Math.max(3000, this.cfg.wAbility.cooldownMs - 2000)
      : this.cfg.wAbility.cooldownMs;
    this.sweepActiveMs = this.hasTalent('unbound')
      ? Math.round(this.cfg.wAbility.durationMs * 1.25)
      : this.cfg.wAbility.durationMs;
    this.sweepHitEnemies.clear();
    this.invulnTimerMs = Math.max(this.invulnTimerMs, this.sweepActiveMs + 70);
    this.afterimageTimerMs = 0;

    if (this.hasTalent('immolation')) {
      this.immolationMs = 4000;
      this.immolationTickMs = 150;
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(this.sweepDir * this.cfg.wAbility.dashSpeed, 0);

    audioSystem.playDash(true);
    this.vfx.spawnSweepSmear(this.x + this.sweepDir * 20, this.y, this.facingRight);
    this.vfx.spawnBurst(this.x, this.y, COLORS.felBright, 8, 24);
    this.vfx.cameraShake(0.004, 85);
    this.playHeroAnim('dash', true);
  }

  private updateSweepingStrike(dtMs: number): void {
    this.sweepActiveMs -= dtMs;
    this.afterimageTimerMs -= dtMs;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(this.sweepDir * this.cfg.wAbility.dashSpeed, 0);

    if (this.afterimageTimerMs <= 0) {
      this.afterimageTimerMs = 40;
      this.vfx.spawnAfterimage(this, COLORS.felBright, 0.65);
    }

    const dmg = Math.round(
      (this.cfg.wAbility.damage + this.bonusDamage) * (this.demonFormMs > 0 ? this.cfg.rAbility.damageMultiplier : 1)
    );
    for (const enemy of this.getEnemies()) {
      if (!enemy.active || enemy.isDead || this.sweepHitEnemies.has(enemy)) continue;
      if (Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y) <= 58) {
        const firstHit = this.sweepHitEnemies.size === 0;
        this.sweepHitEnemies.add(enemy);
        if (enemy.takeDamage(dmg, this.sweepDir * this.cfg.wAbility.knockbackX, -54, true)) {
          this.registerCombatHit();
        }
        if (this.hasTalent('hunters_onslaught')) {
          this.applyBetrayersThirst(dmg, enemy.x, enemy.y, false);
        }
        this.vfx.spawnSlashArc(enemy.x, enemy.y, this.sweepDir > 0, 0, true);
        this.vfx.triggerHitstop(22);
        if (firstHit) {
          this.sweepBuffMs = this.cfg.wAbility.buffDurationMs;
          this.vfx.spawnFloatingText(this.x, this.y - 38, '+35% DMG', 0x85ffac);
        }
      }
    }

    if (this.sweepActiveMs <= 0) {
      this.sweepActiveMs = 0;
      body.setAllowGravity(true);
      body.setVelocity(this.sweepDir * 40, 0);
      this.snapAboveSolidFloor();
    }
  }

  private activateEvasion(): void {
    this.eCooldownMs = this.cfg.eAbility.cooldownMs;
    this.evasionActiveMs = this.cfg.eAbility.durationMs + (this.hasTalent('sixth_sense') ? 800 : 0);
    audioSystem.playEvade();
    this.vfx.spawnBurst(this.x, this.y, COLORS.felGreen, 8, 22);
    this.vfx.spawnFloatingText(this.x, this.y - 38, 'EVADE', 0x85ffac);
  }

  // --- ULTIMATE 1: METAMORPHOSIS (DEMON FORM) ---
  private startMetamorphosis(input: PlayerInputState): void {
    this.resetBodyTransform();
    const dir = input.right ? 1 : input.left ? -1 : this.facingRight ? 1 : -1;
    this.facingRight = dir > 0;
    this.setFlipX(!this.facingRight);

    this.rCooldownMs = this.cfg.rAbility.cooldownMs;
    this.metaLeapMs = this.cfg.rAbility.leapDurationMs;
    this.metaLeapStartX = this.x;
    this.metaLeapStartY = this.y;

    const targetX =
      input.aimWorldX !== null
        ? Phaser.Math.Clamp(input.aimWorldX, this.x - 135, this.x + 135)
        : this.x + dir * 70;
    this.metaLeapEndX = Phaser.Math.Clamp(targetX, 32, this.scene.physics.world.bounds.width - 32);
    const floorAtDest = this.getFloorTopAt(this.metaLeapEndX, this.y + 68);
    this.metaLeapEndY = floorAtDest !== null ? this.getSpriteYForFloor(floorAtDest) - 2 : this.y;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(0, 0);
    this.invulnTimerMs = Math.max(this.invulnTimerMs, this.cfg.rAbility.leapDurationMs + 200);

    audioSystem.playShadowForm();
    this.vfx.spawnBurst(this.x, this.y, COLORS.felGreen, 14, 28);
    this.playHeroAnim('dive', true);
  }

  private updateMetamorphosisLeap(dtMs: number): void {
    this.metaLeapMs -= dtMs;
    const t = Phaser.Math.Clamp(1 - this.metaLeapMs / this.cfg.rAbility.leapDurationMs, 0, 1);
    this.setPosition(
      Phaser.Math.Linear(this.metaLeapStartX, this.metaLeapEndX, t),
      Phaser.Math.Linear(this.metaLeapStartY, this.metaLeapEndY, t) - Math.sin(t * Math.PI) * 80
    );

    if (Math.random() < 0.5) this.vfx.spawnAfterimage(this, COLORS.felGreen, 0.55);

    if (this.metaLeapMs <= 0) {
      this.metaLeapMs = 0;
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(true);
      body.setVelocity(0, 65);
      this.completeMetamorphosisSlam();
    }
  }

  private completeMetamorphosisSlam(): void {
    const wasDemon = this.demonFormMs > 0;
    this.demonFormMs = this.cfg.rAbility.durationMs;
    this.demonAirJumpAvailable = true;

    if (!wasDemon) {
      this.maxHp = this.baseMaxHp + this.cfg.rAbility.bonusMaxHp;
      this.hp = Math.min(this.maxHp, this.hp + this.cfg.rAbility.bonusMaxHp);
      this.setTexture('shadow_hunter_demon', 0);
      this.setScale(HERO_DEMON_SCALE);
      this.applyBodySize(true);
      this.y -= 9;
      this.snapAboveSolidFloor();
    }

    for (const enemy of this.getEnemies()) {
      if (!enemy.active || enemy.isDead) continue;
      if (Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y) <= this.cfg.rAbility.slamRadius) {
        const pushDir = enemy.x >= this.x ? 1 : -1;
        if (
          enemy.takeDamage(
            this.cfg.rAbility.slamDamage + this.bonusDamage,
            pushDir * this.cfg.rAbility.slamKnockbackX,
            this.cfg.rAbility.slamKnockbackY,
            true
          )
        ) {
          this.registerCombatHit();
        }
      }
    }

    audioSystem.playHit(true);
    this.vfx.spawnShockwave(this.x, this.y + 42, COLORS.felGreen, 1.55);
    this.vfx.spawnBurst(this.x, this.y + 10, COLORS.felBright, 20, 44);
    this.vfx.spawnFloatingText(this.x, this.y - 52, 'DEMON FORM!', 0x85ffac);
    this.vfx.cameraShake(0.01, 195);
    this.vfx.triggerHitstop(45);
    this.playHeroAnim('attack_right', false);
  }

  private endDemonForm(withVfx: boolean): void {
    this.demonFormMs = 0;
    this.maxHp = this.baseMaxHp;
    this.hp = Math.min(this.hp, this.maxHp);
    this.setTexture('shadow_hunter', 0);
    this.setScale(HERO_NORMAL_SCALE);
    this.applyBodySize(false);
    this.snapAboveSolidFloor();
    if (withVfx) this.vfx.spawnBurst(this.x, this.y, COLORS.felGreen, 10, 26);
  }

  // --- ULTIMATE 2: NOWHERE TO HIDE (INSTANT VOICE LINE ON R + 1.0s TARGET SELECT -> CHARGE) ---
  private findHuntCandidates(): Enemy[] {
    return this.getEnemies().filter(
      (e) => e.active && !e.isDead && Phaser.Math.Distance.Between(this.x, this.y, e.x, e.y) <= 1350
    );
  }

  private pickHuntTarget(candidates: Enemy[], cursorX: number, cursorY: number): Enemy | null {
    if (candidates.length === 0) return null;

    let hoverTarget: Enemy | null = null;
    let bestCursorDist = 135;
    for (const enemy of candidates) {
      const cd = Phaser.Math.Distance.Between(cursorX, cursorY, enemy.x, enemy.y);
      if (cd < bestCursorDist) {
        bestCursorDist = cd;
        hoverTarget = enemy;
      }
    }
    if (hoverTarget) return hoverTarget;

    let closest: Enemy | null = null;
    let bestDist = Infinity;
    for (const enemy of candidates) {
      const d = Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y);
      if (d < bestDist) {
        bestDist = d;
        closest = enemy;
      }
    }
    return closest;
  }

  private startNowhereToHideTargetSelect(input: PlayerInputState): boolean {
    const candidates = this.findHuntCandidates();
    if (candidates.length === 0) {
      this.vfx.spawnFloatingText(this.x, this.y - 46, 'NO TARGET IN RANGE', 0xff94a8);
      return false;
    }

    this.resetBodyTransform();
    this.clearHuntVisuals();
    this.huntTargetSelectMs = this.huntTargetDurationMs;
    this.huntTarget = this.pickHuntTarget(candidates, input.cursorWorldX, input.cursorWorldY);
    this.invulnTimerMs = Math.max(this.invulnTimerMs, this.huntTargetDurationMs + 250);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(0, 0);

    // FIRE "YOU ARE NOT PREPARED!" IMMEDIATELY THE INSTANT R IS PRESSED!
    musicSystem.duckFor(2600);
    if (!audioSystem.isMuted() && this.scene.cache.audio.exists('vo_not_prepared')) {
      this.scene.sound.play('vo_not_prepared', { volume: 1.0 });
    }
    this.vfx.spawnFloatingText(this.x, this.y - 68, 'YOU ARE NOT PREPARED!', 0xff6b85);
    this.vfx.cameraShake(0.006, 160);

    for (const e of candidates) {
      const ring = this.scene.add
        .circle(e.x, e.y, 32, 0xff4d64, 0.09)
        .setStrokeStyle(1.5, 0xff7a90, 0.7)
        .setDepth(62);
      this.huntCandidateMarks.push(ring);
    }

    const initTarget = this.huntTarget ?? candidates[0];
    this.huntReticle = this.scene.add
      .image(initTarget.x, initTarget.y - 6, 'fx_hunt_reticle')
      .setDepth(66)
      .setScale(1.15);

    this.huntBarBg = this.scene.add
      .rectangle(this.x, this.y - 52, 68, 7, 0x090e16, 0.92)
      .setStrokeStyle(1, 0xff6b85, 0.9)
      .setDepth(68);
    this.huntBarFill = this.scene.add
      .rectangle(this.x - 33, this.y - 52, 66, 5, 0xff4d64, 1)
      .setOrigin(0, 0.5)
      .setDepth(69);
    this.huntPromptText = this.scene.add
      .bitmapText(this.x, this.y - 64, 'pixel_font', 'CLICK TARGET')
      .setOrigin(0.5)
      .setTint(0xffb3c2)
      .setDepth(69);

    this.vfx.spawnBurst(this.x, this.y, COLORS.crimson, 14, 34);
    this.playHeroAnim('idle', true);
    return true;
  }

  private updateNowhereToHideTargetSelect(dtMs: number, input: PlayerInputState): void {
    this.huntTargetSelectMs -= dtMs;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);

    const candidates = this.findHuntCandidates();
    if (candidates.length === 0) {
      this.huntTargetSelectMs = 0;
      this.clearHuntVisuals();
      body.setAllowGravity(true);
      return;
    }

    this.huntTarget = this.pickHuntTarget(candidates, input.cursorWorldX, input.cursorWorldY);

    if (this.huntTarget) {
      this.facingRight = this.huntTarget.x >= this.x;
      this.setFlipX(!this.facingRight);
      if (this.huntReticle) {
        this.huntReticle.setPosition(this.huntTarget.x, this.huntTarget.y - 6);
        this.huntReticle.angle += dtMs * 0.25;
      }
    }

    this.huntCandidateMarks.forEach((mark, i) => {
      const e = candidates[i];
      if (e) {
        mark.setVisible(true);
        mark.setPosition(e.x, e.y);
      } else {
        mark.setVisible(false);
      }
    });

    const ratio = Phaser.Math.Clamp(this.huntTargetSelectMs / this.huntTargetDurationMs, 0, 1);
    if (this.huntBarFill) {
      this.huntBarFill.width = Math.round(66 * ratio);
    }

    if (Math.random() < 0.35) {
      this.vfx.spawnBurst(this.x + Phaser.Math.Between(-16, 16), this.y + Phaser.Math.Between(-14, 14), COLORS.crimson, 1, 16);
    }

    if (input.pointerJustClicked || input.rJustPressed || this.huntTargetSelectMs <= 0) {
      if (input.pointerJustClicked) {
        let clicked: Enemy | null = null;
        let bestClickDist = 180;
        for (const e of candidates) {
          const d = Phaser.Math.Distance.Between(input.cursorWorldX, input.cursorWorldY, e.x, e.y);
          if (d < bestClickDist) {
            bestClickDist = d;
            clicked = e;
          }
        }
        if (clicked) this.huntTarget = clicked;
      }
      this.launchNowhereToHideCharge();
    }
  }

  private launchNowhereToHideCharge(): void {
    this.huntTargetSelectMs = 0;
    for (const m of this.huntCandidateMarks) m.destroy();
    this.huntCandidateMarks = [];
    this.huntBarBg?.destroy();
    this.huntBarBg = null;
    this.huntBarFill?.destroy();
    this.huntBarFill = null;
    this.huntPromptText?.destroy();
    this.huntPromptText = null;

    this.rCooldownMs = this.cfg.rAbility.cooldownMs;
    this.huntChargeMs = 950;
    this.invulnTimerMs = 1200;

    if (this.huntTarget && this.huntTarget.active && !this.huntTarget.isDead) {
      this.huntDestX = this.huntTarget.x;
      this.huntDestY = this.huntTarget.y;
      this.facingRight = this.huntDestX >= this.x;
      this.setFlipX(!this.facingRight);
    } else {
      const dir = this.facingRight ? 1 : -1;
      this.huntDestX = Phaser.Math.Clamp(this.x + dir * 320, 48, this.scene.physics.world.bounds.width - 48);
      this.huntDestY = this.y;
    }

    audioSystem.playDash(true);
    this.vfx.spawnBurst(this.x, this.y, COLORS.crimson, 16, 38);
    this.playHeroAnim('hunt', true);
  }

  private updateNowhereToHideCharge(dtMs: number): void {
    if (this.huntTarget && this.huntTarget.active && !this.huntTarget.isDead) {
      this.huntDestX = this.huntTarget.x;
      this.huntDestY = this.huntTarget.y;
      this.facingRight = this.huntDestX >= this.x;
      this.setFlipX(!this.facingRight);
      if (this.huntReticle) {
        this.huntReticle.setPosition(this.huntDestX, this.huntDestY - 6);
        this.huntReticle.angle += dtMs * 0.35;
      }
    }

    this.huntChargeMs -= dtMs;
    this.afterimageTimerMs -= dtMs;

    const angle = Phaser.Math.Angle.Between(this.x, this.y, this.huntDestX, this.huntDestY);
    const speed = 980;
    const step = speed * (dtMs / 1000);
    const dist = Phaser.Math.Distance.Between(this.x, this.y, this.huntDestX, this.huntDestY);

    if (this.afterimageTimerMs <= 0) {
      this.afterimageTimerMs = 20;
      this.vfx.spawnAfterimage(this, COLORS.crimson, 0.65);
      this.vfx.spawnBurst(this.x, this.y, COLORS.felGreen, 2, 18);
    }

    if (dist <= step + 22 || this.huntChargeMs <= 0) {
      const floorAtDest = this.getFloorTopAt(this.huntDestX, this.huntDestY + 68);
      const safeY =
        floorAtDest !== null
          ? Math.min(this.huntDestY - 12, this.getSpriteYForFloor(floorAtDest) - 2)
          : this.huntDestY - 12;
      this.setPosition(this.huntDestX, safeY);
      this.completeNowhereToHideImpact();
    } else {
      this.setPosition(this.x + Math.cos(angle) * step, this.y + Math.sin(angle) * step);
    }
  }

  private completeNowhereToHideImpact(): void {
    this.huntChargeMs = 0;
    this.clearHuntVisuals();

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(true);
    body.setVelocity(0, -35);
    this.snapAboveSolidFloor();

    const directDmg = 115 + this.bonusDamage * 3;
    const splashDmg = 55 + this.bonusDamage * 2;

    if (this.huntTarget && this.huntTarget.active && !this.huntTarget.isDead) {
      const dir = this.facingRight ? 1 : -1;
      if (this.huntTarget.takeDamage(directDmg, dir * 175, -120, true)) {
        this.registerCombatHit();
      }
      if (this.huntTarget.active && !this.huntTarget.isDead) {
        this.huntTarget.applyStun(2400);
      }
      if (this.hasTalent('hunters_onslaught')) {
        this.applyBetrayersThirst(directDmg, this.huntTarget.x, this.huntTarget.y, false);
      }
    }

    for (const enemy of this.getEnemies()) {
      if (!enemy.active || enemy.isDead || enemy === this.huntTarget) continue;
      if (Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y) <= 112) {
        const pushDir = enemy.x >= this.x ? 1 : -1;
        if (enemy.takeDamage(splashDmg, pushDir * 145, -100, true)) {
          this.registerCombatHit();
        }
        if (enemy.active && !enemy.isDead) {
          enemy.applyStun(1500);
        }
      }
    }

    audioSystem.playHit(true);
    this.vfx.spawnShockwave(this.x, this.y + 34, COLORS.crimson, 1.7);
    this.vfx.spawnShockwave(this.x, this.y + 34, COLORS.felBright, 1.3);
    this.vfx.spawnBurst(this.x, this.y, COLORS.crimson, 24, 52);
    this.vfx.spawnBurst(this.x, this.y, COLORS.felBright, 16, 42);
    this.vfx.cameraShake(0.012, 230);
    this.vfx.triggerHitstop(54);
    this.huntTarget = null;
    this.playHeroAnim('attack_right', false);
  }

  private clearHuntVisuals(): void {
    if (this.huntReticle) {
      this.huntReticle.destroy();
      this.huntReticle = null;
    }
    for (const m of this.huntCandidateMarks) m.destroy();
    this.huntCandidateMarks = [];
    this.huntBarBg?.destroy();
    this.huntBarBg = null;
    this.huntBarFill?.destroy();
    this.huntBarFill = null;
    this.huntPromptText?.destroy();
    this.huntPromptText = null;
  }

  private playHeroAnim(suffix: string, ignoreIfPlaying = true): void {
    const prefix = this.demonFormMs > 0 ? 'demon_' : 'sh_';
    this.play(`${prefix}${suffix}`, ignoreIfPlaying);
  }

  private updateAnimation(body: Phaser.Physics.Arcade.Body, onGround: boolean): void {
    if (this.hurtLockMs > 0) {
      this.playHeroAnim('hurt', true);
      return;
    }
    if (this.attackAnimLockMs > 0) return;
    if (!onGround) {
      this.playHeroAnim(body.velocity.y < 0 ? 'jump' : 'fall', true);
      return;
    }
    this.playHeroAnim(Math.abs(body.velocity.x) > 16 ? 'run' : 'idle', true);
  }

  public override destroy(fromScene?: boolean): void {
    this.clearHuntVisuals();
    this.evasionRing.destroy();
    super.destroy(fromScene);
  }
}
