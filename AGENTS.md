# AGENTS.md — Heroes of the Fallen Realm

Guide for AI coding agents and human contributors working on **Heroes of the Fallen Realm**.

---

## 1. Project Overview & Current State

**Heroes of the Fallen Realm** is a 2D side-scrolling **16-bit moonlit pixel-art** cooperative action platformer built with **TypeScript, Vite, Phaser 3, and Socket.IO**.

### Playable Heroes (5)
All heroes share the same core controls (`A/D` move, `Space` jump, `S + Space` drop through one-way platforms, `LMB / J` basic attack, `Q/W/E/R` abilities, `Shift` movement/evade where applicable, `F` interact, `H` hero select, `M` mute, `B` debug warp to boss arena), leveling, and talent trees (`src/config/talents.ts`):
- **Shadow Hunter** (`src/entities/ShadowHunter.ts`, `src/config/shadowHunter.ts`) — Melee twin-glaive assassin; 16-frame normal sheet + 13-frame Demon Form sheet with alternating left/right slashes. Choice of ultimate (`Metamorphosis` vs `Nowhere to Hide`).
- **Frost Sorceress** (`src/entities/FrostSorceress.ts`, `src/config/frostSorceress.ts`) — Ranged ice mage with Chill passive, Blizzard, Cone of Cold, and Summon Water Elemental.
- **Stone Guardian** (`src/entities/StoneGuardian.ts`, `src/config/stoneGuardian.ts`) — Frontline dwarf tank with Second Wind, Storm Bolt (stun), Thunder Clap, Dwarf Toss, and Avatar.
- **Demon Archer** (`src/entities/DemonArcher.ts`, `src/config/demonArcher.ts`) — Agile dual-crossbow marksman with Hatred stacks, Hungering Arrow, Multishot, Vault, and Strafe.
- **Tactical Ranger** (`src/entities/TacticalRanger.ts`, `src/config/tacticalRanger.ts`) — Sustained ranged fighter with Give 'Em Some Pepper (every 4th shot splashes), Penetrating Round, Inspire, Adrenaline Rush, and Hyperion gunship.

### Acts & Boss Roster (6 Active + 3 Modular Stubs)
Every Act is expanded via `src/config/expandLevels.ts` to **`11,800–12,320px` wide × `1,120–1,260px` tall** with a 5-story vertical climb tower, high-altitude sky-bridge ferry, multi-tier split canyon with 3 bidirectional stairwells, calm Pre-Boss Sanctuary Shrine, and a dedicated `1024px` locked Boss Arena.

| Act | Name | Boss | Scale / Archetype |
| --- | --- | --- | --- |
| I | Moonlit Ruin Bridge | **Kargath** (Bridge Warden) | 2.0× Golem brute |
| II | The Obsidian Sanctum | **Malakor** (Obsidian Overlord) | 1.98× Sword knight |
| III | The Frozen Spire | **Vexara** (Glacial Archon) | 2.0× Frost caster |
| IV | The Ashen Citadel | **The Infernal Behemoth** | 2.0× Magma demon beast (`InfernalBehemothBoss.ts`) |
| V | The Haunted Crypt | **The Grave Keeper** | 1.98× Floating necromancer (`GraveKeeperSim` in `src/sim/bosses.ts`) |
| VI | The Cursed Spire | **The Raven Lord** | 1.95× Blinking raven sorcerer (`RavenLordSim` in `src/sim/bosses.ts`) |

The optional bosses (`Webweaver Queen`, `Garden Terror`, `Sun-Temple Guardian`) have specs in `src/config/bosses/` and rigs in `src/sim/rigs.ts`; they use the generic boss AI in `EnemySim`.

### Multiplayer & Audio
- **Single-port Co-op Server (`server/index.mjs` + `server/rooms.mjs`):** Serves static `dist/` files (gzip, conditional requests, immutable caching for hashed bundles and `?v=` sprites) and Socket.IO v4 rooms (max 3 players, 4-8 character room code taken from `?room=CODE`) on port `3001`, with a `/health` endpoint. In dev, `vite.config.ts` proxies `/socket.io` to `http://127.0.0.1:3001`.
- **Co-op model (server-run enemies, client-run heroes):** `src/sim/` is an engine-free simulation of enemies, bosses, ambushes, the boss encounter and rune switches. In co-op each room runs one `WorldSim` on the server (30 Hz; events every tick, positions at 15 Hz, full state on `sim:hello`); in solo the same class runs inside the tab. `GameScene` only talks to a `SimLink` and `Enemy` is a view. Heroes stay client-side: melee hits on a hero are decided by the simulation from reported positions, while projectiles and boss hazards are spawned by events and collided locally. Clients report their hits on enemies as commands. See section 3, invariant 11.
- **Input (`src/input/`):** `VirtualInput` merges gamepad (polled every frame) and the DOM touch overlay (`TouchControls`, styled in `index.html`) into named buttons that scenes read next to their keyboard keys.
- **Audio (`src/utils/AudioManager.ts`):** Browser autoplay unlock, ~600ms crossfading between 6 Act themes + Boss theme, `localStorage` persistence (`heroes_audio_prefs_v1`), Web Audio procedural synth fallbacks, and automatic optional `.mp3/.ogg/.wav` drop-in detection via `/audio/manifest.json` (`public/audio/README.md`).

---

## 2. Repository & Architecture Map

```text
.
├── index.html                  # App entry HTML
├── package.json                # Dependencies & npm scripts
├── tsconfig.json               # Strict TypeScript configuration
├── vite.config.ts              # Vite dev server (port 3000), /socket.io proxy, /audio/manifest.json plugin
├── SPRITE_PROGRESS.md          # Asset & hourly gameplay pass log (Nano Banana quota tracker)
├── Dockerfile, compose.yaml    # Production image; compose publishes HOTFR_PORT (default 30310)
├── systemd/                    # Unit + install.sh that run the compose project from /opt
├── server/
│   ├── index.mjs               # HTTP static server (dist/) + Socket.IO wiring + per-room WorldSim tick; exports createGameServer()
│   └── rooms.mjs               # Pure room registry: codes, slots, payload validation
├── tests/
│   ├── sim/                    # node:test simulation tests (every enemy, every boss, encounter rules)
│   ├── server/                 # node:test unit + socket integration tests
│   └── e2e/                    # Chromium (playwright-core): co-op, per-hero, boss hazards, touch, gamepad
├── public/
│   ├── assets/                 # 16-bit spritesheets, wide backgrounds, masonry tiles, props, icons, voice clip
│   └── audio/                  # Optional drop-in .mp3/.ogg/.wav music tracks + README with prompts
├── scripts/
│   ├── validate-levels.mjs     # Automated 9-check level validator (reachability, clipping, climb-back, boss arena)
│   ├── render-test-audio-wavs.mjs
│   └── process-*.mjs / build-world-assets.mjs   # Sprite chroma-keying, scaling & sheet packing tools
└── src/
    ├── main.ts                 # Phaser game bootstrap & scene registration
    ├── types/game.ts           # Shared TypeScript interfaces & enums
    ├── config/
    │   ├── gameConfig.ts       # Canvas resolution, palette, core constants
    │   ├── levels.ts           # Base 6-Act definitions & exported expanded LEVELS
    │   ├── expandLevels.ts     # Expands every Act (~2x width, +verticality, Pre-Boss Shrine, locked Boss Arena)
    │   ├── talents.ts          # Shared leveling & talent tier definitions
    │   ├── bosses/index.ts     # Boss specs (HP, titles, XP rewards, colors)
    │   └── <heroName>.ts       # Per-hero stats, cooldowns, movement & damage configs (5 files)
    ├── entities/
    │   ├── Hero.ts             # PlayableHero interface
    │   ├── BaseHero.ts         # Shared hero state: health, levelling, talents, combo, cooldowns
    │   ├── Enemy.ts            # Enemy view: draws simulation snapshots, forwards hits/stuns, HP trail bar
    │   ├── Interactable.ts     # CheckpointShrine & RealmPortal
    │   ├── <HeroName>.ts       # 5 hero entity implementations
    ├── scenes/
    │   ├── BootScene.ts        # Preloads all spritesheets/images with ?v=N cache-busting & creates animations
    │   ├── TitleScene.ts       # Title screen
    │   ├── CharacterSelectScene.ts # Hero selector & co-op toggle/room code
    │   ├── GameScene.ts        # Core world loop, terrain, swept moving platforms, boss lockdown, camera
    │   └── UIScene.ts          # HUD: Player HP + trail, Boss HP + Phase II pulse, cooldown flashes, talents
    ├── sim/                    # Engine-free simulation, imported by the client AND by Node (no Phaser, erasable TS only)
    │   ├── world.ts            # WorldSim: players, enemies, ambushes, boss encounter, switches, commands
    │   ├── enemySim.ts         # Enemy + generic boss AI, stats, damage rules
    │   ├── bosses.ts           # Infernal Behemoth, Grave Keeper, Raven Lord
    │   ├── rigs.ts             # Sprite rig data per enemy/boss
    │   └── protocol.ts         # Snapshot, event and command types shared by both ends
    ├── input/
    │   ├── VirtualInput.ts     # Touch + gamepad buttons, last-used device
    │   └── TouchControls.ts    # On-screen pad and buttons for phones/tablets
    ├── systems/
    │   ├── BossHazards.ts      # Client-side boss attacks that persist in the world (spikes, ravens, mortars, tether)
    │   ├── VFXSystem.ts        # Deterministic activeFx pool (zero Phaser tweens, no-op cameraShake)
    │   ├── AudioSystem.ts      # Combat SFX wrapper
    │   └── MusicSystem.ts      # Track types
    ├── net/
    │   ├── MultiplayerClient.ts # Lazy Socket.IO client: room, Act, hero state (20 Hz), sim messages
    │   ├── SimLink.ts          # LocalSimLink (in-tab WorldSim) / RemoteSimLink (server)
    │   ├── RemotePlayerRenderer.ts # Draws allies from their state ticks
    │   └── fxRelay.ts          # Mirrors the local hero's VFX calls to allies
    └── utils/
        ├── AudioManager.ts     # Crossfading music engine + procedural Web Audio fallbacks
        └── *Gen.ts             # Procedural pixel-art texture generators / fallbacks
```

---

## 3. Critical Architectural Decisions & Invariants (DO NOT BREAK)

1. **No Camera Shake:** `VFXSystem.cameraShake()` MUST remain a no-op. The user explicitly rejected screen shake.
2. **No Phaser Tweens for Combat VFX:** Use the deterministic `activeFx` list in `src/systems/VFXSystem.ts` or Phaser spritesheet animations so hitstop never freezes particles, glints, rings, or floating text.
3. **ASCII-Only `pixel_font`:** All `BitmapText` strings rendered with `pixel_font` must stay strictly ASCII within `FONT_CHARS`.
4. **Health Potions Only:** Do NOT add Mana Potions. Every boss guarantees 1 Health Potion drop on defeat.
5. **Swept Kinematic Moving Platforms:** `GameScene.ts` moves platforms in `advanceMovingPlatforms()` **before** `player.updateHero()` and latches the player via `activeRidingPlatform`. **Do NOT re-add `physics.add.collider(this.player, this.movingGroup)`** — teleporting dynamic Arcade bodies against the player causes vertical shaking and falling through upward-moving elevators.
6. **Locked Dormant Boss Arenas:** When `levelDef.bossArena` is defined:
   - Boss spawns dormant (`setBossDormant(true)`).
   - Entering `triggerX` checks for remaining non-boss enemies inside `[minX - 240, maxX]` (`clearing` state).
   - Once cleared, left/right `env_rune_gate` barriers seal the arena, external non-boss enemies freeze, and the camera locks **motionless** onto the arena center until the boss is defeated.
   - Respawning releases barriers and resets/re-dormants the boss cleanly.
7. **Level Reachability & Grounding:** All level edits must maintain zero floating solid walls, bidirectional climb-back (`<= 84px` vertical steps), zero clipping, and zero non-boss enemies inside the boss arena buffer. Always verify with `node scripts/validate-levels.mjs` (`0 error(s), 0 warning(s)`).
8. **Solid Wall Projectile Collision:** Ranged and thrown hero attacks (`FrostSorceress`, `TacticalRanger`, `DemonArcher`, `StoneGuardian`) must check `isPointInsideSolidTerrain()` so projectiles cannot pass through solid walls or sealed rune gates.
9. **No Flat Untextured World Rectangles:** Use sprites or crisp lines/ellipses for shields, telegraphs, gates, and world props (e.g., never re-add boxy `shieldGraphic` rectangles on `obsidian_bulwark`).
10. **Sprite Pipeline Conventions:** Process sheets with uniform per-sheet scaling, magenta chroma-keying, flush feet alignment, and bump `?v=N` cache-busting query params in `src/scenes/BootScene.ts` when replacing existing PNGs.

11. **Co-op consistency:**
    - `src/sim/` must stay runnable by plain Node: no Phaser, no DOM, explicit `.ts` import extensions, `import type` for types, and only erasable TypeScript (no enums, parameter properties or namespaces). Config it imports (`levels.ts`, `expandLevels.ts`, `gameConfig.ts`, `bosses/`) follows the same rules and is copied into the Docker runtime image.
    - Enemy behaviour, health and anything two players must agree on belongs in `WorldSim`, reported through a `SimEvent` AND `fullState()` (late joiners only get the latter). Never decide it in `GameScene` or `Enemy`.
    - Enemy ids are stable: `e<index>` for `levelDef.enemies`, `<ambushId>:<index>` for ambush waves, `m<n>` for minions. Do not reorder those arrays at runtime.
    - `Enemy` is a view. It may predict (health, chill, stun) for responsiveness but the next snapshot wins.
    - Solo play must not open a socket: it uses `LocalSimLink`, and `multiplayerClient` only connects when co-op is toggled on.
    - New input goes through `virtualInput` buttons so keyboard, gamepad and touch stay equivalent.

---

## 4. Dependencies & Installation

### Requirements
- **Node.js** `>= 22.18` (native TypeScript type stripping; the server imports `src/sim/*.ts`) (tested on Node `v26.15.1`) and `npm`

### Runtime Dependencies (`dependencies`)
- `socket.io` (`^4.8.4`) — Co-op WebSocket server (the only package the production image installs)

### Development Dependencies (`devDependencies`)
- `phaser` (`^3.88.2`) — 2D game engine & Arcade Physics (bundled into `dist/`)
- `socket.io-client` (`^4.8.4`) — Co-op browser client (bundled into `dist/`)
- `playwright-core` — Drives the system Chromium in `tests/e2e/`
- `typescript` (`^5.7.2`) — Strict typechecking (`tsc --noEmit`)
- `vite` (`^6.0.11`) — Dev server & production bundler
- `pngjs` (`^7.0.0`) — Sprite sheet processing scripts
- `jpeg-js` (`^0.4.4`) — Sprite pack conversion scripts

### Local Setup & Commands
```bash
# 1. Install dependencies
npm install

# 2. Typecheck, validate all 6 Acts (0 errors, 0 warnings) and run the simulation and server tests
npm test

# 2b. Browser end-to-end tests (co-op with three clients, every hero, bosses, touch, gamepad); needs Chromium
npm run test:e2e

# 3. Typecheck and build production bundle into dist/
npm run build

# 4. Run dev server (http://127.0.0.1:3000) — proxies /socket.io to port 3001
npm run dev

# 5. Run single-port Co-op + production static server (http://localhost:3001)
npm run server
```

### Online Co-op Sharing
After running `npm run build` and `npm run server`, share port `3001` via:
- **Cloudflare Quick Tunnel:** `cloudflared tunnel --url http://127.0.0.1:3001`
- **Same Wi-Fi / LAN:** `http://<HOST-IPV4>:3001`
- **Linux server (recommended):** `docker compose up --detach --build`, optionally `sudo systemd/install.sh`. See `README.md`.
- **Permanent Hosting (Render / Railway):** Build command `npm run build`, Start command `npm run server`.

The debug boss warp (`B`) and the `window.__HOTFR__` handle only exist on the dev server or with `?debug` in the URL.

Asset pipeline scripts resolve paths from the repository root. Raw generator output is not versioned: point `HOTFR_RAW_DIR` at it (default `scripts/raw/`) to re-run a `process-*.mjs` script.

*(Do NOT commit `node_modules/`, `dist/`, or local binaries under `tools/` — they are ignored in `.gitignore`.)*

---

## 5. Git & Collaboration Workflow

Every modification made to this repository MUST follow this workflow:
1. Run `npm test` (typecheck, level validator, simulation and server tests). Run `npm run test:e2e` when touching `src/sim/`, `src/input/`, `src/net/`, `server/`, hero classes or `GameScene.ts`.
2. Run `npm run build` (`tsc --noEmit && vite build`) and confirm exit code `0`.
3. Stage and commit **each logical change in its own focused commit** on branch `main` (e.g., `feat:`, `fix:`, `docs:`, `art:`, `chore:`).
4. **Push every commit to the GitHub remote (`git push origin main`).**
5. Update `SPRITE_PROGRESS.md` after hourly art/gameplay passes or sprite pack integrations.
