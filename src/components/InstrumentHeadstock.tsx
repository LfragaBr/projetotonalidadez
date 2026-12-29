"use client";
import React from "react";
import HeadstockVector from "@/components/headstocks/HeadstockVector";
type Props={instrument:number;notes:readonly string[];activeIndex:number|null;inTune:boolean;latin:boolean;autoMode:boolean;onAuto:()=>void;onSelect:(index:number,note:string)=>void};
type Peg={index:number;side:"left"|"right";y:number};
const layouts:Record<number,Peg[]> = {
  0:[{index:2,side:"left",y:155},{index:1,side:"left",y:235},{index:0,side:"left",y:315},{index:3,side:"right",y:155},{index:4,side:"right",y:235},{index:5,side:"right",y:315}],
  1:[5,4,3,2,1,0].map((index,i)=>({index,side:"left",y:76+i*50})),
  2:[6,5,4,3,2,1,0].map((index,i)=>({index,side:"left",y:65+i*43})),
  3:[3,2,1,0].map((index,i)=>({index,side:"left",y:96+i*82})),
  4:[{index:2,side:"left",y:116},{index:1,side:"left",y:206},{index:0,side:"left",y:296},{index:3,side:"right",y:160},{index:4,side:"right",y:250}],
  5:[{index:1,side:"left",y:156},{index:0,side:"left",y:260},{index:2,side:"right",y:156},{index:3,side:"right",y:260}],
  6:[{index:1,side:"left",y:146},{index:0,side:"left",y:254},{index:2,side:"right",y:146},{index:3,side:"right",y:254}],
  7:[0,1,2,3,4].flatMap((index,i)=>[{index,side:"left" as const,y:74+i*67},{index,side:"right" as const,y:74+i*67}]),
  8:[3,2,1,0].map((index,i)=>({index,side:"left",y:96+i*82})),
  9:[3,2,1,0].map((index,i)=>({index,side:"left",y:96+i*82}))
};
const images:Record<number,string>={0:"/headstocks/violao.png",1:"/headstocks/guitarra.png",2:"/headstocks/guitarra7.png",3:"/headstocks/baixo4.png",4:"/headstocks/baixo5.png",5:"/headstocks/ukulele.png",6:"/headstocks/cavaquinho.png",7:"/headstocks/viola.png",8:"/headstocks/baixo-acustico.png",9:"/headstocks/violoncelo.png"};
const names=["Violão · 3+3","Guitarra · 6 em linha","Guitarra · 7 em linha","Contrabaixo · 4 em linha","Contrabaixo · 3+2","Ukulele · 2+2","Cavaquinho · 2+2","Viola caipira · 5+5","Baixo acústico · 4 em linha","Violoncelo · 4 em linha"];
type DecalConfig={x:number;y:number;rotation:number;size:number;showDecal:boolean;mapleContrast?:boolean};
const decalPositions:Record<number,DecalConfig>={
  // Coordenadas convertidas dos percentuais do headstock (viewBox 440 x 540).
  0:{x:220,y:210.6,rotation:-90,size:25,showDecal:true},
  1:{x:281.6,y:248.4,rotation:-96,size:25,showDecal:true,mapleContrast:true},
  2:{x:286,y:243,rotation:-94,size:23,showDecal:true},
  3:{x:290.4,y:270,rotation:-96,size:24,showDecal:true,mapleContrast:true},
  4:{x:211.2,y:91.8,rotation:12,size:23,showDecal:true},
  5:{x:220,y:237.6,rotation:-90,size:24,showDecal:true},
  6:{x:220,y:243,rotation:-90,size:24,showDecal:true},
  7:{x:220,y:97.2,rotation:0,size:22,showDecal:true},
  8:{x:220,y:195,rotation:-90,size:23,showDecal:false},
  9:{x:220,y:195,rotation:-90,size:23,showDecal:false}
};
const latinNames:Record<string,string>={C:"Dó","C#":"Dó♯",Db:"Ré♭",D:"Ré","D#":"Ré♯",Eb:"Mi♭",E:"Mi",F:"Fá","F#":"Fá♯",Gb:"Sol♭",G:"Sol","G#":"Sol♯",Ab:"Lá♭",A:"Lá","A#":"Lá♯",Bb:"Si♭",B:"Si"};
function label(note:string,latin:boolean){const m=/^([A-G](?:#|b)?)(-?\d+)$/.exec(note);return m?(latin?latinNames[m[1]]??m[1]:m[1])+m[2]:note;}
export default function InstrumentHeadstock(p:Props){
 if(p.instrument===10)return <div className="mx-auto w-full max-w-[480px] px-1 py-2"><div className="mb-2 flex items-center justify-between text-[9px] font-bold tracking-[.2em] text-slate-500"><span>TECLADO CROMÁTICO</span><button type="button" onClick={p.onAuto} className={p.autoMode?"text-emerald-300":"text-slate-400"}>Auto</button></div><HeadstockVector instrument={8} notes={p.notes} activeIndex={p.activeIndex} inTune={p.inTune} latin={p.latin} onSelect={p.onSelect}/></div>;
 const pegs=layouts[p.instrument]??layouts[0],tone=p.inTune?"#10B981":"#F59E0B";
 return <div className="mx-auto w-full max-w-[480px] px-1 py-2">
  <div className="mb-2 flex items-center justify-between gap-2 px-2 text-[9px] font-bold tracking-[.16em] text-slate-500"><span>HEADSTOCK ORIGINAL · VISTA FRONTAL</span><span>{names[p.instrument]??names[0]}</span></div>
  <div className="relative mx-auto aspect-[440/540] w-full max-w-[440px]">
   <img src={images[p.instrument]??images[0]} alt={"Headstock real de "+(names[p.instrument]??"instrumento")} className="absolute inset-0 h-full w-full object-contain" draggable={false}/>
   <svg viewBox="0 0 440 540" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full overflow-visible" role="group" aria-label="Tarraxas selecionáveis">
    <defs><linearGradient id="tonalidadezMetal" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stopColor="#FDE68A"/><stop offset="48%" stopColor="#F5D58A"/><stop offset="100%" stopColor="#D97706"/></linearGradient><filter id="tonalidadezMapleShadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="1.4" result="blur"/><feOffset in="blur" dx="1" dy="1.5" result="shadow"/><feComponentTransfer in="shadow" result="softShadow"><feFuncA type="linear" slope=".58"/></feComponentTransfer><feMerge><feMergeNode in="softShadow"/><feMergeNode in="SourceGraphic"/></feMerge></filter><filter id="tonalidadezVarnish" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur in="SourceAlpha" stdDeviation="1.1" result="blur"/><feOffset dy="1" result="offset"/><feComponentTransfer><feFuncA type="linear" slope=".32"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter><filter id="pegAmberGlow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter><filter id="pegGreenGlow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="7" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    {decalPositions[p.instrument]?.showDecal===true&&(()=>{const decal=decalPositions[p.instrument];return <text x={decal.x} y={decal.y} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${decal.rotation} ${decal.x} ${decal.y})`} fontFamily="var(--font-headstock-script), cursive" fontSize={decal.size} letterSpacing=".4" fill="url(#tonalidadezMetal)" stroke={decal.mapleContrast?"#3B2A1B":"#68451D"} strokeWidth={decal.mapleContrast?".9":".65"} paintOrder="stroke" opacity=".88" filter={decal.mapleContrast?"url(#tonalidadezMapleShadow)":"url(#tonalidadezVarnish)"} className="pointer-events-none select-none" style={{userSelect:"none"}}>Tonalidadez</text>;})()}
    {pegs.map((peg,i)=>{const active=p.activeIndex===peg.index,x=peg.side==="left"?82:358,labelX=peg.side==="left"?4:362,color=active?tone:"#94A3B8";return <g key={i} role="button" tabIndex={0} aria-label={"Selecionar corda "+(p.notes[peg.index]??"")} className="cursor-pointer" onClick={()=>p.notes[peg.index]&&p.onSelect(peg.index,p.notes[peg.index])} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();p.notes[peg.index]&&p.onSelect(peg.index,p.notes[peg.index]);}}}>{active&&<><circle cx={x} cy={peg.y} r="27" fill="none" stroke={color} strokeWidth="3" filter={p.inTune?"url(#pegGreenGlow)":"url(#pegAmberGlow)"}/><circle cx={x} cy={peg.y} r="17" fill={color} opacity=".18"/></>}<circle cx={x} cy={peg.y} r="11" fill="#0B1220" fillOpacity=".84" stroke={color} strokeWidth={active?3:1.5}/><circle cx={x} cy={peg.y} r="4.5" fill={active?color:"#CBD5E1"}/><rect x={labelX} y={peg.y-12} width="74" height="24" rx="7" fill="#0B1220" fillOpacity=".9" stroke={color} strokeWidth={active?2:1}/><text x={labelX+37} y={peg.y+4} textAnchor="middle" fontSize="10" fontWeight="800" fill="#F8FAFC">{label(p.notes[peg.index]??"",p.latin)}</text></g>;})}
   </svg>
  </div>
  <div className="mt-2 flex items-center justify-center gap-3 text-[11px]"><button type="button" onClick={p.onAuto} aria-pressed={p.autoMode} className={"rounded-full border px-4 py-1.5 font-bold "+(p.autoMode?"border-emerald-400 bg-emerald-400/10 text-emerald-300":"border-slate-600 text-slate-300")}>◎ Auto</button><span className="text-slate-500">{p.autoMode?"Detecção automática por proximidade ativa":"Corda travada manualmente"}</span></div>
  <p className="mt-2 text-center text-[10px] text-slate-500">Toque em uma tarraxa para travar a corda; use Auto para voltar à detecção automática.</p>
 </div>;
}
