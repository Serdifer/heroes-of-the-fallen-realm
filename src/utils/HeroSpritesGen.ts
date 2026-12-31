import Phaser from 'phaser';

class Grid {
  public readonly w: number;
  public readonly h: number;
  private pxData: Array<string | null>;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.pxData = new Array<string | null>(w * h).fill(null);
  }

  public px(x: number, y: number, c: string): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    this.pxData[iy * this.w + ix] = c;
  }

  public get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.pxData[y * this.w + x];
  }

  public rect(x: number, y: number, w: number, h: number, c: string): void {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    for (let yy = y0; yy < y0 + h; yy++) {
      for (let xx = x0; xx < x0 + w; xx++) {
        this.px(xx, yy, c);
      }
    }
  }

  public line(x0: number, y0: number, x1: number, y1: number, c: string, thick = 1): void {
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
      if (thick <= 1) this.px(ix0, iy0, c);
      else this.rect(ix0, iy0, thick, thick, c);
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

  public ellipse(cx: number, cy: number, rx: number, ry: number, c: string): void {
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
      for (let x = -Math.ceil(rx); x <= Math.ceil(rx); x++) {
        if ((x * x) / (rx * rx + 0.05) + (y * y) / (ry * ry + 0.05) <= 1) {
          this.px(cx + x, cy + y, c);
        }
      }
    }
  }

  public outline(color = '#0b0e17'): void {
    const snap = this.pxData.slice();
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
            this.pxData[y * this.w + x] = color;
            break;
          }
        }
      }
    }
  }

  public blit(ctx: CanvasRenderingContext2D, ox = 0, oy = 0, scale = 1): void {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const c = this.pxData[y * this.w + x];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
      }
    }
  }
}

function makeTex(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Grid) => void): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`HeroSpritesGen failed to create ${key}`);
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);
  const g = new Grid(w, h);
  draw(g);
  g.blit(ctx, 0, 0, 1);
  tex.refresh();
}

function make2xSheet(
  scene: Phaser.Scene,
  key: string,
  fw: number,
  fh: number,
  count: number,
  drawLo: (lo: Grid, frame: number) => void
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, fw * count, fh);
  if (!tex) throw new Error(`HeroSpritesGen failed to create sheet ${key}`);
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, fw * count, fh);
  const loW = Math.floor(fw / 2);
  const loH = Math.floor(fh / 2);

  for (let i = 0; i < count; i++) {
    const lo = new Grid(loW, loH);
    drawLo(lo, i);
    lo.outline('#0b0e17');
    lo.blit(ctx, i * fw, 0, 2);
    tex.add(i, 0, i * fw, 0, fw, fh);
  }
  tex.refresh();
}

function makeIcon(
  scene: Phaser.Scene,
  key: string,
  bgDark: string,
  bgInner: string,
  rimTop: string,
  rimBot: string,
  drawInner: (g: Grid) => void
): void {
  makeTex(scene, key, 34, 34, (g) => {
    g.rect(0, 0, 34, 34, bgDark);
    g.rect(2, 2, 30, 30, bgInner);
    drawInner(g);
    g.line(0, 0, 33, 0, rimTop, 1);
    g.line(0, 33, 33, 33, rimBot, 1);
    g.line(0, 0, 0, 33, rimTop, 1);
    g.line(33, 0, 33, 33, rimBot, 1);
  });
}

/**
 * Generates crisp 16-bit 2x procedural pixel art for:
 * - Hero 3: The Stone Guardian (short wide armored dwarf tank, braided beard, stone warhammer)
 * - Hero 4: The Demon Archer (sleek hooded cloak, crimson scarf, dual crossbows)
 * - Hero 5: The Tactical Ranger (bulky weathered blue/orange power armor, plasma rifle, Hyperion)
 * All 3 sheets are 116x118 with boots planted strictly at maxY = 115 (logical rows 56..57).
 */
export function generateNewHeroSprites(scene: Phaser.Scene): void {
  generateStoneGuardian(scene);
  generateDemonArcher(scene);
  generateTacticalRanger(scene);
}

// ============================================================================
// HERO 3: THE STONE GUARDIAN (Muradin-inspired Dwarf Tank)
// ============================================================================
function generateStoneGuardian(scene: Phaser.Scene): void {
  // 6 frames: 0=Idle, 1=Walk A, 2=Walk B, 3=Warhammer Swing, 4=Leap/Slam, 5=Overhead Windup
  make2xSheet(scene, 'stone_guardian', 116, 118, 6, (lo, f) => {
    const bob = f === 1 || f === 2 ? -1 : f === 4 ? -3 : 0;
    const stride = f === 1 ? -2 : f === 2 ? 2 : 0;
    const swing = f === 3;
    const slam = f === 4;
    const overhead = f === 5;

    const steelDark = '#3a424d';
    const steelMid = '#616d7d';
    const steelHi = '#96a5b8';
    const bronze = '#b5843c';
    const bronzeHi = '#e8ba61';
    const skin = '#e0b89e';
    const beard = '#a36434';
    const beardHi = '#d48d4d';
    const amber = '#ffb833';
    const amberCore = '#fff2a6';

    // Short heavy dwarf boots planted strictly on rows 53..57 -> maxY = 115
    lo.rect(19 + stride, 51, 7, 7, steelDark);
    lo.rect(20 + stride, 55, 7, 3, bronze);
    lo.rect(31 - stride, 51, 7, 7, steelDark);
    lo.rect(32 - stride, 55, 7, 3, bronze);

    // Wide bronze-and-iron torso & belt
    lo.rect(16, 33 + bob, 26, 19, steelDark);
    lo.rect(18, 34 + bob, 22, 16, steelMid);
    lo.rect(20, 35 + bob, 14, 12, steelHi);
    lo.rect(17, 44 + bob, 24, 4, bronze);
    lo.rect(26, 44 + bob, 6, 4, amber);
    lo.px(28, 45 + bob, amberCore);

    // Huge bronze-trimmed shoulder pauldrons
    lo.rect(11, 29 + bob, 9, 9, steelMid);
    lo.rect(12, 29 + bob, 7, 2, bronzeHi);
    lo.rect(37, 29 + bob, 9, 9, steelMid);
    lo.rect(38, 29 + bob, 7, 2, bronzeHi);

    // Broad dwarf head + horned bronze/iron crested helm
    lo.rect(21, 21 + bob, 16, 11, skin);
    lo.rect(21, 18 + bob, 16, 6, steelMid);
    lo.rect(23, 18 + bob, 12, 2, bronzeHi);
    lo.rect(27, 15 + bob, 4, 4, bronzeHi); // Crest
    // Curved dwarf helm horns
    lo.line(21, 21 + bob, 15, 16 + bob, '#d9d6cc', 2);
    lo.line(37, 21 + bob, 43, 16 + bob, '#d9d6cc', 2);
    // Glowing fierce amber eyes
    lo.rect(29, 25 + bob, 2, 2, amber);
    lo.rect(33, 25 + bob, 2, 2, amber);

    // Thick braided dwarf beard hanging over chest armor
    lo.rect(20, 29 + bob, 18, 9, beard);
    lo.rect(22, 30 + bob, 5, 10, beardHi);
    lo.rect(30, 30 + bob, 5, 10, beard);
    lo.rect(23, 39 + bob, 3, 2, bronzeHi); // Braid clasp
    lo.rect(31, 39 + bob, 3, 2, bronzeHi);

    // Off-hand bronze shield / bracer
    lo.rect(12, 36 + bob, 6, 10, steelDark);
    lo.rect(13, 37 + bob, 4, 8, bronze);

    // Enchanted Stone Warhammer with glowing amber core!
    const hx = swing ? 47 : overhead ? 24 : slam ? 32 : 43;
    const hy = swing ? 34 + bob : overhead ? 8 + bob : slam ? 12 + bob : 24 + bob;
    const handleX = swing ? 37 : overhead ? 30 : 38;
    const handleY = swing ? 38 + bob : overhead ? 28 + bob : 38 + bob;
    lo.line(handleX, handleY, hx, hy, '#6b492e', 3);
    // Heavy stone hammerhead
    const headX = swing ? 44 : overhead ? 18 : slam ? 26 : 39;
    const headY = swing ? 27 + bob : overhead ? 2 + bob : slam ? 8 + bob : 18 + bob;
    lo.rect(headX, headY, 11, 13, '#4e5866');
    lo.rect(headX + 1, headY + 1, 9, 11, '#798799');
    lo.rect(headX, headY, 11, 2, bronzeHi);
    lo.rect(headX, headY + 11, 11, 2, bronzeHi);
    // Glowing amber rune core inside warhammer
    lo.rect(headX + 3, headY + 4, 5, 5, amber);
    lo.rect(headX + 4, headY + 5, 3, 3, amberCore);
    if (overhead) {
      lo.rect(headX + 2, headY + 3, 7, 1, amberCore);
      lo.rect(headX + 2, headY + 9, 7, 1, amberCore);
    }
  });

  makeTex(scene, 'hud_portrait_stone', 48, 48, (g) => {
    g.rect(0, 0, 48, 48, '#0b0e17');
    g.rect(2, 2, 44, 44, '#241c14');
    g.rect(4, 4, 40, 40, '#36281c');
    g.rect(6, 30, 36, 16, '#4d5866');
    g.rect(10, 30, 28, 3, '#e8ba61');
    g.ellipse(24, 22, 11, 11, '#e0b89e');
    g.rect(12, 11, 24, 8, '#616d7d');
    g.rect(15, 11, 18, 2, '#e8ba61');
    g.line(12, 16, 6, 9, '#dbd6cb', 3);
    g.line(36, 16, 42, 9, '#dbd6cb', 3);
    g.rect(18, 21, 3, 2, '#ffb833');
    g.rect(27, 21, 3, 2, '#ffb833');
    g.rect(13, 27, 22, 14, '#a36434');
    g.rect(16, 28, 6, 13, '#d48d4d');
    g.rect(26, 28, 6, 13, '#d48d4d');
    g.line(0, 0, 47, 0, '#e8ba61', 2);
    g.line(0, 46, 47, 46, '#8f6528', 2);
  });

  makeIcon(scene, 'icon_stone_q', '#1c150c', '#382a1a', '#e8ba61', '#856024', (g) => {
    g.line(8, 26, 24, 10, '#6b492e', 3);
    g.rect(16, 5, 13, 12, '#7d8a9c');
    g.rect(19, 8, 7, 6, '#ffb833');
    g.rect(21, 9, 3, 3, '#fff2a6');
    g.line(4, 14, 12, 14, '#ffcb59', 2);
  });
  makeIcon(scene, 'icon_stone_w', '#1c150c', '#382a1a', '#e8ba61', '#856024', (g) => {
    g.ellipse(17, 22, 12, 6, '#d98f2b');
    g.ellipse(17, 22, 8, 3, '#ffe285');
    g.rect(14, 8, 6, 11, '#798799');
    g.rect(12, 6, 10, 4, '#ffb833');
  });
  makeIcon(scene, 'icon_stone_e', '#1c150c', '#382a1a', '#e8ba61', '#856024', (g) => {
    g.line(6, 24, 17, 8, '#ffcb59', 3);
    g.line(17, 8, 27, 24, '#ffb833', 3);
    g.ellipse(26, 25, 4, 2, '#fff2a6');
  });
  makeIcon(scene, 'icon_stone_r', '#1c150c', '#2e2b27', '#ffd26b', '#877965', (g) => {
    g.rect(9, 10, 16, 18, '#8a99ad');
    g.rect(11, 12, 12, 14, '#bcc9d9');
    g.rect(12, 15, 4, 3, '#ffb833');
    g.rect(18, 15, 4, 3, '#ffb833');
    g.line(9, 22, 17, 19, '#ffb833', 2);
    g.line(25, 13, 18, 21, '#ffe89c', 1);
  });
  makeIcon(scene, 'icon_stone_r2', '#26100a', '#4d1f12', '#ff8c42', '#9e3616', (g) => {
    // Colossal Haymaker fist & golden kinetic impact ring
    g.ellipse(17, 17, 12, 10, '#ff8c24');
    g.rect(8, 12, 14, 12, '#e8ba61');
    g.rect(10, 14, 10, 8, '#ffe285');
    g.line(22, 12, 29, 7, '#fff8c4', 2);
    g.line(23, 17, 30, 17, '#ffffff', 2);
    g.line(22, 22, 29, 27, '#ffcb59', 2);
  });
  makeIcon(scene, 'icon_stone_shift', '#1c150c', '#382a1a', '#e8ba61', '#856024', (g) => {
    g.rect(10, 9, 14, 16, '#798799');
    g.rect(12, 11, 10, 12, '#e8ba61');
    g.line(4, 17, 11, 17, '#fff2a6', 2);
  });

  makeTex(scene, 'fx_storm_hammer', 28, 28, (g) => {
    g.line(5, 22, 18, 9, '#6b492e', 3);
    g.rect(11, 3, 13, 13, '#6b798c');
    g.rect(13, 5, 9, 9, '#9baabf');
    g.rect(15, 7, 5, 5, '#ffb833');
    g.rect(16, 8, 3, 3, '#fff5b8');
    g.outline('#0b0e17');
  });

  // Overhead Hammer Cleave Arc Smear (68x68)
  makeTex(scene, 'fx_hammer_arc', 68, 68, (g) => {
    for (let deg = -80; deg <= 40; deg += 2) {
      const rad = (deg * Math.PI) / 180;
      const t = (deg + 80) / 120;
      const thick = Math.max(2, Math.round(3 + t * 9));
      const rBase = 24;
      for (let dr = 0; dr < thick; dr++) {
        const r = rBase + dr;
        const x = 18 + Math.cos(rad) * r;
        const y = 34 + Math.sin(rad) * r;
        const col = dr >= thick - 2 ? '#fff8cc' : dr >= thick - 5 ? '#ffd25a' : '#ff8c24';
        g.px(x, y, col);
        g.px(x + 1, y, col);
      }
    }
  });

  // Jagged Ground Fissure / Crack Decal (88x22)
  makeTex(scene, 'fx_ground_crack', 88, 22, (g) => {
    g.line(44, 2, 18, 12, '#0b0c12', 3);
    g.line(44, 2, 70, 12, '#0b0c12', 3);
    g.line(44, 2, 34, 19, '#0b0c12', 3);
    g.line(44, 2, 56, 19, '#0b0c12', 3);
    g.line(18, 12, 4, 16, '#0b0c12', 2);
    g.line(70, 12, 84, 16, '#0b0c12', 2);
    g.line(44, 3, 20, 12, '#ff8c24', 2);
    g.line(44, 3, 68, 12, '#ff8c24', 2);
    g.line(44, 3, 35, 17, '#ffb833', 1);
    g.line(44, 3, 55, 17, '#ffb833', 1);
    g.rect(40, 1, 8, 4, '#fff2a6');
    g.rect(42, 0, 4, 2, '#ffffff');
  });
}

// ============================================================================
// HERO 4: THE DEMON ARCHER (Valla-inspired Agile Marksman)
// ============================================================================
function generateDemonArcher(scene: Phaser.Scene): void {
  // 5 frames: 0=Idle, 1=Run A, 2=Run B, 3=Dual-Shot, 4=Strafe Spin
  make2xSheet(scene, 'demon_archer', 116, 118, 5, (lo, f) => {
    const bob = f === 1 || f === 2 ? -1 : 0;
    const stride = f === 1 ? -3 : f === 2 ? 3 : 0;
    const scarfSw = f === 1 ? -4 : f === 2 ? 2 : f === 4 ? -5 : -2;
    const strafe = f === 4;

    const cloakDark = '#241a2b';
    const cloakMid = '#3d2c4a';
    const leather = '#4d3a40';
    const steel = '#8c94a6';
    const scarf = '#d62b4d';
    const scarfHi = '#ff5c7c';
    const skin = '#dec4cf';
    const boltViolet = '#d96bff';
    const boltCore = '#ffe0ff';

    // Flowing crimson scarf trailing dramatically behind!
    lo.line(26, 22 + bob, 10 + scarfSw, 28 + bob, scarf, 3);
    lo.line(24, 24 + bob, 12 + scarfSw, 35 + bob, scarf, 2);
    lo.line(18 + scarfSw, 26 + bob, 11 + scarfSw, 28 + bob, scarfHi, 1);

    // Agile boots planted strictly at rows 52..57 -> maxY = 115
    lo.rect(22 + stride, 46, 5, 11, cloakDark);
    lo.rect(22 + stride, 55, 6, 3, steel);
    lo.rect(31 - stride, 46, 5, 11, cloakDark);
    lo.rect(31 - stride, 55, 6, 3, steel);

    // Dark leather & iron battle tunic + hooded cloak tails
    lo.rect(19, 32 + bob, 20, 15, cloakDark);
    lo.rect(21, 24 + bob, 16, 18, cloakMid);
    lo.rect(23, 25 + bob, 12, 12, leather);
    lo.rect(21, 35 + bob, 16, 3, steel); // Belt
    lo.px(29, 36 + bob, scarfHi);

    // Hooded head + shadowed face + glowing magenta/amber eyes
    lo.rect(21, 10 + bob, 15, 13, cloakDark);
    lo.rect(22, 11 + bob, 13, 10, cloakMid);
    lo.rect(26, 14 + bob, 8, 7, skin);
    lo.rect(25, 13 + bob, 10, 3, cloakDark);
    lo.rect(30, 16 + bob, 2, 2, '#ff6e9c');
    lo.px(31, 16 + bob, '#ffffff');
    // Crimson neck scarf wrap
    lo.rect(23, 21 + bob, 12, 3, scarf);

    // Dual Hand Crossbows (fanned wide during Strafe!)
    const drawBow = (bx: number, by: number, dir: number): void => {
      lo.line(bx, by, bx + dir * 7, by, '#59424a', 2);
      lo.line(bx + dir * 5, by - 4, bx + dir * 5, by + 4, steel, 2);
      lo.px(bx + dir * 7, by, boltViolet);
      if (f === 3 || strafe) {
        lo.px(bx + dir * 9, by, boltCore);
      }
    };

    if (strafe) {
      drawBow(17, 29 + bob, -1);
      drawBow(39, 29 + bob, 1);
    } else {
      drawBow(19, 30 + bob, 1);
      drawBow(35, 27 + bob, 1);
    }
  });

  makeTex(scene, 'hud_portrait_archer', 48, 48, (g) => {
    g.rect(0, 0, 48, 48, '#0b0e17');
    g.rect(2, 2, 44, 44, '#241328');
    g.rect(4, 4, 40, 40, '#361a3b');
    g.ellipse(24, 22, 13, 14, '#2b1e36');
    g.rect(11, 29, 26, 17, '#3d2c4a');
    g.rect(13, 29, 22, 5, '#d62b4d');
    g.rect(16, 17, 16, 11, '#dec4cf');
    g.rect(12, 10, 24, 9, '#241a2b');
    g.rect(19, 21, 3, 2, '#ff6e9c');
    g.rect(26, 21, 3, 2, '#ff6e9c');
    g.px(20, 21, '#ffffff');
    g.px(27, 21, '#ffffff');
    g.line(0, 0, 47, 0, '#ff5c7c', 2);
    g.line(0, 46, 47, 46, '#9e2648', 2);
  });

  makeIcon(scene, 'icon_archer_q', '#1c0f24', '#381c45', '#d96bff', '#752b91', (g) => {
    g.line(6, 22, 26, 10, '#d96bff', 3);
    g.rect(22, 7, 6, 6, '#ffe0ff');
    g.line(18, 16, 26, 24, '#ff5c7c', 2);
  });
  makeIcon(scene, 'icon_archer_w', '#1c0f24', '#381c45', '#d96bff', '#752b91', (g) => {
    g.line(6, 17, 27, 7, '#ff6e9c', 2);
    g.line(6, 17, 28, 17, '#e28cff', 2);
    g.line(6, 17, 27, 27, '#ff6e9c', 2);
    g.rect(25, 16, 4, 3, '#ffffff');
  });
  makeIcon(scene, 'icon_archer_e', '#1c0f24', '#381c45', '#ff5c7c', '#912b4a', (g) => {
    g.line(7, 23, 18, 10, '#ff5c7c', 4);
    g.line(18, 10, 27, 22, '#ffd6e6', 2);
    g.rect(5, 21, 5, 3, '#d96bff');
  });
  makeIcon(scene, 'icon_archer_r', '#1c0f24', '#381c45', '#ff5c7c', '#752b91', (g) => {
    g.ellipse(17, 17, 10, 10, '#6e226b');
    g.line(17, 6, 17, 28, '#ff7ca3', 2);
    g.line(6, 17, 28, 17, '#e28cff', 2);
    g.rect(14, 14, 6, 6, '#ffffff');
  });
  makeIcon(scene, 'icon_archer_r2', '#260a16', '#4a1428', '#ff4d7a', '#8c1f40', (g) => {
    // Swooping Rain of Vengeance shadow beast wings
    g.line(5, 11, 17, 21, '#d96bff', 3);
    g.line(29, 11, 17, 21, '#d96bff', 3);
    g.line(8, 8, 17, 18, '#ff4d7a', 2);
    g.line(26, 8, 17, 18, '#ff4d7a', 2);
    g.rect(15, 16, 4, 6, '#24142b');
    g.px(15, 18, '#ff85a2');
    g.px(18, 18, '#ff85a2');
    g.line(17, 22, 17, 29, '#ffccd8', 2);
  });
  makeIcon(scene, 'icon_archer_shift', '#1c0f24', '#381c45', '#d96bff', '#752b91', (g) => {
    g.rect(5, 13, 9, 2, '#ff7ca3');
    g.rect(3, 18, 11, 2, '#e28cff');
    g.line(20, 10, 22, 24, '#ff9ec0', 3);
  });

  makeTex(scene, 'fx_violet_bolt', 22, 8, (g) => {
    g.line(2, 4, 19, 4, '#c44dff', 4);
    g.line(6, 4, 20, 4, '#ffd6ff', 2);
    g.outline('#1a0a24');
  });
  makeTex(scene, 'fx_hungering_arrow', 30, 12, (g) => {
    g.line(2, 6, 26, 6, '#b833ff', 4);
    g.line(8, 6, 27, 6, '#ff85c0', 2);
    g.rect(23, 3, 4, 6, '#ffffff');
    g.outline('#1c0824');
  });
  makeTex(scene, 'fx_shadow_beast', 48, 32, (g) => {
    // Crisp 16-bit dark-violet/crimson swooping Shadow Beast for Rain of Vengeance
    g.line(4, 10, 22, 18, '#5c1f6e', 5);
    g.line(44, 10, 26, 18, '#5c1f6e', 5);
    g.line(6, 8, 22, 16, '#b833ff', 2);
    g.line(42, 8, 26, 16, '#b833ff', 2);
    g.ellipse(24, 18, 7, 8, '#2b1236');
    g.ellipse(24, 16, 5, 5, '#d62b4d');
    g.rect(20, 17, 2, 2, '#ffeb99');
    g.rect(26, 17, 2, 2, '#ffeb99');
    g.line(20, 23, 24, 29, '#ff5c7c', 2);
    g.line(28, 23, 24, 29, '#ff5c7c', 2);
    g.outline('#12061c');
  });
  makeTex(scene, 'fx_caltrop', 12, 10, (g) => {
    g.line(2, 8, 6, 2, '#8c94a6', 2);
    g.line(10, 8, 6, 2, '#8c94a6', 2);
    g.line(2, 8, 10, 8, '#5c4b66', 2);
    g.px(6, 1, '#ff5c7c');
    g.px(2, 8, '#d96bff');
    g.px(9, 8, '#d96bff');
    g.outline('#0f0817');
  });
}

// ============================================================================
// HERO 5: THE TACTICAL RANGER (Raynor-inspired Sci-Fi Rifleman)
// ============================================================================
function generateTacticalRanger(scene: Phaser.Scene): void {
  // 5 frames: 0=Idle, 1=Run A, 2=Run B, 3=Rifle Fire, 4=Tactical Slide
  make2xSheet(scene, 'tactical_ranger', 116, 118, 5, (lo, f) => {
    const bob = f === 1 || f === 2 ? -1 : f === 4 ? 4 : 0;
    const stride = f === 1 ? -3 : f === 2 ? 3 : 0;
    const fire = f === 3;

    const armorDark = '#1b355e';
    const armorMid = '#2c5ba1';
    const armorHi = '#4f8ae0';
    const orange = '#eb8428';
    const orangeHi = '#ffba52';
    const steel = '#6b778a';
    const gunDark = '#2d3440';
    const visor = '#5ceeff';

    // Bulky power-armor boots planted strictly at rows 50..57 -> maxY = 115
    lo.rect(20 + stride, 46, 7, 12, armorDark);
    lo.rect(20 + stride, 54, 8, 4, orange);
    lo.rect(31 - stride, 46, 7, 12, armorDark);
    lo.rect(31 - stride, 54, 8, 4, orange);

    // Heavy blue-and-orange power armor torso
    lo.rect(18, 25 + bob, 22, 22, armorDark);
    lo.rect(20, 26 + bob, 18, 19, armorMid);
    lo.rect(22, 27 + bob, 12, 12, armorHi);
    lo.rect(20, 39 + bob, 18, 4, orange);

    // Oversized power-armor shoulder pauldrons!
    lo.rect(11, 21 + bob, 10, 12, armorMid);
    lo.rect(12, 21 + bob, 8, 3, orangeHi);
    lo.rect(35, 21 + bob, 10, 12, armorMid);
    lo.rect(36, 21 + bob, 8, 3, orangeHi);

    // Armored marine helmet with glowing amber/cyan visor!
    lo.ellipse(29, 17 + bob, 7, 7, armorMid);
    lo.ellipse(28, 15 + bob, 5, 4, armorHi);
    lo.rect(27, 15 + bob, 8, 4, visor);
    lo.px(32, 15 + bob, '#ffffff');
    lo.rect(22, 11 + bob, 10, 2, orange);

    // Heavy Plasma Rifle (extends right with muzzle flash when firing!)
    const gunY = 31 + bob;
    lo.rect(26, gunY, 24, 6, gunDark);
    lo.rect(28, gunY + 1, 18, 2, steel);
    lo.rect(42, gunY + 1, 6, 3, orangeHi);
    if (fire) {
      lo.rect(50, gunY - 2, 6, 10, '#ffae33');
      lo.rect(51, gunY, 5, 6, '#fff8c4');
    }
  });

  makeTex(scene, 'hud_portrait_ranger', 48, 48, (g) => {
    g.rect(0, 0, 48, 48, '#0b0e17');
    g.rect(2, 2, 44, 44, '#11223b');
    g.rect(4, 4, 40, 40, '#193357');
    g.rect(4, 28, 40, 18, '#2c5ba1');
    g.rect(4, 28, 12, 4, '#ffba52');
    g.rect(32, 28, 12, 4, '#ffba52');
    g.ellipse(24, 22, 12, 12, '#3d70bd');
    g.rect(14, 18, 20, 8, '#5ceeff');
    g.rect(18, 19, 10, 3, '#e6fcff');
    g.line(0, 0, 47, 0, '#ffba52', 2);
    g.line(0, 46, 47, 46, '#2c5ba1', 2);
  });

  makeIcon(scene, 'icon_ranger_q', '#0e192b', '#1b3152', '#ffba52', '#8f5916', (g) => {
    g.line(4, 17, 29, 17, '#ff9824', 5);
    g.line(8, 17, 29, 17, '#fff2a6', 2);
    g.rect(24, 12, 5, 10, '#ffba52');
  });
  makeIcon(scene, 'icon_ranger_w', '#0e192b', '#1b3152', '#ffd26b', '#8f5916', (g) => {
    g.ellipse(17, 17, 10, 10, '#c48921');
    g.ellipse(17, 17, 6, 6, '#ffe885');
    g.rect(15, 7, 4, 20, '#ffffff');
    g.rect(7, 15, 20, 4, '#ffffff');
  });
  makeIcon(scene, 'icon_ranger_e', '#0e192b', '#173828', '#52ff88', '#1c7a3b', (g) => {
    g.rect(14, 7, 6, 20, '#52ff88');
    g.rect(7, 14, 20, 6, '#52ff88');
    g.rect(15, 15, 4, 4, '#e6fff0');
  });
  makeIcon(scene, 'icon_ranger_r', '#0e192b', '#1b3152', '#ff7b52', '#8c311b', (g) => {
    g.rect(5, 8, 24, 8, '#7a8a9e');
    g.rect(9, 6, 16, 4, '#ffba52');
    g.line(12, 16, 10, 29, '#ff6842', 3);
    g.line(22, 16, 24, 29, '#ffba52', 3);
  });
  makeIcon(scene, 'icon_ranger_r2', '#0b1c2b', '#15344f', '#6ceeff', '#267899', (g) => {
    // Sleek blue/cyan Banshee escort gunship icon
    g.rect(7, 13, 20, 7, '#3f76c4');
    g.rect(12, 9, 12, 5, '#5ceeff');
    g.rect(5, 11, 7, 3, '#ffba52');
    g.rect(22, 18, 6, 3, '#ffae33');
    g.line(10, 22, 15, 28, '#5ceeff', 2);
    g.line(24, 22, 19, 28, '#ff9824', 2);
  });
  makeIcon(scene, 'icon_ranger_shift', '#0e192b', '#1b3152', '#5ceeff', '#1c5d8a', (g) => {
    g.rect(5, 22, 14, 3, '#ffae33');
    g.line(14, 21, 24, 12, '#4f8ae0', 4);
    g.rect(22, 10, 5, 4, '#5ceeff');
  });

  makeTex(scene, 'fx_plasma_round', 24, 8, (g) => {
    g.line(2, 4, 21, 4, '#ff9824', 4);
    g.line(7, 4, 22, 4, '#fff7bd', 2);
    g.outline('#1c1008');
  });
  makeTex(scene, 'fx_penetrating_round', 40, 12, (g) => {
    g.line(2, 6, 36, 6, '#ff6824', 6);
    g.line(6, 6, 37, 6, '#ffcb52', 4);
    g.line(12, 6, 38, 6, '#ffffff', 2);
    g.outline('#1c0d06');
  });
  makeTex(scene, 'fx_pepper_round', 28, 12, (g) => {
    g.line(2, 6, 25, 6, '#ffae24', 6);
    g.line(6, 6, 26, 6, '#fff7bd', 3);
    g.outline('#1c1008');
  });

  // High-Altitude Hyperion Battlecruiser Silhouette (196x58)
  makeTex(scene, 'fx_hyperion_ship', 196, 58, (g) => {
    g.rect(28, 22, 140, 18, '#2b3445');
    g.rect(40, 14, 100, 10, '#44526b');
    g.rect(128, 18, 48, 22, '#3a465c');
    g.rect(144, 12, 34, 14, '#586985');
    // Hammerhead prow & glowing engine thrusters
    g.rect(168, 22, 22, 16, '#6f809e');
    g.rect(12, 24, 18, 12, '#ff9824');
    g.rect(4, 26, 12, 8, '#fff2a6');
    // Underbelly weapon batteries & orange hull stripes
    g.rect(60, 26, 86, 4, '#eb8428');
    g.rect(54, 40, 12, 6, '#ff6842');
    g.rect(96, 40, 12, 6, '#ff6842');
    g.rect(138, 40, 12, 6, '#ffae33');
    g.rect(154, 16, 16, 4, '#5ceeff'); // Bridge windows
    g.outline('#0a0e17');
  });

  // Escort Banshee Raider Gunship (44x24)
  makeTex(scene, 'fx_banshee_raider', 44, 24, (g) => {
    // Rear twin thruster glow
    g.rect(2, 10, 6, 4, '#5ceeff');
    g.rect(3, 11, 4, 2, '#e6fcff');
    // Sleek Terran-style blue/orange fuselage
    g.rect(8, 8, 24, 9, '#2c5ba1');
    g.rect(10, 6, 16, 4, '#4f8ae0');
    g.rect(26, 10, 12, 6, '#3c6eb8');
    // Cockpit canopy
    g.rect(24, 7, 9, 4, '#5ceeff');
    g.rect(27, 8, 4, 2, '#ffffff');
    // Twin orange rotor nacelles & underbelly weapon pods
    g.rect(12, 4, 8, 3, '#eb8428');
    g.rect(12, 16, 12, 3, '#ffba52');
    g.rect(26, 16, 8, 2, '#ff6842');
    g.outline('#0b0e17');
  });

  // ============================================================================
  // ANIMATED 4-FRAME HERO ABILITY FX SPRITESHEETS (Heroes 2-5)
  // ============================================================================
  // 1. Frost Sorceress — Water Elemental animated sheet (4 x 56x68)
  make2xSheet(scene, 'fx_water_elem_sheet', 56, 68, 4, (l, f) => {
    const wave = f === 0 ? 0 : f === 1 ? -1 : f === 2 ? 0 : 1;
    const tail = f % 2 === 0 ? 0 : 2;
    l.line(14, 31, 14 + tail, 20, '#1357a8', 4);
    l.line(14, 29, 13 - tail, 21, '#2ca8f5', 2);
    l.ellipse(14, 15 + wave, 7, 6, '#1a75d2');
    l.ellipse(14, 14 + wave, 5, 5, '#42c8ff');
    l.rect(6, 11 + wave, 5, 6, '#58deff');
    l.rect(17, 11 - wave, 5, 6, '#58deff');
    l.line(6, 11 + wave, 4, 6 + wave, '#aef6ff', 2);
    l.line(21, 11 - wave, 23, 6 - wave, '#aef6ff', 2);
    l.ellipse(14, 7 + wave, 4, 4, '#2cb2ff');
    l.rect(11, 3 + wave, 6, 3, '#b8f7ff');
    const eyeCol = f === 1 || f === 3 ? '#ffffff' : '#9cf7ff';
    l.rect(11, 7 + wave, 2, 2, eyeCol);
    l.rect(15, 7 + wave, 2, 2, eyeCol);
  });

  // 2. Frost Sorceress — Ring of Frost erupting ice spikes (4 x 96x34)
  make2xSheet(scene, 'fx_ring_frost_sheet', 96, 34, 4, (l, f) => {
    const grow = [0.35, 0.78, 1.0, 0.65][f];
    const baseCol = f === 2 ? '#ffffff' : '#78eeff';
    const positions = [5, 11, 18, 24, 30, 37, 43];
    positions.forEach((px, idx) => {
      const maxH = idx % 2 === 0 ? 12 : 8;
      const h = Math.max(2, Math.round(maxH * grow));
      l.line(px, 15, px, 15 - h, '#1fa6eb', 3);
      l.line(px, 14, px, 15 - h, baseCol, 1);
      if (f === 2) l.px(px, 14 - h, '#ffffff');
    });
    l.rect(3, 14, 42, 2, f === 2 ? '#e6fdff' : '#48d0ff');
  });

  // 3. Stone Guardian — Haymaker colossal shock-fist wave (4 x 64x48)
  make2xSheet(scene, 'fx_haymaker_fist_sheet', 64, 48, 4, (l, f) => {
    const shift = f * 3;
    const fistCol = f === 2 ? '#fff2a6' : '#ffba52';
    const rimCol = f === 1 ? '#ffffff' : '#ff7b24';
    if (f < 3) {
      l.rect(6 + shift, 8, 11, 9, rimCol);
      l.rect(8 + shift, 10, 8, 5, fistCol);
      l.line(2 + shift, 7, 10 + shift, 4, '#fff8c4', 2);
      l.line(2 + shift, 17, 10 + shift, 20, '#ffcb59', 2);
    }
    const r = 4 + f * 3;
    l.line(18 + shift, 12 - r, 24 + shift, 12, '#ffd25a', 2);
    l.line(18 + shift, 12 + r, 24 + shift, 12, '#ff8c24', 2);
    l.line(20 + shift, 12 - Math.round(r * 0.6), 27 + shift, 12, '#ffffff', 1);
    l.line(20 + shift, 12 + Math.round(r * 0.6), 27 + shift, 12, '#ffe885', 1);
  });

  // 4. Demon Archer — Rain of Vengeance flapping Shadow Beast (4 x 52x36)
  make2xSheet(scene, 'fx_shadow_beast_sheet', 52, 36, 4, (l, f) => {
    const wingY = [4, 11, 16, 10][f];
    l.line(2, wingY, 12, 10, '#5c1f6e', 3);
    l.line(24, wingY, 14, 10, '#5c1f6e', 3);
    l.line(3, wingY - 1, 12, 9, '#b833ff', 1);
    l.line(23, wingY - 1, 14, 9, '#b833ff', 1);
    l.ellipse(13, 10, 4, 4, '#2b1236');
    l.ellipse(13, 9, 3, 2, '#d62b4d');
    l.px(11, 9, '#ffeb99');
    l.px(15, 9, '#ffeb99');
    l.line(11, 12, 13, 15, '#ff5c7c', 2);
  });

  // 5. Tactical Ranger — Banshee Raider spinning-rotor gunship (4 x 48x26)
  make2xSheet(scene, 'fx_banshee_sheet', 48, 26, 4, (l, f) => {
    // Pulsing cyan thruster tail
    const thrustLen = f % 2 === 0 ? 4 : 2;
    l.rect(4 - thrustLen, 6, thrustLen, 2, f % 2 === 0 ? '#e6fcff' : '#5ceeff');
    // Sleek fuselage
    l.rect(4, 4, 13, 5, '#2c5ba1');
    l.rect(6, 3, 8, 2, '#4f8ae0');
    l.rect(14, 5, 6, 3, '#3c6eb8');
    l.rect(13, 4, 5, 2, '#5ceeff');
    l.px(15, 4, '#ffffff');
    // Orange nacelles & spinning rotor blur
    l.rect(6, 2, 5, 2, '#eb8428');
    l.rect(6, 8, 6, 2, '#ffba52');
    l.rect(14, 8, 4, 1, '#ff6842');
    const rotorW = f % 2 === 0 ? 8 : 5;
    l.rect(9 - Math.floor(rotorW / 2), 1, rotorW, 1, '#c8f8ff');
    l.rect(14 - Math.floor(rotorW / 2), 1, rotorW, 1, '#c8f8ff');
  });
}
