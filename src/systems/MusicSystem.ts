import { audioManager, type TrackName } from '../utils/AudioManager';

export type { TrackName };

/**
 * Thin compatibility facade delegating all BGM control to src/utils/AudioManager.ts.
 */
export const musicSystem = {
  isMuted: (): boolean => audioManager.isMuted(),
  setMuted: (mute: boolean): void => audioManager.setMuted(mute),
  toggleMute: (): boolean => audioManager.toggleMute(),
  setVolumes: (opts: { music?: number; sfx?: number }): void => audioManager.setVolumes(opts),
  duckFor: (durationMs = 2500): void => audioManager.duckMusicFor(durationMs),
  unlock: (): void => audioManager.unlock(),
  playTrack: (track: TrackName, fadeMs?: number): void => audioManager.playMusic(track, fadeMs),
  playActMusic: (act: number, fadeMs?: number): void => audioManager.playActMusic(act, fadeMs),
  setBossMode: (active: boolean, fadeMs?: number): void => audioManager.setBossMode(active, fadeMs),
  stop: (fadeMs?: number): void => audioManager.stopMusic(fadeMs),
  dispose: (fadeMs?: number): void => audioManager.dispose(fadeMs)
};
