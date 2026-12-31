import fs from 'node:fs';
import path from 'node:path';

const IN_WAV = 'C:\\Users\\david\\.gemini\\antigravity\\scratch\\heroes-of-the-fallen-realm\\scripts\\raw_voice.wav';
const OUT_WAV = 'C:\\Users\\david\\.gemini\\antigravity\\scratch\\heroes-of-the-fallen-realm\\public\\assets\\you_are_not_prepared.wav';

function readWav(filePath) {
  const buf = fs.readFileSync(filePath);
  const channels = buf.readUInt16LE(22);
  const sampleRate = buf.readUInt32LE(24);
  const bitsPerSample = buf.readUInt16LE(34);

  let offset = 12;
  while (offset < buf.length - 8) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'data') {
      const sampleCount = Math.floor(size / (bitsPerSample / 8) / channels);
      const samples = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          const bytePos = offset + 8 + (i * channels + c) * (bitsPerSample / 8);
          const val = bitsPerSample === 16 ? buf.readInt16LE(bytePos) / 32768 : (buf.readUInt8(bytePos) - 128) / 128;
          sum += val;
        }
        samples[i] = sum / channels;
      }
      return { sampleRate, samples };
    }
    offset += 8 + size;
  }
  throw new Error('WAV data chunk not found');
}

function writeWav(filePath, sampleRate, samples) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buf);
}

function trimSilence(samples, threshold = 0.01) {
  let start = 0;
  let end = samples.length - 1;
  while (start < end && Math.abs(samples[start]) < threshold) start++;
  while (end > start && Math.abs(samples[end]) < threshold) end--;
  return samples.slice(Math.max(0, start - 200), Math.min(samples.length, end + 600));
}

function resample(samples, rateRatio) {
  const outLen = Math.floor(samples.length / rateRatio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcPos = i * rateRatio;
    const i0 = Math.floor(srcPos);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = srcPos - i0;
    out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
  }
  return out;
}

function lowPass(samples, sampleRate, cutoffHz) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);
  const out = new Float32Array(samples.length);
  let prev = 0;
  for (let i = 0; i < samples.length; i++) {
    prev = prev + alpha * (samples[i] - prev);
    out[i] = prev;
  }
  return out;
}

function highPass(samples, sampleRate, cutoffHz) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  const out = new Float32Array(samples.length);
  let prevIn = 0;
  let prevOut = 0;
  for (let i = 0; i < samples.length; i++) {
    prevOut = alpha * (prevOut + samples[i] - prevIn);
    prevIn = samples[i];
    out[i] = prevOut;
  }
  return out;
}

function applyEpicCathedralReverb(dry, sampleRate, tailSec = 2.1, wetMix = 0.48) {
  const totalLen = dry.length + Math.floor(sampleRate * tailSec);
  const wet = new Float32Array(totalLen);

  // 6 prime-delay comb filters for huge cinematic Warcraft-style demon cavern echo
  const combDelaysMs = [31, 43, 59, 73, 97, 127];
  const combFeedbacks = [0.7, 0.68, 0.66, 0.64, 0.61, 0.58];

  for (let c = 0; c < combDelaysMs.length; c++) {
    const dSamples = Math.floor((combDelaysMs[c] / 1000) * sampleRate);
    const fb = combFeedbacks[c];
    const line = new Float32Array(totalLen);
    for (let i = 0; i < totalLen; i++) {
      const inp = i < dry.length ? dry[i] : 0;
      const delayed = i >= dSamples ? line[i - dSamples] : 0;
      line[i] = inp + delayed * fb;
      wet[i] += line[i] * (1 / combDelaysMs.length);
    }
  }

  // Darken reverb tail for warm cavernous thunder
  const shapedWet = lowPass(wet, sampleRate, 2400);

  const out = new Float32Array(totalLen);
  for (let i = 0; i < totalLen; i++) {
    const d = i < dry.length ? dry[i] : 0;
    out[i] = d * 0.85 + shapedWet[i] * wetMix;
  }
  return out;
}

const { sampleRate, samples: raw } = readWav(IN_WAV);
const trimmed = trimSilence(raw);

// 1. Primary deep commanding baritone demon-hunter voice (0.76x pitch)
const mainVoice = resample(trimmed, 0.76);

// 2. Classic Blizzard demonic double-layer: slightly lower + slightly higher detuned shadow voices
const shadowLow = resample(trimmed, 0.69);
const shadowGrowl = lowPass(resample(trimmed, 0.52), sampleRate, 260);
const crispPresence = highPass(mainVoice, sampleRate, 1400);

// 3. Subtle demonic pre-reverb reverse whisper lead-in (220ms) + cinematic sub-bass impact boom!
const prePad = Math.floor(sampleRate * 0.16);
const bodyLen = mainVoice.length + prePad;
const mixed = new Float32Array(bodyLen);

// Reverse shadowy swell right before the first syllable
for (let i = 0; i < prePad; i++) {
  const srcIdx = Math.min(mainVoice.length - 1, prePad - 1 - i);
  const env = Math.pow(i / prePad, 2.2);
  mixed[i] += mainVoice[srcIdx] * env * 0.25;
}

// Layer all demonic voices + crisp consonant clarity + subtle theatrical growl grit
for (let i = 0; i < mainVoice.length; i++) {
  const dst = prePad + i;
  const lowIdx = Math.min(shadowLow.length - 1, Math.floor((i / mainVoice.length) * shadowLow.length));
  const growlIdx = Math.min(shadowGrowl.length - 1, Math.floor((i / mainVoice.length) * shadowGrowl.length));
  const delay1 = i >= 340 ? shadowLow[Math.min(shadowLow.length - 1, lowIdx - 220)] ?? 0 : 0;

  let v =
    mainVoice[i] * 0.88 +
    crispPresence[i] * 0.34 +
    shadowLow[lowIdx] * 0.34 +
    delay1 * 0.2 +
    shadowGrowl[growlIdx] * 0.38;

  // Cinematic low sub-bass thunder hit right at the start of the callout
  const tSec = i / sampleRate;
  if (tSec < 0.75) {
    const subFreq = 86 - tSec * 52;
    const subEnv = Math.exp(-tSec * 4.5);
    v += Math.sin(2 * Math.PI * subFreq * tSec) * subEnv * 0.28;
  }

  // Warm analog tube saturation for epic weight & grit
  mixed[dst] += Math.tanh(v * 1.65);
}

// 4. Huge cinematic cavern reverb tail
const reverbed = applyEpicCathedralReverb(mixed, sampleRate, 1.9, 0.52);

// 5. Peak normalize to -0.5 dB
let peak = 0;
for (let i = 0; i < reverbed.length; i++) {
  peak = Math.max(peak, Math.abs(reverbed[i]));
}
const norm = peak > 0 ? 0.94 / peak : 1;
for (let i = 0; i < reverbed.length; i++) {
  reverbed[i] *= norm;
}

writeWav(OUT_WAV, sampleRate, reverbed);
console.log(`Generated epic cinematic voice clip -> ${OUT_WAV} (${(reverbed.length / sampleRate).toFixed(2)}s @ ${sampleRate}Hz)`);
