import type Phaser from 'phaser';
import type {
  AbilityCooldownState,
  HeroId,
  HeroResourceHud,
  PlayerCarryoverState,
  TalentId,
  TalentTierDef,
  UltimateChoice
} from '../types/game';

export type DamageKind = 'melee' | 'projectile' | 'hazard';

export interface PlayerInputState {
  left: boolean;
  right: boolean;
  down: boolean;
  jumpPressed: boolean;
  jumpJustPressed: boolean;
  jumpJustReleased: boolean;
  attackJustPressed: boolean;
  attackHeld: boolean;
  aimWorldX: number | null;
  cursorWorldX: number;
  cursorWorldY: number;
  pointerJustClicked: boolean;
  qJustPressed: boolean;
  wJustPressed: boolean;
  eJustPressed: boolean;
  rJustPressed: boolean;
  shiftJustPressed: boolean;
}

export interface PlayableHero extends Phaser.Physics.Arcade.Sprite {
  readonly heroId: HeroId;
  readonly heroName: string;
  baseMaxHp: number;
  maxHp: number;
  hp: number;
  level: number;
  xp: number;
  bonusDamage: number;
  ultimateChoice: UltimateChoice;
  selectedTalents: Set<TalentId>;
  facingRight: boolean;
  isDead: boolean;

  updateHero(dtMs: number, input: PlayerInputState): void;
  snapAboveSolidFloor(): void;
  takeDamage(amount: number, sourceX: number, kind?: DamageKind): boolean;
  heal(amount: number, showNumber?: boolean): void;
  reduceAllCooldowns(amountMs: number): void;
  respawnAt(x: number, y: number): void;
  gainXp(amount: number): void;
  ensureMinimumLevel(minLevel: number): void;
  getXpToNextLevel(): number;
  getPendingTalentTier(): TalentTierDef | null;
  chooseTalent(id: TalentId): boolean;
  getCarryoverState(): PlayerCarryoverState;
  applyCarryoverState(state: PlayerCarryoverState): void;

  isDropThroughActive(): boolean;
  isPhasingThroughEnemies(): boolean;
  isDemonFormActive(): boolean;
  getDemonFormRemainingMs(): number;
  getDemonDurationMs(): number;
  isEvasionActive(): boolean;
  getEvasionRemainingMs(): number;
  getSweepBuffRemainingMs(): number;
  getImmolationRemainingMs(): number;
  getHuntTargetingMs(): number;
  getComboCount(): number;
  getComboTimerRatio(): number;
  getAbilityStates(): AbilityCooldownState[];
  getPortraitKey(): string;
  getStatusBuffs(): string[];
  getHeroResourceHud(): HeroResourceHud | null;
}
