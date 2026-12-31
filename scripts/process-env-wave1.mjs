import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
// Raw generator output is not versioned; point HOTFR_RAW_DIR at it to re-run this script.
const RAW_DIR = process.env.HOTFR_RAW_DIR ?? path.join(ROOT, 'scripts/raw');

const SRC_DIR = RAW_DIR;
const OUT_DIR = path.join(ROOT, 'public/assets');

fs.mkdirSync(OUT_DIR, { recursive: true });

function loadJpg(filename) {
  const full = path.join(SRC_DIR, filename);
  return jpeg.decode(fs.readFileSync(full), { useTArray: true, maxMemoryUsageInMB: 512 });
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

function savePng(filename, width, height, data) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  fs.writeFileSync(path.join(OUT_DIR, filename), PNG.sync.write(png));
  console.log(`Saved ${filename} (${width}x${height})`);
}

function tintCopy(data, rm, gm, bm) {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = Math.min(255, Math.round(data[i] * rm));
    out[i + 1] = Math.min(255, Math.round(data[i + 1] * gm));
    out[i + 2] = Math.min(255, Math.round(data[i + 2] * bm));
    out[i + 3] = 255;
  }
  return out;
}

// 1. Act V: Haunted Crypt wide background (1024x576)
const bg5 = loadJpg('haunted_crypt_bg_1798683844360.jpg');
savePng('bg_haunted_crypt_wide.png', 1024, 576, resizeNearest(bg5, 1024, 576));

// 2. Act VI: Cursed Spire wide background (1024x576)
const bg6 = loadJpg('act6_cursed_spire_bg_1798683845641.jpg');
savePng('bg_cursed_spire_wide.png', 1024, 576, resizeNearest(bg6, 1024, 576));

// 3. Act I hand-crafted 16-bit deep masonry tile (128x128 seamless)
const tile1 = resizeNearest(loadJpg('moonlit_ruin_masonry_tile_1798683847894.jpg'), 128, 128);
savePng('tile_deep_l1.png', 128, 128, tile1);
savePng('tile_stone_deep.png', 128, 128, tile1);

// Also provide crisp biome-tinted deep masonry tiles for Acts II-IV until dedicated Nano Banana tiles arrive
savePng('tile_deep_l2.png', 128, 128, tintCopy(tile1, 0.72, 0.62, 0.88)); // Obsidian purple-slate
savePng('tile_deep_l3.png', 128, 128, tintCopy(tile1, 0.76, 0.96, 1.15)); // Glacial blue-slate
savePng('tile_deep_l4.png', 128, 128, tintCopy(tile1, 0.82, 0.56, 0.5));  // Ashen basalt-slate
