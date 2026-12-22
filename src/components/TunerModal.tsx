"use client";
import { useEffect, useRef, useState } from "react";
import type { AudioInputDevice, TunerData } from "@/types/music";

const instruments = [
  { name: "Violão / Guitarra (6 cordas)", notes: ["E2","A2","D3","G3","B3","E4"] },
  { name: "Guitarra (7 cordas)", notes: ["B1","E2","A2","D3","G3","B3","E4"] },
  { name: "Contrabaixo (4 cordas)", notes: ["E1","A1","D2","G2"] },
  { name: "Contrabaixo (5 cordas)", notes: ["B0","E1","A1","D2","G2"] },
  { name: "Ukulele", notes: ["G4","C4","E4","A4"] },
  { name: "Cavaquinho", notes: ["D4","G4","B4","D5"] },
  { name: "Viola Caipira (Cebolão em D)", notes: ["A2","D3","F#3","A3","D4"] },
  { name: "Teclado / Piano (Cromático)", notes: [] }
] as const;
const tuningPresets = [{label:"Padrão (EADGBE)",notes:["E2","A2","D3","G3","B3","E4"]},{label:"Drop D (DADGBE)",notes:["D2","A2","D3","G3","B3","E4"]},{label:"Meio Tom Abaixo (Eb Ab Db Gb Bb Eb)",notes:["Eb2","Ab2","Db3","Gb3","Bb3","Eb4"]},{label:"1 Tom Abaixo",notes:["D2","G2","C3","F3","A3","D4"]}] as const;
const chromaticNames = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const pianoNotes = Array.from({length:88},(_,i)=>{const value=i+21;return chromaticNames[value%12]+(Math.floor(value/12)-1)});
const stringNames: Record<string,string> = { E:"Mi",A:"Lá",D:"Ré",G:"Sol",B:"Si",C:"Dó",F:"Fá" };
const semis: Record<string, number> = { C:0,"C#":1,Db:1,D:2,"D#":3,Eb:3,E:4,F:5,"F#":6,Gb:6,G:7,"G#":8,Ab:8,A:9,"A#":10,Bb:10,B:11 };
function midi(note: string) { const m = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note); return m ? 12 * (Number(m[2]) + 1) + (semis[m[1]] ?? 0) : 69; }
function hz(note: string, a4: number) { return a4 * Math.pow(2, (midi(note) - 69) / 12); }
type Props = { open:boolean; onClose:()=>void; tuner:TunerData|null; running:boolean; microphoneActive:boolean; devices:AudioInputDevice[]; selectedDeviceId:string; onSelectDevice:(id:string)=>void; onStart:()=>void; noiseGateDb:number; error:string|null };
export default function TunerModal(p: Props) {
  const [tab,setTab] = useState(0), [instrument,setInstrument] = useState(0), [tuning,setTuning] = useState(0), [a4,setA4] = useState(440), [precision,setPrecision] = useState(4), [latin,setLatin] = useState(false), [target,setTarget] = useState<number|null>(null), [sound,setSound] = useState(false), [wave,setWave] = useState<OscillatorType>("sine"), [checked,setChecked] = useState<Record<string,boolean>>({});
  const audio = useRef<AudioContext|null>(null), notes = instrument === 0 ? tuningPresets[tuning].notes : instrument === 7 ? pianoNotes : instruments[instrument].notes, note = p.tuner?.note ?? "", parts = /^([A-G](?:#|b)?)(-?[0-9]+)$/.exec(note), noteCents = p.tuner ? 1200 * Math.log2(p.tuner.frequency / hz(p.tuner.note, a4)) : 0;
  const active = target ?? (p.tuner && notes.length ? notes.reduce((best,n,i) => Math.abs(1200*Math.log2(p.tuner!.frequency/hz(n,a4))) < Math.abs(1200*Math.log2(p.tuner!.frequency/hz(notes[best],a4))) ? i : best,0) : null);
  const cents = p.tuner && active !== null && notes[active] ? 1200 * Math.log2(p.tuner.frequency / hz(notes[active], a4)) : noteCents;
  const good = !!p.tuner && Math.abs(cents) <= precision;
  const needleCents = tab === 2 ? noteCents : cents;
  const needleGood = !!p.tuner && Math.abs(needleCents) <= precision;
  const names:Record<string,string> = { C:"Dó","C#":"Dó♯",D:"Ré","D#":"Ré♯",E:"Mi",F:"Fá","F#":"Fá♯",G:"Sol","G#":"Sol♯",A:"Lá","A#":"Lá♯",B:"Si" };
  const shown = latin ? (names[parts?.[1] ?? ""] ?? parts?.[1] ?? "—") : (parts?.[1] ?? "—");
  const status = !p.tuner ? "Toque uma nota para começar" : good ? "Afinado!" : cents > 0 ? "Afrouxe a tarraxa" : "Aperte a tarraxa";
  useEffect(() => { if(!p.open)return; const key=(e:KeyboardEvent)=>{if(e.key==="Escape")p.onClose()}; window.addEventListener("keydown",key); return()=>window.removeEventListener("keydown",key); },[p.open,p.onClose]);
  useEffect(() => { if(!p.open)return; audio.current = new AudioContext(); return () => { void audio.current?.close(); audio.current=null; }; },[p.open]);
  useEffect(() => { if(tab!==3 || !good || active===null)return; const n=notes[active]; if(!n)return; const timer=window.setTimeout(()=>setChecked(v=>({...v,[n]:true})),1200); return()=>window.clearTimeout(timer); },[tab,good,active,notes]);
  function play(n:string, force=false) { if(!sound&&!force)return; const c=audio.current; if(!c)return; if(c.state==="suspended")void c.resume(); const o=c.createOscillator(),g=c.createGain(); o.type=wave; o.frequency.value=hz(n,a4); g.gain.setValueAtTime(.0001,c.currentTime); g.gain.exponentialRampToValueAtTime(.14,c.currentTime+.025); g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+1.1); o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+1.15); }
  const meter = <div className="relative mx-auto h-20 w-full max-w-xl px-5"><div className="absolute inset-x-5 top-8 h-px bg-gradient-to-r from-slate-700 via-slate-400 to-slate-700"/><div className="absolute left-1/2 top-3 h-11 w-px bg-emerald-400/80"/><span className="absolute left-5 top-11 text-xs text-slate-500">♭</span><span className="absolute right-5 top-11 text-xs text-slate-500">♯</span><span className="absolute left-1/2 top-11 -translate-x-1/2 text-[10px] text-emerald-300">0 cents</span><div className={"absolute top-[18px] z-10 h-5 w-5 rounded-full rounded-br-sm border-2 shadow-[0_0_18px] transition-all duration-150 "+(needleGood?"border-emerald-300 bg-emerald-400 shadow-emerald-400/70":"border-amber-300 bg-amber-400 shadow-amber-400/60")} style={{left:Math.max(5,Math.min(95,needleCents+50))+"%",transform:"translateX(-50%) rotate(45deg)"}}/></div>;
  const pegRows = (() => {
    const left = (indices:number[]) => indices.map((index,i)=>({index,note:notes[index],side:"left" as const,y:76+i*50}));
    const right = (indices:number[]) => indices.map((index,i)=>({index,note:notes[index],side:"right" as const,y:76+i*50}));
    if(instrument===0) return [...left([2,1,0]),...right([3,4,5])];
    if(instrument===1) return left([6,5,4,3,2,1,0]);
    if(instrument===2) return left([3,2,1,0]);
    if(instrument===3) return [...left([4,3,2,1]),...right([0])];
    if(instrument===4) return [...left([1,0]),...right([2,3])];
    if(instrument===5) return [...left([1,0]),...right([2,3])];
    if(instrument===6) return [...left([4,3,2,1,0]),...right([4,3,2,1,0])];
    return [];
  })();
  const noteLabel = (n:string) => { const m=/^([A-G](?:#|b)?)(-?\d+)$/.exec(n); const pitch=m?.[1]??n; return latin?(names[pitch]??pitch)+(m?.[2]??"") : n; };
  const tunerStatus = !p.tuner ? "Toque uma corda" : good ? "Afinado! · "+p.tuner.frequency.toFixed(2)+" Hz" : cents>0 ? "Afrouxe a tarraxa" : "Aperte a tarraxa";
  if(!p.open)return null;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Afinador profissional"><div className="flex h-full w-full max-w-5xl flex-col overflow-hidden border border-[#1f2937] bg-[#0b0f17] text-slate-100 sm:h-[92vh] sm:rounded-3xl">
    <header className="flex items-center justify-between border-b border-[#1f2937] bg-[#111827] p-4"><div><p className="text-[10px] tracking-widest text-emerald-400">TONALIDADEZ STUDIO</p><h2 className="text-xl font-black">Afinador Profissional</h2></div><span className={"text-xs "+(p.microphoneActive?"text-emerald-300":"text-amber-300")}>{p.microphoneActive?"MICROFONE ATIVO":p.running?"OUTRA FONTE DE ÁUDIO":"MICROFONE DESATIVADO"}</span><button onClick={p.onClose} className="border border-slate-700 px-3 py-2">✕</button></header>
    <nav className="grid grid-cols-4 border-b border-[#1f2937]">{["Afinador","Corda a corda","Cromático","Conferir tudo"].map((n,i)=><button key={n} onClick={()=>setTab(i)} className={"border-b-2 p-3 text-xs font-bold "+(tab===i?"border-emerald-400 text-emerald-300":"border-transparent text-slate-500")}>{n}</button>)}</nav>
    <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[250px_1fr]">
      <aside className="space-y-3 border-b border-[#1f2937] bg-[#111827] p-4 lg:border-r">
        <label className="block text-xs text-slate-400">Instrumento<select value={instrument} onChange={e=>{setInstrument(Number(e.target.value));setTarget(null);setChecked({});}} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f17] p-2">{instruments.map((x,i)=><option key={x.name} value={i}>{x.name}</option>)}</select></label>
        {instrument===0&&<label className="block text-xs text-slate-400">Afinação<select value={tuning} onChange={e=>{setTuning(Number(e.target.value));setTarget(null);setChecked({});}} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f17] p-2">{tuningPresets.map((x,i)=><option key={x.label} value={i}>{x.label}</option>)}</select></label>}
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
            {instrument===7 ? <div className="mx-auto flex max-w-md justify-center rounded-xl border border-slate-700 bg-[#080c13] p-3 shadow-inner"><div className="relative flex h-64 w-full max-w-[330px]">{Array.from({length:13},(_,i)=>{const n=pianoNotes[39+i];const isActive=!!p.tuner&&midi(n)===p.tuner.midi;const black=[1,3,6,8,10].includes(i);return <button key={i} type="button" aria-label={"Tocar "+n} onClick={()=>{setTarget(39+i);play(n,true);}} className={"relative h-full flex-1 rounded-b-md border border-slate-400 transition "+(black?"z-10 -mx-2 h-[65%] flex-[0.58] rounded-b bg-gradient-to-b from-slate-700 to-black":"bg-gradient-to-b from-white to-slate-200")+(isActive?(good?" ring-2 ring-emerald-400 shadow-[0_0_18px_rgba(52,211,153,.65)]":" ring-2 ring-amber-400 shadow-[0_0_18px_rgba(251,191,36,.5)]"):"")}><span className={"absolute bottom-2 left-0 right-0 text-[9px] "+(black?"text-slate-400":"text-slate-600")}>{i===0?"C":i===2?"D":i===4?"E":i===5?"F":i===7?"G":i===9?"A":i===11?"B":""}</span></button>})}</div></div> :
            <div className="mx-auto w-full max-w-[390px] overflow-hidden">
              <svg viewBox="0 0 390 440" className="mx-auto h-[min(66vh,440px)] w-full" role="img" aria-label={"Headstock vertical de "+instruments[instrument].name}>
                <defs>
                  <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6b3b2b"/><stop offset=".38" stopColor="#291812"/><stop offset=".7" stopColor="#4a2920"/><stop offset="1" stopColor="#160f0d"/></linearGradient>
                  <linearGradient id="graphite" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#64748b"/><stop offset=".45" stopColor="#202b3b"/><stop offset="1" stopColor="#0b1220"/></linearGradient>
                  <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f8fafc"/><stop offset=".35" stopColor="#94a3b8"/><stop offset=".7" stopColor="#475569"/><stop offset="1" stopColor="#cbd5e1"/></linearGradient>
                  <linearGradient id="string" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#64748b"/><stop offset=".5" stopColor="#f8fafc"/><stop offset="1" stopColor="#64748b"/></linearGradient>
                </defs>
                <path d="M145 430 L145 340 Q128 328 128 300 L128 115 Q128 70 160 34 Q195 5 230 34 Q262 70 262 115 L262 300 Q262 328 245 340 L245 430Z" fill={instrument===1||instrument===2||instrument===3?"url(#graphite)":"url(#wood)"} stroke="#9ca3af" strokeOpacity=".45" strokeWidth="2"/>
                <path d="M139 336 L139 118 Q139 76 166 43 Q195 19 224 43 Q251 76 251 118 L251 336Z" fill="none" stroke="#d6a77b" strokeOpacity=".22"/>
                {Array.from({length:8},(_,i)=><path key={"grain"+i} d={"M"+(151+i*12)+" 65 Q"+(145+i*12)+" 155 "+(153+i*11)+" 275"} fill="none" stroke="#d7a17c" strokeOpacity=".10" strokeWidth="1"/>)}
                <rect x="136" y="328" width="118" height="13" rx="3" fill="url(#metal)" stroke="#e2e8f0" strokeWidth="1"/>
                <path d="M146 341 L244 341 L240 430 L150 430Z" fill="url(#graphite)" stroke="#94a3b8" strokeOpacity=".4"/>
                {pegRows.map((peg,i)=>{const left=peg.side==="left";const px=left?103:287;const sx=left?151:239;const isActive=active===peg.index;const lit=isActive&&!!p.tuner;return <g key={i} onClick={()=>{setTarget(peg.index);if(peg.note)play(peg.note,true);}} className="cursor-pointer">
                  <path d={"M195 342 L"+sx+" 342 L"+(left?px+10:px-10)+" "+peg.y} fill="none" stroke={lit?(good?"#34d399":"#fbbf24"):"url(#string)"} strokeWidth={lit?2.5:1.25} opacity={lit?1:.8}/>
                  <circle cx={px} cy={peg.y} r="13" fill="url(#metal)" stroke={lit?(good?"#34d399":"#fbbf24"):"#334155"} strokeWidth={lit?3:1.5}/>
                  <circle cx={px} cy={peg.y} r="5" fill="#263449" stroke="#cbd5e1" strokeWidth="1"/>
                  <path d={"M"+(px-6)+" "+(peg.y-2)+" l12 4"} stroke="#f8fafc" strokeOpacity=".8" strokeWidth="1.5"/>
                  <rect x={left?4:316} y={peg.y-13} width="65" height="26" rx="7" fill={lit?(good?"#064e3b":"#78350f"):"#111827"} stroke={lit?(good?"#34d399":"#fbbf24"):"#475569"} strokeWidth={lit?2:1}/>
                  <text x={left?36:348.5} y={peg.y+4} textAnchor="middle" fontSize="11" fontWeight="700" fill={lit?"#ecfdf5":"#cbd5e1"}>{noteLabel(peg.note)}</text>
                </g>})}
                <text x="195" y="416" textAnchor="middle" fill="#94a3b8" fontSize="8" letterSpacing="2">TONALIDADEZ</text>
              </svg>
            </div>}
            <div className="mt-2 text-center"><div className="text-6xl font-black tracking-tight">{shown}<small className="ml-2 text-2xl text-slate-500">{parts?.[2]}</small></div><p className="mt-1 text-xl tabular-nums text-slate-200">{p.tuner?p.tuner.frequency.toFixed(2)+" Hz":"— Hz"}</p><p className={"mt-1 text-xs tabular-nums "+(good?"text-emerald-300":"text-amber-300")}>{p.tuner?(cents>0?"+":"")+cents.toFixed(1)+" cents":"Aguardando sinal de áudio"}</p></div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">{notes.map((n,i)=><button key={n+i} type="button" onClick={()=>{setTarget(i);play(n,true);}} className={"rounded-lg border px-3 py-2 text-xs font-semibold transition "+(active===i?(good?"border-emerald-400 bg-emerald-400/10 text-emerald-300":"border-amber-400 bg-amber-400/10 text-amber-200"):"border-slate-700 bg-[#111827] text-slate-400 hover:border-slate-500")}>{noteLabel(n)}</button>)}</div>
        </div>}{tab===1&&<div className="space-y-4"><h3 className="text-2xl font-bold">{instrument===7?"Piano · modo cromático":target===null?"Modo automático":"Toque a corda "+(notes[target]??"")}</h3><p>{status}</p><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{notes.map((n,i)=>({n,i})).filter(({n})=>instrument!==7||Math.abs(midi(n)-(p.tuner?.midi??60))<=6).map(({n,i})=><button key={n+i} onClick={()=>{setTarget(i);play(n);}} className={"border p-4 text-left "+(active===i?"border-emerald-400 bg-emerald-400/10":"border-slate-700")}><b className="text-2xl">{n}</b><p className="text-xs text-slate-500">{stringNames[n[0]] ?? ""}{n.includes("#") ? "♯" : ""}</p><div className="mt-3 flex h-24 justify-center"><div className="relative h-full w-1 rounded bg-slate-700"><div className="absolute left-1/2 h-2 w-4 -translate-x-1/2 rounded bg-emerald-400" style={{bottom:Math.max(0,Math.min(100,50+(p.tuner?1200*Math.log2(p.tuner.frequency/hz(n,a4)):0)))+"%"}}/></div></div></button>)}</div><button onClick={()=>setTarget(null)} className="text-xs text-emerald-300">Modo automático</button>{meter}</div>}
        {tab===2&&<div className="space-y-4 text-center"><p className="text-xs tracking-widest text-slate-500">CROMÁTICO · PRECISÃO LIVRE</p><div className="text-8xl font-black">{shown}<small className="text-3xl">{parts?.[2]}</small></div><p className="text-2xl">{p.tuner?p.tuner.frequency.toFixed(2)+" Hz":"Aguardando sinal"}</p>{meter}<div className="grid grid-cols-12 gap-1">{["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"].map(n=><div key={n} className={"bg-[#111827] py-3 text-[10px] "+(n.replace("♯","#")===parts?.[1]?"bg-emerald-400 text-black":"")}>{n}</div>)}</div><p>{noteCents.toFixed(1)} cents · A4 {a4} Hz</p></div>}
        {tab===3&&<div className="space-y-4"><h3 className="text-2xl font-bold">{instrument===7?"Piano · afinação cromática":"Conferir todas as cordas"}</h3>{instrument===7&&<p className="text-sm text-slate-400">O teclado usa referência cromática; toque cada tecla e acompanhe o desvio no medidor.</p>}<p className="text-sm text-slate-400">Toque todas as cordas soltas uma a uma ou em sequência para validar a afinação.</p><div className="grid gap-2" style={{gridTemplateColumns:"repeat("+Math.max(1,Math.min(notes.length,7))+",minmax(0,1fr))"}}>{(instrument===7?[]:notes).map((n,i)=><div key={n+i} className={"border p-2 text-center "+(checked[n]?"border-emerald-400 bg-emerald-400/10":"border-slate-700")}><b>{n}</b><div className="mx-auto my-3 flex h-32 w-4 items-end bg-slate-700"><div className="w-full bg-emerald-400" style={{height:(active===i&&good?100-Math.abs(cents)*2:0)+"%"}}/></div><p className="text-[10px]">{checked[n]?"✓ Afinada":active===i?"Detectando":"Pendente"}</p></div>)}</div><p className="text-xs text-slate-500">Selo após 1,2 segundo de estabilidade dentro da precisão escolhida.</p></div>}
      </section>
    </div><footer className="flex justify-between border-t border-[#1f2937] bg-[#111827] p-3 text-[10px] text-slate-500"><span>TONALIDADEZ · MPM · A4 {a4} Hz</span><span>{p.devices.find(d=>d.deviceId===p.selectedDeviceId)?.label??"Entrada padrão"}</span></footer>
  </div></div>;
}
