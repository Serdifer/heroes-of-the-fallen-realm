import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
// Raw generator output is not versioned; point HOTFR_RAW_DIR at it to re-run this script.
const RAW_DIR = process.env.HOTFR_RAW_DIR ?? path.join(ROOT, 'scripts/raw');

const SRC_DIR = path.join(RAW_DIR, 'scratch/uploaded_sprites');
const OUT_DIR = path.join(ROOT, 'public/assets');

function loadImage(filename) {
  const full = path.join(SRC_DIR, filename);
  const buf = fs.readFileSync(full);
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
  }
  const jpg = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
  return { width: jpg.width, height: jpg.height, data: new Uint8Array(jpg.data) };
}

function savePng(filename, width, height, data) {
  const png = new PNG({ width, height });
  png.data.set(data);
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, PNG.sync.write(png));
  console.log(`  saved ${filename} (${width}x${height})`);
}

function isMagenta(r, g, b, strict = false) {
  if (strict) {
    return r > 180 && b > 165 && g < 95 && r - g > 85 && b - g > 65;
  }
  return r > 155 && b > 135 && g < 125 && r - g > 55 && b - g > 40;
}

function chromaKeyEdgeFlood(img, { clearInteriorMagenta = true, strictInterior = false } = {}) {
  const { width: w, height: h, data } = img;
  const mask = new Uint8Array(w * h); // 1 = transparent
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

  if (clearInteriorMagenta) {
    const rMin = strictInterior ? 230 : 215;
    const bMin = strictInterior ? 215 : 200;
    const gMax = strictInterior ? 50 : 70;
    for (let i = 0; i < w * h; i++) {
      if (mask[i]) continue;
      const p = i * 4;
      if (data[p] > rMin && data[p + 2] > bMin && data[p + 1] < gMax) {
        mask[i] = 1;
      }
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

function findSpans(occ, minGap = 4, minWidth = 20) {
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

  // Merge tiny gaps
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

function findHorizontalSegments(img, expectedCount) {
  const { width: w, height: h, data } = img;
  const colOcc = new Int32Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) colOcc[x]++;
    }
  }

  let segs = findSpans(colOcc, 4, 24);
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

function getBounds(img, x0 = 0, y0 = 0, x1 = img.width - 1, y1 = img.height - 1) {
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
  if (maxX < minX) return { minX: x0, minY: y0, maxX: x0, maxY: y0, w: 1, h: 1 };
  return { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Alpha-snapped, outline-preserving box downscaler for crisp 16-bit pixel art.
 */
function blitBoxCrisp(src, sx, sy, sw, sh, dst, dx, dy, dw, dh, { opaqueMode = false, alphaCutoff = 0.42 } = {}) {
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
      let opCount = 0, totCount = 0;
      let darkCount = 0;

      for (let py = yStart; py < yEnd; py++) {
        for (let px = xStart; px < xEnd; px++) {
          totCount++;
          const p = (py * srcW + px) * 4;
          const a = srcD[p + 3];
          if (a > 128) {
            opCount++;
            const r = srcD[p], g = srcD[p + 1], b = srcD[p + 2];
            rSum += r;
            gSum += g;
            bSum += b;
            if (r + g + b < 90) darkCount++;
          }
        }
      }

      const outIdx = ((dy + ty) * dstW + (dx + tx)) * 4;
      if (dy + ty < 0 || dy + ty >= dst.height || dx + tx < 0 || dx + tx >= dstW) continue;

      if (opaqueMode) {
        if (opCount > 0) {
          dstD[outIdx] = Math.round(rSum / opCount);
          dstD[outIdx + 1] = Math.round(gSum / opCount);
          dstD[outIdx + 2] = Math.round(bSum / opCount);
          dstD[outIdx + 3] = 255;
        }
        continue;
      }

      if (totCount === 0 || opCount / totCount < alphaCutoff) continue;

      let r = Math.round(rSum / opCount);
      let g = Math.round(gSum / opCount);
      let b = Math.round(bSum / opCount);

      // Preserve crisp dark pixel outlines when downscaling high-res sheets
      if (darkCount > 0 && darkCount / opCount >= 0.3) {
        r = Math.round(r * 0.52);
        g = Math.round(g * 0.52);
        b = Math.round(b * 0.52);
      }

      dstD[outIdx] = r;
      dstD[outIdx + 1] = g;
      dstD[outIdx + 2] = b;
      dstD[outIdx + 3] = 255;
    }
  }
}

function processHorizontalSheet(filename, outName, frameCount, cellW, cellH, opts = {}) {
  const { alignBottom = false, feetY = cellH - 4, padX = 6, padY = 6, strictInterior = false } = opts;
  const raw = loadImage(filename);
  const keyed = chromaKeyEdgeFlood(raw, { clearInteriorMagenta: true, strictInterior });
  const segs = findHorizontalSegments(keyed, frameCount);

  if (segs.length !== frameCount) {
    throw new Error(`${filename}: expected ${frameCount} segments, got ${segs.length}`);
  }

  const boxes = segs.map(([sx, ex]) => getBounds(keyed, sx, 0, ex, keyed.height - 1));
  const maxW = Math.max(...boxes.map((b) => b.w));
  const maxH = Math.max(...boxes.map((b) => b.h));

  const availW = cellW - padX * 2;
  const availH = alignBottom ? feetY - padY : cellH - padY * 2;
  const scale = Math.min(availW / maxW, availH / maxH);

  const sheetW = cellW * frameCount;
  const sheetH = cellH;
  const out = { width: sheetW, height: sheetH, data: new Uint8Array(sheetW * sheetH * 4) };

  for (let i = 0; i < frameCount; i++) {
    const b = boxes[i];
    const dw = Math.max(1, Math.round(b.w * scale));
    const dh = Math.max(1, Math.round(b.h * scale));
    const dx = i * cellW + Math.round((cellW - dw) / 2);
    const dy = alignBottom ? feetY - dh : Math.round((cellH - dh) / 2);
    blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, out, dx, dy, dw, dh);
  }

  savePng(outName, sheetW, sheetH, out.data);
}

function processSingleSprite(filename, outName, targetW, targetH, pad = 2) {
  const raw = loadImage(filename);
  const keyed = chromaKeyEdgeFlood(raw, { clearInteriorMagenta: true });
  const b = getBounds(keyed);
  const scale = Math.min((targetW - pad * 2) / b.w, (targetH - pad * 2) / b.h);
  const dw = Math.max(1, Math.round(b.w * scale));
  const dh = Math.max(1, Math.round(b.h * scale));
  const dx = Math.round((targetW - dw) / 2);
  const dy = Math.round((targetH - dh) / 2);
  const out = { width: targetW, height: targetH, data: new Uint8Array(targetW * targetH * 4) };
  blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, out, dx, dy, dw, dh);
  savePng(outName, targetW, targetH, out.data);
}

function findFlatTopRow(img, b, minRatio = 0.78) {
  const { width: w, data } = img;
  const needed = Math.floor(b.w * minRatio);
  for (let y = b.minY; y <= b.maxY; y++) {
    let op = 0;
    for (let x = b.minX; x <= b.maxX; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) op++;
    }
    if (op >= needed) return y;
  }
  return b.minY;
}

function processWallAndLedge(filename, wallOut, ledgeOut) {
  const raw = loadImage(filename);
  const keyed = chromaKeyEdgeFlood(raw, { clearInteriorMagenta: true });
  const segs = findHorizontalSegments(keyed, 2);
  if (segs.length !== 2) throw new Error(`${filename}: expected 2 segments (wall + ledge), got ${segs.length}`);

  // Left: Wall block -> 128x72, walkable top aligned to y = 16
  const wb = getBounds(keyed, segs[0][0], 0, segs[0][1], keyed.height - 1);
  const wTopRow = findFlatTopRow(keyed, wb, 0.76);
  const wallOutImg = { width: 128, height: 72, data: new Uint8Array(128 * 72 * 4) };
  const wBodyH = wb.maxY - wTopRow + 1;
  const wMossH = Math.max(0, wTopRow - wb.minY);
  const wScaledMossH = Math.min(16, Math.round((wMossH / wBodyH) * 56));
  if (wMossH > 0 && wScaledMossH > 0) {
    blitBoxCrisp(keyed, wb.minX, wb.minY, wb.w, wMossH, wallOutImg, 0, 16 - wScaledMossH, 128, wScaledMossH, { alphaCutoff: 0.35 });
  }
  blitBoxCrisp(keyed, wb.minX, wTopRow, wb.w, wBodyH, wallOutImg, 0, 16, 128, 56, { alphaCutoff: 0.35 });
  savePng(wallOut, 128, 72, wallOutImg.data);

  // Right: Ledge balcony -> 112x46, walkable top aligned to y = 8
  const lb = getBounds(keyed, segs[1][0], 0, segs[1][1], keyed.height - 1);
  const lTopRow = findFlatTopRow(keyed, lb, 0.76);
  const ledgeOutImg = { width: 112, height: 46, data: new Uint8Array(112 * 46 * 4) };
  const lBodyH = lb.maxY - lTopRow + 1;
  const lMossH = Math.max(0, lTopRow - lb.minY);
  const lScaledMossH = Math.min(8, Math.round((lMossH / lBodyH) * 38));
  if (lMossH > 0 && lScaledMossH > 0) {
    blitBoxCrisp(keyed, lb.minX, lb.minY, lb.w, lMossH, ledgeOutImg, 0, 8 - lScaledMossH, 112, lScaledMossH, { alphaCutoff: 0.35 });
  }
  blitBoxCrisp(keyed, lb.minX, lTopRow, lb.w, lBodyH, ledgeOutImg, 0, 8, 112, 38, { alphaCutoff: 0.35 });
  savePng(ledgeOut, 112, 46, ledgeOutImg.data);
}

function processIconGrid(filename, namesByRowAndCol) {
  const raw = loadImage(filename);
  const keyed = chromaKeyEdgeFlood(raw, { clearInteriorMagenta: false });
  const { width: w, height: h, data } = keyed;

  // Detect 2 horizontal rows using non-magenta row occupancy
  const rowOcc = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    let cnt = 0;
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) cnt++;
    }
    rowOcc[y] = cnt > Math.floor(w * 0.12) ? cnt : 0;
  }
  const rows = findSpans(rowOcc, 4, 40);
  if (rows.length !== 2) throw new Error(`${filename}: expected 2 icon rows, got ${rows.length}`);

  for (let r = 0; r < 2; r++) {
    const [ry0, ry1] = rows[r];
    const colOcc = new Int32Array(w);
    for (let x = 0; x < w; x++) {
      let cnt = 0;
      for (let y = ry0; y <= ry1; y++) {
        if (data[(y * w + x) * 4 + 3] > 128) cnt++;
      }
      colOcc[x] = cnt > 20 ? cnt : 0;
    }
    const cols = findSpans(colOcc, 4, 40);
    if (cols.length !== 6) throw new Error(`${filename} row ${r}: expected 6 icons, got ${cols.length}`);

    for (let c = 0; c < 6; c++) {
      const [cx0, cx1] = cols[c];
      const b = getBounds(keyed, cx0, ry0, cx1, ry1);
      const out = { width: 34, height: 34, data: new Uint8Array(34 * 34 * 4) };
      blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, out, 0, 0, 34, 34, { opaqueMode: true });
      // Ensure zero residual transparency on icon corners (fill with frame dark iron)
      for (let i = 0; i < 34 * 34; i++) {
        const p = i * 4;
        if (out.data[p + 3] === 0) {
          out.data[p] = 16;
          out.data[p + 1] = 20;
          out.data[p + 2] = 28;
          out.data[p + 3] = 255;
        }
      }
      savePng(namesByRowAndCol[r][c], 34, 34, out.data);
    }
  }
}

console.log('Processing Gemini 14-asset pixel art pack...');

// 1-4: 4 New Enemy Archetype 4-frame sheets
processHorizontalSheet('01_glacial_goliath.png', 'enemy_glacial_goliath_sheet.png', 4, 116, 104, { alignBottom: true, feetY: 100, padX: 6, padY: 6 });
processHorizontalSheet('02_void_lancer.png', 'enemy_void_lancer_sheet.png', 4, 112, 88, { alignBottom: true, feetY: 84, padX: 4, padY: 6, strictInterior: true });
processHorizontalSheet('03_cryo_seer.png', 'enemy_cryo_seer_sheet.png', 4, 96, 92, { alignBottom: false, padX: 4, padY: 5 });
processHorizontalSheet('04_ember_pyromancer.png', 'enemy_ember_pyro_sheet.png', 4, 96, 92, { alignBottom: false, padX: 4, padY: 5 });

// 5-10: Hero Signature Ability FX & Summon Sheets
processHorizontalSheet('05_water_elemental_summon.png', 'fx_water_elem_sheet.png', 4, 72, 80, { alignBottom: false, padX: 4, padY: 4 });
processSingleSprite('06_hyperion_battlecruiser.png', 'fx_hyperion_ship.png', 216, 84, 3);
processHorizontalSheet('07_banshee_raider_gunship.png', 'fx_banshee_sheet.png', 4, 76, 48, { alignBottom: false, padX: 3, padY: 3 });
processHorizontalSheet('08_shadow_beast_dive.png', 'fx_shadow_beast_sheet.png', 4, 88, 68, { alignBottom: false, padX: 4, padY: 4, strictInterior: true });
processSingleSprite('09_enchanted_storm_warhammer.png', 'fx_storm_hammer.png', 42, 42, 2);
processHorizontalSheet('10_haymaker_energy_fist.png', 'fx_haymaker_fist_sheet.png', 4, 96, 72, { alignBottom: false, padX: 4, padY: 4 });

// 11-12: Act V & Act VI Biome Walls & Balcony Ledges
processWallAndLedge('11_act5_haunted_crypt_wall_ledge.png', 'l5_stone_wall.png', 'l5_stone_ledge.png');
processWallAndLedge('12_act6_cursed_spire_wall_ledge.png', 'l6_stone_wall.png', 'l6_stone_ledge.png');

// 13-14: 24 Hero Ability Icons (34x34)
processIconGrid('13_hero_ability_icons_batch1_frost_stone.png', [
  ['icon_frost_q.png', 'icon_frost_w.png', 'icon_frost_e.png', 'icon_stone_q.png', 'icon_stone_w.png', 'icon_stone_e.png'],
  ['icon_frost_r.png', 'icon_frost_r2.png', 'icon_frost_shift.png', 'icon_stone_r.png', 'icon_stone_r2.png', 'icon_stone_shift.png']
]);
processIconGrid('14_hero_ability_icons_batch2_demon_ranger.png', [
  ['icon_archer_q.png', 'icon_archer_w.png', 'icon_archer_e.png', 'icon_ranger_q.png', 'icon_ranger_w.png', 'icon_ranger_e.png'],
  ['icon_archer_r.png', 'icon_archer_r2.png', 'icon_archer_shift.png', 'icon_ranger_r.png', 'icon_ranger_r2.png', 'icon_ranger_shift.png']
]);

console.log('Done! All 38 PNG assets written to public/assets/.');
