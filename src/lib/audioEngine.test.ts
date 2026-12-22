import { describe, expect, it } from "vitest";
import { fft, estimateKey, estimateChord, detectPitch, REFERENCE_A4_HZ, TonalidadezAudioEngine } from "./audioEngine";

describe("audio engine primitives", () => {
  it("transforms a unit impulse", () => {
    const real = [1, 0, 0, 0], imag = [0, 0, 0, 0];
    fft(real, imag);
    expect(real.every(v => Math.abs(v - 1) < 1e-9)).toBe(true);
  });
  it("returns no key for silence", () => {
    expect(estimateKey(Array(12).fill(0))).toBeNull();
  });
  it("uses the universal A4 reference", () => { expect(REFERENCE_A4_HZ).toBe(440); });
  it("freezes tonal detection below the noise gate", () => {
    const engine = new TonalidadezAudioEngine("instrumental");
    const silent = new Float32Array(4096);
    const result = engine.analyze(silent, 48000, -45);
    expect(result.gated).toBe(true); expect(result.key).toBeNull();
  });
  it("labels a single pitch as a note, not a seventh chord", () => { const chroma=Array(12).fill(0); chroma[0]=1; expect(estimateChord(chroma)).toBe("Nota: C"); });
  it("holds the noise gate open for 800 ms after a note decays", () => { const engine=new TonalidadezAudioEngine("instrumental"); const tone=new Float32Array(2048); for(let i=0;i<tone.length;i++)tone[i]=0.2*Math.sin(2*Math.PI*220*i/48000); expect(engine.analyze(tone,48000,-50,1000).gated).toBe(false); const silence=new Float32Array(2048); expect(engine.analyze(silence,48000,-50,1500).gated).toBe(false); expect(engine.analyze(silence,48000,-50,1901).gated).toBe(true); });
  it("counts only valid active audio toward the silent 90-second calibration", () => {
    const engine = new TonalidadezAudioEngine("instrumental");
    const tone = new Float32Array(2048);
    for (let i = 0; i < tone.length; i++) tone[i] = 0.2 * Math.sin(2 * Math.PI * 220 * i / 48000);
    for (let frame = 0; frame < 359; frame++) {
      const result = engine.analyze(tone, 48000, -50, 1000 + frame * 250, 0.25);
      expect(result.phase).toBe("listening");
      expect(result.key).toBeNull();
    }
    const silence = new Float32Array(2048);
    expect(engine.analyze(silence, 48000, -50, 200000, 10).phase).toBe("listening");
    expect(engine.analyze(tone, 48000, -50, 200001, 0.25).phase).toBe("final");
  });
  it("detects a 440 Hz sine", () => {
    const sr = 8000, data = new Float32Array(2048);
    for (let i = 0; i < data.length; i++) data[i] = Math.sin(2 * Math.PI * 440 * i / sr);
    const pitch = detectPitch(data, sr, 400, 480);
    expect(pitch?.frequency).toBeGreaterThan(400);
    expect(pitch?.frequency).toBeLessThan(480);
  });
});
