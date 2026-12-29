/**
 * Native Web Audio Karplus–Strong plucked-string synthesizer.
 * No external samples or media assets are required.
 */
const NOTE_SEMITONES: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4,
  F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8,
  A: 9, "A#": 10, Bb: 10, B: 11
};

export function noteFrequency(note: string, referenceA4 = 440): number {
  const match = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note);
  if (!match || !Number.isFinite(referenceA4) || referenceA4 <= 0) {
    throw new Error("Nota ou referência A4 inválida.");
  }
  const midiNote = 12 * (Number(match[2]) + 1) + NOTE_SEMITONES[match[1]];
  return referenceA4 * Math.pow(2, (midiNote - 69) / 12);
}

/** Generate a mono Karplus–Strong waveform with a fractional delay line. */
export function createKarplusStrongSamples(
  frequency: number,
  sampleRate: number,
  durationSeconds = 2.2
): Float32Array {
  if (!Number.isFinite(frequency) || frequency <= 0 || frequency >= sampleRate / 2) {
    throw new Error("Frequência fora do intervalo audível.");
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("Parâmetros de síntese inválidos.");
  }
  const length = Math.floor(sampleRate * durationSeconds);
  const output = new Float32Array(length);
  const delaySamples = sampleRate / frequency;
  const ringLength = Math.max(2, Math.ceil(delaySamples) + 2);
  const delayLine = new Float32Array(ringLength);
  let seed = 0x6d2b79f5;
  let previousNoise = 0;
  for (let i = 0; i < ringLength; i += 1) {
    seed = (Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5) | 0;
    const noise = ((seed >>> 0) / 0xffffffff) * 2 - 1;
    previousNoise = noise * 0.72 + previousNoise * 0.28;
    delayLine[i] = previousNoise;
  }

  let writeIndex = 0;
  let previousFiltered = 0;
  const feedback = 0.9962;
  const lowNote = frequency < 65;
  for (let i = 0; i < length; i += 1) {
    let readPosition = writeIndex - delaySamples;
    while (readPosition < 0) readPosition += ringLength;
    const indexA = Math.floor(readPosition) % ringLength;
    const indexB = (indexA + 1) % ringLength;
    const fraction = readPosition - Math.floor(readPosition);
    const delayed = delayLine[indexA] * (1 - fraction) + delayLine[indexB] * fraction;
    const filtered = (delayed + previousFiltered) * 0.5 * feedback;
    delayLine[writeIndex] = filtered;
    writeIndex = (writeIndex + 1) % ringLength;
    previousFiltered = delayed;

    const time = i / sampleRate;
    const octave = lowNote
      ? 0.075 * Math.sin(2 * Math.PI * frequency * 2 * time) * Math.exp(-time * 2.8)
      : 0;
    const attack = Math.min(1, time * 900 + 0.12);
    output[i] = (delayed * 0.72 + octave) * attack;
  }
  return output;
}

export function createPluckedStringBuffer(
  context: BaseAudioContext,
  note: string,
  referenceA4 = 440,
  durationSeconds = 2.2
): AudioBuffer {
  const samples = createKarplusStrongSamples(noteFrequency(note, referenceA4), context.sampleRate, durationSeconds);
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.getChannelData(0).set(samples);
  return buffer;
}
