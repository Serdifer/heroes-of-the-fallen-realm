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

function blitScaledBottom(keyed, b, dstW, dstH, scale, outName) {
  const out = new Uint8Array(dstW * dstH * 4);
  const dw = Math.max(1, Math.round(b.w * scale));
  const dh = Math.max(1, Math.round(b.h * scale));
  const ox = Math.round((dstW - dw) / 2);
  const oy = Math.round(dstH - 1 - dh);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(keyed.height - 1, b.minY + Math.floor(y / scale));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(keyed.width - 1, b.minX + Math.floor(x / scale));
      const si = (sy * keyed.width + sx) * 4;
      if (keyed.data[si + 3] < 128) continue;
      const dx = ox + x;
      const dy = oy + y;
      if (dx < 0 || dx >= dstW || dy < 0 || dy >= dstH) continue;
      const di = (dy * dstW + dx) * 4;
      out[di] = keyed.data[si];
      out[di + 1] = keyed.data[si + 1];
      out[di + 2] = keyed.data[si + 2];
      out[di + 3] = 255;
    }
  }
  savePng(outName, dstW, dstH, out);
}

// 1. Arcane Rune Switch (OFF / ON) — ONE shared scale factor to 48x72, bottom-aligned at y=71
const swKeyed = chromaKeyMagenta(loadJpg('arcane_rune_switch_spritesheet_1798701848252.jpg'));
const midX = Math.floor(swKeyed.width / 2);
const bOff = getBounds(swKeyed, 0, midX);
const bOn = getBounds(swKeyed, midX, swKeyed.width);
const swScale = Math.min(44 / Math.max(bOff.w, bOn.w), 68 / Math.max(bOff.h, bOn.h));
blitScaledBottom(swKeyed, bOff, 48, 72, swScale, 'env_rune_switch_off.png');
blitScaledBottom(swKeyed, bOn, 48, 72, swScale, 'env_rune_switch_on.png');

// 2. Crystal Treasure Cache — 50x50, bottom-aligned at y=49
const ccKeyed = chromaKeyMagenta(loadJpg('crystal_treasure_cache_prop_1798701851013.jpg'));
const bCc = getBounds(ccKeyed, 0, ccKeyed.width);
const ccScale = Math.min(48 / bCc.w, 48 / bCc.h);
blitScaledBottom(ccKeyed, bCc, 50, 50, ccScale, 'env_crystal_cache.png');
