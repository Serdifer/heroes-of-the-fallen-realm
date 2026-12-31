import Phaser from 'phaser';
import { DEMON_ARCHER_CONFIG } from '../config/demonArcher';
import { COLORS } from '../config/gameConfig';
import { getTalentTiersForHero, getXpForLevel } from '../config/talents';
import { audioSystem } from '../systems/AudioSystem';
import type { VFXSystem } from '../systems/VFXSystem';
import type {
  AbilityCooldownState,
  DemonArcherConfig,
  HeroResourceHud,
  PlayerCarryoverState,
  TalentId,
  TalentTierDef,
  UltimateChoice
} from '../types/game';
import type { Enemy } from './Enemy';
import type { DamageKind, PlayableHero, PlayerInputState } from './Hero';

interface ArcherBolt {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  damage: number;
  bouncesLeft: number;
  bounceDamage: number;
  traveled: number;
  maxRange: number;
  empowered: boolean;
  hitSet: Set<Enemy>;
  appliesChill?: boolean;
  isBasic?: boolean;
  explosiveRadius?: number;
}

interface VengeanceWave {
  delayMs: number;
  x: number;
  dir: number;
  active: boolean;
  sprite: Phaser.GameObjects.Sprite | null;
  y: number;
  targetY: number;
}

interface CaltropTrap {
  sprite: Phaser.GameObjects.Image;
  lifeMs: number;
}

/**
 * Hero 4: The Demon Archer (Valla-inspired Agile Marksman).
 * Passive Hatred (0..10 stacks), rapid Dual Crossbows, Q Hungering Arrow bouncing bolt,
 * W Multishot 5-bolt fan, E Vault empowering dash, R Strafe mobile storm, SHIFT Quickstep.
 */
export class DemonArcher extends Phaser.Physics.Arcade.Sprite implements PlayableHero {
  public readonly heroId = 'demon_archer' as const;
  public readonly heroName = 'THE DEMON ARCHER';
  public readonly cfg: DemonArcherConfig = DEMON_ARCHER_CONFIG;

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

  // Passive: Hatred stacks
  private hatredStacks = 0;
  private hatredDecayMs = 0;
  private vaultEmpowered = false;
  private glowPulseMs = 0;

  private basicCooldownMs = 0;
  private qCooldownMs = 0;
  private wCooldownMs = 0;
  private eCooldownMs = 0;
  private rCooldownMs = 0;
  private shiftCooldownMs = 0;

  private dashMs = 0;
  private dashDir = 1;
  private dashSpeed = 0;
  private strafeMs = 0;
  private strafeFireMs = 0;
  private caltropDropTimerMs = 0;
  private caltropsRemaining = 0;
  private bolts: ArcherBolt[] = [];
  private vengeanceWaves: VengeanceWave[] = [];
  private caltrops: CaltropTrap[] = [];

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    vfx: VFXSystem,
    getEnemies: () => Enemy[],
    getFloorTopAt: (x: number, refBottomY: number) => number | null,
    isSolidAt: (x: number, y: number) => boolean = () => false
  ) {
    super(scene, x, y, 'demon_archer', 0);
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
    body.setSize(32, 72, false);
    body.setOffset(42, 43);
    body.setCollideWorldBounds(true);
    body.setMaxVelocity(960, this.cfg.movement.maxFallSpeed);
    this.play('da_idle');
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
    if (id === 'ult_strafe') {
      this.ultimateChoice = 'strafe';
      this.rCooldownMs = 0;
    } else if (id === 'ult_rain_of_vengeance') {
      this.ultimateChoice = 'rain_of_vengeance';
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
      this.baseMaxHp += 15;
      this.maxHp += 15;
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
      this.baseMaxHp += 15;
      this.maxHp += 15;
      this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.35));
      this.bonusDamage += 2;
      audioSystem.playChime();
      this.vfx.spawnShockwave(this.x, this.y + 34, COLORS.violet, 1.4);
      this.vfx.spawnBurst(this.x, this.y - 6, COLORS.crimson, 16, 42);
      this.vfx.spawnFloatingText(this.x, this.y - 54, `LEVEL ${this.level}!`, 0xffe47a);
      needed = this.getXpToNextLevel();
    }
  }

  public isDropThroughActive(): boolean {
    return this.dropThroughTimerMs > 0;
  }
  public isPhasingThroughEnemies(): boolean {
    return this.dashMs > 0 || this.invulnTimerMs > 0;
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
    return 'hud_portrait_archer';
  }

  public getStatusBuffs(): string[] {
    const buffs: string[] = [];
    if (this.vaultEmpowered) buffs.push('EMPOWERED');
    if (this.strafeMs > 0) buffs.push(`STRAFE ${(this.strafeMs / 1000).toFixed(1)}S`);
    return buffs;
  }

  public getHeroResourceHud(): HeroResourceHud {
    return {
      label: 'HATRED',
      current: this.hatredStacks,
      max: this.cfg.passive.maxStacks,
      style: 'bar',
      color: 0xd62b4d,
      fullColor: 0xff6bff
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
    this.clearBolts();
    this.maxHp = this.baseMaxHp;
    this.hp = this.maxHp;
    this.hatredStacks = 0;
    this.vaultEmpowered = false;
    this.strafeMs = 0;
    this.dashMs = 0;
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
    if (this.isDead || this.invulnTimerMs > 0 || this.dashMs > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimerMs = this.cfg.invulnerabilityMs;
    this.hurtLockMs = 140;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(true);
    body.setVelocity((this.x >= sourceX ? 1 : -1) * 135, -125);
    audioSystem.playHurt();
    this.vfx.spawnDamageNumber(this.x, this.y - 26, amount, 'playerHurt');
    this.vfx.spawnBurst(this.x, this.y, COLORS.crimson, 8, 22);
    if (this.hp <= 0) this.die();
    return true;
  }

  private die(): void {
    this.isDead = true;
    this.comboCount = 0;
    this.strafeMs = 0;
    this.clearBolts();
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.setEnable(false);
    this.setVisible(false);
    this.vfx.spawnBurst(this.x, this.y, COLORS.violet, 18, 36);
    audioSystem.playEnemyDeath();
  }

  public getAbilityStates(): AbilityCooldownState[] {
    const eTotalCd = this.hasTalent('da_caltrops')
      ? Math.max(3500, this.cfg.eAbility.cooldownMs - 3000)
      : this.cfg.eAbility.cooldownMs;
    const ultLocked = this.ultimateChoice === 'none';
    const isRain = this.ultimateChoice === 'rain_of_vengeance';

    return [
      { key: 'q', keyLabel: 'Q', shortName: this.cfg.qAbility.name, iconKey: 'icon_archer_q', remainingMs: Math.max(0, this.qCooldownMs), totalMs: this.cfg.qAbility.cooldownMs },
      { key: 'w', keyLabel: 'W', shortName: this.cfg.wAbility.name, iconKey: 'icon_archer_w', remainingMs: Math.max(0, this.wCooldownMs), totalMs: this.cfg.wAbility.cooldownMs },
      { key: 'e', keyLabel: 'E', shortName: this.cfg.eAbility.name, iconKey: 'icon_archer_e', remainingMs: Math.max(0, this.eCooldownMs), totalMs: eTotalCd, active: this.vaultEmpowered },
      {
        key: 'r',
        keyLabel: 'R',
        shortName: ultLocked ? 'LVL 2' : isRain ? 'RAIN' : this.cfg.rAbility.name,
        iconKey: isRain ? 'icon_archer_r2' : 'icon_archer_r',
        remainingMs: Math.max(0, this.rCooldownMs),
        totalMs: isRain ? 20000 : this.cfg.rAbility.cooldownMs,
        active: isRain ? this.vengeanceWaves.length > 0 : this.strafeMs > 0,
        locked: ultLocked
      },
      { key: 'shift', keyLabel: 'SHFT', shortName: this.cfg.shiftAbility.name, iconKey: 'icon_archer_shift', remainingMs: Math.max(0, this.shiftCooldownMs), totalMs: this.cfg.shiftAbility.cooldownMs, active: this.dashMs > 0 }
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

    // Hatred decay + crimson/violet rim sparks when stacks >= 5
    if (this.hatredStacks > 0) {
      this.hatredDecayMs -= dtMs;
      if (this.hatredDecayMs <= 0) {
        this.hatredStacks = Math.max(0, this.hatredStacks - 1);
        this.hatredDecayMs = 750;
      }
      if (this.hatredStacks >= 5) {
        this.glowPulseMs -= dtMs;
        if (this.glowPulseMs <= 0) {
          this.glowPulseMs = 160;
          this.vfx.spawnBurst(this.x + Phaser.Math.Between(-12, 12), this.y + Phaser.Math.Between(-16, 12), 0xff4d7a, 1, 12);
        }
      }
    }

    this.updateBolts(dtMs);
    this.updateVengeanceWaves(dtMs);
    this.updateCaltrops(dtMs);

    if (this.strafeMs > 0) {
      this.strafeMs = Math.max(0, this.strafeMs - dtMs);
      this.strafeFireMs -= dtMs;
      if (this.strafeFireMs <= 0) {
        this.strafeFireMs = this.cfg.rAbility.fireIntervalMs;
        this.fireStrafeShot();
      }
    }

    if (this.invulnTimerMs > 0 && this.dashMs <= 0) {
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

    if (this.dashMs > 0) {
      this.dashMs -= dtMs;
      body.setVelocity(this.dashDir * this.dashSpeed, 0);
      if (this.caltropsRemaining > 0) {
        this.caltropDropTimerMs -= dtMs;
        if (this.caltropDropTimerMs <= 0) {
          this.caltropDropTimerMs = 55;
          this.caltropsRemaining -= 1;
          this.spawnCaltrop(this.x, this.y + 52);
        }
      }
      if (Math.random() < 0.5) this.vfx.spawnAfterimage(this, COLORS.crimson, 0.5);
      if (this.dashMs <= 0) {
        this.dashMs = 0;
        this.caltropsRemaining = 0;
        body.setAllowGravity(true);
        body.setVelocityX(this.dashDir * 120);
        this.snapAboveSolidFloor();
      }
      return;
    }

    if (this.hurtLockMs <= 0) {
      if (this.shiftBufferMs > 0 && this.shiftCooldownMs <= 0) {
        this.shiftBufferMs = 0;
        this.startDash(input, false);
        return;
      }
      if (this.eBufferMs > 0 && this.eCooldownMs <= 0) {
        this.eBufferMs = 0;
        this.startDash(input, true);
        return;
      }
      if (input.rJustPressed && this.ultimateChoice !== 'none' && this.rCooldownMs <= 0) {
        if (this.ultimateChoice === 'rain_of_vengeance') {
          this.castRainOfVengeance(input.aimWorldX);
        } else {
          this.startStrafe();
        }
      }
      if (this.wBufferMs > 0 && this.wCooldownMs <= 0) {
        this.wBufferMs = 0;
        this.castMultishot(input.cursorWorldX, input.cursorWorldY, input.aimWorldX !== null);
      }
      if (this.qBufferMs > 0 && this.qCooldownMs <= 0) {
        this.qBufferMs = 0;
        this.castHungeringArrow(input.cursorWorldX, input.cursorWorldY, input.aimWorldX !== null);
      }
      if ((this.attackBufferMs > 0 || input.attackHeld) && this.basicCooldownMs <= 0 && this.strafeMs <= 0) {
        this.attackBufferMs = 0;
        this.fireCrossbowBolt(input.cursorWorldX, input.cursorWorldY, input.aimWorldX !== null);
      }
    }

    if (this.hurtLockMs <= 0) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const speedMult = 1 + this.hatredStacks * this.cfg.passive.speedPerStack;
      const maxSpeed = this.cfg.movement.maxSpeed * speedMult;
      const accel = onGround ? this.cfg.movement.groundAccel : this.cfg.movement.airAccel;
      const decel = onGround ? this.cfg.movement.groundDecel : this.cfg.movement.airDecel;

      if (moveDir !== 0) {
        if (this.shootAnimLockMs <= 0 && this.strafeMs <= 0) this.facingRight = moveDir > 0;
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
    if (this.strafeMs > 0) this.play('da_strafe', true);
    else if (this.hurtLockMs > 0) this.play('da_hurt', true);
    else if (this.shootAnimLockMs <= 0) {
      this.play(!onGround ? (body.velocity.y < 0 ? 'da_jump' : 'da_fall') : Math.abs(body.velocity.x) > 16 ? 'da_run' : 'da_idle', true);
    }
  }

  private resolveAim(originX: number, originY: number, cursorX: number, cursorY: number, useCursor: boolean): number {
    if (useCursor) {
      this.facingRight = cursorX >= this.x;
      this.setFlipX(!this.facingRight);
      return Phaser.Math.Angle.Between(originX, originY, cursorX, cursorY);
    }
    const dir = this.facingRight ? 1 : -1;
    let best: Enemy | null = null;
    let bestDist = Infinity;
    for (const e of this.getEnemies()) {
      if (!e.active || e.isDead) continue;
      const dx = (e.x - originX) * dir;
      if (dx < -14 || dx > 560) continue;
      const d = Math.hypot(e.x - originX, e.y - originY);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best ? Phaser.Math.Angle.Between(originX, originY, best.x, best.y) : this.facingRight ? 0 : Math.PI;
  }

  private fireCrossbowBolt(cursorX: number, cursorY: number, useCursor: boolean): void {
    const creed = this.hasTalent('da_creed_of_the_hunter');
    this.basicCooldownMs = Math.round(this.cfg.basicAttack.cooldownMs * (creed ? 0.75 : 1));
    this.shootAnimLockMs = 195;
    this.anims.play({ key: 'da_shoot', startFrame: 0 }, false);

    // Build Hatred stack
    this.hatredStacks = Math.min(this.cfg.passive.maxStacks, this.hatredStacks + 1);
    this.hatredDecayMs = this.cfg.passive.decayMs;

    const empowered = this.vaultEmpowered;
    this.vaultEmpowered = false;

    const ang = this.resolveAim(this.x, this.y - 4, cursorX, cursorY, useCursor);
    const dmgPerStack = this.cfg.passive.damagePerStack * (creed ? 1.3 : 1);
    const hatredMult = 1 + this.hatredStacks * dmgPerStack;
    const dmg = Math.round((this.cfg.basicAttack.damage + this.bonusDamage) * hatredMult * (empowered ? this.cfg.eAbility.empoweredMult : 1));
    const speed = this.cfg.basicAttack.speed * (empowered ? 1.25 : 1);

    const sprite = this.scene.add
      .image(this.x + Math.cos(ang) * 20, this.y - 4 + Math.sin(ang) * 20, empowered ? 'fx_hungering_arrow' : 'fx_violet_bolt')
      .setDepth(45)
      .setRotation(ang);

    this.bolts.push({
      sprite,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      damage: dmg,
      bouncesLeft: 0,
      bounceDamage: 0,
      traveled: 0,
      maxRange: this.cfg.basicAttack.range * (empowered ? 1.4 : 1),
      empowered,
      hitSet: new Set(),
      isBasic: true
    });
    audioSystem.playSlash(0, empowered);
    this.vfx.spawnBurst(sprite.x, sprite.y, empowered ? 0xff5c7c : 0xd96bff, 3, 10);
  }

  private castHungeringArrow(cursorX: number, cursorY: number, useCursor: boolean): void {
    this.qCooldownMs = this.cfg.qAbility.cooldownMs;
    this.shootAnimLockMs = 190;
    this.anims.play({ key: 'da_q', startFrame: 0 }, false);

    const puncture = this.hasTalent('da_puncturing_arrow');
    const dmgMult = puncture ? 1.3 : 1;
    const ang = this.resolveAim(this.x, this.y - 4, cursorX, cursorY, useCursor);
    const sprite = this.scene.add.image(this.x + Math.cos(ang) * 22, this.y - 4, 'fx_hungering_arrow').setDepth(45).setRotation(ang);
    this.bolts.push({
      sprite,
      vx: Math.cos(ang) * this.cfg.qAbility.speed,
      vy: Math.sin(ang) * this.cfg.qAbility.speed,
      damage: Math.round((this.cfg.qAbility.damage + this.bonusDamage) * dmgMult),
      bouncesLeft: this.cfg.qAbility.bounces + (puncture ? 2 : 0),
      bounceDamage: Math.round((this.cfg.qAbility.bounceDamage + this.bonusDamage) * dmgMult),
      traveled: 0,
      maxRange: this.cfg.qAbility.range,
      empowered: true,
      hitSet: new Set()
    });
    audioSystem.playDash(true);
  }

  private castMultishot(cursorX: number, cursorY: number, useCursor: boolean): void {
    this.wCooldownMs = this.cfg.wAbility.cooldownMs;
    this.shootAnimLockMs = 200;
    this.anims.play({ key: 'da_w', startFrame: 0 }, false);

    const arsenal = this.hasTalent('da_arsenal');
    const frostShot = this.hasTalent('da_frost_shot');
    const base = this.resolveAim(this.x, this.y - 4, cursorX, cursorY, useCursor);
    const count = arsenal ? 7 : this.cfg.wAbility.boltCount;
    const dmg = Math.round((this.cfg.wAbility.damage + this.bonusDamage) * (frostShot ? 1.35 : 1));
    for (let i = 0; i < count; i++) {
      const ang = base + (i / (count - 1) - 0.5) * this.cfg.wAbility.spreadRad;
      const sprite = this.scene.add.image(this.x + Math.cos(ang) * 20, this.y - 4, 'fx_violet_bolt').setDepth(45).setRotation(ang);
      if (frostShot) sprite.setTint(0x7ceeff);
      this.bolts.push({
        sprite,
        vx: Math.cos(ang) * this.cfg.wAbility.speed,
        vy: Math.sin(ang) * this.cfg.wAbility.speed,
        damage: dmg,
        bouncesLeft: 0,
        bounceDamage: 0,
        traveled: 0,
        maxRange: this.cfg.wAbility.range,
        empowered: false,
        hitSet: new Set(),
        appliesChill: frostShot
      });
    }
    if (arsenal) {
      const grenade = this.scene.add.image(this.x + Math.cos(base) * 24, this.y - 4, 'fx_hungering_arrow').setDepth(46).setRotation(base).setTint(0xff7a5c);
      this.bolts.push({
        sprite: grenade,
        vx: Math.cos(base) * (this.cfg.wAbility.speed * 0.9),
        vy: Math.sin(base) * (this.cfg.wAbility.speed * 0.9),
        damage: 34 + this.bonusDamage,
        bouncesLeft: 0,
        bounceDamage: 0,
        traveled: 0,
        maxRange: this.cfg.wAbility.range,
        empowered: true,
        hitSet: new Set(),
        explosiveRadius: 90
      });
    }
    audioSystem.playSlash(2, true);
    this.vfx.cameraShake(0.003, 70);
  }

  private startDash(input: PlayerInputState, isVault: boolean): void {
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.dashDir = moveDir !== 0 ? moveDir : this.facingRight ? 1 : -1;
    this.facingRight = this.dashDir > 0;
    this.setFlipX(!this.facingRight);

    if (isVault) {
      this.eCooldownMs = this.hasTalent('da_caltrops')
        ? Math.max(3500, this.cfg.eAbility.cooldownMs - 3000)
        : this.cfg.eAbility.cooldownMs;
      this.dashMs = this.cfg.eAbility.durationMs;
      this.dashSpeed = this.cfg.eAbility.dashSpeed;
      this.invulnTimerMs = Math.max(this.invulnTimerMs, this.cfg.eAbility.iframeMs);
      this.vaultEmpowered = true;
      if (this.hasTalent('da_caltrops')) {
        this.caltropsRemaining = 3;
        this.caltropDropTimerMs = 15;
      }
      this.vfx.spawnFloatingText(this.x, this.y - 46, 'EMPOWERED!', 0xff85c0);
    } else {
      this.shiftCooldownMs = this.cfg.shiftAbility.cooldownMs;
      this.dashMs = this.cfg.shiftAbility.durationMs;
      this.dashSpeed = this.cfg.shiftAbility.dashSpeed;
      this.invulnTimerMs = Math.max(this.invulnTimerMs, this.cfg.shiftAbility.iframeMs);
    }
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(this.dashDir * this.dashSpeed, 0);
    this.play('da_vault', true);
    audioSystem.playDash(isVault);
  }

  private startStrafe(): void {
    this.rCooldownMs = this.cfg.rAbility.cooldownMs;
    this.strafeMs = this.cfg.rAbility.durationMs;
    this.strafeFireMs = 60;
    audioSystem.playShadowForm();
    this.vfx.spawnFloatingText(this.x, this.y - 52, 'STRAFE!', 0xff6bff);
  }

  private castRainOfVengeance(aimWorldX: number | null): void {
    if (aimWorldX !== null) {
      this.facingRight = aimWorldX >= this.x;
      this.setFlipX(!this.facingRight);
    }
    const dir = this.facingRight ? 1 : -1;
    this.rCooldownMs = 20000;
    this.shootAnimLockMs = 260;
    this.play('da_strafe', true);

    const w1x = Phaser.Math.Clamp(this.x + dir * 130, 60, this.scene.physics.world.bounds.width - 60);
    const w2x = Phaser.Math.Clamp(this.x + dir * 245, 60, this.scene.physics.world.bounds.width - 60);
    const t1y = this.getFloorTopAt(w1x, this.y + 120) ?? this.y + 56;
    const t2y = this.getFloorTopAt(w2x, this.y + 120) ?? this.y + 56;

    this.vengeanceWaves.push(
      { delayMs: 0, x: w1x, dir, active: false, sprite: null, y: t1y - 260, targetY: t1y - 8 },
      { delayMs: 420, x: w2x, dir, active: false, sprite: null, y: t2y - 260, targetY: t2y - 8 }
    );
    audioSystem.playShadowForm();
    this.vfx.spawnFloatingText(this.x, this.y - 56, 'VENGEANCE RAIN!', 0xff4d7a);
  }

  private updateVengeanceWaves(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.vengeanceWaves.length - 1; i >= 0; i--) {
      const w = this.vengeanceWaves[i];
      if (!w.active) {
        w.delayMs -= dtMs;
        if (w.delayMs <= 0) {
          w.active = true;
          w.sprite = this.scene.add
            .sprite(w.x - w.dir * 95, w.y, 'fx_shadow_beast_sheet', 0)
            .setDepth(48)
            .setFlipX(w.dir < 0)
            .setScale(1.25);
          w.sprite.play('fx_shadow_beast_anim');
          audioSystem.playDash(true);
        }
        continue;
      }

      if (w.sprite) {
        w.sprite.x += w.dir * 260 * dt;
        w.sprite.y += 720 * dt;
        if (w.sprite.y >= w.targetY) {
          const hitX = w.sprite.x;
          const hitY = w.targetY;
          w.sprite.destroy();
          w.sprite = null;
          this.vengeanceWaves.splice(i, 1);

          audioSystem.playHit(true);
          this.vfx.spawnShockwave(hitX, hitY, 0xff4d7a, 2.0);
          this.vfx.spawnBurst(hitX, hitY - 10, 0xd96bff, 20, 50);
          this.vfx.triggerHitstop(36);

          for (const e of this.getEnemies()) {
            if (!e.active || e.isDead) continue;
            if (Phaser.Math.Distance.Between(hitX, hitY, e.x, e.y) <= 115) {
              if (e.takeDamage(64 + this.bonusDamage, w.dir * 120, -90, true)) {
                this.registerCombatHit();
                if (e.active && !e.isDead) e.applyStun(1500);
              }
            }
          }
        }
      }
    }
  }

  private spawnCaltrop(x: number, y: number): void {
    const floorTop = this.getFloorTopAt(x, y + 40);
    const ty = floorTop !== null ? floorTop - 4 : y;
    const sprite = this.scene.add.image(x, ty, 'fx_caltrop').setDepth(25);
    this.caltrops.push({ sprite, lifeMs: 6500 });
  }

  private updateCaltrops(dtMs: number): void {
    for (let i = this.caltrops.length - 1; i >= 0; i--) {
      const c = this.caltrops[i];
      c.lifeMs -= dtMs;
      let triggered = false;
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead) continue;
        if (Phaser.Math.Distance.Between(c.sprite.x, c.sprite.y, e.x, e.y) <= 34) {
          triggered = true;
          this.vfx.spawnBurst(c.sprite.x, c.sprite.y, 0xff85c0, 10, 24);
          audioSystem.playHit(false);
          for (const other of this.getEnemies()) {
            if (!other.active || other.isDead) continue;
            if (Phaser.Math.Distance.Between(c.sprite.x, c.sprite.y, other.x, other.y) <= 70) {
              if (other.takeDamage(28 + this.bonusDamage, 0, -25, true)) {
                this.registerCombatHit();
                if (other.active && !other.isDead) other.applySlow(2200, 'SLOWED', 0xff85c0);
              }
            }
          }
          break;
        }
      }
      if (triggered || c.lifeMs <= 0) {
        c.sprite.destroy();
        this.caltrops.splice(i, 1);
      }
    }
  }

  private fireStrafeShot(): void {
    let target: Enemy | null = null;
    let bestDist = this.cfg.rAbility.range;
    for (const e of this.getEnemies()) {
      if (!e.active || e.isDead) continue;
      const d = Phaser.Math.Distance.Between(this.x, this.y, e.x, e.y);
      if (d < bestDist) {
        bestDist = d;
        target = e;
      }
    }
    const ang = target
      ? Phaser.Math.Angle.Between(this.x, this.y - 4, target.x, target.y)
      : Math.random() * Math.PI * 2;
    const sprite = this.scene.add.image(this.x, this.y - 4, 'fx_violet_bolt').setDepth(45).setRotation(ang);
    this.bolts.push({
      sprite,
      vx: Math.cos(ang) * this.cfg.rAbility.boltSpeed,
      vy: Math.sin(ang) * this.cfg.rAbility.boltSpeed,
      damage: this.cfg.rAbility.boltDamage + this.bonusDamage,
      bouncesLeft: 0,
      bounceDamage: 0,
      traveled: 0,
      maxRange: this.cfg.rAbility.range + 80,
      empowered: false,
      hitSet: new Set()
    });
    audioSystem.playSlash(0, false);
  }

  private updateBolts(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      const prevX = b.sprite.x;
      const prevY = b.sprite.y;
      b.sprite.x += b.vx * dt;
      b.sprite.y += b.vy * dt;
      b.traveled += Math.hypot(b.vx * dt, b.vy * dt);

      let hitWall = false;
      for (const t of [0.35, 0.7, 1]) {
        const bx = prevX + (b.sprite.x - prevX) * t;
        const by = prevY + (b.sprite.y - prevY) * t;
        if (this.isSolidAt(bx, by)) {
          this.vfx.spawnBurst(bx, by, b.empowered ? 0xff5c7c : 0xd96bff, 6, 16);
          b.sprite.destroy();
          this.bolts.splice(i, 1);
          hitWall = true;
          break;
        }
      }
      if (hitWall) continue;

      let remove = b.traveled >= b.maxRange;
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead || b.hitSet.has(e)) continue;
        if (Phaser.Math.Distance.Between(b.sprite.x, b.sprite.y, e.x, e.y) <= (e.isBoss ? 86 : 30)) {
          b.hitSet.add(e);
          if (e.takeDamage(b.damage, Math.sign(b.vx) * this.cfg.basicAttack.knockbackX, -18, b.empowered)) {
            this.registerCombatHit();
            if (b.isBasic && this.hatredStacks >= this.cfg.passive.maxStacks && this.hasTalent('da_tempered_by_discipline')) {
              this.heal(4, true);
            }
            if (b.appliesChill && e.active && !e.isDead) {
              e.applyChill(2600);
            }
          }
          if (b.explosiveRadius) {
            this.vfx.spawnShockwave(b.sprite.x, b.sprite.y, 0xff7a5c, 1.45);
            this.vfx.spawnBurst(b.sprite.x, b.sprite.y, 0xff5c7c, 14, 34);
            audioSystem.playHit(true);
            for (const other of this.getEnemies()) {
              if (!other.active || other.isDead || other === e) continue;
              if (Phaser.Math.Distance.Between(b.sprite.x, b.sprite.y, other.x, other.y) <= b.explosiveRadius) {
                if (other.takeDamage(b.damage, Math.sign(other.x - b.sprite.x || 1) * 70, -25, true)) {
                  this.registerCombatHit();
                }
              }
            }
          }
          this.vfx.spawnBurst(b.sprite.x, b.sprite.y, b.empowered ? 0xff5c7c : 0xd96bff, 5, 16);

          if (b.bouncesLeft > 0) {
            let next: Enemy | null = null;
            let best = this.cfg.qAbility.bounceRange;
            for (const c of this.getEnemies()) {
              if (!c.active || c.isDead || b.hitSet.has(c)) continue;
              const d = Phaser.Math.Distance.Between(e.x, e.y, c.x, c.y);
              if (d < best) {
                best = d;
                next = c;
              }
            }
            if (next) {
              b.bouncesLeft -= 1;
              b.damage = b.bounceDamage;
              b.traveled = 0;
              const ang = Phaser.Math.Angle.Between(e.x, e.y, next.x, next.y);
              const spd = this.cfg.qAbility.speed;
              b.vx = Math.cos(ang) * spd;
              b.vy = Math.sin(ang) * spd;
              b.sprite.setRotation(ang);
              break;
            }
          }
          remove = true;
          break;
        }
      }
      if (remove) {
        b.sprite.destroy();
        this.bolts.splice(i, 1);
      }
    }
  }

  private clearBolts(): void {
    for (const b of this.bolts) b.sprite.destroy();
    this.bolts = [];
    for (const w of this.vengeanceWaves) {
      if (w.sprite) w.sprite.destroy();
    }
    this.vengeanceWaves = [];
    for (const c of this.caltrops) c.sprite.destroy();
    this.caltrops = [];
  }

  public override destroy(fromScene?: boolean): void {
    this.clearBolts();
    super.destroy(fromScene);
  }
}
