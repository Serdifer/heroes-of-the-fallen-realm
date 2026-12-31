import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/gameConfig';
import { LEVELS } from '../config/levels';
import {
  generateRoomCode,
  multiplayerClient,
  normalizeRoomCode,
  readRoomCodeFromUrl,
  writeRoomCodeToUrl
} from '../net/MultiplayerClient';
import { virtualInput } from '../input/VirtualInput';
import { audioSystem } from '../systems/AudioSystem';
import { musicSystem } from '../systems/MusicSystem';
import type { HeroId } from '../types/game';

interface HeroCardSpec {
  heroId: HeroId;
  shortTitle: string;
  role: string;
  accent: number;
  textureKey: string;
  animKey: string;
  passiveLine: string;
  kitLine: string;
}

interface SelectCardUI {
  spec: HeroCardSpec;
  bg: Phaser.GameObjects.Rectangle;
  badge: Phaser.GameObjects.Rectangle;
  badgeText: Phaser.GameObjects.BitmapText;
  sprite: Phaser.GameObjects.Sprite;
}

const HERO_CARDS: HeroCardSpec[] = [
  {
    heroId: 'shadow_hunter',
    shortTitle: 'SHADOW HUNTER',
    role: 'MELEE ASSASSIN',
    accent: 0x62ff9e,
    textureKey: 'shadow_hunter',
    animKey: 'sh_idle',
    passiveLine: "PASSIVE: BETRAYER'S THIRST (LIFESTEAL + CDR)",
    kitLine: 'Q DIVE  |  W SLASH  |  E EVADE  |  R DEMON / HUNT'
  },
  {
    heroId: 'frost_sorceress',
    shortTitle: 'FROST SORCERESS',
    role: 'CRYOMANCER MAGE',
    accent: 0x6ceeff,
    textureKey: 'frost_sorceress',
    animKey: 'fs_idle',
    passiveLine: 'PASSIVE: FROSTBITE (+40% DMG VS CHILLED)',
    kitLine: 'Q BOLT  |  W BLIZZARD  |  E CONE  |  R ELEM / RING  |  SHFT'
  },
  {
    heroId: 'stone_guardian',
    shortTitle: 'STONE GUARDIAN',
    role: 'FRONTLINE TANK',
    accent: 0xffb84d,
    textureKey: 'stone_guardian',
    animKey: 'sg_idle',
    passiveLine: 'PASSIVE: SECOND WIND (OUT-OF-COMBAT HP REGEN)',
    kitLine: 'Q BOLT  |  W CLAP  |  E TOSS  |  R AVATAR / HAYMAKER  |  SHFT'
  },
  {
    heroId: 'demon_archer',
    shortTitle: 'DEMON ARCHER',
    role: 'AGILE MARKSMAN',
    accent: 0xd966ff,
    textureKey: 'demon_archer',
    animKey: 'da_idle',
    passiveLine: 'PASSIVE: HATRED (UP TO 10 DMG & SPEED STACKS)',
    kitLine: 'Q ARROW  |  W MULTI  |  E VAULT  |  R STRAFE / RAIN  |  SHFT'
  },
  {
    heroId: 'tactical_ranger',
    shortTitle: 'TACTICAL RANGER',
    role: 'RANGED FIGHTER',
    accent: 0xff8c42,
    textureKey: 'tactical_ranger',
    animKey: 'tr_idle',
    passiveLine: "PASSIVE: GIVE 'EM SOME PEPPER (4TH SHOT SPLASH)",
    kitLine: 'Q ROUND  |  W INSPIRE  |  E STIM  |  R HYPERION / BANSHEE  |  SHFT'
  }
];

const ACT_PILLS: Array<{ index: number; label: string; stroke: number; activeFill: number }> = [
  { index: 0, label: 'ACT I: RUIN BRIDGE', stroke: 0x62d6ff, activeFill: 0x183c63 },
  { index: 1, label: 'ACT II: OBSIDIAN', stroke: 0xc77dff, activeFill: 0x361c47 },
  { index: 2, label: 'ACT III: FROZEN SPIRE', stroke: 0x70ecff, activeFill: 0x143e59 },
  { index: 3, label: 'ACT IV: BEHEMOTH', stroke: 0xff784f, activeFill: 0x4d1d18 },
  { index: 4, label: 'ACT V: GRAVE KEEPER', stroke: 0x45e8c8, activeFill: 0x14453d },
  { index: 5, label: 'ACT VI: RAVEN LORD', stroke: 0xb47dff, activeFill: 0x30174a }
];

export class CharacterSelectScene extends Phaser.Scene {
  private selectedHero: HeroId = 'shadow_hunter';
  private selectedLevelIndex = 0;
  private coopEnabled = false;
  private roomCode = '';

  private cards: SelectCardUI[] = [];
  private stagePills: Array<{ index: number; stroke: number; activeFill: number; bg: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.BitmapText }> = [];
  private infoTitle!: Phaser.GameObjects.BitmapText;
  private infoPassive!: Phaser.GameObjects.BitmapText;
  private infoKit!: Phaser.GameObjects.BitmapText;
  private coopBtnBg!: Phaser.GameObjects.Rectangle;
  private coopBtnLabel!: Phaser.GameObjects.BitmapText;
  private bgPanorama!: Phaser.GameObjects.TileSprite;

  constructor() {
    super('CharacterSelectScene');
  }

  public init(data?: { levelIndex?: number; heroId?: HeroId }): void {
    this.selectedLevelIndex = Phaser.Math.Clamp(data?.levelIndex ?? 0, 0, LEVELS.length - 1);
    const incoming = data?.heroId;
    if (incoming && HERO_CARDS.some((c) => c.heroId === incoming)) {
      this.selectedHero = incoming;
    } else {
      this.selectedHero = 'shadow_hunter';
    }
    // An invite link (?room=CODE) opens with co-op already switched on for that room.
    const invited = readRoomCodeFromUrl();
    this.roomCode = invited ?? multiplayerClient.getRoomCode();
    this.coopEnabled = multiplayerClient.isEnabled() || invited !== null;
  }

  public create(): void {
    this.cards = [];
    this.stagePills = [];

    this.bgPanorama = this.add
      .tileSprite(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, LEVELS[this.selectedLevelIndex].theme.bgKey)
      .setDepth(0);
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x071022, 0.56).setDepth(1);

    const floorY = 474;
    for (const bx of [0, 124, 248, 260, 646, 770, 894]) {
      this.add.image(bx, floorY - 17, 'env_moss_wall').setOrigin(0, 0).setDepth(4);
    }
    this.add.image(372, floorY - 8, 'env_bridge_arch').setOrigin(0, 0).setDepth(5);
    const deepH = GAME_HEIGHT - (floorY + 54);
    this.add.tileSprite(GAME_WIDTH / 2, floorY + 54 + deepH / 2, GAME_WIDTH, deepH, 'tile_stone_deep').setDepth(3);

    // Header
    this.add
      .bitmapText(GAME_WIDTH / 2, 36, 'pixel_font', 'SELECT YOUR HERO')
      .setOrigin(0.5)
      .setScale(2.0)
      .setTint(0xd4ecff)
      .setDepth(20);
    this.add
      .bitmapText(GAME_WIDTH / 2, 66, 'pixel_font', 'KEYS 1-5 OR ARROWS TO CHOOSE  -  ENTER TO BEGIN')
      .setOrigin(0.5)
      .setScale(1.05)
      .setTint(0x9cb8d4)
      .setDepth(20);

    // 5 Hero Cards across 1024px (width: 186, gap: 12 -> centers 116, 314, 512, 710, 908)
    const centers = [116, 314, 512, 710, 908];
    HERO_CARDS.forEach((spec, i) => {
      this.buildHeroCard(centers[i], 216, spec, i + 1);
    });

    // Selected hero passive & kit description bar
    this.add
      .rectangle(GAME_WIDTH / 2, 378, 978, 52, 0x0b1526, 0.9)
      .setStrokeStyle(1.5, 0x4b6a8e, 0.9)
      .setDepth(16);
    this.infoTitle = this.add
      .bitmapText(GAME_WIDTH / 2, 364, 'pixel_font', '')
      .setOrigin(0.5)
      .setScale(1.1)
      .setTint(0xffffff)
      .setDepth(18);
    this.infoPassive = this.add
      .bitmapText(GAME_WIDTH / 2, 380, 'pixel_font', '')
      .setOrigin(0.5)
      .setScale(0.95)
      .setTint(0xbde4ff)
      .setDepth(18);
    this.infoKit = this.add
      .bitmapText(GAME_WIDTH / 2, 396, 'pixel_font', '')
      .setOrigin(0.5)
      .setScale(0.95)
      .setTint(0x88b8e6)
      .setDepth(18);

    // 6 Act Selector Pills (compact 2x3 grid)
    const colXs = [232, 512, 792];
    const rowYs = [428, 458];
    ACT_PILLS.forEach((pill, i) => {
      const cx = colXs[i % 3];
      const cy = rowYs[Math.floor(i / 3)];
      this.buildStagePill(cx, cy, pill.index, pill.label, pill.stroke, pill.activeFill);
    });

    // Primary ENTER REALM Button
    const btnY = 514;
    const btnShadow = this.add.rectangle(464, btnY + 3, 234, 42, 0x070d18, 0.95).setDepth(20);
    const btnBg = this.add
      .rectangle(464, btnY, 230, 40, 0x1a4678, 0.96)
      .setStrokeStyle(2, 0xa8d8ff, 1)
      .setDepth(21)
      .setInteractive({ useHandCursor: true });
    const btnText = this.add
      .bitmapText(464, btnY, 'pixel_font', 'ENTER REALM')
      .setOrigin(0.5)
      .setScale(1.45)
      .setTint(0xf2faff)
      .setDepth(22);

    this.tweens.add({
      targets: [btnBg, btnShadow, btnText],
      y: '-=2',
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut'
    });

    btnBg.on('pointerover', () => {
      btnBg.setFillStyle(0x2867ad, 1);
      btnBg.setStrokeStyle(2, 0xffffff, 1);
    });
    btnBg.on('pointerout', () => {
      btnBg.setFillStyle(0x1a4678, 0.96);
      btnBg.setStrokeStyle(2, 0xa8d8ff, 1);
    });
    btnBg.on('pointerdown', () => this.launchGame());

    // Optional SOLO / CO-OP Toggle Pill next to ENTER REALM
    this.coopBtnBg = this.add
      .rectangle(676, btnY, 152, 34, 0x102238, 0.94)
      .setStrokeStyle(1.5, 0x5c7c9e, 0.95)
      .setDepth(21)
      .setInteractive({ useHandCursor: true });
    this.coopBtnLabel = this.add
      .bitmapText(676, btnY, 'pixel_font', 'MODE: SOLO')
      .setOrigin(0.5)
      .setScale(1.05)
      .setTint(0xcbe2f7)
      .setDepth(22);

    this.coopBtnBg.on('pointerdown', () => {
      audioSystem.unlock();
      audioSystem.playEvade();
      this.coopEnabled = !this.coopEnabled;
      if (this.coopEnabled && !this.roomCode) this.roomCode = generateRoomCode();
      writeRoomCodeToUrl(this.coopEnabled ? this.roomCode : null);
      this.refreshSelectionVisuals();
    });

    // Tappable, so phones can join a friend's room without a keyboard.
    this.add
      .bitmapText(676, btnY + 32, 'pixel_font', 'C: TYPE A CODE - INVITE WITH THE PAGE URL')
      .setOrigin(0.5)
      .setScale(1)
      .setTint(0x7f97b3)
      .setDepth(22)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.promptRoomCode());

    // Bottom-left ESC hint
    this.add
      .bitmapText(24, GAME_HEIGHT - 20, 'pixel_font', 'ESC: TITLE')
      .setOrigin(0, 0.5)
      .setScale(1.05)
      .setTint(0xb8dcf5)
      .setDepth(20)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.scene.start('TitleScene'));

    // Keyboard shortcuts
    const kb = this.input.keyboard;
    kb?.on('keydown-ONE', () => this.selectHero(HERO_CARDS[0].heroId));
    kb?.on('keydown-TWO', () => this.selectHero(HERO_CARDS[1].heroId));
    kb?.on('keydown-THREE', () => this.selectHero(HERO_CARDS[2].heroId));
    kb?.on('keydown-FOUR', () => this.selectHero(HERO_CARDS[3].heroId));
    kb?.on('keydown-FIVE', () => this.selectHero(HERO_CARDS[4].heroId));
    kb?.on('keydown-LEFT', () => this.cycleHero(-1));
    kb?.on('keydown-RIGHT', () => this.cycleHero(1));
    kb?.on('keydown-C', () => this.promptRoomCode());
    kb?.once('keydown-ENTER', () => this.launchGame());
    kb?.once('keydown-SPACE', () => this.launchGame());
    kb?.once('keydown-ESC', () => this.scene.start('TitleScene'));

    this.refreshSelectionVisuals();
    musicSystem.playTrack('title');
  }

  private buildHeroCard(cx: number, cy: number, spec: HeroCardSpec, keyNum: number): void {
    const w = 186;
    const h = 248;

    const bg = this.add
      .rectangle(cx, cy, w, h, 0x0f1c33, 0.88)
      .setStrokeStyle(2, 0x456080, 0.85)
      .setDepth(15)
      .setInteractive({ useHandCursor: true });

    // Subtle pedestal
    this.add.rectangle(cx, cy + 28, 128, 5, 0x1d314d, 0.9).setDepth(16);

    const sprite = this.add.sprite(cx, cy - 28, spec.textureKey, 0).setDepth(18);
    if (this.anims.exists(spec.animKey)) {
      sprite.play(spec.animKey);
    }

    const badge = this.add
      .rectangle(cx + w / 2 - 42, cy - h / 2 + 15, 72, 18, spec.accent, 0.95)
      .setDepth(19)
      .setVisible(false);
    const badgeText = this.add
      .bitmapText(cx + w / 2 - 42, cy - h / 2 + 15, 'pixel_font', 'SELECTED')
      .setOrigin(0.5)
      .setScale(0.85)
      .setTint(0x071022)
      .setDepth(20)
      .setVisible(false);

    // Key number badge top-left
    this.add.rectangle(cx - w / 2 + 16, cy - h / 2 + 15, 22, 18, 0x182a42, 0.95).setStrokeStyle(1, 0x6280a6, 0.9).setDepth(19);
    this.add
      .bitmapText(cx - w / 2 + 16, cy - h / 2 + 15, 'pixel_font', `${keyNum}`)
      .setOrigin(0.5)
      .setScale(0.95)
      .setTint(0xe8f4ff)
      .setDepth(20);

    this.add
      .bitmapText(cx, cy + 68, 'pixel_font', spec.shortTitle)
      .setOrigin(0.5)
      .setScale(0.95)
      .setTint(0xf4f9ff)
      .setDepth(19);
    this.add
      .bitmapText(cx, cy + 92, 'pixel_font', spec.role)
      .setOrigin(0.5)
      .setScale(0.85)
      .setTint(spec.accent)
      .setDepth(19);

    let lastClickAt = 0;
    bg.on('pointerdown', () => {
      const now = this.time.now;
      if (this.selectedHero === spec.heroId && now - lastClickAt < 380) {
        this.launchGame();
        return;
      }
      lastClickAt = now;
      this.selectHero(spec.heroId);
    });

    this.cards.push({ spec, bg, badge, badgeText, sprite });
  }

  private buildStagePill(cx: number, cy: number, index: number, text: string, stroke: number, activeFill: number): void {
    const bg = this.add
      .rectangle(cx, cy, 248, 24, 0x101f36, 0.9)
      .setStrokeStyle(1.5, 0x456080, 0.85)
      .setDepth(18)
      .setInteractive({ useHandCursor: true });
    const label = this.add
      .bitmapText(cx, cy, 'pixel_font', text)
      .setOrigin(0.5)
      .setScale(0.92)
      .setTint(0xb6cde3)
      .setDepth(19);

    bg.on('pointerdown', () => {
      audioSystem.unlock();
      audioSystem.playEvade();
      this.selectedLevelIndex = index;
      const bgKey = LEVELS[index].theme.bgKey;
      if (this.textures.exists(bgKey)) {
        this.bgPanorama.setTexture(bgKey);
      }
      this.refreshSelectionVisuals();
    });

    this.stagePills.push({ index, stroke, activeFill, bg, label });
  }

  private cycleHero(delta: number): void {
    const idx = HERO_CARDS.findIndex((c) => c.heroId === this.selectedHero);
    const next = (idx + delta + HERO_CARDS.length) % HERO_CARDS.length;
    this.selectHero(HERO_CARDS[next].heroId);
  }

  private selectHero(heroId: HeroId): void {
    if (this.selectedHero === heroId) return;
    audioSystem.unlock();
    audioSystem.playEvade();
    this.selectedHero = heroId;
    this.refreshSelectionVisuals();
  }

  private refreshSelectionVisuals(): void {
    for (const card of this.cards) {
      const selected = card.spec.heroId === this.selectedHero;
      card.bg.setFillStyle(selected ? 0x172d4f : 0x0d182b, selected ? 0.95 : 0.78);
      card.bg.setStrokeStyle(selected ? 3 : 1.5, selected ? card.spec.accent : 0x3b506b, selected ? 1 : 0.7);
      card.badge.setVisible(selected);
      card.badgeText.setVisible(selected);
      card.sprite.setAlpha(selected ? 1 : 0.7);
      card.sprite.setScale(selected ? 1.04 : 0.94);

      if (selected) {
        this.infoTitle.setText(`THE ${card.spec.shortTitle}  -  ${card.spec.role}`).setTint(card.spec.accent);
        this.infoPassive.setText(card.spec.passiveLine);
        this.infoKit.setText(card.spec.kitLine);
      }
    }

    for (const pill of this.stagePills) {
      const active = pill.index === this.selectedLevelIndex;
      pill.bg.setFillStyle(active ? pill.activeFill : 0x0d182b, active ? 0.96 : 0.8);
      pill.bg.setStrokeStyle(active ? 2 : 1, active ? pill.stroke : 0x3b506b, active ? 1 : 0.75);
      pill.label.setTint(active ? 0xffffff : 0x9ab0c7);
    }

    if (this.coopEnabled) {
      this.coopBtnBg.setFillStyle(0x163d2d, 0.96).setStrokeStyle(2, 0x62ff9e, 1);
      this.coopBtnLabel.setText(`CO-OP ROOM ${this.roomCode}`).setTint(0x8effbd);
    } else {
      this.coopBtnBg.setFillStyle(0x102238, 0.94).setStrokeStyle(1.5, 0x5c7c9e, 0.95);
      this.coopBtnLabel.setText('MODE: SOLO').setTint(0xcbe2f7);
    }
  }

  private promptRoomCode(): void {
    const typed = window.prompt('Room code (4-8 letters or digits)', this.roomCode);
    // Phaser never sees the key-up events swallowed by the dialog; clear its stuck key state.
    this.input.keyboard?.resetKeys();
    const code = normalizeRoomCode(typed);
    if (!code) return;
    this.roomCode = code;
    this.coopEnabled = true;
    writeRoomCodeToUrl(code);
    this.refreshSelectionVisuals();
  }

  private launchGame(): void {
    audioSystem.unlock();
    audioSystem.playChime();
    // A player already in this room may move the party to another Act; a newcomer adopts the room's Act.
    const alreadyInRoom = multiplayerClient.isOnline() && multiplayerClient.getRoomCode() === this.roomCode;
    multiplayerClient.setEnabled(this.coopEnabled, this.roomCode, this.selectedHero, this.selectedLevelIndex);
    if (this.coopEnabled && alreadyInRoom) multiplayerClient.goToLevel(this.selectedLevelIndex);
    this.scene.start('GameScene', {
      heroId: this.selectedHero,
      levelIndex: this.selectedLevelIndex
    });
    this.scene.launch('UIScene');
  }

  public override update(time: number): void {
    this.bgPanorama.tilePositionX = Math.sin(time * 0.00025) * 6;

    // Gamepad: left/right picks, A or START enters, B goes back, Y toggles co-op.
    const kb = this.input.keyboard;
    if (virtualInput.justDown('left')) kb?.emit('keydown-LEFT');
    if (virtualInput.justDown('right')) kb?.emit('keydown-RIGHT');
    if (virtualInput.justDown('interact')) this.coopBtnBg.emit('pointerdown');
    const padStart = virtualInput.justDown('menu');
    if (virtualInput.justDown('jump') || padStart) kb?.emit('keydown-ENTER');
    else if (virtualInput.justDown('shift')) kb?.emit('keydown-ESC');
  }
}
