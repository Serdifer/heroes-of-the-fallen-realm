import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_RAW =
  process.env.HOTFR_RAW_DIR
    ? path.join(process.env.HOTFR_RAW_DIR, 'enemies_sprite_sheet_v2_1798638380132.jpg')
    : path.join(
        'C:\\Users\\david\\.gemini\\antigravity\\brain\\24e45b48-8528-4b2d-8c97-e6e566c7683d',
        'enemies_sprite_sheet_v2_1798638380132.jpg'
      );
const OUT_PATH = path.join(ROOT, 'public/assets/enemy_sentinel_sheet.png');

const FRAME_W = 100;
const FRAME_H = 108;
const FEET_Y = 105;
const TARGET_POSE0_H = 90;

function isMagentaBg(r, g, b) {
  return r > 155 && b > 155 && g < 130 && r - g > 50 && b - g > 50;
}

function chromaKeyMagenta(raw) {
  const { width, height, data } = raw;
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (isMagentaBg(r, g, b)) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
    } else {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }
  }
  // Spill cleanup on edge pixels adjacent to transparency
  const cleaned = new Uint8Array(out);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      if (out[idx + 3] === 0) continue;
      let touchesTrans = false;
      for (let dy = -1; dy <= 1 && !touchesTrans; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (out[((y + dy) * width + (x + dx)) * 4 + 3] === 0) {
            touchesTrans = true;
            break;
          }
        }
      }
      if (!touchesTrans) continue;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];
      // Desaturate purplish/magenta fringe pixels
      if (r - g > 28 && b - g > 28 && r > 90 && b > 90) {
        cleaned[idx + 3] = 0;
      } else if (r > g + 15 && b > g + 15) {
        const cap = Math.round(g + 12);
        cleaned[idx] = Math.min(r, cap);
        cleaned[idx + 2] = Math.min(b, cap);
      }
    }
  }
  return { width, height, data: cleaned };
}

function crop(img, sx, sy, w, h) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((sy + y) * img.width + (sx + x)) * 4;
      const di = (y * w + x) * 4;
      data[di] = img.data[si];
      data[di + 1] = img.data[si + 1];
      data[di + 2] = img.data[si + 2];
      data[di + 3] = img.data[si + 3];
    }
  }
  return { width: w, height: h, data };
}

function keepMainComponents(img, minSize = 40) {
  const { width, height, data } = img;
  const visited = new Uint8Array(width * height);
  const keep = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (visited[start] || data[start * 4 + 3] === 0) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % width;
        const cy = (cur - cx) / width;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= width) continue;
            const n = ny * width + nx;
            if (!visited[n] && data[n * 4 + 3] > 0) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
        }
      }
      if (tail >= minSize) {
        for (let i = 0; i < tail; i++) keep[queue[i]] = 1;
      }
    }
  }
  const out = new Uint8Array(data);
  for (let i = 0; i < width * height; i++) {
    if (!keep[i]) out[i * 4 + 3] = 0;
  }
  return { width, height, data: out };
}

function getBounds(img) {
  let minX = img.width;
  let minY = img.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function trim(img) {
  const b = getBounds(img);
  if (!b) return img;
  return crop(img, b.minX, b.minY, b.w, b.h);
}

function resizeCrispArea(img, targetW, targetH) {
  const data = new Uint8Array(targetW * targetH * 4);
  const scaleX = img.width / targetW;
  const scaleY = img.height / targetH;

  for (let y = 0; y < targetH; y++) {
    const sy0 = Math.floor(y * scaleY);
    const sy1 = Math.max(sy0 + 1, Math.min(img.height, Math.ceil((y + 1) * scaleY)));
    for (let x = 0; x < targetW; x++) {
      const sx0 = Math.floor(x * scaleX);
      const sx1 = Math.max(sx0 + 1, Math.min(img.width, Math.ceil((x + 1) * scaleX)));

      let total = 0;
      let opCount = 0;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let darkCount = 0;
      let drSum = 0;
      let dgSum = 0;
      let dbSum = 0;

      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          total++;
          const si = (sy * img.width + sx) * 4;
          if (img.data[si + 3] > 120) {
            opCount++;
            const r = img.data[si];
            const g = img.data[si + 1];
            const b = img.data[si + 2];
            rSum += r;
            gSum += g;
            bSum += b;
            if (r + g + b < 110) {
              darkCount++;
              drSum += r;
              dgSum += g;
              dbSum += b;
            }
          }
        }
      }

      const di = (y * targetW + x) * 4;
      if (opCount >= total * 0.42) {
        if (darkCount >= opCount * 0.5) {
          data[di] = Math.round(drSum / darkCount);
          data[di + 1] = Math.round(dgSum / darkCount);
          data[di + 2] = Math.round(dbSum / darkCount);
        } else {
          data[di] = Math.round(rSum / opCount);
          data[di + 1] = Math.round(gSum / opCount);
          data[di + 2] = Math.round(bSum / opCount);
        }
        data[di + 3] = 255;
      } else {
        data[di + 3] = 0;
      }
    }
  }
  return { width: targetW, height: targetH, data };
}

function pasteBottomCenter(sheet, frameIndex, img) {
  const ox = Math.floor((FRAME_W - img.width) / 2);
  const oy = FEET_Y - img.height + 1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const si = (y * img.width + x) * 4;
      if (img.data[si + 3] === 0) continue;
      const dx = ox + x;
      const dy = oy + y;
      if (dx < 0 || dy < 0 || dx >= FRAME_W || dy >= FRAME_H) continue;
      const di = (dy * sheet.width + (frameIndex * FRAME_W + dx)) * 4;
      sheet.data[di] = img.data[si];
      sheet.data[di + 1] = img.data[si + 1];
      sheet.data[di + 2] = img.data[si + 2];
      sheet.data[di + 3] = 255;
    }
  }
}

const raw = jpeg.decode(fs.readFileSync(DEFAULT_RAW), { useTArray: true });
const keyed = chromaKeyMagenta(raw);
const colW = Math.floor(keyed.width / 3);
const rowH = Math.floor(keyed.height * 0.41);

const poses = [];
for (let c = 0; c < 3; c++) {
  const sp = trim(keepMainComponents(crop(keyed, c * colW, 0, colW, rowH), 50));
  poses.push(sp);
}

// ONE uniform scale factor across all 3 poses so body/head/boots stay identical
const scale = TARGET_POSE0_H / poses[0].height;
console.log('Raw sentinel poses:', poses.map((p) => `${p.width}x${p.height}`));
console.log('Uniform scale factor:', scale.toFixed(4));

const out = new PNG({ width: FRAME_W * 3, height: FRAME_H });
out.data.fill(0);

for (let i = 0; i < 3; i++) {
  const tw = Math.round(poses[i].width * scale);
  const th = Math.round(poses[i].height * scale);
  const resized = resizeCrispArea(poses[i], tw, th);
  pasteBottomCenter(out, i, resized);
}

fs.writeFileSync(OUT_PATH, PNG.sync.write(out));
console.log(`Saved ${OUT_PATH} (${out.width}x${out.height})`);

for (let f = 0; f < 3; f++) {
  const b = getBounds(crop(out, f * FRAME_W, 0, FRAME_W, FRAME_H));
  console.log(`frame ${f}: bbox=(${b.minX},${b.minY})..(${b.maxX},${b.maxY}) size=${b.w}x${b.h}`);
}
