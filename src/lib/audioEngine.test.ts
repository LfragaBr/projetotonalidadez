import { describe, expect, it } from "vitest";
import { Chord, Key, Note, Scale } from "tonal";
import { generateHarmonicField } from "./musicTheory";
import { fft, estimateKey, scoreKeyForTonic, estimateChord, detectPitch, calculateHpcp, HPCP_CONFIG, REFERENCE_A4_HZ, TonalidadezAudioEngine, resolveRelativeMajorMinorTie } from "./audioEngine";
import { ProfessionalPitchDetector } from "./pitchDetector";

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
  it("does not finalize internally before the user-selected lock time", () => {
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
    expect(engine.analyze(tone, 48000, -50, 200001, 0.25).phase).toBe("listening");
    expect(engine.finalizeNow()).not.toBeNull();
    expect(engine.analyze(tone, 48000, -50, 200002, 0.25).phase).toBe("final");
  });

  it("resolve universal relative-major ties for all twelve pitch classes", () => {
    const names = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
    const cases = [
      { major: 0, minor: 9 }, { major: 1, minor: 10 }, { major: 2, minor: 11 },
      { major: 3, minor: 0 }, { major: 4, minor: 1 }, { major: 5, minor: 2 },
      { major: 6, minor: 3 }, { major: 7, minor: 4 }, { major: 8, minor: 5 },
      { major: 9, minor: 6 }, { major: 10, minor: 7 }, { major: 11, minor: 8 }
    ];
    for (const { major, minor } of cases) {
      const chroma = Array(12).fill(0.01);
      chroma[(major + 11) % 12] = 0.3;
      chroma[(major + 8) % 12] = 0.02;
      const chords = new Map<string, number>([
        [names[major], 5], [names[(major + 5) % 12], 4], [names[(major + 7) % 12], 4],
        [names[minor] + "m", 2], [names[(major + 4) % 12], 2]
      ]);
      const result = resolveRelativeMajorMinorTie([
        { tonic: names[minor], mode: "minor", score: 0.82, confidence: 0.8 },
        { tonic: names[major], mode: "major", score: 0.80, confidence: 0.8 }
      ], chroma, chords, major, major);
      expect(result?.tonic).toBe(names[major]);
      expect(result?.mode).toBe("major");
    }
  });
  it.each([
    ["C", "Am"], ["D", "Bm"], ["G", "Em"], ["A", "F#m"]
  ])("prefers %s Maior over its relative minor %s", (majorName, minorName) => {
    const names = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
    const major = names.indexOf(majorName);
    
    const chroma = Array(12).fill(0.01);
    chroma[(major + 11) % 12] = 0.3;
    chroma[(major + 8) % 12] = 0.02;
    const result = resolveRelativeMajorMinorTie([
      { tonic: minorName.slice(0,-1), mode: "minor", score: 0.83, confidence: 0.8 },
      { tonic: majorName, mode: "major", score: 0.81, confidence: 0.8 }
    ], chroma, new Map([[majorName, 5], [names[(major+5)%12], 4], [names[(major+7)%12], 4]]), major, major);
    expect(result?.tonic).toBe(majorName);
    expect(result?.mode).toBe("major");
  });


  it("uses TonalJS for note, scale, key and chord theory", () => {
    expect(Note.freq("A4")).toBe(440);
    expect(Scale.get("C major").notes).toEqual(["C","D","E","F","G","A","B"]);
    expect(Key.majorKey("C").triads).toEqual(["C","Dm","Em","F","G","Am","Bdim"]);
    expect(Chord.detect(["C","E","G"])[0]).toBe("CM");
  });

  it("builds major and natural/harmonic minor fields through TonalJS", () => {
    expect(generateHarmonicField("C", "major").chords.map(chord => chord.name)).toEqual(["C","Dm","Em","F","G","Am","B°"]);
    expect(generateHarmonicField("A", "naturalMinor").chords.map(chord => chord.name)).toEqual(["Am","B°","C","Dm","Em","F","G"]);
    expect(generateHarmonicField("A", "harmonicMinor").chords[4]?.name).toBe("E");
  });
  it("detects a triad through TonalJS chord recognition", () => {
    const chroma=Array(12).fill(0);
    chroma[0]=0.34;chroma[4]=0.33;chroma[7]=0.33;
    expect(estimateChord(chroma)).toBe("C");
  });

  it("exposes the TypeScript HPCP industry configuration", () => {
    expect(HPCP_CONFIG).toEqual({ harmonics: 5, minFrequencyHz: 40, maxFrequencyHz: 4000, referenceFrequencyHz: 440, spectralNoiseFloor: 0.015, harmonicSuppressionCents: 32 });
    const sampleRate=48000,signal=new Float32Array(8192);
    for(let i=0;i<signal.length;i++)signal[i]=0.4*Math.sin(2*Math.PI*440*i/sampleRate);
    const profile=calculateHpcp(signal,sampleRate);
    expect(profile).toHaveLength(12);
    expect(profile.reduce((sum,value)=>sum+value,0)).toBeCloseTo(1,5);
    expect(profile[9]).toBeGreaterThan(profile[0]);
  });

  it("attenuates harmonics of a strong fundamental in the HPCP", () => {
    const sr = 48000, data = new Float32Array(8192);
    for (let i = 0; i < data.length; i++) data[i] = 0.35 * Math.sin(2 * Math.PI * 110 * i / sr) + 0.9 * Math.sin(2 * Math.PI * 220 * i / sr) + 0.55 * Math.sin(2 * Math.PI * 330 * i / sr) + 0.35 * Math.sin(2 * Math.PI * 440 * i / sr);
    const profile = calculateHpcp(data, sr);
    expect(profile[9]).toBeGreaterThan(profile[4]);
  });

  it("keeps weak spectral bins below the relative noise floor", () => {
    const sr = 48000, data = new Float32Array(8192);
    for (let i = 0; i < data.length; i++) data[i] = Math.sin(2 * Math.PI * 440 * i / sr) + 0.002 * Math.sin(2 * Math.PI * 523.25 * i / sr);
    const profile = calculateHpcp(data, sr);
    expect(profile[9]).toBeGreaterThan(0.98);
    expect(profile[0]).toBeLessThan(0.02);
  });

  it("scores a tonic against the current chroma profile", () => {
    const chroma = [0.4,0.05,0.1,0.03,0.3,0.2,0.04,0.35,0.02,0.25,0.03,0.1];
    expect(scoreKeyForTonic(chroma, "C", "major")).toBeGreaterThan(scoreKeyForTonic(chroma, "F#", "major"));
  });

  it("smooths instant chroma changes instead of switching in one frame", () => {
    const engine = new TonalidadezAudioEngine("instrumental");
    const a = new Float32Array(4096), c = new Float32Array(4096);
    for (let i = 0; i < a.length; i++) { a[i] = 0.2 * Math.sin(2 * Math.PI * 440 * i / 48000); c[i] = 0.2 * Math.sin(2 * Math.PI * 523.25 * i / 48000); }
    let result = engine.analyze(a, 48000, -50, 1000, 0.04);
    for (let frame = 1; frame < 12; frame++) result = engine.analyze(a, 48000, -50, 1000 + frame * 40, 0.04);
    result = engine.analyze(c, 48000, -50, 1480, 0.04);
    expect(result.chroma[9]).toBeGreaterThan(result.chroma[0]);
  });

  it("detects low bass fundamentals with normalized autocorrelation", () => {
    const sr = 48000, data = new Float32Array(8192);
    for (let i = 0; i < data.length; i++) data[i] = 0.35 * Math.sin(2 * Math.PI * 30.87 * i / sr) + 0.2 * Math.sin(2 * Math.PI * 61.74 * i / sr) + 0.1 * Math.sin(2 * Math.PI * 92.61 * i / sr);
    const pitch = detectPitch(data, sr, 27.5, 120);
    expect(pitch?.frequency).toBeGreaterThan(29);
    expect(pitch?.frequency).toBeLessThan(33);
    expect(pitch?.clarity).toBeGreaterThan(0.8);
  });

  it("detects a 440 Hz sine", () => {
    const sr = 8000, data = new Float32Array(2048);
    for (let i = 0; i < data.length; i++) data[i] = Math.sin(2 * Math.PI * 440 * i / sr);
    const pitch = detectPitch(data, sr, 400, 480);
    expect(pitch?.frequency).toBeGreaterThan(400);
    expect(pitch?.frequency).toBeLessThan(480);
  });
});
