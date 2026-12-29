"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AudioInputDevice, TunerData } from "@/types/music";
import InstrumentHeadstock from "@/components/InstrumentHeadstock";
import { createPluckedStringBuffer, noteFrequency, playInstrumentSample, preloadInstrumentSamples, stopInstrumentSample, type PluckedInstrument } from "@/lib/pluckedStringSynth";

type InstrumentConfig = { name:string; notes:readonly string[]; synth:PluckedInstrument };
const instruments: InstrumentConfig[] = [
  {name:"Violão (6 cordas)",notes:["E2","A2","D3","G3","B3","E4"],synth:"acoustic-guitar"},
  {name:"Guitarra (6 cordas)",notes:["E2","A2","D3","G3","B3","E4"],synth:"electric-guitar"},
  {name:"Guitarra (7 cordas)",notes:["B1","E2","A2","D3","G3","B3","E4"],synth:"electric-guitar"},
  {name:"Contrabaixo (4 cordas)",notes:["E1","A1","D2","G2"],synth:"bass"},
  {name:"Contrabaixo (5 cordas)",notes:["B0","E1","A1","D2","G2"],synth:"bass"},
  {name:"Ukulele",notes:["G4","C4","E4","A4"],synth:"ukulele"},
  {name:"Cavaquinho",notes:["D4","G4","B4","D5"],synth:"cavaquinho"},
  {name:"Viola Caipira (Cebolão em D)",notes:["A2","D3","F#3","A3","D4"],synth:"viola-caipira"},
  {name:"Contrabaixo Acústico (4 cordas)",notes:["E1","A1","D2","G2"],synth:"acoustic-bass"},
  {name:"Violoncelo",notes:["C2","G2","D3","A3"],synth:"cello"},
  {name:"Teclado / Piano (88 teclas)",notes:[],synth:"piano"}
];
const tuningPresets: {label:string;notes:string[]}[][] = [
  [{label:"Padrão EADGBE",notes:["E2","A2","D3","G3","B3","E4"]},{label:"Drop D",notes:["D2","A2","D3","G3","B3","E4"]},{label:"Meio Tom Abaixo",notes:["Eb2","Ab2","Db3","Gb3","Bb3","Eb4"]},{label:"1 Tom Abaixo",notes:["D2","G2","C3","F3","A3","D4"]}],
  [{label:"Padrão EADGBE",notes:["E2","A2","D3","G3","B3","E4"]},{label:"Drop D",notes:["D2","A2","D3","G3","B3","E4"]},{label:"Meio Tom Abaixo",notes:["Eb2","Ab2","Db3","Gb3","Bb3","Eb4"]},{label:"1 Tom Abaixo",notes:["D2","G2","C3","F3","A3","D4"]}],
  [{label:"Padrão BEADGBE",notes:["B1","E2","A2","D3","G3","B3","E4"]},{label:"Drop A",notes:["A1","E2","A2","D3","G3","B3","E4"]}],
  [{label:"Padrão EADG",notes:["E1","A1","D2","G2"]},{label:"Drop D",notes:["D1","A1","D2","G2"]},{label:"Meio Tom Abaixo",notes:["Eb1","Ab1","Db2","Gb2"]}],
  [{label:"Padrão BEADG",notes:["B0","E1","A1","D2","G2"]},{label:"Meio Tom Abaixo",notes:["Bb0","Eb1","Ab1","Db2","Gb2"]}],
  [{label:"Padrão GCEA",notes:["G4","C4","E4","A4"]},{label:"Low G",notes:["G3","C4","E4","A4"]}],
  [{label:"Padrão DGBD",notes:["D4","G4","B4","D5"]},{label:"Natural DGBE",notes:["D4","G4","B4","E4"]}],
  [{label:"Cebolão em D",notes:["A2","D3","F#3","A3","D4"]},{label:"Rio Abaixo",notes:["G2","C3","E3","G3","C4"]}],
  [{label:"Padrão EADG",notes:["E1","A1","D2","G2"]}],
  [{label:"Padrão CGDA",notes:["C2","G2","D3","A3"]}],
  []
];
const chromaticNames = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const pianoNotes = Array.from({length:88},(_,i)=>{const value=i+21;return chromaticNames[value%12]+(Math.floor(value/12)-1)});
const stringNames: Record<string,string> = { E:"Mi",A:"Lá",D:"Ré",G:"Sol",B:"Si",C:"Dó",F:"Fá" };
const semis: Record<string, number> = { C:0,"C#":1,Db:1,D:2,"D#":3,Eb:3,E:4,F:5,"F#":6,Gb:6,G:7,"G#":8,Ab:8,A:9,"A#":10,Bb:10,B:11 };
function midi(note: string) { const m = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note); return m ? 12 * (Number(m[2]) + 1) + (semis[m[1]] ?? 0) : 69; }
function hz(note: string, a4: number) { return a4 * Math.pow(2, (midi(note) - 69) / 12); }
function noteLabel(note: string, latin: boolean) {
  const match = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note);
  if (!match) return note;
  const names: Record<string, string> = { C:"Dó", "C#":"Dó♯", Db:"Ré♭", D:"Ré", "D#":"Ré♯", Eb:"Mi♭", E:"Mi", F:"Fá", "F#":"Fá♯", Gb:"Sol♭", G:"Sol", "G#":"Sol♯", Ab:"Lá♭", A:"Lá", "A#":"Lá♯", Bb:"Si♭", B:"Si" };
  return (latin ? (names[match[1]] ?? match[1]) : match[1]) + match[2];
}
type Props = { open:boolean; onClose:()=>void; tuner:TunerData|null; running:boolean; microphoneActive:boolean; devices:AudioInputDevice[]; selectedDeviceId:string; onSelectDevice:(id:string)=>void; onStart:()=>void; onPluckStart:(durationMs?:number)=>void; noiseGateDb:number; error:string|null };
export default function TunerModal(p: Props) {
  const [tab,setTab] = useState(0), [instrument,setInstrument] = useState(0), [tuning,setTuning] = useState(0), [a4,setA4] = useState(440), [precision,setPrecision] = useState(4), [latin,setLatin] = useState(false), [target,setTarget] = useState<number|null>(null), [autoMode,setAutoMode] = useState(true), [sound,setSound] = useState(false), [wave,setWave] = useState<OscillatorType>("sine"), [checked,setChecked] = useState<Record<string,boolean>>({});
  const audio = useRef<AudioContext|null>(null), activeFallbackSource = useRef<AudioBufferSourceNode|null>(null), activeFallbackGain = useRef<GainNode|null>(null), playRequestId = useRef(0), [playingNote,setPlayingNote] = useState<string|null>(null), playbackTimer = useRef<number|null>(null), notes = instrument === 10 ? pianoNotes : tuningPresets[instrument][Math.min(tuning,tuningPresets[instrument].length-1)]?.notes ?? instruments[instrument].notes, note = p.tuner?.note ?? "", parts = /^([A-G](?:#|b)?)(-?[0-9]+)$/.exec(note), noteCents = p.tuner ? 1200 * Math.log2(p.tuner.frequency / hz(p.tuner.note, a4)) : 0;
  const detectedIndex = p.tuner && notes.length ? notes.reduce((best,n,i) => Math.abs(1200*Math.log2(p.tuner!.frequency/hz(n,a4))) < Math.abs(1200*Math.log2(p.tuner!.frequency/hz(notes[best],a4))) ? i : best,0) : null;
  const active = autoMode ? detectedIndex : target;
  const cents = p.tuner && active !== null && notes[active] ? 1200 * Math.log2(p.tuner.frequency / hz(notes[active], a4)) : noteCents;
  const good = !!p.tuner && Math.abs(cents) <= precision;
  const needleCents = tab === 2 ? noteCents : cents;
  const needleGood = !!p.tuner && Math.abs(needleCents) <= precision;
  const names:Record<string,string> = { C:"Dó","C#":"Dó♯",D:"Ré","D#":"Ré♯",E:"Mi",F:"Fá","F#":"Fá♯",G:"Sol","G#":"Sol♯",A:"Lá","A#":"Lá♯",B:"Si" };
  const shown = latin ? (names[parts?.[1] ?? ""] ?? parts?.[1] ?? "—") : (parts?.[1] ?? "—");
  const status = !p.tuner || active===null ? "Toque uma corda para começar" : good ? "Afinado!" : cents > 0 ? "Afrouxe a tarraxa ↺" : "Aperte a tarraxa ↻";
  useEffect(() => { if(!p.open)return; const key=(e:KeyboardEvent)=>{if(e.key==="Escape")p.onClose()}; window.addEventListener("keydown",key); return()=>window.removeEventListener("keydown",key); },[p.open,p.onClose]);
  const stopCurrentPlayback = useCallback(() => {
    playRequestId.current++;
    const context=audio.current;
    if(context)stopInstrumentSample(context);
    const source=activeFallbackSource.current;
    const gain=activeFallbackGain.current;
    if(source&&gain&&context){
      const now=context.currentTime,end=now+0.02;
      try{
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001,gain.gain.value),now);
        gain.gain.linearRampToValueAtTime(0.0001,end);
        source.stop(end);
      }catch{/* Playback may already have ended. */}
    }
    activeFallbackSource.current=null;
    activeFallbackGain.current=null;
    if(playbackTimer.current!==null){window.clearTimeout(playbackTimer.current);playbackTimer.current=null;}
    setPlayingNote(null);
  },[]);
  useEffect(() => { if(!p.open)return; audio.current = new AudioContext(); return () => { stopCurrentPlayback(); void audio.current?.close(); audio.current=null; }; },[p.open,stopCurrentPlayback]);
  useEffect(() => {
    stopCurrentPlayback();
    return () => stopCurrentPlayback();
  },[tab,instrument,p.open,stopCurrentPlayback]);
  useEffect(() => {
    if(!p.open || !audio.current)return;
    void preloadInstrumentSamples(audio.current,notes,instruments[instrument].synth);
  },[p.open,instrument,tuning,notes]);

  useEffect(() => { if(tab!==3 || !good || active===null)return; const n=notes[active]; if(!n)return; const timer=window.setTimeout(()=>setChecked(v=>({...v,[n]:true})),1200); return()=>window.clearTimeout(timer); },[tab,good,active,notes]);
  function play(n:string) { if(!sound)return; const c=audio.current; if(!c)return; if(c.state==="suspended")void c.resume(); const o=c.createOscillator(),g=c.createGain(); o.type=wave; o.frequency.value=hz(n,a4); g.gain.setValueAtTime(.0001,c.currentTime); g.gain.exponentialRampToValueAtTime(.14,c.currentTime+.025); g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+1.1); o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+1.15); }
  async function playPlucked(n:string,kind:PluckedInstrument=instruments[instrument].synth) {
    const context=audio.current;
    if(!context)return;
    stopCurrentPlayback();
    const requestId=playRequestId.current;
    p.onPluckStart(1800);
    setPlayingNote(n);
    try {
      if(context.state==="suspended")await context.resume();
      if(requestId!==playRequestId.current)return;
      const sampleDuration=await playInstrumentSample(context,n,a4,kind);
      if(requestId!==playRequestId.current||sampleDuration===null)return;
      let playbackDuration:number;
      if(sampleDuration===false){
        const buffer=createPluckedStringBuffer(context,n,a4,kind);
        const source=context.createBufferSource();
        const gain=context.createGain();
        source.buffer=buffer;
        gain.gain.setValueAtTime(0.82,context.currentTime);
        gain.gain.setTargetAtTime(0.0001,context.currentTime+buffer.duration*0.72,Math.max(0.04,buffer.duration*0.1));
        source.connect(gain);gain.connect(context.destination);
        activeFallbackSource.current=source;
        activeFallbackGain.current=gain;
        source.onended=()=>{
          source.disconnect();gain.disconnect();
          if(activeFallbackSource.current===source){
            activeFallbackSource.current=null;
            activeFallbackGain.current=null;
          }
        };
        source.start();
        playbackDuration=buffer.duration;
      }else{
        playbackDuration=sampleDuration;
      }
      playbackTimer.current=window.setTimeout(()=>{
        setPlayingNote(current=>current===n?null:current);
        playbackTimer.current=null;
      },playbackDuration*1000);
    } catch(error) {
      console.error("Não foi possível reproduzir a referência:",error);
      setPlayingNote(null);
    }
  }
  const meter = <div className="relative mx-auto h-20 w-full max-w-xl px-5"><div className="absolute inset-x-5 top-8 h-px bg-gradient-to-r from-slate-700 via-slate-400 to-slate-700"/><div className="absolute left-1/2 top-3 h-11 w-px bg-emerald-400/80"/><span className="absolute left-5 top-11 text-xs text-slate-500">♭</span><span className="absolute right-5 top-11 text-xs text-slate-500">♯</span><span className="absolute left-1/2 top-11 -translate-x-1/2 text-[10px] text-emerald-300">0 cents</span><div className={"absolute top-[18px] z-10 h-5 w-5 rounded-full rounded-br-sm border-2 shadow-[0_0_18px] transition-all duration-150 "+(needleGood?"border-emerald-300 bg-emerald-400 shadow-emerald-400/70":"border-amber-300 bg-amber-400 shadow-amber-400/60")} style={{left:Math.max(5,Math.min(95,needleCents+50))+"%",transform:"translateX(-50%) rotate(45deg)"}}/></div>;
  const tunerStatus = !p.tuner || active===null ? "Toque uma corda" : good ? "Afinado! · "+p.tuner.frequency.toFixed(2)+" Hz" : cents>0 ? "Afrouxe a tarraxa ↺" : "Aperte a tarraxa ↻";
  if(!p.open)return null;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Afinador profissional"><div className="flex h-full w-full max-w-5xl flex-col overflow-hidden border border-[#1f2937] bg-[#0b0f17] text-slate-100 sm:h-[92vh] sm:rounded-3xl">
    <header className="flex items-center justify-between border-b border-[#1f2937] bg-[#111827] p-4"><div><p className="text-[10px] tracking-widest text-emerald-400">TONALIDADEZ STUDIO</p><h2 className="text-xl font-black">Afinador Profissional</h2></div><span className={"text-xs "+(p.microphoneActive?"text-emerald-300":"text-amber-300")}>{p.microphoneActive?"MICROFONE ATIVO":p.running?"OUTRA FONTE DE ÁUDIO":"MICROFONE DESATIVADO"}</span><button onClick={p.onClose} className="border border-slate-700 px-3 py-2">✕</button></header>
    <nav className="grid grid-cols-4 border-b border-[#1f2937]">{["Afinador","Corda a corda","Cromático","Conferir tudo"].map((n,i)=><button key={n} onClick={()=>setTab(i)} className={"border-b-2 p-3 text-xs font-bold "+(tab===i?"border-emerald-400 text-emerald-300":"border-transparent text-slate-500")}>{n}</button>)}</nav>
    <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[250px_1fr]">
      <aside className="space-y-3 border-b border-[#1f2937] bg-[#111827] p-4 lg:border-r">
        <label className="block text-xs text-slate-400">Instrumento<select value={instrument} onChange={e=>{setInstrument(Number(e.target.value));setTuning(0);setTarget(null);setAutoMode(true);setChecked({});}} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f17] p-2">{instruments.map((x,i)=><option key={x.name} value={i}>{x.name}</option>)}</select></label>
        {instrument!==10&&<label className="block text-xs text-slate-400">Afinação<select value={tuning} onChange={e=>{setTuning(Number(e.target.value));setTarget(null);setAutoMode(true);setChecked({});}} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f17] p-2">{tuningPresets[instrument].map((x,i)=><option key={x.label} value={i}>{x.label}</option>)}</select></label>}
        <div className="text-xs text-slate-400">Lá de referência<div className="mt-1 flex justify-between rounded-lg bg-[#0b0f17] p-2"><button onClick={()=>setA4(v=>Math.max(432,v-1))}>−</button><b>{a4} Hz</b><button onClick={()=>setA4(v=>Math.min(445,v+1))}>+</button></div></div>
        <label className="block text-xs text-slate-400">Precisão<select value={precision} onChange={e=>setPrecision(Number(e.target.value))} className="mt-1 w-full rounded-lg bg-[#0b0f17] p-2"><option value={4}>Normal (±4 cents)</option><option value={2}>Estúdio / Alta (±2 cents)</option><option value={8}>Palco / Rápida (±8 cents)</option></select></label>
        <label className="flex justify-between text-xs">Nomes latinos<input type="checkbox" checked={latin} onChange={e=>setLatin(e.target.checked)}/></label>
        <label className="block text-xs text-slate-400">Dispositivo de entrada<select value={p.selectedDeviceId} onChange={e=>p.onSelectDevice(e.target.value)} className="mt-1 w-full rounded-lg bg-[#0b0f17] p-2"><option value="">Entrada padrão do sistema</option>{p.devices.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select></label>
        <button onClick={()=>setSound(v=>!v)} className="w-full border border-emerald-500/30 p-2 text-xs text-emerald-300">{sound?"♪ Referência ligada":"♪ Tocar nota de referência"}</button><select value={wave} onChange={e=>setWave(e.target.value as OscillatorType)} className="w-full bg-[#0b0f17] p-2 text-xs"><option value="sine">Senoidal</option><option value="triangle">Triangular</option></select><p className="text-[10px] text-slate-600">Noise Gate {p.noiseGateDb} dB · Pitchy MPM · clareza ≥ 0,82</p>
      </aside>
      <section className="min-w-0 p-4 sm:p-7">{p.error&&<p role="alert" className="mb-4 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-200">{p.error}</p>}{!p.microphoneActive&&<div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3"><div><p className="text-sm font-bold text-amber-200">Microfone não conectado</p><p className="mt-1 text-xs text-slate-400">{p.running?"A análise principal está usando outra fonte. Ativar o microfone trocará a entrada atual.":"Selecione a entrada desejada e ative o microfone para começar a afinar."}</p></div><button type="button" onClick={p.onStart} className="rounded-lg bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-300">Ativar microfone para afinar</button></div>}
        {tab===0&&<div className="space-y-3">
          <p className="text-center text-xs tracking-widest text-slate-500">{instruments[instrument].name.toUpperCase()}</p>
          <div className="rounded-2xl border border-slate-800 bg-[radial-gradient(ellipse_at_top,_rgba(30,64,60,0.2),_rgba(15,23,42,0.35)_58%,_rgba(2,6,23,0.8))] px-3 pb-4 pt-2">
            <div className="text-center"><span className={"inline-flex min-h-8 items-center rounded-full border px-4 py-1 text-xs font-bold tracking-wide "+(!p.tuner?"border-slate-700 bg-slate-900 text-slate-300":good?"border-emerald-400/40 bg-emerald-400/10 text-emerald-300":"border-amber-400/40 bg-amber-400/10 text-amber-200")}>{tunerStatus}</span></div>
            {meter}
            <InstrumentHeadstock instrument={instrument} notes={notes} activeIndex={active} inTune={good} latin={latin} autoMode={autoMode} onAuto={()=>{setTarget(null);setAutoMode(true);}} onSelect={(index,n)=>{setTarget(index);setAutoMode(false);void playPlucked(n);}}/>
            <div className="mt-2 text-center"><div className="text-6xl font-black tracking-tight">{shown}<small className="ml-2 text-2xl text-slate-500">{parts?.[2]}</small></div><p className="mt-1 text-xl tabular-nums text-slate-200">{p.tuner?p.tuner.frequency.toFixed(2)+" Hz":"— Hz"}</p><p className={"mt-1 text-xs tabular-nums "+(good?"text-emerald-300":"text-amber-300")}>{p.tuner?(cents>0?"+":"")+cents.toFixed(1)+" cents":"Aguardando sinal de áudio"}</p></div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">{notes.map((n,i)=><button key={n+i} type="button" onClick={()=>{setTarget(i);setAutoMode(false);void playPlucked(n);}} className={"rounded-lg border px-3 py-2 text-xs font-semibold transition "+(active===i?(good?"border-emerald-400 bg-emerald-400/10 text-emerald-300":"border-amber-400 bg-amber-400/10 text-amber-200"):"border-slate-700 bg-[#111827] text-slate-400 hover:border-slate-500")}>{noteLabel(n,latin)}</button>)}</div>
        </div>}{tab===1&&<div className="space-y-4"><h3 className="text-2xl font-bold">{instrument===10?"Piano · modo cromático":autoMode?"Detecção automática":"Corda travada: "+(notes[target??0]??"")}</h3><div className="flex flex-wrap items-center justify-between gap-2"><p>{status}</p><button type="button" onClick={()=>{if(target!==null&&notes[target])void playPlucked(notes[target]);}} disabled={target===null||!notes[target]} className="rounded-lg border border-emerald-400/30 px-3 py-2 text-xs font-semibold text-emerald-300 disabled:opacity-40">🔊 Ouvir corda novamente</button></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{notes.map((n,i)=>({n,i})).filter(({n})=>instrument!==10||Math.abs(midi(n)-(p.tuner?.midi??60))<=6).map(({n,i})=><button key={n+i} type="button" onClick={()=>{setTarget(i);setAutoMode(false);void playPlucked(n);}} aria-pressed={!autoMode&&target===i} className={"border p-4 text-left "+(active===i?"border-emerald-400 bg-emerald-400/10":"border-slate-700")}><b className="text-2xl">{noteLabel(n,latin)}</b><p className="text-xs text-slate-500">{stringNames[n[0]] ?? ""}{n.includes("#") ? "♯" : ""}</p>{playingNote===n&&<p role="status" aria-live="polite" className="mt-2 animate-pulse text-[11px] font-bold text-emerald-300">🔊 Emitindo som: {n} · {noteFrequency(n,a4).toFixed(2)} Hz</p>}<div className="mt-3 flex h-24 justify-center"><div className="relative h-full w-1 rounded bg-slate-700"><div className="absolute left-1/2 h-2 w-4 -translate-x-1/2 rounded bg-emerald-400" style={{bottom:Math.max(0,Math.min(100,50+(p.tuner?1200*Math.log2(p.tuner.frequency/hz(n,a4)):0)))+"%"}}/></div></div></button>)}</div><button onClick={()=>{setTarget(null);setAutoMode(true);}} className="text-xs text-emerald-300">Modo automático</button>{meter}</div>}
        {tab===2&&<div className="space-y-4 text-center"><p className="text-xs tracking-widest text-slate-500">CROMÁTICO · PRECISÃO LIVRE</p><div className="text-8xl font-black">{shown}<small className="text-3xl">{parts?.[2]}</small></div><p className="text-2xl">{p.tuner?p.tuner.frequency.toFixed(2)+" Hz":"Aguardando sinal"}</p>{meter}<div className="grid grid-cols-12 gap-1">{["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"].map(n=><div key={n} className={"bg-[#111827] py-3 text-[10px] "+(n.replace("♯","#")===parts?.[1]?"bg-emerald-400 text-black":"")}>{n}</div>)}</div><p>{noteCents.toFixed(1)} cents · A4 {a4} Hz</p></div>}
        {tab===3&&<div className="space-y-4"><h3 className="text-2xl font-bold">{instrument===10?"Piano · afinação cromática":"Conferir todas as cordas"}</h3>{instrument===10&&<p className="text-sm text-slate-400">O teclado usa referência cromática; toque cada tecla e acompanhe o desvio no medidor.</p>}<p className="text-sm text-slate-400">Toque todas as cordas soltas uma a uma ou em sequência para validar a afinação.</p><div className="grid gap-2" style={{gridTemplateColumns:"repeat("+Math.max(1,Math.min(notes.length,7))+",minmax(0,1fr))"}}>{(instrument===10?[]:notes).map((n,i)=><div key={n+i} className={"border p-2 text-center "+(checked[n]?"border-emerald-400 bg-emerald-400/10":"border-slate-700")}><b>{noteLabel(n,latin)}</b><div className="mx-auto my-3 flex h-32 w-4 items-end bg-slate-700"><div className="w-full bg-emerald-400" style={{height:(active===i&&good?100-Math.abs(cents)*2:0)+"%"}}/></div><p className="text-[10px]">{checked[n]?"✓ Afinada":active===i?"Detectando":"Pendente"}</p></div>)}</div><p className="text-xs text-slate-500">Selo após 1,2 segundo de estabilidade dentro da precisão escolhida.</p></div>}
      </section>
    </div><footer className="flex justify-between border-t border-[#1f2937] bg-[#111827] p-3 text-[10px] text-slate-500"><span>TONALIDADEZ · MPM · A4 {a4} Hz</span><span>{p.devices.find(d=>d.deviceId===p.selectedDeviceId)?.label??"Entrada padrão"}</span></footer>
  </div></div>;
}
