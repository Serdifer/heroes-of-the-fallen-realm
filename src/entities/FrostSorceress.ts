import Phaser from 'phaser';
import { FROST_SORCERESS_CONFIG } from '../config/frostSorceress';
import { COLORS } from '../config/gameConfig';
import { getTalentTiersForHero, getXpForLevel } from '../config/talents';
import { audioSystem } from '../systems/AudioSystem';
import type { VFXSystem } from '../systems/VFXSystem';
import type {
  AbilityCooldownState,
  FrostSorceressConfig,
  PlayerCarryoverState,
  TalentId,
  TalentTierDef,
  UltimateChoice
} from '../types/game';
import type { Enemy } from './Enemy';
import type { DamageKind, PlayableHero, PlayerInputState } from './Hero';

interface FrostProjectile {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  damage: number;
  piercing: boolean;
  appliesChill: boolean;
  chillMs: number;
  knockbackX: number;
  traveled: number;
  maxRange: number;
  hitSet: Set<Enemy>;
  cdrApplied?: boolean;
}

interface BlizzardStorm {
  x: number;
  y: number;
  radius: number;
  wavesRemaining: number;
  waveTimerMs: number;
  cloudRing: Phaser.GameObjects.Ellipse;
  shards: Array<{ img: Phaser.GameObjects.Image; vy: number; endY: number }>;
}

interface FrostRingEffect {
  x: number;
  y: number;
  radius: number;
  delayMs: number;
  maxDelayMs: number;
  graphics: Phaser.GameObjects.Graphics;
}

/**
 * Hero 2: The Frost Sorceress (Arcane Cryomancer).
 * Tall upright 16-bit mage with ranged Frost Bolts, piercing Q Frostbolt,
 * multi-wave W Blizzard, E Cone of Cold burst, R Water Elemental companion,
 * and SHIFT Ice Step hop.
 */
export class FrostSorceress extends Phaser.Physics.Arcade.Sprite implements PlayableHero {
  public readonly heroId = 'frost_sorceress' as const;
  public readonly heroName = 'THE FROST SORCERESS';
  public readonly cfg: FrostSorceressConfig = FROST_SORCERESS_CONFIG;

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
  private runSparkTimerMs = 0;

  private invulnTimerMs = 0;
  private hurtLockMs = 0;
  private castAnimLockMs = 0;

  // Input buffers (125ms) & live hit combo tracker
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

  // SHIFT — Ice Step
  private iceStepActiveMs = 0;
  private iceStepDir = 1;
  private afterimageTimerMs = 0;

  // R — Water Elemental companion
  private elementalSprite: Phaser.GameObjects.Sprite | null = null;
  private elementalRemainingMs = 0;
  private elementalFireTimerMs = 0;

  // Managed projectiles, storms & Ring of Frost
  private projectiles: FrostProjectile[] = [];
  private storms: BlizzardStorm[] = [];
  private frostRings: FrostRingEffect[] = [];

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    vfx: VFXSystem,
    getEnemies: () => Enemy[],
    getFloorTopAt: (x: number, refBottomY: number) => number | null,
    isSolidAt: (x: number, y: number) => boolean = () => false
  ) {
    super(scene, x, y, 'frost_sorceress', 0);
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
    // 116x118 frame, exact FEET_Y = 115 -> offsetY (43) + height (72) = 115
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(32, 72, false);
    body.setOffset(42, 43);
    body.setCollideWorldBounds(true);
    body.setMaxVelocity(900, this.cfg.movement.maxFallSpeed);

    this.play('fs_idle');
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

  private getBodyBottomFromSpriteY(spriteY: number): number {
    // 116x118 center y=59, boots bottom y=115 -> footOffset = 56
    return spriteY + 56;
  }

  private getSpriteYForFloor(floorTopY: number): number {
    return floorTopY - 56;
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
    if (id === 'ult_water_elemental') {
      this.ultimateChoice = 'water_elemental';
      this.rCooldownMs = 0;
    } else if (id === 'ult_ring_of_frost') {
      this.ultimateChoice = 'ring_of_frost';
      this.rCooldownMs = 0;
    } else if (id === 'fs_frost_armor') {
      this.baseMaxHp += 35;
      this.maxHp += 35;
      this.hp = Math.min(this.maxHp, this.hp + 35);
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
      this.baseMaxHp += 14;
      this.maxHp += 14;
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
      this.baseMaxHp += 14;
      this.maxHp += 14;
      this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.35));
      this.bonusDamage += 2;

      audioSystem.playChime();
      this.vfx.spawnShockwave(this.x, this.y + 34, COLORS.cyan, 1.4);
      this.vfx.spawnBurst(this.x, this.y - 6, COLORS.cyan, 18, 44);
      this.vfx.spawnFloatingText(this.x, this.y - 54, `LEVEL ${this.level}!`, 0x8ceeff);
      needed = this.getXpToNextLevel();
    }
  }

  public isDropThroughActive(): boolean {
    return this.dropThroughTimerMs > 0;
  }

  public isPhasingThroughEnemies(): boolean {
    return this.iceStepActiveMs > 0 || this.invulnTimerMs > 0;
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
    return 'hud_portrait_frost';
  }

  public getStatusBuffs(): string[] {
    const buffs: string[] = [];
    if (this.elementalRemainingMs > 0) {
      buffs.push(`ELEM ${(this.elementalRemainingMs / 1000).toFixed(0)}S`);
    }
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
    this.cleanupActiveFrostEffects();
    this.maxHp = this.baseMaxHp;
    this.hp = this.maxHp;
    this.setPosition(x, y);
    this.setVisible(true);
    this.setAlpha(1);
    this.clearTint();
    this.invulnTimerMs = 900;
    this.hurtLockMs = 0;
    this.castAnimLockMs = 0;
    this.iceStepActiveMs = 0;
    this.attackBufferMs = 0;
    this.qBufferMs = 0;
    this.wBufferMs = 0;
    this.eBufferMs = 0;
    this.shiftBufferMs = 0;
    this.comboCount = 0;
    this.comboTimerMs = 0;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setEnable(true);
    body.setAllowGravity(true);
    body.setVelocity(0, 0);
    this.snapAboveSolidFloor();
    this.vfx.spawnBurst(x, y, COLORS.cyan, 14, 28);
  }

  public takeDamage(amount: number, sourceX: number, _kind: DamageKind = 'melee'): boolean {
    if (this.isDead || this.invulnTimerMs > 0 || this.iceStepActiveMs > 0) {
      return false;
    }

    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimerMs = this.cfg.invulnerabilityMs;
    this.hurtLockMs = 155;
    this.castAnimLockMs = 0;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(true);
    const knockDir = this.x >= sourceX ? 1 : -1;
    body.setVelocity(knockDir * 135, -135);

    audioSystem.playHurt();
    this.vfx.spawnDamageNumber(this.x, this.y - 26, amount, 'playerHurt');
    this.vfx.spawnBurst(this.x, this.y, COLORS.crimson, 8, 24);
    this.vfx.cameraShake(0.006, 110);
    this.vfx.triggerHitstop(34);
    this.play('fs_hurt', true);

    if (this.hasTalent('fs_frost_armor')) {
      for (const enemy of this.getEnemies()) {
        if (!enemy.active || enemy.isDead) continue;
        if (Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y) <= 170) {
          enemy.applyChill(3000);
        }
      }
      this.vfx.spawnBurst(this.x, this.y, COLORS.cyan, 10, 26);
    }

    if (this.hp <= 0) this.die();
    return true;
  }

  private die(): void {
    this.isDead = true;
    this.comboCount = 0;
    this.comboTimerMs = 0;
    this.cleanupActiveFrostEffects();
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    body.setEnable(false);
    this.setVisible(false);
    this.vfx.spawnBurst(this.x, this.y, COLORS.cyan, 18, 36);
    audioSystem.playEnemyDeath();
  }

  public getAbilityStates(): AbilityCooldownState[] {
    const ultLocked = this.ultimateChoice === 'none';
    const isRing = this.ultimateChoice === 'ring_of_frost';
    return [
      {
        key: 'q',
        keyLabel: 'Q',
        shortName: this.cfg.qAbility.name,
        iconKey: 'icon_frost_q',
        remainingMs: Math.max(0, this.qCooldownMs),
        totalMs: this.cfg.qAbility.cooldownMs
      },
      {
        key: 'w',
        keyLabel: 'W',
        shortName: this.cfg.wAbility.name,
        iconKey: 'icon_frost_w',
        remainingMs: Math.max(0, this.wCooldownMs),
        totalMs: this.cfg.wAbility.cooldownMs,
        active: this.storms.length > 0
      },
      {
        key: 'e',
        keyLabel: 'E',
        shortName: this.cfg.eAbility.name,
        iconKey: 'icon_frost_e',
        remainingMs: Math.max(0, this.eCooldownMs),
        totalMs: this.cfg.eAbility.cooldownMs
      },
      {
        key: 'r',
        keyLabel: 'R',
        shortName: ultLocked ? 'LVL 2' : isRing ? 'RING' : this.cfg.rAbility.name,
        iconKey: isRing ? 'icon_frost_r2' : 'icon_frost_r',
        remainingMs: Math.max(0, this.rCooldownMs),
        totalMs: isRing ? 22000 : this.cfg.rAbility.cooldownMs,
        active: isRing ? this.frostRings.length > 0 : this.elementalRemainingMs > 0,
        locked: ultLocked
      },
      {
        key: 'shift',
        keyLabel: 'SHFT',
        shortName: this.cfg.shiftAbility.name,
        iconKey: 'icon_frost_shift',
        remainingMs: Math.max(0, this.shiftCooldownMs),
        totalMs: this.cfg.shiftAbility.cooldownMs,
        active: this.iceStepActiveMs > 0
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
    this.shiftCooldownMs = Math.max(0, this.shiftCooldownMs - dtMs);

    this.invulnTimerMs = Math.max(0, this.invulnTimerMs - dtMs);
    this.hurtLockMs = Math.max(0, this.hurtLockMs - dtMs);
    this.castAnimLockMs = Math.max(0, this.castAnimLockMs - dtMs);
    this.dropThroughTimerMs = Math.max(0, this.dropThroughTimerMs - dtMs);

    // 125ms combat input buffering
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
      if (this.comboTimerMs <= 0) {
        this.comboCount = 0;
        this.comboTimerMs = 0;
      }
    }

    // Update active frost projectiles, Blizzard storms, Ring of Frost & Water Elemental companion
    this.updateFrostProjectiles(dtMs);
    this.updateBlizzardStorms(dtMs);
    this.updateFrostRings(dtMs);
    this.updateWaterElemental(dtMs);

    if (this.invulnTimerMs > 0 && this.iceStepActiveMs <= 0) {
      this.setAlpha(Math.floor(this.scene.time.now / 55) % 2 === 0 ? 0.45 : 1);
    } else {
      this.setAlpha(1);
    }

    const onGround = body.blocked.down;
    if (onGround) {
      this.coyoteTimerMs = this.cfg.movement.coyoteTimeMs;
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

    if (this.iceStepActiveMs > 0) {
      this.updateIceStep(dtMs);
      return;
    }

    // Trigger abilities & ranged Frost Bolt
    if (this.hurtLockMs <= 0) {
      if (this.shiftBufferMs > 0 && this.shiftCooldownMs <= 0) {
        this.shiftBufferMs = 0;
        this.startIceStep(input);
        return;
      }
      if (input.rJustPressed && this.ultimateChoice !== 'none' && this.rCooldownMs <= 0) {
        if (this.ultimateChoice === 'ring_of_frost') {
          this.castRingOfFrost(input.cursorWorldX);
        } else {
          this.summonWaterElemental();
        }
      }
      if (this.eBufferMs > 0 && this.eCooldownMs <= 0) {
        this.eBufferMs = 0;
        this.castConeOfCold(input.aimWorldX);
      }
      if (this.wBufferMs > 0 && this.wCooldownMs <= 0) {
        this.wBufferMs = 0;
        this.castBlizzard(input.cursorWorldX);
      }
      if (this.qBufferMs > 0 && this.qCooldownMs <= 0) {
        this.qBufferMs = 0;
        this.castPiercingFrostbolt(input.cursorWorldX, input.cursorWorldY, input.aimWorldX !== null);
      }
      if ((this.attackBufferMs > 0 || input.attackHeld) && this.basicCooldownMs <= 0) {
        this.attackBufferMs = 0;
        this.castBasicFrostBolt(input.cursorWorldX, input.cursorWorldY, input.aimWorldX !== null);
      }
    }

    // Smooth responsive platformer movement
    if (this.hurtLockMs <= 0) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const maxSpeed = this.cfg.movement.maxSpeed;
      const accel = onGround ? this.cfg.movement.groundAccel : this.cfg.movement.airAccel;
      const decel = onGround ? this.cfg.movement.groundDecel : this.cfg.movement.airDecel;

      if (moveDir !== 0) {
        if (this.castAnimLockMs <= 0) this.facingRight = moveDir > 0;
        const targetVx = moveDir * maxSpeed;
        const delta = targetVx - body.velocity.x;
        const maxDelta = accel * dt;
        body.setVelocityX(Math.abs(delta) <= maxDelta ? targetVx : body.velocity.x + Math.sign(delta) * maxDelta);

        if (onGround && Math.abs(body.velocity.x) > 95) {
          this.runSparkTimerMs -= dtMs;
          if (this.runSparkTimerMs <= 0) {
            this.runSparkTimerMs = 125;
            this.vfx.spawnBurst(this.x - moveDir * 10, this.y + 48, COLORS.cyan, 1, 10);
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
        this.vfx.spawnBurst(this.x, this.y + 48, COLORS.cyan, 4, 16);
      }

      if (input.jumpJustReleased && body.velocity.y < -70) {
        body.setVelocityY(body.velocity.y * this.cfg.movement.jumpCutMultiplier);
      }
    }

    this.setFlipX(!this.facingRight);
    this.updateAnimation(body, onGround);
  }

  /** Passive — Frostbite: deals bonus damage against Chilled enemies */
  private calcFrostDamage(baseDamage: number, enemy: Enemy): { dmg: number; isFrostbite: boolean } {
    const chilled = enemy.isChilled();
    let ratio = this.cfg.passive.bonusDamageRatio;
    if (this.hasTalent('fs_fingers_of_frost')) ratio += 0.15;
    if (this.hasTalent('fs_deep_chill')) ratio += 0.25;
    const mult = chilled ? 1 + ratio : 1;
    return {
      dmg: Math.round((baseDamage + this.bonusDamage) * mult),
      isFrostbite: chilled
    };
  }

  private resolveFrostAimAngle(
    originX: number,
    originY: number,
    cursorX: number,
    cursorY: number,
    useCursor: boolean
  ): number {
    if (useCursor) {
      this.facingRight = cursorX >= this.x;
      this.setFlipX(!this.facingRight);
      return Phaser.Math.Angle.Between(originX, originY, cursorX, cursorY);
    }

    // Keyboard J / Q auto-aims toward the nearest alive enemy in front (hits short Crawlers AND flying Wisps!)
    const dir = this.facingRight ? 1 : -1;
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const enemy of this.getEnemies()) {
      if (!enemy.active || enemy.isDead) continue;
      const dx = (enemy.x - originX) * dir;
      if (dx < -16 || dx > 560) continue;
      const score = Math.hypot(enemy.x - originX, enemy.y - originY);
      if (score < bestScore) {
        bestScore = score;
        best = enemy;
      }
    }
    if (best) {
      return Phaser.Math.Angle.Between(originX, originY, best.x, best.y + 4);
    }
    return this.facingRight ? 0 : Math.PI;
  }

  private castBasicFrostBolt(cursorX: number, cursorY: number, useCursor: boolean): void {
    this.basicCooldownMs = this.cfg.basicAttack.cooldownMs;
    this.castAnimLockMs = 240;
    this.anims.play({ key: 'fs_cast', startFrame: 0 }, false);

    const dir = useCursor ? (cursorX >= this.x ? 1 : -1) : this.facingRight ? 1 : -1;
    const spawnX = this.x + dir * 24;
    const spawnY = this.y - 2;
    const angle = this.resolveFrostAimAngle(spawnX, spawnY, cursorX, cursorY, useCursor);

    const sprite = this.scene.add
      .image(spawnX, spawnY, 'fx_frost_bolt')
      .setDepth(44)
      .setScale(1.1)
      .setRotation(angle);

    const arcaneChill = this.hasTalent('fs_fingers_of_frost');
    this.projectiles.push({
      sprite,
      vx: Math.cos(angle) * this.cfg.basicAttack.speed,
      vy: Math.sin(angle) * this.cfg.basicAttack.speed,
      damage: this.cfg.basicAttack.damage,
      piercing: false,
      appliesChill: arcaneChill,
      chillMs: arcaneChill ? 2500 : 0,
      knockbackX: this.cfg.basicAttack.knockbackX,
      traveled: 0,
      maxRange: this.cfg.basicAttack.range,
      hitSet: new Set()
    });

    audioSystem.playEvade();
    this.vfx.spawnBurst(spawnX, spawnY, COLORS.cyan, 4, 14);
  }

  private castPiercingFrostbolt(cursorX: number, cursorY: number, useCursor: boolean): void {
    this.qCooldownMs = this.cfg.qAbility.cooldownMs;
    this.castAnimLockMs = 240;
    this.anims.play({ key: 'fs_q', startFrame: 0 }, false);

    const dir = useCursor ? (cursorX >= this.x ? 1 : -1) : this.facingRight ? 1 : -1;
    const spawnX = this.x + dir * 26;
    const spawnY = this.y - 2;
    const angle = this.resolveFrostAimAngle(spawnX, spawnY, cursorX, cursorY, useCursor);

    const sprite = this.scene.add
      .image(spawnX, spawnY, 'fx_frost_lance')
      .setDepth(45)
      .setScale(1.15)
      .setRotation(angle);

    this.projectiles.push({
      sprite,
      vx: Math.cos(angle) * this.cfg.qAbility.speed,
      vy: Math.sin(angle) * this.cfg.qAbility.speed,
      damage: this.cfg.qAbility.damage,
      piercing: true,
      appliesChill: true,
      chillMs: this.cfg.qAbility.chillDurationMs,
      knockbackX: this.cfg.qAbility.knockbackX,
      traveled: 0,
      maxRange: this.cfg.qAbility.range,
      hitSet: new Set()
    });

    audioSystem.playDash(true);
    this.vfx.spawnBurst(spawnX, spawnY, 0x9ef4ff, 8, 22);
    this.vfx.cameraShake(0.003, 60);
  }

  private castBlizzard(cursorWorldX: number): void {
    const dir = cursorWorldX >= this.x ? 1 : -1;
    this.facingRight = dir > 0;
    this.setFlipX(!this.facingRight);

    this.wCooldownMs = this.cfg.wAbility.cooldownMs;
    this.castAnimLockMs = 260;
    this.anims.play({ key: 'fs_w', startFrame: 0 }, false);

    // Target cursor X clamped within Blizzard cast range, or cast ahead if cursor is near her
    const rawOffset = Math.abs(cursorWorldX - this.x) < 28 ? dir * 165 : cursorWorldX - this.x;
    const stormX = Phaser.Math.Clamp(
      this.x + Phaser.Math.Clamp(rawOffset, -this.cfg.wAbility.castRange, this.cfg.wAbility.castRange),
      60,
      this.scene.physics.world.bounds.width - 60
    );
    const stormY = this.y - 148;

    const snowstorm = this.hasTalent('fs_snowstorm');
    const radius = Math.round(this.cfg.wAbility.radius * (snowstorm ? 1.3 : 1));
    const waves = this.cfg.wAbility.waveCount + (snowstorm ? 1 : 0);

    const cloudRing = this.scene.add
      .ellipse(stormX, stormY, radius * 1.6, 26, 0x52c8ff, 0.28)
      .setStrokeStyle(2, 0xb8f4ff, 0.85)
      .setDepth(44);

    const storm: BlizzardStorm = {
      x: stormX,
      y: stormY,
      radius,
      wavesRemaining: waves,
      waveTimerMs: 60,
      cloudRing,
      shards: []
    };

    this.storms.push(storm);
    audioSystem.playShadowForm();
    this.vfx.spawnFloatingText(this.x, this.y - 46, 'BLIZZARD!', 0x8ceeff);
    this.vfx.spawnBurst(stormX, stormY, 0x9ef4ff, 10, 36);
  }

  private castConeOfCold(aimWorldX: number | null): void {
    if (aimWorldX !== null) {
      this.facingRight = aimWorldX >= this.x;
      this.setFlipX(!this.facingRight);
    }

    this.eCooldownMs = this.cfg.eAbility.cooldownMs;
    this.castAnimLockMs = 240;
    this.anims.play({ key: 'fs_e', startFrame: 0 }, false);

    const dir = this.facingRight ? 1 : -1;
    this.vfx.spawnConeBlast(Math.round(this.x + dir * 98), Math.round(this.y - 8), this.facingRight);

    let hitAny = false;
    const shatterCone = this.hasTalent('fs_northern_exposure');
    const baseConeDmg = Math.round(this.cfg.eAbility.damage * (shatterCone ? 1.4 : 1));
    for (const enemy of this.getEnemies()) {
      if (!enemy.active || enemy.isDead) continue;
      const dx = (enemy.x - this.x) * dir;
      const dy = Math.abs(enemy.y - this.y);
      if (dx >= -18 && dx <= this.cfg.eAbility.rangeX && dy <= this.cfg.eAbility.rangeY) {
        const { dmg, isFrostbite } = this.calcFrostDamage(baseConeDmg, enemy);
        if (
          enemy.takeDamage(
            dmg,
            dir * this.cfg.eAbility.knockbackX,
            this.cfg.eAbility.knockbackY,
            isFrostbite || true
          )
        ) {
          this.registerCombatHit();
          if (isFrostbite && this.hasTalent('fs_deep_chill')) {
            this.heal(5, true);
          }
          if (enemy.active && !enemy.isDead) {
            if (shatterCone && isFrostbite) {
              enemy.applyStun(1200);
            }
            enemy.applyChill(this.cfg.eAbility.chillDurationMs);
          }
          hitAny = true;
        }
      }
    }

    audioSystem.playDash(true);
    this.vfx.spawnBurst(this.x + dir * 88, this.y - 4, 0x9ef4ff, 20, 54);
    if (hitAny) {
      this.vfx.cameraShake(0.006, 120);
      this.vfx.triggerHitstop(34);
    }
  }

  private summonWaterElemental(): void {
    this.rCooldownMs = this.cfg.rAbility.cooldownMs;
    this.castAnimLockMs = 240;
    this.anims.play({ key: 'fs_cast', startFrame: 0 }, false);

    if (this.elementalSprite) {
      this.elementalSprite.destroy();
      this.elementalSprite = null;
    }

    const dir = this.facingRight ? 1 : -1;
    const spawnX = this.x - dir * 52;
    const spawnY = this.y - 34;

    this.elementalSprite = this.scene.add
      .sprite(spawnX, spawnY, 'fx_water_elem_sheet', 0)
      .setDepth(34)
      .setAlpha(0.95);
    this.elementalSprite.play('fx_water_elem_anim');
    this.elementalRemainingMs = this.cfg.rAbility.durationMs;
    this.elementalFireTimerMs = 280;

    audioSystem.playChime();
    this.vfx.spawnShockwave(spawnX, spawnY + 18, COLORS.cyan, 1.3);
    this.vfx.spawnBurst(spawnX, spawnY, 0x9ef4ff, 16, 36);
    this.vfx.spawnFloatingText(this.x, this.y - 52, 'WATER ELEMENTAL!', 0x8ceeff);
  }

  private castRingOfFrost(cursorWorldX: number): void {
    const dir = cursorWorldX >= this.x ? 1 : -1;
    this.facingRight = dir > 0;
    this.setFlipX(!this.facingRight);

    this.rCooldownMs = 22000;
    this.castAnimLockMs = 260;
    this.anims.play({ key: 'fs_cast', startFrame: 0 }, false);

    const rawOffset = Math.abs(cursorWorldX - this.x) < 28 ? dir * 160 : cursorWorldX - this.x;
    const rx = Phaser.Math.Clamp(
      this.x + Phaser.Math.Clamp(rawOffset, -300, 300),
      64,
      this.scene.physics.world.bounds.width - 64
    );
    const ry = this.getFloorTopAt(rx, this.y + 120) ?? this.y + 56;
    const graphics = this.scene.add.graphics().setDepth(44);

    this.frostRings.push({
      x: rx,
      y: ry - 2,
      radius: 128,
      delayMs: 460,
      maxDelayMs: 460,
      graphics
    });
    audioSystem.playShadowForm();
    this.vfx.spawnFloatingText(this.x, this.y - 52, 'RING OF FROST!', 0x9cf7ff);
  }

  private updateFrostRings(dtMs: number): void {
    for (let i = this.frostRings.length - 1; i >= 0; i--) {
      const r = this.frostRings[i];
      r.delayMs -= dtMs;
      const t = Phaser.Math.Clamp(1 - r.delayMs / Math.max(1, r.maxDelayMs), 0, 1);

      r.graphics.clear();
      r.graphics.lineStyle(3, 0x6ceeff, 0.45 + t * 0.55);
      r.graphics.strokeEllipse(r.x, r.y, r.radius * 2 * (0.4 + t * 0.6), Math.max(12, r.radius * 0.42 * (0.4 + t * 0.6)));
      r.graphics.lineStyle(2, 0xe8fdff, 0.35 + t * 0.6);
      r.graphics.strokeEllipse(r.x, r.y, r.radius * 2, 26);

      if (r.delayMs <= 0) {
        r.graphics.destroy();
        this.frostRings.splice(i, 1);

        audioSystem.playHit(true);
        const spikes = this.scene.add
          .sprite(r.x, r.y - 44, 'fx_ring_frost_sheet', 0)
          .setScale(1.45)
          .setDepth(45);
        spikes.play('fx_ring_frost_anim');
        spikes.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => spikes.destroy());
        this.vfx.spawnShockwave(r.x, r.y, 0x9cf7ff, 2.2);
        this.vfx.spawnShockwave(r.x, r.y, 0xffffff, 1.45);
        this.vfx.spawnBurst(r.x, r.y - 12, 0x8ceeff, 22, 54);
        this.vfx.triggerHitstop(40);

        for (const enemy of this.getEnemies()) {
          if (!enemy.active || enemy.isDead) continue;
          if (Phaser.Math.Distance.Between(r.x, r.y, enemy.x, enemy.y) <= r.radius) {
            const { dmg, isFrostbite } = this.calcFrostDamage(82, enemy);
            if (enemy.takeDamage(dmg, Math.sign(enemy.x - r.x || 1) * 90, -65, true)) {
              this.registerCombatHit();
              if (isFrostbite && this.hasTalent('fs_deep_chill')) {
                this.heal(5, true);
              }
              if (enemy.active && !enemy.isDead) {
                enemy.applyChill(3500);
                enemy.applyStun(2200);
              }
            }
          }
        }
      }
    }
  }

  private startIceStep(input: PlayerInputState): void {
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.iceStepDir = moveDir !== 0 ? moveDir : this.facingRight ? 1 : -1;
    this.facingRight = this.iceStepDir > 0;
    this.setFlipX(!this.facingRight);

    this.shiftCooldownMs = this.cfg.shiftAbility.cooldownMs;
    this.iceStepActiveMs = this.cfg.shiftAbility.durationMs;
    this.invulnTimerMs = Math.max(this.invulnTimerMs, this.cfg.shiftAbility.iframeMs);
    this.afterimageTimerMs = 0;

    // Chill nearby rushing enemies when blinking away
    for (const enemy of this.getEnemies()) {
      if (!enemy.active || enemy.isDead) continue;
      if (Phaser.Math.Distance.Between(this.x, this.y, enemy.x, enemy.y) <= 84) {
        enemy.applyChill(2000);
      }
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocity(this.iceStepDir * this.cfg.shiftAbility.dashSpeed, 0);

    audioSystem.playEvade();
    this.vfx.spawnBurst(this.x, this.y, COLORS.cyan, 10, 24);
    this.play('fs_shift', true);
  }

  private updateIceStep(dtMs: number): void {
    this.iceStepActiveMs -= dtMs;
    this.afterimageTimerMs -= dtMs;

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(this.iceStepDir * this.cfg.shiftAbility.dashSpeed, 0);

    if (this.afterimageTimerMs <= 0) {
      this.afterimageTimerMs = 28;
      this.vfx.spawnAfterimage(this, COLORS.cyan, 0.55);
    }

    if (this.iceStepActiveMs <= 0) {
      this.iceStepActiveMs = 0;
      body.setAllowGravity(true);
      body.setVelocityX(this.iceStepDir * this.cfg.movement.maxSpeed * 0.45);
      this.snapAboveSolidFloor();
    }
  }

  private updateFrostProjectiles(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.sprite.active) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const prevX = p.sprite.x;
      const prevY = p.sprite.y;
      const stepX = p.vx * dt;
      const stepY = p.vy * dt;
      p.sprite.x += stepX;
      p.sprite.y += stepY;
      p.traveled += Math.hypot(stepX, stepY);

      let hitWall = false;
      for (const t of [0.35, 0.7, 1]) {
        const px = prevX + stepX * t;
        const py = prevY + stepY * t;
        if (this.isSolidAt(px, py)) {
          this.vfx.spawnBurst(px, py, 0x9ef4ff, 6, 16);
          p.sprite.destroy();
          this.projectiles.splice(i, 1);
          hitWall = true;
          break;
        }
      }
      if (hitWall) continue;

      if (Math.random() < 0.35) {
        this.vfx.spawnBurst(p.sprite.x, p.sprite.y, COLORS.cyan, 1, 8);
      }

      let consumed = false;
      for (const enemy of this.getEnemies()) {
        if (!enemy.active || enemy.isDead || p.hitSet.has(enemy)) continue;
        const hitW = enemy.isBoss ? 86 : enemy.enemyType === 'sentinel' ? 36 : 34;
        const hitH = enemy.isBoss ? 128 : enemy.enemyType === 'sentinel' ? 48 : 40;

        if (Math.abs(enemy.x - p.sprite.x) <= hitW && Math.abs(enemy.y - p.sprite.y) <= hitH) {
          p.hitSet.add(enemy);
          const { dmg, isFrostbite } = this.calcFrostDamage(p.damage, enemy);
          const dir = p.vx >= 0 ? 1 : -1;
          if (enemy.takeDamage(dmg, dir * p.knockbackX, -28, isFrostbite || p.piercing)) {
            this.registerCombatHit();
            if (isFrostbite && this.hasTalent('fs_deep_chill')) {
              this.heal(5, true);
            }
            if (p.piercing && isFrostbite && !p.cdrApplied && this.hasTalent('fs_ice_lance')) {
              p.cdrApplied = true;
              this.qCooldownMs = Math.max(0, this.qCooldownMs - 2500);
              this.vfx.spawnBurst(p.sprite.x, p.sprite.y, 0xffffff, 6, 18);
            }
            if (p.appliesChill && enemy.active && !enemy.isDead) {
              enemy.applyChill(p.chillMs);
            }
          }
          this.vfx.spawnBurst(p.sprite.x, p.sprite.y, 0x9ef4ff, 8, 22);

          if (!p.piercing) {
            consumed = true;
            break;
          }
        }
      }

      if (consumed || p.traveled >= p.maxRange) {
        p.sprite.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateBlizzardStorms(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.storms.length - 1; i >= 0; i--) {
      const s = this.storms[i];

      // Animate falling shards
      for (let j = s.shards.length - 1; j >= 0; j--) {
        const sh = s.shards[j];
        sh.img.y += sh.vy * dt;
        if (sh.img.y >= sh.endY) {
          this.vfx.spawnBurst(sh.img.x, sh.endY, 0x8ceeff, 4, 14);
          sh.img.destroy();
          s.shards.splice(j, 1);
        }
      }

      if (s.wavesRemaining > 0) {
        s.waveTimerMs -= dtMs;
        if (s.waveTimerMs <= 0) {
          s.wavesRemaining -= 1;
          s.waveTimerMs = this.cfg.wAbility.waveIntervalMs;

          // Visual falling icicle shards across the storm radius
          for (let k = 0; k < 6; k++) {
            const sx = s.x + Phaser.Math.Between(-s.radius + 16, s.radius - 16);
            const floorTop = this.getFloorTopAt(sx, this.y + 110) ?? this.y + 56;
            const img = this.scene.add
              .image(sx, s.y + Phaser.Math.Between(-6, 12), 'fx_blizzard_shard')
              .setDepth(45);
            s.shards.push({ img, vy: 560, endY: floorTop - 4 });
          }

          // Wave AoE damage + Chill inside Blizzard radius
          audioSystem.playHit(false);
          this.vfx.cameraShake(0.003, 70);
          for (const enemy of this.getEnemies()) {
            if (!enemy.active || enemy.isDead) continue;
            if (Math.abs(enemy.x - s.x) <= s.radius) {
              const { dmg, isFrostbite } = this.calcFrostDamage(this.cfg.wAbility.damagePerWave, enemy);
              if (enemy.takeDamage(dmg, 0, -30, isFrostbite)) {
                this.registerCombatHit();
                if (isFrostbite && this.hasTalent('fs_deep_chill')) {
                  this.heal(5, true);
                }
                if (enemy.active && !enemy.isDead) {
                  enemy.applyChill(this.cfg.wAbility.chillDurationMs);
                }
              }
            }
          }
        }
      } else if (s.shards.length === 0) {
        s.cloudRing.destroy();
        this.storms.splice(i, 1);
      }
    }
  }

  private updateWaterElemental(dtMs: number): void {
    if (!this.elementalSprite || this.elementalRemainingMs <= 0) return;

    this.elementalRemainingMs -= dtMs;
    const dir = this.facingRight ? 1 : -1;
    const targetX = this.x - dir * 56;
    const targetY = this.y - 36 + Math.sin(this.scene.time.now * 0.005) * 6;
    const steer = 1 - Math.exp(-7 * (dtMs / 1000));

    this.elementalSprite.x += (targetX - this.elementalSprite.x) * steer;
    this.elementalSprite.y += (targetY - this.elementalSprite.y) * steer;
    this.elementalSprite.setFlipX(!this.facingRight);

    this.elementalFireTimerMs -= dtMs;
    if (this.elementalFireTimerMs <= 0) {
      this.elementalFireTimerMs = this.cfg.rAbility.boltIntervalMs;
      let nearest: Enemy | null = null;
      let bestDist = this.cfg.rAbility.attackRange;
      for (const e of this.getEnemies()) {
        if (!e.active || e.isDead) continue;
        const d = Phaser.Math.Distance.Between(this.elementalSprite.x, this.elementalSprite.y, e.x, e.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = e;
        }
      }
      if (nearest) {
        const ang = Phaser.Math.Angle.Between(
          this.elementalSprite.x,
          this.elementalSprite.y - 4,
          nearest.x,
          nearest.y
        );
        this.elementalSprite.setFlipX(Math.cos(ang) < 0);
        const sprite = this.scene.add
          .image(
            this.elementalSprite.x + Math.cos(ang) * 16,
            this.elementalSprite.y - 4 + Math.sin(ang) * 16,
            'fx_frost_bolt'
          )
          .setDepth(44)
          .setRotation(ang);

        this.projectiles.push({
          sprite,
          vx: Math.cos(ang) * this.cfg.rAbility.boltSpeed,
          vy: Math.sin(ang) * this.cfg.rAbility.boltSpeed,
          damage: this.cfg.rAbility.boltDamage,
          piercing: false,
          appliesChill: true,
          chillMs: this.cfg.rAbility.chillDurationMs,
          knockbackX: 48,
          traveled: 0,
          maxRange: this.cfg.rAbility.attackRange + 60,
          hitSet: new Set()
        });
        audioSystem.playEvade();
        this.vfx.spawnBurst(sprite.x, sprite.y, COLORS.cyan, 4, 14);
      }
    }

    if (this.elementalRemainingMs <= 0) {
      this.elementalRemainingMs = 0;
      this.vfx.spawnBurst(this.elementalSprite.x, this.elementalSprite.y, COLORS.cyan, 12, 26);
      this.elementalSprite.destroy();
      this.elementalSprite = null;
    }
  }

  private updateAnimation(body: Phaser.Physics.Arcade.Body, onGround: boolean): void {
    if (this.hurtLockMs > 0) {
      this.play('fs_hurt', true);
      return;
    }
    if (this.castAnimLockMs > 0) return;
    if (!onGround) {
      this.play(body.velocity.y < 0 ? 'fs_jump' : 'fs_fall', true);
      return;
    }
    this.play(Math.abs(body.velocity.x) > 16 ? 'fs_run' : 'fs_idle', true);
  }

  private cleanupActiveFrostEffects(): void {
    for (const p of this.projectiles) {
      if (p.sprite.active) p.sprite.destroy();
    }
    this.projectiles = [];

    for (const s of this.storms) {
      if (s.cloudRing.active) s.cloudRing.destroy();
      for (const sh of s.shards) {
        if (sh.img.active) sh.img.destroy();
      }
    }
    this.storms = [];

    for (const r of this.frostRings) {
      if (r.graphics.active) r.graphics.destroy();
    }
    this.frostRings = [];

    if (this.elementalSprite) {
      this.elementalSprite.destroy();
      this.elementalSprite = null;
    }
    this.elementalRemainingMs = 0;
  }

  public override destroy(fromScene?: boolean): void {
    this.cleanupActiveFrostEffects();
    super.destroy(fromScene);
  }
}
