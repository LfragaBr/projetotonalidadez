export type AnalysisMode = "instrumental" | "vocal" | "hybrid";
export type TonalKey = { tonic: string; mode: "major" | "minor"; score: number; confidence: number };
export type PitchResult = { frequency: number; midi: number; note: string; cents: number; clarity: number };
export type AudioAnalysis = { rms: number; db: number; chroma: number[]; key: TonalKey | null; pitch: PitchResult | null; chord: string | null; gated: boolean };
export const REFERENCE_A4_HZ = 440;
export const DEFAULT_NOISE_GATE_DB = -45;

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function mean(a: number[]): number { return a.reduce((s, v) => s + v, 0) / Math.max(1, a.length); }
function pearson(a: number[], b: number[]): number {
  const am = mean(a), bm = mean(b);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - am, y = b[i] - bm; num += x * y; da += x * x; db += y * y; }
  return num / Math.sqrt(da * db || 1);
}
function hann(n: number): number[] {
  return Array.from({ length: n }, (_, i) => 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1))));
}

/** In-place radix-2 Cooley–Tukey FFT. */
export function fft(real: number[], imag: number[]): void {
  const n = real.length;
  if (n !== imag.length || (n & (n - 1)) !== 0) throw new Error("FFT size must be a matching power of two");
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [real[i], real[j]] = [real[j], real[i]]; [imag[i], imag[j]] = [imag[j], imag[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len, wr0 = Math.cos(angle), wi0 = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wr = 1, wi = 0;
      for (let j = 0; j < len / 2; j++) {
        const u = i + j, v = u + len / 2;
        const tr = real[v] * wr - imag[v] * wi, ti = real[v] * wi + imag[v] * wr;
        real[v] = real[u] - tr; imag[v] = imag[u] - ti; real[u] += tr; imag[u] += ti;
        const next = wr * wr0 - wi * wi0; wi = wr * wi0 + wi * wr0; wr = next;
      }
    }
  }
}

function filterOnePole(input: Float32Array, sampleRate: number, cutoff: number, highpass: boolean): Float32Array {
  const out = new Float32Array(input.length);
  const rc = 1 / (2 * Math.PI * cutoff), dt = 1 / sampleRate, alpha = highpass ? rc / (rc + dt) : dt / (rc + dt);
  let previousInput = 0, previousOutput = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = highpass ? alpha * (previousOutput + x - previousInput) : previousOutput + alpha * (x - previousOutput);
    out[i] = y; previousInput = x; previousOutput = y;
  }
  return out;
}
export function vocalBandpass(input: Float32Array, sampleRate: number): Float32Array {
  return filterOnePole(filterOnePole(input, sampleRate, 80, true), sampleRate, Math.min(1200, sampleRate * 0.4), false);
}

export function calculateChroma(samples: Float32Array, sampleRate: number, fftSize = 8192): number[] {
  const size = Math.min(fftSize, 2 ** Math.floor(Math.log2(samples.length)));
  if (size < 256) return Array(12).fill(0);
  const window = hann(size), real = Array(size).fill(0), imag = Array(size).fill(0);
  const offset = Math.max(0, Math.floor((samples.length - size) / 2));
  for (let i = 0; i < size; i++) real[i] = samples[offset + i] * window[i];
  fft(real, imag);
  const chroma = Array(12).fill(0) as number[];
  const binHz = sampleRate / size;
  for (let k = 2; k < size / 2; k++) {
    const hz = k * binHz;
    if (hz < 45 || hz > Math.min(5000, sampleRate / 2)) continue;
    const midi = 69 + 12 * Math.log2(hz / REFERENCE_A4_HZ), nearest = Math.round(midi);
    const cents = Math.abs(midi - nearest) * 100;
    const magnitude = Math.hypot(real[k], imag[k]);
    const bassWeight = hz >= 80 && hz <= 260 ? 1.3 : 1;
    const weight = magnitude * bassWeight * Math.exp(-0.5 * (cents / 35) ** 2) / Math.sqrt(hz);
    chroma[((nearest % 12) + 12) % 12] += weight;
  }
  const total = chroma.reduce((s, v) => s + v, 0);
  return total > 0 ? chroma.map(v => v / total) : chroma;
}


function scoreKey(chroma: number[], tonicName: string, mode: "major" | "minor"): number {
  const tonic = NOTE_NAMES.indexOf(tonicName);
  if (tonic < 0) return -1;
  const profile = mode === "major" ? MAJOR_PROFILE : MINOR_PROFILE;
  return pearson(profile.map((_, index) => chroma[(index + tonic) % 12]), profile);
}
\nexport function estimateKey(chroma: number[]): TonalKey | null {
  if (chroma.length !== 12 || chroma.every(v => v <= 0)) return null;
  const candidates: Array<{ tonic: number; mode: "major" | "minor"; score: number }> = [];
  for (let tonic = 0; tonic < 12; tonic++) for (const mode of ["major", "minor"] as const) {
    const profile = mode === "major" ? MAJOR_PROFILE : MINOR_PROFILE;
    const rotated = profile.map((_, i) => chroma[(i + tonic) % 12]);
    candidates.push({ tonic, mode, score: pearson(rotated, profile) });
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0], second = candidates[1];
  return { tonic: NOTE_NAMES[best.tonic], mode: best.mode, score: best.score, confidence: Math.max(0, Math.min(1, (best.score - second.score) / (Math.abs(best.score) + 0.05))) };
}


/** Estimates the most plausible triad/seventh chord from a normalized 12-bin chroma vector. */
export function estimateChord(chroma: number[]): string | null {
  if (chroma.length !== 12 || Math.max(...chroma) < 0.0001) return null;
  const templates: Array<{ suffix: string; intervals: number[] }> = [
    { suffix: "", intervals: [0, 4, 7] }, { suffix: "m", intervals: [0, 3, 7] },
    { suffix: "dim", intervals: [0, 3, 6] }, { suffix: "aug", intervals: [0, 4, 8] },
    { suffix: "7", intervals: [0, 4, 7, 10] }, { suffix: "maj7", intervals: [0, 4, 7, 11] },
    { suffix: "m7", intervals: [0, 3, 7, 10] }, { suffix: "m7b5", intervals: [0, 3, 6, 10] }
  ];
  let best: { name: string; score: number } | null = null;
  for (let root = 0; root < 12; root++) for (const template of templates) {
    const tones = template.intervals.map(i => (root + i) % 12);
    const inside = tones.reduce((sum, pc) => sum + chroma[pc], 0) / tones.length;
    const outside = chroma.reduce((sum, value, pc) => sum + (tones.includes(pc) ? 0 : value), 0) / 12;
    const score = inside - outside * 0.55;
    if (!best || score > best.score) best = { name: NOTE_NAMES[root] + template.suffix, score };
  }
  return best && best.score > 0.015 ? best.name : null;
}

export function detectPitch(samples: Float32Array, sampleRate: number, minHz = 55, maxHz = 1200): PitchResult | null {
  const size = samples.length;
  if (size < 512) return null;
  let energy = 0;
  for (let i = 0; i < size; i++) energy += samples[i] * samples[i];
  if (energy / size < 1e-7) return null;
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz)), maxLag = Math.min(Math.floor(sampleRate / minHz), Math.floor(size / 2));
  let bestLag = -1, best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i < size - lag; i++) corr += samples[i] * samples[i + lag];
    corr /= size - lag;
    if (corr > best) { best = corr; bestLag = lag; }
  }
  if (bestLag < 0) return null;
  const hz = sampleRate / bestLag;
  const midiFloat = 69 + 12 * Math.log2(hz / 440), midi = Math.round(midiFloat);
  return { frequency: hz, midi, note: NOTE_NAMES[(midi % 12 + 12) % 12] + (Math.floor(midi / 12) - 1), cents: (midiFloat - midi) * 100, clarity: Math.max(0, Math.min(1, best / (energy / size))) };
}

export class AdaptiveStabilizer {
  private history: Array<{ key: string; weight: number }> = [];
  constructor(private readonly windowSize = 9, private readonly minimumVotes = 3) {}
  push(key: TonalKey | null): TonalKey | null {
    if (key) this.history.push({ key: key.tonic + ":" + key.mode, weight: Math.max(0.01, key.confidence) });
    if (this.history.length > this.windowSize) this.history.shift();
    const totals = new Map<string, number>();
    for (const item of this.history) totals.set(item.key, (totals.get(item.key) ?? 0) + item.weight);
    const winner = [...totals.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!winner || (totals.get(winner[0]) ?? 0) < this.minimumVotes * 0.01) return null;
    const [tonic, mode] = winner[0].split(":");
    const matching = this.history.filter(x => x.key === winner[0]);
    return { tonic, mode: mode as "major" | "minor", score: mean(matching.map(x => x.weight)), confidence: Math.min(1, winner[1] / this.history.reduce((s, x) => s + x.weight, 0)) };
  }
  reset(): void { this.history = []; }
}

export class TonalidadezAudioEngine {
  private stabilizer = new AdaptiveStabilizer();
  constructor(public mode: AnalysisMode = "hybrid") {}
  analyze(input: Float32Array, sampleRate: number): AudioAnalysis {
    const vocalSamples = this.mode === "instrumental" ? null : vocalBandpass(input, sampleRate);
    const samples = this.mode === "vocal" && vocalSamples ? vocalSamples : input;
    const rms = Math.sqrt(input.reduce((sum, value) => sum + value * value, 0) / Math.max(1, input.length));
    const db = 20 * Math.log10(Math.max(rms, 1e-8));\n    if (db < noiseGateDb) return { rms, db, chroma: Array(12).fill(0), key: this.stableKey, pitch: null, chord: this.currentChord(), gated: true };\n    const instrumentalChroma = calculateChroma(input, sampleRate);
    const vocalChroma = vocalSamples ? calculateChroma(vocalSamples, sampleRate) : null;
    const chroma = this.mode === "hybrid" && vocalChroma
      ? instrumentalChroma.map((value, index) => (value + vocalChroma[index]) / 2)
      : this.mode === "vocal" && vocalChroma
        ? vocalChroma
        : instrumentalChroma;
    const rawKey = estimateKey(chroma);
    return {
      rms,
      db: 20 * Math.log10(Math.max(rms, 1e-8)),
      chroma,
      key: this.stabilizer.push(rawKey),
      pitch: detectPitch(samples, sampleRate),
      chord: estimateChord(chroma)
    };
  }
  reset(): void { this.stabilizer.reset(); }
}
