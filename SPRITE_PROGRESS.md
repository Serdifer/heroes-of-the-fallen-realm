# Heroes of the Fallen Realm — Sprite & Gameplay Progress Log

Last Updated: `2026-12-31 18:24 +01:00` (Iteration 18 — Gameplay Pass #18 Jump Takeoff & Drop-Through Dust Puffs!)

## Nano Banana Quota Status
- **Last Run:** `2026-12-31 11:27 +01:00` — Generated **5 new assets** (all 4 Hero 6-frame action sheets + `env_rune_gate.png`) before hitting weekly `HTTP 429` (`resets in ~147h14m`, around `2027-01-06 14:41 +01:00`).
- **Next Priority After Quota Reset:**
  1. Nano Banana **animated Hero Ability FX sheets** & upgraded ability icons (34×34)
  2. Act V/VI top walls/ledges/bridges/shrines/portals
  3. Dedicated enemy archetype sheets (Glacial Goliath, Void Lancer, Cryo Seer, Ember Pyromancer)

---

## Priority [A] — Boss Spritesheets (9/9 COMPLETE!)
- [x] **Malakor** (Act II — Obsidian Overlord): `public/assets/boss_malakor_sheet.png`
- [x] **Vexara** (Act III — Glacial Archon): `public/assets/boss_vexara_sheet.png` *(4 frames, uniform scaled, wired)*
- [x] **The Infernal Behemoth** (Act IV — replaces sword-knight `boss_ignis_sheet.png`): `public/assets/boss_infernal_behemoth_sheet.png` *(4 frames, uniform scaled, spark-trimmed, wired)*
- [x] **The Grave Keeper** (Act V — Final Boss #1): `public/assets/boss_grave_keeper_sheet.png` *(4 frames, uniform scaled, wired)*
- [x] **The Raven Lord** (Act VI — Final Boss #2): `public/assets/boss_raven_lord_sheet.png` *(4 frames, uniform scaled `168x138`, wired)*
- [x] **Kargath** (Act I — Bridge Warden Golem): `public/assets/boss_kargath_sheet.png` *(4 frames, uniform scaled `152x136`, wired)*
- [x] **Webweaver Queen** (optional roster stub): `public/assets/boss_webweaver_queen_sheet.png` *(4 frames, uniform scaled `152x116`, wired)*
- [x] **Garden Terror** (optional roster stub): `public/assets/boss_garden_terror_sheet.png` *(4 frames, uniform scaled `148x136`, wired)*
- [x] **Sun-Temple Guardian** (optional roster stub): `public/assets/boss_sun_guardian_sheet.png` *(4 frames, uniform scaled `132x124`, wired)*

---

## Priority [B] — Level Backgrounds, Flooring & Platforms
- [x] Act I (`bg_moonlit_ruins_wide.png` + `env_*` wall/ledge/bridge/pillar/shrine/portal)
- [x] Act II (`bg_obsidian_sanctum_wide.png` + `l2_*` wall/ledge/bridge/pillar/shrine/portal)
- [x] Act III (`bg_frozen_spire_wide.png` + `l3_*` wall/ledge/bridge/pillar/shrine/portal)
- [x] Act IV (`bg_ashen_citadel_wide.png` + `l4_*` wall/ledge/bridge/pillar/shrine/portal)
- [x] Act V — Haunted Crypt wide background: `public/assets/bg_haunted_crypt_wide.png` *(wired in `BootScene.ts` + `levels.ts`)*
- [x] Act VI — Cursed Spire wide background: `public/assets/bg_cursed_spire_wide.png` *(wired in `BootScene.ts` + `levels.ts`)*
- [x] Hand-crafted 16-bit deep sub-floor masonry tiles (**Acts I–VI 6/6 COMPLETE!**): `tile_deep_l1.png`, `tile_deep_l2.png` (Obsidian+runes), `tile_deep_l3.png` (Glacial+icicles), `tile_deep_l4.png` (Volcanic basalt+embers), `tile_deep_l5.png` (Haunted crypt+iron grates), `tile_deep_l6.png` (Cursed Spire+lancet arches)
- [x] Bespoke 16-bit platform & prop sprites: `env_moving_plat.png`, `env_crumble_plat.png`, `env_rune_switch_off.png`, `env_rune_switch_on.png`, `env_crystal_cache.png`, `env_rune_gate.png`
- [x] Act V/VI top walls, ledges, bridges, pillars, shrines, portals & crystals (100% COMPLETE — Gemini Phase 1+2 `?v=15/?v=16`)

---

## Priority [C] — Expanded Hero & Enemy Movement / Attack Sheets
- [x] **Shadow Hunter** (**16-frame style-matched sheet** `2432x118` rebuilt from 3 Gemini strips with alternating Right-Arm `[8,9,10]` & Left-Arm `[11,12,13]` slashes `?v=18` + **13-frame Demon Form sheet** `2028x136` with alternating Right-Arm `[7,8,9]` & Left-Arm `[10,11,12]` slashes `?v=17` + portraits)
- [x] **Frost Sorceress** (**10-frame sheet** `1160x118`: idle, run A/B, jump, cast windup/release, **Q/W/E/SHIFT ability poses**, `?v=16`, portrait)
- [x] **Stone Guardian** (**10-frame sheet** `1160x118`: idle, run A/B, jump, atk windup/release, **Q/W/E/SHIFT ability poses**, `?v=16`, portrait)
- [x] **Demon Archer** (**10-frame sheet** `1160x118`: idle, run A/B, jump, shoot windup/release, **Q/W/E/R ability poses**, `?v=16`, portrait)
- [x] **Tactical Ranger** (**10-frame sheet** `1160x118`: idle, run A/B, jump, shoot windup/release, **Q/W/E/SHIFT ability poses**, `?v=16`, portrait)
- [x] Core enemy sheets: `enemy_crawler_sheet.png`, `enemy_wisp_sheet.png`, `enemy_sentinel_sheet.png`, `enemy_assassin_sheet.png`, `enemy_mage_sheet.png`, `enemy_knight_sheet.png`, `enemy_imp_sheet.png`, `enemy_skeleton_sheet.png` (Crypt Skeleton Minion)
- [ ] Refinement pass on Demon Archer run stride A/B & Tactical Ranger run stride A/B (once quota resets)
- [x] Dedicated enemy archetype sheets (ALL 4 COMPLETE — Gemini pack `?v=15`): **Glacial Goliath** (`enemy_glacial_goliath_sheet.png`), **Void Lancer** (`enemy_void_lancer_sheet.png`), **Cryo Seer** (`enemy_cryo_seer_sheet.png`), **Ember Pyromancer** (`enemy_ember_pyro_sheet.png`)

---

## Priority [D] — Hero Ability Icons (34×34) & Signature FX Sprites (COMPLETE!)
- [x] **Shadow Hunter** core icons (`icon_dive`, `icon_slash`, `icon_evade`, `icon_demon`, `icon_hunt`, `fx_slash_arc`, `fx_sweep_smear_sheet`, `fx_evasion_ring_sheet`, `fx_hunt_reticle`)
- [x] **World Landmarks, Hazards & Boss FX** (`prop_banner`, `prop_brazier`, `prop_obelisk`, `env_spikes`, `item_hp_potion`, `fx_brazier_flame_sheet`, `fx_shockwave_sheet`, `fx_wisp_bolt`, `fx_fireball`, `fx_icicle`, `fx_mortar_orb`, `fx_lava_pool`, `fx_grave_spike`, `fx_reaping_wave`, `fx_curse_pillar`, `fx_tribute_rune`, `fx_feather_hazard`, `fx_shadow_raven`)
- [x] **Frost Sorceress** 6 beveled `34×34` icons + `fx_water_elem_sheet.png` (Gemini pack `?v=15`)
- [x] **Stone Guardian** 6 beveled `34×34` icons + `fx_storm_hammer.png` + `fx_haymaker_fist_sheet.png` (Gemini pack `?v=15`)
- [x] **Demon Archer** 6 beveled `34×34` icons + `fx_shadow_beast_sheet.png` (Gemini pack `?v=15`)
- [x] **Tactical Ranger** 6 beveled `34×34` icons + `fx_hyperion_ship.png` + `fx_banshee_sheet.png` (Gemini pack `?v=15`)

---

## Gameplay Analysis & Improvement Log

### Pass #1 — `2026-12-31 00:08 +01:00` (*Celeste*, *Hollow Knight*, *Dead Cells*)
- **Deterministic VFX (`src/systems/VFXSystem.ts`):** Added `spawnConeBlast()` and `spawnLaserBeam()` to the self-managed `activeFx` list and removed the remaining Phaser combat tweens from `FrostSorceress.ts` (`castConeOfCold`) and `TacticalRanger.ts` (`updateHyperion`) so zero combat effects ever freeze during hitstop.
- **Jump Apex Hang-Time & Landing Dust (`src/scenes/GameScene.ts`):** Added subtle upward float assist near jump peaks (`|vy| < 88`) for tighter aerial control across all 5 heroes, plus grounded landing dust puffs (`vy > 210`) and micro shockwaves on heavy drops (`vy > 420`).
- **Combo Momentum Milestone (`src/scenes/GameScene.ts`):** Every 10-hit combo shaves `1.5s` off all active ability cooldowns with a chime, golden burst, and floating `MOMENTUM! -1.5S CD` cue.
- **Verified:** `npm.cmd run build` (`tsc --noEmit && vite build`) passed with exit code `0` (`1,897.18 kB` bundle).

### Pass #2 — `2026-12-31 01:25 +01:00` (*Hollow Knight*, *Dead Cells*)
- **Smart HP Potion Magnet (`src/scenes/GameScene.ts`):** Grounded HP potions gently magnetize toward the player when within `130px` and injured (`hp < maxHp`), so you never miss a drop in hectic combat or waste one at full HP.
- **Boss Arena Entrance Callout (`src/scenes/GameScene.ts`):** First time approaching within `820px` of an Act boss plays a dramatic cue and displays `BOSS: <NAME>` in the boss's accent color (once per act, zero camera shake).

### Pass #3 — `2026-12-31 02:25 +01:00` (*Hollow Knight*, *Dead Cells*)
- **Directional Impact Sparks (`src/systems/VFXSystem.ts` + `src/entities/Enemy.ts`):** Added deterministic `spawnDirectionalSparks()` using `activeFx` (zero Phaser tweens, zero camera shake) so every hit kicks a `±38°` cone of crisp sparks along the knockback direction (`9` golden sparks on crits, `5` ice-white sparks on normal hits).

### Pass #4 — `2026-12-31 03:25 +01:00` (*Hollow Knight*, *Dead Cells*, *Celeste*)
- **Low-HP Danger Edge Pulse (`src/scenes/UIScene.ts`):** When HP drops below `30%`, a crisp pulsing crimson edge frame warns the player subtly without camera shake or obscuring combat.

### Pass #5 — `2026-12-31 04:24 +01:00` (*Celeste*, *Hollow Knight*, *Dead Cells*)
- **Air-Control Turnaround & Fast-Fall (`src/scenes/GameScene.ts`):** Added opposite-direction air-turn boost (`+620 px/s²`) for razor-sharp mid-air dodging and `S`/`Down` fast-fall (`+520 px/s²`, capped at `780`) across all 5 heroes.
- **Stone-Boot Landing Audio (`src/utils/AudioManager.ts` + `src/systems/AudioSystem.ts`):** Added `playLand(heavy)` subtle low-frequency thud cue scaled by fall speed (`vy > 280` soft, `vy > 420` heavy).

### Pass #6 — `2026-12-31 05:24 +01:00` (*Hollow Knight*, *Dead Cells* UI/Audio Polish)
- **Batched XP Crystal Popups & Throttled Audio (`src/scenes/GameScene.ts`):** Eliminated stacked overlapping `+XX XP` floating numbers and clipping chime spam when 7–18 XP crystals arrive at once from Sentinels/Bosses. Accumulates into a single clean `+TOTAL XP` popup (`140ms` window) with an `85ms` audio cooldown.

### Pass #7 — `2026-12-31 06:26 +01:00` (Visual Depth & Ground Readability)
- **Full Biome Sub-Floor Masonry Parity (`tile_deep_l1..l5`):** Replaced all remaining biome-tinted placeholder tiles in Acts II, III, IV, and V with bespoke Nano Banana 16-bit masonry tilesets featuring rune carvings, icicles, glowing basalt cracks, and iron-grate ossuary niches.

### Pass #8 — `2026-12-31 08:25 +01:00` (Act V Identity & Boss Cohesion)
- **Live Crypt Skeleton Integration (`types/game.ts`, `Enemy.ts`, `GameScene.ts`, `levels.ts`):** Added `'crypt_skeleton'` archetype wired to the 3-frame `enemy_skeleton_sheet.png`. Placed 2 Crypt Skeletons in Act V's haunted corridor and updated **The Grave Keeper**'s Soul Lantern Tether summons in Act V to spawn animated Crypt Skeletons!

### Pass #9 — `2026-12-31 09:24 +01:00` (*Hollow Knight*, *Dead Cells* Boss Finale & Guidance)
- **Boss Defeat Climax (`src/scenes/GameScene.ts`):** Added a crisp `70ms` impact hitstop plus double expanding golden/white shockwaves when any Act boss falls (zero camera shake).
- **Clear Post-Boss Objective (`src/scenes/GameScene.ts`):** `getObjectiveText()` now displays `PORTAL UNLOCKED - HEAD RIGHT!` in the top-center objective bar after defeating an Act boss until you step through the portal.

### Pass #10 — `2026-12-31 10:25 +01:00` (Flooring Harmony, Cache-Busting & Animated Hero Ability FX)
- **Chunky 256×256 Sub-Floor Masonry + Act I Color Harmony (`scripts/process-flooring-fix.mjs`):** Re-exported all 6 biome masonry tiles from `128×128` to chunky `256×256` (`~16px` tall bricks matching `env_moss_wall.png`) and warm-harmonized Act I slate bricks (`r*1.12, g*1.06, b*0.84`).
- **Cache-Busting Asset URLs (`src/scenes/BootScene.ts`):** Added `?v=10` query params to all new/updated backgrounds, tiles, props, skeleton, and boss sheets so browsers always load fresh art immediately.
- **5 Animated 4-Frame Hero Ability FX Spritesheets (`src/utils/HeroSpritesGen.ts`, `BootScene.ts`, Heroes 2–5):** Added `fx_water_elem_sheet`, `fx_ring_frost_sheet`, `fx_haymaker_fist_sheet`, `fx_shadow_beast_sheet`, and `fx_banshee_sheet` with full Phaser animation playback (looping/one-shot auto-destroy, zero Phaser tweens).

### Pass #11 — `2026-12-31 11:28 +01:00` (*Dead Cells* / *Hollow Knight* Telegraphing & Audio Persistence)
- **4-Point Enemy Attack-Glint Telegraph (`src/systems/VFXSystem.ts` + `src/entities/Enemy.ts`):** Added deterministic `spawnAttackGlint()` (`activeFx`, zero Phaser tweens, zero camera shake) flashing a crisp golden (normal), violet (flying caster), or crimson (boss) star glint right as any enemy enters `aiState = 'windup'`.
- **Persistent Audio Preferences (`src/utils/AudioManager.ts`):** Saves and restores `{ muted, music, sfx }` in `localStorage` (`heroes_audio_prefs_v1`) safely inside `try/catch`.
- **4 Hero 6-Frame Action Sheets + Rune Gate (`scripts/process-hero-action-sheets.mjs`, `BootScene.ts`):** Upgraded Frost Sorceress, Stone Guardian, Demon Archer, and Tactical Ranger to full 6-frame `696×118` action sheets (`idle`, `run A`, `run B`, `jump/slide`, `windup`, `release`) with uniform scaling, flush feet (`FEET_Y=115`), and `?v=12` cache-busting, plus bespoke `env_rune_gate.png` (`96×192`).

### Pass #12 — `2026-12-31 12:25 +01:00` (*Hollow Knight* / *Dead Cells* Hit-Confirm & Phase-Shift Readability)
- **Nano Banana Quota:** Still in weekly `HTTP 429` cooldown (`resets ~2027-01-06 14:41 +01:00`); skipped image generation cleanly.
- **Crit & Lethal Diamond Impact Ring (`src/systems/VFXSystem.ts` + `src/entities/Enemy.ts`):** Added deterministic `spawnImpactRing()` (`activeFx`, zero Phaser tweens, zero camera shake) flashing a crisp golden diamond ring on crits and a bright white expanding ring on killing blows.
- **Boss Phase 2 Impact Pulse (`src/entities/Enemy.ts`):** Added `60ms` impact hitstop and a wide `2.6×` accent `spawnImpactRing()` when any boss transitions to Phase 2.
- **Grounded 6-Act Overhaul Note:** Completed earlier this hour — zero floating solid walls, bidirectional `<= 84px` climb-back balconies, structural anchors under moving/crumbling platforms, solid-wall & locked-gate projectile collision for all 4 ranged/throwing heroes, and `scripts/validate-levels.mjs` passing `6/6` Acts (`0 error(s), 0 warning(s)`).

### Pass #14 — `2026-12-31 14:25 +01:00` (*Hollow Knight* / *Dead Cells* / *Heroes of the Storm* HUD Readability)
- **Nano Banana Quota:** Still in weekly `HTTP 429` cooldown (`resets ~2027-01-06 14:41 +01:00`); skipped image generation cleanly.
- **Delayed Player HP Damage-Trail Bar (`src/scenes/UIScene.ts`):** Added a crisp golden `#ffe49c` lagging trail bar behind the player's HP bar (matching the Boss HUD) that drains smoothly on damage and snaps immediately on heal/respawn.
- **Ability Cooldown-Ready Flash Pulse (`src/scenes/UIScene.ts`):** Tracks `wasOnCd -> !onCd` transitions per slot and flashes a crisp `2px` white-gold `#fff5b8` frame pulse (`260ms`, zero Phaser tweens) the instant any ability comes off cooldown.

### Pass #15 — `2026-12-31 15:24 +01:00` (*Hollow Knight* / *Dead Cells* Enemy Impact Readability)
- **Nano Banana Quota:** Still in weekly `HTTP 429` cooldown (`resets ~2027-01-06 14:41 +01:00`); skipped image generation cleanly.
- **Delayed Enemy HP Damage-Trail Bar (`src/entities/Enemy.ts`):** Added a smooth lagging golden `#ffe49c` trail bar behind every non-boss enemy's overhead health bar (matching Player & Boss HUD bars) that drains smoothly on damage, snaps on heal, and cleans up cleanly on defeat/destroy (zero Phaser tweens, zero camera shake).
- **Verified:** `npm.cmd run build` (`tsc --noEmit && vite build`) exit code `0`, Vite dev server restarted.

### Pass #16 — `2026-12-31 16:24 +01:00` (*Hollow Knight* / *Dead Cells* / *Elden Ring* Boss Escalation Readability)
- **Nano Banana Quota:** Still in weekly `HTTP 429` cooldown (`resets ~2027-01-06 14:41 +01:00`); skipped image generation cleanly.
- **Boss Phase II Pulsing Frame Glow (`src/scenes/UIScene.ts`):** Upgraded the Top-Center Boss HP bar frame to pulse smoothly in the boss's Phase II accent color once the boss enters Phase II, reverting cleanly to neutral stone border on Phase I / exit (zero Phaser tweens, zero camera shake).
- **Verified:** `npm.cmd run build` (`tsc --noEmit && vite build`) exit code `0`, Vite dev server restarted.

### Pass #18 — `2026-12-31 18:24 +01:00` (*Celeste* / *Hollow Knight* Platforming Juice)
- **Nano Banana Quota:** Still in weekly `HTTP 429` cooldown (`resets ~2027-01-06 14:41 +01:00`); skipped image generation cleanly.
- **Jump Takeoff & Drop-Through Dust Puffs (`src/scenes/GameScene.ts`):** Added deterministic foot dust bursts on jump takeoff (`vy < -120`) and one-way platform drop-through (`S + Space`) across all 5 heroes (zero Phaser tweens, zero camera shake).
- **Verified:** `npm.cmd run build` (`tsc --noEmit && vite build`) exit code `0`, Vite dev server restarted, committed and pushed to `origin/main`.

### Ideas Queued for Next Hourly Passes
- Priority [B]: Rune gate sprite (`env_rune_gate`) once quota resets ~`11:24 +01:00`
- Priority [C]: Expanded 6–8 frame run/attack/jump cycles for Frost Sorceress (retry), Stone Guardian, Demon Archer, Tactical Ranger
- Priority [D]: Upgraded Nano Banana ability icons & FX sprites for Heroes 2–5
