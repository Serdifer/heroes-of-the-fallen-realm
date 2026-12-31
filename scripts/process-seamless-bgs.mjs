import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const ASSETS_DIR = 'C:\\Users\\david\\.gemini\\antigravity\\scratch\\heroes-of-the-fallen-realm\\public\\assets';
const BACKUP_DIR = 'C:\\Users\\david\\.gemini\\antigravity\\scratch\\heroes-of-the-fallen-realm\\scripts\\backup_bgs';

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function readBackup(name) {
  return PNG.sync.read(fs.readFileSync(path.join(BACKUP_DIR, name)));
}

function cropPng(src, x0, y0, w, h) {
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * src.width + (x0 + x)) * 4;
      const di = (y * w + x) * 4;
      out.data[di] = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = 255;
    }
  }
  return out;
}

function mirrorHorizontal(src) {
  const out = new PNG({ width: src.width, height: src.height });
  const w = src.width;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < w; x++) {
      const si = (y * w + (w - 1 - x)) * 4;
      const di = (y * w + x) * 4;
      out.data[di] = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = 255;
    }
  }
  return out;
}

/**
 * Replaces a circular moon region with a smooth vertical twilight sky gradient
 * (zero horizontal striping!).
 */
function removeMoon(src, cx, cy, rx, ry, sampleLeftX, sampleRightX) {
  const out = new PNG({ width: src.width, height: src.height });
  src.data.copy(out.data);

  const yMin = Math.max(0, Math.floor(cy - ry * 1.25));
  const yMax = Math.min(src.height - 1, Math.ceil(cy + ry * 1.25));
  const bandW = 24;

  const skyR = new Float32Array(src.height);
  const skyG = new Float32Array(src.height);
  const skyB = new Float32Array(src.height);
  for (let y = yMin; y <= yMax; y++) {
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (const base of [sampleLeftX, sampleRightX]) {
      for (let dx = -bandW; dx <= bandW; dx += 4) {
        const sx = Math.max(0, Math.min(src.width - 1, base + dx));
        const i = (y * src.width + sx) * 4;
        sr += src.data[i];
        sg += src.data[i + 1];
        sb += src.data[i + 2];
        cnt++;
      }
    }
    skyR[y] = sr / cnt;
    skyG[y] = sg / cnt;
    skyB[y] = sb / cnt;
  }

  const sR = new Float32Array(src.height);
  const sG = new Float32Array(src.height);
  const sB = new Float32Array(src.height);
  for (let y = yMin; y <= yMax; y++) {
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (let ky = Math.max(yMin, y - 10); ky <= Math.min(yMax, y + 10); ky++) {
      sr += skyR[ky];
      sg += skyG[ky];
      sb += skyB[ky];
      cnt++;
    }
    sR[y] = sr / cnt;
    sG[y] = sg / cnt;
    sB[y] = sb / cnt;
  }

  for (let y = yMin; y <= yMax; y++) {
    const dy = (y - cy) / ry;
    if (Math.abs(dy) >= 1.2) continue;
    for (let x = Math.max(0, Math.floor(cx - rx * 1.2)); x < Math.min(src.width, Math.ceil(cx + rx * 1.2)); x++) {
      const dx = (x - cx) / rx;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist >= 1.2) continue;

      const blend = dist <= 0.85 ? 1 : 0.5 * (1 + Math.cos(Math.PI * ((dist - 0.85) / 0.35)));
      const di = (y * src.width + x) * 4;
      out.data[di] = clampByte(out.data[di] * (1 - blend) + sR[y] * blend);
      out.data[di + 1] = clampByte(out.data[di + 1] * (1 - blend) + sG[y] * blend);
      out.data[di + 2] = clampByte(out.data[di + 2] * (1 - blend) + sB[y] * blend);
    }
  }
  return out;
}

/**
 * Joins two INTERNALLY continuous panels A (width WA) and B (width WB) into a
 * seamlessly wrapping panorama of width (WA - overlap) + (WB - overlap)
 * with smooth cosine cross-dissolves at BOTH joins and ZERO internal cuts!
 */
function crossDissolveLoop(panelA, panelB, overlap) {
  const WA = panelA.width;
  const WB = panelB.width;
  const H = panelA.height;
  const segA = WA - overlap;
  const segB = WB - overlap;
  const totalW = segA + segB;
  const out = new PNG({ width: totalW, height: H });

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < totalW; x++) {
      let r, g, b;
      if (x < segA - overlap) {
        // Pure panelA interior: [overlap .. WA - overlap)
        const ia = (y * WA + (x + overlap)) * 4;
        r = panelA.data[ia];
        g = panelA.data[ia + 1];
        b = panelA.data[ia + 2];
      } else if (x < segA) {
        // Cosine crossfade: tail of A [WA - overlap .. WA) -> head of B [0 .. overlap)
        const local = x - (segA - overlap);
        const t = local / Math.max(1, overlap - 1);
        const wB = 0.5 - 0.5 * Math.cos(Math.PI * t);
        const ia = (y * WA + (WA - overlap + local)) * 4;
        const ib = (y * WB + local) * 4;
        r = panelA.data[ia] * (1 - wB) + panelB.data[ib] * wB;
        g = panelA.data[ia + 1] * (1 - wB) + panelB.data[ib + 1] * wB;
        b = panelA.data[ia + 2] * (1 - wB) + panelB.data[ib + 2] * wB;
      } else if (x < totalW - overlap) {
        // Pure panelB interior: [overlap .. WB - overlap)
        const ib = (y * WB + (x - segA + overlap)) * 4;
        r = panelB.data[ib];
        g = panelB.data[ib + 1];
        b = panelB.data[ib + 2];
      } else {
        // Cosine crossfade: tail of B [WB - overlap .. WB) -> head of A [0 .. overlap)
        const local = x - (totalW - overlap);
        const t = local / Math.max(1, overlap - 1);
        const wA = 0.5 - 0.5 * Math.cos(Math.PI * t);
        const ib = (y * WB + (WB - overlap + local)) * 4;
        const ia = (y * WA + local) * 4;
        r = panelB.data[ib] * (1 - wA) + panelA.data[ia] * wA;
        g = panelB.data[ib + 1] * (1 - wA) + panelA.data[ia + 1] * wA;
        b = panelB.data[ib + 2] * (1 - wA) + panelA.data[ia + 2] * wA;
      }

      const di = (y * totalW + x) * 4;
      out.data[di] = clampByte(r);
      out.data[di + 1] = clampByte(g);
      out.data[di + 2] = clampByte(b);
      out.data[di + 3] = 255;
    }
  }
  return out;
}

/** Measures max mean column-to-column RGB delta across the entire panorama (including wrap seam!). */
function checkMaxColumnSeam(png) {
  let maxDiff = 0;
  let maxX = 0;
  for (let x = 0; x < png.width; x++) {
    const nx = (x + 1) % png.width;
    let sum = 0;
    for (let y = 0; y < png.height; y++) {
      const i1 = (y * png.width + x) * 4;
      const i2 = (y * png.width + nx) * 4;
      sum +=
        Math.abs(png.data[i1] - png.data[i2]) +
        Math.abs(png.data[i1 + 1] - png.data[i2 + 1]) +
        Math.abs(png.data[i1 + 2] - png.data[i2 + 2]);
    }
    const mean = sum / (png.height * 3);
    if (mean > maxDiff) {
      maxDiff = mean;
      maxX = x;
    }
  }
  return { maxDiff: maxDiff.toFixed(2), maxX };
}

function savePng(name, png) {
  fs.writeFileSync(path.join(ASSETS_DIR, name), PNG.sync.write(png));
  const seam = checkMaxColumnSeam(png);
  console.log(`Saved ${name} (${png.width}x${png.height}) | maxColDelta=${seam.maxDiff} at x=${seam.maxX}`);
}

// Acts I-IV: panelA (1024px) + trimmed mirrored moon-free panelB (744px), 180px cosine overlap -> 1408px zero-seam loop!
for (const name of [
  'bg_moonlit_ruins_wide.png',
  'bg_obsidian_sanctum_wide.png',
  'bg_frozen_spire_wide.png',
  'bg_ashen_citadel_wide.png'
]) {
  const src = readBackup(name);
  const panelA = cropPng(src, 0, 0, 1024, 576);
  const noMoon = removeMoon(panelA, 384, 60, 48, 48, 280, 490);
  const mirrored = mirrorHorizontal(noMoon);
  const panelB = cropPng(mirrored, 140, 0, 744, 576);
  savePng(name, crossDissolveLoop(panelA, panelB, 180));
}

// Act V: Haunted Crypt — crop black vignette sides (872px), remove crescent moon, trimmed mirror (652px), 160px overlap
{
  const src = readBackup('bg_haunted_crypt_wide.png');
  const panelA = cropPng(src, 76, 0, 872, 576);
  const noMoon = removeMoon(panelA, 520, 112, 56, 54, 410, 625);
  const mirrored = mirrorHorizontal(noMoon);
  const panelB = cropPng(mirrored, 110, 0, 652, 576);
  savePng('bg_haunted_crypt_wide.png', crossDissolveLoop(panelA, panelB, 160));
}

// Act VI: Cursed Spire — crop black vignette sides (872px), remove full moon, trimmed mirror (652px), 160px overlap
{
  const src = readBackup('bg_cursed_spire_wide.png');
  const panelA = cropPng(src, 76, 0, 872, 576);
  const noMoon = removeMoon(panelA, 528, 168, 112, 112, 360, 700);
  const mirrored = mirrorHorizontal(noMoon);
  const panelB = cropPng(mirrored, 110, 0, 652, 576);
  savePng('bg_cursed_spire_wide.png', crossDissolveLoop(panelA, panelB, 160));
}
