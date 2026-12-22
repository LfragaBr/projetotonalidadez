"use client";

import { useEffect, useMemo, useRef } from "react";
import { Chord, Note } from "tonal";

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

type Props = {
  chroma: number[];
  active: boolean;
  currentChord: string | null;
};

export default function AudioVisualizer({ chroma, active, currentChord }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dataRef = useRef({ chroma, active, highlightedNotes: new Set<number>() });

  const highlightedNotes = useMemo(() => {
    if (!currentChord) return new Set<number>();
    const detected = Chord.get(currentChord);
    return new Set(
      detected.notes
        .map((note) => Note.get(note).chroma)
        .filter((pitchClass): pitchClass is number => pitchClass !== undefined && pitchClass >= 0)
    );
  }, [currentChord]);

  dataRef.current = { chroma, active, highlightedNotes };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let animationFrame = 0;

    const draw = () => {
      const { chroma: values, active: isActive, highlightedNotes: chordNotes } = dataRef.current;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * pixelRatio);
      const pixelHeight = Math.round(height * pixelRatio);

      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // A faixa inferior é reservada exclusivamente aos rótulos das notas.
      const labelAreaHeight = 25;
      const sidePadding = 3;
      const gap = Math.max(4, Math.min(9, width * 0.012));
      const barWidth = (width - sidePadding * 2 - gap * 11) / 12;
      const baseline = height - labelAreaHeight;
      const maxBarHeight = Math.max(8, baseline - 8);

      values.slice(0, 12).forEach((value, index) => {
        const normalized = Math.max(0, Math.min(1, value));
        const barHeight = Math.max(3, normalized * maxBarHeight * 1.7);
        const x = sidePadding + index * (barWidth + gap);
        const y = baseline - barHeight;
        const isChordTone = chordNotes.has(index);

        ctx.fillStyle = isChordTone
          ? "#10b981"
          : isActive
            ? "rgba(110, 231, 183, 0.58)"
            : "rgba(110, 231, 183, 0.32)";
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, Math.min(6, barWidth / 2));
        ctx.fill();

        ctx.fillStyle = isChordTone ? "#6ee7b7" : "#cbd5e1";
        ctx.font = isChordTone ? "bold 11px sans-serif" : "11px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(NOTES[index], x + barWidth / 2, height - labelAreaHeight / 2 + 1);
      });

      animationFrame = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(animationFrame);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="block h-32 w-full"
      role="img"
      aria-label={`Cromagrama das doze notas musicais. Acorde detectado: ${currentChord ?? "nenhum"}.`}
    />
  );
}
