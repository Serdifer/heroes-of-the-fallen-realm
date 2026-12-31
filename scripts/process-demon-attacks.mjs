import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
// Raw generator output is not versioned; point HOTFR_RAW_DIR at it to re-run this script.
const RAW_DIR = process.env.HOTFR_RAW_DIR ?? path.join(ROOT, 'scripts/raw');

const SRC_FILE = path.join(RAW_DIR, '.user_uploaded/media_1798722678475_8181fe8f.jpg');
const OUT_FILE = path.join(ROOT, 'public/assets/shadow_hunter_demon_sheet.png');
const BACKUP_FILE = path.join(ROOT, 'scripts/backup_heroes_6f/shadow_hunter_demon_sheet_7f.png');

const CELL_W = 156;
const CELL_H = 136;
const FEET_Y = 133;

function isMagenta(r, g, b) {
  return r > 155 && b > 135 && g < 125 && r - g > 55 && b - g > 40;
}

function chromaKeyEdgeFlood(img) {
  const { width: w, height: h, data } = img;
  const mask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const tryPush = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = y * w + x;
    if (mask[idx]) return;
    const p = idx * 4;
    if (isMagenta(data[p], data[p + 1], data[p + 2])) {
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

  // Clear isolated enclosed pure-magenta pockets (between wing struts / glaives / legs)
  for (let i = 0; i < w * h; i++) {
    if (mask[i]) continue;
    const p = i * 4;
    if (data[p] > 220 && data[p + 2] > 205 && data[p + 1] < 65) {
      mask[i] = 1;
    }
  }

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
        const cap = Math.min(r, b, g + 20);
        r = Math.min(r, cap + 12);
        b = Math.min(b, cap + 12);
      }
      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

function findSpans(occ, minGap = 4, minWidth = 18) {
  const raw = [];
  let inSeg = false;
  let start = 0;
  for (let i = 0; i < occ.length; i++) {
    if (occ[i] > 0 && !inSeg) {
      inSeg = true;
      start = i;
    } else if (occ[i] === 0 && inSeg) {
      inSeg = false;
      raw.push([start, i - 1]);
    }
  }
  if (inSeg) raw.push([start, occ.length - 1]);
  const merged = [];
  for (const seg of raw) {
    if (merged.length > 0 && seg[0] - merged[merged.length - 1][1] <= minGap) {
      merged[merged.length - 1][1] = seg[1];
    } else {
      merged.push([...seg]);
    }
  }
  return merged.filter(([a, b]) => b - a + 1 >= minWidth);
}

function findHorizontalSegments(img, expectedCount, minColPx = 6) {
  const { width: w, height: h, data } = img;
  const colOcc = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let cnt = 0;
    for (let y = 0; y < h; y++) {
      if (data[(y * w + x) * 4 + 3] > 128) cnt++;
    }
    colOcc[x] = cnt >= minColPx ? cnt : 0;
  }

  let segs = findSpans(colOcc, 4, 20);
  while (segs.length > expectedCount) {
    let bestIdx = 0;
    let bestGap = Infinity;
    for (let i = 0; i < segs.length - 1; i++) {
      const gap = segs[i + 1][0] - segs[i][1];
      if (gap < bestGap) {
        bestGap = gap;
        bestIdx = i;
      }
    }
    segs[bestIdx][1] = segs[bestIdx + 1][1];
    segs.splice(bestIdx + 1, 1);
  }
  while (segs.length < expectedCount && segs.length > 0) {
    let widest = 0;
    for (let i = 1; i < segs.length; i++) {
      if (segs[i][1] - segs[i][0] > segs[widest][1] - segs[widest][0]) widest = i;
    }
    const [a, b] = segs[widest];
    const span = b - a + 1;
    const lo = a + Math.floor(span * 0.2);
    const hi = a + Math.floor(span * 0.8);
    let splitX = Math.floor((a + b) / 2);
    let minVal = Infinity;
    for (let x = lo; x <= hi; x++) {
      if (colOcc[x] < minVal) {
        minVal = colOcc[x];
        splitX = x;
      }
    }
    segs.splice(widest, 1, [a, splitX - 1], [splitX + 1, b]);
  }
  return segs;
}

function getBounds(img, x0, y0, x1, y1) {
  let minX = x1 + 1, minY = y1 + 1, maxX = x0 - 1, maxY = y0 - 1;
  const { width: w, data } = img;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function blitBoxCrisp(src, sx, sy, sw, sh, dst, dx, dy, dw, dh) {
  const { width: srcW, data: srcD } = src;
  const { width: dstW, data: dstD } = dst;
  for (let ty = 0; ty < dh; ty++) {
    const oy0 = sy + (ty / dh) * sh;
    const oy1 = sy + ((ty + 1) / dh) * sh;
    const yStart = Math.max(0, Math.floor(oy0));
    const yEnd = Math.min(src.height, Math.ceil(oy1));
    for (let tx = 0; tx < dw; tx++) {
      const ox0 = sx + (tx / dw) * sw;
      const ox1 = sx + ((tx + 1) / dw) * sw;
      const xStart = Math.max(0, Math.floor(ox0));
      const xEnd = Math.min(srcW, Math.ceil(ox1));

      let rSum = 0, gSum = 0, bSum = 0;
      let opCount = 0, totCount = 0, darkCount = 0;
      for (let py = yStart; py < yEnd; py++) {
        for (let px = xStart; px < xEnd; px++) {
          totCount++;
          const p = (py * srcW + px) * 4;
          if (srcD[p + 3] > 128) {
            opCount++;
            const r = srcD[p], g = srcD[p + 1], b = srcD[p + 2];
            rSum += r;
            gSum += g;
            bSum += b;
            if (r + g + b < 90) darkCount++;
          }
        }
      }
      if (dy + ty < 0 || dy + ty >= dst.height || dx + tx < 0 || dx + tx >= dstW) continue;
      if (totCount === 0 || opCount / totCount < 0.42) continue;
      let r = Math.round(rSum / opCount);
      let g = Math.round(gSum / opCount);
      let b = Math.round(bSum / opCount);
      if (darkCount > 0 && darkCount / opCount >= 0.3) {
        r = Math.round(r * 0.52);
        g = Math.round(g * 0.52);
        b = Math.round(b * 0.52);
      }
      const outIdx = ((dy + ty) * dstW + (dx + tx)) * 4;
      dstD[outIdx] = r;
      dstD[outIdx + 1] = g;
      dstD[outIdx + 2] = b;
      dstD[outIdx + 3] = 255;
    }
  }
}

fs.mkdirSync(path.dirname(BACKUP_FILE), { recursive: true });
if (!fs.existsSync(BACKUP_FILE)) {
  fs.copyFileSync(OUT_FILE, BACKUP_FILE);
  console.log('Backed up 7-frame demon sheet to', BACKUP_FILE);
}

const base = PNG.sync.read(fs.readFileSync(BACKUP_FILE));
if (base.width !== CELL_W * 7 || base.height !== CELL_H) {
  throw new Error(`Unexpected backup size ${base.width}x${base.height}`);
}

const jpg = jpeg.decode(fs.readFileSync(SRC_FILE), { useTArray: true, maxMemoryUsageInMB: 512 });
const keyed = chromaKeyEdgeFlood({ width: jpg.width, height: jpg.height, data: new Uint8Array(jpg.data) });
const segs = findHorizontalSegments(keyed, 6, 6);
if (segs.length !== 6) {
  throw new Error(`Expected 6 frames, got ${segs.length}`);
}

const boxes = segs.map(([sx, ex]) => getBounds(keyed, sx, 0, ex, keyed.height - 1));
const maxW = Math.max(...boxes.map((b) => b.w));
const maxH = Math.max(...boxes.map((b) => b.h));
const scale = Math.min(150 / maxW, 130 / maxH);
console.log(`Decoded ${jpg.width}x${jpg.height}, max frame ${maxW}x${maxH}, uniform scale=${scale.toFixed(4)}`);

const outW = CELL_W * 13; // 2028x136
const out = { width: outW, height: CELL_H, data: new Uint8Array(outW * CELL_H * 4) };

// Copy existing frames 0..6 verbatim
for (let y = 0; y < CELL_H; y++) {
  for (let x = 0; x < base.width; x++) {
    const sp = (y * base.width + x) * 4;
    const dp = (y * outW + x) * 4;
    out.data[dp] = base.data[sp];
    out.data[dp + 1] = base.data[sp + 1];
    out.data[dp + 2] = base.data[sp + 2];
    out.data[dp + 3] = base.data[sp + 3];
  }
}

// Blit new 6 one-arm attack frames into indices 7..12 flush to FEET_Y = 133
for (let i = 0; i < 6; i++) {
  const b = boxes[i];
  const dw = Math.max(1, Math.round(b.w * scale));
  const dh = Math.max(1, Math.round(b.h * scale));
  const dx = (7 + i) * CELL_W + Math.round((CELL_W - dw) / 2);
  const dy = FEET_Y - dh;
  blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, out, dx, dy, dw, dh);
  console.log(`  frame ${7 + i}: src ${b.w}x${b.h} -> dst ${dw}x${dh} at (${dx},${dy}) feet=${dy + dh}`);
}

const outPng = new PNG({ width: outW, height: CELL_H });
outPng.data.set(out.data);
fs.writeFileSync(OUT_FILE, PNG.sync.write(outPng));
console.log(`Saved ${OUT_FILE} (${outW}x${CELL_H}, 13 frames).`);
