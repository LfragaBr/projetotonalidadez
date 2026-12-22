export type ListeningMode = "instrumental" | "vocal" | "hybrid";
export type NotationSystem = "american" | "latin";
export type AudioSourceType = "microphone" | "url" | "file";
export type StabilizerPreset = "2s" | "5s" | "10s";
export type MusicalMode = "major" | "naturalMinor" | "harmonicMinor";

export interface KeyDetectionResult {
  tonic: string;
  mode: "major" | "minor";
  score: number;
  confidence: number;
  detectedAt: number;
}

export interface ChordDegree {
  degree: string;
  degreeNumber: number;
  numeral: string;
  name: string;
  root: string;
  quality: "major" | "minor" | "diminished" | "augmented";
  notes: string[];
  intervals: number[];
}

export interface HarmonicField {
  tonic: string;
  mode: MusicalMode;
  name: string;
  chords: ChordDegree[];
  relativeKey: { tonic: string; mode: "major" | "minor"; name: string };
}

export interface ModulationEvent {
  id: string;
  from: KeyDetectionResult | null;
  to: KeyDetectionResult;
  timestamp: number;
  confidence: number;
}

export interface TunerData {
  frequency: number;
  midi: number;
  note: string;
  cents: number;
  clarity: number;
  inTune: boolean;
}

export interface CircleOfFifthsEntry {
  tonic: string;
  majorKey: string;
  minorKey: string;
  signature: string[];
  accidentals: number;
  accidentalType: "sharp" | "flat" | "none";
  angle: number;
  order: number;
}

export interface AudioLevelData {
  rms: number;
  db: number;
}

export interface AudioInputDevice { deviceId: string; label: string; }

export interface TonalAnalyzerState {
  isRunning: boolean;
  isLocked: boolean;
  listeningMode: ListeningMode;
  stabilizerPreset: StabilizerPreset;
  microphoneGain: number;
  noiseGateDb: number;
  signalGated: boolean;
  audioInputDevices: AudioInputDevice[];
  selectedAudioInputId: string;
  currentKey: KeyDetectionResult | null;
  tuner: TunerData | null;
  levels: AudioLevelData;
  chroma: number[];
  spectrum: number[];
  currentChord: string | null;
  modulationTimeline: ModulationEvent[];
  sourceType: AudioSourceType | null;
  error: string | null;
}
