"use client";
import type { ModulationEvent } from "@/types/music";
import { noteToPitchClass } from "@/lib/musicTheory";

function formatElapsed(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
function keyLabel(key: ModulationEvent["to"]): string {
  return `${key.tonic} ${key.mode === "major" ? "Maior" : "Menor"}`;
}
function intervalLabel(from: string, to: string): string {
  let semitones = (noteToPitchClass(to) - noteToPitchClass(from) + 12) % 12;
  if (semitones > 6) semitones -= 12;
  if (semitones === 0) return "mesma tônica";
  const sign = semitones > 0 ? "+" : "−";
  const value = Math.abs(semitones);
  if (value === 2) return `${sign}1 tom`;
  if (value === 4) return `${sign}2 tons`;
  return `${sign}${value} semitom${value === 1 ? "" : "s"}`;
}
export default function ModulationTimeline({ events, onClear, summary }: { events: ModulationEvent[]; onClear: () => void; summary: string }) {
  return <section className="rounded-3xl border border-white/10 bg-[#101827] p-5">
    <div className="flex items-center justify-between gap-3"><h2 className="font-bold">Linha do tempo de modulações</h2><div className="flex gap-3"><button onClick={() => void navigator.clipboard?.writeText(summary)} className="text-xs font-bold text-emerald-300 hover:text-white">Copiar resumo</button><button onClick={onClear} className="text-xs text-slate-400 hover:text-white">Limpar histórico</button></div></div>
    {events.length === 0 ? <p className="mt-4 text-sm text-slate-500">Nenhuma tonalidade cravada nesta sessão.</p> : <ol className="mt-4 space-y-3">{events.slice().reverse().map(event => <li key={event.id} className="flex items-center justify-between gap-3 rounded-xl bg-black/20 p-3 text-sm">
      <span className="min-w-0">{event.from ? <><b>{keyLabel(event.from)}</b> → <b>{keyLabel(event.to)}</b> <span className="text-xs text-emerald-300">({intervalLabel(event.from.tonic, event.to.tonic)})</span></> : <><span className="text-xs text-emerald-300">Tom inicial</span> · <b>{keyLabel(event.to)}</b></>}</span>
      <time className="shrink-0 text-xs tabular-nums text-slate-500">{formatElapsed(event.elapsedMs ?? 0)}</time>
    </li>)}</ol>}
  </section>;
}