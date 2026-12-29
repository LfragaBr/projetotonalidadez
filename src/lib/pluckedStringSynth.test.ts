import { describe, expect, it } from "vitest";
import { createKarplusStrongSamples, noteFrequency } from "./pluckedStringSynth";

describe("plucked string synthesizer", () => {
  it("calculates equal-tempered frequencies from the adjustable A4 reference", () => {
    expect(noteFrequency("A4")).toBe(440);
    expect(noteFrequency("A2")).toBeCloseTo(110, 8);
    expect(noteFrequency("B0")).toBeCloseTo(30.8677, 3);
    expect(noteFrequency("E1")).toBeCloseTo(41.2034, 3);
    expect(noteFrequency("A4", 432)).toBe(432);
    expect(noteFrequency("A2", 432)).toBeCloseTo(108, 8);
  });

  it("generates a 2.2 second finite Karplus–Strong waveform", () => {
    const samples = createKarplusStrongSamples(110, 48000);
    expect(samples).toHaveLength(105600);
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(Math.max(...Array.from(samples.slice(0, 2000), Math.abs))).toBeGreaterThan(0.01);
  });

  it("supports low bass fundamentals without invalid samples", () => {
    const samples = createKarplusStrongSamples(noteFrequency("B0"), 48000);
    expect(samples.length).toBe(105600);
    expect(samples.every(Number.isFinite)).toBe(true);
  });

  it("rejects malformed notes and impossible frequencies", () => {
    expect(() => noteFrequency("H2")).toThrow();
    expect(() => createKarplusStrongSamples(0, 48000)).toThrow();
  });
});
