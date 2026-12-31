import { Chord, Key, Note, Scale } from "tonal";
import type {
  ChordDegree,
  CircleOfFifthsEntry,
  HarmonicField,
  MusicalMode,
  NotationSystem,
  KeyDetectionResult,
  ModulationEvent
} from "@/types/music";

export const REFERENCE_A4_HZ = 440;

export function frequencyToMidi(frequencyHz: number): number {
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) throw new RangeError("A frequência deve ser positiva e finita.");
  const midi = 69 + 12 * Math.log2(frequencyHz / REFERENCE_A4_HZ);
  if (!Number.isFinite(midi)) throw new RangeError("A frequência está fora do intervalo MIDI representável.");
  return midi;
}

export function midiToFrequency(midi: number): number {
  if (!Number.isFinite(midi)) throw new RangeError("O MIDI deve ser finito.");
  const frequency = REFERENCE_A4_HZ * Math.pow(2, (midi - 69) / 12);
  if (!Number.isFinite(frequency) || frequency <= 0) throw new RangeError("A frequência calculada está fora do intervalo numérico.");
  return frequency;
}

export function createModulationEvent(
  from: KeyDetectionResult | null,
  to: KeyDetectionResult,
  timestamp: number,
  elapsedMs: number
): ModulationEvent {
  const safeTimestamp = Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : Date.now();
  const safeElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  return {
    id: `${from ? from.tonic + "-" + from.mode : "initial"}-${to.tonic}-${safeTimestamp}`,
    from,
    to,
    timestamp: safeTimestamp,
    elapsedMs: safeElapsed,
    confidence: Number.isFinite(to.confidence) ? Math.max(0, Math.min(1, to.confidence)) : 0
  };
}

const CHROMATIC = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const LATIN = ["Dó", "Dó#", "Ré", "Ré#", "Mi", "Fá", "Fá#", "Sol", "Sol#", "Lá", "Lá#", "Si"] as const;
const ENHARMONIC: Record<string, number> = {
  C: 0, "B#": 0, "C#": 1, Db: 1, "D": 2, "D#": 3, Eb: 3, E: 4, Fb: 4,
  "E#": 5, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10,
  Bb: 10, B: 11, Cb: 11
};
const LATIN_TO_AMERICAN: Record<string, string> = {
  "DÓ": "C", "DÓ#": "C#", "RÉ": "D", "RÉ#": "D#", "MI": "E",
  "FÁ": "F", "FÁ#": "F#", "SOL": "G", "SOL#": "G#", "LÁ": "A",
  "LÁ#": "A#", "SI": "B"
};
const FIFTHS = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"];
const SHARP_ORDER = ["F#", "C#", "G#", "D#", "A#", "E#", "B#"];
const FLAT_ORDER = ["Bb", "Eb", "Ab", "Db", "Gb", "Cb", "Fb"];
const SIGNATURE_COUNTS: Record<string, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7
};

function normalizeNote(note: string): string {
  if (typeof note !== "string" || !note.trim()) throw new RangeError("Nota musical inválida.");
  const cleaned = note.trim().replace(/♯/g, "#").replace(/♭/g, "b");
  const upper = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  const latin = LATIN_TO_AMERICAN[upper.toLocaleUpperCase("pt-BR")];
  return latin ?? upper;
}

export function noteToPitchClass(note: string): number {
  const normalized = normalizeNote(note);
  const tonalPitch = Note.get(normalized).chroma;
  const pitch = tonalPitch ?? ENHARMONIC[normalized];
  if (pitch === undefined || pitch === null) throw new RangeError(`Nota musical inválida: ${note}`);
  return pitch;
}

export function pitchClassToNote(pitchClass: number, notation: NotationSystem = "american"): string {
  if (!Number.isInteger(pitchClass)) throw new RangeError("A classe de altura deve ser um inteiro.");
  const index = ((pitchClass % 12) + 12) % 12;
  return notation === "latin" ? LATIN[index] : CHROMATIC[index];
}

export function convertNotation(note: string, notation: NotationSystem): string {
  return pitchClassToNote(noteToPitchClass(note), notation);
}

export function transposeNote(note: string, semitones: number, notation: NotationSystem = "american"): string {
  if (!Number.isInteger(semitones) || Math.abs(semitones) > 12) {
    throw new RangeError("A transposição deve ser um número inteiro entre -12 e +12 semitons.");
  }
  return pitchClassToNote(noteToPitchClass(note) + semitones, notation);
}

function chordQuality(intervals: number[]): ChordDegree["quality"] {
  const signature = intervals.join(",");
  if (signature === "0,4,8") return "augmented";
  if (signature === "0,3,6") return "diminished";
  if (signature === "0,3,7") return "minor";
  return "major";
}

function romanNumeral(degree: number, quality: ChordDegree["quality"]): string {
  const upper = ["I", "II", "III", "IV", "V", "VI", "VII"][degree];
  const numeral = quality === "major" || quality === "augmented" ? upper : upper.toLowerCase();
  return quality === "diminished" ? `${numeral}°` : quality === "augmented" ? `${numeral}+` : numeral;
}

/** Retorna a tônica maior relativa de uma tônica menor, usando classe de altura 0..11. */
export function relativeMajorPitchClass(minorRoot: number): number {
  if (!Number.isInteger(minorRoot)) throw new RangeError("A tônica deve ser uma classe de altura inteira.");
  return ((minorRoot + 3) % 12 + 12) % 12;
}

/** Confirma se duas tônicas formam o par relativo Maior (I) / menor (vi). */
export function isRelativeMajorMinorPair(majorRoot: number, minorRoot: number): boolean {
  if (!Number.isInteger(majorRoot) || !Number.isInteger(minorRoot)) return false;
  return ((majorRoot % 12) + 12) % 12 === ((minorRoot + 3) % 12 + 12) % 12;
}

export function getRelativeKey(tonic: string, mode: "major" | "minor"): { tonic: string; mode: "major" | "minor"; name: string } {
  const pitch = noteToPitchClass(tonic);
  const relativePitch = (pitch + (mode === "major" ? 9 : 3)) % 12;
  const relativeMode = mode === "major" ? "minor" : "major";
  const relativeTonic = pitchClassToNote(relativePitch);
  return { tonic: relativeTonic, mode: relativeMode, name: `${relativeTonic} ${relativeMode === "major" ? "Maior" : "Menor"}` };
}

export function generateHarmonicField(
  tonic: string,
  mode: MusicalMode = "major",
  notation: NotationSystem = "american"
): HarmonicField {
  const normalizedTonic = pitchClassToNote(noteToPitchClass(tonic));
  const scaleName = mode === "major" ? "major" : mode === "naturalMinor" ? "natural minor" : "harmonic minor";
  const tonalScale = Scale.get(`${normalizedTonic} ${scaleName}`);
  const triads = mode === "major"
    ? Key.majorKey(normalizedTonic).triads
    : mode === "naturalMinor"
      ? Key.minorKey(normalizedTonic).natural.triads
      : Key.minorKey(normalizedTonic).harmonic.triads;
  const scaleNotes = tonalScale.notes;
  const tonicPitch = noteToPitchClass(normalizedTonic);
  const chords: ChordDegree[] = triads.map((chordName, degree) => {
    const chord = Chord.get(chordName);
    const chordNotes = chord.notes.length ? chord.notes : scaleNotes.filter((_, index) => index % 2 === degree % 2).slice(0, 3);
    const notePitches = chordNotes.slice(0, 3).map(note => Note.get(note).chroma ?? 0);
    const rootPitch = Note.get(chord.tonic || chordNotes[0] || normalizedTonic).chroma ?? tonicPitch;
    const intervals = notePitches.map(pitch => (pitch - rootPitch + 12) % 12);
    const quality = chordQuality(intervals);
    const numeral = romanNumeral(degree, quality);
    const root = pitchClassToNote(rootPitch, notation);
    const notes = chordNotes.slice(0, 3).map(note => pitchClassToNote(Note.get(note).chroma ?? 0, notation));
    const suffix = quality === "minor" ? "m" : quality === "diminished" ? "°" : quality === "augmented" ? "+" : "";
    return {
      degree: `${degree + 1}º`,
      degreeNumber: degree + 1,
      numeral,
      name: `${root}${suffix}`,
      root,
      quality,
      notes,
      intervals
    };
  });
  const relative = getRelativeKey(normalizedTonic, mode === "major" ? "major" : "minor");
  const modeName = mode === "major" ? "Maior" : mode === "naturalMinor" ? "Menor Natural" : "Menor Harmônica";
  return {
    tonic: pitchClassToNote(tonicPitch, notation),
    mode,
    name: `${pitchClassToNote(tonicPitch, notation)} ${modeName}`,
    chords,
    relativeKey: { ...relative, tonic: pitchClassToNote(noteToPitchClass(relative.tonic), notation) }
  };
}

export function transposeHarmonicField(
  tonic: string,
  mode: MusicalMode,
  semitones: number,
  notation: NotationSystem = "american"
): HarmonicField {
  if (!Number.isInteger(semitones) || Math.abs(semitones) > 12) {
    throw new RangeError("A transposição deve ser um número inteiro entre -12 e +12 semitons.");
  }
  return generateHarmonicField(transposeNote(tonic, semitones), mode, notation);
}

export function transposeKeyAndField(
  tonic: string,
  mode: MusicalMode,
  semitones: number,
  notation: NotationSystem = "american"
): { tonic: string; field: HarmonicField } {
  const transposedTonic = transposeNote(tonic, semitones, notation);
  return { tonic: transposedTonic, field: generateHarmonicField(transposedTonic, mode, notation) };
}


export function getCommonProgressions(tonic: string, mode: MusicalMode = "major", notation: NotationSystem = "american"): Array<{ label: string; chords: string[] }> {
  const field = generateHarmonicField(tonic, mode, notation);
  const patterns = [
    { label: "I – V – vi – IV", degrees: [0, 4, 5, 3] },
    { label: "ii – V – I", degrees: [1, 4, 0] },
    { label: "vi – IV – I – V", degrees: [5, 3, 0, 4] }
  ];
  return patterns.map(pattern => ({ label: pattern.label, chords: pattern.degrees.map(index => field.chords[index]?.name ?? "—") }));
}

export const CIRCLE_OF_FIFTHS: readonly CircleOfFifthsEntry[] = FIFTHS.map((tonic, index) => {
  const count = SIGNATURE_COUNTS[tonic] ?? 0;
  const accidentals = count > 0 ? SHARP_ORDER.slice(0, count) : count < 0 ? FLAT_ORDER.slice(0, -count) : [];
  const minorPitch = (noteToPitchClass(tonic) + 9) % 12;
  return {
    tonic,
    majorKey: `${tonic} Maior`,
    minorKey: `${pitchClassToNote(minorPitch)} Menor`,
    signature: accidentals,
    accidentals: count,
    accidentalType: count > 0 ? "sharp" : count < 0 ? "flat" : "none",
    angle: index * 30 - 90,
    order: index + 1
  };
});

export function getCircleOfFifths(notation: NotationSystem = "american"): CircleOfFifthsEntry[] {
  return CIRCLE_OF_FIFTHS.map(entry => ({
    ...entry,
    tonic: convertNotation(entry.tonic, notation),
    majorKey: `${convertNotation(entry.tonic, notation)} Maior`,
    minorKey: `${convertNotation(entry.minorKey.split(" ")[0], notation)} Menor`
  }));
}
