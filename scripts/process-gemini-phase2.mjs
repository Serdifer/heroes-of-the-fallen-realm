import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
// Raw generator output is not versioned; point HOTFR_RAW_DIR at it to re-run this script.
const RAW_DIR = process.env.HOTFR_RAW_DIR ?? path.join(ROOT, 'scripts/raw');

const SRC_DIR = path.join(RAW_DIR, 'scratch/uploaded_sprites_phase2');
const OUT_DIR = path.join(ROOT, 'public/assets');
const BACKUP_HERO_6F = path.join(ROOT, 'scripts/backup_heroes_6f');

function loadImage(fullPath) {
  const buf = fs.readFileSync(fullPath);
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
  }
  const jpg = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
  return { width: jpg.width, height: jpg.height, data: new Uint8Array(jpg.data) };
}

function loadSrc(filename) {
  return loadImage(path.join(SRC_DIR, filename));
}

function savePng(filename, width, height, data) {
  const png = new PNG({ width, height });
  png.data.set(data);
  fs.writeFileSync(path.join(OUT_DIR, filename), PNG.sync.write(png));
  console.log(`  saved ${filename} (${width}x${height})`);
}

function isMagenta(r, g, b) {
  return r > 155 && b > 135 && g < 125 && r - g > 55 && b - g > 40;
}

function chromaKeyEdgeFlood(img, { clearInteriorMagenta = true, strictInterior = false } = {}) {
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

  if (clearInteriorMagenta) {
    const rMin = strictInterior ? 232 : 215;
    const bMin = strictInterior ? 218 : 200;
    const gMax = strictInterior ? 48 : 70;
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

  let segs = findSpans(colOcc, 4, 18);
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

function findFlatTopRow(img, b, minRatio = 0.72) {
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
      const outIdx = ((dy + ty) * dstW + (dx + tx)) * 4;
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

function saveSegFit(keyed, seg, outName, tw, th, { alignBottom = false, pad = 2, stretch = false, alphaCutoff = 0.4 } = {}) {
  const b = getBounds(keyed, seg[0], 0, seg[1], keyed.height - 1);
  const out = { width: tw, height: th, data: new Uint8Array(tw * th * 4) };
  if (stretch) {
    blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, out, 0, 0, tw, th, { alphaCutoff });
  } else {
    const scale = Math.min((tw - pad * 2) / b.w, (th - pad * 2) / b.h);
    const dw = Math.max(1, Math.round(b.w * scale));
    const dh = Math.max(1, Math.round(b.h * scale));
    const dx = Math.round((tw - dw) / 2);
    const dy = alignBottom ? th - dh : Math.round((th - dh) / 2);
    blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, out, dx, dy, dw, dh, { alphaCutoff });
  }
  savePng(outName, tw, th, out.data);
}

function saveSegSheet(keyed, segs, outName, cellW, cellH, opts = {}) {
  const { alignBottom = false, leftAlign = false, feetY = cellH - 2, padX = 2, padY = 2, alphaCutoff = 0.4, alsoSingleFrame = null } = opts;
  const boxes = segs.map(([sx, ex]) => getBounds(keyed, sx, 0, ex, keyed.height - 1));
  const maxW = Math.max(...boxes.map((b) => b.w));
  const maxH = Math.max(...boxes.map((b) => b.h));
  const scale = Math.min((cellW - padX * 2) / maxW, (alignBottom ? feetY - padY : cellH - padY * 2) / maxH);

  const sheetW = cellW * segs.length;
  const out = { width: sheetW, height: cellH, data: new Uint8Array(sheetW * cellH * 4) };

  for (let i = 0; i < segs.length; i++) {
    const b = boxes[i];
    const dw = Math.max(1, Math.round(b.w * scale));
    const dh = Math.max(1, Math.round(b.h * scale));
    const dx = i * cellW + (leftAlign ? padX : Math.round((cellW - dw) / 2));
    const dy = alignBottom ? feetY - dh : Math.round((cellH - dh) / 2);
    blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, out, dx, dy, dw, dh, { alphaCutoff });

    if (alsoSingleFrame && alsoSingleFrame.index === i) {
      const sOut = { width: cellW, height: cellH, data: new Uint8Array(cellW * cellH * 4) };
      const sdx = leftAlign ? padX : Math.round((cellW - dw) / 2);
      blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, sOut, sdx, dy, dw, dh, { alphaCutoff });
      savePng(alsoSingleFrame.outName, cellW, cellH, sOut.data);
    }
  }
  savePng(outName, sheetW, cellH, out.data);
}

function processBiomeProps(filename, prefix, portalName) {
  const raw = loadSrc(filename);
  const keyed = chromaKeyEdgeFlood(raw, { clearInteriorMagenta: true, strictInterior: filename.includes('act6') });
  const segs = findHorizontalSegments(keyed, 5, 6);
  if (segs.length !== 5) throw new Error(`${filename}: expected 5 props, got ${segs.length}`);

  // Bridge (280x105) with flat walkable top aligned to y = 8
  const bb = getBounds(keyed, segs[0][0], 0, segs[0][1], keyed.height - 1);
  const bTop = findFlatTopRow(keyed, bb, 0.72);
  const bridgeOut = { width: 280, height: 105, data: new Uint8Array(280 * 105 * 4) };
  blitBoxCrisp(keyed, bb.minX, bTop, bb.w, bb.maxY - bTop + 1, bridgeOut, 0, 8, 280, 97, { alphaCutoff: 0.35 });
  if (bTop > bb.minY) {
    const lipH = Math.min(8, Math.max(1, Math.round(((bTop - bb.minY) / (bb.maxY - bTop + 1)) * 97)));
    blitBoxCrisp(keyed, bb.minX, bb.minY, bb.w, bTop - bb.minY, bridgeOut, 0, 8 - lipH, 280, lipH, { alphaCutoff: 0.35 });
  }
  savePng(`${prefix}_bridge_arch.png`, 280, 105, bridgeOut.data);

  saveSegFit(keyed, segs[1], `${prefix}_pillar_col.png`, 28, 160, { stretch: true, alphaCutoff: 0.35 });
  saveSegFit(keyed, segs[2], `${prefix}_shrine.png`, 40, 68, { alignBottom: true, pad: 2 });
  saveSegFit(keyed, segs[3], portalName, 84, 104, { alignBottom: true, pad: 2 });
  saveSegFit(keyed, segs[4], `${prefix}_crystal_sm.png`, 14, 26, { pad: 1 });
}

function extendHeroSheetTo10Frames(sheetName, poseFilename, { strictInterior = false, airborneIdx = -1 } = {}) {
  fs.mkdirSync(BACKUP_HERO_6F, { recursive: true });
  const backupPath = path.join(BACKUP_HERO_6F, sheetName);
  const livePath = path.join(OUT_DIR, sheetName);
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(livePath, backupPath);
  }
  const base = loadImage(backupPath); // 696x118 (6 frames)
  const cellW = 116;
  const cellH = 118;
  const feetY = 115;

  // Measure Frame 0 idle height for consistent proportions
  const f0 = getBounds(base, 0, 0, cellW - 1, cellH - 1);
  const outW = cellW * 10; // 1160x118
  const out = { width: outW, height: cellH, data: new Uint8Array(outW * cellH * 4) };
  for (let y = 0; y < cellH; y++) {
    for (let x = 0; x < cellW * 6; x++) {
      const sp = (y * base.width + x) * 4;
      const dp = (y * outW + x) * 4;
      out.data[dp] = base.data[sp];
      out.data[dp + 1] = base.data[sp + 1];
      out.data[dp + 2] = base.data[sp + 2];
      out.data[dp + 3] = base.data[sp + 3];
    }
  }

  const raw = loadSrc(poseFilename);
  const keyed = chromaKeyEdgeFlood(raw, { clearInteriorMagenta: true, strictInterior });
  const segs = findHorizontalSegments(keyed, 4, 8);
  if (segs.length !== 4) throw new Error(`${poseFilename}: expected 4 poses, got ${segs.length}`);

  const boxes = segs.map(([sx, ex]) => getBounds(keyed, sx, 0, ex, keyed.height - 1));
  const maxW = Math.max(...boxes.map((b) => b.w));
  const maxH = Math.max(...boxes.map((b) => b.h));
  const scale = Math.min(110 / maxW, 108 / maxH, (f0.h * 1.12) / Math.max(1, boxes[0].h));

  for (let i = 0; i < 4; i++) {
    const b = boxes[i];
    const dw = Math.max(1, Math.round(b.w * scale));
    const dh = Math.max(1, Math.round(b.h * scale));
    const dx = (6 + i) * cellW + Math.round((cellW - dw) / 2);
    const dy = i === airborneIdx ? Math.round((cellH - 12 - dh) / 2) + 4 : feetY - dh;
    blitBoxCrisp(keyed, b.minX, b.minY, b.w, b.h, out, dx, dy, dw, dh);
  }
  savePng(sheetName, outW, cellH, out.data);
}

console.log('Processing Phase 2 Gemini 18-sheet pack...');

// 01: World Landmark Props
{
  const k = chromaKeyEdgeFlood(loadSrc('01_world_landmark_props_pack.png'));
  const s = findHorizontalSegments(k, 4, 6);
  saveSegFit(k, s[0], 'prop_banner.png', 40, 72, { alignBottom: true, pad: 1 });
  saveSegFit(k, s[1], 'prop_brazier.png', 40, 52, { alignBottom: true, pad: 1 });
  saveSegFit(k, s[2], 'prop_obelisk.png', 38, 86, { alignBottom: true, pad: 1 });
  saveSegFit(k, s[3], 'env_spikes.png', 64, 24, { stretch: true, alphaCutoff: 0.35 });
}

// 02: Brazier Flame (4f) & Health Potion
{
  const k = chromaKeyEdgeFlood(loadSrc('02_brazier_flame_health_potion_pack.png'));
  const s = findHorizontalSegments(k, 5, 6);
  saveSegSheet(k, s.slice(0, 4), 'fx_brazier_flame_sheet.png', 28, 36, { alignBottom: true, feetY: 34, padX: 2, padY: 2 });
  saveSegFit(k, s[4], 'item_hp_potion.png', 24, 28, { pad: 1 });
}

// 03: Frost Sorceress Cone of Cold (4f)
{
  const k = chromaKeyEdgeFlood(loadSrc('03_frost_sorceress_cone_of_cold.png'));
  const s = findHorizontalSegments(k, 4, 6);
  saveSegSheet(k, s, 'fx_cone_cold_sheet.png', 140, 104, { leftAlign: true, padX: 4, padY: 4, alsoSingleFrame: { index: 2, outName: 'fx_cone_cold.png' } });
}

// 04: Frost Sorceress Ring of Frost (4f, ignore thin ground line)
{
  const k = chromaKeyEdgeFlood(loadSrc('04_frost_sorceress_ring_of_frost.png'));
  const s = findHorizontalSegments(k, 4, 10);
  saveSegSheet(k, s, 'fx_ring_frost_sheet.png', 128, 92, { alignBottom: true, feetY: 90, padX: 3, padY: 3 });
}

// 05: Frost Sorceress Ice Projectiles
{
  const k = chromaKeyEdgeFlood(loadSrc('05_frost_sorceress_ice_projectiles_pack.png'));
  const s = findHorizontalSegments(k, 3, 6);
  saveSegFit(k, s[0], 'fx_frost_bolt.png', 34, 18, { pad: 1 });
  saveSegFit(k, s[1], 'fx_frost_lance.png', 56, 20, { pad: 1 });
  saveSegFit(k, s[2], 'fx_blizzard_shard.png', 20, 40, { pad: 1 });
}

// 06: Shadow Hunter Sweeping Strike Smear (4f)
{
  const k = chromaKeyEdgeFlood(loadSrc('06_shadow_hunter_sweeping_strike_smear.png'));
  const s = findHorizontalSegments(k, 4, 6);
  saveSegSheet(k, s, 'fx_sweep_smear_sheet.png', 132, 68, { padX: 3, padY: 3, alsoSingleFrame: { index: 1, outName: 'fx_sweep_smear.png' } });
}

// 07: Shadow Hunter Evasion Aura (4f) + Reticle + Hunt Icon
{
  const k = chromaKeyEdgeFlood(loadSrc('07_shadow_hunter_evasion_aura_reticle_icon.png'), { clearInteriorMagenta: true, strictInterior: true });
  const s = findHorizontalSegments(k, 6, 6);
  saveSegSheet(k, s.slice(0, 4), 'fx_evasion_ring_sheet.png', 80, 80, { padX: 3, padY: 3, alsoSingleFrame: { index: 0, outName: 'fx_evasion_ring.png' } });
  saveSegFit(k, s[4], 'fx_hunt_reticle.png', 48, 48, { pad: 2 });
  // Icon 34x34 opaque
  const ib = getBounds(k, s[5][0], 0, s[5][1], k.height - 1);
  const iOut = { width: 34, height: 34, data: new Uint8Array(34 * 34 * 4) };
  blitBoxCrisp(k, ib.minX, ib.minY, ib.w, ib.h, iOut, 0, 0, 34, 34, { opaqueMode: true });
  for (let i = 0; i < 34 * 34; i++) {
    const p = i * 4;
    if (iOut.data[p + 3] === 0) {
      iOut.data[p] = 16;
      iOut.data[p + 1] = 20;
      iOut.data[p + 2] = 28;
      iOut.data[p + 3] = 255;
    }
  }
  savePng('icon_hunt.png', 34, 34, iOut.data);
}

// 08: Stone Guardian Hammer Cleave (4f) + Ground Fissure
{
  const k = chromaKeyEdgeFlood(loadSrc('08_stone_guardian_warhammer_cleave_fissure.png'));
  const s = findHorizontalSegments(k, 5, 6);
  saveSegSheet(k, s.slice(0, 4), 'fx_hammer_arc_sheet.png', 96, 104, { padX: 3, padY: 3, alsoSingleFrame: { index: 2, outName: 'fx_hammer_arc.png' } });
  saveSegFit(k, s[4], 'fx_ground_crack.png', 104, 32, { pad: 2 });
}

// 09: Universal Combat Shockwave Ring (4f)
{
  const k = chromaKeyEdgeFlood(loadSrc('09_universal_combat_shockwave_ring.png'));
  const s = findHorizontalSegments(k, 4, 6);
  saveSegSheet(k, s, 'fx_shockwave_sheet.png', 112, 48, { padX: 3, padY: 3, alsoSingleFrame: { index: 2, outName: 'fx_shockwave.png' } });
}

// 10: Demon Archer & Tactical Ranger Projectiles Pack
{
  const k = chromaKeyEdgeFlood(loadSrc('10_demon_archer_tactical_ranger_projectiles_pack.png'), { clearInteriorMagenta: true, strictInterior: true });
  const s = findHorizontalSegments(k, 6, 6);
  saveSegFit(k, s[0], 'fx_violet_bolt.png', 34, 14, { pad: 1 });
  saveSegFit(k, s[1], 'fx_hungering_arrow.png', 52, 20, { pad: 1 });
  saveSegFit(k, s[2], 'fx_caltrop.png', 24, 24, { pad: 1 });
  saveSegFit(k, s[3], 'fx_plasma_round.png', 36, 16, { pad: 1 });
  saveSegFit(k, s[4], 'fx_pepper_round.png', 42, 22, { pad: 1 });
  saveSegFit(k, s[5], 'fx_penetrating_round.png', 60, 18, { pad: 1 });
}

// 11: Enemy & Behemoth Hazard FX Pack
{
  const k = chromaKeyEdgeFlood(loadSrc('11_enemy_behemoth_hazard_fx_pack.png'));
  const s = findHorizontalSegments(k, 5, 6);
  saveSegFit(k, s[0], 'fx_wisp_bolt.png', 36, 22, { pad: 1 });
  saveSegFit(k, s[1], 'fx_fireball.png', 42, 24, { pad: 1 });
  saveSegFit(k, s[2], 'fx_icicle.png', 22, 46, { pad: 1 });
  saveSegFit(k, s[3], 'fx_mortar_orb.png', 36, 36, { pad: 1 });
  saveSegFit(k, s[4], 'fx_lava_pool.png', 84, 28, { alignBottom: true, pad: 1 });
}

// 12: Grave Keeper & Raven Lord Boss FX Pack
{
  const k = chromaKeyEdgeFlood(loadSrc('12_grave_keeper_raven_lord_boss_fx_pack.png'), { clearInteriorMagenta: true, strictInterior: true });
  const s = findHorizontalSegments(k, 6, 6);
  saveSegFit(k, s[0], 'fx_grave_spike.png', 52, 64, { alignBottom: true, pad: 1 });
  saveSegFit(k, s[1], 'fx_reaping_wave.png', 56, 96, { pad: 2 });
  saveSegFit(k, s[2], 'fx_curse_pillar.png', 48, 196, { alignBottom: true, pad: 1 });
  saveSegFit(k, s[3], 'fx_tribute_rune.png', 76, 30, { pad: 1 });
  saveSegFit(k, s[4], 'fx_feather_hazard.png', 64, 46, { alignBottom: true, pad: 1 });
  saveSegFit(k, s[5], 'fx_shadow_raven.png', 56, 44, { pad: 2 });
}

// 13-14: Act V & Act VI Architecture Props
processBiomeProps('13_act5_haunted_crypt_architecture_props.png', 'l5', 'env_portal_l5.png');
processBiomeProps('14_act6_cursed_spire_architecture_props.png', 'l6', 'env_portal_l6.png');

// 15-18: Extend Heroes 2-5 from 6-frame to 10-frame ability pose sheets!
extendHeroSheetTo10Frames('frost_sorceress_sheet.png', '15_frost_sorceress_ability_poses.png');
extendHeroSheetTo10Frames('stone_guardian_sheet.png', '16_stone_guardian_ability_poses.png', { airborneIdx: 2 });
extendHeroSheetTo10Frames('demon_archer_sheet.png', '17_demon_archer_ability_poses.png', { strictInterior: true, airborneIdx: 2 });
extendHeroSheetTo10Frames('tactical_ranger_sheet.png', '18_tactical_ranger_ability_poses.png');

console.log('Phase 2 complete! All 50+ PNG assets written to public/assets/.');
