import Phaser from 'phaser';
import { COLORS } from '../config/gameConfig';
import { audioSystem } from '../systems/AudioSystem';
import type { VFXSystem } from '../systems/VFXSystem';
import type { PlayableHero } from './Hero';

export class CheckpointShrine extends Phaser.GameObjects.Image {
  public activated = false;
  private vfx: VFXSystem;

  constructor(scene: Phaser.Scene, x: number, y: number, vfx: VFXSystem, textureKey = 'env_shrine') {
    super(scene, x, y, textureKey);
    this.vfx = vfx;
    this.setOrigin(0.5, 1).setDepth(22);
    scene.add.existing(this);
  }

  public isInRange(player: PlayableHero): boolean {
    return Phaser.Math.Distance.Between(this.x, this.y - 22, player.x, player.y) <= 56;
  }

  public interact(_player: PlayableHero, onCheckpoint: (x: number, y: number) => void): void {
    this.activated = true;
    onCheckpoint(this.x, this.y - 64);
    audioSystem.playChime();
    this.vfx.spawnShockwave(this.x, this.y - 8, COLORS.felBright, 1.3);
    this.vfx.spawnBurst(this.x, this.y - 24, COLORS.felBright, 14, 34);
    this.vfx.spawnFloatingText(this.x, this.y - 54, 'CHECKPOINT SAVED', 0x85ffac);
  }
}

export class RealmPortal extends Phaser.GameObjects.Image {
  public readonly labelText: Phaser.GameObjects.BitmapText;
  public locked = false;
  private unlockedLabel: string;

  constructor(scene: Phaser.Scene, x: number, y: number, textureKey: string, label: string) {
    super(scene, x, y, textureKey);
    this.unlockedLabel = label;
    this.setOrigin(0.5, 1).setDepth(21);
    scene.add.existing(this);

    this.labelText = scene.add
      .bitmapText(x, y - 96, 'pixel_font', label)
      .setOrigin(0.5)
      .setTint(0x9ce2ff)
      .setDepth(24);

    scene.tweens.add({
      targets: this.labelText,
      y: y - 101,
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut'
    });
  }

  public setLocked(locked: boolean, unlockedLabel?: string): void {
    if (unlockedLabel) this.unlockedLabel = unlockedLabel;
    this.locked = locked;
    if (locked) {
      this.setAlpha(0.38).setTint(0x6b7c93);
      this.labelText.setText('DEFEAT BOSS').setTint(0xff8fa3);
    } else {
      this.setAlpha(1).clearTint();
      this.labelText.setText(this.unlockedLabel).setTint(0x9ce2ff);
    }
  }

  public isInRange(player: PlayableHero): boolean {
    return Phaser.Math.Distance.Between(this.x, this.y - 38, player.x, player.y) <= 56;
  }

  public override destroy(fromScene?: boolean): void {
    if (this.labelText?.scene) this.labelText.destroy();
    super.destroy(fromScene);
  }
}
