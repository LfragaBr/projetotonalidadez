"use client";
import {useEffect,useRef} from "react";
const NOTES=["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
export default function AudioVisualizer({chroma,spectrum,active}:{chroma:number[];spectrum:number[];active:boolean}){const ref=useRef<HTMLCanvasElement>(null);const data=useRef({chroma,spectrum,active});data.current={chroma,spectrum,active};
 useEffect(()=>{const canvas=ref.current;if(!canvas)return;const ctx=canvas.getContext("2d");if(!ctx)return;let frame=0;let raf=0;const draw=()=>{const d=data.current;const w=canvas.clientWidth,h=canvas.clientHeight;const ratio=Math.min(window.devicePixelRatio||1,2);if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio)){canvas.width=Math.floor(w*ratio);canvas.height=Math.floor(h*ratio)}ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
 const bins=d.spectrum.slice(2,Math.min(70,d.spectrum.length));const bw=w/Math.max(1,bins.length);bins.forEach((v,i)=>{const bh=(v/255)*h*.72;ctx.fillStyle="rgba(103,232,249,.75)";ctx.fillRect(i*bw,h-bh,bw*.72,bh)});
 const gap=5,cell=(w-gap*11)/12,base=h-5;d.chroma.forEach((v,i)=>{const bh=Math.max(3,v*h*1.7);ctx.fillStyle="rgba(110,231,183,.85)";ctx.fillRect(i*(cell+gap),base-bh,cell,bh);ctx.fillStyle="#cbd5e1";ctx.font="10px sans-serif";ctx.textAlign="center";ctx.fillText(NOTES[i],i*(cell+gap)+cell/2,h-1)});if(d.active)frame++;raf=requestAnimationFrame(draw)};draw();return()=>cancelAnimationFrame(raf)},[]);
 return <canvas ref={ref} className="h-32 w-full" aria-label="Espectro de frequência e chromagrama em tempo real"/>}
