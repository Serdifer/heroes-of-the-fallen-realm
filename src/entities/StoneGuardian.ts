import Phaser from 'phaser';
import { COLORS } from '../config/gameConfig';
import { STONE_GUARDIAN_CONFIG } from '../config/stoneGuardian';
import { getTalentTiersForHero, getXpForLevel } from '../config/talents';
import { audioSystem } from '../systems/AudioSystem';
import type { VFXSystem } from '../systems/VFXSystem';
import type {
  AbilityCooldownState,
  PlayerCarryoverState,
  StoneGuardianConfig,
  TalentId,
  TalentTierDef,
  UltimateChoice
} from '../types/game';
import type { Enemy } from './Enemy';
import type { DamageKind, PlayableHero, PlayerInputState } from './Hero';

interface HammerProjectile {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  traveled: number;
  hitSet: Set<Enemy>;
}

interface EchoClap {
  x: number;
  y: number;
  timerMs: number;
}

/**
 * Hero 3: The Stone Guardian (Muradin-inspired Frontline Dwarf Tank).
 * Passive Second Wind regen, heavy Warhammer Swing, Q Storm Bolt stun,
 * W Thunder Clap slow shockwave, E Dwarf Toss armored leap-slam,
 * R Avatar stone giant transformation, SHIFT Iron Guard dash.
 */
export class StoneGuardian extends Phaser.Physics.Arcade.Sprite implements PlayableHero {
  public readonly heroId = 'stone_guardian' as const;
  public readonly heroName = 'THE STONE GUARDIAN';
  public readonly cfg: StoneGuardianConfig = STONE_GUARDIAN_CONFIG;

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
  private isSolidAt: (x: number, y: number) => boolean;

  private coyoteTimerMs = 0;
  private jumpBufferTimerMs = 0;
  private dropThroughTimerMs = 0;
  private timeSinceDamageMs = 4000;
  private regenCarry = 0;
  private regenPulseMs = 0;

  private invulnTimerMs = 0;
  private hurtLockMs = 0;
  private attackAnimLockMs = 0;

  private attackBufferMs = 0;
  private qBufferMs = 0;
  private wBufferMs = 0;
  private eBufferMs = 0;
  private shiftBufferMs = 0;

  private comboCount = 0;
  private comboTimerMs = 0;
  private readonly comboMaxMs = 3200;

  private basicCooldownMs = 0;
  private qCooldownMs = 0;
  private wCooldownMs = 0;
  private eCooldownMs = 0;
  private rCooldownMs = 0;
  private shiftCooldownMs = 0;

  private avatarMs = 0;
  private tossMs = 0;
  private tossStartX = 0;
  private tossStartY = 0;
  private tossEndX = 0;
  private tossEndY = 0;
  private guardMs = 0;
  private guardDir = 1;

  private hammers: HammerProjectile[] = [];
  private echoClaps: EchoClap[] = [];

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    vfx: VFXSystem,
    getEnemies: () => Enemy[],
    getFloorTopAt: (x: number, refBottomY: number) => number | null,
    isSolidAt: (x: number, y: number) => boolean = () => false
  ) {
    super(scene, x, y, 'stone_guardian', 0);
    this.vfx = vfx;
    this.getEnemies = getEnemies;
    this.getFloorTopAt = getFloorTopAt;
    this.isSolidAt = isSolidAt;
    this.baseMaxHp = this.cfg.maxHp;
    this.maxHp = this.cfg.maxHp;
    this.hp = this.cfg.maxHp;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(35);

    const body = this.body as Phaser.Physics.Arcade.Body;
    // 116x118 frame, exact FEET_Y = 115 -> offsetY (43) + height (72) = 115
    body.setSize(42, 72, false);
    body.setOffset(37, 43);
    body.setCollideWorldBounds(true);
    body.setMaxVelocity(900, this.cfg.movement.maxFallSpeed);

    this.play('sg_idle');
  }

  public getCarryoverState(): PlayerCarryoverState {
    return {
      heroId: this.heroId,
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
    this.baseMaxHp = Math.max(this.cfg.maxHp, state.baseMaxHp);
    this.maxHp = this.baseMaxHp;
    this.hp = this.maxHp;
    if (!state.heroId || state.heroId === this.heroId) {
      this.ultimateChoice = state.ultimateChoice;
      this.selectedTalents = new Set(state.selectedTalents);
    }
  }

  private getCurrentScale(): number {
    return this.avatarMs > 0 ? this.cfg.rAbility.scaleMultiplier : 1;
  }

  private getFootOffsetFromCenter(): number {
    return 56 * this.getCurrentScale();
  }

  public snapAboveSolidFloor(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (!body || !body.enable) return;
    const bottomY = this.y + this.getFootOffsetFromCenter();
    const floorTop = this.getFloorTopAt(this.x, bottomY);
    if (floorTop !== null && bottomY > floorTop && bottomY <= floorTop + 42) {
      this.setY(floorTop - this.getFootOffsetFromCenter());
      body.updateFromGameObject();
      if (body.velocity.y > 0) body.setVelocityY(0);
    }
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

  public getXpToNextLevel(): number {
    return getXpForLevel(this.level);
  }

  public hasTalent(id: TalentId): boolean {
    return this.selectedTalents.has(id);
  }

  public getPendingTalentTier(): TalentTierDef | null {
    for (const tier of getTalentTiersForHero(this.heroId)) {
      if (this.level < tier.unlockLevel) continue;
      if (!tier.options.some((opt) => this.selectedTalents.has(opt.id))) return tier;
    }
    return null;
  }

  public chooseTalent(id: TalentId): boolean {
    const pending = this.getPendingTalentTier();
    if (!pending) return false;
    const opt = pending.options.find((o) => o.id === id);
    if (!opt) return false;

    this.selectedTalents.add(id);
    if (id === 'ult_avatar') {
      this.ultimateChoice = 'avatar';
      this.rCooldownMs = 0;
    } else if (id === 'ult_haymaker') {
      this.ultimateChoice = 'haymaker';
      this.rCooldownMs = 0;
    }

    audioSystem.playChime();
    this.vfx.spawnBurst(this.x, this.y - 8, opt.accentColor, 16, 38);
    this.vfx.spawnFloatingText(this.x, this.y - 50, opt.name, opt.accentColor);
    return true;
  }

  public ensureMinimumLevel(minLevel: number): void {
    if (this.level >= minLevel) return;
    while (this.level < minLevel) {
      this.level += 1;
      this.baseMaxHp += 26;
      this.maxHp += 26;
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
      this.baseMaxHp += 26;
      this.maxHp += 26;
      this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.35));
      this.bonusDamage += 3;

      audioSystem.playChime();
      this.vfx.spawnShockwave(this.x, this.y + 36, COLORS.amber, 1.45);
      this.vfx.spawnBurst(this.x, this.y - 6, COLORS.gold, 18, 44);
      this.vfx.spawnFloatingText(this.x, this.y - 54, `LEVEL ${this.level}!`, 0xffe47a);
      needed = this.getXpToNextLevel();
    }
  }

  public isDropThroughActive(): boolean {
    return this.dropThroughTimerMs > 0;
  }

  public isPhasingThroughEnemies(): boolean {
    return this.guardMs > 0 || this.tossMs > 0 || this.invulnTimerMs > 0;
  }

  public isDemonFormActive(): boolean {
    return false;
  }
  public getDemonFormRemainingMs(): number {
    return 0;
  }
  public getDemonDurationMs(): number {
    return 1;
  }
  public isEvasionActive(): boolean {
    return false;
  }
  public getEvasionRemainingMs(): number {
    return 0;
  }
  public getSweepBuffRemainingMs(): number {
    return 0;
  }
  public getImmolationRemainingMs(): number {
    return 0;
  }
  public getHuntTargetingMs(): number {
    return 0;
  }

  public getPortraitKey(): string {
    return 'hud_portrait_stone';
  }

  public getStatusBuffs(): string[] {
    const buffs: string[] = [];
    if (this.avatarMs > 0) buffs.push(`AVATAR ${(this.avatarMs / 1000).toFixed(0)}S`);
    if (this.timeSinceDamageMs >= this.cfg.passive.delayMs && this.hp < this.maxHp) buffs.push('REGEN');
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
    this.shiftCooldownMs = Math.max(0, this.shiftCooldownMs - amountMs);
  }

  public respawnAt(x: number, y: number): void {
    this.isDead = false;
    this.clearHammers();
    this.echoClaps = [];
    if (this.avatarMs > 0) this.endAvatar();
    this.maxHp = this.baseMaxHp;
    this.hp = this.maxHp;
    this.setPosition(x, y);
    this.setVisible(true);
    this.setAlpha(1);
    this.clearTint();
    this.invulnTimerMs = 900;
    this.hurtLockMs = 0;
    this.tossMs = 0;
    this.guardMs = 0;
    this.comboCount = 0;
    this.comboTimerMs = 0;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setEnable(true);
    body.setAllowGravity(true);
    body.setVelocity(0, 0);
    this.snapAboveSolidFloor();
  }

  public takeDamage(amount: number, sourceX: number, _kind: DamageKind = 'melee'): boolean {
    if (this.isDead || this.invulnTimerMs > 0 || this.guardMs > 0) return false;

    const armorMult = this.tossMs > 0 ? this.cfg.eAbility.armorRatio : 1;
    const finalDmg = Math.max(1, Math.round(amount * armorMult));
    this.hp = Math.max(0, this.hp - finalDmg);
    this.timeSinceDamageMs = 0;
    this.invulnTimerMs = this.cfg.invulnerabilityMs;
    this.hurtLockMs = this.avatarMs > 0 ? 70 : 120;

    const body = this.body as Phaser.Physics.Arcade.Body;
    if (this.tossMs <= 0) {
      const knockMult = this.avatarMs > 0 ? 0.2 : 0.7;
      const knockDir = this.x >= sourceX ? 1 : -1;
      body.setVelocity(knockDir * 120 * knockMult, -100 * knockMult);
    }

    audioSystem.playHurt();
    this.vfx.spawnDamageNumber(this.x, this.y - 26, finalDmg, 'playerHurt');
    this.vfx.spawnBurst(this.x, this.y, COLORS.crimson, 7, 22);
    this.vfx.cameraShake(0.006, 100);
    if (this.hp <= 0) this.die();
    return true;
  }

  private die(): void {
    this.isDead = true;
    this.comboCount = 0;
    this.clearHammers();
    this.echoClaps = [];
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.setEnable(false);
    this.setVisible(false);
    this.vfx.spawnBurst(this.x, this.y, COLORS.amber, 18, 38);
    audioSystem.playEnemyDeath();
  }

  public getAbilityStates(): AbilityCooldownState[] {
    const ultLocked = this.ultimateChoice === 'none';
    const isHaymaker = this.ultimateChoice === 'haymaker';
    return [
      { key: 'q', keyLabel: 'Q', shortName: this.cfg.qAbility.name, iconKey: 'icon_stone_q', remainingMs: Math.max(0, this.qCooldownMs), totalMs: this.cfg.qAbility.cooldownMs },
      { key: 'w', keyLabel: 'W', shortName: this.cfg.wAbility.name, iconKey: 'icon_stone_w', remainingMs: Math.max(0, this.wCooldownMs), totalMs: this.cfg.wAbility.cooldownMs },
      { key: 'e', keyLabel: 'E', shortName: this.cfg.eAbility.name, iconKey: 'icon_stone_e', remainingMs: Math.max(0, this.eCooldownMs), totalMs: this.cfg.eAbility.cooldownMs, active: this.tossMs > 0 },
      {
        key: 'r',
        keyLabel: 'R',
        shortName: ultLocked ? 'LVL 2' : isHaymaker ? 'HAYMAKER' : this.cfg.rAbility.name,
        iconKey: isHaymaker ? 'icon_stone_r2' : 'icon_stone_r',
        remainingMs: Math.max(0, this.rCooldownMs),
        totalMs: isHaymaker ? 18000 : this.cfg.rAbility.cooldownMs,
        active: !isHaymaker && this.avatarMs > 0,
        locked: ultLocked
      },
      { key: 'shift', keyLabel: 'SHFT', shortName: this.cfg.shiftAbility.name, iconKey: 'icon_stone_shift', remainingMs: Math.max(0, this.shiftCooldownMs), totalMs: this.cfg.shiftAbility.cooldownMs, active: this.guardMs > 0 }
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
    this.shiftCooldownMs = Math.max(0, this.shiftCooldownMs - dtMs);
    this.invulnTimerMs = Math.max(0, this.invulnTimerMs - dtMs);
    this.hurtLockMs = Math.max(0, this.hurtLockMs - dtMs);
    this.attackAnimLockMs = Math.max(0, this.attackAnimLockMs - dtMs);
    this.dropThroughTimerMs = Math.max(0, this.dropThroughTimerMs - dtMs);
    this.timeSinceDamageMs += dtMs;

    if (input.attackJustPressed) this.attackBufferMs = 125;
    else this.attackBufferMs = Math.max(0, this.attackBufferMs - dtMs);
    if (input.qJustPressed) this.qBufferMs = 125;
    else this.qBufferMs = Math.max(0, this.qBufferMs - dtMs);
    if (input.wJustPressed) this.wBufferMs = 125;
    else this.wBufferMs = Math.max(0, this.wBufferMs - dtMs);
    if (input.eJustPressed) this.eBufferMs = 125;
    else this.eBufferMs = Math.max(0, this.eBufferMs - dtMs);
    if (input.shiftJustPressed) this.shiftBufferMs = 125;
    else this.shiftBufferMs = Math.max(0, this.shiftBufferMs - dtMs);

    if (this.comboCount > 0) {
      this.comboTimerMs -= dtMs;
      if (this.comboTimerMs <= 0) this.comboCount = 0;
    }

    // Passive: Second Wind regen after avoiding damage (Third Wind accelerates delay + 2x rate)
    const regenDelay = this.hasTalent('sg_third_wind')
      ? Math.max(800, this.cfg.passive.delayMs - 1500)
      : this.cfg.passive.delayMs;
    if (this.timeSinceDamageMs >= regenDelay && this.hp < this.maxHp) {
      const baseRate =
        this.hp / this.maxHp < this.cfg.passive.lowHpThreshold
          ? this.cfg.passive.lowHpRegenPerSec
          : this.cfg.passive.regenPerSec;
      const rate = baseRate * (this.hasTalent('sg_third_wind') ? 2 : 1);
      this.regenCarry += rate * dt;
      if (this.regenCarry >= 1) {
        const gain = Math.floor(this.regenCarry);
        this.regenCarry -= gain;
        this.hp = Math.min(this.maxHp, this.hp + gain);
      }
      this.regenPulseMs -= dtMs;
      if (this.regenPulseMs <= 0) {
        this.regenPulseMs = 340;
        this.vfx.spawnBurst(this.x, this.y, 0x7dffaa, 2, 16);
      }
    }

    // Avatar duration
    if (this.avatarMs > 0) {
      this.avatarMs = Math.max(0, this.avatarMs - dtMs);
      if (Math.random() < 0.25) {
        this.vfx.spawnBurst(this.x + Phaser.Math.Between(-16, 16), this.y + Phaser.Math.Between(-16, 16), COLORS.amber, 1, 14);
      }
      if (this.avatarMs <= 0) this.endAvatar();
    }

    this.updateHammers(dtMs);
    this.updateEchoClaps(dtMs);

    if (this.invulnTimerMs > 0 && this.guardMs <= 0 && this.tossMs <= 0) {
      this.setAlpha(Math.floor(this.scene.time.now / 55) % 2 === 0 ? 0.55 : 1);
    } else {
      this.setAlpha(1);
    }

    const onGround = body.blocked.down;
    if (onGround) this.coyoteTimerMs = this.cfg.movement.coyoteTimeMs;
    else this.coyoteTimerMs = Math.max(0, this.coyoteTimerMs - dtMs);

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

    if (this.tossMs > 0) {
      this.updateDwarfToss(dtMs);
      return;
    }
    if (this.guardMs > 0) {
      this.updateIronGuard(dtMs);
      return;
    }

    if (this.hurtLockMs <= 0) {
      if (this.shiftBufferMs > 0 && this.shiftCooldownMs <= 0) {
        this.shiftBufferMs = 0;
        this.startIronGuard(input);
        return;
      }
      if (input.rJustPressed && this.ultimateChoice !== 'none' && this.rCooldownMs <= 0) {
        if (this.ultimateChoice === 'haymaker') {
          this.castHaymaker(input.aimWorldX);
        } else {
          this.activateAvatar();
        }
      }
      if (this.eBufferMs > 0 && this.eCooldownMs <= 0) {
        this.eBufferMs = 0;
        this.startDwarfToss(input);
        return;
      }
      if (this.wBufferMs > 0 && this.wCooldownMs <= 0) {
        this.wBufferMs = 0;
        this.castThunderClap();
      }
      if (this.qBufferMs > 0 && this.qCooldownMs <= 0) {
        this.qBufferMs = 0;
        this.castStormBolt(input.cursorWorldX, input.cursorWorldY, input.aimWorldX !== null);
      }
      if ((this.attackBufferMs > 0 || input.attackHeld) && this.basicCooldownMs <= 0) {
        this.attackBufferMs = 0;
        this.performHammerSwing(input.aimWorldX);
      }
    }

    if (this.hurtLockMs <= 0) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const maxSpeed = this.cfg.movement.maxSpeed;
      const accel = onGround ? this.cfg.movement.groundAccel : this.cfg.movement.airAccel;
      const decel = onGround ? this.cfg.movement.groundDecel : this.cfg.movement.airDecel;
      if (moveDir !== 0) {
        if (this.attackAnimLockMs <= 0) this.facingRight = moveDir > 0;
        const targetVx = moveDir * maxSpeed;
        const delta = targetVx - body.velocity.x;
        const maxDelta = accel * dt;
        body.setVelocityX(Math.abs(delta) <= maxDelta ? targetVx : body.velocity.x + Math.sign(delta) * maxDelta);
      } else {
        const drop = decel * dt;
        body.setVelocityX(Math.abs(body.velocity.x) <= drop ? 0 : body.velocity.x - Math.sign(body.velocity.x) * drop);
      }

      if (this.jumpBufferTimerMs > 0 && this.coyoteTimerMs > 0) {
        body.setVelocityY(this.cfg.movement.jumpVelocity);
        this.coyoteTimerMs = 0;
        this.jumpBufferTimerMs = 0;
        audioSystem.playJump();
      }
      if (input.jumpJustReleased && body.velocity.y < -70) {
        body.setVelocityY(body.velocity.y * this.cfg.movement.jumpCutMultiplier);
      }
    }

    this.setFlipX(!this.facingRight);
    if (this.hurtLockMs > 0) this.play('sg_hurt', true);
    else if (this.attackAnimLockMs <= 0) {
      this.play(!onGround ? (body.velocity.y < 0 ? 'sg_jump' : 'sg_fall') : Math.abs(body.velocity.x) > 16 ? 'sg_run' : 'sg_idle', true);
    }
  }

  private performHammerSwing(aimWorldX: number | null): void {
    if (aimWorldX !== null) {
      this.facingRight = aimWorldX >= this.x;
      this.setFlipX(!this.facingRight);
    }
    this.basicCooldownMs = this.cfg.basicAttack.cooldownMs;
    this.attackAnimLockMs = 300;
    this.play('sg_attack', false);

    const dir = this.facingRight ? 1 : -1;
    const isAvatar = this.avatarMs > 0;
    const avatarMult = isAvatar ? this.cfg.rAbility.damageMultiplier : 1;
    const dmg = Math.round((this.cfg.basicAttack.damage + this.bonusDamage) * avatarMult);
    const reach = this.cfg.basicAttack.rangeX * (isAvatar ? 1.25 : 1);

    this.scene.time.delayedCall(120, () => {
      if (this.isDead || !this.active) return;
      audioSystem.playHit(true);

      // Bold glowing overhead hammer cleave arc smear (animated sprite, zero Phaser tween)
      const arc = this.scene.add
        .sprite(this.x + dir * 32, this.y - 4, 'fx_hammer_arc_sheet', 0)
        .setDepth(44)
        .setFlipX(!this.facingRight)
        .setScale(isAvatar ? 1.25 : 1.0);
      arc.play('fx_hammer_arc_anim');
      arc.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => arc.destroy());

      const groundY = this.y + this.getFootOffsetFromCenter() * (isAvatar ? this.cfg.rAbility.scaleMultiplier : 1);
      this.spawnSmashImpact(this.x + dir * 48, groundY, 72, isAvatar);

      let hit = false;
      const axeTalent = this.hasTalent('sg_give_em_the_axe');
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead) continue;
        if (Math.abs(e.x - (this.x + dir * reach * 0.45)) <= reach * 0.68 && Math.abs(e.y - this.y) <= this.cfg.basicAttack.rangeY) {
          const isCC = e.isStunned() || e.isChilled();
          const finalDmg = axeTalent && isCC ? Math.round(dmg * 1.55) : dmg;
          const isCrit = isAvatar || (axeTalent && isCC);
          if (e.takeDamage(finalDmg, dir * this.cfg.basicAttack.knockbackX, this.cfg.basicAttack.knockbackY, isCrit)) {
            this.registerCombatHit();
            hit = true;
          }
        }
      }
      if (hit) {
        this.vfx.triggerHitstop(42);
        this.vfx.cameraShake(0.008, 120);
      }
    });
  }

  private spawnSmashImpact(cx: number, groundY: number, radius: number, intense: boolean): void {
    // 1. Ground fissure crack decal
    const crack = this.scene.add
      .image(cx, groundY - 2, 'fx_ground_crack')
      .setOrigin(0.5, 0.5)
      .setDepth(26)
      .setScale(intense ? 1.35 : 0.92, intense ? 1.2 : 0.9)
      .setAlpha(0.98);
    this.scene.tweens.add({
      targets: crack,
      alpha: 0,
      duration: intense ? 750 : 480,
      delay: 160,
      onComplete: () => crack.destroy()
    });

    // 2. Expanding concentric seismic ring
    const ring = this.scene.add.graphics().setDepth(41);
    const state = { t: 0 };
    this.scene.tweens.add({
      targets: state,
      t: 1,
      duration: intense ? 340 : 230,
      ease: 'Cubic.Out',
      onUpdate: () => {
        const r = radius * (0.25 + state.t * 0.75);
        const a = 1 - state.t;
        ring.clear();
        ring.lineStyle(intense ? 4 : 3, 0xffc842, a * 0.95);
        ring.strokeEllipse(cx, groundY - 2, r * 2, Math.max(8, r * 0.36));
        if (intense) {
          ring.lineStyle(2, 0xfff5b8, a * 0.85);
          ring.strokeEllipse(cx, groundY - 2, r * 1.4, Math.max(6, r * 0.24));
        }
      },
      onComplete: () => ring.destroy()
    });

    // 3. Flying stone & amber debris chunks
    const count = intense ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const col = i % 2 === 0 ? 0xffc842 : 0x8f9aa8;
      const chunk = this.scene.add
        .rectangle(cx + Phaser.Math.Between(-18, 18), groundY - 6, intense ? 6 : 5, intense ? 6 : 5, col, 1)
        .setDepth(43);
      const vx = Phaser.Math.Between(-160, 160);
      const peakY = groundY - Phaser.Math.Between(intense ? 54 : 28, intense ? 110 : 58);
      this.scene.tweens.add({
        targets: chunk,
        x: chunk.x + vx * 0.35,
        y: peakY,
        angle: Phaser.Math.Between(-240, 240),
        duration: 210,
        ease: 'Quad.Out',
        onComplete: () => {
          this.scene.tweens.add({
            targets: chunk,
            x: chunk.x + vx * 0.25,
            y: groundY + 6,
            alpha: 0,
            duration: 240,
            ease: 'Quad.In',
            onComplete: () => chunk.destroy()
          });
        }
      });
    }
  }

  private castStormBolt(cursorX: number, cursorY: number, useCursor: boolean): void {
    this.qCooldownMs = this.cfg.qAbility.cooldownMs;
    this.attackAnimLockMs = 220;
    this.play('sg_q', false);

    let angle = this.facingRight ? 0 : Math.PI;
    if (useCursor) {
      this.facingRight = cursorX >= this.x;
      this.setFlipX(!this.facingRight);
      angle = Phaser.Math.Angle.Between(this.x, this.y - 6, cursorX, cursorY);
    }

    const sprite = this.scene.add.image(this.x + Math.cos(angle) * 26, this.y - 6, 'fx_storm_hammer').setDepth(45);
    this.hammers.push({
      sprite,
      vx: Math.cos(angle) * this.cfg.qAbility.speed,
      vy: Math.sin(angle) * this.cfg.qAbility.speed,
      traveled: 0,
      hitSet: new Set()
    });
    audioSystem.playDash(true);
  }

  private updateHammers(dtMs: number): void {
    const dt = dtMs / 1000;
    const piercing = this.hasTalent('sg_perfect_storm');
    for (let i = this.hammers.length - 1; i >= 0; i--) {
      const h = this.hammers[i];
      const prevX = h.sprite.x;
      const prevY = h.sprite.y;
      h.sprite.x += h.vx * dt;
      h.sprite.y += h.vy * dt;
      h.sprite.angle += dt * 900;
      h.traveled += Math.hypot(h.vx * dt, h.vy * dt);

      let hitWall = false;
      for (const t of [0.35, 0.7, 1]) {
        const hx = prevX + (h.sprite.x - prevX) * t;
        const hy = prevY + (h.sprite.y - prevY) * t;
        if (this.isSolidAt(hx, hy)) {
          this.vfx.spawnBurst(hx, hy, COLORS.amber, 8, 22);
          h.sprite.destroy();
          this.hammers.splice(i, 1);
          hitWall = true;
          break;
        }
      }
      if (hitWall) continue;

      let hitStop = false;
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead || h.hitSet.has(e)) continue;
        if (Phaser.Math.Distance.Between(h.sprite.x, h.sprite.y, e.x, e.y) <= (e.isBoss ? 88 : 34)) {
          h.hitSet.add(e);
          const base = this.cfg.qAbility.damage * (piercing ? 1.35 : 1);
          const dmg = Math.round(base + this.bonusDamage);
          if (e.takeDamage(dmg, Math.sign(h.vx) * this.cfg.qAbility.knockbackX, -45, true)) {
            this.registerCombatHit();
            if (e.active && !e.isDead) e.applyStun(this.cfg.qAbility.stunMs);
          }
          this.vfx.spawnBurst(h.sprite.x, h.sprite.y, COLORS.amber, 10, 28);
          this.vfx.cameraShake(0.005, 85);
          if (!piercing) {
            hitStop = true;
            break;
          }
        }
      }
      if (hitStop || h.traveled >= this.cfg.qAbility.range) {
        h.sprite.destroy();
        this.hammers.splice(i, 1);
      }
    }
  }

  private castThunderClap(): void {
    this.wCooldownMs = this.cfg.wAbility.cooldownMs;
    this.attackAnimLockMs = 280;
    this.play('sg_w', false);

    const groundY = this.y + this.getFootOffsetFromCenter() * (this.avatarMs > 0 ? this.cfg.rAbility.scaleMultiplier : 1);
    audioSystem.playHit(true);
    this.vfx.spawnShockwave(this.x, groundY - 4, COLORS.amber, 2.35);
    this.vfx.spawnShockwave(this.x, groundY - 4, 0xfff2a6, 1.5);
    this.vfx.spawnBurst(this.x, groundY - 8, COLORS.amber, 18, 52);
    this.spawnSmashImpact(this.x - 42, groundY, this.cfg.wAbility.radius * 0.85, true);
    this.spawnSmashImpact(this.x + 42, groundY, this.cfg.wAbility.radius * 0.85, true);
    this.vfx.cameraShake(0.012, 200);

    const dmg = this.cfg.wAbility.damage + this.bonusDamage;
    this.triggerClapWave(this.x, groundY, dmg);

    if (this.hasTalent('sg_reverberation')) {
      this.echoClaps.push({ x: this.x, y: groundY, timerMs: 900 });
    }
  }

  private triggerClapWave(cx: number, groundY: number, dmg: number): void {
    let hitCount = 0;
    for (const e of this.getEnemies()) {
      if (!e.active || e.isDead) continue;
      if (Math.abs(e.x - cx) <= this.cfg.wAbility.radius && Math.abs(e.y - (groundY - 48)) <= 95) {
        if (e.takeDamage(dmg, Math.sign(e.x - cx || 1) * 90, -55, true)) {
          this.registerCombatHit();
          hitCount += 1;
          if (e.active && !e.isDead) e.applySlow(this.cfg.wAbility.slowDurationMs, 'SLOWED', 0xffc85c);
        }
      }
    }
    if (hitCount > 0 && this.hasTalent('sg_healing_static')) {
      this.heal(hitCount * 14, true);
    }
  }

  private updateEchoClaps(dtMs: number): void {
    for (let i = this.echoClaps.length - 1; i >= 0; i--) {
      const c = this.echoClaps[i];
      c.timerMs -= dtMs;
      if (c.timerMs <= 0) {
        this.echoClaps.splice(i, 1);
        audioSystem.playHit(true);
        this.vfx.spawnShockwave(c.x, c.y - 4, 0xffe066, 2.0);
        this.vfx.spawnBurst(c.x, c.y - 8, COLORS.amber, 14, 44);
        this.vfx.spawnFloatingText(c.x, c.y - 72, 'ECHO SLAM!', 0xffe47a);
        this.triggerClapWave(c.x, c.y, Math.round((this.cfg.wAbility.damage + this.bonusDamage) * 0.75));
      }
    }
  }

  private startDwarfToss(input: PlayerInputState): void {
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const dir = moveDir !== 0 ? moveDir : this.facingRight ? 1 : -1;
    this.facingRight = dir > 0;
    this.setFlipX(!this.facingRight);

    this.eCooldownMs = this.cfg.eAbility.cooldownMs;
    this.tossMs = this.cfg.eAbility.durationMs;
    this.tossStartX = this.x;
    this.tossStartY = this.y;
    this.tossEndX = Phaser.Math.Clamp(this.x + dir * this.cfg.eAbility.distance, 42, this.scene.physics.world.bounds.width - 42);
    const floorAtDest = this.getFloorTopAt(this.tossEndX, this.y + 72);
    this.tossEndY = floorAtDest !== null ? floorAtDest - this.getFootOffsetFromCenter() : this.y;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(0, 0);
    audioSystem.playVault();
    this.play('sg_e', true);
  }

  private updateDwarfToss(dtMs: number): void {
    this.tossMs -= dtMs;
    const t = Phaser.Math.Clamp(1 - this.tossMs / this.cfg.eAbility.durationMs, 0, 1);
    this.setPosition(
      Phaser.Math.Linear(this.tossStartX, this.tossEndX, t),
      Phaser.Math.Linear(this.tossStartY, this.tossEndY, t) - Math.sin(t * Math.PI) * this.cfg.eAbility.arcHeight
    );
    if (Math.random() < 0.55) {
      this.vfx.spawnBurst(this.x, this.y + 12, COLORS.amber, 2, 16);
    }

    if (this.tossMs <= 0) {
      this.tossMs = 0;
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(true);
      body.setVelocity(0, 20);
      this.snapAboveSolidFloor();
      const groundY = this.y + this.getFootOffsetFromCenter() * (this.avatarMs > 0 ? this.cfg.rAbility.scaleMultiplier : 1);
      audioSystem.playHit(true);
      this.vfx.spawnShockwave(this.x, groundY - 4, COLORS.amber, 1.9);
      this.vfx.spawnBurst(this.x, groundY - 6, COLORS.amber, 16, 42);
      this.spawnSmashImpact(this.x, groundY, this.cfg.eAbility.radius, true);
      this.vfx.cameraShake(0.011, 180);
      const heavyImpact = this.hasTalent('sg_heavy_impact');
      const tossDmg = Math.round((this.cfg.eAbility.damage + this.bonusDamage) * (heavyImpact ? 1.4 : 1));
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead) continue;
        if (Phaser.Math.Distance.Between(this.x, this.y, e.x, e.y) <= this.cfg.eAbility.radius) {
          if (e.takeDamage(tossDmg, Math.sign(e.x - this.x || 1) * 140, -70, heavyImpact)) {
            this.registerCombatHit();
            if (heavyImpact && e.active && !e.isDead) e.applyStun(1200);
          }
        }
      }
    }
  }

  private activateAvatar(): void {
    this.rCooldownMs = this.cfg.rAbility.cooldownMs;
    this.avatarMs = this.cfg.rAbility.durationMs;
    this.maxHp = this.baseMaxHp + this.cfg.rAbility.bonusMaxHp;
    this.hp = Math.min(this.maxHp, this.hp + this.cfg.rAbility.bonusMaxHp);
    this.setScale(this.cfg.rAbility.scaleMultiplier);
    this.setTint(0xc8d4e0);
    this.y -= 10;
    this.snapAboveSolidFloor();

    audioSystem.playShadowForm();
    this.vfx.spawnShockwave(this.x, this.y + 48, COLORS.amber, 2.0);
    this.vfx.spawnBurst(this.x, this.y, COLORS.amber, 22, 48);
    this.vfx.spawnFloatingText(this.x, this.y - 62, 'AVATAR!', 0xffe066);
    this.vfx.cameraShake(0.01, 200);
  }

  private castHaymaker(aimWorldX: number | null): void {
    if (aimWorldX !== null) {
      this.facingRight = aimWorldX >= this.x;
      this.setFlipX(!this.facingRight);
    }
    const dir = this.facingRight ? 1 : -1;
    this.rCooldownMs = 18000;
    this.attackAnimLockMs = 340;
    this.play('sg_attack', false);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityX(dir * 320);

    const impactX = this.x + dir * 72;
    const groundY = this.y + this.getFootOffsetFromCenter() * (this.avatarMs > 0 ? this.cfg.rAbility.scaleMultiplier : 1);
    audioSystem.playHit(true);
    const punchFx = this.scene.add
      .sprite(impactX, this.y - 2, 'fx_haymaker_fist_sheet', 0)
      .setFlipX(!this.facingRight)
      .setScale(1.65)
      .setDepth(46);
    punchFx.play('fx_haymaker_anim');
    punchFx.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => punchFx.destroy());
    this.vfx.spawnShockwave(impactX, groundY - 6, 0xff8c42, 2.25);
    this.vfx.spawnBurst(impactX, this.y, 0xffd26b, 22, 56);
    this.vfx.spawnFloatingText(this.x, this.y - 62, 'HAYMAKER!', 0xff8c42);
    this.spawnSmashImpact(impactX, groundY, 108, true);

    // Find closest primary target in front for massive knockback + stun
    let primary: Enemy | null = null;
    let bestDist = 135;
    for (const e of this.getEnemies()) {
      if (!e.active || e.isDead) continue;
      const dx = (e.x - this.x) * dir;
      if (dx < -20 || dx > 135 || Math.abs(e.y - this.y) > 95) continue;
      const d = Math.hypot(e.x - this.x, e.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        primary = e;
      }
    }

    let hitAny = false;
    if (primary) {
      if (primary.takeDamage(95 + this.bonusDamage, dir * 720, -210, true, true)) {
        this.registerCombatHit();
        hitAny = true;
        if (primary.active && !primary.isDead) primary.applyStun(1800);
      }
    }

    // Collateral knockback shockwave behind the Haymaker punch
    for (const e of this.getEnemies()) {
      if (!e.active || e.isDead || e === primary) continue;
      const dx = (e.x - this.x) * dir;
      if (dx >= -10 && dx <= 170 && Math.abs(e.y - this.y) <= 95) {
        if (e.takeDamage(55 + this.bonusDamage, dir * 420, -140, true, true)) {
          this.registerCombatHit();
          hitAny = true;
        }
      }
    }

    if (hitAny) {
      this.vfx.triggerHitstop(52);
    }
  }

  private endAvatar(): void {
    this.avatarMs = 0;
    this.maxHp = this.baseMaxHp;
    this.hp = Math.min(this.hp, this.maxHp);
    this.setScale(1);
    this.clearTint();
    this.snapAboveSolidFloor();
  }

  private startIronGuard(input: PlayerInputState): void {
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.guardDir = moveDir !== 0 ? moveDir : this.facingRight ? 1 : -1;
    this.facingRight = this.guardDir > 0;
    this.setFlipX(!this.facingRight);
    this.shiftCooldownMs = this.cfg.shiftAbility.cooldownMs;
    this.guardMs = this.cfg.shiftAbility.durationMs;
    this.invulnTimerMs = Math.max(this.invulnTimerMs, this.cfg.shiftAbility.iframeMs);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(this.guardDir * this.cfg.shiftAbility.dashSpeed, 0);
    audioSystem.playDash(false);
    this.play('sg_shift', true);
  }

  private updateIronGuard(dtMs: number): void {
    this.guardMs -= dtMs;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(this.guardDir * this.cfg.shiftAbility.dashSpeed, 0);
    if (this.guardMs <= 0) {
      this.guardMs = 0;
      body.setAllowGravity(true);
      body.setVelocityX(this.guardDir * 80);
      this.snapAboveSolidFloor();
    }
  }

  private clearHammers(): void {
    for (const h of this.hammers) h.sprite.destroy();
    this.hammers = [];
  }

  public override destroy(fromScene?: boolean): void {
    this.clearHammers();
    super.destroy(fromScene);
  }
}
