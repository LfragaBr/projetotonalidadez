import { describe, expect, it } from "vitest";
import { fft, estimateKey, detectPitch, REFERENCE_A4_HZ, TonalidadezAudioEngine } from "./audioEngine";

describe("audio engine primitives", () => {
  it("transforms a unit impulse", () => {
    const real = [1, 0, 0, 0], imag = [0, 0, 0, 0];
    fft(real, imag);
    expect(real.every(v => Math.abs(v - 1) < 1e-9)).toBe(true);
  });
  it("returns no key for silence", () => {
    expect(estimateKey(Array(12).fill(0))).toBeNull();
  });
  it("uses the universal A4 reference", () => { expect(REFERENCE_A4_HZ).toBe(440); });\n  it("freezes tonal detection below the noise gate", () => {\n    const engine = new TonalidadezAudioEngine("instrumental");\n    const silent = new Float32Array(4096);\n    const result = engine.analyze(silent, 48000, -45);\n    expect(result.gated).toBe(true); expect(result.key).toBeNull();\n  });\n  it("detects a 440 Hz sine", () => {
    const sr = 8000, data = new Float32Array(2048);
    for (let i = 0; i < data.length; i++) data[i] = Math.sin(2 * Math.PI * 440 * i / sr);
    const pitch = detectPitch(data, sr, 400, 480);
    expect(pitch?.frequency).toBeGreaterThan(400);
    expect(pitch?.frequency).toBeLessThan(480);
  });
});
