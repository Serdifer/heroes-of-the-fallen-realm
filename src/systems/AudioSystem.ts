import { audioManager } from '../utils/AudioManager';

/**
 * Thin compatibility facade delegating all SFX & mute control to src/utils/AudioManager.ts.
 */
export const audioSystem = {
  isMuted: (): boolean => audioManager.isMuted(),
  toggleMute: (): boolean => audioManager.toggleMute(),
  unlock: (): void => audioManager.unlock(),
  playSlash: (comboStep: number, empowered: boolean): void => audioManager.playSlash(comboStep, empowered),
  playHit: (heavy = false): void => audioManager.playHit(heavy),
  playJump: (): void => audioManager.playJump(),
  playDash: (piercing = false): void => audioManager.playDash(piercing),
  playVault: (): void => audioManager.playVault(),
  playShadowForm: (): void => audioManager.playShadowForm(),
  playEvade: (): void => audioManager.playEvade(),
  playHurt: (): void => audioManager.playHurt(),
  playEnemyDeath: (): void => audioManager.playEnemyDeath(),
  playXpPickup: (): void => audioManager.playXpPickup(),
  playChime: (): void => audioManager.playChime(),
  playLand: (heavy = false): void => audioManager.playLand(heavy)
};
