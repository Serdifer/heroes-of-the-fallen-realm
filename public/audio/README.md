# Heroes of the Fallen Realm — Audio Tracks & Generation Prompts

Drop looping `.mp3` (or `.ogg` / test `.wav`) files directly into this folder (`public/audio/`).
`AudioManager` automatically discovers them via `/audio/manifest.json` (served by Vite), loops them seamlessly, and crossfades (~600ms) between Acts and boss encounters.

- **Missing files are completely safe:** If a file is absent, gameplay continues without crashes, console 404s, or uncaught promise rejections, and `AudioManager` plays its built-in 16-bit SNES procedural synth fallbacks silently.
- **Dev-only asset check:** While running Vite in dev mode, `AudioManager` logs one `console.warn` listing any missing `.mp3` files (never shown in the production HUD). In DevTools you can inspect live state via `window.__heroesAudio.status()`.
- **Optional pipeline test script (dev-only):**
  - `node scripts/render-test-audio-wavs.mjs` — renders short looping `.wav` test files to `scripts/test-audio-out/`.
  - `node scripts/render-test-audio-wavs.mjs --to-public` — writes them into `public/audio/` to test file-streaming & ~600ms crossfades.
  - `node scripts/render-test-audio-wavs.mjs --clean` — removes only those generated test `.wav` files (never touches real `.mp3`s).
- **Controls:** Press **`M`** or click the top-right speaker icon during gameplay to toggle mute. Press **`B`** in any Act to warp to the Boss Arena and trigger the boss music crossfade.
- **Default Mix:** Music volume defaults to `0.42`, SFX volume to `0.85` (configurable via `audioManager.setVolumes({ music, sfx })`).

---

## Expected Filenames

| Context | Act Key | BPM | Filename | Fallback |
| --- | --- | --- | --- | --- |
| Act 1 — The Forgotten Observatory | `bridge` | 134 | `act1_observatory.mp3` | `level_theme.ogg` / `.mp3` / procedural synth |
| Act 2 — The Sun-Bleached Keep / Fortress | `sanctum` | 140 | `act2_fortress.mp3` | `level2_theme.ogg` / `.mp3` / procedural synth |
| Act 3 — The Frozen Spire | `spire` | 138 | `act3_frozen_spire.mp3` | `level3_theme.ogg` / `.mp3` / procedural synth |
| Act 4 — The Magma Core / Infernal Bridge | `citadel` | 148 | `act4_magma.mp3` | `level4_theme.ogg` / `.mp3` / procedural synth |
| Act 5 — The Haunted Crypt | `crypt` | 142 | `act5_crypt.mp3` | `level5_theme.ogg` / `.mp3` / procedural synth |
| Act 6 — Cursed Hollow Spire | `hollow_spire` | 146 | `act6_hollow_spire.mp3` | `level6_theme.ogg` / `.mp3` / procedural synth |
| Boss Fight Theme (all Acts / bosses) | `boss` | 156 | `boss_theme.mp3` | Procedural 156 BPM boss synth loop |

---

## Audio Generation Prompts (Save as `.mp3` in `public/audio/`)

### 1. `act1_observatory.mp3` (`bridge`, 134 BPM)
```text
Upbeat, catchy 16-bit SNES action platformer adventure music, instrumental, seamless loop. Memorable heroic main melody on bright synth brass and crisp plucked harp/lute arpeggios, driving bassline, and punchy retro drums. Mysterious yet adventurous moonlit stone ruins mood with waterfalls and glowing crystals. Clear repeating chorus hook after 8 bars, 134 BPM, starts immediately on the beat, no slow intro, no ambient padding, no vocals.
```

### 2. `act2_fortress.mp3` (`sanctum`, 140 BPM)
```text
Driving 16-bit SNES fantasy combat music, instrumental, seamless loop. Bold marching snare rhythm, heavy chugging bass guitar synth, heroic low brass stabs, and a sharp, catchy lead melody played on distorted chiptune guitar. Urgent, noble fortress-assault energy with a strong repeating hook. 140 BPM, tight retro-modern mix, starts right on the beat, no vocals.
```

### 3. `act3_frozen_spire.mp3` (`spire`, 138 BPM)
```text
Catchy 16-bit SNES winter action platformer music, instrumental, seamless loop. Sparkling bell-synth and icy harp arpeggios layered over a soaring, triumphant string-synth melody, crisp driving hi-hats, and punchy bass. Crisp, exhilarating high-altitude adventure energy—energetic and heroic rather than slow or sleepy. Clear repeating motif, 138 BPM, starts on the beat, no vocals.
```

### 4. `act4_magma.mp3` (`citadel`, 148 BPM)
```text
Intense, catchy 16-bit SNES volcanic level combat music, instrumental, seamless loop. Fast aggressive bass riff, pounding tribal-style retro drums, gritty lead synth melody with fiery chromatic climbs, and driving rhythm chords. Relentless, adrenaline-pumping danger vibe with a memorable heroic counter-melody. 148 BPM, punchy arcade mix, starts immediately, no vocals.
```

### 5. `act5_crypt.mp3` (`crypt`, 142 BPM)
```text
Catchy gothic 16-bit SNES action platformer music, instrumental, seamless loop. Dramatic harpsichord and organ stabs paired with a fast, driving rock bassline, crisp double-kick retro drums, and a soaring heroic violin-synth lead. Spooky yet wildly energetic and fun to fight enemies to—memorable repeating main hook. 142 BPM, starts right on the beat, no vocals.
```

### 6. `act6_hollow_spire.mp3` (`hollow_spire`, 146 BPM)
```text
Climactic 16-bit SNES final-stage action platformer music, instrumental, seamless loop. Sweeping twilight choir-synth pads beneath a furious acoustic-guitar-inspired plucked riff, soaring brass lead melody, and urgent driving percussion. Mysterious, high-stakes, heroic finale energy with an unforgettable repeating hook. 146 BPM, tight mix, starts immediately, no vocals.
```

### 7. `boss_theme.mp3` (`boss`, 156 BPM)
```text
Epic, ultra-catchy 16-bit SNES boss battle music, instrumental, seamless loop. Explosive fast-paced drums, relentless galloping bassline, dramatic orchestral brass hits, and a blisteringly heroic lead melody blending bright synth brass and shredding chiptune guitar. High-stakes, adrenaline-soaked, triumphant duel energy with an instantly hummable chorus hook that loops cleanly. 156 BPM, starts on the very first beat with a punchy hit, no slow buildup, no vocals.
```
