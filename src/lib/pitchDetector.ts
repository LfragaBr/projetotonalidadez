import { PitchDetector } from "pitchy";

const BUFFER_SIZE = 8192;
const MIN_CLARITY = 0.85;

export class ProfessionalPitchDetector {
  private readonly detector = PitchDetector.forFloat32Array(BUFFER_SIZE);
  private readonly input = new Float32Array(BUFFER_SIZE);
  private smoothedLogFrequency: number | null = null;

  reset(): void { this.smoothedLogFrequency = null; }

  detect(samples: Float32Array, sampleRate: number, noiseGateDb = -50): { frequency: number; clarity: number } | null {
    if (!(samples instanceof Float32Array) || samples.length < BUFFER_SIZE || !Number.isFinite(sampleRate) || sampleRate <= 0 || sampleRate < 4000) return null;
    let energy = 0;
    const offset = samples.length - BUFFER_SIZE;
    for (let i = 0; i < BUFFER_SIZE; i++) {
      const raw = samples[offset + i] ?? 0;
      const value = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
      this.input[i] = value;
      energy += value * value;
    }
    const db = 20 * Math.log10(Math.max(Math.sqrt(energy / BUFFER_SIZE), 1e-8));
    const safeNoiseGateDb = Number.isFinite(noiseGateDb) ? noiseGateDb : -50;
    if (db < safeNoiseGateDb) { this.reset(); return null; }
    let result: [number, number];
    try { result = this.detector.findPitch(this.input, sampleRate); } catch { return null; }
    const [frequency, clarity] = result;
    if (!Number.isFinite(frequency) || frequency < 25 || frequency > Math.min(4200, sampleRate / 2) || !Number.isFinite(clarity) || clarity < MIN_CLARITY) return null;
    const safeClarity = Math.max(0, Math.min(1, clarity));
    const measured = Math.log(frequency);
    const alpha = this.smoothedLogFrequency === null ? 1 : 0.34;
    this.smoothedLogFrequency = this.smoothedLogFrequency === null ? measured : this.smoothedLogFrequency + alpha * (measured - this.smoothedLogFrequency);
    const smoothed = Math.exp(this.smoothedLogFrequency);
    if (!Number.isFinite(smoothed) || smoothed <= 0) { this.reset(); return null; }
    return { frequency: smoothed, clarity: safeClarity };
  }
}

export const PITCH_DETECTOR_BUFFER_SIZE = BUFFER_SIZE;
export const PITCH_DETECTOR_MIN_CLARITY = MIN_CLARITY;
