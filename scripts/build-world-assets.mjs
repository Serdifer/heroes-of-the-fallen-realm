import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const ASSETS_DIR = path.resolve('public/assets');

function readPng(name) {
  return PNG.sync.read(fs.readFileSync(path.join(ASSETS_DIR, name)));
}

function writePng(name, png) {
  fs.writeFileSync(path.join(ASSETS_DIR, name), PNG.sync.write(png));
  console.log(`Wrote ${name} (${png.width}x${png.height})`);
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Creates a seamless 2x-wide horizontally tileable panorama by mirroring the image
 * and softly crossfading the center & outer seams (zero hard vertical seam!).
 */
function makeSeamlessPanorama(src) {
  const w = src.width;
  const h = src.height;
  const out = new PNG({ width: w * 2, height: h });

  // Copy original on left half [0..w-1], mirrored on right half [w..2w-1]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * 4;
      const li = (y * (w * 2) + x) * 4;
      const ri = (y * (w * 2) + (w * 2 - 1 - x)) * 4;
      for (let c = 0; c < 4; c++) {
        out.data[li + c] = src.data[si + c];
        out.data[ri + c] = src.data[si + c];
      }
    }
  }

  // Smooth a subtle 10px seam band around x=w and x=0 so mirror edges look organic
  const blendR = 8;
  for (let y = 0; y < h; y++) {
    for (let dx = -blendR; dx <= blendR; dx++) {
      const xA = (w + dx + w * 2) % (w * 2);
      const xB = (w - dx - 1 + w * 2) % (w * 2);
      const weight = 0.5 * (1 - Math.abs(dx) / (blendR + 1));
      const idxA = (y * (w * 2) + xA) * 4;
      const idxB = (y * (w * 2) + xB) * 4;
      for (let c = 0; c < 3; c++) {
        out.data[idxA + c] = clampByte(out.data[idxA + c] * (1 - weight) + out.data[idxB + c] * weight);
      }
    }
  }

  return out;
}

/**
 * Rich palette transformation for Level 2: "The Obsidian Sanctum".
 * Transforms mossy twilight ruins into volcanic obsidian basalt, crimson-violet
 * night sky, molten fel-violet/amber runes, and glowing blood-moon atmosphere.
 */
function transformToObsidianSanctum(src, mode = 'env') {
  const out = new PNG({ width: src.width, height: src.height });
  for (let i = 0; i < src.data.length; i += 4) {
    const r = src.data[i];
    const g = src.data[i + 1];
    const b = src.data[i + 2];
    const a = src.data[i + 3];
    if (a === 0) {
      out.data[i] = 0;
      out.data[i + 1] = 0;
      out.data[i + 2] = 0;
      out.data[i + 3] = 0;
      continue;
    }

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const isGreenish = g > r * 1.12 && g > b * 1.05;
    const isCyanWater = b > r * 1.18 && g > r * 1.08 && lum > 70;
    const isBrightMoon = r > 165 && g > 165 && b > 160 && Math.abs(r - b) < 28;

    let nr = r;
    let ng = g;
    let nb = b;

    if (mode === 'crystal') {
      // Transform emerald crystals into fiery crimson-violet arcane shards!
      nr = clampByte(g * 1.15 + r * 0.25);
      ng = clampByte(b * 0.55 + r * 0.18);
      nb = clampByte(g * 0.92 + b * 0.35);
    } else if (mode === 'bg') {
      if (isBrightMoon) {
        // Crimson-amber Blood Moon!
        nr = clampByte(lum * 1.18 + 26);
        ng = clampByte(lum * 0.62);
        nb = clampByte(lum * 0.58);
      } else if (isGreenish && lum > 55) {
        // Glowing violet-crimson crystal glow in backdrop
        nr = clampByte(g * 1.05 + 18);
        ng = clampByte(r * 0.45 + b * 0.25);
        nb = clampByte(g * 0.9 + 24);
      } else if (isCyanWater) {
        // Glowing arcane-violet / molten mist cascades
        nr = clampByte(b * 0.85 + 22);
        ng = clampByte(g * 0.38);
        nb = clampByte(b * 1.05 + 18);
      } else {
        // Deep volcanic obsidian-indigo night sky & catacomb ruins
        nr = clampByte(r * 0.96 + 14);
        ng = clampByte(g * 0.58 + 4);
        nb = clampByte(b * 0.86 + 14);
      }
    } else {
      // Environment stone, moss walls, arches, shrines -> dark carved obsidian + crimson-violet moss/runes
      if (isGreenish) {
        // Replace green moss with glowing dark-amethyst / crimson lichen & runes
        nr = clampByte(g * 0.78 + r * 0.22);
        ng = clampByte(r * 0.36 + b * 0.28);
        nb = clampByte(g * 0.88 + 16);
      } else {
        // Dark volcanic basalt stone with subtle purple-bronze highlights
        nr = clampByte(lum * 0.78 + 12);
        ng = clampByte(lum * 0.62 + 6);
        nb = clampByte(lum * 0.84 + 14);
      }
    }

    out.data[i] = nr;
    out.data[i + 1] = ng;
    out.data[i + 2] = nb;
    out.data[i + 3] = a;
  }
  return out;
}

/**
 * Generates a crisp carved pixel-art stone support column (28x160) so elevated
 * walkways & balconies are architecturally supported (never random floating rocks!).
 */
function generateSupportPillar(obsidian = false) {
  const w = 28;
  const h = 160;
  const png = new PNG({ width: w, height: h });

  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = (y * w + x) * 4;
    png.data[idx] = r;
    png.data[idx + 1] = g;
    png.data[idx + 2] = b;
    png.data[idx + 3] = a;
  };

  const outline = obsidian ? [12, 8, 18] : [13, 18, 26];
  const dark = obsidian ? [32, 24, 44] : [36, 46, 56];
  const mid = obsidian ? [58, 44, 74] : [64, 78, 86];
  const hi = obsidian ? [92, 70, 114] : [102, 118, 122];
  const accent = obsidian ? [168, 72, 215] : [66, 134, 62];
  const accentHi = obsidian ? [224, 128, 255] : [118, 194, 88];

  for (let y = 0; y < h; y++) {
    const isCapital = y < 14;
    const isBase = y >= h - 14;
    const leftEdge = isCapital || isBase ? 2 : 5;
    const rightEdge = isCapital || isBase ? w - 3 : w - 6;

    for (let x = leftEdge; x <= rightEdge; x++) {
      if (x === leftEdge || x === rightEdge || y === 0 || y === h - 1 || y === 13 || y === h - 14) {
        setPx(x, y, ...outline);
      } else {
        const brickRow = Math.floor(y / 12);
        const mortarY = y % 12 === 0;
        const flute = !isCapital && !isBase && (x === 9 || x === 14 || x === 18);
        const shading = x <= leftEdge + 3 ? hi : x >= rightEdge - 3 ? dark : mid;
        let col = mortarY || flute ? dark : shading;

        // Subtle weathering / cracks
        if ((x * 7 + y * 13 + brickRow * 5) % 29 === 0) col = dark;
        if ((x * 11 + y * 3) % 37 === 0 && x < rightEdge - 3) col = hi;

        setPx(x, y, ...col);
      }
    }

    // Hanging moss / glowing rune vines near top capital
    if (y >= 10 && y < 34) {
      const vine1 = Math.floor(Math.sin(y * 0.35) * 1.5) + 7;
      const vine2 = Math.floor(Math.cos(y * 0.3) * 1.5) + 19;
      if (y < 28) setPx(vine1, y, ...(y % 3 === 0 ? accentHi : accent));
      if (y < 24) setPx(vine2, y, ...(y % 4 === 0 ? accentHi : accent));
    }

    // Carved glowing rune strip down center every 24px
    if (!isCapital && !isBase && y % 24 >= 8 && y % 24 <= 14) {
      setPx(13, y, ...accent);
      setPx(14, y, ...accentHi);
    }
  }

  return png;
}

/**
 * Generates an ornate pixel-art Dimensional Realm Gate / Portal (64x88) for
 * transitioning from Level 1 -> Level 2 and finishing Level 2.
 */
function generateRealmPortal(obsidian = false) {
  const w = 64;
  const h = 88;
  const png = new PNG({ width: w, height: h });
  const cx = w / 2;
  const cy = 48;

  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = (y * w + x) * 4;
    png.data[idx] = r;
    png.data[idx + 1] = g;
    png.data[idx + 2] = b;
    png.data[idx + 3] = a;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / 24;
      const dy = (y - cy) / 36;
      const d = Math.hypot(dx, dy);

      // Pedestal base
      if (y >= 76 && x >= 6 && x < w - 6) {
        const edge = x === 6 || x === w - 7 || y === 76 || y === h - 1;
        if (edge) setPx(x, y, 12, 16, 24);
        else if (y < 80) setPx(x, y, 92, 108, 118);
        else setPx(x, y, 52, 62, 74);
        continue;
      }

      // Stone outer archway
      if (d <= 1.15 && d >= 0.78 && y <= 78) {
        if (d > 1.07 || d < 0.83) {
          setPx(x, y, 12, 16, 24);
        } else {
          const runeGlow = (Math.floor(Math.atan2(dy, dx) * 5) + 10) % 2 === 0 && d > 0.9 && d < 1.0;
          if (runeGlow) {
            setPx(x, y, ...(obsidian ? [255, 198, 92] : [98, 255, 152]));
          } else {
            const hi = x < cx;
            setPx(x, y, ...(hi ? [94, 106, 124] : [52, 60, 74]));
          }
        }
      } else if (d < 0.78 && y <= 76) {
        // Swirling luminous portal vortex inside arch
        const swirl = Math.sin(d * 14 + Math.atan2(dy, dx) * 3);
        const core = 1 - d / 0.78;
        if (obsidian) {
          // Golden-amber victory portal
          setPx(
            x,
            y,
            clampByte(190 + core * 65 + swirl * 25),
            clampByte(115 + core * 120 + swirl * 20),
            clampByte(55 + core * 165),
            235
          );
        } else {
          // Fel-emerald & cyan rift portal to Level 2!
          setPx(
            x,
            y,
            clampByte(40 + core * 130 + swirl * 20),
            clampByte(130 + core * 125 + swirl * 28),
            clampByte(150 + core * 105 - swirl * 20),
            235
          );
        }
      }
    }
  }
  return png;
}

// 1. Seamless wide Moonlit Ruins panorama
const bgL1 = readPng('bg_moonlit_ruins.png');
const bgL1Wide = makeSeamlessPanorama(bgL1);
writePng('bg_moonlit_ruins_wide.png', bgL1Wide);

// 2. Level 2: Obsidian Sanctum assets (0 Nano Banana credits!)
const bgL2Wide = transformToObsidianSanctum(bgL1Wide, 'bg');
writePng('bg_obsidian_sanctum_wide.png', bgL2Wide);

for (const [srcName, dstName, mode] of [
  ['env_bridge_arch.png', 'l2_bridge_arch.png', 'env'],
  ['env_moss_wall.png', 'l2_stone_wall.png', 'env'],
  ['env_moss_ledge.png', 'l2_stone_ledge.png', 'env'],
  ['env_shrine.png', 'l2_shrine.png', 'env'],
  ['env_crystal_lg.png', 'l2_crystal_lg.png', 'crystal'],
  ['env_crystal_sm.png', 'l2_crystal_sm.png', 'crystal']
]) {
  writePng(dstName, transformToObsidianSanctum(readPng(srcName), mode));
}

// 3. Architectural stone pillars & Realm Portals
writePng('env_pillar_col.png', generateSupportPillar(false));
writePng('l2_pillar_col.png', generateSupportPillar(true));
writePng('env_portal_l1.png', generateRealmPortal(false));
writePng('env_portal_l2.png', generateRealmPortal(true));

// 4. Act III (The Frozen Spire) & Act IV (The Ashen Citadel) palette transforms
function transformBiome(src, biome, mode = 'env') {
  const out = new PNG({ width: src.width, height: src.height });
  for (let i = 0; i < src.data.length; i += 4) {
    const r = src.data[i];
    const g = src.data[i + 1];
    const b = src.data[i + 2];
    const a = src.data[i + 3];
    if (a === 0) {
      out.data[i + 3] = 0;
      continue;
    }

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const isGreenish = g > r * 1.12 && g > b * 1.05;
    const isCyanWater = b > r * 1.18 && g > r * 1.08 && lum > 70;
    const isBrightMoon = r > 165 && g > 165 && b > 160 && Math.abs(r - b) < 28;

    let nr = r;
    let ng = g;
    let nb = b;

    if (biome === 'frozen') {
      if (mode === 'crystal') {
        nr = clampByte(lum * 0.55 + 30);
        ng = clampByte(lum * 1.1 + 40);
        nb = clampByte(lum * 1.3 + 55);
      } else if (mode === 'bg') {
        if (isBrightMoon) {
          nr = clampByte(lum * 0.92 + 12);
          ng = clampByte(lum * 1.04 + 18);
          nb = clampByte(lum * 1.18 + 26);
        } else if (isGreenish || isCyanWater) {
          nr = clampByte(lum * 0.62 + 18);
          ng = clampByte(lum * 1.12 + 24);
          nb = clampByte(lum * 1.34 + 34);
        } else {
          nr = clampByte(lum * 0.68 + 6);
          ng = clampByte(lum * 0.88 + 14);
          nb = clampByte(lum * 1.16 + 24);
        }
      } else {
        if (isGreenish) {
          // Frost & snow caps over stone
          nr = clampByte(lum * 1.18 + 42);
          ng = clampByte(lum * 1.28 + 50);
          nb = clampByte(lum * 1.42 + 60);
        } else {
          nr = clampByte(lum * 0.78 + 8);
          ng = clampByte(lum * 0.92 + 16);
          nb = clampByte(lum * 1.14 + 26);
        }
      }
    } else {
      // Ashen Citadel (ember-crimson & volcanic charcoal + blazing amber moon + lava waterfalls)
      if (mode === 'crystal') {
        nr = clampByte(lum * 1.35 + 48);
        ng = clampByte(lum * 0.72 + 12);
        nb = clampByte(lum * 0.25);
      } else if (mode === 'bg') {
        if (isBrightMoon) {
          nr = clampByte(lum * 1.26 + 32);
          ng = clampByte(lum * 0.78 + 12);
          nb = clampByte(lum * 0.26);
        } else if (isCyanWater) {
          // Molten lava cascades
          nr = clampByte(lum * 1.45 + 38);
          ng = clampByte(lum * 0.62 + 8);
          nb = clampByte(lum * 0.16);
        } else if (isGreenish && lum > 55) {
          nr = clampByte(lum * 1.35 + 26);
          ng = clampByte(lum * 0.65);
          nb = clampByte(lum * 0.2);
        } else {
          nr = clampByte(r * 1.1 + 18);
          ng = clampByte(g * 0.56 + 4);
          nb = clampByte(b * 0.42 + 2);
        }
      } else {
        if (isGreenish) {
          // Glowing ember ash moss
          nr = clampByte(lum * 1.35 + 34);
          ng = clampByte(lum * 0.52 + 8);
          nb = clampByte(lum * 0.18);
        } else {
          // Dark volcanic basalt with warm ember rim
          nr = clampByte(lum * 0.78 + 18);
          ng = clampByte(lum * 0.54 + 6);
          nb = clampByte(lum * 0.48 + 4);
        }
      }
    }

    out.data[i] = nr;
    out.data[i + 1] = ng;
    out.data[i + 2] = nb;
    out.data[i + 3] = a;
  }
  return out;
}

function generateCustomPillar(accent, accentHi, baseTone = 'ice') {
  const base = generateSupportPillar(false);
  for (let i = 0; i < base.data.length; i += 4) {
    if (base.data[i + 3] === 0) continue;
    const r = base.data[i];
    const g = base.data[i + 1];
    const b = base.data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const isMoss = g > r * 1.15 && g > b * 1.05;
    if (isMoss) {
      const col = lum > 130 ? accentHi : accent;
      base.data[i] = col[0];
      base.data[i + 1] = col[1];
      base.data[i + 2] = col[2];
    } else if (baseTone === 'ice') {
      base.data[i] = clampByte(lum * 0.76 + 8);
      base.data[i + 1] = clampByte(lum * 0.94 + 16);
      base.data[i + 2] = clampByte(lum * 1.18 + 26);
    } else {
      base.data[i] = clampByte(lum * 0.8 + 16);
      base.data[i + 1] = clampByte(lum * 0.56 + 6);
      base.data[i + 2] = clampByte(lum * 0.48 + 4);
    }
  }
  return base;
}

function generateCustomPortal(rgbRune, rgbCoreA, rgbCoreB) {
  const base = generateRealmPortal(false);
  for (let i = 0; i < base.data.length; i += 4) {
    if (base.data[i + 3] === 0) continue;
    const r = base.data[i];
    const g = base.data[i + 1];
    const b = base.data[i + 2];
    const isPortalGlow = g > r * 1.18 || b > r * 1.25;
    if (isPortalGlow) {
      const t = Math.min(1, g / 255);
      base.data[i] = clampByte(rgbCoreA[0] * (1 - t) + rgbCoreB[0] * t);
      base.data[i + 1] = clampByte(rgbCoreA[1] * (1 - t) + rgbCoreB[1] * t);
      base.data[i + 2] = clampByte(rgbCoreA[2] * (1 - t) + rgbCoreB[2] * t);
    } else if (r > 80 && g > 200 && b > 120) {
      base.data[i] = rgbRune[0];
      base.data[i + 1] = rgbRune[1];
      base.data[i + 2] = rgbRune[2];
    }
  }
  return base;
}

// Level 3: The Frozen Spire
writePng('bg_frozen_spire_wide.png', transformBiome(bgL1Wide, 'frozen', 'bg'));
for (const [srcName, dstName, mode] of [
  ['env_bridge_arch.png', 'l3_bridge_arch.png', 'env'],
  ['env_moss_wall.png', 'l3_stone_wall.png', 'env'],
  ['env_moss_ledge.png', 'l3_stone_ledge.png', 'env'],
  ['env_shrine.png', 'l3_shrine.png', 'env'],
  ['env_crystal_sm.png', 'l3_crystal_sm.png', 'crystal']
]) {
  writePng(dstName, transformBiome(readPng(srcName), 'frozen', mode));
}
writePng('l3_pillar_col.png', generateCustomPillar([96, 196, 238], [210, 246, 255], 'ice'));
writePng('env_portal_l3.png', generateCustomPortal([168, 238, 255], [40, 125, 220], [180, 246, 255]));

// Level 4: The Ashen Citadel
writePng('bg_ashen_citadel_wide.png', transformBiome(bgL1Wide, 'ashen', 'bg'));
for (const [srcName, dstName, mode] of [
  ['env_bridge_arch.png', 'l4_bridge_arch.png', 'env'],
  ['env_moss_wall.png', 'l4_stone_wall.png', 'env'],
  ['env_moss_ledge.png', 'l4_stone_ledge.png', 'env'],
  ['env_shrine.png', 'l4_shrine.png', 'env'],
  ['env_crystal_sm.png', 'l4_crystal_sm.png', 'crystal']
]) {
  writePng(dstName, transformBiome(readPng(srcName), 'ashen', mode));
}
writePng('l4_pillar_col.png', generateCustomPillar([215, 92, 34], [255, 192, 92], 'ashen'));
writePng('env_portal_l4.png', generateCustomPortal([255, 204, 96], [200, 56, 24], [255, 212, 110]));
