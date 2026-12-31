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

function savePng(filename, width, height, data) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  fs.writeFileSync(path.join(OUT_DIR, filename), PNG.sync.write(png));
  console.log(`Saved ${filename} (${width}x${height})`);
}

// Re-export all 6 biome masonry tiles at chunky 256x256 so brick scale matches env_moss_wall.png (~16px tall bricks!)
const l1Raw = resizeNearest(loadJpg('moonlit_ruin_masonry_tile_1798683847894.jpg'), 256, 256);
// Warm-harmonize Act I slate bricks subtly so they blend naturally beneath warm olive-taupe moss cobblestones
const l1Warm = tintCopy(l1Raw, 1.12, 1.06, 0.84);
savePng('tile_deep_l1.png', 256, 256, l1Warm);
savePng('tile_stone_deep.png', 256, 256, l1Warm);

savePng('tile_deep_l2.png', 256, 256, resizeNearest(loadJpg('obsidian_sanctum_wall_tile_seamless_1798694718525.jpg'), 256, 256));
savePng('tile_deep_l3.png', 256, 256, resizeNearest(loadJpg('frozen_spire_masonry_wall_1798694699178.jpg'), 256, 256));
savePng('tile_deep_l4.png', 256, 256, resizeNearest(loadJpg('ashen_citadel_basalt_wall_tile_v2_1798694668218.jpg'), 256, 256));
savePng('tile_deep_l5.png', 256, 256, resizeNearest(loadJpg('haunted_crypt_masonry_wall_1798694699462.jpg'), 256, 256));
savePng('tile_deep_l6.png', 256, 256, resizeNearest(loadJpg('cursed_spire_masonry_wall_1798698246932.jpg'), 256, 256));
