/**
 * Dev-only helper to synthesize short looping 16-bit PCM .wav test tracks
 * matching the 6 Acts + Boss Fight keys and BPMs, for verifying the
 * manifest + HTMLAudioElement 600ms crossfade pipeline before real .mp3s exist.
 *
 * Usage:
 *   node scripts/render-test-audio-wavs.mjs              # outputs to scripts/test-audio-out/
 *   node scripts/render-test-audio-wavs.mjs --to-public  # outputs to public/audio/
 *   node scripts/render-test-audio-wavs.mjs --clean      # removes test .wavs from public/audio/
 */
import fs from 'node:fs';
import path from 'node:path';

const SAMPLE_RATE = 22050;
const ROOT = 'C:\\Users\\david\\.gemini\\antigravity\\scratch\\heroes-of-the-fallen-realm';
const PUBLIC_AUDIO = path.join(ROOT, 'public', 'audio');
const DEFAULT_OUT = path.join(ROOT, 'scripts', 'test-audio-out');

const TRACKS = [
  { file: 'act1_observatory.wav', bpm: 134, roots: [50, 48, 46, 45], mel: [62, 65, 69, 67, 65, 64, 62, 60] },
  { file: 'act2_fortress.wav', bpm: 140, roots: [40, 36, 38, 40], mel: [64, 67, 71, 69, 67, 64, 62, 64] },
  { file: 'act3_frozen_spire.wav', bpm: 138, roots: [42, 38, 45, 40], mel: [73, 76, 78, 74, 73, 69, 76, 73] },
  { file: 'act4_magma.wav', bpm: 148, roots: [37, 38, 37, 40], mel: [61, 62, 65, 64, 61, 65, 68, 65] },
  { file: 'act5_crypt.wav', bpm: 142, roots: [38, 34, 33, 38], mel: [69, 70, 69, 65, 62, 65, 64, 61] },
  { file: 'act6_hollow_spire.wav', bpm: 146, roots: [36, 44, 41, 43], mel: [67, 72, 70, 68, 67, 75, 74, 72] },
  { file: 'boss_theme.wav', bpm: 156, roots: [33, 38, 36, 40], mel: [69, 72, 76, 74, 72, 71, 76, 79] }
];

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function writeWav(filePath, samples) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

function renderTrack(spec) {
  const secPerBeat = 60 / spec.bpm;
  const totalSec = secPerBeat * 8; // 2 bars of 4/4 (seamless loop)
  const totalSamples = Math.floor(totalSec * SAMPLE_RATE);
  const out = new Float32Array(totalSamples);
  const stepSec = totalSec / 8;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const step = Math.min(7, Math.floor(t / stepSec));
    const localT = t - step * stepSec;
    const env = Math.exp(-localT * 4.5);

    const bassFreq = midiToFreq(spec.roots[Math.floor(step / 2)]);
    const melFreq = midiToFreq(spec.mel[step]);

    // Clean triangle bass + pulse-like lead
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * 0.28;
    const lead = (Math.sin(2 * Math.PI * melFreq * t) * 0.65 + (Math.sin(4 * Math.PI * melFreq * t) > 0 ? 0.35 : -0.35)) * 0.18 * env;
    // Tiny edge fade to guarantee click-free looping
    const edgeFade = Math.min(1, i / 128, (totalSamples - 1 - i) / 128);
    out[i] = (bass + lead) * edgeFade;
  }
  return out;
}

const args = new Set(process.argv.slice(2));
if (args.has('--clean')) {
  for (const t of TRACKS) {
    const p = path.join(PUBLIC_AUDIO, t.file);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      console.log(`Removed ${p}`);
    }
  }
  process.exit(0);
}

const outDir = args.has('--to-public') ? PUBLIC_AUDIO : DEFAULT_OUT;
fs.mkdirSync(outDir, { recursive: true });
for (const t of TRACKS) {
  const fullPath = path.join(outDir, t.file);
  writeWav(fullPath, renderTrack(t));
  console.log(`Rendered ${path.basename(fullPath)} (${t.bpm} BPM) -> ${outDir}`);
}
