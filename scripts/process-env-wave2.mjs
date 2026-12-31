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

function savePng(filename, width, height, data) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  fs.writeFileSync(path.join(OUT_DIR, filename), PNG.sync.write(png));
  console.log(`Saved ${filename} (${width}x${height})`);
}

savePng('tile_deep_l2.png', 128, 128, resizeNearest(loadJpg('obsidian_sanctum_wall_tile_seamless_1798694718525.jpg'), 128, 128));
savePng('tile_deep_l3.png', 128, 128, resizeNearest(loadJpg('frozen_spire_masonry_wall_1798694699178.jpg'), 128, 128));
savePng('tile_deep_l4.png', 128, 128, resizeNearest(loadJpg('ashen_citadel_basalt_wall_tile_v2_1798694668218.jpg'), 128, 128));
savePng('tile_deep_l5.png', 128, 128, resizeNearest(loadJpg('haunted_crypt_masonry_wall_1798694699462.jpg'), 128, 128));
