import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const SRC_DIR = 'C:\\Users\\david\\.gemini\\antigravity\\brain\\24e45b48-8528-4b2d-8c97-e6e566c7683d\\scratch\\uploaded_shadow_hunter';
const OUT_FILE = 'C:\\Users\\david\\.gemini\\antigravity\\scratch\\heroes-of-the-fallen-realm\\public\\assets\\shadow_hunter_sheet.png';
const BACKUP_FILE = 'C:\\Users\\david\\.gemini\\antigravity\\scratch\\heroes-of-the-fallen-realm\\scripts\\backup_heroes_6f\\shadow_hunter_sheet_old.png';
const PREVIEW_FILE = 'C:\\Users\\david\\.gemini\\antigravity\\brain\\24e45b48-8528-4b2d-8c97-e6e566c7683d\\shadow_hunter_normal_grid.png';

const CELL_W = 152;
const CELL_H = 118;
const FEET_Y = 115;

function loadSrc(filename) {
  const buf = fs.readFileSync(path.join(SRC_DIR, filename));
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
  }
  const jpg = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
  return { width: jpg.width, height: jpg.height, data: new Uint8Array(jpg.data) };
}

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

function findHorizontalSegments(img, expectedCount, minColPx = 4) {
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
if (!fs.existsSync(BACKUP_FILE) && fs.existsSync(OUT_FILE)) {
  fs.copyFileSync(OUT_FILE, BACKUP_FILE);
  console.log('Backed up old sheet to', BACKUP_FILE);
}

const s1Img = chromaKeyEdgeFlood(loadSrc('03_shadow_hunter_strip1_core_movement_6f.png'));
const s2Img = chromaKeyEdgeFlood(loadSrc('04_shadow_hunter_strip2_alternating_attacks_6f.png'));
const s3Img = chromaKeyEdgeFlood(loadSrc('05_shadow_hunter_strip3_fall_abilities_4f.png'));

const s1Segs = findHorizontalSegments(s1Img, 6, 4);
const s2Segs = findHorizontalSegments(s2Img, 6, 4);
const s3Segs = findHorizontalSegments(s3Img, 4, 4);

if (s1Segs.length !== 6 || s2Segs.length !== 6 || s3Segs.length !== 4) {
  throw new Error(`Segment mismatch: s1=${s1Segs.length}, s2=${s2Segs.length}, s3=${s3Segs.length}`);
}

const s1Boxes = s1Segs.map(([a, b]) => getBounds(s1Img, a, 0, b, s1Img.height - 1));
const s2Boxes = s2Segs.map(([a, b]) => getBounds(s2Img, a, 0, b, s2Img.height - 1));
const s3Boxes = s3Segs.map(([a, b]) => getBounds(s3Img, a, 0, b, s3Img.height - 1));

const maxW12 = Math.max(...s1Boxes.map((b) => b.w), ...s2Boxes.map((b) => b.w));
const maxH12 = Math.max(...s1Boxes.map((b) => b.h), ...s2Boxes.map((b) => b.h));
const s12 = Math.min(94 / s1Boxes[0].h, 144 / maxW12, 112 / maxH12);

const maxW3 = Math.max(...s3Boxes.map((b) => b.w));
const maxH3 = Math.max(...s3Boxes.map((b) => b.h));
const s3 = Math.min((s1Boxes[5].h * s12) / s3Boxes[0].h, 148 / maxW3, 112 / maxH3);

console.log(`Strip 1+2 scale=${s12.toFixed(4)} (idle ${s1Boxes[0].w}x${s1Boxes[0].h}), Strip 3 scale=${s3.toFixed(4)} (fall ${s3Boxes[0].w}x${s3Boxes[0].h})`);

const outW = CELL_W * 16; // 2432x118
const out = { width: outW, height: CELL_H, data: new Uint8Array(outW * CELL_H * 4) };

const place = (dstIdx, img, box, scale, airborne) => {
  const dw = Math.max(1, Math.round(box.w * scale));
  const dh = Math.max(1, Math.round(box.h * scale));
  const dx = dstIdx * CELL_W + Math.round((CELL_W - dw) / 2);
  const dy = airborne ? Math.max(4, Math.min(CELL_H - 4 - dh, Math.round((CELL_H - dh) / 2))) : FEET_Y - dh;
  blitBoxCrisp(img, box.minX, box.minY, box.w, box.h, out, dx, dy, dw, dh);
  console.log(`  frame ${dstIdx}: src ${box.w}x${box.h} -> dst ${dw}x${dh} at (${dx},${dy}) ${airborne ? '[air]' : `[feet=${dy + dh}]`}`);
};

// Strip 1: frames 0..5 (0-4 grounded, 5 airborne Jump)
for (let i = 0; i < 6; i++) place(i, s1Img, s1Boxes[i], s12, i === 5);

// Strip 2: frames 8..13 (all grounded alternating one-arm attacks)
for (let i = 0; i < 6; i++) place(8 + i, s2Img, s2Boxes[i], s12, false);

// Strip 3: frames 6 (Fall air), 7 (Q Dive air), 14 (W Dash grounded), 15 (R2 Hunt Charge air)
place(6, s3Img, s3Boxes[0], s3, true);
place(7, s3Img, s3Boxes[1], s3, true);
place(14, s3Img, s3Boxes[2], s3, false);
place(15, s3Img, s3Boxes[3], s3, true);

const outPng = new PNG({ width: outW, height: CELL_H });
outPng.data.set(out.data);
fs.writeFileSync(OUT_FILE, PNG.sync.write(outPng));
console.log(`Saved ${OUT_FILE} (${outW}x${CELL_H}, 16 frames).`);

// Build 4x4 preview grid
const cols = 4, rows = 4, pad = 12;
const ow = cols * (CELL_W + pad) + pad;
const oh = rows * (CELL_H + pad) + pad;
const grid = new PNG({ width: ow, height: oh });
for (let i = 0; i < ow * oh * 4; i += 4) {
  grid.data[i] = 18;
  grid.data[i + 1] = 24;
  grid.data[i + 2] = 38;
  grid.data[i + 3] = 255;
}
for (let f = 0; f < 16; f++) {
  const r = Math.floor(f / cols), c = f % cols;
  const ox = pad + c * (CELL_W + pad), oy = pad + r * (CELL_H + pad);
  for (let y = 0; y < CELL_H; y++) {
    for (let x = 0; x < CELL_W; x++) {
      const di = ((oy + y) * ow + (ox + x)) * 4;
      if (x === 0 || y === 0 || x === CELL_W - 1 || y === CELL_H - 1) {
        grid.data[di] = 54; grid.data[di + 1] = 74; grid.data[di + 2] = 104; grid.data[di + 3] = 255;
      } else {
        grid.data[di] = 28; grid.data[di + 1] = 36; grid.data[di + 2] = 54; grid.data[di + 3] = 255;
      }
      const si = (y * outW + (f * CELL_W + x)) * 4;
      if (out.data[si + 3] > 128) {
        grid.data[di] = out.data[si];
        grid.data[di + 1] = out.data[si + 1];
        grid.data[di + 2] = out.data[si + 2];
        grid.data[di + 3] = 255;
      }
    }
  }
}
fs.writeFileSync(PREVIEW_FILE, PNG.sync.write(grid));
console.log(`Saved preview grid ${PREVIEW_FILE} (${ow}x${oh}).`);
