export type AnalysisMode = "instrumental" | "vocal" | "hybrid";
export type TonalKey = { tonic: string; mode: "major" | "minor"; score: number; confidence: number };
export type PitchResult = { frequency: number; midi: number; note: string; cents: number; clarity: number };
export type AudioAnalysis = { rms: number; db: number; chroma: number[]; key: TonalKey | null; pitch: PitchResult | null; chord: string | null; gated: boolean; phase: "listening" | "final" };
import { Chord } from "tonal";
import { isRelativeMajorMinorPair } from "./musicTheory";

export const REFERENCE_A4_HZ = 440;

export const DEFAULT_NOISE_GATE_DB = -50;

const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
type KeyProfileType = "shaath" | "temperley";
const DEFAULT_KEY_PROFILE: KeyProfileType = "shaath";
// Official 12-bin major/minor profiles from Essentia's Key implementation (MTG/UPF).
const KEY_PROFILES: Record<KeyProfileType, { major: number[]; minor: number[] }> = {
 shaath: {
  major: [6.6,2.0,3.5,2.3,4.6,4.0,2.5,5.2,2.4,3.7,2.3,3.4],
  minor: [6.5,2.7,3.5,5.4,2.6,3.5,2.5,5.2,4.0,2.7,4.3,3.2]
 },
 temperley: {
  major: [5.0,2.0,3.5,2.0,4.5,4.0,2.0,4.5,2.0,3.5,1.5,4.0],
  minor: [5.0,2.0,3.5,4.5,2.0,4.0,2.0,4.5,3.5,2.0,1.5,4.0]
 }
};
function mean(values:number[]):number{return values.reduce((s,v)=>s+v,0)/Math.max(1,values.length)}
function pearson(a:number[],b:number[]):number{const am=mean(a),bm=mean(b);let n=0,da=0,db=0;for(let i=0;i<a.length;i++){const x=a[i]-am,y=b[i]-bm;n+=x*y;da+=x*x;db+=y*y}const den=Math.sqrt(da*db);return den>1e-12?n/den:0}
function hann(n:number):number[]{return Array.from({length:n},(_,i)=>0.5*(1-Math.cos(2*Math.PI*i/Math.max(1,n-1))))}
export function fft(real:number[],imag:number[]):void{const n=real.length;if(n!==imag.length||(n&(n-1))!==0)throw new Error("FFT size must be a matching power of two");for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[real[i],real[j]]=[real[j],real[i]];[imag[i],imag[j]]=[imag[j],imag[i]]}}for(let len=2;len<=n;len<<=1){const angle=-2*Math.PI/len,wr0=Math.cos(angle),wi0=Math.sin(angle);for(let i=0;i<n;i+=len){let wr=1,wi=0;for(let j=0;j<len/2;j++){const u=i+j,v=u+len/2,tr=real[v]*wr-imag[v]*wi,ti=real[v]*wi+imag[v]*wr;real[v]=real[u]-tr;imag[v]=imag[u]-ti;real[u]+=tr;imag[u]+=ti;const next=wr*wr0-wi*wi0;wi=wr*wi0+wi0*0+wr0*wi;wr=next}}}}
function filterOnePole(input:Float32Array,sampleRate:number,cutoff:number,highpass:boolean):Float32Array{if(!Number.isFinite(sampleRate)||sampleRate<=0||cutoff<=0)return new Float32Array(input);const out=new Float32Array(input.length),rc=1/(2*Math.PI*cutoff),dt=1/sampleRate,alpha=highpass?rc/(rc+dt):dt/(rc+dt);let px=0,py=0;for(let i=0;i<input.length;i++){const x=input[i],y=highpass?alpha*(py+x-px):py+alpha*(x-py);out[i]=Number.isFinite(y)?y:0;px=x;py=y}return out}
export function vocalBandpass(input:Float32Array,sampleRate:number):Float32Array{return filterOnePole(filterOnePole(input,sampleRate,80,true),sampleRate,Math.min(1200,sampleRate*0.4),false)}
export const HPCP_CONFIG = { harmonics: 5, minFrequencyHz: 40, maxFrequencyHz: 4000, referenceFrequencyHz: REFERENCE_A4_HZ, spectralNoiseFloor: 0.015, harmonicSuppressionCents: 32 } as const;

/** HPCP com piso espectral relativo, supressão de parciais explicáveis por f0 e folding harmônico 1..5. */
export function calculateHpcp(samples:Float32Array,sampleRate:number,fftSize=8192):number[]{
 if(samples.length<256||!Number.isFinite(sampleRate)||sampleRate<=0)return Array(12).fill(0);
 const size=Math.min(fftSize,2**Math.floor(Math.log2(samples.length)));
 if(size<256)return Array(12).fill(0);
 const window=hann(size),real=Array(size).fill(0),imag=Array(size).fill(0),offset=Math.max(0,Math.floor((samples.length-size)/2));
 for(let i=0;i<size;i++)real[i]=samples[offset+i]*window[i];
 fft(real,imag);
 const magnitude=Array(size/2).fill(0) as number[],binHz=sampleRate/size;
 let framePeak=0;
 for(let k=1;k<size/2;k++){magnitude[k]=Math.hypot(real[k],imag[k]);if(magnitude[k]>framePeak)framePeak=magnitude[k]}
 if(framePeak<=1e-12)return Array(12).fill(0);
 const noiseFloor=framePeak*HPCP_CONFIG.spectralNoiseFloor;
 const peaks:Array<{hz:number; magnitude:number}>=[];
 for(let k=2;k<size/2-1;k++){
  const centerMagnitude=magnitude[k];
  if(centerMagnitude<noiseFloor||centerMagnitude<magnitude[k-1]||centerMagnitude<magnitude[k+1])continue;
  const hz=k*binHz;
  if(hz<HPCP_CONFIG.minFrequencyHz||hz>Math.min(HPCP_CONFIG.maxFrequencyHz,sampleRate/2))continue;
  const left=Math.log(Math.max(1e-12,magnitude[k-1])),center=Math.log(Math.max(1e-12,centerMagnitude)),right=Math.log(Math.max(1e-12,magnitude[k+1]));
  const denominator=left-2*center+right;
  const offsetBin=Math.abs(denominator)>1e-12?Math.max(-0.5,Math.min(0.5,0.5*(left-right)/denominator)):0;
  peaks.push({hz:(k+offsetBin)*binHz,magnitude:centerMagnitude});
 }
 const hpcp=Array(12).fill(0) as number[];
 for(const peak of peaks){
  let fundamentalPeak:{hz:number;magnitude:number}|null=null;
  let fundamentalHarmonic=1;
  let strongestSupport=0;
  for(let harmonic=2;harmonic<=HPCP_CONFIG.harmonics;harmonic++){
   const targetHz=peak.hz/harmonic;
   let low=0,high=peaks.length-1;
   while(low<=high){
    const middle=(low+high)>>1;
    if(peaks[middle].hz<targetHz)low=middle+1;
    else high=middle-1;
   }
   for(const index of [low-1,low]){
    const candidate=peaks[index];
    if(!candidate||candidate.hz>=peak.hz)continue;
    const cents=Math.abs(1200*Math.log2((peak.hz/candidate.hz)/harmonic));
    if(cents>HPCP_CONFIG.harmonicSuppressionCents)continue;
    const support=candidate.magnitude/Math.max(peak.magnitude,1e-12);
    if(support>=0.08&&support>strongestSupport){
     strongestSupport=support;
     fundamentalPeak=candidate;
     fundamentalHarmonic=harmonic;
    }
   }
  }
  const isExplainedHarmonic=fundamentalPeak!==null;
  const cleanedMagnitude=peak.magnitude*(isExplainedHarmonic?(strongestSupport>=0.5?0.12:0.28):1);
  if(cleanedMagnitude<noiseFloor*0.5)continue;
  const targetHz=isExplainedHarmonic&&fundamentalPeak?fundamentalPeak.hz:peak.hz;
  const midi=69+12*Math.log2(targetHz/REFERENCE_A4_HZ),nearest=Math.round(midi);
  const cents=Math.abs(midi-nearest)*100;
  const tuningWeight=Math.max(0,Math.cos(Math.PI*cents/100));
  const pc=((nearest%12)+12)%12;
  const harmonicWeight=isExplainedHarmonic?Math.pow(fundamentalHarmonic,0.8):1;
  hpcp[pc]+=cleanedMagnitude*tuningWeight/harmonicWeight;
 }
 const total=hpcp.reduce((sum,value)=>sum+value,0);
 return total>1e-12?hpcp.map(value=>value/total):hpcp;
}
export const calculateChroma = calculateHpcp;

function scoreKey(chroma:number[],tonic:number,mode:"major"|"minor",profileType:KeyProfileType=DEFAULT_KEY_PROFILE):number{
 const profile=KEY_PROFILES[profileType][mode];
 return pearson(profile.map((_,i)=>chroma[(i+tonic)%12]),profile);
}
export function scoreKeyForTonic(chroma:number[],tonic:string,mode:"major"|"minor"):number{
 const index=NOTE_NAMES.indexOf(tonic);
 if(chroma.length!==12||index<0||chroma.some(value=>!Number.isFinite(value)))return -1;
 return scoreKey(chroma,index,mode);
}
export function estimateKey(chroma:number[],profileType:KeyProfileType=DEFAULT_KEY_PROFILE):TonalKey|null{
 if(chroma.length!==12||chroma.some(v=>!Number.isFinite(v))||chroma.every(v=>v<=0))return null;
 let best:TonalKey|null=null,second=-Infinity;
 for(let tonic=0;tonic<12;tonic++)for(const mode of ["major","minor"] as const){
  const score=scoreKey(chroma,tonic,mode,profileType);
  if(!best||score>best.score){second=best?.score??-Infinity;best={tonic:NOTE_NAMES[tonic],mode,score,confidence:0}}
  else if(score>second)second=score;
 }
 if(!best)return null;
 best.confidence=Math.max(0.4,Math.min(0.98,0.4+Math.max(0,best.score-second)*2.9));
 return best;
}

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
 const maximum=Math.max(...chroma);
 const active=chroma.map((value,index)=>({value,index})).filter(item=>item.value>=maximum*0.30).sort((a,b)=>b.value-a.value).slice(0,6);
 if(active.length===1)return "Nota: "+NOTE_NAMES[active[0].index];
 if(active.length<2)return null;
 const notes=active.map(item=>NOTE_NAMES[item.index]);
 const detected=Chord.detect(notes,{assumePerfectFifth:false});
 const best=detected[0];
 return best ? best.replace(/^([A-G](?:#|b)?)M(?=\/|$)/,"$1") : null;
}

export function detectPitch(samples:Float32Array,sampleRate:number,minHz=27.5,maxHz=1200):PitchResult|null{
 const size=samples.length;
 if(size<512||!Number.isFinite(sampleRate)||sampleRate<=0||minHz<=0||maxHz<=minHz)return null;
 let meanValue=0;
 for(let i=0;i<size;i++)meanValue+=samples[i];
 meanValue/=size;
 const centered=new Float64Array(size);
 let totalEnergy=0;
 for(let i=0;i<size;i++){centered[i]=samples[i]-meanValue;totalEnergy+=centered[i]*centered[i]}
 if(!Number.isFinite(totalEnergy)||totalEnergy/size<1e-7)return null;
 const minLag=Math.max(2,Math.floor(sampleRate/maxHz));
 const maxLag=Math.min(Math.floor(sampleRate/minHz),Math.floor(size/2));
 if(maxLag<=minLag)return null;
 const correlations=new Float64Array(maxLag+1);
 let bestLag=-1,best=-Infinity;
 for(let lag=minLag;lag<=maxLag;lag++){
  let cross=0,leftEnergy=0,rightEnergy=0;
  for(let i=0;i<size-lag;i++){
   const left=centered[i],right=centered[i+lag];
   cross+=left*right;leftEnergy+=left*left;rightEnergy+=right*right;
  }
  const denominator=Math.sqrt(leftEnergy*rightEnergy);
  const correlation=denominator>1e-12?cross/denominator:0;
  correlations[lag]=correlation;
  if(correlation>best){best=correlation;bestLag=lag}
 }
 if(bestLag<0||!Number.isFinite(best)||best<0.45)return null;
 const left=bestLag>minLag?correlations[bestLag-1]:best;
 const right=bestLag<maxLag?correlations[bestLag+1]:best;
 const denominator=left-2*best+right;
 const offset=Math.abs(denominator)>1e-12?Math.max(-0.5,Math.min(0.5,0.5*(left-right)/denominator)):0;
 const period=bestLag+offset;
 if(period<=0)return null;
 const hz=sampleRate/period;
 if(!Number.isFinite(hz)||hz<minHz||hz>maxHz)return null;
 const midiFloat=69+12*Math.log2(hz/REFERENCE_A4_HZ),midi=Math.round(midiFloat);
 return{frequency:hz,midi,note:NOTE_NAMES[(midi%12+12)%12]+(Math.floor(midi/12)-1),cents:(midiFloat-midi)*100,clarity:Math.max(0,Math.min(1,best))};
}
export class AdaptiveStabilizer{private history:Array<{key:string;weight:number}>=[];constructor(private readonly windowSize=9,private readonly minimumVotes=3){}push(key:TonalKey|null):TonalKey|null{if(key)this.history.push({key:key.tonic+":"+key.mode,weight:Math.max(0.01,key.confidence)});if(this.history.length>this.windowSize)this.history.shift();const totals=new Map<string,number>();for(const item of this.history)totals.set(item.key,(totals.get(item.key)??0)+item.weight);const winner=[...totals.entries()].sort((a,b)=>b[1]-a[1])[0];if(!winner||winner[1]<this.minimumVotes*0.01)return null;const[tonic,mode]=winner[0].split(":");const matching=this.history.filter(x=>x.key===winner[0]);return{tonic,mode:mode as "major"|"minor",score:mean(matching.map(x=>x.weight)),confidence:Math.min(1,winner[1]/this.history.reduce((s,x)=>s+x.weight,0))}}reset():void{this.history=[]}}
export class TonalidadezAudioEngine{
 private hpcpAccumulator=Array(12).fill(0) as number[];
 private hpcpAccumulatedSeconds=0;
 private chordFrames:Array<{at:number;chroma:number[]}>=[];
 private smoothedChroma=Array(12).fill(0) as number[];
 private lastSignalAt=0;
 private finalizedKey:TonalKey|null=null;
 private chordCounts=new Map<string,number>();
 private chordTransitions=new Map<string,number>();
 private previousSequenceChord:string|null=null;
 private chordRootSequence:number[]=[];
 private lastSequenceChordAt=0;
 constructor(public mode:AnalysisMode="hybrid"){}
 analyze(input:Float32Array,sampleRate:number,noiseGateDb=DEFAULT_NOISE_GATE_DB,now=Date.now(),deltaSeconds=1/24):AudioAnalysis{
  let energy=0;for(let i=0;i<input.length;i++)energy+=input[i]*input[i];
  const rms=Math.sqrt(energy/Math.max(1,input.length)),db=20*Math.log10(Math.max(rms,1e-8)),aboveGate=db>=noiseGateDb;
  const activeDelta=Math.max(0,Math.min(0.25,deltaSeconds));
  if(aboveGate)this.lastSignalAt=now;
  const gated=!aboveGate&&now-this.lastSignalAt>800;
  if(gated){
   const decay=Math.exp(-activeDelta/0.45);
   this.smoothedChroma=this.smoothedChroma.map(value=>value*decay);
   return{rms,db,chroma:this.smoothedChroma.slice(),key:this.finalizedKey,pitch:null,chord:this.smoothedChord(now),gated:true,phase:this.finalizedKey?"final":"listening"};
  }
  const vocal=this.mode==="instrumental"?null:vocalBandpass(input,sampleRate),inst=calculateChroma(input,sampleRate),voc=vocal?calculateChroma(vocal,sampleRate):null,instant=this.mode==="hybrid"&&voc?inst.map((v,i)=>(v+voc[i])/2):this.mode==="vocal"&&voc?voc:inst;
  const total=instant.reduce((sum,v)=>sum+v,0);
  if(aboveGate&&total>1e-12){
   const alpha=1-Math.exp(-activeDelta/0.22);
   for(let i=0;i<12;i++)this.smoothedChroma[i]+=alpha*(instant[i]-this.smoothedChroma[i]);
  }else{
   const decay=Math.exp(-activeDelta/0.45);
   this.smoothedChroma=this.smoothedChroma.map(value=>value*decay);
  }
  const chroma=this.smoothedChroma.slice();
  if(total>1e-12&&aboveGate){for(let i=0;i<12;i++)this.hpcpAccumulator[i]+=chroma[i]*activeDelta;this.hpcpAccumulatedSeconds+=activeDelta;}
  this.chordFrames.push({at:now,chroma});this.chordFrames=this.chordFrames.filter(frame=>now-frame.at<=400);
  const chord=this.smoothedChord(now);
  if(aboveGate&&chord&&!chord.startsWith("Nota:")&&now-this.lastSequenceChordAt>=180){
   if(chord!==this.previousSequenceChord){this.chordCounts.set(chord,(this.chordCounts.get(chord)??0)+1);const rootMatch=/^(C#|D#|F#|G#|A#|C|D|E|F|G|A|B)/.exec(chord);if(rootMatch)this.chordRootSequence.push(NOTE_NAMES.indexOf(rootMatch[1]));if(this.chordRootSequence.length>128)this.chordRootSequence.shift();if(this.previousSequenceChord){const edge=this.previousSequenceChord+" -> "+chord;this.chordTransitions.set(edge,(this.chordTransitions.get(edge)??0)+1)}this.previousSequenceChord=chord;this.lastSequenceChordAt=now}
  }
  return{rms,db,chroma,key:this.finalizedKey,pitch:null,chord,gated:false,phase:this.finalizedKey?"final":"listening"};
 }
 private finalize():TonalKey|null{
  if(this.finalizedKey)return this.finalizedKey;
  const averagedHpcp=this.hpcpAccumulator.map(v=>v/Math.max(this.hpcpAccumulatedSeconds,1e-9));
  const total=averagedHpcp.reduce((sum,v)=>sum+v,0);if(total<=1e-12)return null;
  const combined=averagedHpcp.map(v=>v/total),chordEvidence=Array(12).fill(0) as number[];
  const rootOf=(name:string):number=>{const match=/^(C#|D#|F#|G#|A#|C|D|E|F|G|A|B)/.exec(name);return match?NOTE_NAMES.indexOf(match[1]):-1};
  for(const [name,count] of this.chordCounts){const root=rootOf(name);if(root>=0)chordEvidence[root]+=count}
  const evidenceTotal=chordEvidence.reduce((sum,v)=>sum+v,0);
  const fused=evidenceTotal>0?combined.map((v,i)=>v*0.75+(chordEvidence[i]/evidenceTotal)*0.25):combined;
  const candidates:KeyCandidate[]=[];
  for(let tonic=0;tonic<12;tonic++)for(const mode of ["major","minor"] as const){
   const tonicName=NOTE_NAMES[tonic],keyScore=scoreKey(fused,tonic,mode,DEFAULT_KEY_PROFILE);let cadence=0;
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
  return this.finalizedKey;
 }
 finalizeNow():TonalKey|null{return this.finalize()}
 private smoothedChord(now:number):string|null{this.chordFrames=this.chordFrames.filter(frame=>now-frame.at<=400);if(!this.chordFrames.length)return null;const avg=Array(12).fill(0) as number[];for(const frame of this.chordFrames)for(let i=0;i<12;i++)avg[i]+=frame.chroma[i]/this.chordFrames.length;return estimateChord(avg)}
 reset():void{this.hpcpAccumulator.fill(0);this.hpcpAccumulatedSeconds=0;this.chordFrames=[];this.smoothedChroma.fill(0);this.lastSignalAt=0;this.finalizedKey=null;this.chordCounts.clear();this.chordTransitions.clear();this.previousSequenceChord=null;this.chordRootSequence=[];this.lastSequenceChordAt=0}
}