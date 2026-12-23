"use client";
import React from "react";

type InstrumentHeadstockProps = {
  instrument: number;
  notes: readonly string[];
  activeIndex: number | null;
  inTune: boolean;
  latin: boolean;
  onSelect: (index: number, note: string) => void;
};

const NOTE_NAMES: Record<string,string> = {
  C:"Dó","C#":"Dó♯",Db:"Ré♭",D:"Ré","D#":"Ré♯",Eb:"Mi♭",E:"Mi",
  F:"Fá","F#":"Fá♯",Gb:"Sol♭",G:"Sol","G#":"Sol♯",Ab:"Lá♭",
  A:"Lá","A#":"Lá♯",Bb:"Si♭",B:"Si"
};

type Peg = { index:number; side:"left"|"right"; y:number; pair?:boolean };

function noteName(note:string, latin:boolean) {
  const match = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note);
  return latin && match ? (NOTE_NAMES[match[1]] ?? match[1])+match[2] : note;
}

export default function InstrumentHeadstock({instrument,notes,activeIndex,inTune,latin,onSelect}:InstrumentHeadstockProps) {
  if (instrument === 8) {
    const start = Math.max(0, Math.min(75, (activeIndex ?? 39)-6));
    const visible = notes.slice(start,start+13);
    const black = new Set([1,3,6,8,10]);
    return <div className="mx-auto w-full max-w-[430px] rounded-2xl border border-slate-700/80 bg-[#080d16] p-4 shadow-[inset_0_2px_18px_rgba(0,0,0,.8)]">
      <div className="mb-3 flex items-center justify-between text-[10px] tracking-[.2em] text-slate-500"><span>TECLADO CROMÁTICO</span><span>1 OITAVA</span></div>
      <div className="relative flex h-56 w-full select-none">
        {visible.map((n,i)=>{
          const idx=start+i, isBlack=black.has(i), lit=activeIndex===idx;
          return <button key={n+idx} type="button" aria-label={"Tocar "+n} onClick={()=>onSelect(idx,n)}
            className={"relative min-w-0 transition-all "+(isBlack
              ? "z-10 -mx-[1.7%] h-[64%] flex-[.62] rounded-b-md border border-slate-950 bg-gradient-to-b from-slate-600 via-slate-800 to-black shadow-[0_5px_7px_rgba(0,0,0,.8)]"
              : "h-full flex-1 rounded-b-lg border border-slate-300 bg-gradient-to-b from-white via-slate-100 to-slate-300 shadow-[0_5px_7px_rgba(0,0,0,.45)]")
              +(lit?(inTune?" ring-2 ring-emerald-400 shadow-[0_0_20px_rgba(52,211,153,.75)]":" ring-2 ring-amber-400 shadow-[0_0_18px_rgba(251,191,36,.6)]"):"")}>
            <span className={"absolute inset-x-0 bottom-2 text-center text-[9px] font-bold "+(isBlack?"text-slate-300":"text-slate-600")}>{n.replace(/-?\d+$/,"")}</span>
          </button>;
        })}
      </div>
      <p className="mt-3 text-center text-[10px] text-slate-500">Selecione uma tecla para ouvir a referência</p>
    </div>;
  }

  const left = (indices:number[], firstY:number, step:number):Peg[] => indices.map((index,i)=>({index,side:"left",y:firstY+i*step}));
  const right = (indices:number[], firstY:number, step:number):Peg[] => indices.map((index,i)=>({index,side:"right",y:firstY+i*step}));
  const layouts: Peg[][] = [
    [...left([2,1,0],92,57),...right([3,4,5],92,57)],
    left([5,4,3,2,1,0],78,49),
    left([6,5,4,3,2,1,0],67,43),
    left([3,2,1,0],100,61),
    [...left([2,1,0],103,65),...right([3,4],136,65)],
    [...left([1,0],125,78),...right([2,3],125,78)],
    [...left([1,0],125,78),...right([2,3],125,78)],
    [4,3,2,1,0].flatMap((index,i):Peg[]=>[
      {index,side:"left",y:72+i*47,pair:true},
      {index,side:"right",y:72+i*47,pair:true}
    ])
  ];
  const pegs = layouts[instrument] ?? layouts[0];
  const headPaths = [
    "M148 34 Q195 18 242 34 L248 102 Q270 125 258 158 L247 304 Q242 329 222 342 L168 342 Q148 329 143 304 L132 158 Q120 125 142 102Z",
    "M155 28 Q193 17 231 32 Q252 48 245 83 L239 119 Q255 135 249 161 L238 324 Q234 345 212 350 L161 350 Q139 343 137 321 L126 142 Q124 111 143 96 L137 57 Q137 37 155 28Z",
    "M154 27 L232 27 Q258 40 246 82 L240 119 Q260 142 248 170 L235 326 Q231 347 209 352 L160 352 Q137 344 135 320 L124 143 Q121 113 143 96 L137 55 Q137 35 154 27Z",
    "M153 27 Q195 15 237 30 L246 90 Q255 117 246 143 L237 328 Q231 351 207 354 L160 354 Q137 346 135 322 L126 143 Q119 111 142 88Z",
    "M151 26 Q194 12 239 28 L248 100 Q257 124 246 151 L239 325 Q232 350 208 354 L159 354 Q135 347 132 322 L125 145 Q119 114 142 91Z",
    "M160 35 Q195 19 230 35 Q247 48 242 82 L235 118 Q250 139 240 166 L230 298 Q225 322 205 329 L166 329 Q146 321 141 299 L130 165 Q122 138 140 117 L135 77 Q134 49 160 35Z",
    "M158 30 Q195 16 232 32 Q248 47 243 81 L237 118 Q251 139 241 164 L231 300 Q225 324 205 332 L165 332 Q145 325 140 301 L130 164 Q123 138 140 117 L135 73 Q134 46 158 30Z",
    "M151 22 Q195 10 239 23 L246 70 Q258 88 250 112 L244 340 Q239 365 216 370 L158 370 Q135 363 130 340 L136 112 Q128 88 140 70Z"
  ];
  const wood = instrument===1 ? "url(#maple)" : instrument===2||instrument===4 ? "url(#gloss)" : instrument===3 ? "url(#basswood)" : instrument===5 ? "url(#uke)" : instrument===7 ? "url(#viola)" : "url(#mahogany)";
  const stringColor = (index:number) => activeIndex===index ? (inTune?"#34d399":"#fbbf24") : "#d5dce5";
  const isAcoustic = instrument===0||instrument===5||instrument===6||instrument===7;
  const trefoil = instrument===3||instrument===4;
  return <div className="mx-auto w-full max-w-[430px] overflow-hidden rounded-2xl border border-slate-700/70 bg-[radial-gradient(ellipse_at_50%_10%,rgba(42,58,74,.4),rgba(5,10,18,.95)_72%)] px-1 py-2">
    <svg viewBox="0 0 390 430" className="mx-auto block h-auto max-h-[490px] w-full" role="img" aria-label={"Headstock anatômico de "+["Violão de seis cordas","Guitarra de seis cordas","Guitarra de sete cordas","Contrabaixo de quatro cordas","Contrabaixo de cinco cordas","Ukulele","Cavaquinho","Viola caipira"][instrument]}>
      <defs>
        <linearGradient id="mahogany" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#9b6041"/><stop offset=".25" stopColor="#4a241b"/><stop offset=".6" stopColor="#25120f"/><stop offset="1" stopColor="#6c3927"/></linearGradient>
        <linearGradient id="maple" x1="0" y1="0" x2="1" y2="0"><stop stopColor="#e8c99b"/><stop offset=".35" stopColor="#b88c5b"/><stop offset=".7" stopColor="#e5c69a"/><stop offset="1" stopColor="#8c633f"/></linearGradient>
        <linearGradient id="gloss" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#657080"/><stop offset=".22" stopColor="#111827"/><stop offset=".55" stopColor="#02040a"/><stop offset=".82" stopColor="#293548"/><stop offset="1" stopColor="#05070c"/></linearGradient>
        <linearGradient id="basswood" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#64748b"/><stop offset=".45" stopColor="#202b3b"/><stop offset="1" stopColor="#080d17"/></linearGradient>
        <linearGradient id="uke" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#d6a36c"/><stop offset=".5" stopColor="#75432b"/><stop offset="1" stopColor="#2b1712"/></linearGradient>
        <linearGradient id="viola" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#70402a"/><stop offset=".5" stopColor="#26120f"/><stop offset="1" stopColor="#8c5835"/></linearGradient>
        <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff"/><stop offset=".25" stopColor="#aebdca"/><stop offset=".5" stopColor="#526171"/><stop offset=".75" stopColor="#edf4f8"/><stop offset="1" stopColor="#718096"/></linearGradient>
        <linearGradient id="nut" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff3d5"/><stop offset="1" stopColor="#b8a17b"/></linearGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff0a6"/><stop offset=".5" stopColor="#bd8b32"/><stop offset="1" stopColor="#704a18"/></linearGradient>
        <filter id="metalShadow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="2.2" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      {/* Braço, escala e filetes de acabamento */}
      <path d="M158 430 L158 322 Q195 308 232 322 L232 430Z" fill="#171a1e" stroke="#a6aab0" strokeOpacity=".5"/>
      <path d="M166 430 L166 326 L224 326 L224 430Z" fill="#34251f" stroke="#b18a63" strokeOpacity=".45"/>
      {[350,371,392,413].map(y=><g key={y}><path d={"M166 "+y+" H224"} stroke="#c6ccd4" strokeWidth="2.5"/><path d={"M166 "+(y+2)+" H224"} stroke="#596574" strokeWidth="1"/></g>)}
      <path d={headPaths[instrument]} fill={wood} stroke={instrument===4?"#dce3ed":"#d2b18b"} strokeWidth={instrument===4?3:1.8}/>
      <path d="M148 43 Q195 27 238 43 M145 62 Q195 48 245 62 M145 88 Q195 74 245 88" fill="none" stroke="#e5c29a" strokeOpacity=".2"/>
      {Array.from({length:9},(_,i)=><path key={"grain"+i} d={"M"+(151+i*10)+" 40 Q"+(140+i*10)+" 145 "+(153+i*9)+" 290"} fill="none" stroke={instrument===1?"#fff1d6":"#d6a17a"} strokeOpacity={instrument===1?".17":".13"} strokeWidth="1.2"/>)}
      {/* tampa do tensor e ornamento */}
      <rect x="174" y={instrument===7?286:278} width="42" height="27" rx="7" fill={instrument===4?"#090b10":"#111827"} stroke={instrument===4?"url(#gold)":"#aab4c0"} strokeWidth="1.5"/>
      <circle cx="195" cy={instrument===7?299:291} r="4" fill="url(#chrome)" stroke="#202b39"/>
      <path d="M177 285 Q195 278 213 285" fill="none" stroke="#fff" strokeOpacity=".2"/>
      {/* pestana */}
      <rect x="151" y="316" width="88" height="10" rx="2" fill={instrument===4?"url(#gold)":"url(#nut)"} stroke="#f8e8c5" strokeOpacity=".55"/>
      {/* cordas, enrolamentos e ferragens */}
      {notes.map((n,index)=>{
        const peg=pegs.find(p=>p.index===index) ?? pegs[index];
        const same=pegs.filter(p=>p.index===index);
        const slot=same.indexOf(peg);
        const x= instrument===7 ? 170+index*12 : 166+index*(instrument===2?9:11);
        const endX=instrument===7?x:x;
        const pegX=peg.side==="left"? (instrument===7?112:instrument===5||instrument===6?112:instrument===0?104:instrument===4?104:100) : (instrument===7?278:instrument===0?286:instrument===4?286:278);
        const active=activeIndex===index;
        const stroke=stringColor(index);
        const thickness=instrument===3||instrument===4?1.8-index*.12:instrument===7?1.3:1.05-index*.07;
        return <g key={n+index}>
          <path d={"M"+x+" 426 Q"+(x-2)+" 370 "+(x-1)+" 326 L"+(pegX+(peg.side==="left"?10:-10))+" "+peg.y} fill="none" stroke="#05080d" strokeWidth={thickness+2} opacity=".65"/>
          <path d={"M"+x+" 426 Q"+(x-2)+" 370 "+(x-1)+" 326 L"+(pegX+(peg.side==="left"?10:-10))+" "+peg.y} fill="none" stroke={stroke} strokeWidth={thickness+(active?1:0)} filter={active?"url(#metalShadow)":undefined}/>
          {same.length>1 && <path d={"M"+(x+2)+" 426 L"+(pegX+(peg.side==="left"?10:-10))+" "+(peg.y+3)} stroke={stroke} strokeWidth=".65" opacity=".85"/>}
        </g>;
      })}
      <rect x="151" y="315" width="88" height="12" rx="2" fill="url(#nut)" stroke="#f7e8c8" strokeWidth="1"/>
      {pegs.map((peg,i)=>{
        const left=peg.side==="left", px=left?(instrument===7?100:instrument===5||instrument===6?104:instrument===0?91:instrument===4?91:88):(instrument===7?290:instrument===0?299:instrument===4?299:286);
        const active=activeIndex===peg.index, lit=active&&activeIndex!==null, color=lit?(inTune?"#34d399":"#fbbf24"):"#64748b";
        const labelX=left?6:314;
        const width=instrument===7?65:70;
        return <g key={"peg"+i} className="cursor-pointer" role="button" tabIndex={0} aria-label={"Tocar "+notes[peg.index]} onClick={()=>onSelect(peg.index,notes[peg.index])} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(peg.index,notes[peg.index]);}}}>
          {/* botão/etiqueta alinhado à tarraxa */}
          <rect x={labelX} y={peg.y-12} width={width} height="24" rx="7" fill={lit?(inTune?"#064e3b":"#78350f"):"#111827"} stroke={color} strokeWidth={lit?2:1}/>
          <text x={labelX+width/2} y={peg.y+4} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={lit?"#ecfdf5":"#cbd5e1"}>{noteName(notes[peg.index],latin)}</text>
          {/* base, poste e enrolamento */}
          <rect x={px-8} y={peg.y-6} width="16" height="12" rx="3" fill="url(#chrome)" stroke="#1e293b" strokeWidth="1"/>
          <path d={"M"+px+" "+(peg.y-5)+" v10"} stroke="#f8fafc" strokeWidth="1.2"/>
          {[0,1,2].map(w=><path key={w} d={"M"+(px-5)+" "+(peg.y-3+w*3)+" h10"} stroke="#475569" strokeWidth=".7"/>)}
          {/* orelha lateral: oval cromada, borboleta ou trevo */}
          {trefoil ? <path d={"M"+(px-4)+" "+(peg.y-5)+" C"+(px-23)+" "+(peg.y-24)+" "+(px-32)+" "+(peg.y-5)+" "+(px-19)+" "+peg.y+" C"+(px-34)+" "+(peg.y+15)+" "+(px-19)+" "+(peg.y+25)+" "+(px-4)+" "+(peg.y+6)+" C"+(px+7)+" "+(peg.y+17)+" "+(px+15)+" "+(peg.y+5)+" "+(px+6)+" "+peg.y+" C"+(px+17)+" "+(peg.y-13)+" "+(px+7)+" "+(peg.y-23)+" "+(px-4)+" "+(peg.y-5)+"Z"} fill="url(#chrome)" stroke={color} strokeWidth={lit?2.5:1.2}/>
            : <g transform={"translate("+px+" "+peg.y+") rotate("+(left?-18:18)+")"}><ellipse cx={left?-19:19} cy="0" rx={instrument===0||instrument===7?17:14} ry={instrument===0||instrument===7?7:6} fill="url(#chrome)" stroke={color} strokeWidth={lit?2.5:1.2}/><ellipse cx={left?-19:19} cy="-1" rx="10" ry="2.2" fill="#fff" opacity=".28"/></g>}
          <circle cx={px} cy={peg.y} r="4.5" fill="url(#chrome)" stroke="#334155"/>
          <circle cx={px} cy={peg.y} r="1.6" fill="#263449"/>
        </g>;
      })}
      <path d="M151 316 L239 316" stroke="#f8fafc" strokeOpacity=".4"/>
      <text x="195" y="408" textAnchor="middle" fontSize="8" letterSpacing="2.2" fill="#94a3b8">TONALIDADEZ STUDIO</text>
    </svg>
  </div>;
}
