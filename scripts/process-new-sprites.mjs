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
  if (!fs.existsSync(full)) return null;
  const buf = fs.readFileSync(full);
  return jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
}

function savePng(filename, width, height, data) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  fs.writeFileSync(path.join(OUT_DIR, filename), PNG.sync.write(png));
  console.log(`Saved ${filename} (${width}x${height})`);
}

function isStrongMagenta(r, g, b) {
  // Strict pure chroma-key magenta (#FF00FF): never matches crimson scarves, dark violet cloaks, or orange flames!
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

  for (let pass = 0; pass < 2; pass++) {
    const alphaCopy = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) alphaCopy[i] = out[i * 4 + 3];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (alphaCopy[p] === 0) continue;
        const hasTransNeighbor =
          (x > 0 && alphaCopy[p - 1] === 0) ||
          (x < width - 1 && alphaCopy[p + 1] === 0) ||
          (y > 0 && alphaCopy[p - width] === 0) ||
          (y < height - 1 && alphaCopy[p + width] === 0);
        if (!hasTransNeighbor) continue;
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

function cropRegion(img, rx, ry, rw, rh) {
  const data = new Uint8Array(rw * rh * 4);
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const sx = rx + x;
      const sy = ry + y;
      if (sx < 0 || sy < 0 || sx >= img.width || sy >= img.height) continue;
      const si = (sy * img.width + sx) * 4;
      const di = (y * rw + x) * 4;
      data[di] = img.data[si];
      data[di + 1] = img.data[si + 1];
      data[di + 2] = img.data[si + 2];
      data[di + 3] = img.data[si + 3];
    }
  }
  return { width: rw, height: rh, data };
}

function trimTransparent(img) {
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
  if (maxX < minX || maxY < minY) return img;
  return cropRegion(img, minX, minY, maxX - minX + 1, maxY - minY + 1);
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
        if (darkCount >= opCount * 0.52) {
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

/**
 * Finds N vertical split boundaries using lowest opaque-pixel column density
 * around each expected divider (avoids clipping capes or sword tips!).
 */
function findSmartSplits(img, numFrames) {
  const { width, height, data } = img;
  const colDensity = new Int32Array(width);
  for (let x = 0; x < width; x++) {
    let count = 0;
    for (let y = 0; y < height; y++) {
      if (data[(y * width + x) * 4 + 3] > 20) count++;
    }
    colDensity[x] = count;
  }

  const splits = [0];
  const expected = width / numFrames;
  const searchRadius = Math.floor(expected * 0.34);
  for (let i = 1; i < numFrames; i++) {
    const center = Math.round(i * expected);
    const minX = Math.max(splits[i - 1] + 40, center - searchRadius);
    const maxX = Math.min(width - 40, center + searchRadius);

    // Prefer exact center of the widest zero-density gap inside the search window
    let bestX = center;
    let bestScore = Infinity;
    for (let x = minX; x <= maxX; x++) {
      const d = colDensity[x];
      const distPenalty = Math.abs(x - center) * 0.02;
      const score = d + distPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestX = x;
      }
    }
    // If we found an empty column, walk to the middle of the contiguous empty span
    if (colDensity[bestX] === 0) {
      let l = bestX;
      let r = bestX;
      while (l > minX && colDensity[l - 1] === 0) l--;
      while (r < maxX && colDensity[r + 1] === 0) r++;
      bestX = Math.floor((l + r) / 2);
    }
    splits.push(bestX);
  }
  splits.push(width);
  return splits;
}

function processSheetUniform(cfg) {
  const raw = loadJpg(cfg.src);
  if (!raw) {
    console.warn(`SKIP (missing): ${cfg.src}`);
    return null;
  }

  // Always clear strict pure-magenta pockets globally (safe for crimson/violet/orange!)
  const keyed = chromaKeyMagenta(raw, true);
  let trimmedFrames = [];

  if (cfg.useComponents) {
    // Connected-component clustering keeps wide overlapping swords attached to their owner!
    const { width, height, data } = keyed;
    const labels = new Int32Array(width * height).fill(-1);
    const comps = [];
    const stack = new Int32Array(width * height);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (labels[p] !== -1 || data[p * 4 + 3] <= 20) continue;
        const id = comps.length;
        let top = 0;
        stack[top++] = p;
        labels[p] = id;
        let minX = x, maxX = x, minY = y, maxY = y, area = 0, sumX = 0;
        while (top > 0) {
          const cur = stack[--top];
          const cx = cur % width;
          const cy = (cur - cx) / width;
          area++;
          sumX += cx;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          const nb = [
            cx > 0 ? cur - 1 : -1,
            cx < width - 1 ? cur + 1 : -1,
            cy > 0 ? cur - width : -1,
            cy < height - 1 ? cur + width : -1
          ];
          for (const np of nb) {
            if (np >= 0 && labels[np] === -1 && data[np * 4 + 3] > 20) {
              labels[np] = id;
              stack[top++] = np;
            }
          }
        }
        comps.push({ id, minX, maxX, minY, maxY, area, avgX: sumX / area });
      }
    }

    // Pick the N largest components as the frame anchors sorted left-to-right
    const anchors = comps
      .slice()
      .sort((a, b) => b.area - a.area)
      .slice(0, cfg.frames)
      .sort((a, b) => a.avgX - b.avgX);

    const bucketOf = new Int32Array(comps.length).fill(-1);
    for (let i = 0; i < comps.length; i++) {
      const c = comps[i];
      if (c.area < 40) continue; // drop tiny stray specks
      let best = 0;
      let bestDist = Infinity;
      for (let a = 0; a < anchors.length; a++) {
        // Assign by distance to anchor horizontal bounds (or center)
        const d = Math.abs(c.avgX - anchors[a].avgX);
        if (d < bestDist) {
          bestDist = d;
          best = a;
        }
      }
      // Manual override hook if a flaming sword floats slightly closer to neighbor's center
      const anchorIdx = cfg.compAssignOverride ? cfg.compAssignOverride(c, best, anchors) : best;
      bucketOf[i] = anchorIdx;
    }

    for (let f = 0; f < cfg.frames; f++) {
      let minX = width, maxX = -1, minY = height, maxY = -1;
      for (const c of comps) {
        if (bucketOf[c.id] !== f) continue;
        if (c.minX < minX) minX = c.minX;
        if (c.maxX > maxX) maxX = c.maxX;
        if (c.minY < minY) minY = c.minY;
        if (c.maxY > maxY) maxY = c.maxY;
      }
      if (maxX < minX) {
        trimmedFrames.push({ width: 1, height: 1, data: new Uint8Array(4) });
        continue;
      }
      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      const buf = new Uint8Array(w * h * 4);
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const p = y * width + x;
          const lbl = labels[p];
          if (lbl < 0 || bucketOf[lbl] !== f) continue;
          const si = p * 4;
          const di = ((y - minY) * w + (x - minX)) * 4;
          buf[di] = data[si];
          buf[di + 1] = data[si + 1];
          buf[di + 2] = data[si + 2];
          buf[di + 3] = 255;
        }
      }
      trimmedFrames.push({ width: w, height: h, data: buf });
    }
  } else {
    const splits = findSmartSplits(keyed, cfg.frames);
    for (let i = 0; i < cfg.frames; i++) {
      const x0 = splits[i];
      const x1 = splits[i + 1];
      const slice = cropRegion(keyed, x0, 0, x1 - x0, keyed.height);
      trimmedFrames.push(trimTransparent(slice));
    }
  }

  // CRITICAL ANTI-GROWTH: One single shared scale factor across ALL frames!
  const maxW = Math.max(...trimmedFrames.map((f) => f.width));
  const maxH = Math.max(...trimmedFrames.map((f) => f.height));
  const availW = cfg.cellW - 4;
  const availH = (cfg.feetY ?? cfg.cellH - 3) - 2;
  const sharedScale = Math.min(availW / maxW, availH / maxH);

  const sheetData = new Uint8Array(cfg.cellW * cfg.frames * cfg.cellH * 4);
  for (let i = 0; i < cfg.frames; i++) {
    const f = trimmedFrames[i];
    const nw = Math.max(1, Math.round(f.width * sharedScale));
    const nh = Math.max(1, Math.round(f.height * sharedScale));
    const scaled = resizeCrispArea(f, nw, nh);
    const ox = Math.floor((cfg.cellW - nw) / 2);
    const oy = cfg.align === 'center' ? Math.floor((cfg.cellH - nh) / 2) : cfg.feetY - nh + 1;

    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        const si = (y * nw + x) * 4;
        if (scaled.data[si + 3] === 0) continue;
        const dx = ox + x;
        const dy = oy + y;
        if (dx < 0 || dy < 0 || dx >= cfg.cellW || dy >= cfg.cellH) continue;
        const di = (dy * cfg.cellW * cfg.frames + (i * cfg.cellW + dx)) * 4;
        sheetData[di] = scaled.data[si];
        sheetData[di + 1] = scaled.data[si + 1];
        sheetData[di + 2] = scaled.data[si + 2];
        sheetData[di + 3] = 255;
      }
    }
  }

  savePng(cfg.out, cfg.cellW * cfg.frames, cfg.cellH, sheetData);
  return trimmedFrames[0];
}

function makePortrait(outFile, frame0, bgHex, rimHex) {
  if (!frame0) return;
  const size = 48;
  const cropH = Math.round(frame0.height * 0.52);
  const cropW = Math.min(frame0.width, Math.round(cropH * 1.15));
  const cx = Math.floor(frame0.width * 0.45);
  const rx = Math.max(0, Math.min(frame0.width - cropW, cx - Math.floor(cropW / 2)));
  const head = cropRegion(frame0, rx, 0, cropW, cropH);
  const scale = Math.min(42 / head.width, 42 / head.height);
  const nw = Math.max(1, Math.round(head.width * scale));
  const nh = Math.max(1, Math.round(head.height * scale));
  const scaled = resizeCrispArea(head, nw, nh);

  const parseHex = (h) => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16)
  ];
  const [br, bg, bb] = parseHex(bgHex);
  const [rr, rg, rb] = parseHex(rimHex);

  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const di = (y * size + x) * 4;
      const isBorder = x < 2 || y < 2 || x >= size - 2 || y >= size - 2;
      if (isBorder) {
        out[di] = rr;
        out[di + 1] = rg;
        out[di + 2] = rb;
      } else {
        out[di] = br;
        out[di + 1] = bg;
        out[di + 2] = bb;
      }
      out[di + 3] = 255;
    }
  }

  const ox = Math.floor((size - nw) / 2);
  const oy = size - 2 - nh;
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const si = (y * nw + x) * 4;
      if (scaled.data[si + 3] === 0) continue;
      const dx = ox + x;
      const dy = oy + y;
      if (dx < 2 || dy < 2 || dx >= size - 2 || dy >= size - 2) continue;
      const di = (dy * size + dx) * 4;
      out[di] = scaled.data[si];
      out[di + 1] = scaled.data[si + 1];
      out[di + 2] = scaled.data[si + 2];
      out[di + 3] = 255;
    }
  }

  savePng(outFile, size, size, out);
}

// WAVE A: 4 Playable Heroes (4 frames each, 116x118, FEET_Y = 115)
const fFrost = processSheetUniform({
  src: 'frost_sorceress_spritesheet_1798656798765.jpg',
  out: 'frost_sorceress_sheet.png',
  frames: 4,
  cellW: 116,
  cellH: 118,
  feetY: 115,
  aggressiveInner: true
});
makePortrait('hud_portrait_frost.png', fFrost, '#102442', '#70d6ff');

const fStone = processSheetUniform({
  src: 'stone_guardian_spritesheet_1798657331380.jpg',
  out: 'stone_guardian_sheet.png',
  frames: 4,
  cellW: 116,
  cellH: 118,
  feetY: 115,
  aggressiveInner: true
});
makePortrait('hud_portrait_stone.png', fStone, '#261e14', '#e8ba61');

const fArcher = processSheetUniform({
  src: 'demon_archer_spritesheet_1798657323450.jpg',
  out: 'demon_archer_sheet.png',
  frames: 4,
  cellW: 116,
  cellH: 118,
  feetY: 115,
  aggressiveInner: false // preserve crimson scarf!
});
makePortrait('hud_portrait_archer.png', fArcher, '#26121e', '#ff5470');

const fRanger = processSheetUniform({
  src: 'tactical_ranger_spritesheet_1798657333796.jpg',
  out: 'tactical_ranger_sheet.png',
  frames: 4,
  cellW: 116,
  cellH: 118,
  feetY: 115,
  aggressiveInner: true
});
makePortrait('hud_portrait_ranger.png', fRanger, '#142338', '#ff9933');

// WAVE B: 4 New Enemy Types (3 frames each)
processSheetUniform({
  src: 'enemy_assassin_spritesheet_v2_1798657383321.jpg',
  out: 'enemy_assassin_sheet.png',
  frames: 3,
  cellW: 88,
  cellH: 82,
  feetY: 79,
  aggressiveInner: false // preserve dark violet cloak
});

processSheetUniform({
  src: 'enemy_mage_spritesheet_1798657367175.jpg',
  out: 'enemy_mage_sheet.png',
  frames: 3,
  cellW: 88,
  cellH: 90,
  align: 'center',
  aggressiveInner: true
});

processSheetUniform({
  src: 'enemy_knight_v3_1798657489982.jpg',
  out: 'enemy_knight_sheet.png',
  frames: 3,
  cellW: 112,
  cellH: 100,
  feetY: 97,
  aggressiveInner: true
});

processSheetUniform({
  src: 'enemy_imp_spritesheet_1798657363011.jpg',
  out: 'enemy_imp_sheet.png',
  frames: 3,
  cellW: 80,
  cellH: 68,
  feetY: 65,
  aggressiveInner: true
});

// WAVE C: 2 Custom Bosses (3 frames each, 148x136, FEET_Y = 132)
processSheetUniform({
  src: 'boss_malakor_1798657521661.jpg',
  out: 'boss_malakor_sheet.png',
  frames: 3,
  cellW: 148,
  cellH: 136,
  feetY: 132,
  aggressiveInner: false // preserve crimson armor & runes
});

processSheetUniform({
  src: 'boss_ignis_spritesheet_1798657518063.jpg',
  out: 'boss_ignis_sheet.png',
  frames: 3,
  cellW: 148,
  cellH: 136,
  feetY: 132,
  useComponents: true
});
