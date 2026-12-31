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
  const buf = fs.readFileSync(path.join(SRC_DIR, filename));
  return jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
}

function savePng(filename, width, height, data) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  const out = PNG.sync.write(png);
  fs.writeFileSync(path.join(OUT_DIR, filename), out);
  console.log(`Saved ${filename} (${width}x${height})`);
}

function isStrongMagenta(r, g, b) {
  const minRB = Math.min(r, b);
  return r > 110 && b > 110 && minRB - g > 55 && Math.abs(r - b) < 75;
}

function isWeakMagentaFringe(r, g, b) {
  const minRB = Math.min(r, b);
  return minRB - g > 28 && Math.abs(r - b) < 75 && g < 110;
}

function chromaKeyMagenta(img, aggressiveInner = true) {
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

  const aSnap = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) aSnap[i] = out[i * 4 + 3];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (aSnap[p] === 0) continue;
      let opaqueNeighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (aSnap[(y + dy) * width + (x + dx)] > 0) opaqueNeighbors++;
        }
      }
      if (opaqueNeighbors <= 1) out[p * 4 + 3] = 0;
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
      const sIdx = (sy * img.width + sx) * 4;
      const dIdx = (y * rw + x) * 4;
      data[dIdx] = img.data[sIdx];
      data[dIdx + 1] = img.data[sIdx + 1];
      data[dIdx + 2] = img.data[sIdx + 2];
      data[dIdx + 3] = img.data[sIdx + 3];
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

/**
 * Crisp pixel-art area downsampler: averages opaque RGB within each source pixel block
 * while snapping alpha cleanly to 0 or 255 — preserves EVERY facial feature, blindfold,
 * glowing tattoo, horn ridge & dark outline with zero nearest-neighbor pixel dropping!
 */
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
      // Also track darkest outline pixel inside block to keep 1px pixel outlines razor-crisp
      let darkCount = 0;
      let drSum = 0;
      let dgSum = 0;
      let dbSum = 0;

      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          total++;
          const si = (sy * img.width + sx) * 4;
          const a = img.data[si + 3];
          if (a > 120) {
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
        // If strong dark outline dominates >= 50% of opaque samples, preserve crisp dark pixel outline!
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

function fitIntoCell(sprite, cellW, cellH, align = 'bottom', pad = 2) {
  const availW = cellW - pad * 2;
  const availH = cellH - pad * 2;
  const scale = Math.min(availW / sprite.width, availH / sprite.height);
  const newW = Math.max(1, Math.round(sprite.width * scale));
  const newH = Math.max(1, Math.round(sprite.height * scale));
  const scaled = resizeCrispArea(sprite, newW, newH);

  const cell = new Uint8Array(cellW * cellH * 4);
  const ox = Math.floor((cellW - newW) / 2);
  const oy = align === 'bottom' ? cellH - pad - newH : Math.floor((cellH - newH) / 2);

  for (let y = 0; y < newH; y++) {
    for (let x = 0; x < newW; x++) {
      const sIdx = (y * newW + x) * 4;
      if (scaled.data[sIdx + 3] === 0) continue;
      const dx = ox + x;
      const dy = oy + y;
      if (dx < 0 || dy < 0 || dx >= cellW || dy >= cellH) continue;
      const dIdx = (dy * cellW + dx) * 4;
      cell[dIdx] = scaled.data[sIdx];
      cell[dIdx + 1] = scaled.data[sIdx + 1];
      cell[dIdx + 2] = scaled.data[sIdx + 2];
      cell[dIdx + 3] = 255;
    }
  }
  return { width: cellW, height: cellH, data: cell };
}

function packStrip(cells, cellW, cellH) {
  const totalW = cellW * cells.length;
  const out = new Uint8Array(totalW * cellH * 4);
  cells.forEach((cell, i) => {
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        const sIdx = (y * cellW + x) * 4;
        const dIdx = (y * totalW + i * cellW + x) * 4;
        out[dIdx] = cell.data[sIdx];
        out[dIdx + 1] = cell.data[sIdx + 1];
        out[dIdx + 2] = cell.data[sIdx + 2];
        out[dIdx + 3] = cell.data[sIdx + 3];
      }
    }
  });
  return { width: totalW, height: cellH, data: out };
}

function computeBodyAnchorX(sprite) {
  let sumX = 0;
  let count = 0;
  for (let y = 0; y < sprite.height; y++) {
    for (let x = 0; x < sprite.width; x++) {
      const idx = (y * sprite.width + x) * 4;
      if (sprite.data[idx + 3] === 0) continue;
      const r = sprite.data[idx];
      const g = sprite.data[idx + 1];
      const b = sprite.data[idx + 2];
      if (g > r + 24 && g > b + 20) continue;
      sumX += x;
      count++;
    }
  }
  return count > 0 ? sumX / count : sprite.width / 2;
}

function placeWithTorsoAnchor(sprite, uniformScale, cellW, cellH, align = 'bottom', yOffset = 0) {
  const scale = Math.min(uniformScale, (cellW - 4) / sprite.width, (cellH - 4) / sprite.height);
  const nw = Math.max(1, Math.round(sprite.width * scale));
  const nh = Math.max(1, Math.round(sprite.height * scale));
  const scaled = resizeCrispArea(sprite, nw, nh);
  const anchorX = Math.round(computeBodyAnchorX(sprite) * scale);

  const cell = new Uint8Array(cellW * cellH * 4);
  const desiredOx = Math.floor(cellW / 2) - anchorX;
  const ox = Math.max(2, Math.min(cellW - 2 - nw, desiredOx));
  const baseOy = align === 'bottom' ? cellH - 2 - nh : Math.floor((cellH - nh) / 2);
  const oy = Math.max(1, Math.min(cellH - 1 - nh, baseOy + yOffset));

  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const si = (y * nw + x) * 4;
      if (scaled.data[si + 3] === 0) continue;
      const dx = ox + x;
      const dy = oy + y;
      if (dx < 0 || dy < 0 || dx >= cellW || dy >= cellH) continue;
      const di = (dy * cellW + dx) * 4;
      cell[di] = scaled.data[si];
      cell[di + 1] = scaled.data[si + 1];
      cell[di + 2] = scaled.data[si + 2];
      cell[di + 3] = 255;
    }
  }
  return { width: cellW, height: cellH, data: cell };
}

function keepMainCharacterComponents(img) {
  const { width, height, data } = img;
  const labels = new Int32Array(width * height);
  const comps = [];
  let nextLabel = 1;
  const queue = new Int32Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (labels[p] !== 0 || data[p * 4 + 3] === 0) continue;
      const lbl = nextLabel++;
      let head = 0;
      let tail = 0;
      labels[p] = lbl;
      queue[tail++] = p;
      let count = 0;
      let minX = x, maxX = x, minY = y, maxY = y;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % width;
        const cy = (cur - cx) / width;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const np = ny * width + nx;
            if (labels[np] === 0 && data[np * 4 + 3] > 0) {
              labels[np] = lbl;
              queue[tail++] = np;
            }
          }
        }
      }
      comps.push({ lbl, count, minX, maxX, minY, maxY });
    }
  }

  if (comps.length <= 1) return img;
  comps.sort((a, b) => b.count - a.count);
  const main = comps[0];
  const keep = new Set([main.lbl]);

  for (let i = 1; i < comps.length; i++) {
    const c = comps[i];
    const touchesEdge = c.minX <= 2 || c.maxX >= width - 3;
    if (touchesEdge && c.count < main.count * 0.25) continue;
    keep.add(c.lbl);
  }

  const out = new Uint8Array(data);
  for (let p = 0; p < width * height; p++) {
    if (labels[p] !== 0 && !keep.has(labels[p])) {
      out[p * 4 + 3] = 0;
    }
  }
  return { width, height, data: out };
}

// --- 1. High-Res Moonlit Background Panorama (1024x576 exact 1:1!) ---
{
  const bg = loadJpg('moonlit_ruins_background_panorama_1798638355878.jpg');
  const resized = resizeCrispArea(bg, 1024, 576);
  savePng('bg_moonlit_ruins.png', 1024, 576, resized.data);
}

// --- 2. High-Res Environment Sheet (1:1 crisp scale for 1024x576 grand viewport!) ---
{
  const raw = loadJpg('mossy_ruins_asset_sheet_v2_1798638378463.jpg');
  const keyed = chromaKeyMagenta(raw, true);
  const W = keyed.width;
  const H = keyed.height;

  const bridge = trimTransparent(cropRegion(keyed, Math.floor(W * 0.05), 0, Math.floor(W * 0.9), Math.floor(H * 0.58)));
  const bridgeResized = resizeCrispArea(bridge, 280, Math.round((bridge.height / bridge.width) * 280));
  savePng('env_bridge_arch.png', bridgeResized.width, bridgeResized.height, bridgeResized.data);

  const wall = trimTransparent(cropRegion(keyed, 0, Math.floor(H * 0.58), Math.floor(W * 0.37), Math.floor(H * 0.42)));
  const wallResized = resizeCrispArea(wall, 128, Math.round((wall.height / wall.width) * 128));
  savePng('env_moss_wall.png', wallResized.width, wallResized.height, wallResized.data);

  const ledge = trimTransparent(cropRegion(keyed, Math.floor(W * 0.37), Math.floor(H * 0.58), Math.floor(W * 0.31), Math.floor(H * 0.42)));
  const ledgeResized = resizeCrispArea(ledge, 112, Math.round((ledge.height / ledge.width) * 112));
  savePng('env_moss_ledge.png', ledgeResized.width, ledgeResized.height, ledgeResized.data);

  // Faceted Emerald Crystal (now used for Homing XP Drops from defeated enemies!)
  const crystal = trimTransparent(cropRegion(keyed, Math.floor(W * 0.68), Math.floor(H * 0.58), Math.floor(W * 0.15), Math.floor(H * 0.42)));
  const cryLg = resizeCrispArea(crystal, Math.round((crystal.width / crystal.height) * 44), 44);
  const crySm = resizeCrispArea(crystal, Math.round((crystal.width / crystal.height) * 24), 24);
  savePng('env_crystal_lg.png', cryLg.width, cryLg.height, cryLg.data);
  savePng('env_crystal_sm.png', crySm.width, crySm.height, crySm.data);

  const shrine = trimTransparent(cropRegion(keyed, Math.floor(W * 0.83), Math.floor(H * 0.58), Math.floor(W * 0.17), Math.floor(H * 0.42)));
  const shrineResized = resizeCrispArea(shrine, Math.round((shrine.width / shrine.height) * 62), 62);
  savePng('env_shrine.png', shrineResized.width, shrineResized.height, shrineResized.data);
}

// --- 3. Hero: The Shadow Hunter — HIGH PIXEL DETAIL (16 frames @ 152x118, ~94px tall character rendered at EXACT 1:1!) ---
{
  const locoRaw = chromaKeyMagenta(loadJpg('shadow_hunter_locomotion_sheet_v2_1798639181113.jpg'), true);
  const comboRaw = chromaKeyMagenta(loadJpg('shadow_hunter_combo_sheet_1798639115044.jpg'), true);
  const origRaw = chromaKeyMagenta(loadJpg('shadow_hunter_spritesheet_v2_1798638399017.jpg'), true);

  const slice4x2 = (sheet, c, r) => {
    const cw = Math.floor(sheet.width / 4);
    const rh = Math.floor(sheet.height / 2);
    return trimTransparent(keepMainCharacterComponents(cropRegion(sheet, c * cw, r * rh, cw, rh)));
  };

  const idleSp = slice4x2(locoRaw, 0, 1);
  // 94 crisp vertical pixels on the hero (nearly 3x more pixels than the old 53px scaled-down version!)
  const uniformScale = 94 / idleSp.height;

  const rWindup = slice4x2(comboRaw, 0, 0);
  const rCleave = slice4x2(comboRaw, 1, 0);
  const rFollow = slice4x2(origRaw, 0, 1);
  const lWindup = slice4x2(comboRaw, 2, 0);
  const lSlash = slice4x2(comboRaw, 3, 0);
  const lFollow = slice4x2(comboRaw, 2, 1);
  const sweepDash = slice4x2(comboRaw, 3, 1);

  const rawList = [
    { sp: idleSp, align: 'bottom', yOff: 0 },
    { sp: slice4x2(locoRaw, 0, 0), align: 'bottom', yOff: 0 },
    { sp: slice4x2(locoRaw, 1, 0), align: 'bottom', yOff: 0 },
    { sp: slice4x2(origRaw, 2, 0), align: 'bottom', yOff: 0 },
    { sp: slice4x2(origRaw, 1, 0), align: 'bottom', yOff: 0 },
    { sp: slice4x2(locoRaw, 2, 1), align: 'bottom', yOff: 0 },
    { sp: slice4x2(locoRaw, 3, 1), align: 'bottom', yOff: 0 },
    { sp: slice4x2(origRaw, 2, 1), align: 'center', yOff: 0 },
    { sp: rWindup, align: 'bottom', yOff: 0 },
    { sp: rCleave, align: 'bottom', yOff: 0 },
    { sp: rFollow, align: 'bottom', yOff: 0 },
    { sp: lWindup, align: 'bottom', yOff: 0 },
    { sp: lSlash, align: 'bottom', yOff: 0 },
    { sp: lFollow, align: 'bottom', yOff: 0 },
    { sp: sweepDash, align: 'bottom', yOff: 0 },
    { sp: sweepDash, align: 'center', yOff: 0 }
  ];

  const frames = rawList.map(({ sp, align, yOff }) => placeWithTorsoAnchor(sp, uniformScale, 152, 118, align, yOff));
  const strip = packStrip(frames, 152, 118);
  savePng('shadow_hunter_sheet.png', strip.width, strip.height, strip.data);
}

// --- 4. Hero: Demon Form — HIGH PIXEL DETAIL (7 frames @ 156x136, exact 1:1!) ---
{
  const raw = loadJpg('shadow_hunter_demon_form_spritesheet_v2_1798638378021.jpg');
  const keyed = chromaKeyMagenta(raw, true);
  const W = keyed.width;
  const H = keyed.height;
  const cuts = [
    [0, Math.floor(W * 0.26)],
    [Math.floor(W * 0.25), Math.floor(W * 0.51)],
    [Math.floor(W * 0.48), Math.floor(W * 0.725)],
    [Math.floor(W * 0.715), W]
  ];
  const poses = cuts.map(([x0, x1]) =>
    trimTransparent(keepMainCharacterComponents(cropRegion(keyed, x0, 0, x1 - x0, H)))
  );
  const demonScale = Math.min(144 / poses[0].width, 126 / poses[0].height);

  const demonFramesList = [
    { sp: poses[0], yOff: 0 },
    { sp: poses[1], yOff: 0 },
    { sp: poses[1], yOff: -3 },
    { sp: poses[2], yOff: -4 },
    { sp: poses[1], yOff: -1 },
    { sp: poses[2], yOff: -2 },
    { sp: poses[3], yOff: 0 }
  ];
  const frames = demonFramesList.map(({ sp, yOff }) => placeWithTorsoAnchor(sp, demonScale, 156, 136, 'bottom', yOff));
  const strip = packStrip(frames, 156, 136);
  savePng('shadow_hunter_demon_sheet.png', strip.width, strip.height, strip.data);
}

// --- 5. Enemies Sheet (exact 1:1 crisp scale on 1024x576!) ---
{
  const raw = loadJpg('enemies_sprite_sheet_v2_1798638380132.jpg');
  const keyed = chromaKeyMagenta(raw, true);
  const colW = Math.floor(keyed.width / 3);
  const H = keyed.height;
  const rowBounds = [
    [0, Math.floor(H * 0.41)],
    [Math.floor(H * 0.41), Math.floor(H * 0.69)],
    [Math.floor(H * 0.69), H]
  ];

  // Sentinel: 100x94 (exact 1:1!)
  const sentFrames = [];
  for (let c = 0; c < 3; c++) {
    const sp = trimTransparent(
      keepMainCharacterComponents(cropRegion(keyed, c * colW, rowBounds[0][0], colW, rowBounds[0][1] - rowBounds[0][0]))
    );
    sentFrames.push(fitIntoCell(sp, 100, 94, 'bottom', 2));
  }
  const sentStrip = packStrip(sentFrames, 100, 94);
  savePng('enemy_sentinel_sheet.png', sentStrip.width, sentStrip.height, sentStrip.data);

  // Crawler: 76x48 (exact 1:1!)
  const crawFrames = [];
  for (let c = 0; c < 3; c++) {
    const sp = trimTransparent(
      keepMainCharacterComponents(cropRegion(keyed, c * colW, rowBounds[1][0], colW, rowBounds[1][1] - rowBounds[1][0]))
    );
    crawFrames.push(fitIntoCell(sp, 76, 48, 'bottom', 2));
  }
  const crawStrip = packStrip(crawFrames, 76, 48);
  savePng('enemy_crawler_sheet.png', crawStrip.width, crawStrip.height, crawStrip.data);

  // Wisp: 74x62 (exact 1:1!)
  const wispFrames = [];
  for (let c = 0; c < 3; c++) {
    const sp = trimTransparent(cropRegion(keyed, c * colW, rowBounds[2][0], colW, rowBounds[2][1] - rowBounds[2][0]));
    wispFrames.push(fitIntoCell(sp, 74, 62, 'center', 2));
  }
  const wispStrip = packStrip(wispFrames, 74, 62);
  savePng('enemy_wisp_sheet.png', wispStrip.width, wispStrip.height, wispStrip.data);
}

// --- 6. HUD Portraits, Icons & Slash Arc ---
{
  const raw = loadJpg('shadow_hunter_ui_icons_sheet_1798638362830.jpg');
  const keyed = chromaKeyMagenta(raw, false);
  const colW = Math.floor(raw.width / 4);
  const rowH = Math.floor(raw.height / 2);

  const iconNames = [
    ['hud_portrait_normal.png', 0, 0, 48, 48],
    ['hud_portrait_demon.png', 1, 0, 48, 48],
    ['icon_dive.png', 2, 0, 34, 34],
    ['icon_slash.png', 3, 0, 34, 34],
    ['icon_evade.png', 0, 1, 34, 34],
    ['icon_demon.png', 1, 1, 34, 34]
  ];

  for (const [name, c, r, tw, th] of iconNames) {
    const sp = trimTransparent(cropRegion(keyed, c * colW, r * rowH, colW, rowH));
    const resized = resizeCrispArea(sp, tw, th);
    savePng(name, tw, th, resized.data);
  }

  const keyedSlash = chromaKeyMagenta(cropRegion(raw, 3 * colW, rowH, colW, rowH), true);
  const slashTrim = trimTransparent(keyedSlash);
  const slashFitted = fitIntoCell(slashTrim, 74, 82, 'center', 2);
  savePng('fx_slash_arc.png', slashFitted.width, slashFitted.height, slashFitted.data);
}

console.log('High-detail 1:1 pixel-art PNG assets processed successfully!');
