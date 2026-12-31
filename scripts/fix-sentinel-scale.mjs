import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const SHEET_PATH = path.resolve('public/assets/enemy_sentinel_sheet.png');
const FRAME_W = 100;
const FRAME_H = 94;
const FEET_Y = 91;

function cropFrame(sheet, frameIndex) {
  const data = new Uint8Array(FRAME_W * FRAME_H * 4);
  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      const si = (y * sheet.width + (frameIndex * FRAME_W + x)) * 4;
      const di = (y * FRAME_W + x) * 4;
      data[di] = sheet.data[si];
      data[di + 1] = sheet.data[si + 1];
      data[di + 2] = sheet.data[si + 2];
      data[di + 3] = sheet.data[si + 3];
    }
  }
  return { width: FRAME_W, height: FRAME_H, data };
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
  const data = new Uint8Array(b.w * b.h * 4);
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const si = ((b.minY + y) * img.width + (b.minX + x)) * 4;
      const di = (y * b.w + x) * 4;
      data[di] = img.data[si];
      data[di + 1] = img.data[si + 1];
      data[di + 2] = img.data[si + 2];
      data[di + 3] = img.data[si + 3];
    }
  }
  return { width: b.w, height: b.h, data };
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

function pasteBottomCenter(sheet, frameIndex, img) {
  // Clear frame region
  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      const di = (y * sheet.width + (frameIndex * FRAME_W + x)) * 4;
      sheet.data[di] = 0;
      sheet.data[di + 1] = 0;
      sheet.data[di + 2] = 0;
      sheet.data[di + 3] = 0;
    }
  }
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

const raw = fs.readFileSync(SHEET_PATH);
const png = PNG.sync.read(raw);

const f0b = getBounds(cropFrame(png, 0));
const f1 = trim(cropFrame(png, 1));
const f2 = trim(cropFrame(png, 2));

console.log('Before:', { f0: f0b, f1: { w: f1.width, h: f1.height }, f2: { w: f2.width, h: f2.height } });

// Idempotency guard: only rescale if frame 2 is currently taller than 76px
if (f2.height > 76) {
  const f1Scale = Math.min(1.04, 98 / f1.width, 92 / f1.height);
  const f1Resized = resizeCrispArea(f1, Math.round(f1.width * f1Scale), Math.round(f1.height * f1Scale));
  pasteBottomCenter(png, 1, f1Resized);

  const f2Scale = 0.76;
  const f2Resized = resizeCrispArea(f2, Math.round(f2.width * f2Scale), Math.round(f2.height * f2Scale));
  pasteBottomCenter(png, 2, f2Resized);

  fs.writeFileSync(SHEET_PATH, PNG.sync.write(png));
  console.log('Rescaled successfully:', {
    f1: { w: f1Resized.width, h: f1Resized.height },
    f2: { w: f2Resized.width, h: f2Resized.height }
  });
} else {
  console.log('Already scaled (f2.height <= 76), skipping.');
}
