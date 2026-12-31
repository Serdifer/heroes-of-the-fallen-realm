# Heroes of the Fallen Realm — Phase 1 (16-Bit Moonlit Ruin Bridge)

A crisp 16-bit pixel-art side-view 2D action platformer built with **TypeScript**, **Vite**, and **Phaser 3**, locked to a native **`480x270`** virtual resolution (`pixelArt: true`, `roundPixels: true`, `Phaser.Scale.FIT`).

## Controls
- **`A` / `D`** (or Arrow keys): Run with acceleration & deceleration
- **`SPACE`**: Jump (coyote time, jump buffering, variable jump height; double-jump & wing-glide in Demon Form)
- **`S + SPACE`**: Drop through one-way mossy ledges
- **`Left Click`** (or **`J`**): Twin-Glaive 3-hit combo (*Betrayer's Thirst* heals on hit and shaves 1s off cooldowns)
- **`Q` — Dive**: Acrobatic flip directly over the nearest enemy in front of you
- **`W` — Sweeping Strike**: Fast horizontal dash-slash through enemies (+35% basic attack damage buff on hit)
- **`E` — Evasion**: Swirling emerald dodge aura avoiding incoming melee attacks
- **`R` — Metamorphosis**: Leap-slam into winged Demon Form (+60 Max HP, faster attacks, double-jump & glide)
- **`SHIFT` — Blink Step**: Quick dodge dash with invulnerability frames
- **`F`**: Attune the Observatory Checkpoint Shrine
- **`M`**: Toggle Web Audio SFX

## Swapping in Custom Pixel Art Later
All procedural textures and spritesheets live in `src/utils/TextureGen.ts`. To replace any sprite with a custom PNG spritesheet later, place it under `public/assets/` and add an entry to `ASSET_OVERRIDES` in `src/utils/TextureGen.ts`.

## Run Locally
```bash
npm install
npm run dev
```
Then open `http://127.0.0.1:3000/` in your browser.
