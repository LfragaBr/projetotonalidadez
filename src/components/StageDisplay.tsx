"use client";
import type { KeyDetectionResult, TunerData } from "@/types/music";
type Props={keyResult:KeyDetectionResult|null;relative:string;locked:boolean;onLock:()=>void;db:number;tuner:TunerData|null;running:boolean};
export default function StageDisplay({keyResult,relative,locked,onLock,db,tuner,running}:Props){
 const label=keyResult?keyResult.tonic+" "+(keyResult.mode==="major"?"Maior":"Menor"):"Aguardando áudio";
 const confidence=Math.round((keyResult?.confidence??0)*100);
 const level=Math.max(0,Math.min(100,(db+60)/60*100));
 return <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#17213a] to-[#0c1221] p-6 shadow-2xl sm:p-8">
  <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-xs font-bold tracking-[.25em] text-emerald-300">TONALIDADE DETECTADA</span><span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-400">{running?"ANÁLISE AO VIVO":"MOTOR EM ESPERA"}</span></div>
  <div className="mt-5 flex flex-col gap-5 md:flex-row md:items-end md:justify-between"><div><div className="text-6xl font-black tracking-tight sm:text-8xl">{keyResult?.tonic??"—"}</div><div className="mt-2 text-xl text-slate-300">{label}</div><div className="mt-3 text-sm text-slate-400">Tonalidade relativa: <b className="text-white">{relative}</b></div></div>
   <div className="flex items-center gap-5"><div className="text-right"><div className="text-4xl font-bold tabular-nums">{confidence}%</div><div className="text-xs uppercase tracking-wider text-slate-400">Confiança</div></div><button onClick={onLock} className={`rounded-xl px-4 py-3 text-sm font-bold transition ${locked?"bg-emerald-300 text-slate-950":"border border-white/15 bg-white/5 text-white hover:bg-white/10"}`}>{locked?"Tom travado ✓":"Travar tom"}</button></div>
  </div>
  <div className="mt-8 grid gap-5 sm:grid-cols-2"><div className="rounded-2xl bg-black/20 p-4"><div className="flex justify-between text-xs text-slate-400"><span>NÍVEL DE ÁUDIO</span><span>{db.toFixed(1)} dB</span></div><div className="mt-3 h-3 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-300 transition-all" style={{width:`${level}%`}}/></div><div className="mt-2 flex justify-between text-[10px] text-slate-500"><span>−60 dB</span><span>0 dB</span></div></div><div className="rounded-2xl bg-black/20 p-4"><div className="text-xs text-slate-400">AFINADOR / PITCH PREDOMINANTE</div><div className="mt-1 text-2xl font-bold">{tuner?.note??"—"}</div><div className="text-sm text-slate-400">{tuner? `${tuner.frequency.toFixed(1)} Hz · ${tuner.cents>0?"+":""}${tuner.cents.toFixed(0)} cents`:"Aguardando nota estável"}</div></div></div>
 </section>
}