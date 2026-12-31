"use client";
import type { KeyDetectionResult, TunerData } from "@/types/music";
import AudioVisualizer from "@/components/AudioVisualizer";
import type { TargetLockSeconds } from "@/hooks/useTonalAnalyzer";
type Props={keyResult:KeyDetectionResult|null;relative:string;db:number;tuner:TunerData|null;running:boolean;chroma:number[];currentChord:string|null;noiseGateDb:number;signalGated:boolean;calibrationPhase:"listening"|"final";onFinalize:()=>void;onReset:()=>void;targetLockSeconds:TargetLockSeconds;onTargetLockSecondsChange:(seconds:TargetLockSeconds)=>void;isLocked:boolean;onToggleLock:()=>void};
export default function StageDisplay({keyResult,relative,db,tuner,running,chroma,currentChord,noiseGateDb,signalGated,calibrationPhase,onFinalize,onReset,targetLockSeconds,onTargetLockSecondsChange,isLocked,onToggleLock}:Props){
 const label=calibrationPhase==="final"?"Tonalidade Cravada": "Ouvindo sequência harmônica...";
 const confidence=Math.round((keyResult?.confidence??0)*100);
 const level=Math.max(0,Math.min(100,(db+60)/60*100));
 return <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#17213a] to-[#0c1221] p-6 shadow-2xl sm:p-8">
  <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-xs font-bold tracking-[.25em] text-emerald-300">TONALIDADE DETECTADA</span><div className="flex items-center gap-2"><span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-400">{running?"ANÁLISE AO VIVO":"MOTOR EM ESPERA"}</span><span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-500">A4 · 440 Hz</span></div></div>
  <div className="mt-5 flex flex-col gap-5 md:flex-row md:items-end md:justify-between"><div><div className="text-6xl font-black tracking-tight sm:text-8xl">{keyResult?.tonic??"—"}</div><div className="mt-2 text-xl text-slate-300">{label}</div><div className="mt-3 text-sm text-slate-400">Tonalidade relativa: <b className="text-white">{relative}</b></div></div>
   <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-end">
    {calibrationPhase==="final"&&<div className="text-right"><div className="text-4xl font-bold tabular-nums">{confidence}%</div><div className="text-xs uppercase tracking-wider text-slate-400">Confiança</div></div>}
    <label className="flex min-w-[150px] flex-col gap-2 text-xs font-semibold text-slate-400">Tempo p/ cravar
     <select value={targetLockSeconds} onChange={event=>onTargetLockSecondsChange(Number(event.target.value) as TargetLockSeconds)} className="w-full rounded-xl border border-white/15 bg-[#101a2c] px-3 py-3 text-sm font-bold text-slate-100 outline-none transition focus:border-emerald-300">
      <option value={15}>15s · Rápido</option><option value={30}>30s · Curto</option><option value={60}>60s · Médio</option><option value={90}>90s · Padrão</option><option value={120}>120s · Completo</option>
     </select>
    </label>
    <div className="flex min-w-[150px] flex-col gap-2">
     <button onClick={onFinalize} disabled={calibrationPhase==="final"} className="w-full rounded-xl bg-emerald-300 px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">Cravar Agora</button>
     <button onClick={onToggleLock} disabled={!keyResult} className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-slate-200 hover:bg-white/10 disabled:opacity-40">{isLocked?"Destravar tom":"Travar tom"}</button>
     <button onClick={onReset} className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-slate-200 hover:bg-white/10">Nova Música</button>
    </div>
   </div>
  </div>
  {running && signalGated && <div role="status" className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">Sinal baixo — aguardando áudio claro ({noiseGateDb} dB)</div>}
  <div className="mt-5 rounded-2xl bg-black/20 p-3"><div className="mb-2 flex items-center justify-between text-xs text-slate-400"><span>ACORDE DETECTADO AGORA</span><span>CHROMA / ESPECTRO</span></div><div className="mb-2 text-3xl font-black text-emerald-300">{currentChord??"—"}</div><AudioVisualizer chroma={chroma} active={running} currentChord={currentChord}/></div>
  <div className="mt-8 grid gap-5 sm:grid-cols-2"><div className="rounded-2xl bg-black/20 p-4"><div className="flex justify-between text-xs text-slate-400"><span>NÍVEL DE ÁUDIO</span><span>{db.toFixed(1)} dB</span></div><div className="mt-3 h-3 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-300 transition-all" style={{width:`${level}%`}}/></div><div className="mt-2 flex justify-between text-[10px] text-slate-500"><span>−60 dB</span><span>0 dB</span></div></div><div className="rounded-2xl bg-black/20 p-4"><div className="text-xs text-slate-400">AFINADOR / PITCH PREDOMINANTE</div><div className="mt-1 text-2xl font-bold">{tuner?.note??"—"}</div><div className="text-sm text-slate-400">{tuner? `${tuner.frequency.toFixed(1)} Hz · ${tuner.cents>0?"+":""}${tuner.cents.toFixed(0)} cents`:"Aguardando nota estável"}</div></div></div>
 </section>
}