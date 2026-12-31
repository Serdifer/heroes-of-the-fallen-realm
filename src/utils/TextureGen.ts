import Phaser from 'phaser';
import { generateNewHeroSprites } from './HeroSpritesGen';
import { generateLevelMechanicsArt } from './LevelMechanicsGen';
import { generateBossSprites } from './BossSpritesGen';

/**
 * Optional custom spritesheet swap hook for Phase 5 / custom art drops.
 * Place PNG files under `public/assets/` and register entries here to override
 * any procedural texture without changing gameplay code.
 */
export interface SpriteOverrideEntry {
  key: string;
  url: string;
  frameWidth?: number;
  frameHeight?: number;
}

export const ASSET_OVERRIDES: SpriteOverrideEntry[] = [
  // Example:
  // { key: 'shadow_hunter', url: '/assets/shadow_hunter.png', frameWidth: 48, frameHeight: 44 }
];

export function preloadAssetOverrides(scene: Phaser.Scene): void {
  for (const entry of ASSET_OVERRIDES) {
    if (entry.frameWidth && entry.frameHeight) {
      scene.load.spritesheet(entry.key, entry.url, {
        frameWidth: entry.frameWidth,
        frameHeight: entry.frameHeight
      });
    } else {
      scene.load.image(entry.key, entry.url);
    }
  }
}

class PixelCanvas {
  public readonly w: number;
  public readonly h: number;
  private pixels: Array<string | null>;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.pixels = new Array<string | null>(w * h).fill(null);
  }

  public px(x: number, y: number, color: string): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    this.pixels[iy * this.w + ix] = color;
  }

  public get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.pixels[y * this.w + x];
  }

  public rect(x: number, y: number, w: number, h: number, color: string): void {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    for (let yy = y0; yy < y0 + h; yy++) {
      for (let xx = x0; xx < x0 + w; xx++) {
        this.px(xx, yy, color);
      }
    }
  }

  public line(x0: number, y0: number, x1: number, y1: number, color: string, thick = 1): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      if (thick <= 1) this.px(ix0, iy0, color);
      else this.rect(ix0, iy0, thick, thick, color);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  public ellipse(cx: number, cy: number, rx: number, ry: number, color: string): void {
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
      for (let x = -Math.ceil(rx); x <= Math.ceil(rx); x++) {
        if ((x * x) / (rx * rx + 0.05) + (y * y) / (ry * ry + 0.05) <= 1) {
          this.px(cx + x, cy + y, color);
        }
      }
    }
  }

  public outline(color = '#0b0e17'): void {
    const snap = this.pixels.slice();
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (snap[y * this.w + x] !== null) continue;
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < this.w && ny < this.h && snap[ny * this.w + nx] !== null) {
            this.pixels[y * this.w + x] = color;
            break;
          }
        }
      }
    }
  }

  public blit(ctx: CanvasRenderingContext2D, ox = 0, oy = 0): void {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const c = this.pixels[y * this.w + x];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }
}

function makeTex(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: PixelCanvas) => void): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`TextureGen failed to create ${key}`);
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);
  const grid = new PixelCanvas(w, h);
  draw(grid);
  grid.blit(ctx, 0, 0);
  tex.refresh();
}

function makeSheet(
  scene: Phaser.Scene,
  key: string,
  fw: number,
  fh: number,
  count: number,
  drawFrame: (g: PixelCanvas, frame: number) => void
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, fw * count, fh);
  if (!tex) throw new Error(`TextureGen failed to create sheet ${key}`);
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, fw * count, fh);

  for (let i = 0; i < count; i++) {
    const grid = new PixelCanvas(fw, fh);
    drawFrame(grid, i);
    grid.blit(ctx, i * fw, 0);
    tex.add(i, 0, i * fw, 0, fw, fh);
  }
  tex.refresh();
}

// Compact crisp 5x7 retro bitmap font glyphs (rendered into 7x9 outlined cells)
const FONT_CHARS = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/:+-.!%[]';
const FONT_GLYPHS: Record<string, string[]> = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '[': ['01110', '01000', '01000', '01000', '01000', '01000', '01110'],
  ']': ['01110', '00010', '00010', '00010', '00010', '00010', '01110']
};

export class TextureGen {
  public static generateAll(scene: Phaser.Scene): void {
    this.createRetroBitmapFont(scene);
    this.createTitleLogoAndDroplet(scene);
    this.createBackgrounds(scene);
    this.createEnvironmentAndBridge(scene);
    this.createHudArt(scene);
    this.createVFX(scene);
    this.createFrostSorceressArt(scene);
    generateNewHeroSprites(scene);
    generateLevelMechanicsArt(scene);
    generateBossSprites(scene);
    this.createShadowHunterSheet(scene, false);
    this.createShadowHunterSheet(scene, true);
    this.createBridgeSentinelSheet(scene);
    this.createCrawlerSheet(scene);
    this.createWispSheet(scene);
  }

  private static createRetroBitmapFont(scene: Phaser.Scene): void {
    const cellW = 7;
    const cellH = 9;
    const cols = 16;
    const rows = Math.ceil(FONT_CHARS.length / cols);

    makeTex(scene, 'pixel_font_img', cols * cellW, rows * cellH, (g) => {
      for (let idx = 0; idx < FONT_CHARS.length; idx++) {
        const ch = FONT_CHARS[idx];
        const rowsData = FONT_GLYPHS[ch] ?? FONT_GLYPHS[' '];
        const ox = (idx % cols) * cellW;
        const oy = Math.floor(idx / cols) * cellH;

        const cell = new PixelCanvas(cellW, cellH);
        for (let r = 0; r < 7; r++) {
          for (let c = 0; c < 5; c++) {
            if (rowsData[r][c] === '1') {
              cell.px(c + 1, r + 1, '#ffffff');
            }
          }
        }
        cell.outline('#0a0d16');
        for (let y = 0; y < cellH; y++) {
          for (let x = 0; x < cellW; x++) {
            const col = cell.get(x, y);
            if (col) g.px(ox + x, oy + y, col);
          }
        }
      }
    });

    if (!scene.cache.bitmapFont.exists('pixel_font')) {
      const config: Phaser.Types.GameObjects.BitmapText.RetroFontConfig = {
        image: 'pixel_font_img',
        width: cellW,
        height: cellH,
        chars: FONT_CHARS,
        charsPerRow: cols,
        'offset.x': 0,
        'offset.y': 0,
        'spacing.x': 0,
        'spacing.y': 0,
        lineSpacing: 2
      };
      scene.cache.bitmapFont.add('pixel_font', Phaser.GameObjects.RetroFont.Parse(scene, config));
    }
  }

  private static createTitleLogoAndDroplet(scene: Phaser.Scene): void {
    // 1. Glowing Blue Squared Pixel Droplet (14x18) — 3 of these hover inside the hexagonal O!
    makeTex(scene, 'fx_blue_droplet', 14, 18, (g) => {
      // Soft squared pixel outer halo
      g.rect(5, 1, 4, 3, '#1752a8');
      g.rect(3, 4, 8, 4, '#1b64c9');
      g.rect(2, 7, 10, 8, '#1b64c9');
      g.rect(3, 15, 8, 2, '#14448c');

      // Crisp squared-off glowing cyan-blue droplet silhouette
      g.rect(6, 2, 2, 3, '#6ee8ff');
      g.rect(5, 4, 4, 3, '#42c6ff');
      g.rect(3, 7, 8, 7, '#2998ff');
      g.rect(4, 14, 6, 2, '#1f70d6');

      // Bright square-faceted specular inner core
      g.rect(4, 7, 6, 5, '#6ce8ff');
      g.rect(5, 8, 4, 3, '#d6fbff');
      g.rect(5, 8, 2, 2, '#ffffff');
      g.rect(6, 4, 2, 2, '#c2f7ff');
    });

    // 2. Forged Metallic Silver & Blue "HEROES" Pixel Logo with a HEXAGON in the O (384x94)
    // Letter centers for H, E, R, [HEX O], E, S — the O center is at x = 210, y = 47!
    makeTex(scene, 'title_heroes_logo', 384, 94, (g) => {
      const mask = new Uint8Array(384 * 94);
      const setMask = (x: number, y: number, w: number, h: number): void => {
        const x0 = Math.round(x);
        const y0 = Math.round(y);
        for (let yy = y0; yy < y0 + h; yy++) {
          for (let xx = x0; xx < x0 + w; xx++) {
            if (xx >= 0 && yy >= 0 && xx < 384 && yy < 94) {
              mask[yy * 384 + xx] = 1;
            }
          }
        }
      };

      const topY = 18;
      const letH = 58;
      const stroke = 11;

      // H (x = 14..58)
      setMask(14, topY, stroke, letH);
      setMask(47, topY, stroke, letH);
      setMask(14, topY + 23, 44, 11);
      // Serif flared tips
      setMask(11, topY, 17, 5);
      setMask(44, topY, 17, 5);
      setMask(11, topY + letH - 5, 17, 5);
      setMask(44, topY + letH - 5, 17, 5);

      // E (x = 70..112)
      setMask(70, topY, stroke, letH);
      setMask(70, topY, 42, 11);
      setMask(70, topY + 23, 35, 10);
      setMask(70, topY + letH - 11, 42, 11);
      setMask(67, topY, 14, 5);
      setMask(67, topY + letH - 5, 14, 5);

      // R (x = 123..167)
      setMask(123, topY, stroke, letH);
      setMask(123, topY, 36, 11);
      setMask(151, topY + 4, 11, 24);
      setMask(123, topY + 24, 36, 10);
      setMask(120, topY, 14, 5);
      setMask(120, topY + letH - 5, 14, 5);
      // Diagonal sweeping leg of R
      for (let i = 0; i < 28; i++) {
        setMask(141 + Math.round(i * 0.72), topY + 30 + i, 12, 4);
      }

      // [HEXAGON O] centered at (210, 47) — bold forged regular pointed-top hexagon frame!
      const hx = 210;
      const hy = 47;
      const outerR = 39;
      const innerR = 27;
      const inHex = (px: number, py: number, r: number): boolean => {
        const dx = Math.abs(px - hx);
        const dy = Math.abs(py - hy);
        // Pointed-top regular hexagon distance metric
        return dx <= r * 0.866 && dx * 0.5 + dy * 0.866 <= r * 0.866;
      };
      for (let y = 4; y < 90; y++) {
        for (let x = 166; x < 254; x++) {
          if (inHex(x, y, outerR) && !inHex(x, y, innerR)) {
            mask[y * 384 + x] = 2; // 2 = hexagon special blue-silver highlight
          }
        }
      }

      // E (x = 262..304)
      setMask(262, topY, stroke, letH);
      setMask(262, topY, 42, 11);
      setMask(262, topY + 23, 35, 10);
      setMask(262, topY + letH - 11, 42, 11);
      setMask(259, topY, 14, 5);
      setMask(259, topY + letH - 5, 14, 5);

      // S (x = 316..362)
      setMask(318, topY, 42, 11);
      setMask(316, topY + 4, stroke, 24);
      setMask(318, topY + 23, 42, 11);
      setMask(351, topY + 28, stroke, 25);
      setMask(316, topY + letH - 11, 44, 11);

      // Fill interior of the hexagonal O with deep sapphire glowing chamber backdrop
      for (let y = 10; y < 84; y++) {
        for (let x = 172; x < 248; x++) {
          if (inHex(x, y, innerR)) {
            const dist = Math.hypot(x - hx, y - hy) / innerR;
            const col = dist < 0.45 ? '#12386e' : dist < 0.78 ? '#0c244a' : '#081630';
            g.px(x, y, col);
          }
        }
      }

      // Shade every masked pixel with classic 16-bit metallic silver-and-blue chrome bevels!
      for (let y = 1; y < 93; y++) {
        for (let x = 1; x < 383; x++) {
          const m = mask[y * 384 + x];
          if (m === 0) continue;

          const topEdge = mask[(y - 1) * 384 + x] === 0;
          const botEdge = mask[(y + 1) * 384 + x] === 0;
          const leftEdge = mask[y * 384 + (x - 1)] === 0;
          const rightEdge = mask[y * 384 + (x + 1)] === 0;

          // Inner rim of the hexagon glows bright ice-cyan!
          const nearHexInner = m === 2 && inHex(x, y, innerR + 2.6);

          let col: string;
          if (nearHexInner) {
            col = inHex(x, y, innerR + 1.4) ? '#8ef2ff' : '#32b8ff';
          } else if (topEdge || leftEdge) {
            col = '#ffffff';
          } else if (botEdge || rightEdge) {
            col = '#1d3963';
          } else {
            // Classic SNES chrome horizon reflection split (silver top -> ice glint -> metallic sapphire blue bottom)
            const relY = (y - 12) / 68;
            if (relY < 0.18) col = '#eef7ff';
            else if (relY < 0.36) col = '#c5daec';
            else if (relY < 0.47) col = '#8fb4d6';
            else if (relY < 0.51) col = '#e8fbff'; // sharp chrome glint band!
            else if (relY < 0.68) col = '#4a82bd';
            else if (relY < 0.84) col = '#315c94';
            else col = '#1f3f70';
            // Subtle pixel dithering shimmer
            if ((x + y) % 5 === 0 && relY >= 0.51 && relY < 0.72) col = '#6ba8e0';
          }
          g.px(x, y, col);
        }
      }

      // Crisp dark outline + subtle cyan drop aura
      g.outline('#070c18');
    });
  }

  private static createBackgrounds(scene: Phaser.Scene): void {
    // 1. Deep Moonlit Twilight Sky (#0b1324 -> #1c2d42) + Large Cratered Pixel Moon
    makeTex(scene, 'bg_sky', 480, 270, (g) => {
      const bands = ['#0b1324', '#0e172a', '#111c31', '#142138', '#18273d', '#1c2d42'];
      const bandH = Math.ceil(270 / bands.length);
      for (let i = 0; i < bands.length; i++) {
        const y0 = i * bandH;
        g.rect(0, y0, 480, bandH, bands[i]);
        if (i > 0) {
          for (let x = 0; x < 480; x++) {
            if (x % 2 === 0) g.px(x, y0, bands[i - 1]);
            if (x % 4 === 1) g.px(x, y0 + 1, bands[i - 1]);
            if (x % 4 === 2) g.px(x, y0 - 1, bands[i]);
            if (x % 4 === 0) g.px(x, y0 + 2, bands[i - 1]);
          }
        }
      }

      // Crisp pixel stars (1px specks + 4-point twinkling crosses)
      const stars: Array<[number, number, boolean]> = [
        [135, 18, true], [160, 48, false], [216, 62, true], [235, 18, false],
        [278, 12, true], [302, 42, false], [356, 22, false], [412, 34, true],
        [92, 44, false], [148, 72, false], [255, 38, false], [332, 16, false],
        [198, 12, false], [285, 58, false], [440, 18, false], [118, 28, false]
      ];
      for (const [sx, sy, cross] of stars) {
        g.px(sx, sy, '#e4f0f7');
        if (cross) {
          g.px(sx - 1, sy, '#7c96b2');
          g.px(sx + 1, sy, '#7c96b2');
          g.px(sx, sy - 1, '#7c96b2');
          g.px(sx, sy + 1, '#7c96b2');
        }
      }

      // Large textured 16-bit Pixel Moon (upper left-center matching inspiration)
      const mx = 180;
      const my = 32;
      // Subtle pixel halo
      for (let dy = -22; dy <= 22; dy++) {
        for (let dx = -22; dx <= 22; dx++) {
          const d = Math.hypot(dx, dy);
          if (d <= 21 && d > 15 && (dx + dy) % 2 === 0) g.px(mx + dx, my + dy, '#243a54');
        }
      }
      g.ellipse(mx, my, 15, 15, '#c8d4dc');
      g.ellipse(mx - 1, my - 1, 13, 13, '#e2ebf0');
      // Moon craters
      g.ellipse(mx - 4, my - 3, 4, 3, '#aebcc7');
      g.ellipse(mx + 5, my + 3, 4, 4, '#a2b2bf');
      g.ellipse(mx - 3, my + 6, 3, 2, '#99aab8');
      g.ellipse(mx + 3, my - 6, 2, 2, '#b8c6d1');
      g.px(mx - 5, my - 4, '#92a3b3');
      g.px(mx + 6, my + 4, '#8d9eae');
    });

    // 2. Distant Moonlit Ruin Silhouettes, Cliffs & Broken Aqueduct Arches (480x270 tileable)
    makeTex(scene, 'bg_ruins_far', 480, 270, (g) => {
      // Distant misty canyon mountain range
      for (let x = 0; x < 480; x++) {
        const h = Math.round(118 + Math.sin(x * 0.018) * 24 + Math.cos(x * 0.044) * 12);
        for (let y = h; y < 270; y++) {
          const col = y < h + 4 ? '#23384f' : y < h + 28 ? '#18293d' : '#111e2e';
          g.px(x, y, col);
        }
      }

      // Tall distant weathered fluted columns & broken stone aqueducts (matching Option 3 inspiration!)
      const drawColumn = (cx: number, topY: number, w: number, h: number): void => {
        g.rect(cx, topY, w, h, '#283d52');
        g.rect(cx, topY, 2, h, '#3b5670'); // moonlit left edge
        g.rect(cx + w - 2, topY, 2, h, '#192838'); // deep right shadow
        // Capital block
        g.rect(cx - 2, topY, w + 4, 4, '#3c5770');
        g.rect(cx - 1, topY + 4, w + 2, 2, '#1c2c3d');
        // Mossy pixel tufts on top
        g.rect(cx - 1, topY - 1, Math.floor(w * 0.6), 2, '#325c42');
      };

      drawColumn(92, 60, 14, 120);
      drawColumn(156, 86, 12, 100);
      drawColumn(264, 72, 12, 115);

      // Grand broken multi-arch stone aqueduct on right side
      const ax = 300;
      const ay = 44;
      drawColumn(ax + 6, ay + 18, 16, 140);
      drawColumn(ax + 54, ay + 12, 16, 146);
      drawColumn(ax + 102, ay + 4, 16, 154);

      // Stone aqueduct entablature & arches
      g.rect(ax, ay + 6, 124, 12, '#2c4257');
      g.rect(ax, ay + 5, 124, 2, '#486580');
      g.rect(ax + 2, ay + 4, 58, 2, '#376647'); // top moss

      const drawArchCutout = (cx: number, topY: number, r: number): void => {
        for (let dx = -r; dx <= r; dx++) {
          const arcY = Math.round(topY + r - Math.sqrt(Math.max(0, r * r - dx * dx)));
          g.rect(cx + dx, arcY - 2, 1, 3, '#44607a');
          g.rect(cx + dx, arcY + 1, 1, 3, '#192738');
        }
      };
      drawArchCutout(ax + 38, ay + 18, 16);
      drawArchCutout(ax + 86, ay + 14, 16);

      // Mid-ground rocky moss-capped cliffs flanking the gorge
      for (let x = 0; x < 195; x++) {
        const yTop = Math.round(115 + Math.max(0, (x - 85) * 0.42) + Math.sin(x * 0.08) * 3);
        for (let y = yTop; y < 270; y++) {
          g.px(x, y, y < yTop + 3 ? '#376944' : y < yTop + 14 ? '#25394d' : '#182738');
        }
      }
      for (let x = 315; x < 480; x++) {
        const yTop = Math.round(112 + Math.max(0, (395 - x) * 0.42) + Math.cos(x * 0.07) * 3);
        for (let y = yTop; y < 270; y++) {
          g.px(x, y, y < yTop + 3 ? '#376944' : y < yTop + 14 ? '#25394d' : '#182738');
        }
      }
    });
  }

  private static createEnvironmentAndBridge(scene: Phaser.Scene): void {
    // 1. Warm Weathered Mossy Stone Block (16x16) — warm olive-gray bricks + forest moss
    makeTex(scene, 'tile_moss_stone', 16, 16, (g) => {
      g.rect(0, 0, 16, 16, '#212624');
      const brick = (x: number, y: number, w: number, h: number, base: string, hi: string): void => {
        g.rect(x, y, w, h, base);
        g.rect(x, y, w - 1, 1, hi);
        g.px(x + 2, y + 2, '#7d7e66');
        g.rect(x, y + h - 1, w, 1, '#2c312c');
        g.rect(x + w - 1, y, 1, h, '#2c312c');
      };
      brick(0, 4, 8, 6, '#5c604f', '#85856c');
      brick(8, 4, 8, 6, '#4f5446', '#74765f');
      brick(0, 10, 5, 6, '#4b5043', '#6c6e5a');
      brick(5, 10, 8, 6, '#5a5e4e', '#7e7f68');
      brick(13, 10, 3, 6, '#484d41', '#696b58');

      // Lush multi-tone pixel forest moss cap
      g.rect(0, 0, 16, 3, '#4c7e35');
      g.rect(0, 0, 16, 1, '#75b046');
      for (let x = 0; x < 16; x++) {
        if (x % 3 === 0) g.px(x, 0, '#9bd45d');
        const hang = 2 + ((x * 7 + 2) % 4);
        g.rect(x, 2, 1, hang, x % 2 === 0 ? '#3a662e' : '#5b943c');
        g.px(x, 2 + hang, '#1e3621');
      }
    });

    // 2. Rich Seamless Carved Ashlar Masonry (128x128 — replaces tiny plain squares!)
    makeTex(scene, 'tile_stone_deep', 128, 128, (g) => {
      g.rect(0, 0, 128, 128, '#13191d');
      const courses = [
        { y: 0, h: 32, widths: [36, 28, 40, 24] },
        { y: 32, h: 32, widths: [26, 42, 30, 30] },
        { y: 64, h: 32, widths: [40, 24, 34, 30] },
        { y: 96, h: 32, widths: [30, 36, 26, 36] }
      ];
      const baseShades = ['#364042', '#2f383a', '#3b4546', '#2a3335'];
      let seed = 1337;
      const rand = (): number => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let ci = 0; ci < courses.length; ci++) {
        const course = courses[ci];
        let x = 0;
        for (let bi = 0; bi < course.widths.length; bi++) {
          const bw = course.widths[bi];
          const by = course.y;
          const bh = course.h;
          const shade = baseShades[(ci + bi) % baseShades.length];
          // Block body leaving 2px dark mortar seam
          g.rect(x + 1, by + 1, bw - 2, bh - 2, shade);
          // Chiseled upper-left highlight bevel
          g.rect(x + 1, by + 1, bw - 3, 2, '#536062');
          g.rect(x + 1, by + 1, 2, bh - 3, '#485456');
          // Lower-right shadow edge
          g.rect(x + 2, by + bh - 3, bw - 3, 2, '#1e2527');
          g.rect(x + bw - 3, by + 2, 2, bh - 3, '#222a2c');
          // Weathered surface speckles
          for (let s = 0; s < 10; s++) {
            const sx = x + 3 + Math.floor(rand() * Math.max(1, bw - 6));
            const sy = by + 3 + Math.floor(rand() * Math.max(1, bh - 6));
            g.px(sx, sy, rand() > 0.5 ? '#262e30' : '#4a5759');
          }
          // Occasional carved crack
          if ((ci + bi) % 2 === 0) {
            const cx = x + 6 + Math.floor(rand() * Math.max(1, bw - 14));
            g.line(cx, by + 3, cx + 4, by + 11, '#181f21', 1);
            g.line(cx + 4, by + 11, cx + 2, by + 18, '#181f21', 1);
          }
          // Subtle hanging moss tuft along top mortar seam
          if (rand() > 0.55) {
            const mx = x + 4 + Math.floor(rand() * Math.max(1, bw - 12));
            g.rect(mx, by + 1, 5, 2, '#41733b');
            g.px(mx + 2, by + 3, '#2c522a');
          }
          x += bw;
        }
      }
    });

    // 3. Elevated Mossy Ruin Ledge / One-Way Platform (16x10)
    makeTex(scene, 'tile_ledge', 16, 10, (g) => {
      g.rect(0, 2, 16, 5, '#595d4d');
      g.rect(0, 2, 16, 1, '#85856c');
      g.rect(0, 6, 16, 1, '#2a2f2b');
      g.rect(0, 0, 16, 2, '#5a943d');
      for (let x = 0; x < 16; x += 3) g.px(x, 0, '#8ec953');
      // Stone underside corbels & hanging moss
      g.rect(2, 7, 3, 3, '#3c423a');
      g.rect(11, 7, 3, 3, '#3c423a');
      g.px(7, 7, '#3f6e31');
      g.px(7, 8, '#284723');
    });

    // 4. Signature Moonlit Stone Arch Bridge Span (160x72) — matching Option 3 centerpiece!
    makeTex(scene, 'prop_bridge_arch', 160, 72, (g) => {
      // Top mossy stone deck & decorative carved parapet strip
      g.rect(0, 0, 160, 12, '#5d6050');
      g.rect(0, 0, 160, 2, '#8b8b72');
      g.rect(0, 4, 160, 1, '#2f342f');
      g.rect(0, 10, 160, 2, '#2a2f2b');
      // Carved diamond/circle parapet reliefs along bridge face
      for (let x = 6; x < 154; x += 12) {
        g.rect(x, 6, 7, 3, '#474c41');
        g.rect(x + 1, 6, 5, 1, '#757762');
        g.px(x + 3, 7, '#2d332e');
      }

      // Solid spandrel masonry above the arch curve
      const cx = 80;
      const archR = 76;
      const archCenterY = 88;
      for (let x = 0; x < 160; x++) {
        const dx = x - cx;
        const innerY = Math.round(archCenterY - Math.sqrt(Math.max(0, archR * archR - dx * dx)));
        for (let y = 12; y < Math.min(72, innerY); y++) {
          const isRim = y >= innerY - 6;
          const mortar = (y % 6 === 0) || ((x + Math.floor(y / 6) * 5) % 10 === 0);
          const col = isRim
            ? y === innerY - 1
              ? '#1a1f20'
              : y === innerY - 6
                ? '#83836b'
                : '#5a5e4d'
            : mortar
              ? '#272c29'
              : (x + y) % 5 === 0
                ? '#686b58'
                : '#4d5244';
          g.px(x, y, col);
        }
      }

      // Ornamental carved scroll reliefs in left & right bridge spandrels
      const drawScroll = (sx: number, sy: number): void => {
        g.ellipse(sx, sy, 6, 5, '#333832');
        g.ellipse(sx, sy, 4, 3, '#616453');
        g.ellipse(sx, sy, 2, 1, '#2b302c');
      };
      drawScroll(22, 22);
      drawScroll(138, 22);

      // Draped mossy vines hanging over the bridge edge
      const vineXs = [10, 14, 24, 42, 46, 78, 114, 134, 146];
      vineXs.forEach((vx, idx) => {
        g.rect(vx - 3, 0, 7, 3, '#578c3a');
        g.rect(vx - 2, 0, 5, 1, '#82bd4c');
        const len = 8 + ((idx * 7) % 14);
        for (let vy = 2; vy < len; vy++) {
          g.px(vx + Math.round(Math.sin(vy * 0.5) * 1), vy, vy % 3 === 0 ? '#6ca842' : '#3a662d');
        }
      });
    });

    // 5. Layered Animated Waterfall Strip (28x28 tileable)
    makeTex(scene, 'tile_waterfall', 28, 28, (g) => {
      for (let x = 2; x < 26; x++) {
        const edge = x < 4 || x > 23;
        const center = x >= 8 && x <= 19;
        for (let y = 0; y < 28; y++) {
          if (edge && (x + y) % 2 === 0) continue;
          g.px(x, y, center ? '#6eb8db' : '#407da3');
        }
      }
      // Crisp foaming white-cyan vertical streaks
      g.rect(6, 2, 2, 12, '#b8ecf7');
      g.rect(12, 0, 3, 16, '#dff9ff');
      g.rect(18, 6, 2, 14, '#a6e1f2');
      g.rect(10, 18, 2, 8, '#eafcff');
      g.rect(21, 14, 1, 10, '#c2f0fa');
    });

    // 6. Floating Faceted Emerald Crystals (Large 24x40 & Small 14x24)
    const drawCrystal = (g: PixelCanvas, w: number, h: number): void => {
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      const rx = Math.floor(w * 0.34);
      const ry = Math.floor(h * 0.42);

      // Subtle dithered emerald glow aura around crystal
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const d = Math.hypot((x - cx) / (rx + 4), (y - cy) / (ry + 4));
          if (d < 1.0 && (x + y) % 2 === 0) {
            g.px(x, y, d < 0.72 ? '#238c4e' : '#164d36');
          }
        }
      }

      // Faceted hexagonal gemstone silhouette
      for (let y = cy - ry; y <= cy + ry; y++) {
        const ny = Math.abs(y - cy) / ry;
        const hw = Math.max(0, Math.round(rx * (ny < 0.45 ? 1 : (1 - ny) / 0.55)));
        for (let x = cx - hw; x <= cx + hw; x++) {
          let col = '#27b85c';
          if (x < cx - Math.floor(hw * 0.25)) col = '#7aff9f';
          else if (x < cx + Math.floor(hw * 0.2)) col = '#44e378';
          else col = '#178244';
          if (y > cy + Math.floor(ry * 0.35)) col = x < cx ? '#209e51' : '#115e35';
          g.px(x, y, col);
        }
      }
      // Bright specular core ridge
      g.rect(cx - 1, cy - Math.floor(ry * 0.48), 2, Math.floor(ry * 0.75), '#e3fff0');
      g.px(cx - Math.floor(rx * 0.5), cy - Math.floor(ry * 0.2), '#d2ffe6');
      g.outline('#0c2920');
    };

    makeTex(scene, 'prop_crystal_lg', 24, 40, (g) => drawCrystal(g, 24, 40));
    makeTex(scene, 'prop_crystal_sm', 14, 24, (g) => drawCrystal(g, 14, 24));

    // 7. Foreground Overgrown Stone Column & Hanging Vines (24x84)
    makeTex(scene, 'prop_column', 24, 84, (g) => {
      g.rect(5, 8, 14, 70, '#4f5446');
      g.rect(6, 8, 4, 70, '#787a63');
      g.rect(15, 8, 4, 70, '#303630');
      g.rect(2, 2, 20, 6, '#6e705c');
      g.rect(2, 2, 20, 2, '#94947a');
      g.rect(2, 78, 20, 6, '#484d41');
      // Hanging moss vines
      g.rect(3, 0, 10, 3, '#528737');
      for (let y = 3; y < 44; y++) {
        const vx = 7 + Math.round(Math.sin(y * 0.22) * 3);
        g.px(vx, y, y % 3 === 0 ? '#74b046' : '#39632c');
      }
      g.outline('#12171a');
    });

    // 8. Ancient Observatory Checkpoint Shrine (28x38)
    makeTex(scene, 'prop_shrine', 28, 38, (g) => {
      g.rect(4, 30, 20, 8, '#4e5245');
      g.rect(6, 24, 16, 6, '#696c59');
      g.rect(6, 24, 16, 1, '#94947a');
      // Floating emerald shrine gem
      for (let dy = -7; dy <= 7; dy++) {
        const hw = Math.max(0, 5 - Math.abs(dy));
        for (let dx = -hw; dx <= hw; dx++) {
          g.px(14 + dx, 14 + dy, dx < 0 ? '#85ffac' : '#2ed46a');
        }
      }
      g.rect(13, 11, 2, 6, '#ebfff4');
      g.outline('#0d1417');
    });

    // 9. Weathered War Standard Banner (28x64) — crisp 16-bit iron pole, bronze bar & draped cloth
    makeTex(scene, 'prop_banner', 28, 64, (g) => {
      // Dark iron pole & spear finial
      g.rect(13, 4, 2, 60, '#4f5761');
      g.rect(13, 4, 1, 60, '#788491');
      g.rect(12, 1, 4, 4, '#b8c4cf');
      g.rect(13, 0, 2, 2, '#eef7ff');
      // Ornate bronze crossbar with finials
      g.rect(3, 10, 22, 3, '#8c6e3b');
      g.rect(3, 10, 22, 1, '#d9b56a');
      g.rect(1, 9, 3, 5, '#b88f4c');
      g.rect(24, 9, 3, 5, '#b88f4c');
      // Hanging cloth body (neutral light cloth so setTint(lm.color) dyes it cleanly per Act!)
      g.rect(6, 13, 16, 36, '#b8bcc4');
      // Vertical cloth fold shading & worn weave
      g.rect(6, 13, 2, 34, '#7d828c');
      g.rect(10, 13, 3, 36, '#d9dde6');
      g.rect(15, 13, 2, 35, '#9da2ad');
      g.rect(20, 13, 2, 33, '#6e737d');
      // Gold embroidered trim & center diamond crest
      g.rect(6, 13, 16, 2, '#d9b56a');
      g.rect(6, 46, 16, 2, '#a38042');
      g.rect(12, 25, 4, 10, '#d9b56a');
      g.rect(10, 28, 8, 4, '#d9b56a');
      g.rect(13, 27, 2, 6, '#f5e1a4');
      // Tattered forked tail hem
      g.rect(6, 48, 5, 8, '#9da2ad');
      g.rect(7, 56, 3, 3, '#7d828c');
      g.rect(17, 48, 5, 7, '#9da2ad');
      g.rect(18, 55, 3, 4, '#7d828c');
      g.rect(12, 48, 4, 3, '#6e737d');
      g.outline('#0c1017');
    });

    // 10. Carved Stone & Wrought-Iron Brazier (24x44) — crisp pixel base for animated flames
    makeTex(scene, 'prop_brazier', 24, 44, (g) => {
      // Stepped carved stone plinth
      g.rect(3, 36, 18, 8, '#464d4a');
      g.rect(3, 36, 18, 2, '#737a72');
      g.rect(5, 28, 14, 8, '#3b4240');
      g.rect(6, 28, 4, 8, '#626962');
      g.rect(14, 28, 4, 8, '#292e2e');
      // Iron stem & riveted fire bowl
      g.rect(9, 18, 6, 10, '#363c45');
      g.rect(10, 18, 2, 10, '#5d6775');
      g.rect(3, 10, 18, 8, '#2d333b');
      g.rect(5, 18, 14, 3, '#22262e');
      g.rect(3, 10, 18, 2, '#626d7d');
      // Rivets & iron ring
      for (const rx of [6, 11, 16]) {
        g.rect(rx, 13, 2, 2, '#8a97a8');
      }
      // Glowing ember bed inside bowl
      g.rect(5, 8, 14, 3, '#ff6b24');
      g.rect(7, 7, 10, 2, '#ffae33');
      g.rect(9, 7, 6, 1, '#fff099');
      // Moss accent on stone base
      g.rect(4, 35, 5, 2, '#4a7a36');
      g.px(16, 36, '#39632c');
      g.outline('#0c1017');
    });

    // 11. Carved Ancient Rune Obelisk (26x76) — weathered milestone monolith
    makeTex(scene, 'prop_obelisk', 26, 76, (g) => {
      // Wide stone base plinth
      g.rect(2, 64, 22, 12, '#3d4547');
      g.rect(2, 64, 22, 2, '#6e7675');
      g.rect(4, 58, 18, 6, '#4c5454');
      g.rect(4, 58, 18, 1, '#828a86');
      // Tapered weathered stone shaft
      g.rect(5, 16, 16, 42, '#495254');
      g.rect(6, 16, 5, 42, '#6f7877'); // moonlit left facet
      g.rect(16, 16, 5, 42, '#2c3336'); // deep right facet
      // Tapered pyramidion apex
      for (let y = 2; y < 16; y++) {
        const hw = Math.max(1, Math.round(1 + ((y - 2) / 14) * 7));
        g.rect(13 - hw, y, hw * 2, 1, '#586263');
        g.rect(13 - hw, y, Math.max(1, Math.floor(hw * 0.6)), 1, '#86908d');
        g.rect(13 + 1, y, Math.max(1, hw - 1), 1, '#31383b');
      }
      // Chipped stone cracks
      g.line(7, 26, 10, 32, '#1f2529', 1);
      g.line(16, 40, 19, 46, '#1f2529', 1);
      g.rect(6, 48, 3, 2, '#2b3236');
      // Subtle moss on base
      g.rect(3, 62, 6, 3, '#4a7a36');
      g.rect(16, 63, 4, 2, '#38612b');
      // Recessed glowing rune glyph channel (neutral bright white-cyan for subtle glow)
      g.rect(12, 22, 2, 28, '#192229');
      g.rect(12, 24, 2, 5, '#d8f8ff');
      g.rect(10, 33, 6, 2, '#d8f8ff');
      g.rect(12, 39, 2, 7, '#d8f8ff');
      g.outline('#0c1017');
    });
  }

  private static createHudArt(scene: Phaser.Scene): void {
    // Detailed 28x28 Shadow Hunter Portrait (matching top-left of reference image!)
    const drawPortrait = (g: PixelCanvas, demon: boolean): void => {
      g.rect(0, 0, 28, 28, demon ? '#1e1026' : '#1b2638');
      const skinHi = demon ? '#6e4f85' : '#ccaad9';
      const skinMid = demon ? '#4a325c' : '#a17eb5';
      const skinLo = demon ? '#2b1b38' : '#705182';
      const hair = '#181a26';

      // Shoulders & neck with green tattoos
      g.rect(5, 22, 18, 6, skinMid);
      g.rect(7, 23, 3, 2, '#4eff8a');
      g.rect(18, 23, 3, 2, '#4eff8a');

      // Swept dark hair mass
      g.ellipse(13, 14, 10, 10, hair);
      g.rect(3, 15, 5, 10, hair);

      // Long pointed lavender elf ear on left
      g.line(9, 13, 2, 8, skinHi, 2);
      g.line(8, 15, 4, 11, skinLo, 1);

      // Face
      g.ellipse(15, 15, 6, 7, skinMid);
      g.rect(12, 10, 6, 8, skinHi);
      g.rect(13, 20, 4, 2, skinLo); // chin

      // Tight black cloth blindfold across eyes
      g.rect(9, 11, 13, 4, '#141521');
      g.rect(10, 12, 11, 1, '#26293d');
      if (demon) {
        g.rect(12, 12, 3, 2, '#6effa6');
        g.rect(17, 12, 3, 2, '#6effa6');
      } else {
        g.px(13, 13, '#4eff8a');
        g.px(18, 13, '#4eff8a');
      }

      // Massive curved obsidian-bronze horns framing upper portrait
      g.line(12, 9, 7, 3, '#4a3a35', 3);
      g.line(7, 3, 10, 1, '#7a6456', 2);
      g.line(18, 9, 23, 3, '#4a3a35', 3);
      g.line(23, 3, 21, 1, '#7a6456', 2);
      g.px(9, 4, '#99816f');
      g.px(22, 4, '#99816f');

      // Beveled pixel frame border
      g.rect(0, 0, 28, 1, '#7c8478');
      g.rect(0, 27, 28, 1, '#23292c');
      g.rect(0, 0, 1, 28, '#7c8478');
      g.rect(27, 0, 1, 28, '#23292c');
    };

    makeTex(scene, 'hud_portrait_normal', 28, 28, (g) => drawPortrait(g, false));
    makeTex(scene, 'hud_portrait_demon', 28, 28, (g) => drawPortrait(g, true));

    // 6. Nowhere to Hide (The Hunt) retro pixel icon (32x32)
    makeTex(scene, 'icon_hunt', 32, 32, (g) => {
      g.rect(0, 0, 32, 32, '#240c18');
      // Glowing crimson-emerald targeting reticle & swooping hunt wings
      for (let a = 0; a < 360; a += 8) {
        const rad = (a * Math.PI) / 180;
        const x = 16 + Math.cos(rad) * 10;
        const y = 16 + Math.sin(rad) * 10;
        g.rect(x, y, 2, 2, a % 32 === 0 ? '#ffd880' : '#ff4d6d');
      }
      g.line(16, 3, 16, 9, '#ff8095', 2);
      g.line(16, 23, 16, 29, '#ff8095', 2);
      g.line(3, 16, 9, 16, '#ff8095', 2);
      g.line(23, 16, 29, 16, '#ff8095', 2);
      // Glowing emerald demon eye core in center
      g.ellipse(16, 16, 5, 3, '#2fd46b');
      g.rect(14, 15, 4, 2, '#e6fff0');
      g.rect(0, 0, 32, 1, '#94787d');
      g.rect(0, 31, 32, 1, '#29151c');
      g.rect(0, 0, 1, 32, '#94787d');
      g.rect(31, 0, 1, 32, '#29151c');
    });

    // Dramatic Nowhere to Hide target reticle overlay (48x48)
    makeTex(scene, 'fx_hunt_reticle', 48, 48, (g) => {
      for (let a = 0; a < 360; a += 6) {
        const rad = (a * Math.PI) / 180;
        const x = 24 + Math.cos(rad) * 18;
        const y = 24 + Math.sin(rad) * 18;
        g.rect(x, y, 2, 2, a % 24 === 0 ? '#ffffff' : '#ff4d6d');
      }
      g.line(24, 2, 24, 11, '#ff8599', 2);
      g.line(24, 37, 24, 46, '#ff8599', 2);
      g.line(2, 24, 11, 24, '#ff8599', 2);
      g.line(37, 24, 46, 24, '#ff8599', 2);
      g.ellipse(24, 24, 4, 4, '#52ff88');
    });

    // 5 Retro 20x20 Ability Icons (Q DIVE, W SLASH, E EVADE, R DEMON, SHFT DASH)
    makeTex(scene, 'icon_dive', 20, 20, (g) => {
      g.rect(0, 0, 20, 20, '#10243b');
      // Blue sweeping downward dive arc
      for (let a = 195; a <= 355; a += 6) {
        const rad = (a * Math.PI) / 180;
        const x = 10 + Math.cos(rad) * 6;
        const y = 12 + Math.sin(rad) * 7;
        g.rect(x, y, 2, 2, a > 290 ? '#d8f6ff' : '#4ec3ff');
      }
      g.line(11, 8, 15, 14, '#8ce2ff', 2);
      g.rect(13, 13, 4, 3, '#e8fbff');
    });

    makeTex(scene, 'icon_slash', 20, 20, (g) => {
      g.rect(0, 0, 20, 20, '#0f2b1e');
      // Bright emerald curved crescent slash
      for (let a = -70; a <= 70; a += 6) {
        const rad = (a * Math.PI) / 180;
        g.rect(7 + Math.cos(rad) * 7, 10 + Math.sin(rad) * 7, 2, 2, '#32d96c');
        g.px(8 + Math.cos(rad) * 8, 10 + Math.sin(rad) * 8, '#d4ffe3');
      }
      g.line(4, 15, 15, 5, '#78ff9e', 2);
    });

    makeTex(scene, 'icon_evade', 20, 20, (g) => {
      g.rect(0, 0, 20, 20, '#11253a');
      // Speed streaks + agile dodging silhouette
      g.rect(2, 6, 4, 1, '#58b8ff');
      g.rect(3, 10, 5, 1, '#58b8ff');
      g.rect(2, 14, 4, 1, '#3a86cc');
      g.ellipse(12, 5, 2, 2, '#d8f2ff');
      g.line(12, 7, 10, 12, '#8ed4ff', 2);
      g.line(10, 12, 15, 16, '#8ed4ff', 2);
      g.line(10, 12, 7, 17, '#58b8ff', 2);
      g.line(11, 9, 16, 8, '#d8f2ff', 2);
    });

    makeTex(scene, 'icon_demon', 20, 20, (g) => {
      g.rect(0, 0, 20, 20, '#2b0f18');
      // Horned crimson-obsidian demon head with glowing eyes
      g.ellipse(10, 12, 5, 5, '#8f242e');
      g.ellipse(10, 11, 4, 4, '#c4373d');
      g.line(6, 8, 3, 3, '#30141e', 2);
      g.line(14, 8, 17, 3, '#30141e', 2);
      g.px(4, 4, '#ff7a6b');
      g.px(16, 4, '#ff7a6b');
      g.rect(7, 10, 2, 2, '#ffe066');
      g.rect(11, 10, 2, 2, '#ffe066');
      g.rect(8, 14, 4, 1, '#260b12');
    });

    makeTex(scene, 'icon_dash', 20, 20, (g) => {
      g.rect(0, 0, 20, 20, '#0f2b1f');
      // Bright green sprinting speed-lines runner
      g.rect(2, 7, 5, 1, '#3cd973');
      g.rect(1, 11, 6, 1, '#78ff9e');
      g.rect(3, 15, 4, 1, '#3cd973');
      g.ellipse(13, 5, 2, 2, '#d8ffe6');
      g.line(13, 7, 11, 12, '#62ff92', 2);
      g.line(11, 12, 16, 16, '#62ff92', 2);
      g.line(11, 12, 7, 16, '#3cd973', 2);
      g.line(12, 9, 16, 10, '#d8ffe6', 2);
    });
  }

  private static createVFX(scene: Phaser.Scene): void {
    // Huge sweeping emerald crescent warglaive smear (matching the bright green slash in reference!)
    makeTex(scene, 'fx_slash_arc', 42, 48, (g) => {
      for (let deg = -98; deg <= 98; deg += 2) {
        const rad = (deg * Math.PI) / 180;
        const thick = Math.max(1, Math.round(5.5 - Math.abs(deg) * 0.045));
        for (let t = 0; t < thick; t++) {
          const r = 19 - t;
          const x = Math.round(14 + Math.cos(rad) * r * 1.15);
          const y = Math.round(24 + Math.sin(rad) * r * 1.1);
          const col = t === 0 ? '#f0fff6' : t <= 2 ? '#6eff98' : '#24c45c';
          g.px(x, y, col);
        }
      }
      // Impact starburst sparks at leading apex
      g.line(32, 24, 39, 18, '#ebfff4', 1);
      g.line(32, 24, 40, 25, '#85ffac', 1);
      g.line(32, 24, 38, 31, '#52ff88', 1);
    });

    // Horizontal Sweeping Strike emerald smear (56x20)
    makeTex(scene, 'fx_sweep_smear', 56, 20, (g) => {
      for (let x = 2; x < 54; x++) {
        const w1 = Math.round(10 + Math.sin(x * 0.25) * 4);
        const w2 = Math.round(10 - Math.sin(x * 0.25) * 4);
        g.px(x, w1, x > 32 ? '#ebfff4' : '#52ff88');
        g.px(x, w2, x > 32 ? '#8effb3' : '#21b556');
        if (x > 14) g.px(x, 10, '#6eff98');
      }
    });

    // Swirling Evasion emerald aura ring (40x40)
    makeTex(scene, 'fx_evasion_ring', 40, 40, (g) => {
      for (let s = 0; s < 3; s++) {
        const start = s * 120;
        for (let a = start; a < start + 76; a += 4) {
          const rad = (a * Math.PI) / 180;
          const x = Math.round(20 + Math.cos(rad) * 16);
          const y = Math.round(20 + Math.sin(rad) * 16);
          g.px(x, y, a > start + 50 ? '#c4ffd8' : '#3ee878');
        }
      }
    });

    // Ground slam pixel shockwave (56x16)
    makeTex(scene, 'fx_shockwave', 56, 16, (g) => {
      for (let a = 0; a < 360; a += 5) {
        const rad = (a * Math.PI) / 180;
        const x = Math.round(28 + Math.cos(rad) * 24);
        const y = Math.round(9 + Math.sin(rad) * 5);
        g.px(x, y, y > 9 ? '#ffffff' : '#6eff98');
      }
    });

    // Crisp 4x4 pixel spark
    makeTex(scene, 'fx_particle', 4, 4, (g) => {
      g.rect(1, 0, 2, 4, '#7dffaa');
      g.rect(0, 1, 4, 2, '#7dffaa');
      g.rect(1, 1, 2, 2, '#ffffff');
    });

    // Arcane wisp projectile (10x10)
    makeTex(scene, 'fx_wisp_bolt', 10, 10, (g) => {
      g.ellipse(5, 5, 4, 4, '#6a52ff');
      g.ellipse(5, 5, 2, 2, '#d49eff');
      g.rect(4, 4, 2, 2, '#ffffff');
      g.outline('#1a1033');
    });
  }

  private static drawCrescentGlaive(
    g: PixelCanvas,
    cx: number,
    cy: number,
    angleRad: number,
    radius: number,
    demon: boolean
  ): void {
    const main = demon ? '#5cff94' : '#2fd46b';
    const bright = '#ebfff4';
    const mid = '#7dffaa';
    const dark = '#126b36';

    for (let s = -6; s <= 6; s++) {
      const a = angleRad + s * 0.2;
      const r = radius - Math.abs(s) * 0.2;
      const bx = cx + Math.cos(a) * r;
      const by = cy + Math.sin(a) * r;
      const inX = cx + Math.cos(a) * (r - 2);
      const inY = cy + Math.sin(a) * (r - 2);
      const outX = cx + Math.cos(a) * (r + (Math.abs(s) === 3 ? 1.5 : 0.8));
      const outY = cy + Math.sin(a) * (r + (Math.abs(s) === 3 ? 1.5 : 0.8));

      g.px(inX, inY, dark);
      g.px(bx, by, Math.abs(s) % 3 === 0 ? mid : main);
      g.px(outX, outY, bright);
      if (demon && Math.abs(s) % 2 === 1) {
        g.px(outX, outY - 1, '#5eff96');
      }
    }
    // Bronze-steel central grip guard
    g.rect(cx - 1, cy - 1, 3, 2, '#8a8268');
    g.px(cx, cy, '#4eff8a');
  }

  private static createShadowHunterSheet(scene: Phaser.Scene, demonForm: boolean): void {
    // 1:1 native 16-bit sprites on 480x270 canvas!
    // Normal: 48x44 | Demon Form: 58x52 (27 frames)
    const w = demonForm ? 58 : 48;
    const h = demonForm ? 52 : 44;
    const key = demonForm ? 'shadow_hunter_demon' : 'shadow_hunter';

    makeSheet(scene, key, w, h, 27, (g, f) => {
      const cx = Math.floor(w / 2);
      const baseY = demonForm ? 44 : 36;

      // Exact Option 3 reference palette!
      const skinHi = demonForm ? '#664a7d' : '#cfaee0';
      const skinMid = demonForm ? '#463159' : '#a37db8';
      const skinLo = demonForm ? '#281a36' : '#705182';
      const hair = '#181a28';
      const hairHi = '#323852';
      const hornLo = '#332827';
      const hornMid = '#5c4840';
      const hornHi = demonForm ? '#6eff9a' : '#8a7260';
      const tattoo = demonForm || f % 2 === 1 ? '#5eff96' : '#32d96d';
      const pants = '#382c34';
      const pantsLo = '#241b22';
      const sash = '#687549';
      const sashHi = '#93a163';

      let bobY = 0;
      let leanX = 2;
      let lFoot = -4;
      let rFoot = 4;
      let ribbonWave = 0;
      let frontGlaive: [number, number] = [cx + 9, baseY - 12];
      let backGlaive: [number, number] = [cx - 9, baseY - 13];
      let frontAng = 0.45;
      let backAng = -2.6;
      let wingFlap = 0;
      let somersault = false;

      if (f <= 3) {
        const t = (f / 4) * Math.PI * 2;
        bobY = Math.round(Math.sin(t) * 1);
        ribbonWave = Math.round(Math.cos(t) * 2);
        wingFlap = Math.round(Math.sin(t) * 2);
      } else if (f <= 9) {
        const p = ((f - 4) / 6) * Math.PI * 2;
        leanX = 3;
        bobY = Math.sin(p * 2) > 0 ? -1 : 0;
        lFoot = Math.round(Math.sin(p) * 7);
        rFoot = Math.round(-Math.sin(p) * 7);
        ribbonWave = -2 + Math.round(Math.sin(p) * 2);
        frontGlaive = [cx - 5, baseY - 12];
        backGlaive = [cx - 10, baseY - 16];
        frontAng = 2.6;
        backAng = 2.95;
        wingFlap = Math.round(Math.sin(p) * 3);
      } else if (f <= 11) {
        bobY = -3;
        leanX = 3;
        lFoot = -6;
        rFoot = 5;
        ribbonWave = 3;
        wingFlap = 4;
        frontGlaive = [cx + 10, baseY - 17];
        frontAng = -0.35;
      } else if (f <= 13) {
        bobY = -1;
        leanX = 1;
        lFoot = -4;
        rFoot = 5;
        ribbonWave = -4;
        wingFlap = f === 12 ? 6 : 4;
        frontGlaive = [cx + 10, baseY - 15];
        backGlaive = [cx - 10, baseY - 15];
        frontAng = -0.15;
        backAng = -2.95;
      } else if (f <= 16) {
        const s = f - 14;
        leanX = 4;
        lFoot = -6;
        rFoot = 6;
        frontGlaive = [cx + 12, baseY - 20 + s * 6];
        frontAng = -0.85 + s * 0.85;
        backGlaive = [cx - 7, baseY - 14];
        backAng = 2.55;
      } else if (f <= 19) {
        const s = f - 17;
        leanX = 3;
        lFoot = 5;
        rFoot = -4;
        frontGlaive = [cx + 12, baseY - 8 - s * 6];
        frontAng = 0.85 - s * 0.85;
        backGlaive = [cx + 5, baseY - 15];
        backAng = -1.2 + s * 0.4;
      } else if (f <= 22) {
        const s = f - 20;
        leanX = 5;
        lFoot = -7;
        rFoot = 7;
        frontGlaive = [cx + 13, baseY - 19 + s * 5];
        backGlaive = [cx + 11, baseY - 9 - s * 4];
        frontAng = -0.6 + s * 0.7;
        backAng = 0.7 - s * 0.7;
        wingFlap = 5;
      } else if (f <= 24) {
        somersault = true;
      } else if (f === 25) {
        leanX = 6;
        lFoot = -8;
        rFoot = 7;
        frontGlaive = [cx + 14, baseY - 14];
        backGlaive = [cx - 10, baseY - 14];
        frontAng = 0;
        backAng = Math.PI;
        wingFlap = -3;
      } else {
        leanX = -3;
        bobY = 1;
      }

      if (somersault) {
        const sy = baseY - 16;
        g.ellipse(cx, sy, 7, 7, skinMid);
        g.ellipse(cx - 1, sy - 1, 5, 5, pants);
        for (let a = 0; a < 360; a += 20) {
          const rad = ((a + (f - 23) * 45) * Math.PI) / 180;
          g.px(cx + Math.cos(rad) * 11, sy + Math.sin(rad) * 11, a % 40 === 0 ? '#e6fff0' : '#52ff88');
          g.px(cx + Math.cos(rad) * 9, sy + Math.sin(rad) * 9, '#24b858');
        }
        g.outline('#0b0e17');
        return;
      }

      const torsoY = baseY - 19 + bobY;
      const headX = cx + leanX + 1;
      const headY = torsoY - 7;

      // Demon Form tattered bat wings behind torso
      if (demonForm) {
        const span = 18 + wingFlap;
        g.line(cx - 2, torsoY + 1, cx - span, torsoY - 11 - wingFlap, '#4c2e66', 2);
        for (let wx = cx - span - 2; wx < cx - 2; wx++) {
          const p = (cx - 2 - wx) / (span + 2);
          const topY = Math.round(torsoY + 1 - p * (11 + wingFlap));
          const botY = Math.round(torsoY + 10 - (wx % 4 === 0 ? 4 : 1) - p * 3);
          for (let wy = topY + 1; wy < botY; wy++) {
            g.px(wx, wy, wy === botY - 1 ? '#4eff8a' : (wx + wy) % 3 === 0 ? '#3a224f' : '#20132d');
          }
        }
        g.line(cx + 3, torsoY, cx + 13 + wingFlap * 0.4, torsoY - 11 - wingFlap, '#4c2e66', 2);
      }

      // Back crescent warglaive
      this.drawCrescentGlaive(g, backGlaive[0], backGlaive[1], backAng, demonForm ? 11 : 9, demonForm);

      // Swept-back flowing dark hair & blindfold ribbons
      g.line(headX - 3, headY, headX - 11, headY - 2 + ribbonWave, hair, 2);
      g.line(headX - 11, headY - 2 + ribbonWave, headX - 15, headY + 1 + ribbonWave, hairHi, 1);
      g.line(headX - 4, headY + 2, headX - 12, headY + 4 + Math.round(ribbonWave * 0.5), '#111420', 1);

      // Legs: dark charcoal-brown pleated battle trousers + athletic clawed violet feet
      const hipY = baseY - 10 + bobY;
      g.line(cx - 2, hipY, cx - 2 + Math.round(lFoot * 0.5), baseY - 5, pantsLo, 3);
      g.line(cx - 2 + Math.round(lFoot * 0.5), baseY - 5, cx + lFoot, baseY, pantsLo, 3);
      g.rect(cx + lFoot - 1, baseY, 4, 2, skinLo); // foot
      g.px(cx + lFoot + 3, baseY + 1, skinHi);

      g.line(cx + 2, hipY, cx + 2 + Math.round(rFoot * 0.5), baseY - 5, pants, 3);
      g.line(cx + 2 + Math.round(rFoot * 0.5), baseY - 5, cx + rFoot, baseY, pants, 3);
      g.rect(cx + rFoot - 1, baseY, 4, 2, skinMid);
      g.px(cx + rFoot + 3, baseY + 1, skinHi);

      // Olive-gold ornamental sash & draped waist wrap
      g.rect(cx - 5 + Math.round(leanX * 0.4), hipY - 2, 11, 3, sash);
      g.rect(cx - 4 + Math.round(leanX * 0.4), hipY - 2, 9, 1, sashHi);
      g.rect(cx - 2 + Math.round(leanX * 0.4), hipY + 1, 5, 5, '#4c5736');
      g.px(cx + Math.round(leanX * 0.4), hipY - 1, '#5eff96');

      // Lean athletic shirtless pale violet-lavender torso + glowing fel-green tattoos
      const tx = cx + Math.round(leanX * 0.6);
      g.rect(tx - 6, torsoY, 13, 4, skinMid);
      g.rect(tx - 5, torsoY + 4, 10, 4, skinMid);
      g.rect(tx - 4, torsoY + 8, 8, 2, skinLo);
      g.rect(tx - 3, torsoY + 1, 7, 3, skinHi);
      g.rect(tx - 6, torsoY + 1, 3, 3, skinHi);
      g.rect(tx + 4, torsoY + 1, 3, 3, skinHi);

      // Swirling fel-green arcane tattoos across chest, shoulders & arms
      g.px(tx - 5, torsoY + 2, tattoo);
      g.px(tx - 2, torsoY + 2, tattoo);
      g.px(tx - 1, torsoY + 3, tattoo);
      g.px(tx + 2, torsoY + 2, tattoo);
      g.px(tx + 3, torsoY + 4, tattoo);
      g.px(tx, torsoY + 5, tattoo);
      g.px(tx - 2, torsoY + 6, tattoo);
      g.px(tx + 5, torsoY + 2, tattoo);

      // Front muscular arm + bracer
      g.line(tx + 4, torsoY + 3, frontGlaive[0] - 2, frontGlaive[1], skinMid, 2);
      g.px(tx + 5, torsoY + 4, tattoo);
      g.rect(frontGlaive[0] - 3, frontGlaive[1] - 1, 3, 2, '#5a5248');

      // Head, pointed elongated elf ear, black blindfold, curved obsidian-bronze horns
      g.ellipse(headX, headY + 1, 4, 4, skinMid);
      g.rect(headX - 2, headY - 2, 5, 3, skinHi);
      g.line(headX - 4, headY + 1, headX - 8, headY - 2, skinHi, 1); // pointed ear
      g.rect(headX - 4, headY - 4, 7, 3, hair);
      // Black blindfold
      g.rect(headX - 4, headY - 1, 9, 3, '#12131f');
      g.rect(headX + 1, headY, 3, 1, demonForm ? '#e3fff0' : '#52ff88');
      if (demonForm) g.px(headX + 4, headY - 1, '#7dffaa');

      // Curved ridged obsidian horns (classic Demon Hunter curved arc)
      g.line(headX + 1, headY - 4, headX + 4, headY - 8 - (demonForm ? 2 : 0), hornMid, 2);
      g.line(headX + 4, headY - 8 - (demonForm ? 2 : 0), headX + 2, headY - 11 - (demonForm ? 2 : 0), hornHi, 1);
      g.line(headX - 1, headY - 4, headX - 5, headY - 8 - (demonForm ? 2 : 0), hornLo, 2);
      g.line(headX - 5, headY - 8 - (demonForm ? 2 : 0), headX - 3, headY - 11 - (demonForm ? 2 : 0), hornMid, 1);
      g.px(headX + 3, headY - 7, hornHi);

      // Front massive crescent warglaive
      this.drawCrescentGlaive(g, frontGlaive[0], frontGlaive[1], frontAng, demonForm ? 12 : 9, demonForm);

      g.outline('#0b0e17');
    });
  }

  private static createBridgeSentinelSheet(scene: Phaser.Scene): void {
    // 48x48 @ 1:1 matching the Armored Mossy Stone Sentinel from the reference image!
    // 8 frames: 0-3 march, 4-5 slam windup, 6 slam impact, 7 hurt
    makeSheet(scene, 'enemy_sentinel', 48, 48, 8, (g, f) => {
      const phase = (f / 4) * Math.PI * 2;
      const stride = f <= 3 ? Math.round(Math.sin(phase) * 3) : 0;
      const bob = f <= 3 && f % 2 === 1 ? -1 : 0;
      const windup = f === 4 || f === 5;
      const slam = f === 6;

      const stoneHi = '#848a6e';
      const stoneMid = '#5e6550';
      const stoneLo = '#3b4237';
      const bronze = '#a87d43';
      const bronzeHi = '#dbb167';
      const moss = '#4f8236';

      // Heavy armored stone legs & bronze knee caps
      g.rect(14 + stride, 30 + bob, 7, 15, stoneMid);
      g.rect(14 + stride, 30 + bob, 2, 15, stoneHi);
      g.rect(13 + stride, 42, 9, 4, stoneLo);
      g.rect(27 - stride, 30 + bob, 7, 15, stoneMid);
      g.rect(27 - stride, 30 + bob, 2, 15, stoneHi);
      g.rect(26 - stride, 42, 9, 4, stoneLo);
      // Knee trim
      g.rect(15 + stride, 35 + bob, 5, 2, bronze);
      g.rect(28 - stride, 35 + bob, 5, 2, bronze);

      // Bulky armored stone chest & waist plates
      g.rect(12, 13 + bob, 24, 18, stoneMid);
      g.rect(14, 14 + bob, 11, 16, stoneHi);
      g.rect(28, 14 + bob, 7, 16, stoneLo);
      g.rect(13, 27 + bob, 22, 4, '#454c3e');
      g.rect(21, 27 + bob, 6, 4, bronze);

      // Glowing amber-orange circular furnace core in center of chest!
      const coreOuter = windup ? '#ffd966' : '#ff9824';
      const coreInner = '#fff5b8';
      g.ellipse(24, 20 + bob, 3, 3, coreOuter);
      g.rect(23, 19 + bob, 2, 2, coreInner);

      // Massive gold-trimmed mossy shoulder pauldrons
      const drawPauldron = (px: number, py: number): void => {
        g.ellipse(px, py, 6, 5, bronze);
        g.ellipse(px - 1, py - 1, 5, 4, stoneMid);
        g.rect(px - 3, py - 4, 6, 2, moss); // mossy shoulder top
        g.rect(px - 4, py + 2, 8, 2, bronzeHi); // gold trim
      };
      drawPauldron(10, 16 + bob);
      drawPauldron(38, 16 + bob);

      // Heavy armored stone gauntlets/arms
      if (windup) {
        g.rect(4, 5, 7, 11, stoneHi);
        g.rect(37, 5, 7, 11, stoneHi);
        g.rect(4, 4, 7, 3, '#ffd966');
        g.rect(37, 4, 7, 3, '#ffd966');
      } else if (slam) {
        g.rect(3, 24, 8, 14, stoneHi);
        g.rect(37, 24, 8, 14, stoneHi);
        g.rect(3, 34, 8, 5, bronze);
        g.rect(37, 34, 8, 5, bronze);
      } else {
        g.rect(4, 19 + bob - stride, 7, 13, stoneMid);
        g.rect(4, 28 + bob - stride, 7, 5, stoneHi);
        g.rect(37, 19 + bob + stride, 7, 13, stoneMid);
        g.rect(37, 28 + bob + stride, 7, 5, stoneHi);
      }

      // Armored stone helm with glowing amber-orange T-visor eyes!
      g.rect(18, 4 + bob, 12, 10, stoneMid);
      g.rect(19, 4 + bob, 6, 9, stoneHi);
      g.rect(19, 3 + bob, 8, 2, moss);
      // Dark recessed visor slit + glowing orange eyes
      g.rect(20, 7 + bob, 8, 5, '#1b1d1c');
      g.rect(21, 8 + bob, 2, 2, windup ? '#fff6bd' : '#ffaa33');
      g.rect(25, 8 + bob, 2, 2, windup ? '#fff6bd' : '#ffaa33');
      g.rect(23, 10 + bob, 2, 2, '#e67e22');

      g.outline('#0c1014');
    });
  }

  private static createCrawlerSheet(scene: Phaser.Scene): void {
    // 28x20 @ 1:1 (8 frames: 0-3 scurry, 4-5 crouch telegraph, 6 lunge, 7 hurt)
    makeSheet(scene, 'enemy_crawler', 28, 20, 8, (g, f) => {
      const bob = f <= 3 && f % 2 === 1 ? -1 : f === 4 || f === 5 ? 2 : 0;
      const cy = 12 + bob;
      for (let i = -1; i <= 1; i++) {
        const st = f <= 3 ? Math.round(Math.sin((f / 4) * Math.PI * 2 + i * 2) * 2) : 0;
        g.line(14 + i * 4, cy + 2, 14 + i * 5 + st, 18, '#303632', 2);
      }
      g.ellipse(14, cy, 8, 5, '#465246');
      g.ellipse(13, cy - 2, 6, 3, '#67785b');
      // Amber-crimson dorsal crystal spikes
      const sp = f === 4 || f === 5 ? '#ffe066' : '#ff546b';
      [9, 13, 17].forEach((sx, idx) => {
        g.line(sx, cy - 4, sx - 1, cy - 7 - (idx === 1 ? 2 : 0), sp, 2);
      });
      g.rect(19, cy - 2, 3, 2, f === 4 || f === 5 ? '#fff2a6' : '#ff7085');
      g.rect(22, cy + 1, 2, 2, '#d4ded8');
      g.outline('#0c1014');
    });
  }

  private static createWispSheet(scene: Phaser.Scene): void {
    // 24x24 @ 1:1 (8 frames: 0-3 float, 4-5 charge, 6 cast, 7 hurt)
    makeSheet(scene, 'enemy_wisp', 24, 24, 8, (g, f) => {
      const t = (f / 4) * Math.PI * 2;
      const cy = 12 + Math.round(Math.sin(t) * 2);
      const charging = f === 4 || f === 5;
      for (let i = 0; i < 3; i++) {
        const a = t + (i * Math.PI * 2) / 3;
        const ox = Math.round(12 + Math.cos(a) * (charging ? 5 : 7));
        const oy = Math.round(cy + Math.sin(a) * 4);
        g.rect(ox - 1, oy - 1, 2, 3, '#62e0ff');
      }
      for (let dy = -5; dy <= 5; dy++) {
        const hw = Math.max(0, 4 - Math.abs(dy));
        for (let dx = -hw; dx <= hw; dx++) {
          const col = f === 6 ? '#ffffff' : charging ? '#e08cff' : dx < 0 ? '#937dff' : '#5e49c4';
          g.px(12 + dx, cy + dy, col);
        }
      }
      g.rect(12, cy - 1, 2, 2, '#ffffff');
      g.outline('#0e0c1c');
    });
  }

  private static createFrostSorceressArt(scene: Phaser.Scene): void {
    // 1. 4-Frame Tall 16-Bit Frost Sorceress Spritesheet (116x118 -> crisp 2x of 58x59 logical grid!)
    // Frames: 0=Idle, 1=Walk A, 2=Walk B, 3=Cast (staff thrust forward + raised gem aura)
    // Boots sit flush on logical rows 56..57 -> pixels 112..115 (exact FEET_Y = 115!)
    makeSheet(scene, 'frost_sorceress', 116, 118, 4, (out, f) => {
      const lo = new PixelCanvas(58, 59);
      const bob = f === 1 || f === 2 ? -1 : 0;
      const capeSw = f === 1 ? -2 : f === 2 ? 2 : f === 3 ? -3 : 0;
      const cast = f === 3;

      const hairBase = '#c8dcf2';
      const hairHi = '#eef6ff';
      const hairShade = '#8aa4c4';
      const skin = '#e8d8e8';
      const robeDark = '#102458';
      const robeMid = '#1c449e';
      const robeHi = '#2e6de0';
      const capeCol = '#163884';
      const capeHi = '#2458bd';
      const gold = '#f0c95c';
      const goldDark = '#a87d28';
      const silver = '#d8ecfa';
      const staffWood = '#543528';
      const staffHi = '#7d523d';
      const gemEdge = '#1490d6';
      const gemMid = '#4be3ff';
      const gemCore = '#e6fdff';

      // Flowing rear cape / sash
      lo.line(24, 24 + bob, 14 + capeSw, 54, capeCol, 4);
      lo.line(22, 26 + bob, 16 + capeSw, 52, capeHi, 2);
      lo.rect(13 + capeSw, 51, 5, 4, goldDark);

      // Feet / boots planted strictly at bottom logical rows 55..57 -> maxY = 115!
      const stride = f === 1 ? -2 : f === 2 ? 2 : 0;
      lo.rect(24 + stride, 52, 4, 6, '#141e3b');
      lo.rect(24 + stride, 56, 5, 2, '#1f3263');
      lo.rect(31 - stride, 52, 4, 6, '#141e3b');
      lo.rect(31 - stride, 56, 5, 2, '#1f3263');

      // Tall flowing royal-blue mage skirt & silver/gold hem trim
      lo.rect(22, 34 + bob, 14, 19, robeDark);
      lo.rect(23, 34 + bob, 12, 18, robeMid);
      lo.rect(25, 35 + bob, 7, 16, robeHi);
      lo.rect(21, 50 + bob, 16, 3, gold);
      lo.rect(22, 53 + bob, 14, 1, silver);

      // Central silver-cyan frosted sash hanging down front
      lo.rect(28, 33 + bob, 3, 18, silver);
      lo.rect(29, 34 + bob, 1, 16, '#84e4ff');

      // Torso, gold belt & high-collared mantle
      lo.rect(23, 21 + bob, 12, 12, robeMid);
      lo.rect(25, 22 + bob, 7, 9, robeHi);
      lo.rect(23, 31 + bob, 12, 3, gold);
      lo.px(29, 32 + bob, gemMid); // Belt sapphire jewel

      // High-collared royal blue mage collar framing head/neck
      lo.rect(20, 14 + bob, 4, 10, robeDark);
      lo.rect(21, 15 + bob, 3, 8, robeHi);
      lo.px(21, 14 + bob, gold);
      lo.rect(34, 15 + bob, 3, 8, robeDark);
      lo.px(35, 15 + bob, gold);

      // Shoulder pauldrons with silver/gold trim
      lo.rect(20, 21 + bob, 5, 4, robeHi);
      lo.rect(20, 21 + bob, 5, 1, gold);
      lo.rect(33, 21 + bob, 5, 4, robeMid);
      lo.rect(33, 21 + bob, 5, 1, gold);

      // Swept platinum-white hair (flowing back) & pale face
      lo.rect(20, 11 + bob, 7, 11, hairShade);
      lo.rect(21, 9 + bob, 8, 9, hairBase);
      lo.rect(25, 10 + bob, 7, 9, skin);
      // Glowing icy cyan eyes
      lo.rect(29, 13 + bob, 2, 2, '#62f2ff');
      lo.px(30, 13 + bob, '#ffffff');
      // Silver tiara / crown & platinum bangs
      lo.rect(23, 8 + bob, 9, 4, hairHi);
      lo.rect(24, 9 + bob, 7, 2, silver);
      lo.px(29, 9 + bob, '#58e8ff');
      lo.line(21, 14 + bob, 17 + Math.round(capeSw * 0.5), 22 + bob, hairBase, 2);
      lo.line(22, 12 + bob, 18 + Math.round(capeSw * 0.5), 18 + bob, hairHi, 1);

      // Left / rear arm balancing
      lo.rect(19, 25 + bob, 3, 7, robeMid);
      lo.rect(18, 30 + bob, 3, 3, skin);

      // Ornate Staff & Casting Arm
      const sxTop = cast ? 47 : 40;
      const syTop = cast ? 14 + bob : 8 + bob;
      const sxBot = cast ? 36 : 38;
      const syBot = cast ? 46 : 57;

      // Staff shaft
      lo.line(sxBot, syBot, sxTop, syTop + 5, staffWood, 2);
      lo.line(sxBot - 1, syBot - 2, sxTop - 1, syTop + 6, staffHi, 1);
      // Gold staff cradle
      lo.rect(sxTop - 2, syTop + 3, 5, 3, gold);
      lo.px(sxTop - 3, syTop + 2, gold);
      lo.px(sxTop + 3, syTop + 2, gold);

      // Large glowing faceted CYAN CRYSTAL GEM atop staff!
      lo.rect(sxTop - 2, syTop - 4, 5, 7, gemEdge);
      lo.rect(sxTop - 1, syTop - 5, 3, 8, gemMid);
      lo.rect(sxTop, syTop - 3, 2, 4, gemCore);
      if (cast) {
        // Extra frost mana flare while casting
        lo.px(sxTop + 4, syTop - 1, '#9ef7ff');
        lo.px(sxTop - 4, syTop - 2, '#9ef7ff');
        lo.px(sxTop, syTop - 7, '#ffffff');
      }

      // Forward robe sleeve & hand gripping staff
      const handX = cast ? 40 : 37;
      const handY = cast ? 24 + bob : 28 + bob;
      lo.line(33, 23 + bob, handX, handY, robeHi, 3);
      lo.rect(handX - 1, handY - 1, 3, 3, skin);

      lo.outline('#0b0e17');

      // Blit logical 58x59 pixels cleanly at 2x2 into 116x118 frame!
      for (let y = 0; y < 59; y++) {
        for (let x = 0; x < 58; x++) {
          const c = lo.get(x, y);
          if (c) out.rect(x * 2, y * 2, 2, 2, c);
        }
      }
    });

    // 2. HUD Portrait: Frost Sorceress (48x48)
    makeTex(scene, 'hud_portrait_frost', 48, 48, (g) => {
      g.rect(0, 0, 48, 48, '#0b0e17');
      g.rect(2, 2, 44, 44, '#112548');
      g.rect(4, 4, 40, 40, '#18376b');
      // Subtle icy halo glow
      g.ellipse(24, 24, 15, 16, '#23599e');
      // High collar + shoulders
      g.rect(9, 28, 30, 18, '#14337a');
      g.rect(12, 30, 24, 16, '#2258bf');
      g.rect(9, 26, 7, 14, '#1d48a8');
      g.rect(32, 26, 7, 14, '#1d48a8');
      g.rect(9, 26, 7, 2, '#f0c95c');
      g.rect(32, 26, 7, 2, '#f0c95c');
      // Flowing platinum hair & face
      g.ellipse(24, 20, 11, 12, '#b8d2ed');
      g.ellipse(24, 21, 7, 8, '#e8d8e8');
      // Bright icy cyan eyes
      g.rect(19, 20, 3, 3, '#58ecff');
      g.px(20, 20, '#ffffff');
      g.rect(26, 20, 3, 3, '#58ecff');
      g.px(27, 20, '#ffffff');
      // Bangs + silver tiara
      g.rect(15, 10, 18, 6, '#eef6ff');
      g.rect(18, 12, 12, 3, '#72e4ff');
      g.px(23, 12, '#ffffff');
      // Frame rim
      g.line(0, 0, 47, 0, '#58b4e8', 2);
      g.line(0, 46, 47, 46, '#265c91', 2);
    });

    // 3. Five Ability Icons (34x34 each)
    const makeFrostIcon = (key: string, drawInner: (g: PixelCanvas) => void): void => {
      makeTex(scene, key, 34, 34, (g) => {
        g.rect(0, 0, 34, 34, '#0c1628');
        g.rect(2, 2, 30, 30, '#142a4d');
        drawInner(g);
        g.line(0, 0, 33, 0, '#4688c7', 1);
        g.line(0, 33, 33, 33, '#224570', 1);
        g.line(0, 0, 0, 33, '#4688c7', 1);
        g.line(33, 0, 33, 33, '#224570', 1);
      });
    };

    // Q: Piercing Frostbolt Lance
    makeFrostIcon('icon_frost_q', (g) => {
      g.line(6, 27, 25, 8, '#1fa6eb', 5);
      g.line(8, 25, 26, 7, '#72eeff', 3);
      g.line(12, 21, 27, 6, '#ffffff', 1);
      g.rect(23, 6, 6, 6, '#c2f8ff');
      g.rect(6, 22, 4, 4, '#54d0ff');
    });

    // W: Blizzard Storm (cloud + 3 falling shards)
    makeFrostIcon('icon_frost_w', (g) => {
      g.ellipse(17, 10, 9, 4, '#6eb8ff');
      g.ellipse(16, 9, 6, 3, '#d6f2ff');
      g.line(10, 16, 8, 26, '#58e2ff', 2);
      g.line(17, 15, 15, 28, '#9ff4ff', 2);
      g.line(24, 16, 22, 26, '#58e2ff', 2);
      g.px(9, 26, '#ffffff');
      g.px(16, 28, '#ffffff');
      g.px(23, 26, '#ffffff');
    });

    // E: Cone of Cold (expanding icy fan blast)
    makeFrostIcon('icon_frost_e', (g) => {
      g.line(6, 17, 26, 7, '#229ae0', 3);
      g.line(6, 17, 28, 17, '#78eeff', 4);
      g.line(6, 17, 26, 27, '#229ae0', 3);
      g.rect(20, 10, 7, 14, '#bdf8ff');
      g.rect(5, 15, 4, 4, '#ffffff');
    });

    // R: Summon Water Elemental
    makeFrostIcon('icon_frost_r', (g) => {
      g.ellipse(17, 18, 9, 10, '#166ec7');
      g.ellipse(17, 16, 7, 8, '#38b6ff');
      g.rect(14, 9, 6, 5, '#8ceeff');
      g.px(15, 12, '#ffffff');
      g.px(19, 12, '#ffffff');
      g.rect(8, 14, 4, 7, '#5cd6ff');
      g.rect(22, 14, 4, 7, '#5cd6ff');
    });

    // R2: Ring of Frost
    makeFrostIcon('icon_frost_r2', (g) => {
      for (let a = 0; a < 360; a += 10) {
        const rad = (a * Math.PI) / 180;
        const x = Math.round(17 + Math.cos(rad) * 10);
        const y = Math.round(17 + Math.sin(rad) * 10);
        g.rect(x - 1, y - 1, 3, 3, a % 40 === 0 ? '#ffffff' : '#6ceeff');
      }
      g.line(17, 5, 17, 9, '#b8f7ff', 2);
      g.line(17, 25, 17, 29, '#b8f7ff', 2);
      g.line(5, 17, 9, 17, '#b8f7ff', 2);
      g.line(25, 17, 29, 17, '#b8f7ff', 2);
    });

    // SHIFT: Ice Step
    makeFrostIcon('icon_frost_shift', (g) => {
      g.rect(6, 12, 8, 2, '#5ce2ff');
      g.rect(4, 17, 10, 2, '#9bf5ff');
      g.rect(7, 22, 7, 2, '#5ce2ff');
      g.ellipse(21, 13, 3, 3, '#c8f8ff');
      g.line(21, 16, 21, 26, '#62e5ff', 4);
      g.line(17, 20, 26, 17, '#d8fbff', 2);
    });

    // 4. Frost Projectiles, Blizzard Shard, Cone Blast & Water Elemental Companion
    makeTex(scene, 'fx_frost_bolt', 24, 10, (g) => {
      g.line(2, 5, 20, 5, '#24a8f0', 4);
      g.line(5, 5, 21, 5, '#8cf2ff', 2);
      g.rect(17, 3, 4, 4, '#ffffff');
      g.outline('#0c1b36');
    });

    makeTex(scene, 'fx_frost_lance', 38, 14, (g) => {
      g.line(2, 7, 33, 7, '#1b94e6', 6);
      g.line(5, 7, 35, 7, '#6cebff', 4);
      g.line(10, 7, 35, 7, '#ffffff', 2);
      g.rect(22, 2, 4, 3, '#9af5ff');
      g.rect(22, 9, 4, 3, '#9af5ff');
      g.outline('#0a1930');
    });

    makeTex(scene, 'fx_blizzard_shard', 14, 26, (g) => {
      g.line(7, 2, 7, 23, '#229ee8', 5);
      g.line(7, 3, 7, 23, '#8cf2ff', 3);
      g.line(7, 6, 7, 23, '#ffffff', 1);
      g.outline('#0a1930');
    });

    makeTex(scene, 'fx_cone_cold', 92, 56, (g) => {
      for (let x = 4; x < 88; x++) {
        const ratio = (x - 4) / 84;
        const halfH = Math.max(2, Math.round(ratio * 24));
        for (let dy = -halfH; dy <= halfH; dy++) {
          const edge = Math.abs(dy) >= halfH - 2;
          const col = ratio < 0.28 ? '#ffffff' : edge ? '#48d0ff' : ratio > 0.72 ? '#7ef0ff' : '#26a8f2';
          g.px(x, 28 + dy, col);
        }
      }
      g.outline('#0e2a4d');
    });

    makeTex(scene, 'frost_water_elemental', 56, 68, (g) => {
      const l = new PixelCanvas(28, 34);
      // Swirling tapered water tail
      l.line(14, 31, 14, 20, '#1357a8', 4);
      l.line(14, 29, 13, 21, '#2ca8f5', 2);
      // Muscular swirling water torso + glowing shoulders
      l.ellipse(14, 15, 7, 6, '#1a75d2');
      l.ellipse(14, 14, 5, 5, '#42c8ff');
      l.rect(6, 11, 5, 6, '#58deff');
      l.rect(17, 11, 5, 6, '#58deff');
      // Crystalline shoulder spikes
      l.line(6, 11, 4, 6, '#aef6ff', 2);
      l.line(21, 11, 23, 6, '#aef6ff', 2);
      // Head + bright white-cyan eyes
      l.ellipse(14, 7, 4, 4, '#2cb2ff');
      l.rect(11, 3, 6, 3, '#b8f7ff');
      l.rect(11, 7, 2, 2, '#ffffff');
      l.rect(15, 7, 2, 2, '#ffffff');
      l.outline('#0a1933');

      for (let y = 0; y < 34; y++) {
        for (let x = 0; x < 28; x++) {
          const c = l.get(x, y);
          if (c) g.rect(x * 2, y * 2, 2, 2, c);
        }
      }
    });
  }
}
