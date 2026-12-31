import Phaser from 'phaser';
import { getTalentTiersForHero, getXpForLevel } from '../config/talents';
import type { VFXSystem } from '../systems/VFXSystem';
import type { HeroId, PlayerCarryoverState, TalentId, TalentTierDef, UltimateChoice } from '../types/game';

/**
 * State and behaviour every playable hero shares: health, levelling, talents, combo tracking and
 * ability cooldown bookkeeping. Hero classes add their kit on top and override where they differ
 * (the Shadow Hunter's Demon Form, Evasion and Hunt are the only non-default status queries).
 */
export abstract class BaseHero extends Phaser.Physics.Arcade.Sprite {
  public abstract readonly heroId: HeroId;
  public abstract readonly cfg: { maxHp: number };

  // Assigned by each hero's constructor from its config.
  public baseMaxHp = 0;
  public maxHp = 0;
  public hp = 0;
  public level = 1;
  public xp = 0;
  public bonusDamage = 0;
  public ultimateChoice: UltimateChoice = 'none';
  public selectedTalents = new Set<TalentId>();
  public facingRight = true;
  public isDead = false;

  protected vfx!: VFXSystem;

  protected dropThroughTimerMs = 0;
  protected comboCount = 0;
  protected comboTimerMs = 0;
  protected readonly comboMaxMs = 3200;

  protected qCooldownMs = 0;
  protected wCooldownMs = 0;
  protected eCooldownMs = 0;
  protected rCooldownMs = 0;
  protected shiftCooldownMs = 0;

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

  public isDropThroughActive(): boolean {
    return this.dropThroughTimerMs > 0;
  }

  // Status queries the HUD asks of every hero; only heroes that have the mechanic override them.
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
}
