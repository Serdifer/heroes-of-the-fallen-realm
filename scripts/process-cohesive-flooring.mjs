import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
// Raw generator output is not versioned; point HOTFR_RAW_DIR at it to re-run this script.
const RAW_DIR = process.env.HOTFR_RAW_DIR ?? path.join(ROOT, 'scripts/raw');

const ASSETS_DIR = path.join(ROOT, 'public/assets');
const BACKUP_DIR = path.join(ROOT, 'scripts/backup_walls');
const PREVIEW_PATH = path.join(RAW_DIR, 'scratch/floor_preview_l1.png');

const WALL_FILES = [
  'env_moss_wall.png',
  'l2_stone_wall.png',
  'l3_stone_wall.png',
  'l4_stone_wall.png'
];

// 10 verified moss-free, hand-drawn brick cutouts from 128x72 walls (each strictly 12px tall)
const BRICK_RECTS = [
  [42, 23, 21, 12],
  [63, 23, 19, 12],
  [82, 23, 20, 12],
  [51, 35, 21, 12],
  [3, 35, 15, 12],
  [42, 47, 21, 12],
  [3, 47, 16, 12],
  [32, 59, 21, 12],
  [53, 59, 20, 12],
  [3, 59, 13, 12]
];

// Deterministic PRNG (Mulberry32) so output is stable across re-runs
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function ensureBackups() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  for (const name of WALL_FILES) {
    const src = path.join(ASSETS_DIR, name);
    const dst = path.join(BACKUP_DIR, name);
    if (!fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
      console.log(`Backed up ${name}`);
    }
  }
}

function readBackupPng(name) {
  return PNG.sync.read(fs.readFileSync(path.join(BACKUP_DIR, name)));
}

function extractBrick(srcPng, [bx, by, bw, bh]) {
  const data = new Uint8Array(bw * bh * 4);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const si = ((by + y) * srcPng.width + (bx + x)) * 4;
      const di = (y * bw + x) * 4;
      data[di] = srcPng.data[si];
      data[di + 1] = srcPng.data[si + 1];
      data[di + 2] = srcPng.data[si + 2];
      data[di + 3] = srcPng.data[si + 3];
    }
  }
  return { w: bw, h: bh, data };
}

function buildDeepMasonryTile(srcPng, seed, tint = [1, 1, 1], baseDepthShade = 0.87) {
  const W = 240;
  const ROWS = 8;
  const ROW_H = 12;
  const H = ROWS * ROW_H; // 96px
  const out = new PNG({ width: W, height: H });
  const rng = makeRng(seed);
  const bricks = BRICK_RECTS.map((r) => extractBrick(srcPng, r));

  // Precompute a dark mortar fallback color from the bottom edge of the wall
  let mr = 0, mg = 0, mb = 0, mc = 0;
  for (let x = 8; x < 120; x++) {
    const i = (71 * srcPng.width + x) * 4;
    if (srcPng.data[i + 3] > 200) {
      mr += srcPng.data[i];
      mg += srcPng.data[i + 1];
      mb += srcPng.data[i + 2];
      mc++;
    }
  }
  const mortarR = mc ? clampByte((mr / mc) * tint[0] * baseDepthShade) : 28;
  const mortarG = mc ? clampByte((mg / mc) * tint[1] * baseDepthShade) : 28;
  const mortarB = mc ? clampByte((mb / mc) * tint[2] * baseDepthShade) : 30;

  for (let r = 0; r < ROWS; r++) {
    const rowY = r * ROW_H;
    // Stagger each row start so vertical joints never line up across adjacent rows
    let cursorX = -Math.floor(((r * 11 + Math.floor(rng() * 6)) % 19));
    let lastIdx = -1;

    while (cursorX < W + 24) {
      // Choose a brick different from the previous one
      let idx = Math.floor(rng() * bricks.length);
      if (idx === lastIdx) idx = (idx + 1 + Math.floor(rng() * (bricks.length - 1))) % bricks.length;
      lastIdx = idx;

      const b = bricks[idx];
      // Prevent tiny leftover slivers near the wrap boundary
      const remaining = W - cursorX;
      if (remaining > 0 && remaining < b.w && cursorX > 0) {
        // Stretch-crop right into the wrap cleanly
      }

      const flipX = rng() < 0.5;
      const tone = 0.95 + rng() * 0.08; // 0.95..1.03 subtle stone variation
      const multR = baseDepthShade * tint[0] * tone;
      const multG = baseDepthShade * tint[1] * tone;
      const multB = baseDepthShade * tint[2] * tone;

      for (let by = 0; by < b.h; by++) {
        const dy = rowY + by;
        for (let bx = 0; bx < b.w; bx++) {
          const wx = ((cursorX + bx) % W + W) % W;
          const sx = flipX ? b.w - 1 - bx : bx;
          const si = (by * b.w + sx) * 4;
          const di = (dy * W + wx) * 4;
          const sa = b.data[si + 3];
          if (sa < 128) {
            out.data[di] = mortarR;
            out.data[di + 1] = mortarG;
            out.data[di + 2] = mortarB;
            out.data[di + 3] = 255;
          } else {
            out.data[di] = clampByte(b.data[si] * multR);
            out.data[di + 1] = clampByte(b.data[si + 1] * multG);
            out.data[di + 2] = clampByte(b.data[si + 2] * multB);
            out.data[di + 3] = 255;
          }
        }
      }

      cursorX += b.w;
      // Avoid writing past wrap once we've covered the row
      if (cursorX >= W) break;
    }
  }

  return out;
}

function softenWallSeams(srcPng) {
  const out = new PNG({ width: srcPng.width, height: srcPng.height });
  srcPng.data.copy(out.data);

  const mortarRows = new Set([23, 35, 47, 59]);
  const copyPixel = (dstX, dstY, srcX, srcY) => {
    const si = (srcY * out.width + srcX) * 4;
    const di = (dstY * out.width + dstX) * 4;
    out.data[di] = out.data[si];
    out.data[di + 1] = out.data[si + 1];
    out.data[di + 2] = out.data[si + 2];
    out.data[di + 3] = out.data[si + 3];
  };

  // Replace the ruler-straight dark vertical side borders at x=2..3 and x=124..125
  // with interior stone pixels while preserving mortar rows and transparent outer x=0..1, 126..127
  for (let y = 22; y <= 70; y++) {
    if (mortarRows.has(y)) continue;
    copyPixel(2, y, 4, y);
    copyPixel(3, y, 5, y);
    copyPixel(125, y, 123, y);
    copyPixel(124, y, 122, y);
  }

  // Soften the solid black bottom edge line at y=71 so it blends into row 0 of deep masonry
  for (let x = 2; x <= 125; x++) {
    const i = (71 * out.width + x) * 4;
    const above = (70 * out.width + x) * 4;
    if (out.data[i + 3] > 128) {
      out.data[i] = clampByte(Math.max(out.data[i] * 1.25, out.data[above] * 0.58));
      out.data[i + 1] = clampByte(Math.max(out.data[i + 1] * 1.25, out.data[above + 1] * 0.58));
      out.data[i + 2] = clampByte(Math.max(out.data[i + 2] * 1.25, out.data[above + 2] * 0.58));
      out.data[i + 3] = 255;
    }
  }

  return out;
}

function savePng(fullPath, png) {
  fs.writeFileSync(fullPath, PNG.sync.write(png));
  console.log(`Saved ${path.basename(fullPath)} (${png.width}x${png.height})`);
}

function buildPreview(wallPng, deepPng) {
  // Show 2 side-by-side wall blocks directly above deepPng (2x nearest-neighbor)
  const rawW = 248;
  const rawH = 72 + 96; // 168
  const raw = new PNG({ width: rawW, height: rawH });

  // Soft dark twilight backdrop behind transparent grass tufts
  for (let y = 0; y < rawH; y++) {
    for (let x = 0; x < rawW; x++) {
      const di = (y * rawW + x) * 4;
      raw.data[di] = 36;
      raw.data[di + 1] = 52;
      raw.data[di + 2] = 58;
      raw.data[di + 3] = 255;
    }
  }

  // Deep masonry starts right at y = 71 (matching p.y - 17 + 71 = p.y + 54!)
  for (let y = 0; y < 96; y++) {
    for (let x = 0; x < rawW; x++) {
      const sx = x % deepPng.width;
      const si = (y * deepPng.width + sx) * 4;
      const di = ((71 + y) * rawW + x) * 4;
      raw.data[di] = deepPng.data[si];
      raw.data[di + 1] = deepPng.data[si + 1];
      raw.data[di + 2] = deepPng.data[si + 2];
      raw.data[di + 3] = 255;
    }
  }

  // Draw two side-by-side wall blocks at x=0 and x=124 (overlapping transparent 2px margins)
  for (const ox of [0, 124]) {
    for (let y = 0; y < wallPng.height; y++) {
      for (let x = 0; x < wallPng.width; x++) {
        const dx = ox + x;
        if (dx < 0 || dx >= rawW) continue;
        const si = (y * wallPng.width + x) * 4;
        const a = wallPng.data[si + 3] / 255;
        if (a <= 0.01) continue;
        const di = (y * rawW + dx) * 4;
        raw.data[di] = clampByte(wallPng.data[si] * a + raw.data[di] * (1 - a));
        raw.data[di + 1] = clampByte(wallPng.data[si + 1] * a + raw.data[di + 1] * (1 - a));
        raw.data[di + 2] = clampByte(wallPng.data[si + 2] * a + raw.data[di + 2] * (1 - a));
        raw.data[di + 3] = 255;
      }
    }
  }

  // 2x nearest-neighbor upscale for crisp inspection
  const scale = 2;
  const up = new PNG({ width: rawW * scale, height: rawH * scale });
  for (let y = 0; y < up.height; y++) {
    const sy = Math.floor(y / scale);
    for (let x = 0; x < up.width; x++) {
      const sx = Math.floor(x / scale);
      const si = (sy * rawW + sx) * 4;
      const di = (y * up.width + x) * 4;
      up.data[di] = raw.data[si];
      up.data[di + 1] = raw.data[si + 1];
      up.data[di + 2] = raw.data[si + 2];
      up.data[di + 3] = 255;
    }
  }

  fs.mkdirSync(path.dirname(PREVIEW_PATH), { recursive: true });
  fs.writeFileSync(PREVIEW_PATH, PNG.sync.write(up));
  console.log(`Saved preview ${PREVIEW_PATH} (${up.width}x${up.height})`);
}

ensureBackups();

const w1 = readBackupPng('env_moss_wall.png');
const w2 = readBackupPng('l2_stone_wall.png');
const w3 = readBackupPng('l3_stone_wall.png');
const w4 = readBackupPng('l4_stone_wall.png');

// Generate cohesive sub-floor tiles derived directly from each wall's bricks
const deepL1 = buildDeepMasonryTile(w1, 101, [1.0, 1.0, 1.0], 0.87);
const deepL2 = buildDeepMasonryTile(w2, 202, [1.0, 1.0, 1.0], 0.87);
const deepL3 = buildDeepMasonryTile(w3, 303, [1.0, 1.0, 1.0], 0.87);
const deepL4 = buildDeepMasonryTile(w4, 404, [1.0, 1.0, 1.0], 0.87);
const deepL5 = buildDeepMasonryTile(w2, 505, [0.92, 1.04, 1.02], 0.85);
const deepL6 = buildDeepMasonryTile(w3, 606, [0.98, 0.90, 1.04], 0.85);

savePng(path.join(ASSETS_DIR, 'tile_deep_l1.png'), deepL1);
savePng(path.join(ASSETS_DIR, 'tile_stone_deep.png'), deepL1);
savePng(path.join(ASSETS_DIR, 'tile_deep_l2.png'), deepL2);
savePng(path.join(ASSETS_DIR, 'tile_deep_l3.png'), deepL3);
savePng(path.join(ASSETS_DIR, 'tile_deep_l4.png'), deepL4);
savePng(path.join(ASSETS_DIR, 'tile_deep_l5.png'), deepL5);
savePng(path.join(ASSETS_DIR, 'tile_deep_l6.png'), deepL6);

// Soften horizontal tile seams on the 4 top walls
const sw1 = softenWallSeams(w1);
const sw2 = softenWallSeams(w2);
const sw3 = softenWallSeams(w3);
const sw4 = softenWallSeams(w4);

savePng(path.join(ASSETS_DIR, 'env_moss_wall.png'), sw1);
savePng(path.join(ASSETS_DIR, 'l2_stone_wall.png'), sw2);
savePng(path.join(ASSETS_DIR, 'l3_stone_wall.png'), sw3);
savePng(path.join(ASSETS_DIR, 'l4_stone_wall.png'), sw4);

buildPreview(sw1, deepL1);
