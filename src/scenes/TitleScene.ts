import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/gameConfig';
import { virtualInput } from '../input/VirtualInput';
import { audioSystem } from '../systems/AudioSystem';
import { musicSystem } from '../systems/MusicSystem';

export class TitleScene extends Phaser.Scene {
  private bgPanorama!: Phaser.GameObjects.TileSprite;
  private droplets: Array<{ img: Phaser.GameObjects.Image; baseY: number; phase: number }> = [];
  private sparks: Phaser.GameObjects.Image[] = [];
  private muteLabel!: Phaser.GameObjects.BitmapText;
  private musicStarted = false;

  constructor() {
    super('TitleScene');
  }

  public create(): void {
    this.droplets = [];
    this.sparks = [];
    this.musicStarted = false;

    // 1. Crisp 1:1 native 1024x576 Moonlit Ruin Bridge panorama (NO decorative floating sky crystals!)
    this.bgPanorama = this.add
      .tileSprite(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 'bg_moonlit_ruins_wide')
      .setDepth(0);

    this.add.rectangle(GAME_WIDTH / 2, 152, GAME_WIDTH, 250, 0x071022, 0.34).setDepth(2);

    // Carved mossy stone bridge & terraces along bottom (exact stone deck alignment!)
    const floorY = 468;
    for (const bx of [0, 124, 248, 260]) {
      this.add.image(bx, floorY - 17, 'env_moss_wall').setOrigin(0, 0).setDepth(6);
    }
    this.add.image(372, floorY - 8, 'env_bridge_arch').setOrigin(0, 0).setDepth(7);
    for (const bx of [646, 770, 894]) {
      this.add.image(bx, floorY - 17, 'env_moss_wall').setOrigin(0, 0).setDepth(6);
    }
    const deepH = GAME_HEIGHT - (floorY + 54);
    this.add.tileSprite(GAME_WIDTH / 2, floorY + 54 + deepH / 2, GAME_WIDTH, deepH, 'tile_stone_deep').setDepth(5);

    // High-detail 1:1 Shadow Hunter & Bridge Sentinel standing dead-flush on the stone bridge!
    const hero = this.add.sprite(434, floorY - 56, 'shadow_hunter', 0).setDepth(10);
    hero.play('sh_idle');

    const sentinel = this.add.sprite(592, floorY - 44, 'enemy_sentinel', 0).setFlipX(true).setDepth(10);
    sentinel.play('sentinel_walk');

    for (let i = 0; i < 36; i++) {
      const sp = this.add
        .image(Phaser.Math.Between(20, GAME_WIDTH - 20), Phaser.Math.Between(20, GAME_HEIGHT - 40), 'fx_particle')
        .setDepth(12)
        .setTint(i % 2 === 0 ? 0x58d8ff : COLORS.felGreen)
        .setScale(Phaser.Math.FloatBetween(0.6, 1.0))
        .setAlpha(Phaser.Math.FloatBetween(0.35, 0.8));
      this.sparks.push(sp);
    }

    // 2. FORGED METALLIC SILVER & BLUE "HEROES" LOGO WITH HEXAGON IN THE O
    const logoX = GAME_WIDTH / 2;
    const logoY = 104;
    const logoScale = 1.32;
    this.add.image(logoX, logoY, 'title_heroes_logo').setOrigin(0.5).setScale(logoScale).setDepth(20);

    const hexCenterX = logoX + (210 - 192) * logoScale;
    const hexCenterY = logoY;

    const dropletOffsets: Array<[number, number, number, number]> = [
      [hexCenterX, hexCenterY - 13, 1.2, 0],
      [hexCenterX - 14, hexCenterY + 8, 1.1, 2.1],
      [hexCenterX + 14, hexCenterY + 8, 1.1, 4.2]
    ];
    for (const [dx, dy, scale, phase] of dropletOffsets) {
      const drop = this.add.image(dx, dy, 'fx_blue_droplet').setScale(scale).setDepth(22);
      this.droplets.push({ img: drop, baseY: dy, phase });
    }

    const subY = 182;
    this.add.rectangle(GAME_WIDTH / 2 - 170, subY, 76, 2, 0x7cb8e8, 0.9).setDepth(20);
    this.add.rectangle(GAME_WIDTH / 2 + 170, subY, 76, 2, 0x7cb8e8, 0.9).setDepth(20);
    this.add
      .bitmapText(GAME_WIDTH / 2, subY, 'pixel_font', 'OF THE FALLEN REALM')
      .setOrigin(0.5)
      .setScale(1.65)
      .setTint(0xd4ecff)
      .setDepth(20);

    // 3. PLAY GAME & ACT II Buttons
    const startGame = (levelIndex: number): void => {
      audioSystem.unlock();
      audioSystem.playChime();
      this.scene.start('CharacterSelectScene', { levelIndex });
    };

    const btnY = 236;
    const btnShadow = this.add.rectangle(GAME_WIDTH / 2, btnY + 3, 240, 42, 0x070d18, 0.95).setDepth(20);
    const btnBg = this.add
      .rectangle(GAME_WIDTH / 2, btnY, 236, 38, 0x1a4678, 0.96)
      .setStrokeStyle(2, 0xa8d8ff, 1)
      .setDepth(21)
      .setInteractive({ useHandCursor: true });

    const btnText = this.add
      .bitmapText(GAME_WIDTH / 2, btnY, 'pixel_font', 'PLAY GAME')
      .setOrigin(0.5)
      .setScale(1.75)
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
      this.ensureTitleMusic();
      btnBg.setFillStyle(0x2867ad, 1);
      btnBg.setStrokeStyle(2, 0xffffff, 1);
    });
    btnBg.on('pointerout', () => {
      btnBg.setFillStyle(0x1a4678, 0.96);
      btnBg.setStrokeStyle(2, 0xa8d8ff, 1);
    });
    btnBg.on('pointerdown', () => startGame(0));

    const l2Y = 286;
    const l2Bg = this.add
      .rectangle(GAME_WIDTH / 2, l2Y, 266, 28, 0x261433, 0.92)
      .setStrokeStyle(1.5, 0xc77dff, 0.9)
      .setDepth(21)
      .setInteractive({ useHandCursor: true });
    this.add
      .bitmapText(GAME_WIDTH / 2, l2Y, 'pixel_font', 'ACT II: OBSIDIAN SANCTUM')
      .setOrigin(0.5)
      .setScale(1.25)
      .setTint(0xf0d6ff)
      .setDepth(22);

    l2Bg.on('pointerover', () => {
      this.ensureTitleMusic();
      l2Bg.setFillStyle(0x3f2054, 1);
      l2Bg.setStrokeStyle(1.5, 0xffffff, 1);
    });
    l2Bg.on('pointerout', () => {
      l2Bg.setFillStyle(0x261433, 0.92);
      l2Bg.setStrokeStyle(1.5, 0xc77dff, 0.9);
    });
    l2Bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      startGame(1);
    });

    this.add
      .bitmapText(GAME_WIDTH / 2, GAME_HEIGHT - 18, 'pixel_font', 'PRESS ENTER / SPACE OR CLICK TO PLAY')
      .setOrigin(0.5)
      .setScale(1.25)
      .setTint(0xb8dcf5)
      .setDepth(20);

    const muteBtn = this.add
      .rectangle(GAME_WIDTH - 76, 24, 124, 26, 0x10223b, 0.88)
      .setStrokeStyle(1, 0x6ba8e0, 0.9)
      .setDepth(25)
      .setInteractive({ useHandCursor: true });
    this.muteLabel = this.add
      .bitmapText(GAME_WIDTH - 76, 24, 'pixel_font', 'MUSIC: ON [M]')
      .setOrigin(0.5)
      .setScale(1.15)
      .setTint(0xd8f2ff)
      .setDepth(26);

    const toggleMute = (): void => {
      this.ensureTitleMusic();
      const muted = audioSystem.toggleMute();
      this.muteLabel.setText(muted ? 'MUSIC: OFF [M]' : 'MUSIC: ON [M]');
    };
    muteBtn.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      toggleMute();
    });

    this.input.on('pointerdown', () => this.ensureTitleMusic());
    this.input.keyboard?.on('keydown-M', toggleMute);
    this.input.keyboard?.once('keydown-ENTER', () => startGame(0));
    this.input.keyboard?.once('keydown-SPACE', () => startGame(0));

    this.ensureTitleMusic();
  }

  private ensureTitleMusic(): void {
    if (!this.musicStarted) {
      this.musicStarted = true;
      musicSystem.playTrack('title');
    } else {
      musicSystem.unlock();
    }
  }

  public override update(time: number, delta: number): void {
    // Gamepad: A or START plays, same as ENTER.
    const padStart = virtualInput.justDown('menu');
    if (virtualInput.justDown('jump') || padStart) this.input.keyboard?.emit('keydown-ENTER');

    const dt = delta / 1000;
    this.bgPanorama.tilePositionX = Math.sin(time * 0.00025) * 6;

    for (const d of this.droplets) {
      d.img.y = d.baseY + Math.sin(time * 0.0042 + d.phase) * 3.8;
      d.img.alpha = 0.86 + Math.sin(time * 0.007 + d.phase) * 0.14;
    }

    for (const sp of this.sparks) {
      sp.y -= 10 * dt;
      sp.x += Math.sin(time * 0.002 + sp.y * 0.06) * 8 * dt;
      if (sp.y < -8) {
        sp.y = GAME_HEIGHT + 8;
        sp.x = Phaser.Math.Between(20, GAME_WIDTH - 20);
      }
    }
  }
}
