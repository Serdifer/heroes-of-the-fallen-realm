import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
// Raw generator output is not versioned; point HOTFR_RAW_DIR at it to re-run this script.
const RAW_DIR = process.env.HOTFR_RAW_DIR ?? path.join(ROOT, 'scripts/raw');

const SRC_DIR = RAW_DIR;
const OUT_DIR = path.join(ROOT, 'public/assets');
const BACKUP_DIR = path.join(ROOT, 'scripts/backup_heroes');

const CELL_W = 116;
const CELL_H = 118;
const FEET_Y = 115;

function loadJpg(filename) {
  return jpeg.decode(fs.readFileSync(path.join(SRC_DIR, filename)), {
    useTArray: true,
    maxMemoryUsageInMB: 512
  });
}

function isMagenta(r, g, b, strict = false) {
  // Detect pure #FF00FF magenta + JPEG compression halo
  if (strict) {
    return r > 175 && b > 155 && g < 110 && r - g > 75 && b - g > 55;
  }
  return r > 155 && b > 135 && g < 125 && r - g > 55 && b - g > 40;
}

/**
 * Flood-fill chroma-key from image edges so interior purple/crimson pixels
 * (Demon Archer scarf/bolts, Frost Sorceress highlights) are preserved!
 */
function chromaKeyEdgeFlood(img) {
  const { width: w, height: h, data } = img;
  const mask = new Uint8Array(w * h); // 1 = transparent background
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const tryPush = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = y * w + x;
    if (mask[idx]) return;
    const p = idx * 4;
    if (isMagenta(data[p], data[p + 1], data[p + 2], false)) {
      mask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    tryPush(x, 0);
    tryPush(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    tryPush(0, y);
    tryPush(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    tryPush(x - 1, y);
    tryPush(x + 1, y);
    tryPush(x, y - 1);
    tryPush(x, y + 1);
  }

  // Also clear isolated bright pure-magenta pockets surrounded by dark outline (e.g. between arm & torso)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (mask[idx]) continue;
      const p = idx * 4;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      if (r > 220 && b > 205 && g < 65) {
        mask[idx] = 1;
      }
    }
  }

  // Soft despill on 1px border touching transparent background
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      if (mask[idx]) {
        out[p + 3] = 0;
        continue;
      }
      let r = data[p], g = data[p + 1], b = data[p + 2];
      const touchesBg =
        (x > 0 && mask[idx - 1]) ||
        (x + 1 < w && mask[idx + 1]) ||
        (y > 0 && mask[idx - w]) ||
        (y + 1 < h && mask[idx + w]);
      if (touchesBg && r > g + 25 && b > g + 25) {
        const avg = Math.min(r, b, g + 18);
        r = Math.min(r, avg + 12);
        b = Math.min(b, avg + 12);
      }
      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

function findHorizontalSegments(img, expectedCount = 6) {
  const { width: w, height: h, data } = img;
  const colOcc = new Int32Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) colOcc[x]++;
    }
  }

  const segs = [];
  let inSeg = false;
  let startX = 0;
  for (let x = 0; x < w; x++) {
    if (colOcc[x] >= 3 && !inSeg) {
      inSeg = true;
      startX = x;
    } else if (colOcc[x] < 3 && inSeg) {
      inSeg = false;
      if (x - startX >= 20) segs.push([startX, x - 1]);
    }
  }
  if (inSeg && w - startX >= 20) segs.push([startX, w - 1]);

  // If a staff/cape barely touched between two poses, split the widest segment at its minimum occupancy column
  while (segs.length < expectedCount) {
    let widestIdx = 0;
    let widestLen = -1;
    for (let i = 0; i < segs.length; i++) {
      const len = segs[i][1] - segs[i][0];
      if (len > widestLen) {
        widestLen = len;
        widestIdx = i;
      }
    }
    const [sx0, sx1] = segs[widestIdx];
    const searchStart = sx0 + Math.floor(widestLen * 0.25);
    const searchEnd = sx1 - Math.floor(widestLen * 0.25);
    let bestX = Math.floor((sx0 + sx1) / 2);
    let bestOcc = Infinity;
    for (let x = searchStart; x <= searchEnd; x++) {
      if (colOcc[x] < bestOcc) {
        bestOcc = colOcc[x];
        bestX = x;
      }
    }
    segs.splice(widestIdx, 1, [sx0, bestX - 1], [bestX + 1, sx1]);
    console.log(`  Auto-split merged segment at x=${bestX} (occ=${bestOcc})`);
  }

  if (segs.length !== expectedCount) {
    console.warn(`  Warning: found ${segs.length} segments (expected ${expectedCount})`);
  }

  return segs.map(([x0, x1]) => {
    let minY = h, maxY = 0;
    for (let y = 0; y < h; y++) {
      for (let x = x0; x <= x1; x++) {
        if (data[(y * w + x) * 4 + 3] > 128) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return { x0, x1, y0: minY, y1: maxY, w: x1 - x0 + 1, h: maxY - minY + 1 };
  });
}

function backupIfNeeded(filename) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const src = path.join(OUT_DIR, filename);
  const dst = path.join(BACKUP_DIR, filename);
  if (fs.existsSync(src) && !fs.existsSync(dst)) {
    fs.copyFileSync(src, dst);
    console.log(`Backed up ${filename}`);
  }
}

function processHeroSheet(jpgName, outName, targetHeroH = 92) {
  console.log(`Processing ${outName} from ${jpgName}...`);
  backupIfNeeded(outName);

  const raw = loadJpg(jpgName);
  const keyed = chromaKeyEdgeFlood(raw);
  const segs = findHorizontalSegments(keyed, 6);
  if (segs.length !== 6) {
    throw new Error(`Expected 6 frames for ${outName}, got ${segs.length}`);
  }

  // Compute ONE uniform scale factor across all 6 poses so hero size never jumps
  const maxW = Math.max(...segs.map((s) => s.w));
  const maxH = Math.max(...segs.map((s) => s.h));
  const scaleByH = targetHeroH / segs[0].h; // anchor height to Idle pose [0]
  const scaleFitH = (CELL_H - 6) / maxH;
  const scaleFitW = (CELL_W - 6) / maxW;
  const scale = Math.min(scaleByH, scaleFitH, scaleFitW);
  console.log(`  Idle H=${segs[0].h}, max=${maxW}x${maxH}, uniform scale=${scale.toFixed(4)}`);

  const out = new PNG({ width: CELL_W * 6, height: CELL_H });

  segs.forEach((seg, fIdx) => {
    const dw = Math.max(1, Math.round(seg.w * scale));
    const dh = Math.max(1, Math.round(seg.h * scale));
    const ox = fIdx * CELL_W + Math.round((CELL_W - dw) / 2);
    // Align bottom flush to FEET_Y (jump frame slightly raised looks even better, but keeping feet flush avoids hitbox mismatch)
    const oy = FEET_Y - dh;

    for (let y = 0; y < dh; y++) {
      const sy = Math.min(seg.y1, seg.y0 + Math.floor((y * seg.h) / dh));
      for (let x = 0; x < dw; x++) {
        const sx = Math.min(seg.x1, seg.x0 + Math.floor((x * seg.w) / dw));
        const si = (sy * keyed.width + sx) * 4;
        if (keyed.data[si + 3] < 128) continue;
        const dx = ox + x;
        const dy = oy + y;
        if (dx < fIdx * CELL_W || dx >= (fIdx + 1) * CELL_W || dy < 0 || dy >= CELL_H) continue;
        const di = (dy * out.width + dx) * 4;
        out.data[di] = keyed.data[si];
        out.data[di + 1] = keyed.data[si + 1];
        out.data[di + 2] = keyed.data[si + 2];
        out.data[di + 3] = 255;
      }
    }
  });

  fs.writeFileSync(path.join(OUT_DIR, outName), PNG.sync.write(out));
  console.log(`  Saved ${outName} (${out.width}x${out.height})`);
}

function processRuneGate(jpgName, outName) {
  console.log(`Processing ${outName} from ${jpgName}...`);
  const raw = loadJpg(jpgName);
  const keyed = chromaKeyEdgeFlood(raw);
  // Clear trapped interior magenta between the cyan energy bars (gate has zero red/purple art)
  for (let i = 0; i < keyed.data.length; i += 4) {
    if (keyed.data[i + 3] > 0 && isMagenta(keyed.data[i], keyed.data[i + 1], keyed.data[i + 2], false)) {
      keyed.data[i + 3] = 0;
    }
  }

  // Tight crop
  let minX = keyed.width, maxX = 0, minY = keyed.height, maxY = 0;
  for (let y = 0; y < keyed.height; y++) {
    for (let x = 0; x < keyed.width; x++) {
      if (keyed.data[(y * keyed.width + x) * 4 + 3] > 128) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const outW = 96;
  const outH = 192;
  const scale = Math.min((outW - 4) / cw, (outH - 4) / ch);
  const dw = Math.round(cw * scale);
  const dh = Math.round(ch * scale);
  const ox = Math.round((outW - dw) / 2);
  const oy = outH - dh;

  const out = new PNG({ width: outW, height: outH });
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(maxY, minY + Math.floor((y * ch) / dh));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(maxX, minX + Math.floor((x * cw) / dw));
      const si = (sy * keyed.width + sx) * 4;
      if (keyed.data[si + 3] < 128) continue;
      const di = ((oy + y) * outW + (ox + x)) * 4;
      out.data[di] = keyed.data[si];
      out.data[di + 1] = keyed.data[si + 1];
      out.data[di + 2] = keyed.data[si + 2];
      out.data[di + 3] = 255;
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, outName), PNG.sync.write(out));
  console.log(`  Saved ${outName} (${outW}x${outH})`);
}

processHeroSheet('frost_sorceress_spritesheet_v3_1798712761247.jpg', 'frost_sorceress_sheet.png', 96);
processHeroSheet('stone_guardian_spritesheet_v2_1798712830532.jpg', 'stone_guardian_sheet.png', 86);
processHeroSheet('demon_archer_spritesheet_1798712794595.jpg', 'demon_archer_sheet.png', 94);
processHeroSheet('tactical_ranger_spritesheet_v2_1798712823637.jpg', 'tactical_ranger_sheet.png', 92);
processRuneGate('arcane_rune_barrier_gate_sprite_crisp_1798712812859.jpg', 'env_rune_gate.png');
