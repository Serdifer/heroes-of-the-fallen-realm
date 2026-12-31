import Phaser from 'phaser';

class PixelGrid {
  public readonly w: number;
  public readonly h: number;
  private data: Array<string | null>;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Array<string | null>(w * h).fill(null);
  }

  public px(x: number, y: number, c: string): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    this.data[iy * this.w + ix] = c;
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

  public ellipse(cx: number, cy: number, rx: number, ry: number, c: string): void {
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
      for (let x = -Math.ceil(rx); x <= Math.ceil(rx); x++) {
        if ((x * x) / (rx * rx + 0.05) + (y * y) / (ry * ry + 0.05) <= 1) {
          this.px(cx + x, cy + y, c);
        }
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

  public outline(color = '#0b0e17'): void {
    const snap = this.data.slice();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (snap[y * this.w + x] !== null) continue;
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < this.w && ny < this.h && snap[ny * this.w + nx] !== null) {
            this.data[y * this.w + x] = color;
            break;
          }
        }
      }
    }
  }

  public blit(ctx: CanvasRenderingContext2D, ox = 0, oy = 0, scale = 1): void {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const c = this.data[y * this.w + x];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
      }
    }
  }
}

function make2xBossSheet(
  scene: Phaser.Scene,
  key: string,
  fw: number,
  fh: number,
  frames: number,
  drawLo: (lo: PixelGrid, f: number) => void
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, fw * frames, fh);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, fw * frames, fh);
  const loW = Math.floor(fw / 2);
  const loH = Math.floor(fh / 2);
  for (let i = 0; i < frames; i++) {
    const lo = new PixelGrid(loW, loH);
    drawLo(lo, i);
    lo.outline('#0b0e17');
    lo.blit(ctx, i * fw, 0, 2);
    tex.add(i, 0, i * fw, 0, fw, fh);
  }
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

function makeFx(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: PixelGrid) => void): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  const g = new PixelGrid(w, h);
  draw(g);
  g.blit(ctx, 0, 0, 1);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

/**
 * Generates distinct 16-bit procedural pixel-art spritesheets for all 6 new
 * non-sword-knight boss archetypes plus their arena FX textures.
 */
export function generateBossSprites(scene: Phaser.Scene): void {
  // 1. THE INFERNAL BEHEMOTH (160x136, 3 frames: 0=Stride, 1=Windup, 2=Slam, FEET_Y=132 -> lo y=65)
  make2xBossSheet(scene, 'boss_infernal_behemoth', 160, 136, 3, (lo, f) => {
    const crouch = f === 2 ? 4 : 0;
    const raise = f === 1 ? -4 : 0;
    const obsDark = '#1e1717';
    const obsMid = '#362726';
    const obsHi = '#523b38';
    const magma = '#ff6a1a';
    const molten = '#ffc93b';
    const core = '#fff5b8';

    // Tattered ember wings behind broad hunched back
    const wingY = f === 1 ? 14 : 20 + crouch;
    lo.line(34, 28 + crouch, 10, wingY, '#2e1614', 4);
    lo.line(10, wingY, 6, wingY + 18, '#541f18', 3);
    lo.line(14, wingY + 6, 26, wingY + 22, magma, 2);
    lo.line(44, 28 + crouch, 64, wingY - 2, '#2e1614', 4);
    lo.line(64, wingY - 2, 72, wingY + 16, '#541f18', 3);

    // Massive digitigrade legs planted flush at y=65
    lo.rect(24, 48 + crouch, 11, 17 - crouch, obsDark);
    lo.rect(26, 49 + crouch, 7, 14 - crouch, obsMid);
    lo.rect(22, 62, 14, 4, obsHi);
    lo.rect(45, 48 + crouch, 11, 17 - crouch, obsDark);
    lo.rect(47, 49 + crouch, 7, 14 - crouch, obsMid);
    lo.rect(44, 62, 15, 4, obsHi);

    // Colossal hunched obsidian torso with glowing magma rib cracks
    lo.ellipse(40, 34 + crouch, 20, 17, obsDark);
    lo.ellipse(40, 33 + crouch, 18, 15, obsMid);
    lo.ellipse(39, 28 + crouch, 13, 8, obsHi);
    // Glowing chest magma core & rib fissures
    lo.ellipse(42, 34 + crouch, 6, 5, magma);
    lo.ellipse(42, 34 + crouch, 4, 3, molten);
    lo.rect(41, 33 + crouch, 2, 2, core);
    lo.line(30, 30 + crouch, 38, 34 + crouch, magma, 1);
    lo.line(46, 34 + crouch, 54, 29 + crouch, magma, 1);
    lo.line(34, 41 + crouch, 46, 40 + crouch, molten, 1);

    // Brutal horned beast head (no sword, no knight helm!)
    lo.ellipse(43, 19 + crouch, 9, 8, obsDark);
    lo.ellipse(43, 18 + crouch, 7, 6, obsMid);
    lo.line(36, 15 + crouch, 26, 6 + crouch, '#c7b89c', 3);
    lo.line(49, 15 + crouch, 60, 7 + crouch, '#c7b89c', 3);
    lo.rect(44, 17 + crouch, 3, 2, molten);
    lo.rect(49, 17 + crouch, 3, 2, molten);
    lo.rect(43, 22 + crouch, 7, 2, magma);

    // Enormous clawed fists (raise on windup, slam down on frame 2!)
    const lx = f === 1 ? 18 : f === 2 ? 22 : 20;
    const ly = f === 1 ? 16 + raise : f === 2 ? 52 : 38;
    const rx = f === 1 ? 60 : f === 2 ? 56 : 58;
    const ry = f === 1 ? 14 + raise : f === 2 ? 52 : 36;
    lo.line(26, 26 + crouch, lx, ly, obsDark, 7);
    lo.ellipse(lx, ly + 4, 7, 7, obsMid);
    lo.rect(lx - 3, ly + 8, 2, 4, molten);
    lo.rect(lx + 1, ly + 8, 2, 4, molten);
    lo.line(54, 26 + crouch, rx, ry, obsDark, 7);
    lo.ellipse(rx, ry + 4, 7, 7, obsMid);
    lo.rect(rx - 3, ry + 8, 2, 4, molten);
    lo.rect(rx + 1, ry + 8, 2, 4, molten);
    if (f === 2) {
      lo.rect(rx - 6, 61, 14, 4, molten);
      lo.rect(lx - 6, 61, 14, 4, molten);
    }
  });

  // 2. THE GRAVE KEEPER (128x132, 3 frames: 0=Hover, 1=Lantern/Scythe Raise, 2=Reaping Sweep)
  make2xBossSheet(scene, 'boss_grave_keeper', 128, 132, 3, (lo, f) => {
    const bob = f === 1 ? -3 : f === 2 ? 1 : 0;
    const shroudDark = '#242d2e';
    const shroudMid = '#3b4a4a';
    const shroudMoss = '#536e66';
    const bone = '#dfd7c3';
    const teal = '#2de0b8';
    const tealBright = '#a6ffec';

    // Orbiting chipped tombstone shards
    const ox = f === 1 ? 4 : 0;
    lo.rect(9 + ox, 24 + bob, 6, 9, '#495459');
    lo.rect(10 + ox, 25 + bob, 4, 2, '#7d8d94');
    lo.rect(49 - ox, 20 + bob, 6, 8, '#495459');
    lo.rect(50 - ox, 21 + bob, 4, 2, '#7d8d94');

    // Tattered floating burial shroud (NO legs touching floor!)
    lo.ellipse(32, 36 + bob, 14, 18, shroudDark);
    lo.ellipse(32, 35 + bob, 11, 16, shroudMid);
    lo.rect(20, 48 + bob, 6, 9, shroudDark);
    lo.rect(28, 48 + bob, 7, 12, shroudMoss);
    lo.rect(37, 48 + bob, 6, 8, shroudDark);
    lo.px(22, 58 + bob, teal);
    lo.px(31, 61 + bob, teal);

    // Hunched hooded head & glowing soul-teal eyes
    lo.ellipse(32, 18 + bob, 9, 10, shroudDark);
    lo.ellipse(32, 17 + bob, 7, 8, shroudMoss);
    lo.ellipse(34, 19 + bob, 5, 5, '#090e12');
    lo.rect(32, 18 + bob, 2, 2, tealBright);
    lo.rect(36, 18 + bob, 2, 2, tealBright);

    // Left hand: Wrought-iron cursed soul-lantern
    const lanternY = f === 1 ? 26 + bob : 34 + bob;
    lo.line(22, 30 + bob, 14, lanternY, shroudMid, 3);
    lo.rect(10, lanternY, 8, 10, '#1e2429');
    lo.rect(12, lanternY + 2, 4, 6, teal);
    lo.rect(13, lanternY + 3, 2, 4, tealBright);

    // Right hand: Long curved BONE SCYTHE
    if (f === 2) {
      lo.line(38, 34 + bob, 56, 30 + bob, bone, 2);
      lo.line(54, 20 + bob, 58, 42 + bob, bone, 3);
      lo.line(56, 22 + bob, 60, 40 + bob, tealBright, 2);
    } else {
      const topY = f === 1 ? 4 + bob : 10 + bob;
      lo.line(42, 46 + bob, 50, topY, bone, 2);
      lo.line(50, topY, 34, topY + 6, bone, 3);
      lo.line(48, topY + 2, 35, topY + 8, teal, 1);
    }
  });

  // 3. THE RAVEN LORD (124x138, 3 frames: 0=Regal Stance, 1=Staff Raised, 2=Flock Cast)
  make2xBossSheet(scene, 'boss_raven_lord', 124, 138, 3, (lo, f) => {
    const lean = f === 2 ? 3 : 0;
    const black = '#181421';
    const plumDark = '#2d1c3d';
    const plumMid = '#4c2c66';
    const featherHi = '#6e528f';
    const skull = '#e3dce8';
    const violet = '#b47dff';
    const gold = '#ffd25a';

    // Tall slender boots planted at lo y=66 -> FEET_Y=134
    lo.rect(24, 54, 5, 13, black);
    lo.rect(33, 54, 5, 13, black);

    // Layered midnight-black feather mantle & deep plum robes
    lo.ellipse(30, 38, 13, 18, black);
    lo.ellipse(30, 38, 9, 16, plumDark);
    lo.rect(26, 26, 8, 28, plumMid);
    lo.rect(28, 28, 4, 26, gold);
    // Feathered shoulder cloak flares
    lo.line(20, 26, 8, 36, black, 5);
    lo.line(18, 28, 9, 44, featherHi, 2);
    lo.line(38, 26, 48, 34, black, 4);

    // Pale Raven-Skull Mask/Collar with glowing violet/gold eyes
    lo.ellipse(30 + lean, 17, 7, 8, black);
    lo.rect(27 + lean, 13, 7, 8, skull);
    lo.line(33 + lean, 16, 41 + lean, 19, skull, 2); // sharp raven beak!
    lo.rect(30 + lean, 15, 2, 2, gold);
    lo.rect(33 + lean, 15, 2, 2, violet);
    // Tall feathery crown crest
    lo.line(27 + lean, 10, 22 + lean, 3, black, 2);
    lo.line(30 + lean, 10, 31 + lean, 2, featherHi, 2);
    lo.line(33 + lean, 10, 38 + lean, 4, black, 2);

    // Crooked Corvus Staff topped with glowing purple orb
    const sy = f === 1 ? 6 : f === 2 ? 14 : 12;
    const sx = f === 2 ? 52 : 46;
    lo.line(38, 52, sx, sy, '#3b2b3d', 2);
    lo.ellipse(sx, sy, 5, 5, violet);
    lo.ellipse(sx, sy, 3, 3, '#f0d9ff');
    lo.px(sx, sy, '#ffffff');
    if (f >= 1) {
      lo.line(sx - 7, sy, sx + 7, sy, gold, 1);
    }
  });

  // 4. WEBWEAVER QUEEN STUB (152x116, 3 frames)
  make2xBossSheet(scene, 'boss_webweaver_queen', 152, 116, 3, (lo, f) => {
    const legLift = f === 1 ? -4 : 0;
    const chDark = '#1d1429';
    const chMid = '#382252';
    const gem = '#c864ff';
    const amber = '#ffb833';
    // 4 pairs of arched spider legs
    for (const dx of [-24, -15, 15, 24]) {
      lo.line(38, 30, 38 + dx, 18 + legLift, chDark, 3);
      lo.line(38 + dx, 18 + legLift, 38 + dx + Math.sign(dx) * 8, 55, chMid, 3);
    }
    // Giant bulbous gem-studded abdomen
    lo.ellipse(26, 28, 16, 13, chDark);
    lo.ellipse(26, 27, 13, 10, chMid);
    lo.ellipse(24, 24, 4, 4, gem);
    lo.ellipse(32, 26, 3, 3, '#9ef4ff');
    // Armored cephalothorax + amber eyes
    lo.ellipse(46, 34, 11, 9, chDark);
    lo.ellipse(46, 33, 9, 7, chMid);
    lo.rect(48, 30, 2, 2, amber);
    lo.rect(52, 31, 2, 2, amber);
    lo.rect(50, 34, 2, 2, '#fff2a6');
    // Fangs
    lo.line(53, 38, 57, 45, '#e6e0f0', 2);
    lo.line(49, 39, 52, 46, '#e6e0f0', 2);
  });

  // 5. GARDEN TERROR STUB (148x136, 3 frames)
  make2xBossSheet(scene, 'boss_garden_terror', 148, 136, 3, (lo, f) => {
    const raise = f === 1 ? -4 : 0;
    const bark = '#3b291e';
    const barkHi = '#5e4332';
    const vine = '#2e6e38';
    const leaf = '#59c452';
    const blossom = '#eb4fd9';
    lo.rect(24, 48, 10, 18, bark);
    lo.rect(42, 48, 10, 18, bark);
    lo.ellipse(37, 34, 17, 18, bark);
    lo.ellipse(37, 34, 14, 15, barkHi);
    lo.ellipse(37, 22, 12, 8, vine);
    lo.ellipse(29, 17, 6, 5, blossom);
    lo.ellipse(45, 19, 6, 5, blossom);
    lo.rect(36, 15, 4, 4, leaf);
    lo.rect(34, 30, 3, 2, '#7dffaa');
    lo.rect(42, 30, 3, 2, '#7dffaa');
    lo.line(22, 32, 12, 24 + raise, vine, 5);
    lo.line(52, 32, 62, 24 + raise, vine, 5);
  });

  // 6. SUN-TEMPLE GUARDIAN STUB (132x132, 3 frames)
  make2xBossSheet(scene, 'boss_sun_guardian', 132, 132, 3, (lo, f) => {
    const bob = f === 1 ? -3 : f === 2 ? 2 : 0;
    const sand = '#b89456';
    const gold = '#ffd25a';
    const stone = '#755c37';
    const turq = '#42f5e6';
    // Orbiting gold rune ring
    lo.ellipse(33, 33 + bob, 25, 8, gold);
    lo.ellipse(33, 33 + bob, 21, 5, '#0b0e17');
    // Floating monolith diamond body
    lo.ellipse(33, 32 + bob, 14, 21, stone);
    lo.ellipse(33, 31 + bob, 11, 18, sand);
    lo.rect(28, 14 + bob, 10, 4, gold);
    lo.rect(28, 46 + bob, 10, 4, gold);
    // Glowing turquoise eye core
    lo.ellipse(33, 31 + bob, 6, 6, turq);
    lo.ellipse(33, 31 + bob, 3, 3, '#ffffff');
  });

  // Boss Attack & Telegraph FX Textures
  makeFx(scene, 'fx_grave_spike', 26, 54, (g) => {
    g.line(13, 2, 4, 52, '#283636', 4);
    g.line(13, 2, 22, 52, '#283636', 4);
    g.rect(7, 16, 12, 36, '#485c59');
    g.rect(9, 8, 8, 44, '#dfd7c3');
    g.rect(11, 2, 4, 16, '#45e8c8');
    g.rect(12, 4, 2, 10, '#c8fff3');
    g.outline('#0b0e17');
  });

  makeFx(scene, 'fx_reaping_wave', 34, 96, (g) => {
    for (let y = 2; y < 94; y++) {
      const n = (y - 48) / 46;
      const curveX = Math.round(10 + (1 - n * n) * 16);
      g.rect(curveX - 6, y, 8, 2, '#1f9e88');
      g.rect(curveX - 2, y, 6, 2, '#45e8c8');
      g.rect(curveX + 2, y, 3, 2, '#e0fff9');
    }
  });

  makeFx(scene, 'fx_shadow_raven', 32, 20, (g) => {
    g.ellipse(16, 11, 8, 4, '#181421');
    g.line(14, 9, 4, 2, '#2d1c3d', 3);
    g.line(18, 9, 26, 3, '#4c2c66', 3);
    g.line(23, 10, 30, 12, '#e3dce8', 2);
    g.px(22, 9, '#ffd25a');
    g.outline('#0b0e17');
  });

  makeFx(scene, 'fx_tribute_rune', 46, 20, (g) => {
    g.ellipse(23, 10, 21, 8, '#5a22a8');
    g.ellipse(23, 10, 17, 6, '#b47dff');
    g.ellipse(23, 10, 10, 3, '#ffe066');
    g.ellipse(23, 10, 5, 2, '#ffffff');
  });

  makeFx(scene, 'fx_curse_pillar', 42, 180, (g) => {
    g.rect(6, 0, 30, 180, '#4c1899');
    g.rect(12, 0, 18, 180, '#b47dff');
    g.rect(18, 0, 6, 180, '#f5e6ff');
    g.rect(20, 0, 2, 180, '#ffffff');
  });

  makeFx(scene, 'fx_mortar_orb', 24, 24, (g) => {
    g.ellipse(12, 12, 10, 10, '#2b1814');
    g.ellipse(12, 12, 8, 8, '#ff591a');
    g.ellipse(11, 10, 5, 5, '#ffc93b');
    g.rect(10, 9, 3, 3, '#ffffff');
    g.outline('#0b0e17');
  });

  makeFx(scene, 'fx_feather_hazard', 48, 20, (g) => {
    g.ellipse(24, 10, 22, 7, '#2d1c3d');
    g.ellipse(24, 10, 16, 4, '#6e3ba6');
    g.line(10, 14, 18, 4, '#181421', 2);
    g.line(28, 16, 36, 4, '#b47dff', 2);
  });
}
