export type AnalysisMode = "instrumental" | "vocal" | "hybrid";
export type TonalKey = { tonic: string; mode: "major" | "minor"; score: number; confidence: number };
export type PitchResult = { frequency: number; midi: number; note: string; cents: number; clarity: number };
export type AudioAnalysis = { rms: number; db: number; chroma: number[]; key: TonalKey | null; pitch: PitchResult | null; chord: string | null; gated: boolean; phase: "listening" | "final" };
export const REFERENCE_A4_HZ = 440;
import { isRelativeMajorMinorPair } from "./musicTheory";

export const DEFAULT_NOISE_GATE_DB = -50;

const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const MAJOR_PROFILE = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const MINOR_PROFILE = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
function mean(values:number[]):number{return values.reduce((s,v)=>s+v,0)/Math.max(1,values.length)}
function pearson(a:number[],b:number[]):number{const am=mean(a),bm=mean(b);let n=0,da=0,db=0;for(let i=0;i<a.length;i++){const x=a[i]-am,y=b[i]-bm;n+=x*y;da+=x*x;db+=y*y}const den=Math.sqrt(da*db);return den>1e-12?n/den:0}
function hann(n:number):number[]{return Array.from({length:n},(_,i)=>0.5*(1-Math.cos(2*Math.PI*i/Math.max(1,n-1))))}
export function fft(real:number[],imag:number[]):void{const n=real.length;if(n!==imag.length||(n&(n-1))!==0)throw new Error("FFT size must be a matching power of two");for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[real[i],real[j]]=[real[j],real[i]];[imag[i],imag[j]]=[imag[j],imag[i]]}}for(let len=2;len<=n;len<<=1){const angle=-2*Math.PI/len,wr0=Math.cos(angle),wi0=Math.sin(angle);for(let i=0;i<n;i+=len){let wr=1,wi=0;for(let j=0;j<len/2;j++){const u=i+j,v=u+len/2,tr=real[v]*wr-imag[v]*wi,ti=real[v]*wi+imag[v]*wr;real[v]=real[u]-tr;imag[v]=imag[u]-ti;real[u]+=tr;imag[u]+=ti;const next=wr*wr0-wi*wi0;wi=wr*wi0+wi0*0+wr0*wi;wr=next}}}}
function filterOnePole(input:Float32Array,sampleRate:number,cutoff:number,highpass:boolean):Float32Array{if(!Number.isFinite(sampleRate)||sampleRate<=0||cutoff<=0)return new Float32Array(input);const out=new Float32Array(input.length),rc=1/(2*Math.PI*cutoff),dt=1/sampleRate,alpha=highpass?rc/(rc+dt):dt/(rc+dt);let px=0,py=0;for(let i=0;i<input.length;i++){const x=input[i],y=highpass?alpha*(py+x-px):py+alpha*(x-py);out[i]=Number.isFinite(y)?y:0;px=x;py=y}return out}
export function vocalBandpass(input:Float32Array,sampleRate:number):Float32Array{return filterOnePole(filterOnePole(input,sampleRate,80,true),sampleRate,Math.min(1200,sampleRate*0.4),false)}
export function calculateChroma(samples:Float32Array,sampleRate:number,fftSize=8192):number[]{
 if(samples.length<256||!Number.isFinite(sampleRate)||sampleRate<=0)return Array(12).fill(0);
 const size=Math.min(fftSize,2**Math.floor(Math.log2(samples.length)));if(size<256)return Array(12).fill(0);
 const window=hann(size),real=Array(size).fill(0),imag=Array(size).fill(0),offset=Math.max(0,Math.floor((samples.length-size)/2));
 for(let i=0;i<size;i++)real[i]=samples[offset+i]*window[i];fft(real,imag);
 const magnitudes=Array(size/2).fill(0) as number[],binHz=sampleRate/size;
 for(let k=2;k<size/2;k++)magnitudes[k]=Math.hypot(real[k],imag[k]);
 const attenuation=Array(size/2).fill(1) as number[],peaks:number[]=[];
 for(let k=2;k<size/2-1;k++)if(magnitudes[k]>magnitudes[k-1]&&magnitudes[k]>=magnitudes[k+1]&&k*binHz>=65&&k*binHz<=1200)peaks.push(k);
 peaks.sort((a,b)=>magnitudes[b]-magnitudes[a]);const fundamentals:number[]=[];
 for(const peak of peaks){const hz=peak*binHz;if(fundamentals.some(f=>{const ratio=hz/f,nearest=Math.round(ratio);return Math.abs(1200*Math.log2(hz/f))<45||(nearest>=2&&nearest<=5&&Math.abs(ratio-nearest)<0.035)}))continue;fundamentals.push(hz);if(fundamentals.length>=8)break}
 for(const f0 of fundamentals){const baseBin=Math.round(f0/binHz);for(let h=2;h<=5;h++)for(let d=-1;d<=1;d++){const k=baseBin*h+d;if(k>1&&k<attenuation.length)attenuation[k]=Math.min(attenuation[k],0.35)}}
 const chroma=Array(12).fill(0) as number[];
 for(let k=2;k<size/2;k++){const hz=k*binHz;if(hz<45||hz>Math.min(5000,sampleRate/2))continue;const midi=69+12*Math.log2(hz/REFERENCE_A4_HZ),nearest=Math.round(midi),cents=Math.abs(midi-nearest)*100,weight=magnitudes[k]*attenuation[k]*(hz>=80&&hz<=260?1.3:1)*Math.exp(-0.5*(cents/35)**2)/Math.sqrt(hz);chroma[((nearest%12)+12)%12]+=weight}
 const total=chroma.reduce((s,v)=>s+v,0);return total>1e-12?chroma.map(v=>v/total):chroma
}
function scoreKey(chroma:number[],tonicName:string,mode:"major"|"minor"):number{const tonic=NOTE_NAMES.indexOf(tonicName);if(tonic<0)return -1;const profile=mode==="major"?MAJOR_PROFILE:MINOR_PROFILE;return pearson(profile.map((_,i)=>chroma[(i+tonic)%12]),profile)}
export function estimateKey(chroma:number[]):TonalKey|null{if(chroma.length!==12||chroma.some(v=>!Number.isFinite(v))||chroma.every(v=>v<=0))return null;let best:TonalKey|null=null,second=-Infinity;for(let tonic=0;tonic<12;tonic++)for(const mode of ["major","minor"] as const){const profile=mode==="major"?MAJOR_PROFILE:MINOR_PROFILE,score=pearson(profile.map((_,i)=>chroma[(i+tonic)%12]),profile);if(!best||score>best.score){second=best?.score??-Infinity;best={tonic:NOTE_NAMES[tonic],mode,score,confidence:0}}else if(score>second)second=score}if(!best)return null;best.confidence=Math.max(0.4,Math.min(0.98,0.4+Math.max(0,best.score-second)*2.9));return best}

export interface KeyCandidate {
  tonic: string;
  mode: "major" | "minor";
  score: number;
  confidence: number;
}

/**
 * Aplica o desempate I versus vi somente quando os dois candidatos mais fortes
 * são tonalidades relativas. Todas as relações são calculadas modulo 12.
 */
export function resolveRelativeMajorMinorTie(
  candidates: KeyCandidate[],
  chroma: number[],
  chordCounts: ReadonlyMap<string, number> = new Map(),
  firstChordRoot?: number,
  lastChordRoot?: number
): KeyCandidate | null {
  if (!candidates.length) return null;
  const ordered = [...candidates].sort((a, b) => b.score - a.score);
  if (ordered.length < 2) return ordered[0];
  const first = ordered[0];
  const second = ordered[1];
  const major = first.mode === "major" ? first : second.mode === "major" ? second : null;
  const minor = first.mode === "minor" ? first : second.mode === "minor" ? second : null;
  if (!major || !minor) return first;
  const majorRoot = NOTE_NAMES.indexOf(major.tonic);
  const minorRoot = NOTE_NAMES.indexOf(minor.tonic);
  if (majorRoot < 0 || minorRoot < 0 || !isRelativeMajorMinorPair(majorRoot, minorRoot)) return first;

  const count = (root: number, suffixes: string[]): number => suffixes.reduce(
    (sum, suffix) => sum + (chordCounts.get(NOTE_NAMES[((root % 12) + 12) % 12] + suffix) ?? 0), 0
  );
  const majorCadence = count(majorRoot, ["", "7", "maj7"])
    + count(majorRoot + 5, ["", "7", "maj7"])
    + count(majorRoot + 7, ["", "7", "maj7"]);
  const minorCadence = count(minorRoot, ["m", "m7"])
    + count(majorRoot + 4, ["", "7", "maj7"]);
  const totalCadence = majorCadence + minorCadence;

  let majorScore = major.score;
  let minorScore = minor.score;
  const sensitiveMinor = chroma[((majorRoot + 8) % 12 + 12) % 12] ?? 0;
  const majorSeventh = chroma[(majorRoot + 11) % 12] ?? 0;
  if (sensitiveMinor < majorSeventh * 0.45) {
    minorScore *= 0.75;
    majorScore *= 1.15;
  }
  if (totalCadence > 0) {
    const cadenceDelta = (majorCadence - minorCadence) / totalCadence;
    const cadenceAdjustment = 0.12 * cadenceDelta;
    majorScore += cadenceAdjustment;
    minorScore -= cadenceAdjustment;
  }
  if (firstChordRoot !== undefined && ((firstChordRoot % 12) + 12) % 12 === majorRoot) majorScore += 0.04;
  if (lastChordRoot !== undefined && ((lastChordRoot % 12) + 12) % 12 === majorRoot) majorScore += 0.06;
  return majorScore >= minorScore ? { ...major, score: majorScore } : { ...minor, score: minorScore };
}

export function estimateChord(chroma:number[]):string|null{
 if(chroma.length!==12||chroma.some(v=>!Number.isFinite(v))||Math.max(...chroma)<0.0001)return null;
 const max=Math.max(...chroma),active=chroma.map((v,i)=>({i,v})).filter(x=>x.v>=max*0.28);
 if(active.length<=1)return active[0]?"Nota: "+NOTE_NAMES[active[0].i]:null;
 const triads=[{suffix:"",intervals:[0,4,7]},{suffix:"m",intervals:[0,3,7]},{suffix:"dim",intervals:[0,3,6]},{suffix:"aug",intervals:[0,4,8]}];
 const sevenths=[{suffix:"7",intervals:[0,4,7,10],seventh:10},{suffix:"maj7",intervals:[0,4,7,11],seventh:11},{suffix:"m7",intervals:[0,3,7,10],seventh:10},{suffix:"m7b5",intervals:[0,3,6,10],seventh:10}];
 let best:{name:string;score:number}|null=null;
 for(let root=0;root<12;root++)for(const t of triads){const tones=t.intervals.map(i=>(root+i)%12),inside=tones.reduce((s,pc)=>s+chroma[pc],0)/3,outside=chroma.reduce((s,v,pc)=>s+(tones.includes(pc)?0:v),0)/12,score=inside-outside*0.55;if(!best||score>best.score)best={name:NOTE_NAMES[root]+t.suffix,score}}
 if(active.length>=4)for(let root=0;root<12;root++)for(const t of sevenths){const tones=t.intervals.map(i=>(root+i)%12),seventh=chroma[(root+t.seventh)%12],independent=seventh>=0.65*Math.max(chroma[root],chroma[(root+7)%12],1e-9),support=tones.filter(pc=>chroma[pc]>=max*0.28).length;if(!independent||support<4)continue;const score=tones.reduce((s,pc)=>s+chroma[pc],0)/4;if(!best||score>best.score)best={name:NOTE_NAMES[root]+t.suffix,score}}
 return best&&best.score>0.015?best.name:null
}
function hpsFundamental(samples:Float32Array,sampleRate:number,minHz:number,maxHz:number):number|null{
 const size=2**Math.floor(Math.log2(samples.length));if(size<512)return null;
 const real=Array(size).fill(0),imag=Array(size).fill(0);
 for(let i=0;i<size;i++)real[i]=samples[i]*(0.5-0.5*Math.cos(2*Math.PI*i/Math.max(1,size-1)));
 fft(real,imag);const spectrum=Array.from({length:size/2},(_,i)=>Math.hypot(real[i],imag[i]));
 const minBin=Math.max(1,Math.ceil(minHz*size/sampleRate)),maxBin=Math.min(size/2-1,Math.floor(maxHz*size/sampleRate));
 let bestBin=-1,bestScore=-Infinity;
 for(let bin=minBin;bin<=maxBin;bin++){let score=0;for(let harmonic=1;harmonic<=4;harmonic++){const index=bin*harmonic;if(index>=spectrum.length)break;score+=Math.log(Math.max(1e-12,spectrum[index]))}if(score>bestScore){bestScore=score;bestBin=bin}}
 if(bestBin<0)return null;const a=Math.log(Math.max(1e-12,spectrum[bestBin-1])),b=Math.log(Math.max(1e-12,spectrum[bestBin])),d=Math.log(Math.max(1e-12,spectrum[bestBin+1])),den=a-2*b+d,delta=Math.abs(den)>1e-12?Math.max(-0.5,Math.min(0.5,0.5*(a-d)/den)):0;
 return (bestBin+delta)*sampleRate/size;
}
export function detectPitch(samples:Float32Array,sampleRate:number,minHz=55,maxHz=1200):PitchResult|null{
 const size=samples.length;if(size<512||!Number.isFinite(sampleRate)||sampleRate<=0)return null;
 let energy=0;for(let i=0;i<size;i++)energy+=samples[i]*samples[i];const rms2=energy/size;if(!Number.isFinite(rms2)||rms2<1e-7)return null;
 const minLag=Math.max(2,Math.floor(sampleRate/maxHz)),maxLag=Math.min(Math.floor(sampleRate/minHz),Math.floor(size/2));if(maxLag<=minLag)return null;
 const corrAt=(lag:number):number=>{let sum=0;for(let i=0;i<size-lag;i++)sum+=samples[i]*samples[i+lag];return sum/Math.max(1,size-lag)};
 let bestLag=-1,best=-Infinity;const correlations=new Float64Array(maxLag+1);
 for(let lag=minLag;lag<=maxLag;lag++){const value=corrAt(lag);correlations[lag]=value;if(value>best){best=value;bestLag=lag}}
 if(bestLag<0||!Number.isFinite(best))return null;
 // Parabolic interpolation around the autocorrelation maximum provides sub-sample period precision.
 const left=bestLag>minLag?correlations[bestLag-1]:best,right=bestLag<maxLag?correlations[bestLag+1]:best;
 const denominator=left-2*best+right;const offset=Math.abs(denominator)>1e-12?Math.max(-0.5,Math.min(0.5,0.5*(left-right)/denominator)):0;
 const period=bestLag+offset;if(period<=0)return null;
 const hz=sampleRate/period;if(!Number.isFinite(hz)||hz<minHz||hz>maxHz)return null;
 const midiFloat=69+12*Math.log2(hz/REFERENCE_A4_HZ),midi=Math.round(midiFloat);
 return{frequency:hz,midi,note:NOTE_NAMES[(midi%12+12)%12]+(Math.floor(midi/12)-1),cents:(midiFloat-midi)*100,clarity:Math.max(0,Math.min(1,best/rms2))}
}
export class AdaptiveStabilizer{private history:Array<{key:string;weight:number}>=[];constructor(private readonly windowSize=9,private readonly minimumVotes=3){}push(key:TonalKey|null):TonalKey|null{if(key)this.history.push({key:key.tonic+":"+key.mode,weight:Math.max(0.01,key.confidence)});if(this.history.length>this.windowSize)this.history.shift();const totals=new Map<string,number>();for(const item of this.history)totals.set(item.key,(totals.get(item.key)??0)+item.weight);const winner=[...totals.entries()].sort((a,b)=>b[1]-a[1])[0];if(!winner||winner[1]<this.minimumVotes*0.01)return null;const[tonic,mode]=winner[0].split(":");const matching=this.history.filter(x=>x.key===winner[0]);return{tonic,mode:mode as "major"|"minor",score:mean(matching.map(x=>x.weight)),confidence:Math.min(1,winner[1]/this.history.reduce((s,x)=>s+x.weight,0))}}reset():void{this.history=[]}}
export class TonalidadezAudioEngine{
 private tonalEma=Array(12).fill(0) as number[];
 private chordFrames:Array<{at:number;chroma:number[]}>=[];
 private stableKey:TonalKey|null=null;
 private challenger:{id:string;since:number;key:TonalKey}|null=null;
 private stabilizerWindowMs=5000;
 private lastSignalAt=0;
 private activeAudioSeconds=0;
 private finalizedKey:TonalKey|null=null;
 private chordCounts=new Map<string,number>();
 private chordTransitions=new Map<string,number>();
 private previousSequenceChord:string|null=null;
 private chordRootSequence:number[]=[];
 private lastSequenceChordAt=0;
 constructor(public mode:AnalysisMode="hybrid"){}
 setStabilizerWindow(milliseconds:number):void{this.stabilizerWindowMs=Math.max(500,milliseconds)}
 analyze(input:Float32Array,sampleRate:number,noiseGateDb=DEFAULT_NOISE_GATE_DB,now=Date.now(),deltaSeconds=1/24):AudioAnalysis{
  let energy=0;for(let i=0;i<input.length;i++)energy+=input[i]*input[i];
  const rms=Math.sqrt(energy/Math.max(1,input.length)),db=20*Math.log10(Math.max(rms,1e-8)),aboveGate=db>=noiseGateDb;
  if(aboveGate){this.lastSignalAt=now;this.activeAudioSeconds+=Math.max(0,Math.min(0.25,deltaSeconds))}
  const gated=!aboveGate&&now-this.lastSignalAt>800;
  if(gated)return{rms,db,chroma:Array(12).fill(0),key:this.finalizedKey,pitch:null,chord:this.smoothedChord(now),gated:true,phase:this.finalizedKey?"final":"listening"};
  const vocal=this.mode==="instrumental"?null:vocalBandpass(input,sampleRate),pitchSamples=this.mode==="vocal"&&vocal?vocal:input,inst=calculateChroma(input,sampleRate),voc=vocal?calculateChroma(vocal,sampleRate):null,chroma=this.mode==="hybrid"&&voc?inst.map((v,i)=>(v+voc[i])/2):this.mode==="vocal"&&voc?voc:inst;
  const total=chroma.reduce((sum,v)=>sum+v,0);
  if(total>1e-12&&aboveGate)for(let i=0;i<12;i++)this.tonalEma[i]=this.tonalEma[i]*0.98+chroma[i]*0.02;
  const emaTotal=this.tonalEma.reduce((sum,v)=>sum+v,0),ema=emaTotal>1e-12?this.tonalEma.map(v=>v/emaTotal):chroma;
  this.chordFrames.push({at:now,chroma});this.chordFrames=this.chordFrames.filter(frame=>now-frame.at<=400);
  const chord=this.smoothedChord(now);
  if(aboveGate&&chord&&!chord.startsWith("Nota:")&&now-this.lastSequenceChordAt>=180){
   if(chord!==this.previousSequenceChord){this.chordCounts.set(chord,(this.chordCounts.get(chord)??0)+1);const rootMatch=/^(C#|D#|F#|G#|A#|C|D|E|F|G|A|B)/.exec(chord);if(rootMatch)this.chordRootSequence.push(NOTE_NAMES.indexOf(rootMatch[1]));if(this.chordRootSequence.length>128)this.chordRootSequence.shift();if(this.previousSequenceChord){const edge=this.previousSequenceChord+" -> "+chord;this.chordTransitions.set(edge,(this.chordTransitions.get(edge)??0)+1)}this.previousSequenceChord=chord;this.lastSequenceChordAt=now}
  }
  if(!this.finalizedKey&&this.activeAudioSeconds>=90)this.finalize();
  return{rms,db,chroma,key:this.finalizedKey,pitch:detectPitch(pitchSamples,sampleRate),chord,gated:false,phase:this.finalizedKey?"final":"listening"};
 }
 private finalize():TonalKey|null{
  const total=this.tonalEma.reduce((sum,v)=>sum+v,0);if(total<=1e-12)return null;
  const combined=this.tonalEma.map(v=>v/total),chordEvidence=Array(12).fill(0) as number[];
  const rootOf=(name:string):number=>{const match=/^(C#|D#|F#|G#|A#|C|D|E|F|G|A|B)/.exec(name);return match?NOTE_NAMES.indexOf(match[1]):-1};
  for(const [name,count] of this.chordCounts){const root=rootOf(name);if(root>=0)chordEvidence[root]+=count}
  const evidenceTotal=chordEvidence.reduce((sum,v)=>sum+v,0);
  const fused=evidenceTotal>0?combined.map((v,i)=>v*0.75+(chordEvidence[i]/evidenceTotal)*0.25):combined;
  const candidates:KeyCandidate[]=[];
  for(let tonic=0;tonic<12;tonic++)for(const mode of ["major","minor"] as const){
   const tonicName=NOTE_NAMES[tonic],keyScore=scoreKey(fused,tonicName,mode);let cadence=0;
   for(const [edge,count] of this.chordTransitions){const parts=edge.split(" -> "),from=rootOf(parts[0]??""),to=rootOf(parts[1]??"");if(from===(tonic+7)%12&&to===tonic)cadence+=Math.min(3,count)*0.018;if(mode==="major"&&from===(tonic+5)%12&&to===(tonic+7)%12)cadence+=Math.min(3,count)*0.008}
   for(let i=2;i<this.chordRootSequence.length;i++){const a=this.chordRootSequence[i-2],b=this.chordRootSequence[i-1],c=this.chordRootSequence[i];if(a===(tonic+5)%12&&b===(tonic+7)%12&&c===tonic)cadence+=0.035}
   candidates.push({tonic:tonicName,mode,score:keyScore+Math.min(0.12,cadence),confidence:0});
  }
  const winner=resolveRelativeMajorMinorTie(
   candidates,
   fused,
   this.chordCounts,
   this.chordRootSequence[0],
   this.chordRootSequence[this.chordRootSequence.length-1]
  );
  if(!winner)return null;
  const runnerUpScore=[...candidates].sort((a,b)=>b.score-a.score)[1]?.score ?? winner.score;
  this.finalizedKey={...winner,confidence:Math.max(0.4,Math.min(0.98,0.4+Math.max(0,winner.score-runnerUpScore)*2.9))};
  this.stableKey=this.finalizedKey;return this.finalizedKey;
 }
 finalizeNow():TonalKey|null{return this.finalize()}
 private smoothedChord(now:number):string|null{this.chordFrames=this.chordFrames.filter(frame=>now-frame.at<=400);if(!this.chordFrames.length)return null;const avg=Array(12).fill(0) as number[];for(const frame of this.chordFrames)for(let i=0;i<12;i++)avg[i]+=frame.chroma[i]/this.chordFrames.length;return estimateChord(avg)}
 reset():void{this.tonalEma.fill(0);this.chordFrames=[];this.stableKey=null;this.challenger=null;this.lastSignalAt=0;this.activeAudioSeconds=0;this.finalizedKey=null;this.chordCounts.clear();this.chordTransitions.clear();this.previousSequenceChord=null;this.chordRootSequence=[];this.lastSequenceChordAt=0}
}