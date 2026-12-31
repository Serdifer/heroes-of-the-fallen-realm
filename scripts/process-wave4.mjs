import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
// Raw generator output is not versioned; point HOTFR_RAW_DIR at it to re-run this script.
const RAW_DIR = process.env.HOTFR_RAW_DIR ?? path.join(ROOT, 'scripts/raw');

const SRC_DIR = RAW_DIR;
const OUT_DIR = path.join(ROOT, 'public/assets');

function loadJpg(filename) {
  return jpeg.decode(fs.readFileSync(path.join(SRC_DIR, filename)), { useTArray: true, maxMemoryUsageInMB: 512 });
}

function savePng(filename, width, height, data) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  fs.writeFileSync(path.join(OUT_DIR, filename), PNG.sync.write(png));
  console.log(`Saved ${filename} (${width}x${height})`);
}

function isStrongMagenta(r, g, b) {
  const minRB = Math.min(r, b);
  return r > 155 && b > 155 && g < 115 && minRB - g > 65 && Math.abs(r - b) < 75;
}

function isWeakMagentaFringe(r, g, b) {
  const minRB = Math.min(r, b);
  return minRB - g > 28 && Math.abs(r - b) < 75 && g < 110;
}

function chromaKeyMagenta(img) {
  const { width, height } = img;
  const out = new Uint8Array(img.data);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    if (isStrongMagenta(out[idx], out[idx + 1], out[idx + 2])) {
      out[idx + 3] = 0;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const alphaCopy = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) alphaCopy[i] = out[i * 4 + 3];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (alphaCopy[p] === 0) continue;
        const hasTrans =
          (x > 0 && alphaCopy[p - 1] === 0) ||
          (x < width - 1 && alphaCopy[p + 1] === 0) ||
          (y > 0 && alphaCopy[p - width] === 0) ||
          (y < height - 1 && alphaCopy[p + width] === 0);
        if (!hasTrans) continue;
        const idx = p * 4;
        const r = out[idx];
        const g = out[idx + 1];
        const b = out[idx + 2];
        if (isWeakMagentaFringe(r, g, b)) {
          if (Math.min(r, b) - g > 38 && g < 85) {
            out[idx + 3] = 0;
          } else {
            const cap = Math.min(255, g + 14);
            out[idx] = Math.min(r, cap);
            out[idx + 2] = Math.min(b, cap);
          }
        }
      }
    }
  }
  return { width, height, data: out };
}

function getBounds(img, x0, x1) {
  const { width, height, data } = img;
  let minX = x1;
  let maxX = x0 - 1;
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = x0; x < x1; x++) {
      if (data[(y * width + x) * 4 + 3] > 128) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) return null;
  return { minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function resizeNearest(img, dstW, dstH) {
  const out = new Uint8Array(dstW * dstH * 4);
  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(img.height - 1, Math.floor((y * img.height) / dstH));
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(img.width - 1, Math.floor((x * img.width) / dstW));
      const si = (sy * img.width + sx) * 4;
      const di = (y * dstW + x) * 4;
      out[di] = img.data[si];
      out[di + 1] = img.data[si + 1];
      out[di + 2] = img.data[si + 2];
      out[di + 3] = 255;
    }
  }
  return out;
}

function saveSingleProp(src, outName, dstW, dstH) {
  const keyed = chromaKeyMagenta(loadJpg(src));
  const b = getBounds(keyed, 0, keyed.width);
  const out = new Uint8Array(dstW * dstH * 4);
  const scale = Math.min(dstW / b.w, dstH / b.h);
  const dw = Math.max(1, Math.round(b.w * scale));
  const dh = Math.max(1, Math.round(b.h * scale));
  const ox = Math.round((dstW - dw) / 2);
  const oy = Math.round((dstH - dh) / 2);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(keyed.height - 1, b.minY + Math.floor(y / scale));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(keyed.width - 1, b.minX + Math.floor(x / scale));
      const si = (sy * keyed.width + sx) * 4;
      if (keyed.data[si + 3] < 128) continue;
      const di = ((oy + y) * dstW + (ox + x)) * 4;
      out[di] = keyed.data[si];
      out[di + 1] = keyed.data[si + 1];
      out[di + 2] = keyed.data[si + 2];
      out[di + 3] = 255;
    }
  }
  savePng(outName, dstW, dstH, out);
}

function processSheet(src, outName, frames, cellW, cellH, feetY) {
  const keyed = chromaKeyMagenta(loadJpg(src));
  const colCounts = new Int32Array(keyed.width);
  for (let x = 0; x < keyed.width; x++) {
    let c = 0;
    for (let y = 0; y < keyed.height; y++) {
      if (keyed.data[(y * keyed.width + x) * 4 + 3] > 128) c++;
    }
    colCounts[x] = c;
  }
  const splits = [0];
  for (let i = 1; i < frames; i++) {
    const ideal = Math.round((keyed.width * i) / frames);
    const search = Math.round(keyed.width * 0.1);
    let bestX = ideal;
    let bestVal = Infinity;
    for (let x = Math.max(1, ideal - search); x < Math.min(keyed.width - 1, ideal + search); x++) {
      if (colCounts[x] < bestVal) {
        bestVal = colCounts[x];
        bestX = x;
      }
    }
    splits.push(bestX);
  }
  splits.push(keyed.width);

  const bounds = [];
  let maxW = 1;
  let maxH = 1;
  for (let i = 0; i < frames; i++) {
    const b = getBounds(keyed, splits[i], splits[i + 1]);
    bounds.push(b);
    if (b.w > maxW) maxW = b.w;
    if (b.h > maxH) maxH = b.h;
  }
  const scale = Math.min((cellW - 8) / maxW, (cellH - 8) / maxH);
  const sheetData = new Uint8Array(cellW * frames * cellH * 4);
  for (let i = 0; i < frames; i++) {
    const b = bounds[i];
    const dw = Math.max(1, Math.round(b.w * scale));
    const dh = Math.max(1, Math.round(b.h * scale));
    const ox = i * cellW + Math.round((cellW - dw) / 2);
    const oy = Math.round(feetY - dh);
    for (let y = 0; y < dh; y++) {
      const sy = Math.min(keyed.height - 1, b.minY + Math.floor(y / scale));
      for (let x = 0; x < dw; x++) {
        const sx = Math.min(keyed.width - 1, b.minX + Math.floor(x / scale));
        const si = (sy * keyed.width + sx) * 4;
        if (keyed.data[si + 3] < 128) continue;
        const dx = ox + x;
        const dy = oy + y;
        if (dx < i * cellW || dx >= (i + 1) * cellW || dy < 0 || dy >= cellH) continue;
        const di = (dy * cellW * frames + dx) * 4;
        sheetData[di] = keyed.data[si];
        sheetData[di + 1] = keyed.data[si + 1];
        sheetData[di + 2] = keyed.data[si + 2];
        sheetData[di + 3] = 255;
      }
    }
  }
  savePng(outName, cellW * frames, cellH, sheetData);
}

// 1. Act VI: Cursed Spire masonry tile (128x128 seamless)
savePng('tile_deep_l6.png', 128, 128, resizeNearest(loadJpg('cursed_spire_masonry_wall_1798698246932.jpg'), 128, 128));

// 2. Moving & Crumbling Platform sprites (override LevelMechanicsGen procedural keys!)
saveSingleProp('floating_rune_stone_platform_ortho_v2_1798698261457.jpg', 'env_moving_plat.png', 128, 28);
saveSingleProp('crumbling_stone_slab_platform_1798698257125.jpg', 'env_crumble_plat.png', 108, 28);

// 3. Crypt Skeleton Minion 3-frame spritesheet (88x82, feetY=79)
processSheet('crypt_skeleton_minion_spritesheet_1798698252247.jpg', 'enemy_skeleton_sheet.png', 3, 88, 82, 79);
