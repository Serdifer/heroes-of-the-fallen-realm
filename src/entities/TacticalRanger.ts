import Phaser from 'phaser';
import { COLORS } from '../config/gameConfig';
import { TACTICAL_RANGER_CONFIG } from '../config/tacticalRanger';
import { getTalentTiersForHero, getXpForLevel } from '../config/talents';
import { audioSystem } from '../systems/AudioSystem';
import type { VFXSystem } from '../systems/VFXSystem';
import type {
  AbilityCooldownState,
  HeroResourceHud,
  PlayerCarryoverState,
  TacticalRangerConfig,
  TalentId,
  TalentTierDef,
  UltimateChoice
} from '../types/game';
import type { Enemy } from './Enemy';
import type { DamageKind, PlayableHero, PlayerInputState } from './Hero';

interface PlasmaShot {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  damage: number;
  piercing: boolean;
  isPepper: boolean;
  knockbackX: number;
  traveled: number;
  maxRange: number;
  hitSet: Set<Enemy>;
}

/**
 * Hero 5: The Tactical Ranger (Raynor-inspired Sustained Ranged Fighter).
 * Passive Give 'Em Some Pepper (4-pip splash shot), Q Penetrating Round knockback,
 * W Inspire golden atk/move speed aura, E Adrenaline Rush heal, R Hyperion gunship, SHIFT Slide.
 */
export class TacticalRanger extends Phaser.Physics.Arcade.Sprite implements PlayableHero {
  public readonly heroId = 'tactical_ranger' as const;
  public readonly heroName = 'THE TACTICAL RANGER';
  public readonly cfg: TacticalRangerConfig = TACTICAL_RANGER_CONFIG;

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

  private invulnTimerMs = 0;
  private hurtLockMs = 0;
  private shootAnimLockMs = 0;

  private attackBufferMs = 0;
  private qBufferMs = 0;
  private wBufferMs = 0;
  private eBufferMs = 0;
  private shiftBufferMs = 0;

  private comboCount = 0;
  private comboTimerMs = 0;
  private readonly comboMaxMs = 3200;

  // Passive: 4-pip Give 'Em Some Pepper counter
  private pepperCounter = 0;
  private recoilMs = 0;
  private recoilDurationMs = 130;
  private recoilScaleX = 1;
  private recoilScaleY = 1;
  private muzzleFlashMs = 0;

  private basicCooldownMs = 0;
  private qCooldownMs = 0;
  private wCooldownMs = 0;
  private eCooldownMs = 0;
  private rCooldownMs = 0;
  private shiftCooldownMs = 0;

  private inspireMs = 0;
  private armorBuffMs = 0;
  private slideMs = 0;
  private slideDir = 1;

  // Hyperion Gunship flyover
  private hyperionShip: Phaser.GameObjects.Image | null = null;
  private hyperionMs = 0;
  private hyperionStrikeMs = 0;

  // Banshee Raider escort gunship (R2)
  private raiderSprite: Phaser.GameObjects.Sprite | null = null;
  private raiderMs = 0;
  private raiderFireMs = 0;

  private shots: PlasmaShot[] = [];

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    vfx: VFXSystem,
    getEnemies: () => Enemy[],
    getFloorTopAt: (x: number, refBottomY: number) => number | null,
    isSolidAt: (x: number, y: number) => boolean = () => false
  ) {
    super(scene, x, y, 'tactical_ranger', 0);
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
    body.setSize(36, 72, false);
    body.setOffset(40, 43);
    body.setCollideWorldBounds(true);
    body.setMaxVelocity(900, this.cfg.movement.maxFallSpeed);
    this.play('tr_idle');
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

  public snapAboveSolidFloor(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (!body || !body.enable) return;
    const bottomY = this.y + 56;
    const floorTop = this.getFloorTopAt(this.x, bottomY);
    if (floorTop !== null && bottomY > floorTop && bottomY <= floorTop + 40) {
      this.setY(floorTop - 56);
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
    if (id === 'ult_hyperion') {
      this.ultimateChoice = 'hyperion';
      this.rCooldownMs = 0;
    } else if (id === 'ult_raiders') {
      this.ultimateChoice = 'raiders';
      this.rCooldownMs = 0;
    } else if (id === 'tr_behemoth_armor') {
      this.baseMaxHp += 45;
      this.maxHp += 45;
      this.hp = Math.min(this.maxHp, this.hp + 45);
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
      this.baseMaxHp += 18;
      this.maxHp += 18;
      this.bonusDamage += 2;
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
      this.bonusDamage += 2;
      audioSystem.playChime();
      this.vfx.spawnShockwave(this.x, this.y + 34, COLORS.amber, 1.4);
      this.vfx.spawnBurst(this.x, this.y - 6, COLORS.gold, 16, 42);
      this.vfx.spawnFloatingText(this.x, this.y - 54, `LEVEL ${this.level}!`, 0xffe47a);
      needed = this.getXpToNextLevel();
    }
  }

  public isDropThroughActive(): boolean {
    return this.dropThroughTimerMs > 0;
  }
  public isPhasingThroughEnemies(): boolean {
    return this.slideMs > 0 || this.invulnTimerMs > 0;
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
    return 'hud_portrait_ranger';
  }

  public getStatusBuffs(): string[] {
    const buffs: string[] = [];
    if (this.inspireMs > 0) buffs.push(`INSPIRE ${(this.inspireMs / 1000).toFixed(0)}S`);
    if (this.armorBuffMs > 0) buffs.push('ARMOR');
    if (this.hyperionMs > 0) buffs.push('HYPERION');
    if (this.raiderMs > 0) buffs.push(`BANSHEE ${(this.raiderMs / 1000).toFixed(0)}S`);
    return buffs;
  }

  public getHeroResourceHud(): HeroResourceHud {
    const maxPips = this.hasTalent('tr_exterminator') ? 3 : this.cfg.passive.shotsPerPepper;
    return {
      label: 'PEPPER',
      current: Math.min(this.pepperCounter, maxPips),
      max: maxPips,
      style: 'pips',
      color: 0xffae33,
      fullColor: 0xffe97a
    };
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
    this.clearEffects();
    this.maxHp = this.baseMaxHp;
    this.hp = this.maxHp;
    this.inspireMs = 0;
    this.armorBuffMs = 0;
    this.slideMs = 0;
    this.comboCount = 0;
    this.setPosition(x, y);
    this.setVisible(true);
    this.setAlpha(1);
    this.clearTint();
    this.invulnTimerMs = 900;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setEnable(true);
    body.setAllowGravity(true);
    body.setVelocity(0, 0);
    this.snapAboveSolidFloor();
  }

  public takeDamage(amount: number, sourceX: number, _kind: DamageKind = 'melee'): boolean {
    if (this.isDead || this.invulnTimerMs > 0 || this.slideMs > 0) return false;
    const finalDmg = this.armorBuffMs > 0 ? Math.max(1, Math.round(amount * 0.65)) : amount;
    this.hp = Math.max(0, this.hp - finalDmg);
    this.invulnTimerMs = this.cfg.invulnerabilityMs;
    this.hurtLockMs = 135;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(true);
    body.setVelocity((this.x >= sourceX ? 1 : -1) * 125, -115);

    audioSystem.playHurt();
    this.vfx.spawnDamageNumber(this.x, this.y - 26, finalDmg, 'playerHurt');
    this.vfx.spawnBurst(this.x, this.y, COLORS.crimson, 8, 22);

    // Auto-trigger E (Adrenaline Rush) panic stim if HP drops below 25% while off cooldown!
    if (this.hp > 0 && this.hp / this.maxHp < this.cfg.eAbility.autoTriggerRatio && this.eCooldownMs <= 0) {
      this.triggerAdrenalineRush();
    }

    if (this.hp <= 0) this.die();
    return true;
  }

  private die(): void {
    this.isDead = true;
    this.comboCount = 0;
    this.clearEffects();
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.setEnable(false);
    this.setVisible(false);
    this.vfx.spawnBurst(this.x, this.y, COLORS.amber, 18, 36);
    audioSystem.playEnemyDeath();
  }

  public getAbilityStates(): AbilityCooldownState[] {
    const qTotalCd = this.hasTalent('tr_heavy_slugs')
      ? Math.max(3500, this.cfg.qAbility.cooldownMs - 2500)
      : this.cfg.qAbility.cooldownMs;
    const ultLocked = this.ultimateChoice === 'none';
    const isRaider = this.ultimateChoice === 'raiders';
    return [
      { key: 'q', keyLabel: 'Q', shortName: this.cfg.qAbility.name, iconKey: 'icon_ranger_q', remainingMs: Math.max(0, this.qCooldownMs), totalMs: qTotalCd },
      { key: 'w', keyLabel: 'W', shortName: this.cfg.wAbility.name, iconKey: 'icon_ranger_w', remainingMs: Math.max(0, this.wCooldownMs), totalMs: this.cfg.wAbility.cooldownMs, active: this.inspireMs > 0 },
      { key: 'e', keyLabel: 'E', shortName: this.cfg.eAbility.name, iconKey: 'icon_ranger_e', remainingMs: Math.max(0, this.eCooldownMs), totalMs: this.cfg.eAbility.cooldownMs, active: this.armorBuffMs > 0 },
      {
        key: 'r',
        keyLabel: 'R',
        shortName: ultLocked ? 'LVL 2' : isRaider ? 'BANSHEE' : this.cfg.rAbility.name,
        iconKey: isRaider ? 'icon_ranger_r2' : 'icon_ranger_r',
        remainingMs: Math.max(0, this.rCooldownMs),
        totalMs: isRaider ? 22000 : this.cfg.rAbility.cooldownMs,
        active: isRaider ? this.raiderMs > 0 : this.hyperionMs > 0,
        locked: ultLocked
      },
      { key: 'shift', keyLabel: 'SHFT', shortName: this.cfg.shiftAbility.name, iconKey: 'icon_ranger_shift', remainingMs: Math.max(0, this.shiftCooldownMs), totalMs: this.cfg.shiftAbility.cooldownMs, active: this.slideMs > 0 }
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
    this.shootAnimLockMs = Math.max(0, this.shootAnimLockMs - dtMs);
    this.dropThroughTimerMs = Math.max(0, this.dropThroughTimerMs - dtMs);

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

    if (this.inspireMs > 0) {
      this.inspireMs = Math.max(0, this.inspireMs - dtMs);
    }
    if (this.armorBuffMs > 0) {
      this.armorBuffMs = Math.max(0, this.armorBuffMs - dtMs);
    }

    // Crisp squash-and-stretch recoil recovery (zero Phaser tweens!)
    if (this.recoilMs > 0) {
      this.recoilMs = Math.max(0, this.recoilMs - dtMs);
      const t = this.recoilMs / Math.max(1, this.recoilDurationMs);
      this.setScale(1 + (this.recoilScaleX - 1) * t, 1 + (this.recoilScaleY - 1) * t);
    } else if (this.scaleX !== 1 || this.scaleY !== 1) {
      this.setScale(1, 1);
    }

    if (this.muzzleFlashMs > 0) {
      this.muzzleFlashMs = Math.max(0, this.muzzleFlashMs - dtMs);
      this.setTint(0xffe8a3);
    } else if (this.inspireMs > 0) {
      this.setTint(0xfff0b8);
    } else {
      this.clearTint();
    }

    this.updateShots(dtMs);
    this.updateHyperion(dtMs);
    this.updateBansheeRaider(dtMs);

    if (this.invulnTimerMs > 0 && this.slideMs <= 0) {
      this.setAlpha(Math.floor(this.scene.time.now / 55) % 2 === 0 ? 0.5 : 1);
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

    if (this.slideMs > 0) {
      this.slideMs -= dtMs;
      body.setVelocity(this.slideDir * this.cfg.shiftAbility.dashSpeed, 0);
      if (Math.random() < 0.55) this.vfx.spawnBurst(this.x - this.slideDir * 14, this.y + 44, COLORS.amber, 2, 12);
      if (this.slideMs <= 0) {
        this.slideMs = 0;
        body.setAllowGravity(true);
        body.setVelocityX(this.slideDir * 100);
        this.snapAboveSolidFloor();
      }
      return;
    }

    if (this.hurtLockMs <= 0) {
      if (this.shiftBufferMs > 0 && this.shiftCooldownMs <= 0) {
        this.shiftBufferMs = 0;
        this.startSlide(input);
        return;
      }
      if (input.rJustPressed && this.ultimateChoice !== 'none' && this.rCooldownMs <= 0) {
        if (this.ultimateChoice === 'raiders') {
          this.callBansheeRaider();
        } else {
          this.callHyperion();
        }
      }
      if (this.eBufferMs > 0 && this.eCooldownMs <= 0) {
        this.eBufferMs = 0;
        this.triggerAdrenalineRush();
      }
      if (this.wBufferMs > 0 && this.wCooldownMs <= 0) {
        this.wBufferMs = 0;
        this.activateInspire();
      }
      if (this.qBufferMs > 0 && this.qCooldownMs <= 0) {
        this.qBufferMs = 0;
        this.firePenetratingRound(input.cursorWorldX, input.cursorWorldY, input.aimWorldX !== null);
      }
      if ((this.attackBufferMs > 0 || input.attackHeld) && this.basicCooldownMs <= 0) {
        this.attackBufferMs = 0;
        this.fireRifleShot(input.cursorWorldX, input.cursorWorldY, input.aimWorldX !== null);
      }
    }

    if (this.hurtLockMs <= 0) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const speedMult = this.inspireMs > 0 ? this.cfg.wAbility.moveSpeedMult : 1;
      const maxSpeed = this.cfg.movement.maxSpeed * speedMult;
      const accel = onGround ? this.cfg.movement.groundAccel : this.cfg.movement.airAccel;
      const decel = onGround ? this.cfg.movement.groundDecel : this.cfg.movement.airDecel;

      if (moveDir !== 0) {
        if (this.shootAnimLockMs <= 0) this.facingRight = moveDir > 0;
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
    if (this.hurtLockMs > 0) this.play('tr_hurt', true);
    else if (this.shootAnimLockMs <= 0) {
      this.play(!onGround ? (body.velocity.y < 0 ? 'tr_jump' : 'tr_fall') : Math.abs(body.velocity.x) > 16 ? 'tr_run' : 'tr_idle', true);
    }
  }

  private resolveAim(cursorX: number, cursorY: number, useCursor: boolean): number {
    if (useCursor) {
      this.facingRight = cursorX >= this.x;
      this.setFlipX(!this.facingRight);
      return Phaser.Math.Angle.Between(this.x, this.y - 2, cursorX, cursorY);
    }
    const dir = this.facingRight ? 1 : -1;
    let best: Enemy | null = null;
    let bestDist = Infinity;
    for (const e of this.getEnemies()) {
      if (!e.active || e.isDead) continue;
      const dx = (e.x - this.x) * dir;
      if (dx < -14 || dx > 620) continue;
      const d = Math.hypot(e.x - this.x, e.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best ? Phaser.Math.Angle.Between(this.x, this.y - 2, best.x, best.y) : this.facingRight ? 0 : Math.PI;
  }

  private applyRecoilPunch(kickSpeed: number, sx: number, sy: number, durationMs: number): void {
    const dir = this.facingRight ? 1 : -1;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityX(body.velocity.x - dir * kickSpeed);
    this.recoilScaleX = sx;
    this.recoilScaleY = sy;
    this.recoilDurationMs = durationMs;
    this.recoilMs = durationMs;
    this.muzzleFlashMs = Math.min(90, durationMs);
  }

  private fireRifleShot(cursorX: number, cursorY: number, useCursor: boolean): void {
    const atkMult = this.cfg.wAbility.attackSpeedMult + (this.hasTalent('tr_giddy_up') ? 0.2 : 0);
    const cdMult = this.inspireMs > 0 ? 1 / atkMult : 1;
    this.basicCooldownMs = Math.round(this.cfg.basicAttack.cooldownMs * cdMult);
    this.shootAnimLockMs = 150;
    this.anims.play({ key: 'tr_shoot', startFrame: 0 }, false);

    const shotsNeeded = this.hasTalent('tr_exterminator') ? 3 : this.cfg.passive.shotsPerPepper;
    this.pepperCounter += 1;
    const isPepper = this.pepperCounter >= shotsNeeded;
    if (isPepper) this.pepperCounter = 0;

    const ang = this.resolveAim(cursorX, cursorY, useCursor);
    const dir = this.facingRight ? 1 : -1;
    const dmg = Math.round((this.cfg.basicAttack.damage + this.bonusDamage) * (isPepper ? 1 + this.cfg.passive.splashBonusRatio : 1));
    const sprite = this.scene.add
      .image(this.x + Math.cos(ang) * 28, this.y + Math.sin(ang) * 28, isPepper ? 'fx_pepper_round' : 'fx_plasma_round')
      .setDepth(45)
      .setRotation(ang);

    this.shots.push({
      sprite,
      vx: Math.cos(ang) * this.cfg.basicAttack.speed,
      vy: Math.sin(ang) * this.cfg.basicAttack.speed,
      damage: dmg,
      piercing: false,
      isPepper,
      knockbackX: isPepper ? 160 : this.cfg.basicAttack.knockbackX,
      traveled: 0,
      maxRange: this.cfg.basicAttack.range,
      hitSet: new Set()
    });
    audioSystem.playHit(isPepper);
    this.vfx.spawnBurst(sprite.x, sprite.y, COLORS.amber, isPepper ? 8 : 3, isPepper ? 18 : 12);
    if (isPepper) {
      // Tactile 4th-shot Pepper recoil punch + shell sparks + golden muzzle flare
      this.applyRecoilPunch(145, 0.9, 1.08, 130);
      this.vfx.spawnShockwave(sprite.x, sprite.y, COLORS.gold, 0.72);
      this.vfx.spawnBurst(this.x - dir * 10, this.y - 2, COLORS.gold, 3, 18);
    }
  }

  private firePenetratingRound(cursorX: number, cursorY: number, useCursor: boolean): void {
    this.qCooldownMs = this.hasTalent('tr_heavy_slugs')
      ? Math.max(3500, this.cfg.qAbility.cooldownMs - 2500)
      : this.cfg.qAbility.cooldownMs;
    this.shootAnimLockMs = 240;
    this.anims.play({ key: 'tr_q', startFrame: 0 }, false);

    const ang = this.resolveAim(cursorX, cursorY, useCursor);
    const dir = this.facingRight ? 1 : -1;
    const sprite = this.scene.add.image(this.x + Math.cos(ang) * 28, this.y, 'fx_penetrating_round').setDepth(46).setRotation(ang);
    this.shots.push({
      sprite,
      vx: Math.cos(ang) * this.cfg.qAbility.speed,
      vy: Math.sin(ang) * this.cfg.qAbility.speed,
      damage: this.cfg.qAbility.damage + this.bonusDamage,
      piercing: true,
      isPepper: false,
      knockbackX: this.cfg.qAbility.knockbackX,
      traveled: 0,
      maxRange: this.cfg.qAbility.range,
      hitSet: new Set()
    });
    // Heavy Q recoil punch + boot-skid sparks + barrel blast ring
    this.applyRecoilPunch(270, 0.84, 1.12, 180);
    this.vfx.spawnShockwave(this.x + dir * 28, this.y, COLORS.cyan, 1.05);
    this.vfx.spawnBurst(this.x + dir * 28, this.y, COLORS.amber, 7, 22);
    this.vfx.spawnBurst(this.x - dir * 12, this.y + 44, 0xffe0a3, 4, 16);
    audioSystem.playDash(true);
  }

  private activateInspire(): void {
    this.wCooldownMs = this.cfg.wAbility.cooldownMs;
    this.inspireMs = this.cfg.wAbility.durationMs + (this.hasTalent('tr_giddy_up') ? 2500 : 0);
    this.shootAnimLockMs = 260;
    this.anims.play({ key: 'tr_w', startFrame: 0 }, false);
    audioSystem.playChime();
    this.vfx.spawnShockwave(this.x, this.y + 38, COLORS.gold, 1.6);
    this.vfx.spawnFloatingText(this.x, this.y - 52, 'INSPIRE!', 0xffe47a);
  }

  private triggerAdrenalineRush(): void {
    this.eCooldownMs = this.cfg.eAbility.cooldownMs;
    this.shootAnimLockMs = 240;
    this.anims.play({ key: 'tr_e', startFrame: 0 }, false);
    const fightOrFlight = this.hasTalent('tr_fight_or_flight');
    this.heal(this.cfg.eAbility.healAmount + (fightOrFlight ? 20 : 0), true);
    if (fightOrFlight) {
      this.armorBuffMs = 3000;
    }
    audioSystem.playEvade();
    this.vfx.spawnBurst(this.x, this.y, COLORS.felGreen, 14, 30);
    this.vfx.spawnFloatingText(this.x, this.y - 48, 'ADRENALINE!', 0x85ffac);
  }

  private callBansheeRaider(): void {
    this.rCooldownMs = 22000;
    this.raiderMs = 14000;
    this.raiderFireMs = 250;

    if (this.raiderSprite) this.raiderSprite.destroy();
    const dir = this.facingRight ? 1 : -1;
    this.raiderSprite = this.scene.add
      .sprite(this.x - dir * 56, this.y - 68, 'fx_banshee_sheet', 0)
      .setDepth(42)
      .setAlpha(0.95);
    this.raiderSprite.play('fx_banshee_anim');
    audioSystem.playShadowForm();
    this.vfx.spawnShockwave(this.raiderSprite.x, this.raiderSprite.y + 12, 0x6ceeff, 1.25);
    this.vfx.spawnFloatingText(this.x, this.y - 56, 'BANSHEE RAIDER!', 0x6ceeff);
  }

  private updateBansheeRaider(dtMs: number): void {
    if (!this.raiderSprite || this.raiderMs <= 0) return;

    this.raiderMs -= dtMs;
    const dir = this.facingRight ? 1 : -1;
    const targetX = this.x - dir * 58;
    const targetY = this.y - 72 + Math.sin(this.scene.time.now * 0.006) * 7;
    const steer = 1 - Math.exp(-7 * (dtMs / 1000));
    this.raiderSprite.x += (targetX - this.raiderSprite.x) * steer;
    this.raiderSprite.y += (targetY - this.raiderSprite.y) * steer;
    this.raiderSprite.setFlipX(!this.facingRight);

    this.raiderFireMs -= dtMs;
    if (this.raiderFireMs <= 0) {
      this.raiderFireMs = 520;
      let nearest: Enemy | null = null;
      let bestDist = 500;
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead) continue;
        const d = Phaser.Math.Distance.Between(this.raiderSprite.x, this.raiderSprite.y, e.x, e.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = e;
        }
      }
      if (nearest) {
        const ang = Phaser.Math.Angle.Between(this.raiderSprite.x, this.raiderSprite.y, nearest.x, nearest.y);
        this.raiderSprite.setFlipX(Math.cos(ang) < 0);
        const sprite = this.scene.add
          .image(this.raiderSprite.x + Math.cos(ang) * 16, this.raiderSprite.y + Math.sin(ang) * 16, 'fx_plasma_round')
          .setDepth(45)
          .setRotation(ang)
          .setTint(0x6ceeff);
        this.shots.push({
          sprite,
          vx: Math.cos(ang) * 680,
          vy: Math.sin(ang) * 680,
          damage: 22 + this.bonusDamage,
          piercing: false,
          isPepper: false,
          knockbackX: 40,
          traveled: 0,
          maxRange: 560,
          hitSet: new Set()
        });
        audioSystem.playHit(false);
        this.vfx.spawnBurst(sprite.x, sprite.y, 0x6ceeff, 3, 12);
      }
    }

    if (this.raiderMs <= 0) {
      this.raiderMs = 0;
      this.vfx.spawnBurst(this.raiderSprite.x, this.raiderSprite.y, 0x6ceeff, 12, 26);
      this.raiderSprite.destroy();
      this.raiderSprite = null;
    }
  }

  private callHyperion(): void {
    this.rCooldownMs = this.cfg.rAbility.cooldownMs;
    this.hyperionMs = this.cfg.rAbility.durationMs;
    this.hyperionStrikeMs = 200;

    if (this.hyperionShip) this.hyperionShip.destroy();
    this.hyperionShip = this.scene.add
      .image(this.x - 280, 96, 'fx_hyperion_ship')
      .setDepth(54)
      .setAlpha(0.95);
    audioSystem.playShadowForm();
    this.vfx.spawnFloatingText(this.x, this.y - 56, 'HYPERION INBOUND!', 0xffb86c);
  }

  private updateHyperion(dtMs: number): void {
    if (!this.hyperionShip || this.hyperionMs <= 0) return;
    this.hyperionMs -= dtMs;
    this.hyperionShip.x += (dtMs / 1000) * 145;
    this.hyperionStrikeMs -= dtMs;

    if (this.hyperionStrikeMs <= 0) {
      this.hyperionStrikeMs = this.cfg.rAbility.strikeIntervalMs;
      // Pick closest enemy below Hyperion or bomb ahead of player
      let target: Enemy | null = null;
      let best = 480;
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead) continue;
        const d = Math.abs(e.x - this.hyperionShip.x);
        if (d < best) {
          best = d;
          target = e;
        }
      }
      const strikeX = target ? target.x : this.hyperionShip.x + Phaser.Math.Between(-90, 90);
      const strikeY = target ? target.y + 18 : (this.getFloorTopAt(strikeX, 520) ?? 468);

      this.vfx.spawnLaserBeam(strikeX, 96, strikeY, 0xffae33);
      this.vfx.spawnShockwave(strikeX, strikeY, COLORS.amber, 1.5);
      this.vfx.spawnBurst(strikeX, strikeY - 6, COLORS.crimson, 10, 32);
      this.vfx.cameraShake(0.004, 80);
      audioSystem.playHit(true);

      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead) continue;
        if (Math.abs(e.x - strikeX) <= this.cfg.rAbility.strikeRadius) {
          if (e.takeDamage(this.cfg.rAbility.strikeDamage + this.bonusDamage, 0, -45, true)) {
            this.registerCombatHit();
          }
        }
      }
    }

    if (this.hyperionMs <= 0) {
      this.hyperionShip.destroy();
      this.hyperionShip = null;
    }
  }

  private startSlide(input: PlayerInputState): void {
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.slideDir = moveDir !== 0 ? moveDir : this.facingRight ? 1 : -1;
    this.facingRight = this.slideDir > 0;
    this.setFlipX(!this.facingRight);
    this.shiftCooldownMs = this.cfg.shiftAbility.cooldownMs;
    this.slideMs = this.cfg.shiftAbility.durationMs;
    this.invulnTimerMs = Math.max(this.invulnTimerMs, this.cfg.shiftAbility.iframeMs);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(this.slideDir * this.cfg.shiftAbility.dashSpeed, 0);
    audioSystem.playDash(false);
    this.play('tr_slide', true);
  }

  private updateShots(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      const prevX = s.sprite.x;
      const prevY = s.sprite.y;
      s.sprite.x += s.vx * dt;
      s.sprite.y += s.vy * dt;
      s.traveled += Math.hypot(s.vx * dt, s.vy * dt);

      let hitWall = false;
      for (const t of [0.35, 0.7, 1]) {
        const sx = prevX + (s.sprite.x - prevX) * t;
        const sy = prevY + (s.sprite.y - prevY) * t;
        if (this.isSolidAt(sx, sy)) {
          this.vfx.spawnBurst(sx, sy, s.piercing ? COLORS.cyan : COLORS.amber, s.isPepper || s.piercing ? 8 : 5, 18);
          if (s.isPepper) {
            this.vfx.spawnShockwave(sx, sy, COLORS.amber, 0.85);
          }
          s.sprite.destroy();
          this.shots.splice(i, 1);
          hitWall = true;
          break;
        }
      }
      if (hitWall) continue;

      let remove = s.traveled >= s.maxRange;
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead || s.hitSet.has(e)) continue;
        if (Phaser.Math.Distance.Between(s.sprite.x, s.sprite.y, e.x, e.y) <= (e.isBoss ? 88 : 30)) {
          s.hitSet.add(e);
          const isCC = e.isStunned() || e.isChilled();
          const aceBoost = this.hasTalent('tr_ace_in_the_hole') && isCC;
          const hitDmg = aceBoost ? Math.round(s.damage * 1.35) : s.damage;
          if (e.takeDamage(hitDmg, Math.sign(s.vx) * s.knockbackX, s.piercing ? -125 : -20, s.isPepper || s.piercing || aceBoost, s.piercing)) {
            this.registerCombatHit();
            if (s.piercing && e.active && !e.isDead) {
              if (this.hasTalent('tr_ace_in_the_hole')) e.applySlow(2800, 'SLOWED', 0x7ceeff);
              if (this.hasTalent('tr_heavy_slugs')) e.applyStun(1100);
            }
            if (s.isPepper && this.hasTalent('tr_behemoth_armor')) {
              this.heal(5, true);
            }
          }
          if (s.isPepper) {
            const splashRadius = Math.round(this.cfg.passive.splashRadius * (this.hasTalent('tr_exterminator') ? 1.45 : 1));
            this.vfx.spawnShockwave(e.x, e.y + 10, COLORS.amber, this.hasTalent('tr_exterminator') ? 1.75 : 1.35);
            for (const other of this.getEnemies()) {
              if (!other.active || other.isDead || other === e) continue;
              if (Phaser.Math.Distance.Between(e.x, e.y, other.x, other.y) <= splashRadius) {
                if (other.takeDamage(Math.round(hitDmg * 0.6), Math.sign(other.x - e.x || 1) * 70, -18, true)) {
                  this.registerCombatHit();
                }
              }
            }
          }
          this.vfx.spawnBurst(s.sprite.x, s.sprite.y, COLORS.amber, 5, 16);
          if (!s.piercing) {
            remove = true;
            break;
          }
        }
      }
      if (remove) {
        s.sprite.destroy();
        this.shots.splice(i, 1);
      }
    }
  }

  private clearEffects(): void {
    for (const s of this.shots) s.sprite.destroy();
    this.shots = [];
    if (this.hyperionShip) {
      this.hyperionShip.destroy();
      this.hyperionShip = null;
    }
    this.hyperionMs = 0;
    if (this.raiderSprite) {
      this.raiderSprite.destroy();
      this.raiderSprite = null;
    }
    this.raiderMs = 0;
  }

  public override destroy(fromScene?: boolean): void {
    this.clearEffects();
    super.destroy(fromScene);
  }
}
