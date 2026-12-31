import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/gameConfig';
import {
  LEVELS,
  type AmbushArenaDef,
  type LevelDefinition,
  type SolidFloorSpan,
  type VisualPiece
} from '../config/levels';
import { ACT_START_LEVELS, getEnemyXpReward } from '../config/talents';
import { BOSS_SPECS } from '../config/bosses';
import { DemonArcher } from '../entities/DemonArcher';
import { Enemy } from '../entities/Enemy';
import { FrostSorceress } from '../entities/FrostSorceress';
import type { PlayableHero, PlayerInputState } from '../entities/Hero';
import { CheckpointShrine, RealmPortal } from '../entities/Interactable';
import { ShadowHunter } from '../entities/ShadowHunter';
import { StoneGuardian } from '../entities/StoneGuardian';
import { TacticalRanger } from '../entities/TacticalRanger';
import { touchControls } from '../input/TouchControls';
import { virtualInput, type VButton } from '../input/VirtualInput';
import { replayFx, tapVfx } from '../net/fxRelay';
import { multiplayerClient, type FxCall } from '../net/MultiplayerClient';
import { createSimLink, type SimLink } from '../net/SimLink';
import { RemotePlayerRenderer } from '../net/RemotePlayerRenderer';
import type { AmbushState, BossEncounterState, EnemyDef, EnemySnap, SimEvent, SimFullState } from '../sim/protocol';
import { levelEnemyDefs } from '../sim/world';
import { audioSystem } from '../systems/AudioSystem';
import { BossHazards } from '../systems/BossHazards';
import { VFXSystem } from '../systems/VFXSystem';
import { audioManager } from '../utils/AudioManager';
import type {
  HeroId,
  HudSnapshot,
  PlayerCarryoverState,
  TalentId
} from '../types/game';

interface EnemyProjectile {
  sprite: Phaser.Physics.Arcade.Image;
  damage: number;
  lifeMs: number;
}

interface GroundShockwave {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  groundY: number;
  damage: number;
  lifeMs: number;
  color: number;
  sparkMs: number;
  didHit: boolean;
}

interface XpCrystalOrb {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  popMs: number;
  xpValue: number;
  sparkTimerMs: number;
}

interface WorldPickup {
  sprite: Phaser.GameObjects.Image;
  kind: 'hp_potion';
  vx: number;
  vy: number;
  grounded: boolean;
  groundY: number;
  lifeMs: number;
  bobOffset: number;
}

interface MovingPlatformRuntime {
  sprite: Phaser.GameObjects.Image;
  baseX: number;
  baseY: number;
  w: number;
  h: number;
  axis: 'x' | 'y';
  range: number;
  speed: number;
  dx: number;
  dy: number;
}

interface CrumblePlatformRuntime {
  sprite: Phaser.GameObjects.Image;
  rect: Phaser.GameObjects.Rectangle;
  state: 'solid' | 'shaking' | 'gone';
  timerMs: number;
  baseX: number;
  baseY: number;
  w: number;
  h: number;
}

interface HazardRuntime {
  kind: 'spikes' | 'ice_floor' | 'wind_updraft' | 'lava_geyser';
  x: number;
  y: number;
  w: number;
  h: number;
  periodMs: number;
  activeMs: number;
  offsetMs: number;
  graphics: Phaser.GameObjects.Graphics | null;
  erupting: boolean;
  sparkMs: number;
}

interface RuneSwitchRuntime {
  id: string;
  gateId: string;
  sprite: Phaser.GameObjects.Image;
  activated: boolean;
}

interface RuneGateRuntime {
  id: string;
  sprite: Phaser.GameObjects.Image;
  colliderRect: Phaser.GameObjects.Rectangle;
  labelText: Phaser.GameObjects.BitmapText;
  requiredSwitches: number;
  activatedCount: number;
  unlocked: boolean;
  label: string;
}

interface CrystalCacheRuntime {
  sprite: Phaser.GameObjects.Image;
  xpValue: number;
  healValue: number;
  collected: boolean;
}

interface AmbushArenaRuntime {
  def: AmbushArenaDef;
  state: AmbushState;
  leftWall: Phaser.GameObjects.Rectangle | null;
  rightWall: Phaser.GameObjects.Rectangle | null;
  leftVis: Phaser.GameObjects.Image | null;
  rightVis: Phaser.GameObjects.Image | null;
}

interface FallingIcicleRuntime {
  targetX: number;
  topY: number;
  groundY: number;
  damage: number;
  telegraphMs: number;
  reticle: Phaser.GameObjects.Graphics;
  sprite: Phaser.GameObjects.Image | null;
  vy: number;
  didHit: boolean;
}

interface LavaPoolRuntime {
  sprite: Phaser.GameObjects.Image;
  x: number;
  groundY: number;
  damage: number;
  lifeMs: number;
  tickMs: number;
}

interface ExplosiveRingRuntime {
  x: number;
  y: number;
  radius: number;
  damage: number;
  elapsedMs: number;
  durationMs: number;
  graphics: Phaser.GameObjects.Graphics;
}

export interface GameSceneInitData {
  heroId?: HeroId;
  levelIndex?: number;
  carryover?: PlayerCarryoverState;
  /** Start here instead of the Act's entrance (used when the scene rebuilds mid-Act). */
  spawnAt?: { x: number; y: number };
}

const DEBUG_KEYS = import.meta.env.DEV || new URLSearchParams(window.location.search).has('debug');
/** Enemy sound effects the simulation may ask for. */
const SIM_SFX = new Set(['playSlash', 'playHit', 'playDash', 'playVault', 'playShadowForm', 'playEvade', 'playChime']);

export class GameScene extends Phaser.Scene {
  private heroId: HeroId = 'shadow_hunter';
  private levelIndex = 0;
  private levelDef!: LevelDefinition;
  private carryoverState: PlayerCarryoverState | null = null;

  private vfx!: VFXSystem;
  private player!: PlayableHero;
  private enemies: Enemy[] = [];
  private levelBoss: Enemy | null = null;
  private bossDefeated = false;
  private bossArenaBounds: { triggerX: number; minX: number; maxX: number; floorY: number } | null = null;
  private bossEncounterState: BossEncounterState = 'idle';
  private bossLeftWall: Phaser.GameObjects.Rectangle | null = null;
  private bossRightWall: Phaser.GameObjects.Rectangle | null = null;
  private bossLeftVis: Phaser.GameObjects.Image[] = [];
  private bossRightVis: Phaser.GameObjects.Image[] = [];
  private shrines: CheckpointShrine[] = [];
  private portal: RealmPortal | null = null;
  private projectiles: EnemyProjectile[] = [];
  private groundShockwaves: GroundShockwave[] = [];
  private xpCrystals: XpCrystalOrb[] = [];
  private pickups: WorldPickup[] = [];
  private movingPlatforms: MovingPlatformRuntime[] = [];
  private crumblePlatforms: CrumblePlatformRuntime[] = [];
  private hazards: HazardRuntime[] = [];
  private runeSwitches: RuneSwitchRuntime[] = [];
  private runeGates: RuneGateRuntime[] = [];
  private crystalCaches: CrystalCacheRuntime[] = [];
  private ambushArenas: AmbushArenaRuntime[] = [];
  private fallingIcicles: FallingIcicleRuntime[] = [];
  private lavaPools: LavaPoolRuntime[] = [];
  private explosiveRings: ExplosiveRingRuntime[] = [];

  /** The enemy simulation: in this tab when solo, on the server in co-op. */
  private sim!: SimLink;
  private enemyById = new Map<string, Enemy>();
  private bossHazards!: BossHazards;
  private remotePlayers!: RemotePlayerRenderer;
  private pendingFx: FxCall[] = [];
  private spawnAt: { x: number; y: number } | null = null;

  private solidColliders!: Phaser.Physics.Arcade.StaticGroup;
  private oneWayColliders!: Phaser.Physics.Arcade.StaticGroup;
  private solidFloorRects: SolidFloorSpan[] = [];
  private oneWayFloorRects: SolidFloorSpan[] = [];

  private bgPanorama!: Phaser.GameObjects.TileSprite;
  private spores: Phaser.GameObjects.Image[] = [];
  private torchFlames: Array<{ glow: Phaser.GameObjects.Arc; phase: number }> = [];
  private runeTrails: Array<{ dots: Phaser.GameObjects.Image[]; phase: number }> = [];
  private camLookAheadX = 56;
  private camScrollX = 0;
  private camScrollY = 0;
  private playerChillMs = 0;
  private lastPlayerVelX = 0;
  private elapsedLevelMs = 0;
  private ridingMovingPlatform = false;
  private activeRidingPlatform: MovingPlatformRuntime | null = null;
  private wasPlayerGrounded = true;
  private lastFallSpeedY = 0;
  private lastComboMilestone = 0;
  private bossIntroShown = false;
  private bossMusicActive = false;
  private xpPopupAccum = 0;
  private xpPopupTimerMs = 0;
  private xpSfxCooldownMs = 0;

  private checkpoint = { x: 185, y: 396 };
  private totalEnemies = 0;
  private enemiesDefeated = 0;
  private isVictory = false;

  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyS!: Phaser.Input.Keyboard.Key;
  private keyLeft!: Phaser.Input.Keyboard.Key;
  private keyRight!: Phaser.Input.Keyboard.Key;
  private keyDown!: Phaser.Input.Keyboard.Key;
  private keySpace!: Phaser.Input.Keyboard.Key;
  private keyQ!: Phaser.Input.Keyboard.Key;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyE!: Phaser.Input.Keyboard.Key;
  private keyR!: Phaser.Input.Keyboard.Key;
  private keyF!: Phaser.Input.Keyboard.Key;
  private keyJ!: Phaser.Input.Keyboard.Key;
  private keyM!: Phaser.Input.Keyboard.Key;
  private keyH!: Phaser.Input.Keyboard.Key;
  private keyB!: Phaser.Input.Keyboard.Key;
  private keyShift!: Phaser.Input.Keyboard.Key;
  private key1!: Phaser.Input.Keyboard.Key;
  private key2!: Phaser.Input.Keyboard.Key;
  private key3!: Phaser.Input.Keyboard.Key;

  private pointerAttackQueued = false;
  private pointerJustClicked = false;
  private pointerAttackHeld = false;
  private pointerAimWorldX: number | null = null;

  constructor() {
    super('GameScene');
  }

  public init(data?: GameSceneInitData): void {
    this.heroId = data?.heroId ?? data?.carryover?.heroId ?? 'shadow_hunter';
    this.levelIndex = Phaser.Math.Clamp(data?.levelIndex ?? 0, 0, LEVELS.length - 1);
    this.carryoverState = data?.carryover ?? null;
    this.spawnAt = data?.spawnAt ?? null;
  }

  public create(): void {
    this.levelDef = LEVELS[this.levelIndex];
    this.vfx = new VFXSystem(this);
    this.enemies = [];
    this.levelBoss = null;
    this.bossDefeated = false;
    this.shrines = [];
    this.portal = null;
    this.projectiles = [];
    this.groundShockwaves = [];
    this.xpCrystals = [];
    this.pickups = [];
    this.movingPlatforms = [];
    this.crumblePlatforms = [];
    this.hazards = [];
    this.torchFlames = [];
    this.runeTrails = [];
    this.runeSwitches = [];
    this.runeGates = [];
    this.crystalCaches = [];
    this.ambushArenas = [];
    this.fallingIcicles = [];
    this.lavaPools = [];
    this.explosiveRings = [];
    this.remotePlayers = new RemotePlayerRenderer(this);
    this.enemyById.clear();
    this.pendingFx = [];
    this.spores = [];
    this.enemiesDefeated = 0;
    this.isVictory = false;
    this.playerChillMs = 0;
    this.lastPlayerVelX = 0;
    this.elapsedLevelMs = 0;
    this.ridingMovingPlatform = false;
    this.activeRidingPlatform = null;
    this.wasPlayerGrounded = true;
    this.lastFallSpeedY = 0;
    this.lastComboMilestone = 0;
    this.bossDefeated = false;
    this.bossArenaBounds = this.levelDef.bossArena ?? null;
    this.bossEncounterState = 'idle';
    this.bossLeftWall = null;
    this.bossRightWall = null;
    this.bossLeftVis = [];
    this.bossRightVis = [];
    this.bossIntroShown = false;
    this.bossMusicActive = false;
    this.xpPopupAccum = 0;
    this.xpPopupTimerMs = 0;
    this.xpSfxCooldownMs = 0;
    this.checkpoint = this.spawnAt ?? { x: this.levelDef.spawn.x, y: this.levelDef.spawn.y };

    this.physics.world.setBounds(0, 0, this.levelDef.worldWidth, this.levelDef.worldHeight + 240, true, true, true, false);
    this.input.mouse?.disableContextMenu();

    this.buildBackdrop();
    this.buildLevelArchitecture();
    this.buildLandmarks();
    this.buildInteractiveMechanics();
    this.buildPlayer();
    this.bossHazards = new BossHazards(this, this.vfx, {
      getPlayer: () => this.player,
      getEnemy: (id) => this.enemyById.get(id) ?? null,
      getHero: (id) =>
        id === this.sim.localId ? this.player : (multiplayerClient.getRemotePlayers().find((p) => p.id === id) ?? null),
      isLocalPlayer: (id) => id === this.sim.localId,
      spawnLavaPool: (x, groundY, dmg, ms) => this.spawnLavaPool(x, groundY, dmg, ms)
    });
    this.sim = createSimLink(
      this.levelIndex,
      {
        onEvent: (event) => this.onSimEvent(event),
        onSnapshot: (snaps) => this.onSimSnapshot(snaps),
        onFull: (state) => this.onSimFull(state)
      },
      (fx) => replayFx(this.vfx, fx)
    );
    this.buildEnemies();
    this.setupInputs();
    this.setupCamera();
    this.showLevelBanner();

    this.game.events.off('game:respawn', this.handleRespawn, this);
    this.game.events.off('game:restart', this.handleFullRestart, this);
    this.game.events.off('game:toggleMute', this.handleToggleMute, this);
    this.game.events.off('game:chooseTalent', this.handleChooseTalent, this);
    this.game.events.off('game:openHeroSelect', this.handleOpenHeroSelect, this);
    this.game.events.on('game:respawn', this.handleRespawn, this);
    this.game.events.on('game:restart', this.handleFullRestart, this);
    this.game.events.on('game:toggleMute', this.handleToggleMute, this);
    this.game.events.on('game:chooseTalent', this.handleChooseTalent, this);
    this.game.events.on('game:openHeroSelect', this.handleOpenHeroSelect, this);

    touchControls.setVisible(true);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      touchControls.setVisible(false);
      this.sim.dispose();
      this.bossMusicActive = false;
      audioManager.dispose(350);
      this.game.events.off('game:respawn', this.handleRespawn, this);
      this.game.events.off('game:restart', this.handleFullRestart, this);
      this.game.events.off('game:toggleMute', this.handleToggleMute, this);
      this.game.events.off('game:chooseTalent', this.handleChooseTalent, this);
      this.game.events.off('game:openHeroSelect', this.handleOpenHeroSelect, this);
    });

    audioManager.unlock(this.sound);
    this.emitHudSnapshot(null);
    audioManager.playActMusic(this.levelIndex + 1);
  }

  private showLevelBanner(): void {
    const title = this.add
      .bitmapText(GAME_WIDTH / 2, 140, 'pixel_font', this.levelDef.name)
      .setOrigin(0.5)
      .setScale(2.3)
      .setScrollFactor(0)
      .setTint(this.levelIndex === 0 ? 0xd4f0ff : this.levelIndex === 2 ? 0x9ef4ff : 0xffa8c2)
      .setDepth(95)
      .setAlpha(0);

    const sub = this.add
      .bitmapText(GAME_WIDTH / 2, 172, 'pixel_font', this.levelDef.subtitle)
      .setOrigin(0.5)
      .setScale(1.3)
      .setScrollFactor(0)
      .setTint(0xa8bfd4)
      .setDepth(95)
      .setAlpha(0);

    this.tweens.add({
      targets: [title, sub],
      alpha: 1,
      duration: 450,
      hold: 2000,
      yoyo: true,
      onComplete: () => {
        title.destroy();
        sub.destroy();
      }
    });
  }

  private buildBackdrop(): void {
    this.bgPanorama = this.add
      .tileSprite(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, this.levelDef.theme.bgKey)
      .setScrollFactor(0)
      .setDepth(0);

    for (let i = 0; i < 64; i++) {
      const sp = this.add
        .image(
          Phaser.Math.Between(0, this.levelDef.worldWidth),
          Phaser.Math.Between(40, this.levelDef.worldHeight - 60),
          'fx_particle'
        )
        .setDepth(18)
        .setTint(i % 3 === 0 ? this.levelDef.theme.sporeColorB : this.levelDef.theme.sporeColorA)
        .setScale(0.75)
        .setAlpha(0.52);
      this.spores.push(sp);
    }
  }

  private buildLevelArchitecture(): void {
    this.solidColliders = this.physics.add.staticGroup();
    this.oneWayColliders = this.physics.add.staticGroup();
    this.solidFloorRects = [...this.levelDef.solidSpans];
    this.oneWayFloorRects = [];

    for (const v of this.levelDef.visuals) {
      this.renderVisualPiece(v);
      if (v.oneWay) {
        this.addColliderBox(v.x, v.y, v.w, v.h, true);
        this.oneWayFloorRects.push({ x: v.x, y: v.y, w: v.w, h: v.h });
      }
    }

    for (const span of this.levelDef.solidSpans) {
      this.addColliderBox(span.x, span.y, span.w, span.h, false);
    }

    for (const sh of this.levelDef.shrines) {
      this.shrines.push(new CheckpointShrine(this, sh.x, sh.y + 2, this.vfx, this.levelDef.theme.shrineKey));
    }

    const hasNext = this.levelIndex < LEVELS.length - 1;
    const hasBoss = this.levelDef.enemies.some((e) => e.isBoss);
    const nextPortalLabel = hasNext ? `ACT ${this.levelIndex + 2} PORTAL` : 'CITADEL EXIT';
    this.portal = new RealmPortal(
      this,
      this.levelDef.portal.x,
      this.levelDef.portal.y + 2,
      this.levelDef.theme.portalKey,
      nextPortalLabel
    );
    if (hasBoss) {
      this.portal.setLocked(true);
    } else {
      this.bossDefeated = true;
    }
  }

  private buildInteractiveMechanics(): void {
    // 1. Moving Platforms (x/y elevators & ferries)
    for (const mp of this.levelDef.movingPlatforms) {
      const anchorG = this.add.graphics().setDepth(13);
      const accent = mp.tint ?? 0x62d6ff;
      if (mp.axis === 'y') {
        const topY = mp.y - mp.range - 10;
        const botY = Math.min(this.levelDef.worldHeight, mp.y + mp.range + mp.h + 18);
        const railH = Math.max(24, botY - topY);
        anchorG.fillStyle(0x18202c, 0.92);
        anchorG.fillRect(mp.x - 3, topY, 6, railH);
        anchorG.fillStyle(0x3c4c63, 0.9);
        anchorG.fillRect(mp.x - 4, topY, 1, railH);
        anchorG.fillRect(mp.x + 3, topY, 1, railH);
        anchorG.fillStyle(accent, 0.85);
        for (let ry = topY + 12; ry < botY - 8; ry += 24) {
          anchorG.fillRect(mp.x - 1, ry, 2, 2);
        }
        anchorG.fillStyle(0x3c4c63, 1);
        anchorG.fillRect(mp.x - 7, topY, 14, 4);
        anchorG.fillRect(mp.x - 7, botY - 4, 14, 4);
      } else {
        const leftX = mp.x - mp.range - mp.w / 2;
        const rightX = mp.x + mp.range + mp.w / 2;
        const railY = mp.y + mp.h / 2;
        anchorG.fillStyle(0x1a2230, 0.92);
        anchorG.fillRect(leftX, railY - 1, rightX - leftX, 2);
        anchorG.fillStyle(0x465870, 0.9);
        for (let rx = leftX + 6; rx < rightX - 6; rx += 10) {
          anchorG.fillRect(rx, railY - 1, 4, 2);
        }
        for (const bx of [leftX, rightX]) {
          anchorG.fillStyle(0x1a2230, 1);
          anchorG.fillRect(bx - 3, railY - 7, 6, 14);
          anchorG.lineStyle(1, 0x465870, 0.9);
          anchorG.strokeRect(bx - 3, railY - 7, 6, 14);
          anchorG.fillStyle(accent, 0.95);
          anchorG.fillRect(bx - 1, railY - 1, 2, 2);
        }
      }

      const sprite = this.add.image(mp.x, mp.y + mp.h / 2, 'env_moving_plat').setDepth(20);
      sprite.setDisplaySize(mp.w, mp.h);
      if (mp.tint) sprite.setTint(mp.tint);
      this.movingPlatforms.push({
        sprite,
        baseX: mp.x,
        baseY: mp.y + mp.h / 2,
        w: mp.w,
        h: mp.h,
        axis: mp.axis,
        range: mp.range,
        speed: mp.speed,
        dx: 0,
        dy: 0
      });
    }

    // 2. Crumbling Platforms
    for (const cp of this.levelDef.crumblePlatforms) {
      const corbelG = this.add.graphics().setDepth(13);
      for (const cx of [cp.x + 12, cp.x + cp.w - 18]) {
        const topY = cp.y + cp.h - 2;
        // Weathered stone corbel bracket + fractured iron chain tether
        corbelG.fillStyle(0x2a2f3a, 0.92);
        corbelG.fillRect(cx - 2, topY, 10, 8);
        corbelG.fillStyle(0x454d5c, 0.9);
        corbelG.fillRect(cx - 1, topY + 1, 8, 5);
        corbelG.fillStyle(0x1b1f27, 0.9);
        corbelG.fillRect(cx, topY + 8, 6, 8);
        corbelG.fillStyle(0x3a4250, 0.85);
        corbelG.fillRect(cx + 1, topY + 16, 4, 6);
        corbelG.fillStyle(0x252b36, 0.75);
        corbelG.fillRect(cx + 2, topY + 22, 2, 6);
        // Subtle crack tick marks
        corbelG.fillStyle(0x11151d, 0.95);
        corbelG.fillRect(cx + 3, topY + 3, 2, 3);
        corbelG.fillRect(cx + 1, topY + 11, 2, 2);
      }

      const sprite = this.add.image(cp.x + cp.w / 2, cp.y + cp.h / 2, 'env_crumble_plat').setDepth(19);
      sprite.setDisplaySize(cp.w, cp.h);
      if (cp.tint) sprite.setTint(cp.tint);
      const rect = this.add.rectangle(cp.x + cp.w / 2, cp.y + cp.h / 2, cp.w, cp.h, 0x000000, 0);
      this.solidColliders.add(rect);
      this.crumblePlatforms.push({
        sprite,
        rect,
        state: 'solid',
        timerMs: 0,
        baseX: cp.x + cp.w / 2,
        baseY: cp.y + cp.h / 2,
        w: cp.w,
        h: cp.h
      });
    }

    // 3. Environmental Hazards
    for (const h of this.levelDef.hazards) {
      if (h.kind === 'spikes') {
        this.add.tileSprite(h.x + h.w / 2, h.y + h.h / 2, h.w, h.h, 'env_spikes').setDepth(21);
        this.hazards.push({
          ...h,
          periodMs: 0,
          activeMs: 0,
          offsetMs: 0,
          graphics: null,
          erupting: true,
          sparkMs: 0
        });
      } else if (h.kind === 'ice_floor') {
        const g = this.add.graphics().setDepth(20);
        g.fillStyle(0x9ef4ff, 0.34);
        g.fillRect(h.x, h.y, h.w, 8);
        g.fillStyle(0xffffff, 0.65);
        g.fillRect(h.x, h.y, h.w, 2);
        this.hazards.push({
          ...h,
          periodMs: 0,
          activeMs: 0,
          offsetMs: 0,
          graphics: g,
          erupting: true,
          sparkMs: 0
        });
      } else if (h.kind === 'wind_updraft') {
        const g = this.add.graphics().setDepth(19);
        this.hazards.push({
          ...h,
          periodMs: 0,
          activeMs: 0,
          offsetMs: 0,
          graphics: g,
          erupting: true,
          sparkMs: 0
        });
      } else if (h.kind === 'lava_geyser') {
        const g = this.add.graphics().setDepth(22);
        this.hazards.push({
          ...h,
          periodMs: h.periodMs ?? 3500,
          activeMs: h.activeMs ?? 1100,
          offsetMs: h.offsetMs ?? 0,
          graphics: g,
          erupting: false,
          sparkMs: 0
        });
      }
    }

    // 4. Rune Switches & Gates
    for (const sw of this.levelDef.runeSwitches) {
      const sprite = this.add.image(sw.x, sw.y, 'env_rune_switch_off').setOrigin(0.5, 1).setDepth(23);
      this.runeSwitches.push({ id: sw.id, gateId: sw.gateId, sprite, activated: false });
    }

    for (const gt of this.levelDef.runeGates) {
      const sprite = this.add.image(gt.x, gt.y - gt.h / 2, 'env_rune_gate').setDepth(24);
      sprite.setDisplaySize(Math.round(gt.h * 0.45), gt.h);
      const colliderRect = this.add.rectangle(gt.x, gt.y - gt.h / 2, 32, gt.h, 0x000000, 0);
      this.solidColliders.add(colliderRect);
      const labelText = this.add
        .bitmapText(gt.x, gt.y - gt.h - 14, 'pixel_font', `${gt.label} 0/${gt.requiredSwitches}`)
        .setOrigin(0.5)
        .setScale(0.95)
        .setTint(0xffe066)
        .setDepth(26);
      this.runeGates.push({
        id: gt.id,
        sprite,
        colliderRect,
        labelText,
        requiredSwitches: gt.requiredSwitches,
        activatedCount: 0,
        unlocked: false,
        label: gt.label
      });
    }

    // 5. Crystal Caches
    for (const cc of this.levelDef.crystalCaches) {
      const sprite = this.add.image(cc.x, cc.y, 'env_crystal_cache').setOrigin(0.5, 1).setDepth(22);
      this.tweens.add({
        targets: sprite,
        y: cc.y - 4,
        duration: 1200,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut'
      });
      this.crystalCaches.push({
        sprite,
        xpValue: cc.xpValue,
        healValue: cc.healValue,
        collected: false
      });
    }

    // 6. Lockdown Ambush Arenas
    for (const arena of this.levelDef.ambushArenas) {
      this.ambushArenas.push({
        def: arena,
        state: 'waiting',
        leftWall: null,
        rightWall: null,
        leftVis: null,
        rightVis: null
      });
    }
  }

  private buildLandmarks(): void {
    const list = this.levelDef.landmarks;
    if (!list || list.length === 0) return;
    const t = this.levelDef.theme;

    for (let idx = 0; idx < list.length; idx++) {
      const lm = list[idx];
      const accent = lm.color ?? COLORS.cyan;

      if (lm.kind === 'archway') {
        const h = lm.height ?? 164;
        this.add.tileSprite(lm.x - 44, lm.y - h / 2, 24, h, t.pillarKey).setDepth(11).setAlpha(0.92);
        this.add.tileSprite(lm.x + 44, lm.y - h / 2, 24, h, t.pillarKey).setDepth(11).setAlpha(0.92);
        this.add.image(lm.x, lm.y - h + 6, t.ledgeKey).setDepth(12).setDisplaySize(128, 22);
        this.add.image(lm.x, lm.y - h + 4, t.crystalSmKey).setDepth(13).setScale(0.75);
      } else if (lm.kind === 'banner') {
        this.add.image(lm.x, lm.y, 'prop_banner').setOrigin(0.5, 1).setTint(accent).setDepth(13);
      } else if (lm.kind === 'torch') {
        this.add.image(lm.x, lm.y, 'prop_brazier').setOrigin(0.5, 1).setDepth(13);
        const glow = this.add.circle(lm.x, lm.y - 42, 24, accent, 0.2).setDepth(14);
        const flame = this.add
          .sprite(lm.x, lm.y - 36, 'fx_brazier_flame_sheet', 0)
          .setOrigin(0.5, 1)
          .setTint(accent)
          .setScale(0.95)
          .setDepth(15);
        flame.play('fx_brazier_flame_anim');
        this.torchFlames.push({ glow, phase: idx * 1.7 });
      } else if (lm.kind === 'obelisk') {
        this.add.image(lm.x, lm.y, 'prop_obelisk').setOrigin(0.5, 1).setDepth(12);
        this.add.image(lm.x, lm.y - 42, 'fx_particle').setTint(accent).setScale(1.4).setAlpha(0.85).setDepth(13);
      } else if (lm.kind === 'rune_trail') {
        const dx = lm.dirX ?? 1;
        const dy = lm.dirY ?? 0;
        const dots: Phaser.GameObjects.Image[] = [];
        for (let i = 0; i < 3; i++) {
          const dot = this.add
            .image(lm.x + dx * i * 22, lm.y + dy * i * 22, 'fx_particle')
            .setDepth(17)
            .setTint(accent)
            .setScale(1.15 - i * 0.12)
            .setAlpha(0.75);
          dots.push(dot);
        }
        this.runeTrails.push({ dots, phase: idx * 1.1 });
      }
    }
  }

  private renderVisualPiece(p: VisualPiece): void {
    const cx = p.x + p.w / 2;
    const t = this.levelDef.theme;

    if (p.style === 'bridge') {
      this.add.image(p.x, p.y - 8, t.bridgeKey).setOrigin(0, 0).setDepth(17);
    } else if (p.style === 'balcony') {
      if (p.pillarOffsets) {
        const bottomY = p.pillarBottomY ?? 600;
        const pillarH = Math.max(48, bottomY - (p.y + 8));
        for (const offset of p.pillarOffsets) {
          this.add.tileSprite(p.x + offset, p.y + 8 + pillarH / 2, 28, pillarH, t.pillarKey).setDepth(14);
        }
      }
      const stepW = 108;
      const count = Math.max(1, Math.ceil(p.w / stepW));
      for (let i = 0; i < count; i++) {
        const lx = Math.min(p.x + i * stepW, p.x + p.w - 112);
        this.add.image(lx, p.y - 8, t.ledgeKey).setOrigin(0, 0).setDepth(16);
      }
    } else {
      const blockW = 124;
      const count = Math.max(1, Math.ceil(p.w / blockW));
      for (let i = 0; i < count; i++) {
        const bx = Math.min(p.x + i * blockW, p.x + p.w - 126);
        this.add.image(bx, p.y - 17, t.wallKey).setOrigin(0, 0).setDepth(16);
      }
      if (p.h > 54) {
        const deepH = Math.max(12, p.h - 54);
        this.add
          .tileSprite(cx, p.y + 54 + deepH / 2, p.w, deepH, t.deepStoneKey)
          .setDepth(15);
      }
    }
  }

  private addColliderBox(x: number, y: number, w: number, h: number, oneWay: boolean): void {
    const colRect = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0);
    if (oneWay) {
      this.oneWayColliders.add(colRect);
    } else {
      this.solidColliders.add(colRect);
    }
  }

  private getFloorTopAt(x: number, refBottomY: number): number | null {
    let best: number | null = null;
    for (const r of this.solidFloorRects) {
      if (x >= r.x && x <= r.x + r.w) {
        if (refBottomY <= r.y + 34 && (best === null || r.y < best)) {
          best = r.y;
        }
      }
    }
    return best;
  }

  private getWalkableFloorTopAt(x: number, refBottomY: number): number | null {
    let best: number | null = null;
    for (const r of this.solidFloorRects) {
      if (x >= r.x && x <= r.x + r.w && refBottomY <= r.y + 34 && (best === null || r.y < best)) {
        best = r.y;
      }
    }
    for (const r of this.oneWayFloorRects) {
      if (x >= r.x && x <= r.x + r.w && refBottomY <= r.y + 34 && (best === null || r.y < best)) {
        best = r.y;
      }
    }
    return best;
  }

  private isPointInsideSolidTerrain(x: number, y: number): boolean {
    for (const s of this.solidFloorRects) {
      if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) {
        return true;
      }
    }
    for (const gate of this.runeGates) {
      if (
        !gate.unlocked &&
        Math.abs(x - gate.sprite.x) <= 18 &&
        y >= gate.sprite.y - gate.sprite.displayHeight / 2 &&
        y <= gate.sprite.y + gate.sprite.displayHeight / 2
      ) {
        return true;
      }
    }
    for (const ar of this.ambushArenas) {
      if (
        ar.state === 'active' &&
        y >= ar.def.floorY - 260 &&
        y <= ar.def.floorY &&
        (Math.abs(x - ar.def.minX) <= 12 || Math.abs(x - ar.def.maxX) <= 12)
      ) {
        return true;
      }
    }
    if (this.bossEncounterState === 'locked' && this.bossArenaBounds) {
      const a = this.bossArenaBounds;
      if (y >= a.floorY - 560 && y <= a.floorY + 20 && (Math.abs(x - a.minX) <= 16 || Math.abs(x - a.maxX) <= 16)) {
        return true;
      }
    }
    return false;
  }

  private buildPlayer(): void {
    const floorLookup = (x: number, bottomY: number): number | null => this.getFloorTopAt(x, bottomY);
    const isSolidAt = (x: number, y: number): boolean => this.isPointInsideSolidTerrain(x, y);
    // Effects spawned by the local hero are mirrored to allies with the next state tick.
    const heroVfx = tapVfx(this.vfx, (call) => {
      if (multiplayerClient.isOnline() && this.pendingFx.length < 24) this.pendingFx.push(call);
    });
    if (this.heroId === 'frost_sorceress') {
      this.player = new FrostSorceress(
        this,
        this.checkpoint.x,
        this.checkpoint.y,
        heroVfx,
        () => this.enemies,
        floorLookup,
        isSolidAt
      );
    } else if (this.heroId === 'stone_guardian') {
      this.player = new StoneGuardian(
        this,
        this.checkpoint.x,
        this.checkpoint.y,
        heroVfx,
        () => this.enemies,
        floorLookup,
        isSolidAt
      );
    } else if (this.heroId === 'demon_archer') {
      this.player = new DemonArcher(
        this,
        this.checkpoint.x,
        this.checkpoint.y,
        heroVfx,
        () => this.enemies,
        floorLookup,
        isSolidAt
      );
    } else if (this.heroId === 'tactical_ranger') {
      this.player = new TacticalRanger(
        this,
        this.checkpoint.x,
        this.checkpoint.y,
        heroVfx,
        () => this.enemies,
        floorLookup,
        isSolidAt
      );
    } else {
      this.player = new ShadowHunter(
        this,
        this.checkpoint.x,
        this.checkpoint.y,
        heroVfx,
        () => this.enemies,
        floorLookup
      );
    }

    if (this.carryoverState) {
      this.player.applyCarryoverState(this.carryoverState);
    }
    const minLv = ACT_START_LEVELS[this.levelIndex] ?? 1;
    this.player.ensureMinimumLevel(minLv);
    this.player.snapAboveSolidFloor();

    this.physics.add.collider(this.player, this.solidColliders);
    this.physics.add.collider(
      this.player,
      this.oneWayColliders,
      undefined,
      (playerObj, platObj) => {
        const hero = playerObj as PlayableHero;
        if (hero.isDropThroughActive()) return false;
        const pBody = hero.body as Phaser.Physics.Arcade.Body;
        const platBody = (platObj as Phaser.GameObjects.GameObject).body as Phaser.Physics.Arcade.StaticBody;
        return pBody.velocity.y >= 0 && pBody.prev.y + pBody.height <= platBody.top + 8;
      },
      this
    );
  }

  private buildEnemies(): void {
    const ambushCount = this.levelDef.ambushArenas.reduce((acc, a) => acc + a.waves.length, 0);
    this.totalEnemies = this.levelDef.enemies.length + ambushCount;
    for (const def of levelEnemyDefs(this.levelDef)) {
      const enemy = this.spawnEnemyView(def);
      if (enemy.isBoss) this.levelBoss = enemy;
    }
  }

  private spawnEnemyView(def: EnemyDef): Enemy {
    const enemy = new Enemy(this, def, this.levelDef, this.vfx, (command) => this.sim.send(command));
    this.enemies.push(enemy);
    this.enemyById.set(def.id, enemy);
    return enemy;
  }

  private forgetEnemy(enemy: Enemy): void {
    this.enemies = this.enemies.filter((e) => e !== enemy);
    this.enemyById.delete(enemy.netId);
  }

  private applyPlayerChill(durationMs: number): void {
    if (this.player.isDead || this.player.isPhasingThroughEnemies()) return;
    this.playerChillMs = Math.max(this.playerChillMs, durationMs);
    this.vfx.spawnFloatingText(this.player.x, this.player.y - 46, 'CHILLED!', 0x7ceeff);
  }

  private spawnFallingIcicle(targetX: number, topY: number, groundY: number, damage: number): void {
    const reticle = this.add.graphics().setDepth(26);
    this.fallingIcicles.push({
      targetX,
      topY,
      groundY,
      damage,
      telegraphMs: 550,
      reticle,
      sprite: null,
      vy: 560,
      didHit: false
    });
  }

  private spawnLavaPool(x: number, groundY: number, damage: number, durationMs: number): void {
    const floor = this.getFloorTopAt(x, groundY) ?? groundY;
    const sprite = this.add.image(x, floor - 4, 'fx_lava_pool').setDepth(24).setAlpha(0.95);
    this.lavaPools.push({ sprite, x, groundY: floor, damage, lifeMs: durationMs, tickMs: 200 });
  }

  private spawnExplosiveRing(x: number, y: number, radius: number, damage: number): void {
    const graphics = this.add.graphics().setDepth(45);
    this.explosiveRings.push({ x, y, radius, damage, elapsedMs: 0, durationMs: 650, graphics });
  }

  private spawnGroundShockwave(
    x: number,
    groundY: number,
    dir: -1 | 1,
    speed: number,
    damage: number,
    color: number
  ): void {
    const sprite = this.add
      .image(x, groundY - 8, 'fx_shockwave')
      .setDepth(42)
      .setTint(color)
      .setScale(0.95, 1.35)
      .setAlpha(0.95);

    this.groundShockwaves.push({
      sprite,
      vx: dir * speed,
      groundY,
      damage,
      lifeMs: 1400,
      color,
      sparkMs: 0,
      didHit: false
    });
  }

  private updateGroundShockwaves(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.groundShockwaves.length - 1; i >= 0; i--) {
      const wave = this.groundShockwaves[i];
      wave.lifeMs -= dtMs;
      if (!wave.sprite.active || wave.lifeMs <= 0) {
        if (wave.sprite.active) wave.sprite.destroy();
        this.groundShockwaves.splice(i, 1);
        continue;
      }

      wave.sprite.x += wave.vx * dt;
      wave.sprite.alpha = Math.min(0.95, wave.lifeMs / 320);

      wave.sparkMs -= dtMs;
      if (wave.sparkMs <= 0) {
        wave.sparkMs = 45;
        this.vfx.spawnBurst(wave.sprite.x, wave.groundY - 6, wave.color, 2, 12);
      }

      if (
        !wave.didHit &&
        !this.player.isDead &&
        !this.player.isPhasingThroughEnemies() &&
        Math.abs(this.player.x - wave.sprite.x) <= 30 &&
        this.player.y + 56 >= wave.groundY - 34 &&
        this.player.y - 30 <= wave.groundY
      ) {
        wave.didHit = true;
        this.player.takeDamage(wave.damage, wave.sprite.x, 'melee');
      }
    }
  }

  private advanceMovingPlatforms(): void {
    const pBody = this.player.body as Phaser.Physics.Arcade.Body;
    this.ridingMovingPlatform = false;

    for (const mp of this.movingPlatforms) {
      const prevX = mp.sprite.x;
      const prevY = mp.sprite.y;
      const offset = Math.sin((this.elapsedLevelMs / 1000) * mp.speed) * mp.range;
      const nextX = mp.axis === 'x' ? mp.baseX + offset : mp.baseX;
      const nextY = mp.axis === 'y' ? mp.baseY + offset : mp.baseY;
      mp.dx = nextX - prevX;
      mp.dy = nextY - prevY;
      mp.sprite.setPosition(nextX, nextY);
    }

    if (this.player.isDead || this.player.isDropThroughActive() || !pBody.allowGravity) {
      this.activeRidingPlatform = null;
      return;
    }

    // Case A: Already riding a moving platform — carry horizontally & lock feet flush to top
    if (this.activeRidingPlatform) {
      const mp = this.activeRidingPlatform;
      const nextX = mp.sprite.x;
      const nextTop = mp.sprite.y - mp.h / 2;

      if (pBody.velocity.y < -20) {
        this.activeRidingPlatform = null;
      } else if (
        pBody.x + pBody.width + mp.dx > nextX - mp.w / 2 + 2 &&
        pBody.x + mp.dx < nextX + mp.w / 2 - 2
      ) {
        // Carry horizontally only if destination is clear of solid walls
        const carriedMidX = pBody.x + pBody.width * 0.5 + mp.dx;
        const carriedMidY = pBody.y + pBody.height * 0.5;
        if (mp.dx !== 0 && !this.isPointInsideSolidTerrain(carriedMidX, carriedMidY)) {
          this.player.x += mp.dx;
          pBody.position.x += mp.dx;
          pBody.prev.x += mp.dx;
        }
        const snapDy = nextTop - (pBody.y + pBody.height);
        this.player.y += snapDy;
        pBody.position.y += snapDy;
        pBody.prev.y = pBody.position.y;
        pBody.velocity.y = 0;
        pBody.blocked.down = true;
        pBody.touching.down = true;
        this.ridingMovingPlatform = true;
        return;
      } else {
        this.activeRidingPlatform = null;
      }
    }

    // Case B: Swept landing from above onto any moving platform
    if (!this.activeRidingPlatform && pBody.velocity.y >= 0) {
      const prevBottom = pBody.prev.y + pBody.height;
      const currBottom = pBody.y + pBody.height;
      for (const mp of this.movingPlatforms) {
        const nextX = mp.sprite.x;
        const prevTop = mp.sprite.y - mp.dy - mp.h / 2;
        const nextTop = mp.sprite.y - mp.h / 2;
        const overlapsX =
          pBody.x + pBody.width > nextX - mp.w / 2 + 2 &&
          pBody.x < nextX + mp.w / 2 - 2;
        if (overlapsX && prevBottom <= prevTop + 18 && currBottom >= nextTop - 6) {
          this.activeRidingPlatform = mp;
          const snapDy = nextTop - (pBody.y + pBody.height);
          this.player.y += snapDy;
          pBody.position.y += snapDy;
          pBody.prev.y = pBody.position.y;
          pBody.velocity.y = 0;
          pBody.blocked.down = true;
          pBody.touching.down = true;
          this.ridingMovingPlatform = true;
          break;
        }
      }
    }
  }

  private updateCrumblePlatforms(dtMs: number): void {
    const pBody = this.player.body as Phaser.Physics.Arcade.Body;
    for (const cp of this.crumblePlatforms) {
      const rBody = cp.rect.body as Phaser.Physics.Arcade.StaticBody;
      if (cp.state === 'solid') {
        const platTop = cp.baseY - cp.h / 2;
        const playerBottom = pBody.y + pBody.height;
        const standing =
          pBody.blocked.down &&
          Math.abs(playerBottom - platTop) <= 8 &&
          pBody.x + pBody.width > cp.baseX - cp.w / 2 &&
          pBody.x < cp.baseX + cp.w / 2;
        if (standing) {
          cp.state = 'shaking';
          cp.timerMs = 650;
          this.vfx.spawnBurst(cp.baseX, cp.baseY, 0xd4a472, 6, 18);
        }
      } else if (cp.state === 'shaking') {
        cp.timerMs -= dtMs;
        cp.sprite.x = cp.baseX + Phaser.Math.Between(-2, 2);
        if (cp.timerMs <= 0) {
          cp.state = 'gone';
          cp.timerMs = 3000;
          rBody.enable = false;
          cp.sprite.setAlpha(0.18).setPosition(cp.baseX, cp.baseY);
          this.vfx.spawnBurst(cp.baseX, cp.baseY, 0x8f7a6d, 12, 28);
        }
      } else {
        cp.timerMs -= dtMs;
        if (cp.timerMs <= 0) {
          cp.state = 'solid';
          rBody.enable = true;
          cp.sprite.setAlpha(1).setPosition(cp.baseX, cp.baseY);
        }
      }
    }
  }

  private updateHazards(dtMs: number): void {
    const dt = dtMs / 1000;
    const pBody = this.player.body as Phaser.Physics.Arcade.Body;
    const px = this.player.x;
    const py = this.player.y;
    const pBottom = py + 56;
    const pTop = py - 24;

    for (const h of this.hazards) {
      if (h.kind === 'spikes') {
        if (
          !this.player.isDead &&
          !this.player.isPhasingThroughEnemies() &&
          px >= h.x &&
          px <= h.x + h.w &&
          pBottom >= h.y + 4 &&
          pTop <= h.y + h.h
        ) {
          this.player.takeDamage(Math.round(18 * Math.min(2.2, this.levelDef.difficultyMult)), px, 'hazard');
          pBody.setVelocityY(-240);
        }
      } else if (h.kind === 'ice_floor') {
        const onIce =
          pBody.blocked.down &&
          px >= h.x &&
          px <= h.x + h.w &&
          Math.abs(pBottom - (h.y + 8)) <= 12;
        if (onIce && !this.player.isDead) {
          const blend = 1 - Math.exp(-3.4 * dt);
          pBody.setVelocityX(Phaser.Math.Linear(this.lastPlayerVelX, pBody.velocity.x, blend));
        }
      } else if (h.kind === 'wind_updraft') {
        if (h.graphics) {
          h.graphics.clear();
          h.graphics.fillStyle(0x7ceeff, 0.12);
          h.graphics.fillRect(h.x, h.y, h.w, h.h);
          h.graphics.lineStyle(2, 0xb8f4ff, 0.45);
          for (let i = 0; i < 4; i++) {
            const sx = h.x + 18 + i * ((h.w - 36) / 3);
            const sy = h.y + h.h - (((this.elapsedLevelMs * 0.24 + i * 75) % h.h));
            h.graphics.lineBetween(sx, sy, sx, Math.max(h.y, sy - 38));
          }
        }
        if (!this.player.isDead && px >= h.x && px <= h.x + h.w && pBottom >= h.y && pTop <= h.y + h.h) {
          pBody.setVelocityY(Math.max(pBody.velocity.y - 1750 * dt, -370));
        }
      } else if (h.kind === 'lava_geyser') {
        const cycle = (this.elapsedLevelMs + h.offsetMs) % h.periodMs;
        const eruptStart = h.periodMs - h.activeMs;
        const telegraphStart = eruptStart - 800;
        const g = h.graphics!;
        g.clear();

        const colH = Math.max(h.h, this.levelDef.worldHeight - h.y);
        if (cycle >= eruptStart) {
          h.erupting = true;
          const phase = Math.floor(this.elapsedLevelMs / 85);
          // Outer dark crimson rim
          g.fillStyle(0x7a1612, 0.92);
          g.fillRect(h.x + 2, h.y + 8, h.w - 4, colH - 8);
          // Jagged animated pixel magma ridges rising along both sides
          g.fillStyle(0xd93814, 0.95);
          for (let ry = h.y + 12; ry < h.y + colH; ry += 16) {
            const wave = ((Math.floor(ry / 16) + phase) % 3) * 3;
            g.fillRect(h.x - wave, ry, 8 + wave, 12);
            g.fillRect(h.x + h.w - 8, ry + 4, 8 + ((wave + 3) % 6), 12);
          }
          // Mid blazing orange stream
          g.fillStyle(0xff6a1a, 0.94);
          g.fillRect(h.x + 8, h.y + 4, h.w - 16, colH - 4);
          // Bright golden inner core
          g.fillStyle(0xffc93b, 0.96);
          g.fillRect(h.x + 15, h.y + 2, h.w - 30, colH - 2);
          // White-gold pulsing center vein
          g.fillStyle(0xfff5b8, 0.95);
          g.fillRect(h.x + h.w / 2 - 3, h.y, 6, colH);
          // Eruption crest flare cap
          g.fillStyle(0xffae33, 0.9);
          g.fillRect(h.x - 4, h.y - 4, h.w + 8, 12);
          g.fillStyle(0xfff5b8, 0.95);
          g.fillRect(h.x + 8, h.y - 8, h.w - 16, 10);

          h.sparkMs -= dtMs;
          if (h.sparkMs <= 0) {
            h.sparkMs = 70;
            this.vfx.spawnBurst(h.x + h.w / 2 + Phaser.Math.Between(-12, 12), h.y + 6, 0xffd25a, 3, 30);
          }
          if (
            !this.player.isDead &&
            !this.player.isPhasingThroughEnemies() &&
            px >= h.x &&
            px <= h.x + h.w &&
            pBottom >= h.y &&
            pTop <= h.y + colH
          ) {
            this.player.takeDamage(Math.round(22 * Math.min(2.2, this.levelDef.difficultyMult)), h.x + h.w / 2, 'hazard');
          }
        } else if (cycle >= telegraphStart) {
          h.erupting = false;
          const pulse = 0.45 + 0.4 * Math.abs(Math.sin(this.elapsedLevelMs * 0.025));
          g.fillStyle(0xff7b24, pulse);
          g.fillRect(h.x + 4, h.y + colH - 20, h.w - 8, 20);
          g.lineStyle(2, 0xffe066, pulse);
          g.strokeRect(h.x + 4, h.y + colH - 20, h.w - 8, 20);
          // Thin rising warning heat shimmer
          g.fillStyle(0xffae33, pulse * 0.3);
          g.fillRect(h.x + h.w / 2 - 2, h.y, 4, colH);
        } else {
          h.erupting = false;
        }
      }
    }
  }

  private updateFallingIcicles(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.fallingIcicles.length - 1; i >= 0; i--) {
      const ic = this.fallingIcicles[i];
      if (ic.telegraphMs > 0) {
        ic.telegraphMs -= dtMs;
        ic.reticle.clear();
        const pulse = 0.45 + 0.45 * Math.abs(Math.sin(this.elapsedLevelMs * 0.03));
        ic.reticle.fillStyle(0x72e4ff, pulse * 0.35);
        ic.reticle.fillEllipse(ic.targetX, ic.groundY - 3, 38, 10);
        ic.reticle.lineStyle(2, 0xc8f7ff, pulse);
        ic.reticle.strokeEllipse(ic.targetX, ic.groundY - 3, 38, 10);
        if (ic.telegraphMs <= 0) {
          ic.reticle.clear();
          ic.sprite = this.add.image(ic.targetX, ic.topY, 'fx_icicle').setDepth(44);
        }
        continue;
      }

      if (ic.sprite) {
        ic.sprite.y += ic.vy * dt;
        if (
          !ic.didHit &&
          !this.player.isDead &&
          !this.player.isPhasingThroughEnemies() &&
          Math.abs(this.player.x - ic.sprite.x) <= 22 &&
          Math.abs(this.player.y - ic.sprite.y) <= 34
        ) {
          ic.didHit = true;
          this.player.takeDamage(ic.damage, ic.sprite.x, 'projectile');
          this.playerChillMs = Math.max(this.playerChillMs, 2000);
          this.vfx.spawnFloatingText(this.player.x, this.player.y - 46, 'CHILLED!', 0x7ceeff);
        }
        if (ic.sprite.y >= ic.groundY - 8) {
          this.vfx.spawnBurst(ic.sprite.x, ic.groundY - 6, 0x9ef4ff, 8, 22);
          ic.sprite.destroy();
          ic.reticle.destroy();
          this.fallingIcicles.splice(i, 1);
        }
      }
    }
  }

  private updateLavaPools(dtMs: number): void {
    for (let i = this.lavaPools.length - 1; i >= 0; i--) {
      const lp = this.lavaPools[i];
      lp.lifeMs -= dtMs;
      lp.tickMs -= dtMs;
      if (lp.lifeMs <= 0) {
        lp.sprite.destroy();
        this.lavaPools.splice(i, 1);
        continue;
      }
      lp.sprite.alpha = Math.min(0.95, lp.lifeMs / 400);
      if (
        lp.tickMs <= 0 &&
        !this.player.isDead &&
        !this.player.isPhasingThroughEnemies() &&
        Math.abs(this.player.x - lp.x) <= 38 &&
        Math.abs(this.player.y + 56 - lp.groundY) <= 22
      ) {
        lp.tickMs = 550;
        this.player.takeDamage(lp.damage, lp.x, 'hazard');
      }
    }
  }

  private updateExplosiveRings(dtMs: number): void {
    for (let i = this.explosiveRings.length - 1; i >= 0; i--) {
      const er = this.explosiveRings[i];
      er.elapsedMs += dtMs;
      const t = Phaser.Math.Clamp(er.elapsedMs / er.durationMs, 0, 1);
      er.graphics.clear();
      er.graphics.fillStyle(0xff4d24, 0.16 + t * 0.34);
      er.graphics.fillCircle(er.x, er.y, er.radius * (0.4 + t * 0.6));
      er.graphics.lineStyle(2, 0xffd25a, 0.9);
      er.graphics.strokeCircle(er.x, er.y, er.radius);

      if (er.elapsedMs >= er.durationMs) {
        er.graphics.destroy();
        this.vfx.spawnBurst(er.x, er.y, 0xff7b24, 20, 48);
        this.vfx.spawnShockwave(er.x, er.y + 12, 0xffae33, 1.8);
        this.vfx.cameraShake(0.009, 170);
        audioSystem.playHit(true);
        if (
          !this.player.isDead &&
          !this.player.isPhasingThroughEnemies() &&
          Phaser.Math.Distance.Between(this.player.x, this.player.y, er.x, er.y) <= er.radius
        ) {
          this.player.takeDamage(er.damage, er.x, 'hazard');
        }
        this.explosiveRings.splice(i, 1);
      }
    }
  }

  private spawnPotionDrop(x: number, y: number, vxHint = 0): void {
    const sprite = this.add.image(x, y - 10, 'item_hp_potion').setDepth(46);
    const groundY = (this.getWalkableFloorTopAt(x, y + 60) ?? y + 18) - 12;
    this.pickups.push({
      sprite,
      kind: 'hp_potion',
      vx: vxHint || Phaser.Math.Between(-55, 55),
      vy: -200,
      grounded: false,
      groundY,
      lifeMs: 28000,
      bobOffset: Math.random() * Math.PI * 2
    });
  }

  private updatePickups(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.lifeMs -= dtMs;
      if (!pk.sprite.active || pk.lifeMs <= 0) {
        if (pk.sprite.active) pk.sprite.destroy();
        this.pickups.splice(i, 1);
        continue;
      }

      if (!pk.grounded) {
        pk.vy += 640 * dt;
        pk.sprite.x += pk.vx * dt;
        pk.sprite.y += pk.vy * dt;
        const floor = this.getWalkableFloorTopAt(pk.sprite.x, pk.sprite.y + 20);
        if (floor !== null) pk.groundY = floor - 12;
        if (pk.sprite.y >= pk.groundY) {
          pk.sprite.y = pk.groundY;
          pk.grounded = true;
          pk.vx = 0;
          pk.vy = 0;
        }
      } else {
        pk.sprite.y = pk.groundY + Math.sin(this.elapsedLevelMs * 0.005 + pk.bobOffset) * 3;
        // Smart magnetic pull when player is injured and nearby (never wastes potions at full HP)
        if (!this.player.isDead && this.player.hp < this.player.maxHp) {
          const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y + 24, pk.sprite.x, pk.sprite.y);
          if (dist < 130 && dist > 8) {
            const pull = (1 - dist / 130) * 260 * dt;
            const ang = Phaser.Math.Angle.Between(pk.sprite.x, pk.sprite.y, this.player.x, this.player.y + 24);
            pk.sprite.x += Math.cos(ang) * pull;
            pk.sprite.y += Math.sin(ang) * pull;
          }
        }
      }

      if (pk.lifeMs < 4000) {
        pk.sprite.setAlpha(Math.floor(this.elapsedLevelMs / 110) % 2 === 0 ? 0.45 : 1);
      }

      // Generous full-body pickup check (covers boots down to head — simply walk over it!)
      const inPickupRange =
        Math.abs(this.player.x - pk.sprite.x) <= 46 &&
        pk.sprite.y >= this.player.y - 46 &&
        pk.sprite.y <= this.player.y + 68;

      if (!this.player.isDead && inPickupRange) {
        const healAmt = Math.max(20, Math.round(this.player.maxHp * 0.32));
        this.player.heal(healAmt, true);
        this.vfx.spawnBurst(pk.sprite.x, pk.sprite.y, 0xff5a75, 10, 26);
        this.vfx.spawnFloatingText(this.player.x, this.player.y - 52, 'HP POTION!', 0xff8fa3);
        audioSystem.playChime();
        pk.sprite.destroy();
        this.pickups.splice(i, 1);
      }
    }
  }

  private updateCrystalCaches(): void {
    for (const cc of this.crystalCaches) {
      if (cc.collected) continue;
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, cc.sprite.x, cc.sprite.y - 18) <= 48) {
        cc.collected = true;
        this.tweens.killTweensOf(cc.sprite);
        cc.sprite.destroy();
        this.spawnXpCrystalBurst(cc.sprite.x, cc.sprite.y - 16, cc.xpValue, 6);
        this.spawnPotionDrop(cc.sprite.x, cc.sprite.y - 20, 0);
        this.vfx.spawnBurst(cc.sprite.x, cc.sprite.y - 16, 0x7ceeff, 12, 32);
        this.vfx.spawnFloatingText(cc.sprite.x, cc.sprite.y - 46, 'CACHE FOUND!', 0x8effdc);
        audioSystem.playChime();
      }
    }
  }

  /** @param announce false when catching up on something that happened before this client arrived */
  private setAmbushState(id: string, state: AmbushState, announce: boolean): void {
    const ar = this.ambushArenas.find((a) => a.def.id === id);
    if (!ar || ar.state === state) return;
    ar.state = state;

    if (state === 'active') {
      const wallH = 260;
      const wallY = ar.def.floorY - wallH / 2;
      ar.leftWall = this.add.rectangle(ar.def.minX, wallY, 20, wallH, 0x000000, 0);
      ar.rightWall = this.add.rectangle(ar.def.maxX, wallY, 20, wallH, 0x000000, 0);
      this.solidColliders.add(ar.leftWall);
      this.solidColliders.add(ar.rightWall);
      const gate = (x: number): Phaser.GameObjects.Image =>
        this.add.image(x, wallY, 'env_rune_gate').setDisplaySize(54, wallH).setTint(0xff5a75).setAlpha(0.88).setDepth(35);
      ar.leftVis = gate(ar.def.minX);
      ar.rightVis = gate(ar.def.maxX);
      if (announce) {
        this.vfx.spawnFloatingText(this.player.x, this.player.y - 68, 'AMBUSH!', 0xff8fa3);
        audioSystem.playShadowForm();
      }
      return;
    }

    ar.leftWall?.destroy();
    ar.rightWall?.destroy();
    ar.leftVis?.destroy();
    ar.rightVis?.destroy();
    if (state === 'cleared' && announce) {
      this.vfx.spawnFloatingText(this.player.x, this.player.y - 68, 'AMBUSH CLEARED!', 0xffe47a);
      this.spawnXpCrystalBurst(this.player.x, this.player.y - 30, 110, 6);
      audioSystem.playChime();
    }
  }

  private applyRuneSwitch(id: string, announce: boolean): void {
    const sw = this.runeSwitches.find((r) => r.id === id);
    if (!sw || sw.activated) return;
    sw.activated = true;
    sw.sprite.setTexture('env_rune_switch_on');
    if (announce) {
      audioSystem.playChime();
      this.vfx.spawnBurst(sw.sprite.x, sw.sprite.y - 24, 0x6ceeff, 16, 36);
      this.vfx.spawnFloatingText(sw.sprite.x, sw.sprite.y - 52, 'RUNE ACTIVATED!', 0x8cf4ff);
    }

    const gate = this.runeGates.find((g) => g.id === sw.gateId);
    if (!gate || gate.unlocked) return;
    gate.activatedCount += 1;
    if (gate.activatedCount < gate.requiredSwitches) {
      gate.labelText.setText(`${gate.label} ${gate.activatedCount}/${gate.requiredSwitches}`);
      return;
    }
    gate.unlocked = true;
    gate.sprite.destroy();
    gate.colliderRect.destroy();
    gate.labelText.destroy();
    if (announce) {
      this.vfx.spawnBurst(gate.sprite.x, gate.sprite.y, 0xffe47a, 28, 60);
      this.vfx.spawnFloatingText(this.player.x, this.player.y - 74, `${gate.label} OPENED!`, 0xffe47a);
    }
  }

  private spawnEnemyProjectile(x: number, y: number, vx: number, vy: number, damage: number): void {
    const tex = this.levelIndex === 3 ? 'fx_fireball' : 'fx_wisp_bolt';
    const bolt = this.physics.add
      .image(x, y, tex)
      .setDepth(40)
      .setScale(1.0)
      .setRotation(Math.atan2(vy, vx));
    const body = bolt.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setCircle(5, 0, 0);
    body.setVelocity(vx, vy);

    this.physics.add.collider(bolt, this.solidColliders, () => {
      if (bolt.active) {
        this.vfx.spawnBurst(bolt.x, bolt.y, this.levelIndex === 3 ? COLORS.amber : COLORS.violet, 5, 18);
        bolt.destroy();
      }
    });

    this.projectiles.push({ sprite: bolt, damage, lifeMs: 2800 });
  }

  private spawnXpCrystalBurst(originX: number, originY: number, totalXp: number, count: number): void {
    const baseXp = Math.floor(totalXp / count);
    let remainder = totalXp - baseXp * count;

    for (let i = 0; i < count; i++) {
      const xpVal = baseXp + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;

      const angle = Phaser.Math.FloatBetween(-Math.PI * 0.92, -Math.PI * 0.08);
      const speed = Phaser.Math.FloatBetween(110, 225);
      const sprite = this.add
        .image(originX, originY - 6, this.levelDef.theme.crystalSmKey)
        .setDepth(58)
        .setScale(Phaser.Math.FloatBetween(0.78, 1.05));

      this.xpCrystals.push({
        sprite,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        popMs: Phaser.Math.Between(180, 340),
        xpValue: xpVal,
        sparkTimerMs: 0
      });
    }
  }

  private updateXpCrystals(dtMs: number): void {
    const dt = dtMs / 1000;
    const targetX = this.player.x;
    const targetY = this.player.y - 6;
    this.xpSfxCooldownMs = Math.max(0, this.xpSfxCooldownMs - dtMs);

    if (this.xpPopupAccum > 0) {
      this.xpPopupTimerMs -= dtMs;
      if (this.xpPopupTimerMs <= 0) {
        this.vfx.spawnFloatingText(targetX, targetY - 38, `+${this.xpPopupAccum} XP`, 0x70d6ff);
        this.xpPopupAccum = 0;
        this.xpPopupTimerMs = 0;
      }
    }

    for (let i = this.xpCrystals.length - 1; i >= 0; i--) {
      const orb = this.xpCrystals[i];
      if (!orb.sprite.active) {
        this.xpCrystals.splice(i, 1);
        continue;
      }

      if (this.player.isDead) {
        orb.sprite.destroy();
        this.xpCrystals.splice(i, 1);
        continue;
      }

      if (orb.popMs > 0) {
        orb.popMs -= dtMs;
        orb.vy += 380 * dt;
        orb.vx *= 0.96;
        orb.sprite.x += orb.vx * dt;
        orb.sprite.y += orb.vy * dt;
        orb.sprite.angle += dt * 160;
      } else {
        const dx = targetX - orb.sprite.x;
        const dy = targetY - orb.sprite.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 26) {
          this.player.gainXp(orb.xpValue);
          this.vfx.spawnBurst(targetX, targetY, this.levelDef.theme.xpSparkColor, 3, 14);
          // Batch rapid XP crystal pickups into one clean floating number (no text overlap!)
          this.xpPopupAccum += orb.xpValue;
          this.xpPopupTimerMs = 140;
          if (this.xpSfxCooldownMs <= 0) {
            this.xpSfxCooldownMs = 85;
            audioSystem.playXpPickup();
          }
          orb.sprite.destroy();
          this.xpCrystals.splice(i, 1);
          continue;
        }

        const pullSpeed = Math.min(760, 340 + dist * 1.45);
        const desiredVx = (dx / dist) * pullSpeed;
        const desiredVy = (dy / dist) * pullSpeed;
        const steer = 1 - Math.exp(-11 * dt);
        orb.vx += (desiredVx - orb.vx) * steer;
        orb.vy += (desiredVy - orb.vy) * steer;
        orb.sprite.x += orb.vx * dt;
        orb.sprite.y += orb.vy * dt;
        orb.sprite.angle = Phaser.Math.RadToDeg(Math.atan2(orb.vy, orb.vx)) + 90;
      }

      orb.sparkTimerMs -= dtMs;
      if (orb.sparkTimerMs <= 0) {
        orb.sparkTimerMs = 55;
        this.vfx.spawnBurst(orb.sprite.x, orb.sprite.y, this.levelDef.theme.xpSparkColor, 1, 8);
      }
    }
  }

  private handleEnemyDeath(dead: Enemy): void {
    this.enemiesDefeated += 1;
    this.forgetEnemy(dead);
    dead.die();

    const bossKey = dead.bossVariant ?? 'bridge_warden';
    const bossSpec = BOSS_SPECS[bossKey];
    const isEliteArchetype = !dead.archetype.startsWith('ruin_');
    const xpGain = dead.isBoss
      ? bossSpec.xpReward
      : getEnemyXpReward(dead.enemyType, this.levelIndex, isEliteArchetype);
    const shardCount = dead.isBoss ? 18 : dead.enemyType === 'sentinel' ? 7 : 4;
    this.spawnXpCrystalBurst(dead.x, dead.y, xpGain, shardCount);

    // Balanced Health Potion drops only (replaces Shrine full-heals)
    if (dead.isBoss) {
      this.spawnPotionDrop(dead.x, dead.y - 10, 0);
    } else {
      const isHeavy = dead.enemyType === 'sentinel';
      const hpRatio = this.player.hp / Math.max(1, this.player.maxHp);
      const hpChance = (isHeavy ? 0.28 : 0.14) + (hpRatio < 0.45 ? 0.06 : 0);
      if (Math.random() < hpChance) {
        this.spawnPotionDrop(dead.x, dead.y - 8);
      }
    }

    if (dead.isBoss) {
      this.bossDefeated = true;
      this.bossEncounterState = 'defeated';
      this.levelBoss = null;
      this.bossMusicActive = false;
      this.releaseBossLockdown();
      this.bossHazards.clear();
      audioManager.setBossMode(false);

      const hasNext = this.levelIndex < LEVELS.length - 1;
      this.unlockPortal();
      if (this.portal) this.vfx.spawnBurst(this.portal.x, this.portal.y - 40, COLORS.gold, 22, 54);

      audioSystem.playChime();
      this.vfx.triggerHitstop(70);
      this.vfx.spawnShockwave(dead.x, dead.y + 20, COLORS.gold, 2.6);
      this.vfx.spawnShockwave(dead.x, dead.y + 20, 0xffffff, 1.65);
      this.vfx.spawnBurst(dead.x, dead.y - 20, COLORS.gold, 28, 64);
      this.vfx.spawnFloatingText(
        this.player.x,
        this.player.y - 68,
        bossSpec.vanquishedText,
        0xffe47a
      );
      if (!hasNext && !this.isVictory) {
        this.isVictory = true;
      }
      // Players who fell during the fight get back up where the boss died.
      if (this.player.isDead && this.bossArenaBounds) {
        this.handleRespawn({ x: this.bossArenaBounds.minX + 70, y: this.bossArenaBounds.floorY - 60 });
      }
    } else if (this.enemiesDefeated >= this.totalEnemies && this.bossDefeated && !this.isVictory) {
      this.isVictory = true;
      audioSystem.playChime();
      this.vfx.spawnBurst(this.player.x, this.player.y - 16, COLORS.gold, 26, 56);
      this.vfx.spawnFloatingText(this.player.x, this.player.y - 58, `${this.levelDef.name} CLEARED!`, 0xffe47a);
    }
  }

  private unlockPortal(): void {
    const hasNext = this.levelIndex < LEVELS.length - 1;
    this.portal?.setLocked(false, hasNext ? `ACT ${this.levelIndex + 2} PORTAL` : 'CITADEL EXIT');
  }

  private advanceToNextLevel(): void {
    audioSystem.playChime();
    if (this.levelIndex < LEVELS.length - 1) {
      multiplayerClient.goToLevel(this.levelIndex + 1);
      this.scene.restart({
        heroId: this.heroId,
        levelIndex: this.levelIndex + 1,
        carryover: this.player.getCarryoverState()
      });
    } else {
      this.isVictory = true;
    }
  }

  private handleChooseTalent(id: TalentId): void {
    this.player.chooseTalent(id);
  }

  private setupInputs(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    this.keyLeft = kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT);
    this.keyRight = kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT);
    this.keyDown = kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN);
    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keyQ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    this.keyE = kb.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.keyR = kb.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.keyF = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F);
    this.keyJ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.J);
    this.keyM = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    this.keyH = kb.addKey(Phaser.Input.Keyboard.KeyCodes.H);
    this.keyB = kb.addKey(Phaser.Input.Keyboard.KeyCodes.B);
    this.keyShift = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);
    this.key1 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE);
    this.key2 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO);
    this.key3 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.THREE);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      audioManager.unlock(this.sound);
      if (!pointer.wasTouch) virtualInput.noteMouse();
      if (pointer.leftButtonDown()) {
        this.pointerJustClicked = true;
        this.pointerAttackQueued = true;
        this.pointerAttackHeld = true;
        this.pointerAimWorldX = pointer.worldX;
      }
    });
    kb.on('keydown', () => {
      audioManager.unlock(this.sound);
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.wasTouch) virtualInput.noteMouse();
      if (pointer.leftButtonDown()) this.pointerAimWorldX = pointer.worldX;
    });
    this.input.on('pointerup', () => {
      this.pointerAttackHeld = false;
    });
  }

  /** A keyboard key or its touch / gamepad equivalent was pressed this frame. */
  private pressed(key: Phaser.Input.Keyboard.Key, button: VButton): boolean {
    // Both are read so neither is left pending for a later frame.
    const viaKey = Phaser.Input.Keyboard.JustDown(key);
    return virtualInput.justDown(button) || viaKey;
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.levelDef.worldWidth, this.levelDef.worldHeight);
    cam.roundPixels = false;
    this.camLookAheadX = 56;
    this.camScrollX = Phaser.Math.Clamp(
      this.player.x + this.camLookAheadX - GAME_WIDTH / 2,
      0,
      Math.max(0, this.levelDef.worldWidth - GAME_WIDTH)
    );
    this.camScrollY = Phaser.Math.Clamp(
      this.player.y - GAME_HEIGHT * 0.58,
      0,
      Math.max(0, this.levelDef.worldHeight - GAME_HEIGHT)
    );
    cam.setScroll(this.camScrollX, this.camScrollY);
  }

  /** In a locked boss arena the fallen wait: for the kill, or for the wipe that resets the fight. */
  private isRespawnBlocked(): boolean {
    return this.bossEncounterState === 'locked';
  }

  private handleRespawn(at: { x: number; y: number } = this.checkpoint): void {
    this.playerChillMs = 0;
    this.activeRidingPlatform = null;
    this.ridingMovingPlatform = false;
    this.wasPlayerGrounded = true;
    this.lastFallSpeedY = 0;
    this.lastComboMilestone = 0;
    this.xpPopupAccum = 0;
    this.xpPopupTimerMs = 0;
    this.xpSfxCooldownMs = 0;
    this.player.respawnAt(at.x, at.y);
    if (this.bossMusicActive && !this.bossArenaBounds && (!this.levelBoss || Math.abs(at.x - this.levelBoss.x) > 960)) {
      this.bossMusicActive = false;
      audioManager.setBossMode(false);
    }
  }

  /** The party wiped (or left): the simulation has already reset the boss, tidy up the arena here. */
  private resetBossEncounterState(): void {
    this.releaseBossLockdown();
    this.bossHazards.clear();
    this.bossEncounterState = 'idle';
    this.bossIntroShown = false;
    this.bossMusicActive = false;
    audioManager.setBossMode(false);
  }

  private handleFullRestart(): void {
    multiplayerClient.goToLevel(0);
    this.scene.restart({ levelIndex: 0, heroId: this.heroId });
  }

  private handleOpenHeroSelect(): void {
    this.scene.stop('UIScene');
    this.scene.start('CharacterSelectScene', {
      levelIndex: this.levelIndex,
      heroId: this.heroId
    });
  }

  private handleToggleMute(): void {
    audioManager.toggleMute();
    this.emitHudSnapshot(null);
  }

  private getObjectiveText(): string | null {
    if (this.bossEncounterState === 'clearing') {
      return 'CLEAR ARENA FOES TO SUMMON BOSS';
    }
    if (this.bossEncounterState === 'locked' && this.levelBoss && !this.levelBoss.isDead) {
      const bHud = this.levelBoss.getBossHudInfo();
      return bHud ? `BOSS LOCKDOWN: ${bHud.name}` : 'BOSS LOCKDOWN';
    }
    const activeAmbush = this.ambushArenas.find((a) => a.state === 'active');
    if (activeAmbush) {
      const left = this.enemies.filter((e) => e.netId.startsWith(`${activeAmbush.def.id}:`)).length;
      return `AMBUSH: ${left} FOES LEFT`;
    }
    const sealedGate = this.runeGates.find((g) => !g.unlocked);
    if (sealedGate) {
      return `SEALED ${sealedGate.label}: ${sealedGate.activatedCount}/${sealedGate.requiredSwitches} RUNES`;
    }
    if (this.bossDefeated && this.portal && !this.isVictory) {
      return 'PORTAL UNLOCKED - HEAD RIGHT!';
    }
    return null;
  }

  public override update(time: number, delta: number): void {
    const dtMs = Math.min(delta, 40);
    this.elapsedLevelMs += dtMs;

    // The party moves between Acts together: follow the room when someone took the portal.
    const roomLevel = multiplayerClient.getRoomLevelIndex();
    if (roomLevel !== null && roomLevel !== this.levelIndex && roomLevel < LEVELS.length) {
      this.scene.restart({
        heroId: this.heroId,
        levelIndex: roomLevel,
        carryover: this.player.getCarryoverState()
      });
      return;
    }

    // Going online or offline moves the enemy simulation: rebuild the Act against the new one.
    if (multiplayerClient.isOnline() !== this.sim.remote) {
      this.scene.restart({
        heroId: this.heroId,
        levelIndex: this.levelIndex,
        carryover: this.player.getCarryoverState(),
        spawnAt: this.checkpoint
      });
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyM)) {
      audioManager.toggleMute();
      this.emitHudSnapshot(null);
    }

    if (this.pressed(this.keyH, 'menu')) {
      this.handleOpenHeroSelect();
      return;
    }

    // Debug key [B] (dev server or ?debug only): warp straight to the Act's Boss Arena.
    if (DEBUG_KEYS && Phaser.Input.Keyboard.JustDown(this.keyB) && this.levelBoss && !this.levelBoss.isDead && this.levelBoss.active) {
      this.activeRidingPlatform = null;
      this.ridingMovingPlatform = false;
      const arena = this.bossArenaBounds;
      const targetX = arena ? arena.triggerX - 90 : Math.max(80, this.levelBoss.x - 360);
      const floor = arena ? arena.floorY : this.getFloorTopAt(targetX, this.levelBoss.y + 120) ?? this.levelBoss.y;
      this.player.setPosition(targetX, floor - 60);
      (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      this.player.snapAboveSolidFloor();
      this.vfx.spawnFloatingText(this.player.x, this.player.y - 60, 'WARPED TO BOSS!', 0xffe066);
      audioSystem.playEvade();
    }

    const pendingTier = this.player.getPendingTalentTier();
    if (pendingTier) {
      if (this.pressed(this.key1, 'talent1') && pendingTier.options[0]) {
        this.player.chooseTalent(pendingTier.options[0].id);
      } else if (this.pressed(this.key2, 'talent2') && pendingTier.options[1]) {
        this.player.chooseTalent(pendingTier.options[1].id);
      } else if (this.pressed(this.key3, 'talent3') && pendingTier.options[2]) {
        this.player.chooseTalent(pendingTier.options[2].id);
      }
    }

    // Smooth 2D Camera tracking (X and Y) — frozen on the locked Boss Arena during boss fights
    const dtSec = dtMs / 1000;
    let targetScrollX: number;
    let targetScrollY: number;
    if (this.bossEncounterState === 'locked' && this.bossArenaBounds) {
      const a = this.bossArenaBounds;
      targetScrollX = Phaser.Math.Clamp(
        (a.minX + a.maxX - GAME_WIDTH) * 0.5,
        0,
        Math.max(0, this.levelDef.worldWidth - GAME_WIDTH)
      );
      targetScrollY = Phaser.Math.Clamp(
        a.floorY - GAME_HEIGHT * 0.8,
        0,
        Math.max(0, this.levelDef.worldHeight - GAME_HEIGHT)
      );
      // Once snapped within 2px, hold completely motionless
      if (Math.abs(targetScrollX - this.camScrollX) < 2) this.camScrollX = targetScrollX;
      else this.camScrollX += (targetScrollX - this.camScrollX) * (1 - Math.exp(-8 * dtSec));
      if (Math.abs(targetScrollY - this.camScrollY) < 2) this.camScrollY = targetScrollY;
      else this.camScrollY += (targetScrollY - this.camScrollY) * (1 - Math.exp(-8 * dtSec));
    } else {
      const desiredLookAhead = this.player.facingRight ? 62 : -62;
      this.camLookAheadX += (desiredLookAhead - this.camLookAheadX) * (1 - Math.exp(-5.5 * dtSec));
      targetScrollX = Phaser.Math.Clamp(
        this.player.x + this.camLookAheadX - GAME_WIDTH / 2,
        0,
        Math.max(0, this.levelDef.worldWidth - GAME_WIDTH)
      );
      targetScrollY = Phaser.Math.Clamp(
        this.player.y - GAME_HEIGHT * 0.58,
        0,
        Math.max(0, this.levelDef.worldHeight - GAME_HEIGHT)
      );
      this.camScrollX += (targetScrollX - this.camScrollX) * (1 - Math.exp(-10 * dtSec));
      this.camScrollY += (targetScrollY - this.camScrollY) * (1 - Math.exp(-8.5 * dtSec));
    }
    this.cameras.main.setScroll(this.camScrollX, this.camScrollY);
    this.bgPanorama.tilePositionX = this.camScrollX * 0.14;
    this.bgPanorama.tilePositionY = 0;

    for (const sp of this.spores) {
      sp.y -= dtSec * 9;
      sp.x += Math.sin(time * 0.0015 + sp.y * 0.08) * dtSec * 7;
      if (sp.y < 30) sp.y = this.levelDef.worldHeight - 40;
    }

    for (const tf of this.torchFlames) {
      const flick = Math.sin(this.elapsedLevelMs * 0.011 + tf.phase);
      tf.glow.setAlpha(0.14 + (0.5 + 0.5 * flick) * 0.14);
      tf.glow.setScale(0.92 + (0.5 + 0.5 * flick) * 0.2);
    }

    for (const rt of this.runeTrails) {
      for (let i = 0; i < rt.dots.length; i++) {
        const wave = 0.5 + 0.5 * Math.sin(this.elapsedLevelMs * 0.006 - i * 0.95 + rt.phase);
        rt.dots[i].setAlpha(0.28 + wave * 0.72);
        rt.dots[i].setScale(0.85 + wave * 0.55);
      }
    }

    if (this.vfx.update(dtMs)) {
      this.pointerAttackQueued = false;
      this.pointerJustClicked = false;
      return;
    }

    if (this.player.isDead) {
      if (this.pressed(this.keySpace, 'jump') && !this.isRespawnBlocked()) this.handleRespawn();
      this.stepWorld(dtMs, time);
      this.syncCoop(time);
      this.emitHudSnapshot(null);
      return;
    }

    if (this.isVictory && this.pressed(this.keySpace, 'jump')) {
      if (this.levelIndex < LEVELS.length - 1) {
        this.advanceToNextLevel();
      } else {
        this.handleFullRestart();
      }
      return;
    }

    // Mouse players aim with the cursor. Touch and gamepad aim where the hero faces, or with the right stick.
    const stick = virtualInput.aim;
    // A click or a tap on the playfield aims at that point.
    const pointerAiming = this.pointerAttackQueued || this.pointerAttackHeld;
    const mouseAim = virtualInput.device === 'mouse' || pointerAiming;
    const facing = this.player.facingRight ? 1 : -1;
    const cursorWorldX = mouseAim
      ? this.input.activePointer.worldX
      : this.player.x + (stick ? stick.x * 220 : facing * 160);
    const cursorWorldY = mouseAim ? this.input.activePointer.worldY : this.player.y + (stick ? stick.y * 220 : 0);

    const jumpJustReleased = Phaser.Input.Keyboard.JustUp(this.keySpace);
    const input: PlayerInputState = {
      left: this.keyA.isDown || this.keyLeft.isDown || virtualInput.isDown('left'),
      right: this.keyD.isDown || this.keyRight.isDown || virtualInput.isDown('right'),
      down: this.keyS.isDown || this.keyDown.isDown || virtualInput.isDown('down'),
      jumpPressed: this.keySpace.isDown || virtualInput.isDown('jump'),
      jumpJustPressed: this.pressed(this.keySpace, 'jump'),
      jumpJustReleased: virtualInput.justUp('jump') || jumpJustReleased,
      attackJustPressed: this.pressed(this.keyJ, 'attack') || this.pointerAttackQueued,
      attackHeld: this.pointerAttackHeld || this.keyJ.isDown || virtualInput.isDown('attack'),
      aimWorldX: pointerAiming ? this.pointerAimWorldX : stick ? cursorWorldX : null,
      cursorWorldX,
      cursorWorldY,
      pointerJustClicked: this.pointerJustClicked,
      qJustPressed: this.pressed(this.keyQ, 'q'),
      wJustPressed: this.pressed(this.keyW, 'w'),
      eJustPressed: this.pressed(this.keyE, 'e'),
      rJustPressed: this.pressed(this.keyR, 'r'),
      shiftJustPressed: this.pressed(this.keyShift, 'shift')
    };
    this.pointerAttackQueued = false;
    this.pointerJustClicked = false;

    const pBody = this.player.body as Phaser.Physics.Arcade.Body;
    this.lastPlayerVelX = pBody.velocity.x;
    this.advanceMovingPlatforms();
    this.player.updateHero(dtMs, input);

    if (
      this.activeRidingPlatform &&
      (pBody.velocity.y < -20 || this.player.isDropThroughActive() || !pBody.allowGravity || this.player.isDead)
    ) {
      this.activeRidingPlatform = null;
      this.ridingMovingPlatform = false;
    } else if (this.activeRidingPlatform) {
      pBody.velocity.y = 0;
      pBody.blocked.down = true;
      pBody.touching.down = true;
    }

    // Celeste / Hollow Knight feel: subtle apex hang-time, crisp air-turn boost & fast-fall
    const onGroundNow = pBody.blocked.down || this.ridingMovingPlatform;
    if (!onGroundNow && pBody.allowGravity && Math.abs(pBody.velocity.y) < 88 && !this.player.isDropThroughActive()) {
      pBody.setVelocityY(pBody.velocity.y - 240 * dtSec);
    }
    if (!onGroundNow && pBody.allowGravity) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (moveDir !== 0 && Math.sign(pBody.velocity.x) !== moveDir && Math.abs(pBody.velocity.x) > 40) {
        pBody.setVelocityX(pBody.velocity.x + moveDir * 620 * dtSec);
      }
      if (input.down && pBody.velocity.y > 40) {
        pBody.setVelocityY(Math.min(780, pBody.velocity.y + 520 * dtSec));
      }
    }

    // Tactile landing dust puff + heavy-drop micro shockwave + soft landing audio
    if (!this.wasPlayerGrounded && onGroundNow && this.lastFallSpeedY > 210) {
      const isHeavy = this.lastFallSpeedY > 420;
      this.vfx.spawnBurst(this.player.x, pBody.bottom - 2, 0xc8d8e8, isHeavy ? 8 : 5, 18);
      if (isHeavy) {
        this.vfx.spawnShockwave(this.player.x, pBody.bottom - 2, 0xc8d8e8, 0.55);
      }
      if (this.lastFallSpeedY > 280) {
        audioSystem.playLand(isHeavy);
      }
    } else if (this.wasPlayerGrounded && !onGroundNow) {
      // Celeste / Hollow Knight feel: crisp takeoff & drop-through dust puffs
      if (pBody.velocity.y < -120) {
        this.vfx.spawnBurst(this.player.x, pBody.bottom - 2, 0xd8e8f8, 5, 16);
      } else if (this.player.isDropThroughActive()) {
        this.vfx.spawnBurst(this.player.x, pBody.bottom - 2, 0xa8c0d8, 4, 12);
      }
    }
    this.wasPlayerGrounded = onGroundNow;
    this.lastFallSpeedY = onGroundNow ? 0 : Math.max(this.lastFallSpeedY, pBody.velocity.y);

    // Dead Cells / HotS Momentum Milestone: every 10-hit combo shaves 1.5s off all cooldowns
    const combo = this.player.getComboCount();
    if (combo === 0) {
      this.lastComboMilestone = 0;
    } else {
      const milestone = Math.floor(combo / 10);
      if (milestone > this.lastComboMilestone) {
        this.lastComboMilestone = milestone;
        this.player.reduceAllCooldowns(1500);
        audioSystem.playChime();
        this.vfx.spawnBurst(this.player.x, this.player.y - 12, COLORS.gold, 14, 34);
        this.vfx.spawnFloatingText(this.player.x, this.player.y - 60, 'MOMENTUM! -1.5S CD', 0xffe47a);
      }
    }

    if (this.playerChillMs > 0) {
      this.playerChillMs = Math.max(0, this.playerChillMs - dtMs);
      pBody.setVelocityX(pBody.velocity.x * 0.74);
    }

    this.updateCrumblePlatforms(dtMs);
    this.updateHazards(dtMs);
    if (!this.ridingMovingPlatform) {
      this.player.snapAboveSolidFloor();
    }

    this.updateXpCrystals(dtMs);
    this.updatePickups(dtMs);
    this.updateGroundShockwaves(dtMs);
    this.updateFallingIcicles(dtMs);
    this.updateLavaPools(dtMs);
    this.updateExplosiveRings(dtMs);
    this.updateCrystalCaches();
    this.syncCoop(time);

    if (pBody.bottom > this.levelDef.pitDeathY || this.player.y > this.levelDef.pitDeathY) {
      this.activeRidingPlatform = null;
      this.ridingMovingPlatform = false;
      this.player.takeDamage(Math.round(20 * Math.min(2.0, this.levelDef.difficultyMult)), this.player.x, 'hazard');
      if (!this.player.isDead) {
        const activeAmbush = this.ambushArenas.find((a) => a.state === 'active');
        const safeX =
          activeAmbush && this.checkpoint.x < activeAmbush.def.minX
            ? activeAmbush.def.minX + 60
            : this.checkpoint.x;
        const safeY =
          activeAmbush && this.checkpoint.x < activeAmbush.def.minX
            ? activeAmbush.def.floorY - 60
            : this.checkpoint.y;
        this.player.setPosition(safeX, safeY);
        pBody.setVelocity(0, 0);
        this.player.snapAboveSolidFloor();
        this.vfx.spawnBurst(this.player.x, this.player.y, COLORS.felGreen, 14, 28);
      }
    }

    this.stepWorld(dtMs, time);

    // Touching an enemy hurts. Judged here, against what this player sees.
    const frozenOutside = this.bossEncounterState === 'locked';
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.isDead || enemy.isStunned() || enemy.isBossDormant()) continue;
      if (frozenOutside && !enemy.isBoss && !enemy.isMinion) continue;
      if (
        !this.player.isDead &&
        !this.player.isPhasingThroughEnemies() &&
        Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y) <
          (enemy.isBoss ? 82 : enemy.enemyType === 'sentinel' ? 36 : 26)
      ) {
        this.player.takeDamage(Math.round(enemy.stats.damage * 0.75), enemy.x, 'melee');
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.lifeMs -= dtMs;
      if (!proj.sprite.active || proj.lifeMs <= 0) {
        if (proj.sprite.active) proj.sprite.destroy();
        this.projectiles.splice(i, 1);
        continue;
      }
      if (
        !this.player.isDead &&
        !this.player.isPhasingThroughEnemies() &&
        Phaser.Math.Distance.Between(proj.sprite.x, proj.sprite.y, this.player.x, this.player.y) < 24
      ) {
        this.player.takeDamage(proj.damage, proj.sprite.x, 'projectile');
        this.vfx.spawnBurst(proj.sprite.x, proj.sprite.y, this.levelIndex === 3 ? COLORS.amber : COLORS.violet, 8, 22);
        proj.sprite.destroy();
        this.projectiles.splice(i, 1);
      }
    }

    const interactPressed = this.pressed(this.keyF, 'interact');
    let activeHint: string | null = null;
    if (this.player.getHuntTargetingMs() > 0) {
      activeHint = 'NOWHERE TO HIDE: CLICK AN ENEMY OR WAIT FOR CLOSEST';
    } else {
      for (const sw of this.runeSwitches) {
        if (!sw.activated && Phaser.Math.Distance.Between(this.player.x, this.player.y, sw.sprite.x, sw.sprite.y - 22) <= 58) {
          activeHint = '[F] ACTIVATE RUNE SWITCH';
          if (interactPressed) {
            this.sim.send({ t: 'switch', id: sw.id });
          }
          break;
        }
      }

      if (!activeHint) {
        for (const shrine of this.shrines) {
          if (shrine.isInRange(this.player)) {
            activeHint = '[F] ACTIVATE CHECKPOINT SHRINE';
            if (interactPressed) {
              shrine.interact(this.player, (cx, cy) => {
                this.checkpoint = { x: cx, y: cy };
              });
            }
            break;
          }
        }
      }

      if (!activeHint && this.portal && this.portal.isInRange(this.player)) {
        if (!this.bossDefeated) {
          activeHint = 'PORTAL SEALED - DEFEAT THE LEVEL BOSS';
        } else {
          const hasNext = this.levelIndex < LEVELS.length - 1;
          const nextName = hasNext ? LEVELS[this.levelIndex + 1].name : '';
          activeHint = hasNext ? `[F] ENTER ACT ${this.levelIndex + 2}: ${nextName}` : '[F] COMPLETE THE CITADEL';
          if (interactPressed) {
            this.advanceToNextLevel();
            return;
          }
        }
      }
    }

    // Acts without a sealed arena: fade the boss theme in and out by distance.
    if (this.levelBoss && this.levelBoss.active && !this.levelBoss.isDead && !this.bossArenaBounds) {
      const bossDist = Math.abs(this.player.x - this.levelBoss.x);
      if (!this.bossMusicActive && bossDist <= 820) {
        this.bossMusicActive = true;
        audioManager.setBossMode(true);
      } else if (this.bossMusicActive && bossDist > 1060) {
        this.bossMusicActive = false;
        audioManager.setBossMode(false);
      }
    }

    this.emitHudSnapshot(activeHint);
  }

  /** Seals the arena on this client and pulls the local hero inside if they were left out. */
  private startBossLockdown(arena: { minX: number; maxX: number; floorY: number }, announce: boolean): void {
    if (this.bossEncounterState === 'locked') return;
    this.bossEncounterState = 'locked';
    const wallH = 540;
    const wallCy = arena.floorY - wallH * 0.5;

    this.bossLeftWall = this.add.rectangle(arena.minX, wallCy, 24, wallH, 0x000000, 0);
    this.physics.add.existing(this.bossLeftWall, true);
    this.physics.add.collider(this.player, this.bossLeftWall);

    this.bossRightWall = this.add.rectangle(arena.maxX, wallCy, 24, wallH, 0x000000, 0);
    this.physics.add.existing(this.bossRightWall, true);
    this.physics.add.collider(this.player, this.bossRightWall);

    const buildGateColumn = (x: number, outList: Phaser.GameObjects.Image[]) => {
      const segH = 128;
      const count = Math.ceil(wallH / segH);
      for (let i = 0; i < count; i++) {
        const img = this.add
          .image(x, arena.floorY - segH * 0.5 - i * segH, 'env_rune_gate')
          .setDisplaySize(26, segH)
          .setTint(this.levelDef.theme.xpSparkColor)
          .setAlpha(0.92)
          .setDepth(28);
        outList.push(img);
      }
    };
    buildGateColumn(arena.minX, this.bossLeftVis);
    buildGateColumn(arena.maxX, this.bossRightVis);

    if (!this.player.isDead && (this.player.x < arena.minX + 36 || this.player.x > arena.maxX - 36)) {
      const wasFar = this.player.x < arena.minX - 60;
      this.activeRidingPlatform = null;
      this.ridingMovingPlatform = false;
      this.player.setPosition(arena.minX + 70, arena.floorY - 60);
      (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      this.player.snapAboveSolidFloor();
      if (wasFar) this.vfx.spawnFloatingText(this.player.x, this.player.y - 60, 'SUMMONED TO THE BOSS!', 0xffe066);
    }

    const boss = this.levelBoss;
    if (boss && announce && !this.bossIntroShown) {
      this.bossIntroShown = true;
      const spec = BOSS_SPECS[boss.bossVariant ?? 'bridge_warden'];
      this.vfx.spawnBurst(boss.x, boss.y - 30, spec.accentColor, 26, 62);
      audioSystem.playShadowForm();
      this.vfx.spawnFloatingText((arena.minX + arena.maxX) * 0.5, arena.floorY - 190, `BOSS: ${spec.name}`, spec.accentColor);
    }

    this.bossMusicActive = true;
    audioManager.setBossMode(true);
  }

  private releaseBossLockdown(): void {
    this.bossLeftWall?.destroy();
    this.bossRightWall?.destroy();
    this.bossLeftWall = null;
    this.bossRightWall = null;
    for (const img of this.bossLeftVis) img.destroy();
    for (const img of this.bossRightVis) img.destroy();
    this.bossLeftVis = [];
    this.bossRightVis = [];
  }

  private emitHudSnapshot(interactHint: string | null): void {
    const bossHud =
      this.levelBoss &&
      this.levelBoss.active &&
      !this.levelBoss.isDead &&
      !this.levelBoss.isBossDormant() &&
      (this.bossEncounterState === 'locked' || Math.abs(this.player.x - this.levelBoss.x) <= 920)
        ? this.levelBoss.getBossHudInfo()
        : null;

    const buffs = this.player.getStatusBuffs();
    if (this.playerChillMs > 0) buffs.push('CHILLED');

    const snapshot: HudSnapshot = {
      heroId: this.player.heroId,
      heroName: this.player.heroName,
      portraitKey: this.player.getPortraitKey(),
      statusBuffs: buffs,
      heroResource: this.player.getHeroResourceHud(),
      levelIndex: this.levelIndex,
      levelName: this.levelDef.name,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      level: this.player.level,
      xp: this.player.xp,
      xpToNext: this.player.getXpToNextLevel(),
      ultimateChoice: this.player.ultimateChoice,
      pendingTalentTier: this.player.getPendingTalentTier(),
      selectedTalents: Array.from(this.player.selectedTalents),
      demonFormActive: this.player.isDemonFormActive(),
      demonRemainingMs: this.player.getDemonFormRemainingMs(),
      demonDurationMs: this.player.getDemonDurationMs(),
      evasionActive: this.player.isEvasionActive(),
      evasionRemainingMs: this.player.getEvasionRemainingMs(),
      sweepBuffRemainingMs: this.player.getSweepBuffRemainingMs(),
      immolationRemainingMs: this.player.getImmolationRemainingMs(),
      huntTargetingMs: this.player.getHuntTargetingMs(),
      comboCount: this.player.getComboCount(),
      comboTimerRatio: this.player.getComboTimerRatio(),
      bossHud,
      bossDefeated: this.bossDefeated,
      abilities: this.player.getAbilityStates(),
      coopLabel: multiplayerClient.getHudLabel(),
      respawnBlocked:
        this.player.isDead && this.isRespawnBlocked() && multiplayerClient.getRemotePlayers().some((p) => !p.dead),
      enemiesDefeated: this.enemiesDefeated,
      totalEnemies: this.totalEnemies,
      interactHint,
      objectiveText: this.getObjectiveText(),
      muted: audioManager.isMuted(),
      isDead: this.player.isDead,
      isVictory: this.isVictory,
      hasNextLevel: this.levelIndex < LEVELS.length - 1
    };
    this.game.events.emit('hud:update', snapshot);
  }

  private stepWorld(dtMs: number, nowMs: number): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    this.sim.update(dtMs, {
      x: this.player.x,
      y: this.player.y,
      vx: body.velocity.x,
      vy: body.velocity.y,
      facingRight: this.player.facingRight,
      dead: this.player.isDead,
      phasing: this.player.isPhasingThroughEnemies()
    });
    for (const enemy of this.enemies) enemy.updateView(dtMs, nowMs, this.sim.remote);
    this.bossHazards.update(dtMs);
  }

  private syncCoop(nowMs: number): void {
    if (!multiplayerClient.isEnabled()) {
      this.remotePlayers.clear();
      return;
    }

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const sent = multiplayerClient.broadcastState(
      {
        heroId: this.player.heroId,
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        vx: Math.round(body.velocity.x),
        vy: Math.round(body.velocity.y),
        flip: this.player.flipX,
        facingRight: this.player.facingRight,
        phasing: this.player.isPhasingThroughEnemies(),
        tex: this.player.texture.key,
        frame: Number(this.player.frame.name) || 0,
        hp: Math.ceil(this.player.hp),
        maxHp: this.player.maxHp,
        dead: this.player.isDead
      },
      nowMs,
      this.pendingFx
    );
    if (sent) this.pendingFx = [];

    this.remotePlayers.update(multiplayerClient.getRemotePlayers());
  }

  private onSimSnapshot(snaps: EnemySnap[]): void {
    for (const snap of snaps) this.enemyById.get(snap[0])?.applySnapshot(snap);
  }

  private onSimEvent(event: SimEvent): void {
    // Effects decided on the server must not freeze this client's frame.
    if (this.sim.remote) this.vfx.withoutHitstop(() => this.applySimEvent(event));
    else this.applySimEvent(event);
  }

  private applySimEvent(event: SimEvent): void {
    switch (event.t) {
      case 'spawn': {
        if (this.enemyById.has(event.def.id)) break;
        const enemy = this.spawnEnemyView(event.def);
        this.vfx.spawnBurst(enemy.x, enemy.y, COLORS.crimson, 14, 34);
        if (event.def.minion) this.totalEnemies += 1;
        break;
      }
      case 'edead': {
        const enemy = this.enemyById.get(event.id);
        if (enemy) this.handleEnemyDeath(enemy);
        break;
      }
      case 'egone': {
        const enemy = this.enemyById.get(event.id);
        if (!enemy) break;
        this.forgetEnemy(enemy);
        enemy.removeSilently();
        if (enemy.isMinion) this.totalEnemies -= 1;
        break;
      }
      case 'ehit':
        if (event.by !== this.sim.localId) this.enemyById.get(event.id)?.showRemoteHit(event.dmg, event.crit);
        break;
      case 'phit':
        if (event.to === this.sim.localId && !this.player.isDead) {
          const landed = this.player.takeDamage(event.dmg, event.x, event.k);
          if (landed && event.chill) this.applyPlayerChill(event.chill);
        }
        break;
      case 'pchill':
        if (event.to === this.sim.localId) this.applyPlayerChill(event.ms);
        break;
      case 'proj':
        this.spawnEnemyProjectile(event.x, event.y, event.vx, event.vy, event.dmg);
        break;
      case 'shock':
        this.spawnGroundShockwave(event.x, event.gy, event.dir, event.spd, event.dmg, event.color);
        break;
      case 'icicle':
        this.spawnFallingIcicle(event.x, event.top, event.gy, event.dmg);
        break;
      case 'lava':
        this.spawnLavaPool(event.x, event.gy, event.dmg, event.ms);
        break;
      case 'ring':
        this.spawnExplosiveRing(event.x, event.y, event.r, event.dmg);
        break;
      case 'haz':
        this.bossHazards.spawn(event.h);
        break;
      case 'tether':
        this.bossHazards.setTether(event.id, event.to);
        break;
      case 'tribute':
        this.bossHazards.setTribute(event.on, event.x, event.gy);
        break;
      case 'beam': {
        const line = this.add.graphics().setDepth(48);
        line.lineStyle(3, event.color, 0.9);
        line.lineBetween(event.x1, event.y1, event.x2, event.y2);
        this.tweens.add({ targets: line, alpha: 0, duration: 320, onComplete: () => line.destroy() });
        break;
      }
      case 'fx':
        replayFx(this.vfx, [event.c]);
        break;
      case 'sfx':
        if (SIM_SFX.has(event.n)) {
          (audioSystem[event.n as keyof typeof audioSystem] as (...args: unknown[]) => unknown)(...event.a);
        }
        break;
      case 'ambush':
        this.setAmbushState(event.id, event.s, true);
        break;
      case 'switch':
        this.applyRuneSwitch(event.id, true);
        break;
      case 'boss':
        this.setBossEncounterState(event.s, true);
        break;
    }
  }

  private setBossEncounterState(state: BossEncounterState, announce: boolean): void {
    const arena = this.bossArenaBounds;
    if (state === 'locked') {
      if (arena && this.levelBoss) this.startBossLockdown(arena, announce);
    } else if (state === 'clearing') {
      this.bossEncounterState = 'clearing';
      if (announce) this.vfx.spawnFloatingText(this.player.x, this.player.y - 72, 'CLEAR REMAINING FOES!', 0xffe066);
    } else if (state === 'idle') {
      if (this.bossEncounterState !== 'idle') this.resetBossEncounterState();
    }
    // 'defeated' needs nothing here: the boss's own death event unlocks the portal.
  }

  /** The state of a world this client did not watch from the start (late join, reconnect, new Act). */
  private onSimFull(state: SimFullState): void {
    const alive = new Set(state.alive);
    for (const enemy of this.enemies.slice()) {
      if (alive.has(enemy.netId)) continue;
      this.forgetEnemy(enemy);
      enemy.removeSilently();
      if (enemy === this.levelBoss) {
        this.levelBoss = null;
        this.bossDefeated = true;
        this.bossEncounterState = 'defeated';
        this.unlockPortal();
      }
    }
    for (const def of state.dyn) {
      if (this.enemyById.has(def.id)) continue;
      this.spawnEnemyView(def);
      if (def.minion) this.totalEnemies += 1;
    }
    this.onSimSnapshot(state.snaps);

    for (const id of state.switches) this.applyRuneSwitch(id, false);
    for (const [id, ambushState] of Object.entries(state.ambush)) this.setAmbushState(id, ambushState, false);
    if (!this.bossDefeated) this.setBossEncounterState(state.boss, false);

    const spawnedSoFar =
      this.levelDef.enemies.length +
      this.ambushArenas.reduce((acc, ar) => acc + (ar.state === 'waiting' ? 0 : ar.def.waves.length), 0);
    this.enemiesDefeated = Math.max(0, spawnedSoFar - this.enemies.filter((e) => !e.isMinion).length);
  }
}
