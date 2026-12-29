"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TonalidadezAudioEngine, type AnalysisMode, type AudioAnalysis } from "@/lib/audioEngine";
import { ProfessionalPitchDetector } from "@/lib/pitchDetector";
import type {
  AudioInputDevice,
  AudioSourceType,
  KeyDetectionResult,
  ListeningMode,
  ModulationEvent,
  StabilizerPreset,
  TonalAnalyzerState,
  TunerData
} from "@/types/music";

const PRESET_MS: Record<StabilizerPreset, number> = { "2s": 2000, "5s": 5000, "10s": 10000 };
const MIN_MODULATION_CONFIDENCE = 0.2;
const STABILITY_CONFIRM_MS = 1200;
const MAX_TIMELINE_EVENTS = 100;
const TARGET_LOCK_OPTIONS = [15, 30, 60, 90, 120] as const;
export type TargetLockSeconds = typeof TARGET_LOCK_OPTIONS[number];
const TARGET_LOCK_STORAGE_KEY = "tonalidadez-target-lock-seconds";
const ELEMENT_SOURCES = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

export interface UseTonalAnalyzerOptions {
  targetFps?: number;
  initialMode?: ListeningMode;
  initialPreset?: StabilizerPreset;
  onModulation?: (event: ModulationEvent) => void;
}
export interface TonalAnalyzerController extends TonalAnalyzerState {
  startMicrophone: () => Promise<void>;
  suppressMicrophoneCapture: (durationMs?: number) => void;
  connectAudioElement: (element: HTMLAudioElement, sourceType?: "url" | "file") => Promise<void>;
  connectMediaStream: (stream: MediaStream) => Promise<void>;
  stop: () => void;
  setListeningMode: (mode: ListeningMode) => void;
  setStabilizerPreset: (preset: StabilizerPreset) => void;
  setMicrophoneGain: (gain: number) => void;
  setNoiseGateDb: (db: number) => void;
  refreshAudioInputDevices: () => Promise<void>;
  setSelectedAudioInputId: (deviceId: string) => void;
  toggleLockKey: () => void;
  resetHistory: () => void;
  finalizeNow: () => void;
  targetLockSeconds: TargetLockSeconds;
  setTargetLockSeconds: (seconds: TargetLockSeconds) => void;
  calibrationPhase: "listening" | "final";
}

function toEngineMode(mode: ListeningMode): AnalysisMode {
  return mode === "vocal" ? "vocal" : mode === "instrumental" ? "instrumental" : "hybrid";
}
function errorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return "Permissão para usar o microfone negada. Autorize o acesso nas configurações do navegador.";
    if (error.name === "NotFoundError") return "Nenhum microfone foi encontrado neste dispositivo.";
    if (error.name === "NotReadableError") return "O microfone está ocupado por outro aplicativo ou indisponível.";
  }
  return error instanceof Error ? error.message : "Não foi possível iniciar a captura de áudio.";
}
function keyIdentity(key: KeyDetectionResult | null): string | null {
  return key ? `${key.tonic}:${key.mode}` : null;
}
function mapAnalysis(result: AudioAnalysis): { key: KeyDetectionResult | null; tuner: TunerData | null } {
  const key = result.key ? { ...result.key, detectedAt: Date.now() } : null;
  const tuner = result.pitch ? {
    ...result.pitch,
    cents: Math.max(-50, Math.min(50, result.pitch.cents)),
    inTune: Math.abs(result.pitch.cents) <= 5
  } : null;
  return { key, tuner };
}

export function useTonalAnalyzer(options: UseTonalAnalyzerOptions = {}): TonalAnalyzerController {
  const { targetFps = 24, initialMode = "hybrid", initialPreset = "5s", onModulation } = options;
  const engineRef = useRef<TonalidadezAudioEngine | null>(null);
  const pitchDetectorRef = useRef<ProfessionalPitchDetector | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<AudioNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const frameRef = useRef<number | null>(null);
  const suppressMicrophoneUntilRef = useRef(0);
  const lastFrameRef = useRef(0);
  const lastAnalysisFrameRef = useRef(0);
  const accumulatedActiveMsRef = useRef(0);
  const targetLockSecondsRef = useRef<TargetLockSeconds>(90);
  const [targetLockSeconds, setTargetLockSecondsState] = useState<TargetLockSeconds>(90);
  const [targetLockStorageReady, setTargetLockStorageReady] = useState(false);
  const lastFrameTimeRef = useRef(0);
  const autoFinalizeTriggeredRef = useRef(false);
  const finalizeCallbackRef = useRef<() => void>(() => undefined);
  const candidateRef = useRef<{ id: string; since: number; key: KeyDetectionResult } | null>(null);
  const previousKeyRef = useRef<KeyDetectionResult | null>(null);
  const lockedKeyRef = useRef<KeyDetectionResult | null>(null);
  const historyRef = useRef<Array<{ key: string; at: number }>>([]);
  const callbackRef = useRef(onModulation);
  const [listeningMode, setListeningModeState] = useState<ListeningMode>(initialMode);
  const [stabilizerPreset, setStabilizerPresetState] = useState<StabilizerPreset>(initialPreset);
  const [microphoneGain, setMicrophoneGainState] = useState(1);
  const [noiseGateDb, setNoiseGateDbState] = useState(-50);
  const [signalGated, setSignalGated] = useState(false);
  const [calibrationPhase, setCalibrationPhase] = useState<"listening" | "final">("listening");
  const noiseGateRef = useRef(-50);
  const highpassRef = useRef<BiquadFilterNode | null>(null);
  const lowpassRef = useRef<BiquadFilterNode | null>(null);
  const [audioInputDevices, setAudioInputDevices] = useState<AudioInputDevice[]>([]);
  const [selectedAudioInputId, setSelectedAudioInputIdState] = useState("");
  const selectedInputRef = useRef("");
  const [isRunning, setIsRunning] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [currentKey, setCurrentKey] = useState<KeyDetectionResult | null>(null);
  const [tuner, setTuner] = useState<TunerData | null>(null);
  const [levels, setLevels] = useState({ rms: 0, db: -100 });
  const [chroma, setChroma] = useState<number[]>(Array(12).fill(0));
  const [spectrum, setSpectrum] = useState<number[]>([]);
  const [currentChord, setCurrentChord] = useState<string | null>(null);
  const [modulationTimeline, setModulationTimeline] = useState<ModulationEvent[]>([]);
  const [sourceType, setSourceType] = useState<AudioSourceType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const modeRef = useRef<ListeningMode>(initialMode);
  const presetRef = useRef<StabilizerPreset>(initialPreset);
  const lockedRef = useRef(false);
  const isRunningRef = useRef(false);
  const sourceTypeRef = useRef<AudioSourceType | null>(null);
  const startMicrophoneRef = useRef<() => Promise<void>>(async () => undefined);

  callbackRef.current = onModulation;
  modeRef.current = listeningMode;
  presetRef.current = stabilizerPreset;
  lockedRef.current = isLocked;
  isRunningRef.current = isRunning;
  sourceTypeRef.current = sourceType;

  const ensureContext = useCallback(async (): Promise<AudioContext> => {
    if (typeof window === "undefined") throw new Error("A captura de áudio só está disponível no navegador.");
    const context = contextRef.current ?? new AudioContext();
    contextRef.current = context;
    if (context.state === "suspended") await context.resume();
    return context;
  }, []);

  const stop = useCallback((): void => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    pitchDetectorRef.current?.reset();
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    try { sourceRef.current?.disconnect(); } catch { /* node may already be disconnected */ }
    try { gainRef.current?.disconnect(); } catch { /* node may already be disconnected */ }
    try { highpassRef.current?.disconnect(); } catch { /* node may already be disconnected */ }
    try { lowpassRef.current?.disconnect(); } catch { /* node may already be disconnected */ }
    sourceRef.current = null;
    gainRef.current = null;
    highpassRef.current = null;
    lowpassRef.current = null;
    analyserRef.current = null;
    setIsRunning(false);
    setSignalGated(false);
    setSourceType(null);
  }, []);

  const startAnalysisLoop = useCallback((type: AudioSourceType): void => {
    const context = contextRef.current;
    const analyser = analyserRef.current;
    if (!context || !analyser) return;
    const buffer = new Float32Array(analyser.fftSize);
    const frequencyBuffer = new Uint8Array(analyser.frequencyBinCount);
    const interval = 1000 / Math.max(8, Math.min(60, targetFps));
    const tick = (time: number): void => {
      frameRef.current = requestAnimationFrame(tick);
      if (time - lastFrameRef.current < interval) return;
      lastFrameRef.current = time;
      if (type === "microphone" && time < suppressMicrophoneUntilRef.current) {
        pitchDetectorRef.current?.reset();
        setTuner(null);
        setSignalGated(true);
        setLevels({ rms: 0, db: -100 });
        return;
      }
      analyser.getFloatTimeDomainData(buffer);
      const engine = engineRef.current ?? (engineRef.current = new TonalidadezAudioEngine(toEngineMode(listeningMode)));
      engine.mode = toEngineMode(modeRef.current);
      engine.setStabilizerWindow(PRESET_MS[presetRef.current]);
      const frameDeltaMs = lastFrameTimeRef.current > 0 ? Math.max(0, Math.min(250, time - lastFrameTimeRef.current)) : interval;
      lastFrameTimeRef.current = time;
      lastAnalysisFrameRef.current = time;
      const analysis = engine.analyze(buffer, context.sampleRate, noiseGateRef.current, Date.now(), frameDeltaMs / 1000);
      if (!analysis.gated) accumulatedActiveMsRef.current += frameDeltaMs;
      if (accumulatedActiveMsRef.current >= targetLockSecondsRef.current * 1000 && !autoFinalizeTriggeredRef.current) {
        autoFinalizeTriggeredRef.current = true;
        finalizeCallbackRef.current();
      }
      setCalibrationPhase(analysis.phase);
      setSignalGated(analysis.gated);
      analyser.getByteFrequencyData(frequencyBuffer);
      setSpectrum(Array.from(frequencyBuffer));
      setCurrentChord(analysis.chord);
      const mapped = mapAnalysis(analysis);
      const professionalPitch = (pitchDetectorRef.current ??= new ProfessionalPitchDetector()).detect(buffer, context.sampleRate, noiseGateRef.current);
      setLevels({ rms: analysis.rms, db: analysis.db });
      setChroma(analysis.chroma);
      setTuner(professionalPitch);
      const candidate = mapped.key;
      if (analysis.phase === "final" && candidate) { setCurrentKey(candidate); return; }
      if (!candidate || candidate.confidence < MIN_MODULATION_CONFIDENCE) return;
      const id = keyIdentity(candidate);
      if (lockedRef.current) {
        if (lockedKeyRef.current) setCurrentKey(lockedKeyRef.current);
        return;
      }
      const now = Date.now();
      const history = historyRef.current.filter(item => now - item.at <= PRESET_MS[presetRef.current]);
      history.push({ key: id ?? "", at: now });
      historyRef.current = history;
      const counts = new Map<string, number>();
      for (const item of history) counts.set(item.key, (counts.get(item.key) ?? 0) + 1);
      const winner = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!winner || winner[0] !== id || winner[1] < Math.max(2, Math.floor(history.length * 0.55))) return;
      setCurrentKey(candidate);
      if (candidateRef.current?.id !== id) candidateRef.current = { id: id ?? "", since: now, key: candidate };
      else candidateRef.current.key = candidate;
      const stable = candidateRef.current;
      if (stable && now - stable.since >= STABILITY_CONFIRM_MS && keyIdentity(previousKeyRef.current) !== stable.id) {
        const previous = previousKeyRef.current;
        previousKeyRef.current = stable.key;
        if (previous) {
          const event: ModulationEvent = {
            id: `${stable.id}-${now}`,
            from: previous,
            to: stable.key,
            timestamp: now,
            confidence: stable.key.confidence
          };
          setModulationTimeline(items => [...items, event].slice(-MAX_TIMELINE_EVENTS));
          callbackRef.current?.(event);
        }
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    setSourceType(type);
    setIsRunning(true);
    setError(null);
  }, [targetFps]);

  const refreshAudioInputDevices = useCallback(async (): Promise<void> => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      if (devices.filter(device => device.kind === "audioinput").every(device => !device.label)) {
        const permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        permissionStream.getTracks().forEach(track => track.stop());
        devices = await navigator.mediaDevices.enumerateDevices();
      }
      const inputs = devices.filter(device => device.kind === "audioinput").map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Entrada de áudio ${index + 1}`
      }));
      setAudioInputDevices(inputs);
      const saved = typeof localStorage !== "undefined" ? localStorage.getItem("tonalidadez-audio-input") ?? "" : "";
      const preferred = selectedInputRef.current || saved;
      const next = inputs.some(device => device.deviceId === preferred) ? preferred : (inputs[0]?.deviceId ?? "");
      selectedInputRef.current = next;
      setSelectedAudioInputIdState(next);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, []);

  const suppressMicrophoneCapture = useCallback((durationMs = 1800): void => {
    if (sourceTypeRef.current !== "microphone") return;
    const duration = Math.max(0, Math.min(5000, durationMs));
    suppressMicrophoneUntilRef.current = performance.now() + duration;
    pitchDetectorRef.current?.reset();
  }, []);

  const setSelectedAudioInputId = useCallback((deviceId: string): void => {
    selectedInputRef.current = deviceId;
    setSelectedAudioInputIdState(deviceId);
    try { localStorage.setItem("tonalidadez-audio-input", deviceId); } catch { /* storage may be unavailable */ }
  }, []);

  const startMicrophone = useCallback(async (): Promise<void> => {
    stop();
    try {
      const audioConstraints: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      if (selectedInputRef.current) audioConstraints.deviceId = { exact: selectedInputRef.current };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      streamRef.current = stream;
      const context = await ensureContext();
      const source = context.createMediaStreamSource(stream);
      const highpass = context.createBiquadFilter();
      highpass.type = "highpass"; highpass.frequency.value = 20; highpass.Q.value = 0.707;
      const lowpass = context.createBiquadFilter();
      lowpass.type = "lowpass"; lowpass.frequency.value = 4200; lowpass.Q.value = 0.707;
      const gain = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 8192;
      analyser.smoothingTimeConstant = 0;
      gain.gain.value = microphoneGain;
      source.channelCount = 2; source.channelCountMode = "max";
      analyser.channelCount = 1; analyser.channelCountMode = "explicit";
      source.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(gain);
      gain.connect(analyser);
      sourceRef.current = source;
      highpassRef.current = highpass; lowpassRef.current = lowpass;
      gainRef.current = gain;
      analyserRef.current = analyser;
      startAnalysisLoop("microphone");
    } catch (cause) {
      stop();
      setError(errorMessage(cause));
    }
  }, [ensureContext, microphoneGain, startAnalysisLoop, stop]);

  startMicrophoneRef.current = startMicrophone;

  const connectAudioElement = useCallback(async (element: HTMLAudioElement, type: "url" | "file" = "url"): Promise<void> => {
    stop();
    try {
      const context = await ensureContext();
      let source = ELEMENT_SOURCES.get(element);
      if (!source) {
        source = context.createMediaElementSource(element);
        ELEMENT_SOURCES.set(element, source);
      } else if (source.context !== context) {
        throw new Error("Este elemento de áudio já está conectado a outro AudioContext. Recarregue o elemento antes de reconectar.");
      }
      const highpass = context.createBiquadFilter();
      highpass.type = "highpass"; highpass.frequency.value = 20; highpass.Q.value = 0.707;
      const lowpass = context.createBiquadFilter();
      lowpass.type = "lowpass"; lowpass.frequency.value = 4200; lowpass.Q.value = 0.707;
      const gain = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;
      gain.gain.value = microphoneGain;
      source.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(gain);
      gain.connect(analyser);
      analyser.connect(context.destination);
      sourceRef.current = source;
      highpassRef.current = highpass; lowpassRef.current = lowpass;
      gainRef.current = gain;
      analyserRef.current = analyser;
      startAnalysisLoop(type);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [ensureContext, microphoneGain, startAnalysisLoop, stop]);

  const connectMediaStream = useCallback(async (stream: MediaStream): Promise<void> => {
    stop();
    try {
      if (!stream.getAudioTracks().length) throw new Error("Nenhuma faixa de áudio foi compartilhada. Marque a opção de compartilhar áudio da guia.");
      streamRef.current = stream;
      const context = await ensureContext();
      const source = context.createMediaStreamSource(stream);
      const highpass = context.createBiquadFilter();
      highpass.type = "highpass"; highpass.frequency.value = 20; highpass.Q.value = 0.707;
      const lowpass = context.createBiquadFilter();
      lowpass.type = "lowpass"; lowpass.frequency.value = 4200; lowpass.Q.value = 0.707;
      const gain = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 8192;
      analyser.smoothingTimeConstant = 0;
      gain.gain.value = microphoneGain;
      source.connect(highpass); highpass.connect(lowpass); lowpass.connect(gain); gain.connect(analyser);
      sourceRef.current = source; highpassRef.current = highpass; lowpassRef.current = lowpass;
      gainRef.current = gain; analyserRef.current = analyser;
      startAnalysisLoop("url");
      setError(null);
    } catch (cause) {
      stop(); setError(errorMessage(cause)); throw cause;
    }
  }, [ensureContext, microphoneGain, startAnalysisLoop, stop]);
  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem(TARGET_LOCK_STORAGE_KEY));
      if (TARGET_LOCK_OPTIONS.includes(stored as TargetLockSeconds)) {
        const value = stored as TargetLockSeconds;
        targetLockSecondsRef.current = value;
        setTargetLockSecondsState(value);
      }
    } catch { /* localStorage pode estar indisponível ou bloqueado */ }
    setTargetLockStorageReady(true);
  }, []);

  useEffect(() => {
    if (!targetLockStorageReady) return;
    try { window.localStorage.setItem(TARGET_LOCK_STORAGE_KEY, String(targetLockSeconds)); }
    catch { /* persistência opcional quando o storage está bloqueado */ }
  }, [targetLockSeconds, targetLockStorageReady]);

  useEffect(() => {
    void refreshAudioInputDevices();
    const mediaDevices = navigator.mediaDevices;
    const onDeviceChange = (): void => { void refreshAudioInputDevices(); };
    mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    return () => mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
  }, [refreshAudioInputDevices]);

  useEffect(() => {
    if (isRunningRef.current && sourceTypeRef.current === "microphone") void startMicrophoneRef.current();
  }, [selectedAudioInputId]);

  const setListeningMode = useCallback((mode: ListeningMode): void => {
    setListeningModeState(mode);
    if (engineRef.current) engineRef.current.mode = toEngineMode(mode);
  }, []);
  const setStabilizerPreset = useCallback((preset: StabilizerPreset): void => {
    setStabilizerPresetState(preset);
    historyRef.current = [];
    candidateRef.current = null;
  }, []);
  const setTargetLockSeconds = useCallback((seconds: TargetLockSeconds): void => {
    if (!TARGET_LOCK_OPTIONS.includes(seconds)) return;
    targetLockSecondsRef.current = seconds;
    setTargetLockSecondsState(seconds);
    accumulatedActiveMsRef.current = 0;
    autoFinalizeTriggeredRef.current = false;
  }, []);

  const setNoiseGateDb = useCallback((db: number): void => {
    const safe = Math.max(-60, Math.min(-25, db));
    noiseGateRef.current = safe;
    setNoiseGateDbState(safe);
  }, []);

  const setMicrophoneGain = useCallback((gain: number): void => {
    const safeGain = Math.max(0, Math.min(4, gain));
    setMicrophoneGainState(safeGain);
    if (gainRef.current && contextRef.current) gainRef.current.gain.setTargetAtTime(safeGain, contextRef.current.currentTime, 0.015);
  }, []);
  const toggleLockKey = useCallback((): void => {
    setIsLocked(previous => {
      const next = !previous;
      if (next) lockedKeyRef.current = currentKey;
      else lockedKeyRef.current = null;
      return next;
    });
  }, [currentKey]);
  const finalizeNow = useCallback((): void => {
    const key = engineRef.current?.finalizeNow() ?? null;
    if (key) { setCurrentKey({ ...key, detectedAt: Date.now() }); setCalibrationPhase("final"); autoFinalizeTriggeredRef.current = true; }
  }, []);

  finalizeCallbackRef.current = finalizeNow;

  const resetHistory = useCallback((): void => {
    historyRef.current = [];
    candidateRef.current = null;
    previousKeyRef.current = null;
    lockedKeyRef.current = null;
    engineRef.current?.reset();
    pitchDetectorRef.current?.reset();
    setCalibrationPhase("listening");
    lastAnalysisFrameRef.current = 0;
    accumulatedActiveMsRef.current = 0;
    lastFrameTimeRef.current = 0;
    autoFinalizeTriggeredRef.current = false;
    setCurrentKey(null);
    setSignalGated(false);
    setTuner(null);
    setChroma(Array(12).fill(0));
    setSpectrum([]);
    setCurrentChord(null);
    setLevels({ rms: 0, db: -100 });
    setModulationTimeline([]);
    setIsLocked(false);
  }, []);

  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    void contextRef.current?.close();
  }, []);

  return {
    isRunning, isLocked, listeningMode, stabilizerPreset, microphoneGain, noiseGateDb, signalGated, audioInputDevices, selectedAudioInputId,
    currentKey, tuner, levels, chroma, spectrum, currentChord, modulationTimeline, sourceType, error,
    startMicrophone, suppressMicrophoneCapture, connectAudioElement, connectMediaStream, stop, setListeningMode, calibrationPhase, finalizeNow,
    targetLockSeconds, setTargetLockSeconds,
    setStabilizerPreset, setMicrophoneGain, setNoiseGateDb, refreshAudioInputDevices, setSelectedAudioInputId, toggleLockKey, resetHistory
  };
}
