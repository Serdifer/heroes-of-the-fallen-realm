import Phaser from 'phaser';
import type { RemotePlayerState } from './MultiplayerClient';

interface RemoteEntry {
  sprite: Phaser.GameObjects.Sprite;
  tag: Phaser.GameObjects.BitmapText;
  hpBg: Phaser.GameObjects.Rectangle;
  hpFill: Phaser.GameObjects.Rectangle;
}

const SLOT_TINTS = [0xffd25a, 0x62ff9e, 0x8cc8ff];
const HP_BAR_W = 34;
// Beyond this gap a remote player teleported (respawn, boss summon): snap instead of gliding across the map.
const SNAP_DISTANCE = 320;

/** Draws the other co-op players from their 20 Hz state: real animation frame, name tag and health bar. */
export class RemotePlayerRenderer {
  private readonly entries = new Map<string, RemoteEntry>();

  constructor(private readonly scene: Phaser.Scene) {}

  public update(players: RemotePlayerState[]): void {
    const seen = new Set<string>();
    for (const p of players) {
      // tex is empty until the player's first state tick arrives; nothing meaningful to draw yet.
      if (!p.tex || !this.scene.textures.exists(p.tex)) continue;
      seen.add(p.id);

      let entry = this.entries.get(p.id);
      if (!entry) {
        entry = this.createEntry(p);
        this.entries.set(p.id, entry);
      }
      const { sprite, tag, hpBg, hpFill } = entry;

      if (sprite.texture.key !== p.tex) sprite.setTexture(p.tex, 0);
      if (sprite.texture.has(String(p.frame))) sprite.setFrame(p.frame);

      if (Phaser.Math.Distance.Between(sprite.x, sprite.y, p.x, p.y) > SNAP_DISTANCE) {
        sprite.setPosition(p.x, p.y);
      } else {
        sprite.x = Phaser.Math.Linear(sprite.x, p.x, 0.35);
        sprite.y = Phaser.Math.Linear(sprite.y, p.y, 0.35);
      }
      sprite.setFlipX(p.flip).setAlpha(p.dead ? 0.3 : 0.92);

      tag.setText(p.dead ? `P${p.slot} DOWN` : `P${p.slot}`).setPosition(sprite.x, sprite.y - 68);
      hpBg.setPosition(sprite.x, sprite.y - 58).setVisible(!p.dead);
      hpFill
        .setPosition(sprite.x - HP_BAR_W / 2, sprite.y - 58)
        .setVisible(!p.dead);
      hpFill.width = Math.round(HP_BAR_W * Phaser.Math.Clamp(p.hp / Math.max(1, p.maxHp), 0, 1));
    }

    for (const [id, entry] of this.entries) {
      if (!seen.has(id)) {
        this.destroyEntry(entry);
        this.entries.delete(id);
      }
    }
  }

  public clear(): void {
    for (const entry of this.entries.values()) this.destroyEntry(entry);
    this.entries.clear();
  }

  private createEntry(p: RemotePlayerState): RemoteEntry {
    const sprite = this.scene.add.sprite(p.x, p.y, p.tex, 0).setDepth(39);
    const tag = this.scene.add
      .bitmapText(p.x, p.y - 68, 'pixel_font', `P${p.slot}`)
      .setOrigin(0.5)
      .setScale(0.95)
      .setTint(SLOT_TINTS[(p.slot - 1) % SLOT_TINTS.length])
      .setDepth(42);
    const hpBg = this.scene.add.rectangle(p.x, p.y - 58, HP_BAR_W + 2, 5, 0x0b0e17, 0.9).setDepth(41);
    const hpFill = this.scene.add
      .rectangle(p.x - HP_BAR_W / 2, p.y - 58, HP_BAR_W, 3, 0x52ff88, 1)
      .setOrigin(0, 0.5)
      .setDepth(42);
    return { sprite, tag, hpBg, hpFill };
  }

  private destroyEntry(entry: RemoteEntry): void {
    entry.sprite.destroy();
    entry.tag.destroy();
    entry.hpBg.destroy();
    entry.hpFill.destroy();
  }
}
