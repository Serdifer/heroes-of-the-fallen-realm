import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config/gameConfig';
import { LEVELS } from '../config/levels';
import type { AbilityCooldownState, BossHudInfo, HeroResourceHud, HudSnapshot, TalentTierDef } from '../types/game';
import { virtualInput, type InputDevice } from '../input/VirtualInput';
import { audioManager } from '../utils/AudioManager';

interface RetroSlotUI {
  frame: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image;
  cdMask: Phaser.GameObjects.Rectangle;
  cdText: Phaser.GameObjects.BitmapText;
  nameLabel: Phaser.GameObjects.BitmapText;
  wasOnCd: boolean;
  readyFlashMs: number;
}

/** Bottom-right reminder, per input device. The touch buttons are labelled on screen already. */
const CONTROL_HINTS: Record<InputDevice, string> = {
  mouse: 'A/D MOVE  SPC JUMP  LMB/J ATK  Q/W/E/R SKILLS  M MUSIC  H HERO',
  gamepad: 'A JUMP  X ATK  B DASH  Y USE  LB/RB/LT/RT SKILLS  SELECT+X/Y/B TALENT',
  touch: ''
};

const CONFIRM_LABEL: Record<InputDevice, string> = { mouse: 'SPACE', gamepad: 'A', touch: 'JUMP' };

export class UIScene extends Phaser.Scene {
  private portrait!: Phaser.GameObjects.Image;
  private levelText!: Phaser.GameObjects.BitmapText;
  private hpText!: Phaser.GameObjects.BitmapText;
  private hpTrailFill!: Phaser.GameObjects.Rectangle;
  private hpFill!: Phaser.GameObjects.Rectangle;
  private hpHi!: Phaser.GameObjects.Rectangle;
  private hpTrailRatio = 1;
  private hpTargetRatio = 1;
  private xpFill!: Phaser.GameObjects.Rectangle;
  private statusBuffText!: Phaser.GameObjects.BitmapText;

  // Optional Hero Resource Widget (PEPPER 4-pip counter / HATRED 10-stack bar)
  private resourceContainer!: Phaser.GameObjects.Container;
  private resourceLabel!: Phaser.GameObjects.BitmapText;
  private resourceValueText!: Phaser.GameObjects.BitmapText;
  private resourceBarBg!: Phaser.GameObjects.Rectangle;
  private resourceBarFill!: Phaser.GameObjects.Rectangle;
  private resourcePips: Phaser.GameObjects.Rectangle[] = [];

  // Hit-Combo Counter (below Top-Left Portrait)
  private comboContainer!: Phaser.GameObjects.Container;
  private comboText!: Phaser.GameObjects.BitmapText;
  private comboTimerFill!: Phaser.GameObjects.Rectangle;

  // Top-Center Boss Health Bar
  private bossContainer!: Phaser.GameObjects.Container;
  private bossFrame!: Phaser.GameObjects.Rectangle;
  private bossNameText!: Phaser.GameObjects.BitmapText;
  private bossPhaseText!: Phaser.GameObjects.BitmapText;
  private bossTrailFill!: Phaser.GameObjects.Rectangle;
  private bossHpFill!: Phaser.GameObjects.Rectangle;
  private bossHpValueText!: Phaser.GameObjects.BitmapText;
  private objectiveText!: Phaser.GameObjects.BitmapText;
  private bossTrailRatio = 1;
  private bossTargetRatio = 1;
  private bossPhase2Active = false;
  private bossAccentColor: number = COLORS.crimson;
  private readonly bossBarW = 420;

  private stageText!: Phaser.GameObjects.BitmapText;
  private roomText!: Phaser.GameObjects.BitmapText;
  private foesText!: Phaser.GameObjects.BitmapText;
  private muteBtnBg!: Phaser.GameObjects.Rectangle;
  private muteIcon!: Phaser.GameObjects.Graphics;
  private muteBtnLabel!: Phaser.GameObjects.BitmapText;
  private lastMutedState: boolean | null = null;

  private dockContainer: Phaser.GameObjects.Container | null = null;
  private renderedHeroId: string | null = null;
  private renderedSlotCount = 0;
  private slots: RetroSlotUI[] = [];
  private hintText!: Phaser.GameObjects.BitmapText;
  private controlsHint!: Phaser.GameObjects.BitmapText;
  private hintDevice: InputDevice = 'mouse';

  private talentContainer: Phaser.GameObjects.Container | null = null;
  private renderedTalentKey = '';

  private overlayBox!: Phaser.GameObjects.Container;
  private overlayTitle!: Phaser.GameObjects.BitmapText;
  private overlaySub!: Phaser.GameObjects.BitmapText;
  private lowHpBorder!: Phaser.GameObjects.Graphics;
  private lowHpActive = false;

  constructor() {
    super('UIScene');
  }

  public create(): void {
    this.slots = [];
    this.dockContainer = null;
    this.renderedHeroId = null;
    this.renderedSlotCount = 0;
    this.renderedTalentKey = '';
    this.talentContainer = null;
    this.bossTrailRatio = 1;
    this.bossPhase2Active = false;
    this.bossTargetRatio = 1;
    this.hpTrailRatio = 1;
    this.hpTargetRatio = 1;

    this.buildTopLeftHud();
    this.buildResourceHud();
    this.buildComboHud();
    this.buildBossHud();
    this.buildTopRightHud();
    this.buildBottomStaticHints();
    this.buildCompactOverlay();

    this.lowHpBorder = this.add.graphics().setDepth(45).setAlpha(0);
    this.lowHpBorder.lineStyle(10, 0xff2b4f, 0.55);
    this.lowHpBorder.strokeRect(5, 5, GAME_WIDTH - 10, GAME_HEIGHT - 10);
    this.lowHpBorder.lineStyle(4, 0xff6b7f, 0.7);
    this.lowHpBorder.strokeRect(2, 2, GAME_WIDTH - 4, GAME_HEIGHT - 4);
    this.lowHpActive = false;

    this.game.events.off('hud:update', this.onHudUpdate, this);
    this.game.events.on('hud:update', this.onHudUpdate, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('hud:update', this.onHudUpdate, this);
    });
  }

  public override update(time: number, delta: number): void {
    // Smooth delayed damage-trail bar on Player HP HUD
    if (this.hpTrailFill) {
      if (this.hpTrailRatio > this.hpTargetRatio) {
        this.hpTrailRatio = Math.max(this.hpTargetRatio, this.hpTrailRatio - (delta / 1000) * 0.55);
      } else {
        this.hpTrailRatio = this.hpTargetRatio;
      }
      this.hpTrailFill.width = Math.round(124 * this.hpTrailRatio);
    }

    // Decrement ability cooldown-ready flash timers (zero Phaser tweens)
    for (const slot of this.slots) {
      if (slot.readyFlashMs > 0) {
        slot.readyFlashMs = Math.max(0, slot.readyFlashMs - delta);
      }
    }

    // Smooth delayed damage-trail bar on Boss HUD
    if (this.bossContainer?.visible) {
      if (this.bossTrailRatio > this.bossTargetRatio) {
        this.bossTrailRatio = Math.max(this.bossTargetRatio, this.bossTrailRatio - (delta / 1000) * 0.42);
      } else {
        this.bossTrailRatio = this.bossTargetRatio;
      }
      this.bossTrailFill.width = Math.round(this.bossBarW * this.bossTrailRatio);
      if (this.bossPhase2Active) {
        const p = 0.55 + 0.45 * Math.sin(time * 0.011);
        this.bossFrame.setStrokeStyle(2, this.bossAccentColor, p);
      } else {
        this.bossFrame.setStrokeStyle(1.5, 0x858a74, 1);
      }
    }

    // Subtle pulsing Low-HP edge warning (no camera shake)
    if (this.lowHpBorder) {
      if (this.lowHpActive) {
        const pulse = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(time * 0.009));
        this.lowHpBorder.setAlpha(pulse);
      } else if (this.lowHpBorder.alpha > 0) {
        this.lowHpBorder.setAlpha(0);
      }
    }
  }

  private buildTopLeftHud(): void {
    this.add.rectangle(36, 36, 52, 52, 0x0b0e17, 1);
    this.portrait = this.add.image(36, 36, 'hud_portrait_normal');

    this.add.bitmapText(12, 66, 'pixel_font', 'P1').setScale(1.3).setTint(0x52a8ff);
    this.levelText = this.add.bitmapText(36, 66, 'pixel_font', 'LV1').setScale(1.3).setTint(0xffe066);

    this.hpText = this.add.bitmapText(68, 12, 'pixel_font', '140/140').setScale(1.5).setTint(0xffffff);

    const barX = 68;
    const hpY = 34;
    this.add.rectangle(barX + 62, hpY, 128, 15, 0x0b0e17, 1);
    this.add.rectangle(barX + 62, hpY, 124, 13, 0x1c261f, 1);
    this.hpTrailFill = this.add.rectangle(barX, hpY, 124, 13, 0xffe49c, 0.92).setOrigin(0, 0.5);
    this.hpFill = this.add.rectangle(barX, hpY, 124, 13, 0x4fd147, 1).setOrigin(0, 0.5);
    this.hpHi = this.add.rectangle(barX, hpY - 3, 124, 4, 0x8ef57d, 1).setOrigin(0, 0.5);

    const xpY = 51;
    this.add.rectangle(barX + 46, xpY, 96, 10, 0x0b0e17, 1);
    this.add.rectangle(barX + 46, xpY, 92, 8, 0x152336, 1);
    this.xpFill = this.add.rectangle(barX, xpY, 0, 8, 0x429ee8, 1).setOrigin(0, 0.5);

    this.statusBuffText = this.add
      .bitmapText(68, 66, 'pixel_font', '')
      .setScale(1.15)
      .setTint(0x7dffaa)
      .setVisible(false);
  }

  private buildResourceHud(): void {
    this.resourcePips = [];
    const baseX = 68;
    const baseY = 66;

    this.resourceLabel = this.add
      .bitmapText(baseX, baseY, 'pixel_font', '')
      .setScale(0.95)
      .setTint(0xffe0a3);

    this.resourceBarBg = this.add
      .rectangle(baseX + 54, baseY + 5, 76, 8, 0x0b0e17, 0.95)
      .setOrigin(0, 0.5)
      .setStrokeStyle(1, 0x5c365c, 1);
    this.resourceBarFill = this.add
      .rectangle(baseX + 55, baseY + 5, 0, 6, 0xd966ff, 1)
      .setOrigin(0, 0.5);
    this.resourceValueText = this.add
      .bitmapText(baseX + 135, baseY, 'pixel_font', '')
      .setScale(0.9)
      .setTint(0xf5d6ff);

    const children: Phaser.GameObjects.GameObject[] = [
      this.resourceLabel,
      this.resourceBarBg,
      this.resourceBarFill,
      this.resourceValueText
    ];

    for (let i = 0; i < 4; i++) {
      const pip = this.add
        .rectangle(baseX + 58 + i * 16, baseY + 5, 11, 9, 0x1c222e, 0.95)
        .setStrokeStyle(1, 0x6b7c93, 1);
      this.resourcePips.push(pip);
      children.push(pip);
    }

    this.resourceContainer = this.add.container(0, 0, children).setDepth(60).setVisible(false);
  }

  private updateResourceHud(res: HeroResourceHud | null): void {
    if (!res) {
      this.resourceContainer.setVisible(false);
      this.statusBuffText.setY(66);
      return;
    }

    this.resourceContainer.setVisible(true);
    this.statusBuffText.setY(82);
    this.resourceLabel.setText(res.label).setTint(res.color);

    if (res.style === 'pips') {
      this.resourceBarBg.setVisible(false);
      this.resourceBarFill.setVisible(false);
      this.resourceValueText.setVisible(false);
      const isPrimed = res.current >= res.max - 1;
      for (let i = 0; i < this.resourcePips.length; i++) {
        const pip = this.resourcePips[i];
        pip.setVisible(i < res.max);
        const filled = i < res.current;
        const fillCol = isPrimed && i === res.max - 1 ? res.fullColor ?? 0xffe066 : filled ? res.color : 0x1c222e;
        pip.setFillStyle(fillCol, filled || (isPrimed && i === res.max - 1) ? 1 : 0.9);
        pip.setStrokeStyle(1, isPrimed && i === res.max - 1 ? 0xffffff : filled ? 0xffd2a6 : 0x6b7c93, 1);
      }
    } else {
      for (const pip of this.resourcePips) pip.setVisible(false);
      this.resourceBarBg.setVisible(true);
      this.resourceBarFill.setVisible(true);
      this.resourceValueText.setVisible(true);
      const ratio = Phaser.Math.Clamp(res.current / Math.max(1, res.max), 0, 1);
      this.resourceBarFill.width = Math.round(74 * ratio);
      this.resourceBarFill.setFillStyle(res.current >= res.max ? res.fullColor ?? 0xff4d6d : res.color, 1);
      this.resourceValueText.setText(`${res.current}/${res.max}`);
    }
  }

  private buildComboHud(): void {
    this.comboText = this.add.bitmapText(12, 88, 'pixel_font', '2 HIT COMBO').setScale(1.2).setTint(0x85ffac);
    const barBg = this.add.rectangle(50, 104, 78, 6, 0x0b0e17, 0.9);
    this.comboTimerFill = this.add.rectangle(12, 104, 76, 4, 0x52ff88, 1).setOrigin(0, 0.5);

    this.comboContainer = this.add
      .container(0, 0, [this.comboText, barBg, this.comboTimerFill])
      .setDepth(60)
      .setVisible(false);
  }

  private buildBossHud(): void {
    const cx = GAME_WIDTH / 2;
    const barLeft = cx - this.bossBarW / 2;
    const barY = 30;

    this.bossFrame = this.add
      .rectangle(cx, barY, this.bossBarW + 8, 16, 0x0b0f17, 0.94)
      .setStrokeStyle(1.5, 0x858a74, 1);
    const track = this.add.rectangle(cx, barY, this.bossBarW, 10, 0x1a1421, 1);
    this.bossTrailFill = this.add
      .rectangle(barLeft, barY, this.bossBarW, 10, 0xffe49c, 0.88)
      .setOrigin(0, 0.5);
    this.bossHpFill = this.add
      .rectangle(barLeft, barY, this.bossBarW, 10, COLORS.crimson, 1)
      .setOrigin(0, 0.5);

    // 50% Phase II notch divider
    const notch = this.add.rectangle(cx, barY, 2, 14, 0xffffff, 0.85);

    this.bossNameText = this.add
      .bitmapText(barLeft, 12, 'pixel_font', 'KARGATH - BRIDGE WARDEN')
      .setScale(1.15)
      .setTint(0xf5faff);

    this.bossPhaseText = this.add
      .bitmapText(barLeft + this.bossBarW, 12, 'pixel_font', '')
      .setOrigin(1, 0)
      .setScale(1.1)
      .setTint(0xff94a8);

    this.bossHpValueText = this.add
      .bitmapText(cx, barY, 'pixel_font', '')
      .setOrigin(0.5)
      .setTint(0xffffff);

    this.bossContainer = this.add
      .container(0, 0, [
        this.bossFrame,
        track,
        this.bossTrailFill,
        this.bossHpFill,
        notch,
        this.bossNameText,
        this.bossPhaseText,
        this.bossHpValueText
      ])
      .setDepth(85)
      .setVisible(false);

    this.objectiveText = this.add
      .bitmapText(cx, 18, 'pixel_font', '')
      .setOrigin(0.5)
      .setScale(1.1)
      .setTint(0xffe47a)
      .setDepth(84)
      .setVisible(false);
  }

  private updateBossHud(boss: BossHudInfo | null, hideAll: boolean): void {
    if (!boss || hideAll) {
      this.bossContainer.setVisible(false);
      this.bossPhase2Active = false;
      return;
    }
    this.bossContainer.setVisible(true);
    this.bossPhase2Active = boss.phase === 2;
    this.bossAccentColor = boss.accentColor;
    this.bossNameText.setText(`${boss.name} - ${boss.title}`);
    this.bossPhaseText.setText(boss.phase === 2 ? 'PHASE II' : 'PHASE I');
    this.bossPhaseText.setTint(boss.phase === 2 ? 0xff7a90 : 0xa8bfd4);

    const ratio = Phaser.Math.Clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1);
    this.bossTargetRatio = ratio;
    this.bossHpFill.width = Math.round(this.bossBarW * ratio);
    this.bossHpFill.setFillStyle(boss.accentColor, 1);
    this.bossHpValueText.setText(`${Math.ceil(boss.hp)}/${boss.maxHp}`);
  }

  private buildTopRightHud(): void {
    this.stageText = this.add
      .bitmapText(GAME_WIDTH - 16, 12, 'pixel_font', 'ACT 1: MOONLIT RUIN BRIDGE')
      .setOrigin(1, 0)
      .setScale(1.3)
      .setTint(0x9ce2ff);

    this.roomText = this.add
      .bitmapText(GAME_WIDTH - 16, 28, 'pixel_font', 'ROOM: 4812  1/3')
      .setOrigin(1, 0)
      .setScale(1.15)
      .setTint(0xd8e8f2);

    this.foesText = this.add
      .bitmapText(GAME_WIDTH - 16, 44, 'pixel_font', 'FOES 0/16')
      .setOrigin(1, 0)
      .setScale(1.15)
      .setTint(0xffb86c);

    this.muteBtnBg = this.add
      .rectangle(GAME_WIDTH - 74, 70, 116, 22, 0x10223b, 0.9)
      .setStrokeStyle(1, 0x6ba8e0, 0.95)
      .setInteractive({ useHandCursor: true });

    this.muteIcon = this.add.graphics().setDepth(52);

    this.muteBtnLabel = this.add
      .bitmapText(GAME_WIDTH - 64, 70, 'pixel_font', 'AUDIO [M]')
      .setOrigin(0.5)
      .setTint(0xd8f2ff);

    this.lastMutedState = null;
    this.updateMuteVisuals(audioManager.isMuted());

    this.muteBtnBg.on('pointerover', () => {
      const muted = audioManager.isMuted();
      this.muteBtnBg.setFillStyle(muted ? 0x451b2a : 0x1b3a63, 1);
      this.muteBtnBg.setStrokeStyle(1, 0xffffff, 1);
    });
    this.muteBtnBg.on('pointerout', () => {
      const muted = audioManager.isMuted();
      this.muteBtnBg.setFillStyle(muted ? 0x2b111c : 0x10223b, 0.9);
      this.muteBtnBg.setStrokeStyle(1, muted ? 0xff6b7f : 0x6ba8e0, 0.95);
    });
    this.muteBtnBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      this.game.events.emit('game:toggleMute');
    });

    // Clickable HEROES [H] switcher button directly beneath AUDIO: ON [M]
    const heroBtnBg = this.add
      .rectangle(GAME_WIDTH - 68, 96, 104, 22, 0x1a1f36, 0.9)
      .setStrokeStyle(1, 0x70c8ff, 0.95)
      .setInteractive({ useHandCursor: true });

    this.add
      .bitmapText(GAME_WIDTH - 68, 96, 'pixel_font', 'HEROES [H]')
      .setOrigin(0.5)
      .setTint(0xd8f2ff);

    heroBtnBg.on('pointerover', () => {
      heroBtnBg.setFillStyle(0x28375f, 1);
      heroBtnBg.setStrokeStyle(1, 0xffffff, 1);
    });
    heroBtnBg.on('pointerout', () => {
      heroBtnBg.setFillStyle(0x1a1f36, 0.9);
      heroBtnBg.setStrokeStyle(1, 0x70c8ff, 0.95);
    });
    heroBtnBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      this.game.events.emit('game:openHeroSelect');
    });
  }

  private buildBottomStaticHints(): void {
    this.controlsHint = this.add
      .bitmapText(GAME_WIDTH - 14, GAME_HEIGHT - 14, 'pixel_font', CONTROL_HINTS.mouse)
      .setOrigin(1, 0.5)
      .setScale(1.05)
      .setTint(0xa8bfd4)
      .setAlpha(0.88);

    this.hintText = this.add
      .bitmapText(GAME_WIDTH / 2, GAME_HEIGHT - 84, 'pixel_font', '')
      .setOrigin(0.5)
      .setScale(1.4)
      .setTint(0x85ffac)
      .setVisible(false);
  }

  private rebuildAbilityDock(abilities: AbilityCooldownState[]): void {
    if (this.dockContainer) {
      this.dockContainer.destroy();
      this.dockContainer = null;
    }
    this.slots = [];

    const dockW = abilities.length * 48 + 16;
    const dockH = 62;
    const dockY = GAME_HEIGHT - dockH;
    const items: Phaser.GameObjects.GameObject[] = [];

    const g = this.add.graphics();
    g.fillStyle(0x2b302b, 0.94);
    g.fillRect(0, dockY, dockW, dockH);
    g.lineStyle(2, 0x7c806a, 1);
    g.strokeRect(0, dockY, dockW, dockH);
    g.lineStyle(1, 0x0b0e17, 1);
    g.strokeRect(0, dockY - 1, dockW + 1, dockH + 1);
    items.push(g);

    const startX = 32;
    const stepX = 48;
    const iconY = GAME_HEIGHT - 32;

    for (let i = 0; i < abilities.length; i++) {
      const ab = abilities[i];
      const x = startX + i * stepX;
      const frame = this.add.rectangle(x, iconY, 38, 38, 0x10161e, 1).setStrokeStyle(1, 0x999e85, 1);
      const icon = this.add.image(x, iconY, ab.iconKey);
      const cdMask = this.add
        .rectangle(x, iconY + 17, 34, 0, 0x060910, 0.78)
        .setOrigin(0.5, 1);

      const cdText = this.add
        .bitmapText(x, iconY, 'pixel_font', '')
        .setOrigin(0.5)
        .setScale(1.35)
        .setTint(0xffffff);

      const badgeW = ab.keyLabel.length > 1 ? 34 : 14;
      const badge = this.add.rectangle(x, iconY - 21, badgeW, 12, 0x1a2026, 1).setStrokeStyle(1, 0xb0b59c, 1);
      const keyText = this.add
        .bitmapText(x, iconY - 21, 'pixel_font', ab.keyLabel)
        .setOrigin(0.5)
        .setTint(0xf5fafc);

      const nameLabel = this.add
        .bitmapText(x, GAME_HEIGHT - 7, 'pixel_font', ab.shortName)
        .setOrigin(0.5)
        .setTint(0xdce6e0);

      items.push(frame, icon, cdMask, cdText, badge, keyText, nameLabel);
      this.slots.push({ frame, icon, cdMask, cdText, nameLabel, wasOnCd: false, readyFlashMs: 0 });
    }

    this.dockContainer = this.add.container(0, 0, items).setDepth(50);
  }

  private renderTalentPicker(tier: TalentTierDef | null, heroId: string): void {
    const nextKey = tier ? `${heroId}:${tier.unlockLevel}` : '';
    if (nextKey === this.renderedTalentKey) return;
    this.renderedTalentKey = nextKey;

    if (this.talentContainer) {
      this.talentContainer.destroy();
      this.talentContainer = null;
    }
    if (!tier) return;

    const count = tier.options.length;
    const cardW = count === 2 ? 250 : 196;
    const cardH = 78;
    const gap = 14;
    const totalW = count * cardW + (count - 1) * gap + 28;
    const topY = 74;

    const elements: Phaser.GameObjects.GameObject[] = [];

    const panelBg = this.add
      .rectangle(GAME_WIDTH / 2, topY + 56, totalW, 122, 0x0b1526, 0.94)
      .setStrokeStyle(2, tier.isUltimateTier ? 0xffd25a : 0x62b4ff, 1);
    elements.push(panelBg);

    const header = this.add
      .bitmapText(GAME_WIDTH / 2, topY + 10, 'pixel_font', `${tier.title}  [PRESS 1-${count} OR CLICK]`)
      .setOrigin(0.5)
      .setScale(1.25)
      .setTint(tier.isUltimateTier ? 0xffe47a : 0x9ce2ff);
    elements.push(header);

    const startX = GAME_WIDTH / 2 - ((count - 1) * (cardW + gap)) / 2;
    tier.options.forEach((opt, idx) => {
      const cx = startX + idx * (cardW + gap);
      const cy = topY + 68;

      const card = this.add
        .rectangle(cx, cy, cardW, cardH, 0x13253d, 0.98)
        .setStrokeStyle(1.5, opt.accentColor, 0.95)
        .setInteractive({ useHandCursor: true });

      const icon = this.add.image(cx - cardW / 2 + 25, cy, opt.iconKey);
      const title = this.add
        .bitmapText(cx - cardW / 2 + 48, cy - 26, 'pixel_font', `[${idx + 1}] ${opt.name}`)
        .setScale(1.1)
        .setTint(0xffffff);

      const words = opt.shortDesc.split(' ');
      let line1 = '';
      let line2 = '';
      let onLine2 = false;
      const maxChars = count === 2 ? 25 : 19;
      for (const w of words) {
        if (!onLine2 && (line1 + ' ' + w).trim().length <= maxChars) {
          line1 = (line1 + ' ' + w).trim();
        } else {
          onLine2 = true;
          line2 = (line2 + ' ' + w).trim();
        }
      }
      const desc = this.add
        .bitmapText(cx - cardW / 2 + 48, cy - 6, 'pixel_font', `${line1}\n${line2}`)
        .setScale(1.05)
        .setTint(0xbde4ff);

      card.on('pointerover', () => card.setFillStyle(0x1f3d63, 1));
      card.on('pointerout', () => card.setFillStyle(0x13253d, 0.98));
      card.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        this.game.events.emit('game:chooseTalent', opt.id);
      });

      elements.push(card, icon, title, desc);
    });

    this.talentContainer = this.add.container(0, 0, elements).setDepth(110);
  }

  private buildCompactOverlay(): void {
    const dim = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x060a12, 0.68);
    const box = this.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 420, 118, 0x16202e, 0.96)
      .setStrokeStyle(2, 0x858a74, 1);

    this.overlayTitle = this.add
      .bitmapText(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 20, 'pixel_font', '')
      .setOrigin(0.5)
      .setScale(1.75)
      .setTint(0xffe47a);

    this.overlaySub = this.add
      .bitmapText(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 18, 'pixel_font', 'PRESS SPACE TO CONTINUE')
      .setOrigin(0.5)
      .setScale(1.3)
      .setTint(0xd6eef7);

    this.overlayBox = this.add
      .container(0, 0, [dim, box, this.overlayTitle, this.overlaySub])
      .setDepth(120)
      .setVisible(false);
  }

  private updateMuteVisuals(muted: boolean): void {
    if (this.lastMutedState === muted) return;
    this.lastMutedState = muted;

    this.muteBtnBg.setFillStyle(muted ? 0x2b111c : 0x10223b, 0.9);
    this.muteBtnBg.setStrokeStyle(1, muted ? 0xff6b7f : 0x6ba8e0, 0.95);
    this.muteBtnLabel
      .setText(muted ? 'MUTED [M]' : 'AUDIO [M]')
      .setTint(muted ? 0xff8fa3 : 0xd8f2ff);

    const ix = GAME_WIDTH - 118;
    const iy = 70;
    const g = this.muteIcon;
    g.clear();
    // Crisp pixel speaker cone
    const coneColor = muted ? 0xff8fa3 : 0xd8f2ff;
    g.fillStyle(coneColor, 1);
    g.fillRect(ix - 5, iy - 2, 3, 5);
    g.fillRect(ix - 2, iy - 3, 2, 7);
    g.fillRect(ix, iy - 5, 2, 11);

    if (muted) {
      // Crisp red X slash
      g.fillStyle(0xff4d6d, 1);
      g.fillRect(ix + 4, iy - 3, 2, 2);
      g.fillRect(ix + 6, iy - 1, 2, 2);
      g.fillRect(ix + 8, iy + 1, 2, 2);
      g.fillRect(ix + 8, iy - 3, 2, 2);
      g.fillRect(ix + 4, iy + 1, 2, 2);
    } else {
      // Crisp cyan sound waves
      g.fillStyle(0x6ceeff, 1);
      g.fillRect(ix + 4, iy - 2, 1, 5);
      g.fillRect(ix + 6, iy - 4, 1, 2);
      g.fillRect(ix + 7, iy - 2, 1, 5);
      g.fillRect(ix + 6, iy + 3, 1, 2);
    }
  }

  private onHudUpdate(hud: HudSnapshot): void {
    if (this.portrait.texture.key !== hud.portraitKey) {
      this.portrait.setTexture(hud.portraitKey);
    }

    this.levelText.setText(`LV${hud.level}`);

    const hpRatio = Phaser.Math.Clamp(hud.hp / Math.max(1, hud.maxHp), 0, 1);
    const hpW = Math.round(124 * hpRatio);
    this.hpTargetRatio = hpRatio;
    if (hpRatio >= this.hpTrailRatio) {
      this.hpTrailRatio = hpRatio;
      this.hpTrailFill.width = hpW;
    }
    this.hpFill.width = hpW;
    this.hpHi.width = hpW;
    const hpColor = hpRatio < 0.3 ? COLORS.crimson : hpRatio < 0.55 ? COLORS.amber : 0x4fd147;
    this.hpFill.setFillStyle(hpColor, 1);
    this.hpHi.setFillStyle(hpRatio < 0.3 ? 0xff8a99 : hpRatio < 0.55 ? 0xffd780 : 0x8ef57d, 1);
    this.hpText.setText(`${Math.ceil(hud.hp)}/${hud.maxHp}`);
    this.lowHpActive = !hud.isDead && !hud.isVictory && hpRatio < 0.3;

    const xpRatio = Phaser.Math.Clamp(hud.xp / Math.max(1, hud.xpToNext), 0, 1);
    this.xpFill.width = Math.round(92 * xpRatio);
    this.xpFill.setFillStyle(hud.pendingTalentTier ? 0xffe066 : 0x429ee8, 1);

    this.updateResourceHud(hud.heroResource);

    if (hud.statusBuffs.length > 0) {
      this.statusBuffText.setVisible(true).setText(hud.statusBuffs.join(' '));
    } else {
      this.statusBuffText.setVisible(false);
    }

    // Hit-combo counter display (shift below resource + status buff rows to prevent overlap)
    const hasResource = hud.heroResource !== null;
    const hasBuffs = hud.statusBuffs.length > 0;
    const comboOffsetY = hasResource && hasBuffs ? 16 : 0;
    this.comboContainer.setY(comboOffsetY);
    if (hud.comboCount >= 2 && !hud.isDead) {
      this.comboContainer.setVisible(true);
      this.comboText.setText(`${hud.comboCount} HIT COMBO`);
      this.comboText.setTint(hud.comboCount >= 8 ? 0xffe47a : hud.comboCount >= 3 ? 0x85ffac : 0xffffff);
      this.comboTimerFill.width = Math.round(76 * hud.comboTimerRatio);
      this.comboTimerFill.setFillStyle(hud.comboCount >= 8 ? COLORS.gold : COLORS.felGreen, 1);
    } else {
      this.comboContainer.setVisible(false);
    }

    // Top-center Boss HUD (or Objective banner when Boss HUD is hidden)
    this.updateBossHud(hud.bossHud, hud.isDead || hud.isVictory);
    if (!hud.bossHud && !hud.isDead && !hud.isVictory && hud.objectiveText) {
      this.objectiveText.setVisible(true).setText(hud.objectiveText);
    } else {
      this.objectiveText.setVisible(false);
    }

    this.stageText.setText(`ACT ${hud.levelIndex + 1}: ${hud.levelName}`);
    this.roomText.setText(hud.coopLabel);
    this.foesText.setText(`FOES ${hud.enemiesDefeated}/${hud.totalEnemies}`);
    this.updateMuteVisuals(hud.muted);

    if (hud.heroId !== this.renderedHeroId || hud.abilities.length !== this.renderedSlotCount) {
      this.renderedHeroId = hud.heroId;
      this.renderedSlotCount = hud.abilities.length;
      this.rebuildAbilityDock(hud.abilities);
    }

    hud.abilities.forEach((ab: AbilityCooldownState, i: number) => {
      const slot = this.slots[i];
      if (!slot) return;
      if (slot.icon.texture.key !== ab.iconKey) {
        slot.icon.setTexture(ab.iconKey);
      }
      slot.nameLabel.setText(ab.shortName);

      if (ab.locked) {
        slot.cdMask.height = 34;
        slot.cdText.setText('L2').setTint(0xffb86c);
        slot.frame.setStrokeStyle(1, 0x4a5259, 1);
        slot.wasOnCd = false;
        slot.readyFlashMs = 0;
        return;
      }

      const onCd = ab.remainingMs > 50;
      if (slot.wasOnCd && !onCd) {
        slot.readyFlashMs = 260;
      }
      slot.wasOnCd = onCd;

      const ratio = onCd ? Phaser.Math.Clamp(ab.remainingMs / Math.max(1, ab.totalMs), 0, 1) : 0;
      slot.cdMask.height = Math.round(34 * ratio);
      slot.cdText.setText(onCd ? `${Math.ceil(ab.remainingMs / 1000)}` : '').setTint(0xffffff);
      if (slot.readyFlashMs > 0) {
        slot.frame.setStrokeStyle(2, 0xfff5b8, 1);
      } else {
        slot.frame.setStrokeStyle(1, ab.active ? COLORS.felBright : onCd ? 0x444c4d : 0x999e85, 1);
      }
    });

    this.renderTalentPicker(hud.isDead || hud.isVictory ? null : hud.pendingTalentTier, hud.heroId);

    const device = virtualInput.device;
    if (device !== this.hintDevice) {
      this.hintDevice = device;
      this.controlsHint.setText(CONTROL_HINTS[device]);
    }
    const confirm = CONFIRM_LABEL[device];

    if (hud.interactHint) {
      this.hintText.setVisible(true).setText(device === 'gamepad' ? hud.interactHint.replace('[F]', '[Y]') : hud.interactHint);
    } else {
      this.hintText.setVisible(false);
    }

    if (hud.isDead) {
      this.overlayBox.setVisible(true);
      this.overlayTitle.setText('FALLEN IN BATTLE').setTint(0xff6b7f);
      this.overlaySub.setText(hud.respawnBlocked ? 'ALLIES STILL FIGHTING - HOLD ON' : `PRESS ${confirm} TO RESPAWN`);
    } else if (hud.isVictory) {
      this.overlayBox.setVisible(true);
      if (hud.hasNextLevel) {
        const nextLevel = LEVELS[hud.levelIndex + 1];
        this.overlayTitle.setText(`ACT ${hud.levelIndex + 1} CLEARED!`).setTint(0xffe47a);
        this.overlaySub.setText(`PRESS ${confirm} FOR ACT ${hud.levelIndex + 2}: ${nextLevel ? nextLevel.name : 'NEXT'}`);
      } else {
        this.overlayTitle.setText(`${hud.levelName} CONQUERED!`).setTint(0xffe47a);
        this.overlaySub.setText(`PRESS ${confirm} TO PLAY AGAIN`);
      }
    } else {
      this.overlayBox.setVisible(false);
    }
  }
}
