/// <reference types="vite/client" />

export type TrackName =
  | 'title'
  | 'bridge'
  | 'sanctum'
  | 'spire'
  | 'citadel'
  | 'crypt'
  | 'hollow_spire'
  | 'boss';

export interface CustomMusicConfig {
  /** Base folder served from public/audio */
  basePath: string;
  /** Candidate filenames checked in priority order per track */
  candidates: Record<TrackName, string[]>;
}

/** Maps 1-based Act number (1..6) to its internal track key. */
export const ACT_TRACK_MAP: Record<number, TrackName> = {
  1: 'bridge',
  2: 'sanctum',
  3: 'spire',
  4: 'citadel',
  5: 'crypt',
  6: 'hollow_spire'
};

/** Default master volume mix (music slightly lower than SFX for punchy combat feedback). */
export const DEFAULT_AUDIO_VOLUMES = {
  music: 0.42,
  sfx: 0.85
} as const;

export const DEFAULT_CROSSFADE_MS = 600;

export interface RequiredAudioTrackSpec {
  act: number | null;
  track: TrackName;
  bpm: number;
  filename: string;
  label: string;
}

/** Canonical list of the 7 expected `.mp3` soundtrack assets for dev checks & docs. */
export const REQUIRED_AUDIO_TRACKS: readonly RequiredAudioTrackSpec[] = [
  { act: 1, track: 'bridge', bpm: 134, filename: 'act1_observatory.mp3', label: 'Act 1 - The Forgotten Observatory' },
  { act: 2, track: 'sanctum', bpm: 140, filename: 'act2_fortress.mp3', label: 'Act 2 - The Sun-Bleached Keep / Fortress' },
  { act: 3, track: 'spire', bpm: 138, filename: 'act3_frozen_spire.mp3', label: 'Act 3 - The Frozen Spire' },
  { act: 4, track: 'citadel', bpm: 148, filename: 'act4_magma.mp3', label: 'Act 4 - The Magma Core / Infernal Bridge' },
  { act: 5, track: 'crypt', bpm: 142, filename: 'act5_crypt.mp3', label: 'Act 5 - The Haunted Crypt' },
  { act: 6, track: 'hollow_spire', bpm: 146, filename: 'act6_hollow_spire.mp3', label: 'Act 6 - Cursed Hollow Spire' },
  { act: null, track: 'boss', bpm: 156, filename: 'boss_theme.mp3', label: 'Boss Fight Theme (All Acts)' }
] as const;

/**
 * Clean drop-in music config: drop `.mp3` (or `.ogg` / test `.wav`) files into `public/audio/`
 * and AudioManager detects & loops them automatically via `/audio/manifest.json`
 * with zero crashes or 404 console errors when files are absent.
 */
export const CUSTOM_MUSIC_CONFIG: CustomMusicConfig = {
  basePath: '/audio',
  candidates: {
    title: ['title_theme.mp3', 'title_theme.ogg', 'act1_observatory.mp3', 'act1_observatory.wav', 'level_theme.ogg', 'level_theme.mp3'],
    bridge: ['act1_observatory.mp3', 'act1_observatory.ogg', 'act1_observatory.wav', 'level_theme.ogg', 'level_theme.mp3'],
    sanctum: ['act2_fortress.mp3', 'act2_fortress.ogg', 'act2_fortress.wav', 'level2_theme.ogg', 'level2_theme.mp3'],
    spire: ['act3_frozen_spire.mp3', 'act3_frozen_spire.ogg', 'act3_frozen_spire.wav', 'level3_theme.ogg', 'level3_theme.mp3'],
    citadel: ['act4_magma.mp3', 'act4_magma.ogg', 'act4_magma.wav', 'level4_theme.ogg', 'level4_theme.mp3'],
    crypt: ['act5_crypt.mp3', 'act5_crypt.ogg', 'act5_crypt.wav', 'level5_theme.ogg', 'level5_theme.mp3'],
    hollow_spire: ['act6_hollow_spire.mp3', 'act6_hollow_spire.ogg', 'act6_hollow_spire.wav', 'level6_theme.ogg', 'level6_theme.mp3'],
    boss: ['boss_theme.mp3', 'boss_theme.ogg', 'boss_theme.wav']
  }
};

export interface PhaserSoundLike {
  locked?: boolean;
  unlock?: () => void;
  context?: AudioContext;
}

interface CustomFadeChannel {
  url: string;
  filename: string;
  el: HTMLAudioElement;
  gain: number;
  startGain: number;
  targetGain: number;
  elapsedMs: number;
  durationMs: number;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface AcousticBar {
  root: number;       // Bass root (octave 2)
  guitarChord: number[]; // 4-note acoustic guitar open voicing (octave 3-4)
  luteArp: number[];  // 8-step rhythmic plucked lute motif
  brassNotes: number[];  // Heroic French horn / orchestral brass notes (octave 3)
}

/**
 * Unified AudioManager for Heroes of the Fallen Realm.
 * - Non-blocking drop-in custom loop support (`public/audio/level_theme.ogg` or `.mp3`)
 * - Auto-unlocks Web Audio on the first user click or keypress
 * - Global mute toggle synced with key `M` and top-right HUD button
 * - Built-in instrumental fallback soundtrack (NO vocals!):
 *     Driving galloping acoustic guitar + rhythmic plucked lute + heroic orchestral brass
 *     + soaring strings + pounding medieval war drums (134 BPM Level 1 / 138 BPM Level 2 / 116 BPM Title)
 * - Subtle Web Audio SFX for slashes, hits, jumps, Q/W/E/R abilities, XP pickups, and enemy defeat
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private musicMaster: GainNode | null = null;
  private proceduralGain: GainNode | null = null;
  private proceduralVoiceBus: GainNode | null = null;
  private sfxMaster: GainNode | null = null;
  private dryMusic: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private wetMusic: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pluckCache = new Map<string, AudioBuffer>();

  private muted = false;
  private unlocked = false;
  private currentTrack: TrackName | null = null;
  private pendingTrack: TrackName | null = null;

  // Act & Boss state tracking
  private activeAct: number | null = null;
  private bossMode = false;
  private savedNonBossTrack: TrackName | null = null;

  // External custom drop-in audio file state (non-blocking)
  private manifestLoaded = false;
  private devMissingReported = false;
  private availableFiles = new Set<string>();
  private activeCustom: CustomFadeChannel | null = null;
  private fadingOutCustom: CustomFadeChannel[] = [];
  private fadeTimerId: number | null = null;
  private lastFadeTickMs = 0;
  private proceduralStopTimer: number | null = null;
  private proceduralSwapTimer: number | null = null;
  private proceduralTrack: TrackName | null = null;
  private proceduralTargetGain = 0;
  private pendingStopAfterFade = false;
  private transitionGen = 0;
  private duckMultiplier = 1;
  private customDuckTimer: number | null = null;

  // Fallback procedural scheduler state
  private timerId: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  private musicVolume: number = DEFAULT_AUDIO_VOLUMES.music;
  private sfxVolume: number = DEFAULT_AUDIO_VOLUMES.sfx;

  // ============================================================================
  // LEVEL 1 FALLBACK THEME: "Moonlit Ruins Gallop" (134 BPM, D Dorian / D Minor, 16 Bars)
  // Mysterious moonlit lute/guitar opening -> builds into triumphant brass & soaring strings!
  // ============================================================================
  private readonly bridgeBars: AcousticBar[] = [
    // Bars 0-3: Mysterious Moonlit Ruins (Dm -> C -> Bb -> A7sus4/A) — Acoustic guitar + plucked lute
    { root: 38, guitarChord: [50, 57, 62, 65], luteArp: [62, 69, 65, 62, 69, 65, 64, 62], brassNotes: [50, 57] },
    { root: 36, guitarChord: [48, 55, 60, 64], luteArp: [60, 67, 64, 60, 67, 64, 62, 60], brassNotes: [48, 55] },
    { root: 34, guitarChord: [46, 53, 58, 62], luteArp: [58, 65, 62, 58, 65, 62, 60, 58], brassNotes: [46, 53] },
    { root: 33, guitarChord: [45, 52, 57, 61], luteArp: [57, 64, 61, 57, 64, 61, 64, 61], brassNotes: [45, 52] },

    // Bars 4-7: Building Adventure (Dm -> F -> C -> G/A) — War drums + heroic brass enter
    { root: 38, guitarChord: [50, 57, 62, 65], luteArp: [62, 65, 69, 65, 62, 69, 65, 64], brassNotes: [50, 57, 62] },
    { root: 41, guitarChord: [53, 57, 60, 65], luteArp: [65, 69, 72, 69, 65, 72, 69, 65], brassNotes: [53, 57, 60] },
    { root: 36, guitarChord: [48, 55, 60, 64], luteArp: [60, 64, 67, 64, 60, 67, 64, 62], brassNotes: [48, 55, 60] },
    { root: 33, guitarChord: [45, 52, 57, 61], luteArp: [57, 61, 64, 69, 64, 61, 57, 61], brassNotes: [45, 52, 57] },

    // Bars 8-11: Triumphant Heroic Melody (F -> C -> Dm -> Bb -> C) — Full soaring strings + brass!
    { root: 41, guitarChord: [53, 57, 60, 65], luteArp: [65, 69, 72, 69, 65, 69, 72, 69], brassNotes: [53, 60, 65] },
    { root: 36, guitarChord: [48, 55, 60, 64], luteArp: [64, 67, 72, 67, 64, 67, 72, 67], brassNotes: [48, 55, 64] },
    { root: 34, guitarChord: [46, 53, 58, 62], luteArp: [62, 65, 70, 65, 62, 65, 70, 65], brassNotes: [46, 53, 62] },
    { root: 33, guitarChord: [45, 52, 57, 61], luteArp: [61, 64, 69, 64, 61, 64, 67, 64], brassNotes: [45, 52, 61] },

    // Bars 12-15: Adventurous Climax & Seamless Turnaround (Dm -> Bb -> C -> A7)
    { root: 38, guitarChord: [50, 57, 62, 65], luteArp: [62, 69, 65, 69, 62, 65, 69, 74], brassNotes: [50, 57, 62] },
    { root: 34, guitarChord: [46, 53, 58, 62], luteArp: [58, 65, 62, 65, 58, 62, 65, 70], brassNotes: [46, 53, 58] },
    { root: 36, guitarChord: [48, 55, 60, 64], luteArp: [60, 67, 64, 67, 60, 64, 67, 72], brassNotes: [48, 55, 60] },
    { root: 33, guitarChord: [45, 52, 57, 61], luteArp: [57, 64, 61, 64, 67, 64, 61, 57], brassNotes: [45, 52, 57] }
  ];

  // Triumphant, adventurous soaring strings + heroic horn melody (warm D4..D5 register — never shrill!)
  // [stepIndex (0..255), midiNote, duration16ths, layerBrass]
  private readonly bridgeMelody: Array<[number, number, number, boolean]> = [
    // Bars 0-3: Mysterious moonlit cello/lute motif
    [0, 62, 6, false], [6, 65, 4, false], [10, 64, 6, false],
    [16, 60, 6, false], [22, 62, 4, false], [26, 55, 6, false],
    [32, 58, 6, false], [38, 62, 4, false], [42, 60, 6, false],
    [48, 57, 12, false], [60, 61, 4, false],

    // Bars 4-7: Building heroic adventure theme (strings + French horns)
    [64, 62, 6, true], [70, 65, 2, true], [72, 69, 4, true], [76, 67, 4, true],
    [80, 65, 6, true], [86, 69, 4, true], [90, 72, 6, true],
    [96, 71, 6, true], [102, 67, 4, true], [106, 64, 6, true],
    [112, 69, 8, true], [120, 67, 4, true], [124, 64, 4, true],

    // Bars 8-11: Triumphant soaring chorus (rich F -> C -> Bb -> A7)
    [128, 69, 6, true], [134, 72, 2, true], [136, 74, 4, true], [140, 72, 4, true],
    [144, 67, 6, true], [150, 72, 4, true], [154, 71, 6, true],
    [160, 70, 6, true], [166, 69, 2, true], [168, 65, 4, true], [172, 62, 4, true],
    [176, 64, 8, true], [184, 69, 4, true], [188, 67, 4, true],

    // Bars 12-15: Grand adventurous turnaround
    [192, 69, 4, true], [196, 65, 4, true], [200, 62, 4, true], [204, 69, 4, true],
    [208, 70, 6, true], [214, 69, 2, true], [216, 65, 8, true],
    [224, 67, 6, true], [230, 71, 4, true], [234, 72, 6, true],
    [240, 69, 8, true], [248, 64, 4, true], [252, 61, 4, true]
  ];

  private bridgeMelMap = new Map<number, [number, number, boolean]>();

  constructor() {
    for (const [step, note, dur, brass] of this.bridgeMelody) {
      this.bridgeMelMap.set(step, [note, dur, brass]);
    }

    // Automatically unlock audio on the first user click or keypress anywhere in the window
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('heroes_audio_prefs_v1');
        if (raw) {
          const prefs = JSON.parse(raw) as { muted?: boolean; music?: number; sfx?: number };
          if (typeof prefs.muted === 'boolean') this.muted = prefs.muted;
          if (typeof prefs.music === 'number' && Number.isFinite(prefs.music)) {
            this.musicVolume = Math.max(0, Math.min(1, prefs.music));
          }
          if (typeof prefs.sfx === 'number' && Number.isFinite(prefs.sfx)) {
            this.sfxVolume = Math.max(0, Math.min(1, prefs.sfx));
          }
        }
      } catch {
        // Ignore storage errors (private mode / blocked storage)
      }
      const onFirstGesture = (): void => {
        this.unlock();
      };
      window.addEventListener('pointerdown', onFirstGesture, { passive: true });
      window.addEventListener('keydown', onFirstGesture, { passive: true });
      if (import.meta.env?.DEV) {
        (window as unknown as { __heroesAudio?: unknown }).__heroesAudio = {
          status: () => this.getAudioStatusReport(),
          setBossMode: (active: boolean, fadeMs?: number) => this.setBossMode(active, fadeMs),
          playActMusic: (act: number, fadeMs?: number) => this.playActMusic(act, fadeMs),
          setVolumes: (music?: number, sfx?: number) => this.setVolumes({ music, sfx })
        };
      }
      void this.loadAudioManifest();
    }
  }

  /**
   * Returns expected `.mp3` filenames from `REQUIRED_AUDIO_TRACKS` that are not yet in `public/audio/`.
   */
  public getMissingAudioFiles(): string[] {
    return REQUIRED_AUDIO_TRACKS
      .filter((spec) => !this.availableFiles.has(spec.filename))
      .map((spec) => spec.filename);
  }

  /**
   * Concise runtime status snapshot for dev inspection (never displayed in production HUD).
   */
  public getAudioStatusReport(): {
    manifestLoaded: boolean;
    present: string[];
    missing: string[];
    activeTrack: TrackName | null;
    bossMode: boolean;
    usingProceduralFallback: boolean;
  } {
    const present = REQUIRED_AUDIO_TRACKS
      .filter((spec) => this.availableFiles.has(spec.filename))
      .map((spec) => spec.filename);
    const missing = this.getMissingAudioFiles();
    return {
      manifestLoaded: this.manifestLoaded,
      present,
      missing,
      activeTrack: this.currentTrack,
      bossMode: this.bossMode,
      usingProceduralFallback: this.activeCustom === null
    };
  }

  private reportMissingAudioInDev(): void {
    if (!import.meta.env?.DEV || this.devMissingReported) return;
    this.devMissingReported = true;
    const missingSpecs = REQUIRED_AUDIO_TRACKS.filter((spec) => !this.availableFiles.has(spec.filename));
    if (missingSpecs.length === 0) return;
    const lines = missingSpecs.map(
      (s) => `  - public/audio/${s.filename} (${s.track}, ${s.bpm} BPM)`
    );
    console.warn(
      `[AudioManager] ${missingSpecs.length}/${REQUIRED_AUDIO_TRACKS.length} custom .mp3 track(s) missing; using 16-bit SNES procedural synth fallbacks silently.\n` +
        `${lines.join('\n')}\n` +
        `Tip: run "node scripts/render-test-audio-wavs.mjs --to-public" to test the file-streaming crossfade pipeline.`
    );
  }

  /**
   * Non-blocking check for user-supplied music files in public/audio/
   * (zero 404 console errors when empty; never blocks game startup).
   */
  private async loadAudioManifest(): Promise<void> {
    try {
      const res = await fetch(`${CUSTOM_MUSIC_CONFIG.basePath}/manifest.json`, { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as { files?: string[] };
        this.availableFiles = new Set(json.files ?? []);
      }
    } catch {
      // Silently fall back to procedural instrumental acoustic/orchestral loop
    } finally {
      this.manifestLoaded = true;
      this.reportMissingAudioInDev();
      const desired = this.bossMode ? 'boss' : this.currentTrack;
      if (desired && !this.pendingStopAfterFade) {
        const customUrl = this.resolveCustomTrackUrl(desired);
        if (customUrl && (!this.activeCustom || this.activeCustom.url !== customUrl.url)) {
          this.transitionToTrack(desired, DEFAULT_CROSSFADE_MS);
        }
      }
    }
  }

  private resolveCustomTrackUrl(track: TrackName): { url: string; filename: string } | null {
    if (!this.manifestLoaded) return null;
    for (const name of CUSTOM_MUSIC_CONFIG.candidates[track]) {
      if (this.availableFiles.has(name)) {
        return { url: `${CUSTOM_MUSIC_CONFIG.basePath}/${name}`, filename: name };
      }
    }
    return null;
  }

  private getEffectiveMusicVol(): number {
    return this.muted ? 0 : Math.max(0, Math.min(1, this.musicVolume * this.duckMultiplier));
  }

  private syncCustomVolumes(): void {
    const effVol = this.getEffectiveMusicVol();
    if (this.activeCustom) {
      this.activeCustom.el.muted = this.muted;
      this.activeCustom.el.volume = Math.max(0, Math.min(1, this.activeCustom.gain * effVol));
    }
    for (const ch of this.fadingOutCustom) {
      ch.el.muted = this.muted;
      ch.el.volume = Math.max(0, Math.min(1, ch.gain * effVol));
    }
  }

  private saveAudioPrefs(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        'heroes_audio_prefs_v1',
        JSON.stringify({ muted: this.muted, music: this.musicVolume, sfx: this.sfxVolume })
      );
    } catch {
      // Ignore storage errors
    }
  }

  public getVolumes(): { music: number; sfx: number } {
    return { music: this.musicVolume, sfx: this.sfxVolume };
  }

  public setVolumes(opts: { music?: number; sfx?: number }): void {
    if (typeof opts.music === 'number' && Number.isFinite(opts.music)) {
      this.musicVolume = Math.max(0, Math.min(1, opts.music));
    }
    if (typeof opts.sfx === 'number' && Number.isFinite(opts.sfx)) {
      this.sfxVolume = Math.max(0, Math.min(1, opts.sfx));
    }
    if (this.musicMaster && this.ctx) {
      this.musicMaster.gain.setTargetAtTime(this.getEffectiveMusicVol(), this.ctx.currentTime, 0.03);
    }
    if (this.sfxMaster && this.ctx) {
      this.sfxMaster.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, this.ctx.currentTime, 0.02);
    }
    this.syncCustomVolumes();
    this.saveAudioPrefs();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isBossMode(): boolean {
    return this.bossMode;
  }

  public getActiveAct(): number | null {
    return this.activeAct;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.musicMaster && this.ctx) {
      this.musicMaster.gain.setTargetAtTime(this.getEffectiveMusicVol(), this.ctx.currentTime, 0.03);
    }
    if (this.sfxMaster && this.ctx) {
      this.sfxMaster.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, this.ctx.currentTime, 0.02);
    }
    this.syncCustomVolumes();
    this.saveAudioPrefs();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public duckMusicFor(durationMs = 2500): void {
    if (this.muted) return;

    this.duckMultiplier = 0.24;
    if (this.musicMaster && this.ctx) {
      const now = this.ctx.currentTime;
      this.musicMaster.gain.cancelScheduledValues(now);
      this.musicMaster.gain.setTargetAtTime(this.getEffectiveMusicVol(), now, 0.04);
    }
    this.syncCustomVolumes();

    if (this.customDuckTimer !== null) window.clearTimeout(this.customDuckTimer);
    this.customDuckTimer = window.setTimeout(() => {
      this.customDuckTimer = null;
      this.duckMultiplier = 1;
      if (this.musicMaster && this.ctx) {
        this.musicMaster.gain.setTargetAtTime(this.getEffectiveMusicVol(), this.ctx.currentTime, 0.35);
      }
      this.syncCustomVolumes();
    }, durationMs);
  }

  public unlock(phaserSound?: PhaserSoundLike): void {
    if (phaserSound) {
      try {
        if (phaserSound.locked && typeof phaserSound.unlock === 'function') {
          phaserSound.unlock();
        }
        if (phaserSound.context && phaserSound.context.state === 'suspended') {
          void phaserSound.context.resume().catch(() => {});
        }
      } catch {
        // Ignore Phaser sound unlock errors safely
      }
    }

    if (!this.ctx && typeof window !== 'undefined') {
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();

          this.compressor = this.ctx.createDynamicsCompressor();
          this.compressor.threshold.value = -14;
          this.compressor.knee.value = 16;
          this.compressor.ratio.value = 4.5;
          this.compressor.attack.value = 0.006;
          this.compressor.release.value = 0.15;
          this.compressor.connect(this.ctx.destination);

          this.musicMaster = this.ctx.createGain();
          this.musicMaster.gain.value = this.getEffectiveMusicVol();
          this.musicMaster.connect(this.compressor);

          this.proceduralGain = this.ctx.createGain();
          this.proceduralGain.gain.value = this.proceduralTargetGain;
          this.proceduralGain.connect(this.musicMaster);

          this.sfxMaster = this.ctx.createGain();
          this.sfxMaster.gain.value = this.muted ? 0 : this.sfxVolume;
          this.sfxMaster.connect(this.compressor);

          this.dryMusic = this.ctx.createGain();
          this.dryMusic.gain.value = 0.84;
          this.dryMusic.connect(this.proceduralGain);

          // Crisp indie-studio hall reverb (1.5s warm tail — clean, modern, never muddy)
          this.reverbNode = this.ctx.createConvolver();
          this.reverbNode.buffer = this.buildHallImpulse(this.ctx, 1.5, 3.0);
          this.wetMusic = this.ctx.createGain();
          this.wetMusic.gain.value = 0.32;
          this.reverbNode.connect(this.wetMusic);
          this.wetMusic.connect(this.proceduralGain);

          this.proceduralVoiceBus = this.ctx.createGain();
          this.proceduralVoiceBus.gain.value = 1;
          this.proceduralVoiceBus.connect(this.dryMusic);
          this.proceduralVoiceBus.connect(this.reverbNode);

          const nLen = Math.floor(this.ctx.sampleRate * 1.2);
          this.noiseBuffer = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
          const nd = this.noiseBuffer.getChannelData(0);
          for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
        }
      } catch {
        // Safely continue without audio if Web Audio is unavailable
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    this.unlocked = true;

    if (this.activeCustom && this.activeCustom.el.paused && !this.pendingStopAfterFade) {
      void this.activeCustom.el.play().catch(() => {});
    }

    if (this.pendingTrack) {
      const next = this.pendingTrack;
      this.pendingTrack = null;
      this.transitionToTrack(next, DEFAULT_CROSSFADE_MS);
    }
  }

  public playActMusic(act: number, fadeMs = DEFAULT_CROSSFADE_MS): void {
    const clamped = Math.max(1, Math.min(6, Math.round(act)));
    const track = ACT_TRACK_MAP[clamped] ?? 'bridge';
    this.activeAct = clamped;
    this.bossMode = false;
    this.savedNonBossTrack = track;
    this.playMusic(track, fadeMs);
  }

  public setBossMode(active: boolean, fadeMs = DEFAULT_CROSSFADE_MS): void {
    if (active) {
      if (this.bossMode && this.currentTrack === 'boss' && !this.pendingStopAfterFade) {
        this.unlock();
        return;
      }
      if (this.currentTrack && this.currentTrack !== 'boss') {
        this.savedNonBossTrack = this.currentTrack;
      }
      this.bossMode = true;
      this.playMusic('boss', fadeMs);
      return;
    }

    if (!this.bossMode) return;
    this.bossMode = false;
    const returnTrack =
      this.activeAct !== null
        ? ACT_TRACK_MAP[this.activeAct] ?? this.savedNonBossTrack
        : this.savedNonBossTrack;
    if (returnTrack) {
      this.playMusic(returnTrack, fadeMs);
    }
  }

  public playMusic(track: TrackName, fadeMs = DEFAULT_CROSSFADE_MS): void {
    const wasStopping = this.pendingStopAfterFade;
    this.pendingStopAfterFade = false;
    if (track !== 'boss') {
      this.savedNonBossTrack = track;
    }

    const alreadySettledOnTrack =
      !wasStopping &&
      this.proceduralSwapTimer === null &&
      this.proceduralStopTimer === null &&
      this.currentTrack === track &&
      (this.activeCustom !== null || (this.timerId !== null && this.proceduralTrack === track));

    if (alreadySettledOnTrack) {
      this.unlock();
      return;
    }

    this.currentTrack = track;
    this.pendingTrack = null;
    if (!this.unlocked) {
      this.unlock();
    }
    this.transitionToTrack(track, fadeMs);
    if (this.activeCustom === null && this.ctx?.state !== 'running') {
      this.pendingTrack = track;
    }
  }

  public stopMusic(fadeMs = 0): void {
    this.transitionGen += 1;
    const gen = this.transitionGen;
    this.clearTransitionTimers();
    this.pendingTrack = null;
    this.bossMode = false;

    if (fadeMs <= 0) {
      this.pendingStopAfterFade = false;
      this.currentTrack = null;
      this.stopProcedural();
      this.resetProceduralVoiceBus();
      this.setProceduralGainImmediate(0);
      this.destroyAllCustomAudio();
      return;
    }

    this.pendingStopAfterFade = true;
    this.currentTrack = null;
    this.fadeOutActiveCustom(fadeMs);
    if (this.timerId !== null) {
      this.rampProceduralGain(0, fadeMs);
      this.proceduralStopTimer = window.setTimeout(() => {
        this.proceduralStopTimer = null;
        if (gen !== this.transitionGen) return;
        if (this.pendingStopAfterFade) {
          this.stopProcedural();
          this.resetProceduralVoiceBus();
          this.pendingStopAfterFade = false;
        }
      }, fadeMs + 40);
    }
  }

  public dispose(fadeMs = 0): void {
    if (this.customDuckTimer !== null) {
      window.clearTimeout(this.customDuckTimer);
      this.customDuckTimer = null;
    }
    this.duckMultiplier = 1;
    this.activeAct = null;
    this.savedNonBossTrack = null;
    this.bossMode = false;
    this.stopMusic(fadeMs);
  }

  private clearTransitionTimers(): void {
    if (this.proceduralStopTimer !== null) {
      window.clearTimeout(this.proceduralStopTimer);
      this.proceduralStopTimer = null;
    }
    if (this.proceduralSwapTimer !== null) {
      window.clearTimeout(this.proceduralSwapTimer);
      this.proceduralSwapTimer = null;
    }
  }

  private resetProceduralVoiceBus(): void {
    if (!this.ctx || !this.dryMusic || !this.reverbNode) return;
    if (this.proceduralVoiceBus) {
      try {
        this.proceduralVoiceBus.disconnect();
      } catch {
        // Already disconnected
      }
    }
    this.proceduralVoiceBus = this.ctx.createGain();
    this.proceduralVoiceBus.gain.value = 1;
    this.proceduralVoiceBus.connect(this.dryMusic);
    this.proceduralVoiceBus.connect(this.reverbNode);
  }

  private setProceduralGainImmediate(val: number): void {
    this.proceduralTargetGain = val;
    if (this.proceduralGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.proceduralGain.gain.cancelScheduledValues(now);
      this.proceduralGain.gain.setValueAtTime(val, now);
    }
  }

  private rampProceduralGain(target: number, durationMs: number): void {
    this.proceduralTargetGain = target;
    if (!this.proceduralGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    const param = this.proceduralGain.gain as AudioParam & {
      cancelAndHoldAtTime?: (t: number) => AudioParam;
    };
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(now);
    } else {
      const cur = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(cur, now);
    }
    if (durationMs <= 16) {
      param.setValueAtTime(target, now);
    } else {
      param.linearRampToValueAtTime(target, now + durationMs / 1000);
    }
  }

  private fadeOutActiveCustom(durationMs: number): void {
    if (!this.activeCustom) return;
    const ch = this.activeCustom;
    this.activeCustom = null;
    if (ch.gain <= 0.005 || durationMs <= 16) {
      ch.el.pause();
      ch.el.src = '';
      return;
    }
    ch.startGain = ch.gain;
    ch.targetGain = 0;
    ch.elapsedMs = 0;
    ch.durationMs = Math.max(16, durationMs);
    this.fadingOutCustom.push(ch);
    // Cap concurrent fading <audio> elements so rapid switching never stacks voices
    while (this.fadingOutCustom.length > 2) {
      const oldest = this.fadingOutCustom.shift();
      if (oldest) {
        oldest.el.pause();
        oldest.el.src = '';
      }
    }
    this.ensureFadeTicker();
  }

  private ensureFadeTicker(): void {
    if (this.fadeTimerId !== null || typeof window === 'undefined') return;
    this.lastFadeTickMs = performance.now();
    this.fadeTimerId = window.setInterval(() => this.tickCustomFades(), 16);
  }

  private tickCustomFades(): void {
    const now = performance.now();
    const dtMs = Math.min(80, Math.max(0, now - this.lastFadeTickMs));
    this.lastFadeTickMs = now;
    const effVol = this.getEffectiveMusicVol();
    let anyActive = false;

    if (this.activeCustom) {
      const ch = this.activeCustom;
      if (ch.gain !== ch.targetGain) {
        ch.elapsedMs += dtMs;
        const t = Math.min(1, ch.elapsedMs / Math.max(1, ch.durationMs));
        ch.gain = ch.startGain + (ch.targetGain - ch.startGain) * t;
        anyActive = t < 1;
      }
      ch.el.muted = this.muted;
      ch.el.volume = Math.max(0, Math.min(1, ch.gain * effVol));
    }

    for (let i = this.fadingOutCustom.length - 1; i >= 0; i--) {
      const ch = this.fadingOutCustom[i];
      ch.elapsedMs += dtMs;
      const t = Math.min(1, ch.elapsedMs / Math.max(1, ch.durationMs));
      ch.gain = ch.startGain * (1 - t);
      ch.el.muted = this.muted;
      ch.el.volume = Math.max(0, Math.min(1, ch.gain * effVol));
      if (t >= 1) {
        ch.el.pause();
        ch.el.src = '';
        this.fadingOutCustom.splice(i, 1);
      } else {
        anyActive = true;
      }
    }

    if (!anyActive && this.fadingOutCustom.length === 0) {
      if (this.fadeTimerId !== null) {
        window.clearInterval(this.fadeTimerId);
        this.fadeTimerId = null;
      }
    }
  }

  private destroyAllCustomAudio(): void {
    if (this.fadeTimerId !== null) {
      window.clearInterval(this.fadeTimerId);
      this.fadeTimerId = null;
    }
    if (this.activeCustom) {
      this.activeCustom.el.pause();
      this.activeCustom.el.src = '';
      this.activeCustom = null;
    }
    for (const ch of this.fadingOutCustom) {
      ch.el.pause();
      ch.el.src = '';
    }
    this.fadingOutCustom = [];
  }

  private transitionToTrack(track: TrackName, fadeMs: number): void {
    this.transitionGen += 1;
    const gen = this.transitionGen;
    this.clearTransitionTimers();
    this.pendingStopAfterFade = false;
    const safeFade = Math.max(0, fadeMs);

    const custom = this.resolveCustomTrackUrl(track);
    if (custom) {
      // Case A: Custom drop-in MP3/OGG/WAV file exists
      if (this.activeCustom && this.activeCustom.url === custom.url) {
        this.activeCustom.startGain = this.activeCustom.gain;
        this.activeCustom.targetGain = 1;
        this.activeCustom.elapsedMs = 0;
        this.activeCustom.durationMs = Math.max(16, safeFade);
        this.ensureFadeTicker();
        if (this.activeCustom.el.paused) {
          void this.activeCustom.el.play().catch(() => {});
        }
      } else {
        this.fadeOutActiveCustom(safeFade);
        const el = new Audio(custom.url);
        el.loop = true;
        el.preload = 'auto';
        el.volume = safeFade <= 0 ? this.getEffectiveMusicVol() : 0;
        el.muted = this.muted;
        const ch: CustomFadeChannel = {
          url: custom.url,
          filename: custom.filename,
          el,
          gain: safeFade <= 0 ? 1 : 0,
          startGain: safeFade <= 0 ? 1 : 0,
          targetGain: 1,
          elapsedMs: 0,
          durationMs: Math.max(16, safeFade)
        };
        el.addEventListener('error', () => {
          // Silently remove broken/missing file and crossfade to procedural fallback
          this.availableFiles.delete(ch.filename);
          if (gen !== this.transitionGen) return;
          if (this.activeCustom === ch) {
            this.activeCustom = null;
            el.pause();
            el.src = '';
            if (this.currentTrack === track && !this.pendingStopAfterFade) {
              this.startProcedural(track);
              this.rampProceduralGain(1, Math.max(120, safeFade));
            }
          }
        });
        this.activeCustom = ch;
        this.ensureFadeTicker();
        void el.play().catch(() => {
          // Autoplay blocked until first click/keypress — unlock() will resume it safely
        });
      }

      if (this.timerId !== null) {
        this.rampProceduralGain(0, safeFade);
        this.proceduralStopTimer = window.setTimeout(() => {
          this.proceduralStopTimer = null;
          if (gen !== this.transitionGen) return;
          if (!this.pendingStopAfterFade && this.activeCustom) {
            this.stopProcedural();
            this.resetProceduralVoiceBus();
          }
        }, safeFade + 40);
      }
      return;
    }

    // Case B: Missing custom file -> silently crossfade procedural fallback loop
    this.fadeOutActiveCustom(safeFade);
    if (this.timerId === null) {
      this.setProceduralGainImmediate(safeFade <= 0 ? 1 : 0);
      this.startProcedural(track);
      this.rampProceduralGain(1, safeFade);
    } else if (this.proceduralTrack !== track) {
      if (safeFade <= 0) {
        this.startProcedural(track);
        this.setProceduralGainImmediate(1);
      } else {
        const outMs = Math.max(60, Math.round(safeFade * 0.42));
        const inMs = Math.max(80, Math.round(safeFade * 0.58));
        this.rampProceduralGain(0, outMs);
        this.proceduralSwapTimer = window.setTimeout(() => {
          this.proceduralSwapTimer = null;
          if (gen !== this.transitionGen) return;
          if (this.currentTrack === track && !this.pendingStopAfterFade) {
            this.startProcedural(track);
            this.rampProceduralGain(1, inMs);
          }
        }, outMs);
      }
    } else {
      this.rampProceduralGain(1, safeFade);
    }
  }

  private startProcedural(track: TrackName): void {
    if (this.timerId !== null) window.clearInterval(this.timerId);
    if (this.proceduralTrack !== track) {
      this.resetProceduralVoiceBus();
    }
    this.proceduralTrack = track;
    this.stepIndex = 0;
    if (this.ctx) this.nextStepTime = this.ctx.currentTime + 0.06;
    this.timerId = window.setInterval(() => this.schedulerTick(track), 24);
  }

  private stopProcedural(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.proceduralTrack = null;
  }

  private schedulerTick(track: TrackName): void {
    if (!this.ctx || !this.musicMaster || this.proceduralTrack !== track) return;
    if (this.ctx.state !== 'running') return;

    const bpm =
      track === 'boss'
        ? 156
        : track === 'citadel'
          ? 148
          : track === 'hollow_spire'
            ? 146
            : track === 'crypt'
              ? 142
              : track === 'sanctum'
                ? 140
                : track === 'spire'
                  ? 138
                  : track === 'bridge'
                    ? 134
                    : 116;
    const sixteenth = 60 / bpm / 4;

    if (this.nextStepTime < this.ctx.currentTime - 0.25) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
    }

    while (this.nextStepTime < this.ctx.currentTime + 0.14) {
      this.scheduleAcousticOrchestralStep(track, this.stepIndex, this.nextStepTime, sixteenth);
      this.stepIndex = (this.stepIndex + 1) % 256;
      this.nextStepTime += sixteenth;
    }
  }

  private scheduleAcousticOrchestralStep(
    track: TrackName,
    step: number,
    time: number,
    sixteenth: number
  ): void {
    // Route Acts 2-6 & Boss to their own distinct 16-bit SNES compositions!
    if (track === 'sanctum') {
      this.scheduleDistinctSnesStep('sanctum', step, time, sixteenth);
      return;
    }
    if (track === 'spire') {
      this.scheduleDistinctSnesStep('spire', step, time, sixteenth);
      return;
    }
    if (track === 'citadel') {
      this.scheduleDistinctSnesStep('citadel', step, time, sixteenth);
      return;
    }
    if (track === 'crypt') {
      this.scheduleDistinctSnesStep('crypt', step, time, sixteenth);
      return;
    }
    if (track === 'hollow_spire') {
      this.scheduleDistinctSnesStep('hollow_spire', step, time, sixteenth);
      return;
    }
    if (track === 'boss') {
      this.scheduleDistinctSnesStep('boss', step, time, sixteenth);
      return;
    }

    const isTitle = track === 'title';
    const bars = this.bridgeBars;
    const melMap = this.bridgeMelMap;

    const barIdx = Math.floor(step / 16);
    const beatStep = step % 16;
    const section = Math.floor(barIdx / 4);
    const bar = bars[barIdx];

    // 1. DRIVING GALLOPING ACOUSTIC GUITAR (classic 16th-note galloping strum: 0, 2, 3, 6, 8, 10, 11, 14!)
    const isGallopDown = beatStep === 0 || beatStep === 6 || beatStep === 8 || beatStep === 14;
    const isGallopUp = beatStep === 2 || beatStep === 3 || beatStep === 10 || beatStep === 11;
    if (isGallopDown || (!isTitle && isGallopUp)) {
      const strumVol = isGallopDown ? 0.145 : 0.085;
      const chordSlice = isGallopDown ? bar.guitarChord : bar.guitarChord.slice(1);
      this.playAcousticGuitarStrum(chordSlice, time, strumVol, isGallopDown);
    }

    // 2. RHYTHMIC PLUCKED LUTE (medieval 8th-note melodic arpeggio counterpoint!)
    if (beatStep % 2 === 0) {
      const luteMidi = bar.luteArp[Math.floor(beatStep / 2) % bar.luteArp.length];
      const accent = beatStep % 4 === 0 ? 0.115 : 0.075;
      this.playPluckedLute(luteMidi, time, accent);
    }

    // 3. WARM BASS / CONTRABASS FOUNDATION
    if (beatStep === 0 || beatStep === 8 || (section >= 1 && beatStep === 6)) {
      this.playOrchestralBass(bar.root, time, sixteenth * (beatStep === 6 ? 2 : 7), beatStep === 0 ? 0.22 : 0.16);
    }

    // 4. HEROIC ORCHESTRAL BRASS & SOARING STRINGS (NO VOCALS!)
    if (beatStep === 0 && (section >= 1 || isTitle)) {
      this.playStringEnsemblePad(bar.guitarChord, time, sixteenth * 15.5, section >= 2 ? 0.11 : 0.075);
      if (section >= 1) {
        this.playHeroicBrassChord(bar.brassNotes, time, sixteenth * 14, section >= 2 ? 0.11 : 0.08);
      }
    }

    // 5. TRIUMPHANT ADVENTUROUS MELODY (Soaring Strings + French Horn doubling from Bar 4 onward!)
    const mel = melMap.get(step);
    if (mel) {
      const [note, durSteps, layerBrass] = mel;
      const dur = sixteenth * durSteps * 0.96;
      if (section === 0) {
        // Mysterious moonlit intro: plucked lute lead + soft solo string
        this.playPluckedLute(note, time, 0.135);
        this.playSoaringStringsLead(note, time, dur, 0.085);
      } else {
        this.playSoaringStringsLead(note, time, dur, section >= 2 ? 0.15 : 0.12);
        if (layerBrass && !isTitle) {
          // Warm French horn an octave below for heroic orchestral depth (never piercing!)
          this.playFrenchHornLead(note - 12, time, dur, section >= 2 ? 0.14 : 0.105);
        }
      }
    }

    // 6. POUNDING MEDIEVAL WAR DRUMS (Frame drum / bodhran gallop + war tom + wood rim!)
    if (!isTitle || section >= 1) {
      const kickHit = beatStep === 0 || beatStep === 6 || beatStep === 8 || (section >= 2 && beatStep === 14);
      if (kickHit) {
        this.playMedievalWarDrum(time, beatStep === 0 ? 0.28 : 0.2);
      }
      if (section >= 1 && (beatStep === 4 || beatStep === 12)) {
        this.playMedievalSnareTom(time, 0.16);
      }
      // Galloping frame-drum 16th-note pulse
      if (beatStep === 2 || beatStep === 3 || beatStep === 10 || beatStep === 11) {
        this.playFrameDrumTap(time, beatStep === 3 || beatStep === 11 ? 0.11 : 0.075);
      }
      if (beatStep === 0 && barIdx % 4 === 0 && section >= 1) {
        this.playWarmCymbal(time, 0.1);
      }
    } else if (beatStep === 0 || beatStep === 8) {
      this.playMedievalWarDrum(time, 0.16);
    }
  }

  // ============================================================================
  // INSTRUMENTAL SYNTHESIS: KARPLUS-STRONG ACOUSTIC GUITAR / LUTE + ORCHESTRA
  // ============================================================================

  private connectMusic(node: AudioNode, wetAmount: number): void {
    if (!this.ctx || !this.proceduralVoiceBus) return;
    if (wetAmount > 0 && this.reverbNode) {
      // Route dry through voice bus (isolated per track for instant clean cut on hard stop/swap)
      node.connect(this.proceduralVoiceBus);
    } else {
      node.connect(this.proceduralVoiceBus);
    }
  }

  /**
   * Karplus-Strong physical-modeling plucked string buffer (cached per pitch & timber)
   * produces remarkably authentic crisp acoustic guitar & medieval lute plucks!
   */
  private getPluckBuffer(midi: number, style: 'guitar' | 'lute'): AudioBuffer | null {
    if (!this.ctx) return null;
    const key = `${style}_${midi}`;
    const existing = this.pluckCache.get(key);
    if (existing) return existing;

    const sr = this.ctx.sampleRate;
    const freq = midiToFreq(midi);
    const period = Math.max(8, Math.round(sr / freq));
    const durSec = style === 'guitar' ? 0.72 : 0.52;
    const length = Math.floor(sr * durSec);
    const buf = this.ctx.createBuffer(1, length, sr);
    const out = buf.getChannelData(0);

    const ring = new Float32Array(period);
    // Bright woody pick transient excitation
    let prev = 0;
    for (let i = 0; i < period; i++) {
      const white = Math.random() * 2 - 1;
      const shaped = style === 'lute' ? white * 0.72 + prev * 0.28 : white * 0.55 + prev * 0.45;
      ring[i] = shaped;
      prev = shaped;
    }

    const damping = style === 'guitar' ? 0.9945 : 0.9915;
    let ptr = 0;
    for (let i = 0; i < length; i++) {
      const nextPtr = (ptr + 1) % period;
      const sample = ring[ptr];
      out[i] = sample;
      ring[ptr] = 0.5 * (sample + ring[nextPtr]) * damping;
      ptr = nextPtr;
    }

    if (this.pluckCache.size > 160) this.pluckCache.clear();
    this.pluckCache.set(key, buf);
    return buf;
  }

  private playAcousticGuitarStrum(notes: number[], time: number, vol: number, downstroke: boolean): void {
    if (!this.ctx) return;
    const ordered = downstroke ? notes : [...notes].reverse();
    const perNote = vol / Math.max(1, ordered.length * 0.68);

    ordered.forEach((midi, idx) => {
      const buf = this.getPluckBuffer(midi, 'guitar');
      if (!buf || !this.ctx) return;
      const t = time + idx * 0.011; // Authentic 11ms acoustic pick-across-strings strum!
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bodyFilter = this.ctx.createBiquadFilter();
      bodyFilter.type = 'lowpass';
      bodyFilter.frequency.setValueAtTime(2600, t);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(perNote, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);

      src.connect(bodyFilter);
      bodyFilter.connect(gain);
      this.connectMusic(gain, 0.24);
      src.start(t);
      src.stop(t + 0.55);
    });
  }

  private playPluckedLute(midi: number, time: number, vol: number): void {
    if (!this.ctx) return;
    const buf = this.getPluckBuffer(midi, 'lute');
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, time);
    filter.Q.value = 0.65;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.44);

    src.connect(filter);
    filter.connect(gain);
    this.connectMusic(gain, 0.34);
    src.start(time);
    src.stop(time + 0.46);
  }

  private playOrchestralBass(midi: number, time: number, dur: number, vol: number): void {
    if (!this.ctx) return;
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    this.connectMusic(gain, 0.1);
    osc.start(time);
    osc2.start(time);
    osc.stop(time + dur + 0.03);
    osc2.stop(time + dur + 0.03);
  }

  private playStringEnsemblePad(notes: number[], time: number, dur: number, vol: number): void {
    if (!this.ctx) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1650, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + Math.min(0.24, dur * 0.25));
    gain.gain.setValueAtTime(vol * 0.85, time + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(gain);
    this.connectMusic(gain, 0.55);

    for (const midi of notes) {
      const f = midiToFreq(midi);
      for (const dt of [-6, 6]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, time);
        osc.detune.setValueAtTime(dt, time);
        osc.connect(filter);
        osc.start(time);
        osc.stop(time + dur + 0.04);
      }
    }
  }

  private playSoaringStringsLead(midi: number, time: number, dur: number, vol: number): void {
    if (!this.ctx) return;
    const freq = midiToFreq(midi);

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-5, time);
    osc2.detune.setValueAtTime(5, time);

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.setValueAtTime(5.6, time);
    lfoGain.gain.setValueAtTime(0, time);
    lfoGain.gain.linearRampToValueAtTime(8, time + Math.min(0.18, dur * 0.4));
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.detune);
    lfoGain.connect(osc2.detune);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2150, time);
    filter.Q.value = 0.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.04);
    gain.gain.setValueAtTime(vol * 0.88, time + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    this.connectMusic(gain, 0.45);

    lfo.start(time);
    osc1.start(time);
    osc2.start(time);
    lfo.stop(time + dur + 0.04);
    osc1.stop(time + dur + 0.04);
    osc2.stop(time + dur + 0.04);
  }

  private playHeroicBrassChord(notes: number[], time: number, dur: number, vol: number): void {
    if (!this.ctx) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(380, time);
    filter.frequency.exponentialRampToValueAtTime(1250, time + 0.14);
    filter.frequency.linearRampToValueAtTime(640, time + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(gain);
    this.connectMusic(gain, 0.42);

    for (const midi of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midi), time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.04);
    }
  }

  private playFrenchHornLead(midi: number, time: number, dur: number, vol: number): void {
    if (!this.ctx) return;
    const freq = midiToFreq(midi);
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.value = -4;
    osc2.detune.value = 4;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, time);
    filter.frequency.exponentialRampToValueAtTime(1320, time + 0.055);
    filter.frequency.exponentialRampToValueAtTime(780, time + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.03);
    gain.gain.setValueAtTime(vol * 0.85, time + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    this.connectMusic(gain, 0.38);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.04);
    osc2.stop(time + dur + 0.04);
  }

  /**
   * Distinct 16-bit SNES compositions for Acts 2-6 and Boss Fight so every Act
   * and every Boss transition sounds unmistakably different even before .mp3s are added.
   */
  private scheduleDistinctSnesStep(
    theme: 'sanctum' | 'spire' | 'citadel' | 'crypt' | 'hollow_spire' | 'boss',
    step: number,
    time: number,
    sixteenth: number
  ): void {
    const barIdx = Math.floor(step / 16) % 8; // Tight, catchy 8-bar repeating chorus loop
    const beat = step % 16;

    if (theme === 'sanctum') {
      // ACT 2 — The Sun-Bleached Keep / Fortress (140 BPM, E minor, marching snare + chiptune guitar)
      const roots = [40, 40, 36, 38, 40, 43, 41, 35];
      const chords = [
        [52, 55, 59], [52, 55, 59], [48, 52, 55], [50, 54, 57],
        [52, 55, 59], [55, 59, 62], [53, 57, 60], [47, 51, 54]
      ];
      const leads: Array<Array<[number, number, number]>> = [
        [[0, 64, 3], [4, 67, 2], [6, 71, 4], [12, 69, 4]],
        [[0, 67, 4], [4, 64, 2], [6, 62, 4], [12, 64, 4]],
        [[0, 60, 3], [4, 64, 3], [8, 67, 4], [12, 64, 4]],
        [[0, 66, 4], [6, 69, 4], [10, 67, 2], [12, 62, 4]],
        [[0, 64, 2], [2, 67, 2], [4, 71, 4], [8, 76, 4], [12, 74, 4]],
        [[0, 71, 4], [6, 74, 4], [10, 71, 2], [12, 67, 4]],
        [[0, 69, 4], [4, 72, 4], [8, 69, 4], [12, 65, 4]],
        [[0, 66, 6], [6, 71, 4], [10, 66, 2], [12, 63, 4]]
      ];
      const root = roots[barIdx];
      if (beat % 2 === 0) this.playOrchestralBass(root + (beat === 14 ? 2 : 0), time, sixteenth * 1.8, 0.21);
      if (beat === 0 || beat === 6 || beat === 12) this.playHeroicBrassChord(chords[barIdx], time, sixteenth * 2.5, 0.09);
      for (const [b, n, d] of leads[barIdx]) {
        if (b === beat) this.playChiptuneGuitarLead(n, time, sixteenth * d * 0.92, 0.14);
      }
      if (beat === 0 || beat === 8) this.playMedievalWarDrum(time, 0.25);
      // Marching snare cadence
      if (beat === 4 || beat === 12 || beat === 14 || beat === 15) {
        this.playMedievalSnareTom(time, beat === 14 || beat === 15 ? 0.1 : 0.18);
      }
      if (beat % 2 === 0) this.playHiHat(time, beat % 4 === 2 ? 0.07 : 0.04, false);
      return;
    }

    if (theme === 'spire') {
      // ACT 3 — The Frozen Spire (138 BPM, F# minor, sparkling crystal bells + icy arps + soaring strings)
      const roots = [42, 38, 45, 40, 42, 38, 47, 44];
      const arps = [
        [66, 69, 73, 78, 73, 69, 73, 78],
        [62, 66, 69, 74, 69, 66, 69, 74],
        [69, 73, 76, 81, 76, 73, 76, 81],
        [64, 68, 71, 76, 71, 68, 71, 76],
        [66, 69, 73, 78, 81, 78, 73, 69],
        [62, 66, 69, 74, 78, 74, 69, 66],
        [71, 74, 78, 83, 78, 74, 71, 66],
        [68, 71, 73, 76, 73, 71, 68, 61]
      ];
      const melNotes = [
        [[0, 73, 6], [6, 76, 2], [8, 78, 8]],
        [[0, 74, 6], [6, 73, 2], [8, 69, 8]],
        [[0, 76, 4], [4, 81, 4], [8, 78, 4], [12, 73, 4]],
        [[0, 71, 8], [8, 76, 4], [12, 73, 4]],
        [[0, 78, 6], [6, 81, 2], [8, 80, 4], [12, 78, 4]],
        [[0, 74, 6], [6, 78, 2], [8, 76, 4], [12, 73, 4]],
        [[0, 74, 4], [4, 78, 4], [8, 83, 6], [14, 80, 2]],
        [[0, 76, 8], [8, 73, 8]]
      ];
      if (beat % 2 === 0) {
        const bellMidi = arps[barIdx][Math.floor(beat / 2)];
        this.playCrystalBell(bellMidi, time, sixteenth * 2.4, beat % 4 === 0 ? 0.11 : 0.07);
      }
      if (beat === 0 || beat === 8) this.playOrchestralBass(roots[barIdx], time, sixteenth * 6, 0.18);
      if (beat === 0) this.playStringEnsemblePad([roots[barIdx] + 12, roots[barIdx] + 15, roots[barIdx] + 19], time, sixteenth * 15, 0.085);
      for (const [b, n, d] of melNotes[barIdx]) {
        if (b === beat) this.playSoaringStringsLead(n, time, sixteenth * d * 0.94, 0.115);
      }
      if (beat === 0 || beat === 6 || beat === 10) this.playMedievalWarDrum(time, 0.18);
      if (beat % 2 === 1) this.playHiHat(time, beat === 7 || beat === 15 ? 0.09 : 0.055, beat === 7 || beat === 15);
      return;
    }

    if (theme === 'citadel') {
      // ACT 4 — The Magma Core / Infernal Bridge (148 BPM, C# Phrygian, fierce tribal drums + chromatic riff)
      const roots = [37, 38, 37, 40, 37, 38, 42, 39];
      const riffs = [
        [37, 37, 38, 37, 41, 37, 40, 38],
        [38, 38, 40, 38, 42, 38, 41, 38],
        [37, 37, 44, 37, 43, 37, 41, 40],
        [40, 40, 41, 40, 44, 41, 40, 38],
        [37, 37, 38, 40, 41, 43, 44, 43],
        [38, 38, 41, 43, 44, 43, 41, 38],
        [42, 42, 44, 42, 46, 44, 42, 41],
        [39, 41, 42, 44, 42, 41, 39, 37]
      ];
      const leads: Array<Array<[number, number, number]>> = [
        [[0, 61, 2], [2, 62, 2], [4, 61, 4], [8, 65, 4], [12, 64, 4]],
        [[0, 62, 3], [4, 65, 3], [8, 68, 4], [12, 65, 4]],
        [[0, 61, 2], [2, 65, 2], [4, 68, 4], [8, 67, 2], [10, 65, 2], [12, 62, 4]],
        [[0, 64, 4], [4, 65, 4], [8, 68, 4], [12, 67, 4]],
        [[0, 68, 2], [2, 69, 2], [4, 71, 2], [6, 73, 4], [10, 71, 2], [12, 68, 4]],
        [[0, 69, 4], [4, 73, 4], [8, 72, 4], [12, 69, 4]],
        [[0, 66, 4], [4, 69, 2], [6, 73, 4], [10, 70, 2], [12, 68, 4]],
        [[0, 67, 6], [6, 65, 2], [8, 64, 4], [12, 61, 4]]
      ];
      if (beat % 2 === 0) {
        const riffMidi = riffs[barIdx][Math.floor(beat / 2)];
        this.playOrchestralBass(riffMidi, time, sixteenth * 1.7, 0.24);
      }
      if (beat === 0 || beat === 3 || beat === 6 || beat === 10 || beat === 12) {
        this.playMedievalWarDrum(time, beat === 0 ? 0.29 : 0.2);
      }
      if (beat === 4 || beat === 12) this.playMedievalSnareTom(time, 0.19);
      if (beat === 2 || beat === 7 || beat === 9 || beat === 14) this.playFrameDrumTap(time, 0.13);
      for (const [b, n, d] of leads[barIdx]) {
        if (b === beat) this.playChiptuneGuitarLead(n, time, sixteenth * d * 0.88, 0.15);
      }
      if (beat === 0) this.playHeroicBrassChord([roots[barIdx] + 12, roots[barIdx] + 19], time, sixteenth * 4, 0.11);
      return;
    }

    if (theme === 'crypt') {
      // ACT 5 — The Haunted Crypt (142 BPM, D harmonic minor, gothic harpsichord + fast rock bass + violin-synth)
      const roots = [38, 38, 34, 33, 38, 41, 40, 33];
      const chords = [
        [50, 53, 57], [50, 53, 57], [46, 50, 53], [45, 49, 52],
        [50, 53, 57], [53, 57, 60], [52, 55, 58], [45, 49, 52]
      ];
      const leads: Array<Array<[number, number, number]>> = [
        [[0, 69, 2], [2, 70, 2], [4, 69, 2], [6, 65, 2], [8, 62, 4], [12, 65, 4]],
        [[0, 69, 2], [2, 73, 2], [4, 74, 4], [8, 70, 4], [12, 69, 4]],
        [[0, 70, 4], [4, 69, 2], [6, 65, 2], [8, 62, 4], [12, 67, 4]],
        [[0, 64, 6], [6, 61, 2], [8, 64, 4], [12, 69, 4]],
        [[0, 74, 3], [4, 73, 3], [8, 74, 2], [10, 70, 2], [12, 69, 4]],
        [[0, 72, 4], [4, 69, 4], [8, 65, 4], [12, 72, 4]],
        [[0, 70, 4], [4, 67, 4], [8, 64, 4], [12, 67, 4]],
        [[0, 69, 4], [4, 64, 4], [8, 61, 4], [12, 64, 4]]
      ];
      // Dramatic baroque harpsichord stabs!
      if (beat === 0 || beat === 3 || beat === 6 || beat === 8 || beat === 11 || beat === 14) {
        this.playHarpsichordStab(chords[barIdx].map((n) => n + 12), time, beat === 0 || beat === 8 ? 0.13 : 0.09);
      }
      if (beat % 2 === 0) this.playOrchestralBass(roots[barIdx] + (beat % 4 === 2 ? 12 : 0), time, sixteenth * 1.6, 0.2);
      for (const [b, n, d] of leads[barIdx]) {
        if (b === beat) this.playSoaringStringsLead(n, time, sixteenth * d * 0.9, 0.14);
      }
      // Crisp double-kick retro drums
      if (beat === 0 || beat === 1 || beat === 8 || beat === 9 || beat === 14) this.playMedievalWarDrum(time, 0.21);
      if (beat === 4 || beat === 12) this.playMedievalSnareTom(time, 0.19);
      if (beat % 2 === 0) this.playHiHat(time, 0.06, false);
      return;
    }

    if (theme === 'hollow_spire') {
      // ACT 6 — Cursed Hollow Spire (146 BPM, C minor, twilight choir-strings + furious acoustic riff + brass finale)
      const roots = [36, 44, 41, 43, 36, 39, 41, 43];
      const chords = [
        [48, 51, 55], [44, 48, 51], [41, 44, 48], [43, 47, 50],
        [48, 51, 55], [51, 55, 58], [41, 44, 48], [43, 47, 50]
      ];
      const leads: Array<Array<[number, number, number]>> = [
        [[0, 67, 4], [4, 72, 4], [8, 70, 2], [10, 68, 2], [12, 67, 4]],
        [[0, 68, 4], [4, 72, 4], [8, 75, 4], [12, 72, 4]],
        [[0, 72, 4], [4, 70, 2], [6, 68, 2], [8, 65, 4], [12, 68, 4]],
        [[0, 71, 6], [6, 74, 4], [10, 72, 2], [12, 67, 4]],
        [[0, 72, 2], [2, 74, 2], [4, 75, 4], [8, 79, 4], [12, 77, 4]],
        [[0, 75, 4], [4, 74, 2], [6, 72, 2], [8, 70, 4], [12, 74, 4]],
        [[0, 72, 4], [4, 75, 4], [8, 74, 4], [12, 72, 4]],
        [[0, 71, 4], [4, 74, 4], [8, 79, 6], [14, 74, 2]]
      ];
      if (beat === 0) this.playStringEnsemblePad(chords[barIdx].map((n) => n + 12), time, sixteenth * 15.5, 0.105);
      // Furious plucked acoustic riff
      if (beat === 0 || beat === 2 || beat === 3 || beat === 6 || beat === 8 || beat === 10 || beat === 12 || beat === 14) {
        this.playPluckedLute(chords[barIdx][beat % 3] + 12, time, beat % 4 === 0 ? 0.11 : 0.08);
      }
      if (beat % 2 === 0) this.playOrchestralBass(roots[barIdx], time, sixteenth * 1.8, 0.21);
      for (const [b, n, d] of leads[barIdx]) {
        if (b === beat) {
          this.playFrenchHornLead(n - 12, time, sixteenth * d * 0.94, 0.13);
          this.playSoaringStringsLead(n, time, sixteenth * d * 0.92, 0.115);
        }
      }
      if (beat === 0 || beat === 6 || beat === 8 || beat === 14) this.playMedievalWarDrum(time, 0.25);
      if (beat === 4 || beat === 12) this.playMedievalSnareTom(time, 0.18);
      if (beat % 2 === 1) this.playHiHat(time, 0.06, false);
      return;
    }

    // BOSS FIGHT THEME (156 BPM, A minor / D-dominant power duet, relentless gallop + shredding chiptune guitar + brass!)
    const roots = [33, 33, 38, 36, 33, 41, 40, 40];
    const chords = [
      [45, 52, 57], [45, 52, 57], [50, 57, 62], [48, 55, 60],
      [45, 52, 57], [53, 60, 65], [52, 56, 59], [52, 59, 64]
    ];
    const leads: Array<Array<[number, number, number]>> = [
      [[0, 69, 2], [2, 72, 2], [4, 76, 4], [8, 74, 2], [10, 72, 2], [12, 71, 2], [14, 72, 2]],
      [[0, 69, 2], [2, 76, 2], [4, 79, 4], [8, 76, 4], [12, 72, 4]],
      [[0, 74, 2], [2, 77, 2], [4, 81, 4], [8, 79, 2], [10, 77, 2], [12, 76, 4]],
      [[0, 72, 2], [2, 76, 2], [4, 79, 4], [8, 76, 2], [10, 74, 2], [12, 72, 4]],
      [[0, 81, 2], [2, 79, 2], [4, 76, 2], [6, 72, 2], [8, 74, 4], [12, 76, 4]],
      [[0, 77, 3], [4, 76, 3], [8, 74, 2], [10, 72, 2], [12, 69, 4]],
      [[0, 76, 4], [4, 80, 4], [8, 83, 4], [12, 80, 4]],
      [[0, 83, 2], [2, 81, 2], [4, 80, 2], [6, 76, 2], [8, 74, 2], [10, 72, 2], [12, 71, 2], [14, 74, 2]]
    ];
    // Relentless 16th-note galloping bass!
    if (beat === 0 || beat === 2 || beat === 3 || beat === 4 || beat === 6 || beat === 7 || beat === 8 || beat === 10 || beat === 11 || beat === 12 || beat === 14 || beat === 15) {
      this.playOrchestralBass(roots[barIdx] + (beat === 14 || beat === 15 ? 12 : 0), time, sixteenth * 0.9, beat % 4 === 0 ? 0.25 : 0.16);
    }
    if (beat === 0 || beat === 6 || beat === 10) {
      this.playHeroicBrassChord(chords[barIdx], time, sixteenth * 3, 0.13);
    }
    for (const [b, n, d] of leads[barIdx]) {
      if (b === beat) {
        this.playChiptuneGuitarLead(n, time, sixteenth * d * 0.9, 0.15);
        this.playFrenchHornLead(n - 12, time, sixteenth * d * 0.9, 0.11);
      }
    }
    // Explosive boss drum kit
    if (beat === 0 || beat === 3 || beat === 6 || beat === 8 || beat === 9 || beat === 14) {
      this.playMedievalWarDrum(time, beat === 0 || beat === 8 ? 0.3 : 0.22);
    }
    if (beat === 4 || beat === 12 || beat === 15) this.playMedievalSnareTom(time, beat === 15 ? 0.12 : 0.22);
    this.playHiHat(time, beat % 2 === 0 ? 0.08 : 0.045, beat === 6 || beat === 14);
    if (beat === 0 && barIdx % 4 === 0) this.playWarmCymbal(time, 0.12);
  }

  private playChiptuneGuitarLead(midi: number, time: number, dur: number, vol: number): void {
    if (!this.ctx) return;
    const freq = midiToFreq(midi);
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc2.detune.value = 5;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, time);
    filter.frequency.exponentialRampToValueAtTime(1100, time + dur);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.012);
    gain.gain.setValueAtTime(vol * 0.82, time + dur * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    this.connectMusic(gain, 0.26);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.03);
    osc2.stop(time + dur + 0.03);
  }

  private playCrystalBell(midi: number, time: number, dur: number, vol: number): void {
    if (!this.ctx) return;
    const freq = midiToFreq(midi);
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    overtone.frequency.setValueAtTime(freq * 2, time);

    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(vol, time);
    g1.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(vol * 0.35, time);
    g2.gain.exponentialRampToValueAtTime(0.0001, time + dur * 0.45);

    osc.connect(g1);
    overtone.connect(g2);
    this.connectMusic(g1, 0.48);
    this.connectMusic(g2, 0.48);
    osc.start(time);
    overtone.start(time);
    osc.stop(time + dur + 0.03);
    overtone.stop(time + dur + 0.03);
  }

  private playHarpsichordStab(notes: number[], time: number, vol: number): void {
    if (!this.ctx) return;
    const perNote = vol / Math.max(1, notes.length * 0.65);
    for (const midi of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midi), time);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1950, time);
      bp.Q.value = 0.7;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(perNote, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);

      osc.connect(bp);
      bp.connect(gain);
      this.connectMusic(gain, 0.3);
      osc.start(time);
      osc.stop(time + 0.24);
    }
  }

  private playHiHat(time: number, vol: number, open: boolean): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 5200 : 7200, time);

    const gain = this.ctx.createGain();
    const dur = open ? 0.14 : 0.045;
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    src.connect(hp);
    hp.connect(gain);
    this.connectMusic(gain, 0.12);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private playMedievalWarDrum(time: number, vol: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(138, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.14);

    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.26);

    osc.connect(gain);
    this.connectMusic(gain, 0.2);
    osc.start(time);
    osc.stop(time + 0.28);
  }

  private playMedievalSnareTom(time: number, vol: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const body = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(175, time);
    body.frequency.exponentialRampToValueAtTime(98, time + 0.1);
    bg.gain.setValueAtTime(vol * 0.8, time);
    bg.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
    body.connect(bg);
    this.connectMusic(bg, 0.24);
    body.start(time);
    body.stop(time + 0.16);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1350, time);
    bp.Q.value = 1.1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.65, time);
    ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
    src.connect(bp);
    bp.connect(ng);
    this.connectMusic(ng, 0.24);
    src.start(time);
    src.stop(time + 0.12);
  }

  private playFrameDrumTap(time: number, vol: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, time);
    osc.frequency.exponentialRampToValueAtTime(125, time + 0.055);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
    osc.connect(gain);
    this.connectMusic(gain, 0.18);
    osc.start(time);
    osc.stop(time + 0.08);
  }

  private playWarmCymbal(time: number, vol: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, time);
    bp.Q.value = 0.8;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.85);
    src.connect(bp);
    bp.connect(gain);
    this.connectMusic(gain, 0.45);
    src.start(time);
    src.stop(time + 0.88);
  }

  private buildHallImpulse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        const raw = (Math.random() * 2 - 1) * env;
        lp = lp + 0.28 * (raw - lp);
        data[i] = lp;
      }
    }
    return impulse;
  }

  // ============================================================================
  // SUBTLE WEB AUDIO SFX (Twin-Glaive Slashes, Hits, Jump, Q/W/E/R, Defeat, XP)
  // ============================================================================

  private getSfxDest(): { ctx: AudioContext; dest: AudioNode } | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.sfxMaster || this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, dest: this.sfxMaster };
  }

  public playSlash(comboStep: number, empowered: boolean): void {
    const audio = this.getSfxDest();
    if (!audio || !this.noiseBuffer) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;
    const dur = comboStep === 2 ? 0.15 : 0.11;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = 920 + comboStep * 240 + (empowered ? 220 : 0);
    filter.frequency.setValueAtTime(baseFreq * 1.35, now);
    filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, now + dur);
    filter.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    noise.start(now);
    noise.stop(now + dur + 0.02);

    const osc = ctx.createOscillator();
    osc.type = empowered ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(340 + comboStep * 80, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(empowered ? 0.08 : 0.055, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(og);
    og.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playHit(heavy = false): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(heavy ? 180 : 230, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + (heavy ? 0.14 : 0.085));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.2 : 0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.14 : 0.09));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + (heavy ? 0.15 : 0.1));
  }

  public playJump(): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(205, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.11);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playVault(): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.17);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playDash(piercing = false): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;
    const dur = piercing ? 0.21 : 0.14;

    const osc = ctx.createOscillator();
    osc.type = piercing ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(piercing ? 620 : 460, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2100, now);
    filter.frequency.exponentialRampToValueAtTime(300, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(piercing ? 0.15 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playEvade(): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.13);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playShadowForm(): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    [146.8, 220, 293.7, 440].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.78, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, now + 0.42);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.52);
    });
  }

  public playHurt(): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.16);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playEnemyDeath(): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(250, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.24);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.24);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playXpPickup(): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(587.3, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playChime(): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    [440, 554.4, 659.3, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playLand(heavy = false): void {
    const audio = this.getSfxDest();
    if (!audio) return;
    const { ctx, dest } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 128 : 96, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + (heavy ? 0.11 : 0.065));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.14 : 0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.12 : 0.075));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + (heavy ? 0.13 : 0.08));
  }
}

export const audioManager = new AudioManager();
