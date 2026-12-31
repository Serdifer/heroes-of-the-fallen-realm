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
  if (!fs.existsSync(full)) throw new Error(`Missing source: ${full}`);
  return jpeg.decode(fs.readFileSync(full), { useTArray: true, maxMemoryUsageInMB: 512 });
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

function chromaKeyMagenta(img, aggressiveInner = false) {
  const { width, height } = img;
  const out = new Uint8Array(img.data);
  if (aggressiveInner) {
    for (let i = 0; i < width * height; i++) {
      const idx = i * 4;
      if (isStrongMagenta(out[idx], out[idx + 1], out[idx + 2])) {
        out[idx + 3] = 0;
      }
    }
  } else {
    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    let head = 0;
    let tail = 0;
    const push = (x, y) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const p = y * width + x;
      if (visited[p]) return;
      const idx = p * 4;
      if (isStrongMagenta(out[idx], out[idx + 1], out[idx + 2])) {
        visited[p] = 1;
        out[idx + 3] = 0;
        queue[tail++] = p;
      }
    };
    for (let x = 0; x < width; x++) {
      push(x, 0);
      push(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
      push(0, y);
      push(width - 1, y);
    }
    while (head < tail) {
      const p = queue[head++];
      const x = p % width;
      const y = (p - x) / width;
      push(x + 1, y);
      push(x - 1, y);
      push(x, y + 1);
      push(x, y - 1);
    }
  }
  // Defringe 2 passes around transparent edges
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
      const a = data[(y * width + x) * 4 + 3];
      if (a > 128) {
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

function findSmartSplits(img, frameCount) {
  const { width, height, data } = img;
  const colCounts = new Int32Array(width);
  for (let x = 0; x < width; x++) {
    let c = 0;
    for (let y = 0; y < height; y++) {
      if (data[(y * width + x) * 4 + 3] > 128) c++;
    }
    colCounts[x] = c;
  }
  const splits = [0];
  for (let i = 1; i < frameCount; i++) {
    const ideal = Math.round((width * i) / frameCount);
    const search = Math.round(width * 0.12);
    let bestX = ideal;
    let bestVal = Infinity;
    for (let x = Math.max(1, ideal - search); x < Math.min(width - 1, ideal + search); x++) {
      if (colCounts[x] < bestVal) {
        bestVal = colCounts[x];
        bestX = x;
      }
    }
    splits.push(bestX);
  }
  splits.push(width);
  return splits;
}

function processUniform({ src, out, frames, cellW, cellH, feetY, align = 'bottom', aggressiveInner = false }) {
  const raw = loadJpg(src);
  const keyed = chromaKeyMagenta(raw, aggressiveInner);
  const splits = findSmartSplits(keyed, frames);
  const bounds = [];
  let maxW = 1;
  let maxH = 1;
  for (let i = 0; i < frames; i++) {
    const b = getBounds(keyed, splits[i], splits[i + 1]);
    if (!b) throw new Error(`Empty frame ${i} in ${src}`);
    bounds.push(b);
    if (b.w > maxW) maxW = b.w;
    if (b.h > maxH) maxH = b.h;
  }

  // ONE shared scale factor across ALL frames so the boss never grows/shrinks on attack!
  const padX = 6;
  const padY = 6;
  const scale = Math.min((cellW - padX * 2) / maxW, (cellH - padY * 2) / maxH);
  console.log(`${out}: uniform scale=${scale.toFixed(4)} maxSrc=(${maxW}x${maxH})`);

  const sheetData = new Uint8Array(cellW * frames * cellH * 4);
  for (let i = 0; i < frames; i++) {
    const b = bounds[i];
    const dw = Math.max(1, Math.round(b.w * scale));
    const dh = Math.max(1, Math.round(b.h * scale));
    const ox = i * cellW + Math.round((cellW - dw) / 2);
    const oy = align === 'center' ? Math.round((cellH - dh) / 2) : Math.round((feetY ?? cellH - 4) - dh);

    for (let y = 0; y < dh; y++) {
      const sy = Math.min(keyed.height - 1, b.minY + Math.floor(y / scale));
      for (let x = 0; x < dw; x++) {
        const sx = Math.min(keyed.width - 1, b.minX + Math.floor(x / scale));
        const sIdx = (sy * keyed.width + sx) * 4;
        const a = keyed.data[sIdx + 3];
        if (a < 128) continue;
        const dx = ox + x;
        const dy = oy + y;
        if (dx < i * cellW || dx >= (i + 1) * cellW || dy < 0 || dy >= cellH) continue;
        const dIdx = (dy * cellW * frames + dx) * 4;
        sheetData[dIdx] = keyed.data[sIdx];
        sheetData[dIdx + 1] = keyed.data[sIdx + 1];
        sheetData[dIdx + 2] = keyed.data[sIdx + 2];
        sheetData[dIdx + 3] = 255;
      }
    }
  }
  savePng(out, cellW * frames, cellH, sheetData);
}

processUniform({
  src: 'vexara_glacial_archon_spritesheet_1798676642117.jpg',
  out: 'boss_vexara_sheet.png',
  frames: 4,
  cellW: 148,
  cellH: 136,
  align: 'center',
  aggressiveInner: true
});

processUniform({
  src: 'infernal_behemoth_spritesheet_1798676645357.jpg',
  out: 'boss_infernal_behemoth_sheet.png',
  frames: 4,
  cellW: 160,
  cellH: 136,
  feetY: 132,
  aggressiveInner: true
});

processUniform({
  src: 'grave_keeper_spritesheet_1798676654033.jpg',
  out: 'boss_grave_keeper_sheet.png',
  frames: 4,
  cellW: 128,
  cellH: 124,
  align: 'center',
  aggressiveInner: true
});

processUniform({
  src: 'raven_lord_spritesheet_1798676643269.jpg',
  out: 'boss_raven_lord_sheet.png',
  frames: 4,
  cellW: 168,
  cellH: 138,
  feetY: 134,
  aggressiveInner: false // preserve deep plum/violet inner robes
});
