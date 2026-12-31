export type AnalysisMode = "instrumental" | "vocal" | "hybrid";
export type TonalKey = { tonic: string; mode: "major" | "minor"; score: number; confidence: number };
export type PitchResult = { frequency: number; midi: number; note: string; cents: number; clarity: number };
export type AudioAnalysis = { rms: number; db: number; chroma: number[]; key: TonalKey | null; pitch: PitchResult | null; chord: string | null; gated: boolean; phase: "listening" | "final" };
import { Chord } from "tonal";
import { isRelativeMajorMinorPair } from "./musicTheory";

export const REFERENCE_A4_HZ = 440;

export const DEFAULT_NOISE_GATE_DB = -50;

const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
type KeyProfileType = "shaath" | "temperley" | "edma";
const DEFAULT_KEY_PROFILE: KeyProfileType = "shaath";
// Official 12-bin major/minor profiles from Essentia's Key implementation (MTG/UPF).
const KEY_PROFILES: Record<KeyProfileType, { major: number[]; minor: number[]; other?: number[] }> = {
 shaath: {
  major: [6.6,2.0,3.5,2.3,4.6,4.0,2.5,5.2,2.4,3.7,2.3,3.4],
  minor: [6.5,2.7,3.5,5.4,2.6,3.5,2.5,5.2,4.0,2.7,4.3,3.2]
 },
 temperley: {
  major: [5.0,2.0,3.5,2.0,4.5,4.0,2.0,4.5,2.0,3.5,1.5,4.0],
  minor: [5.0,2.0,3.5,4.5,2.0,4.0,2.0,4.5,3.5,2.0,1.5,4.0]
 },
 edma: {
  major: [1.00,0.29,0.50,0.40,0.60,0.56,0.32,0.80,0.31,0.45,0.42,0.39],
  minor: [1.00,0.31,0.44,0.58,0.33,0.49,0.29,0.78,0.43,0.29,0.53,0.32],
  other: [1.00,0.26,0.35,0.29,0.44,0.36,0.21,0.78,0.26,0.25,0.32,0.26]
 }
};
function mean(values:number[]):number{return values.reduce((s,v)=>s+v,0)/Math.max(1,values.length)}
function pearson(a:number[],b:number[]):number{const am=mean(a),bm=mean(b);let n=0,da=0,db=0;for(let i=0;i<a.length;i++){const x=a[i]-am,y=b[i]-bm;n+=x*y;da+=x*x;db+=y*y}const den=Math.sqrt(da*db);return den>1e-12?n/den:0}
function blackmanHarris(size:number):number[]{
 const n=Math.max(1,size-1);
 return Array.from({length:size},(_,i)=>0.35875-0.48829*Math.cos(2*Math.PI*i/n)+0.14128*Math.cos(4*Math.PI*i/n)-0.01168*Math.cos(6*Math.PI*i/n));
}
export function fft(real:number[],imag:number[]):void{
 const n=real.length;
 if(n<2||n!==imag.length||(n&(n-1))!==0)throw new Error("FFT size must be a matching power of two");
 if(real.some(v=>!Number.isFinite(v))||imag.some(v=>!Number.isFinite(v)))throw new RangeError("FFT input must be finite");
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[real[i],real[j]]=[real[j],real[i]];[imag[i],imag[j]]=[imag[j],imag[i]]}}
 for(let len=2;len<=n;len<<=1){const angle=-2*Math.PI/len,wr0=Math.cos(angle),wi0=Math.sin(angle);for(let i=0;i<n;i+=len){let wr=1,wi=0;for(let j=0;j<len/2;j++){const u=i+j,v=u+len/2,tr=real[v]*wr-imag[v]*wi,ti=real[v]*wi+imag[v]*wr;real[v]=real[u]-tr;imag[v]=imag[u]-ti;real[u]+=tr;imag[u]+=ti;const next=wr*wr0-wi*wi0;wi=wr*wi0+wi0*0+wr0*wi;wr=next}}}
}
function filterOnePole(input:Float32Array,sampleRate:number,cutoff:number,highpass:boolean):Float32Array{
 if(!Number.isFinite(sampleRate)||sampleRate<=0||!Number.isFinite(cutoff)||cutoff<=0)return new Float32Array(input.length);
 const out=new Float32Array(input.length),rc=1/(2*Math.PI*cutoff),dt=1/sampleRate,alpha=highpass?rc/(rc+dt):dt/(rc+dt);let px=0,py=0;
 for(let i=0;i<input.length;i++){const x=Number.isFinite(input[i])?input[i]:0,y=highpass?alpha*(py+x-px):py+alpha*(x-py);out[i]=Number.isFinite(y)?y:0;px=x;py=out[i]}
 return out;
}
export function vocalBandpass(input:Float32Array,sampleRate:number):Float32Array{return filterOnePole(filterOnePole(input,sampleRate,80,true),sampleRate,Math.min(1200,sampleRate*0.4),false)}
export const HPCP_CONFIG = { bins:36, harmonics:6, minFrequencyHz:70, maxFrequencyHz:3500, referenceFrequencyHz:REFERENCE_A4_HZ, spectralNoiseFloor:0.015, harmonicSuppressionCents:28, cosineWindowSemitones:1 } as const;
export type PitchHint = Pick<PitchResult,"frequency"|"clarity">;

/** HPCP de 36 bins (3 por semitom), janela Blackman-Harris, whitening logarítmico e interpolação log-parabólica. */
export function calculateHpcp36(samples:Float32Array,sampleRate:number,fftSize=8192,pitchHint?:PitchHint|null):number[]{
 const empty=()=>Array(36).fill(0);
 if(!(samples instanceof Float32Array)||samples.length<256||!Number.isFinite(sampleRate)||sampleRate<=0||!Number.isInteger(fftSize)||fftSize<256)return empty();
 const size=Math.min(fftSize,2**Math.floor(Math.log2(samples.length)));
 if(size<256)return empty();
 const window=blackmanHarris(size),real=Array(size).fill(0) as number[],imag=Array(size).fill(0) as number[],offset=Math.max(0,Math.floor((samples.length-size)/2));
 for(let i=0;i<size;i++){const sample=samples[offset+i];real[i]=(Number.isFinite(sample)?sample:0)*window[i]}
 try{fft(real,imag)}catch{return empty()}
 const magnitude=new Float64Array(size/2),binHz=sampleRate/size;
 let framePeak=0;
 for(let k=1;k<size/2;k++){const value=Math.hypot(real[k],imag[k]);magnitude[k]=Number.isFinite(value)?value:0;if(magnitude[k]>framePeak)framePeak=magnitude[k]}
 if(!Number.isFinite(framePeak)||framePeak<=1e-12)return empty();

 // Whitening em oito bandas logarítmicas: corrige diferenças amplas de energia sem amplificar bins isolados.
 const lowHz=HPCP_CONFIG.minFrequencyHz,highHz=Math.min(HPCP_CONFIG.maxFrequencyHz,sampleRate/2-1);
 if(highHz<=lowHz)return empty();
 const bandRms=Array(8).fill(0) as number[],bandCounts=Array(8).fill(0) as number[];
 for(let k=1;k<size/2;k++){const hz=k*binHz;if(hz<lowHz||hz>highHz)continue;const band=Math.min(7,Math.max(0,Math.floor(Math.log(hz/lowHz)/Math.log(highHz/lowHz)*8)));bandRms[band]+=magnitude[k]*magnitude[k];bandCounts[band]++}
 for(let b=0;b<8;b++)bandRms[b]=bandCounts[b]>0?Math.sqrt(bandRms[b]/bandCounts[b]):0;
 const activeBands=bandRms.filter(v=>v>1e-12),targetRms=activeBands.length?Math.exp(activeBands.reduce((s,v)=>s+Math.log(v),0)/activeBands.length):0;
 const gains=bandRms.map(v=>v>1e-12?Math.max(0.65,Math.min(1.55,Math.sqrt(targetRms/v))):1);
 const whitened=new Float64Array(size/2);let whitenedPeak=0;
 for(let k=1;k<size/2;k++){const hz=k*binHz;if(hz<lowHz||hz>highHz)continue;const band=Math.min(7,Math.max(0,Math.floor(Math.log(hz/lowHz)/Math.log(highHz/lowHz)*8)));whitened[k]=magnitude[k]*gains[band];if(whitened[k]>whitenedPeak)whitenedPeak=whitened[k]}
 if(whitenedPeak<=1e-12)return empty();
 const noiseFloor=whitenedPeak*HPCP_CONFIG.spectralNoiseFloor;
 const peaks:Array<{hz:number;magnitude:number}>=[],maxHz=Math.min(HPCP_CONFIG.maxFrequencyHz,sampleRate/2);
 for(let k=2;k<size/2-1;k++){
  const center=whitened[k];
  if(center<noiseFloor||center<whitened[k-1]||center<whitened[k+1])continue;
  const hz=k*binHz;if(hz<lowHz||hz>maxHz)continue;
  const l=Math.log(Math.max(1e-15,whitened[k-1])),m=Math.log(Math.max(1e-15,center)),r=Math.log(Math.max(1e-15,whitened[k+1]));
  const denominator=l-2*m+r;
  const fractional=Math.abs(denominator)>1e-12?Math.max(-0.5,Math.min(0.5,0.5*(l-r)/denominator)):0;
  const refined=(k+fractional)*binHz;
  if(Number.isFinite(refined)&&refined>0)peaks.push({hz:refined,magnitude:center});
 }
 const bins=empty();
 for(let p=0;p<peaks.length;p++){
  const peak=peaks[p];let suppression=1;
  // Harmonic residuals 2f0..6f0 are attenuated, never re-labelled as the fundamental pitch class.
  for(let h=2;h<=HPCP_CONFIG.harmonics;h++){
   const target=peak.hz/h;let lo=0,hi=peaks.length-1;
   while(lo<=hi){const mid=(lo+hi)>>1;if(peaks[mid].hz<target)lo=mid+1;else hi=mid-1}
   for(const index of [lo-1,lo]){
    const candidate=peaks[index];if(!candidate||candidate.hz>=peak.hz)continue;
    const cents=Math.abs(1200*Math.log2((peak.hz/candidate.hz)/h));
    if(Number.isFinite(cents)&&cents<=HPCP_CONFIG.harmonicSuppressionCents&&candidate.magnitude>=peak.magnitude*0.06)suppression=Math.min(suppression,0.18);
   }
  }
  const position=36*Math.log2(peak.hz/REFERENCE_A4_HZ);
  if(!Number.isFinite(position))continue;
  const radius=HPCP_CONFIG.cosineWindowSemitones*3/2;
  for(let bin=Math.floor(position-radius);bin<=Math.ceil(position+radius);bin++){
   const distance=Math.abs(position-bin)/3;
   if(distance>HPCP_CONFIG.cosineWindowSemitones/2)continue;
   const weight=Math.max(0,Math.cos(Math.PI*distance/HPCP_CONFIG.cosineWindowSemitones));
   const wrapped=((bin%36)+36)%36;
   bins[wrapped]+=peak.magnitude*peak.magnitude*suppression*weight*weight;
  }
 }
 // MPM só reforça a fundamental quando a periodicidade é inequívoca.
 if(pitchHint&&Number.isFinite(pitchHint.frequency)&&pitchHint.frequency>=lowHz&&pitchHint.frequency<=maxHz&&Number.isFinite(pitchHint.clarity)&&pitchHint.clarity>0.85){
  const position=36*Math.log2(pitchHint.frequency/REFERENCE_A4_HZ),center=Math.round(position),strength=Math.max(0,Math.min(1,pitchHint.clarity))*0.35;
  if(Number.isFinite(position))for(let offsetBin=-1;offsetBin<=1;offsetBin++){const distance=Math.abs(position-(center+offsetBin))/3,weight=Math.max(0,Math.cos(Math.PI*distance));bins[((center+offsetBin)%36+36)%36]+=whitenedPeak*whitenedPeak*strength*weight*weight}
 }
 const sum=bins.reduce((s,v)=>s+(Number.isFinite(v)?v:0),0);
 return sum>1e-18?bins.map(v=>Number.isFinite(v)?v/sum:0):empty();
}
export function calculateHpcp(samples:Float32Array,sampleRate:number,fftSize=8192,pitchHint?:PitchHint|null):number[]{
 const fine=calculateHpcp36(samples,sampleRate,fftSize,pitchHint),coarse=Array(12).fill(0) as number[];
 for(let semitone=0;semitone<12;semitone++){const center=semitone*3;coarse[(semitone+9)%12]=fine[(center+35)%36]+fine[center]+fine[(center+1)%36];}
 const total=coarse.reduce((s,v)=>s+v,0);
 return total>1e-18?coarse.map(v=>v/total):coarse;
}
export const calculateChroma = calculateHpcp;

function scoreKey(chroma:number[],tonic:number,mode:"major"|"minor",profileType:KeyProfileType=DEFAULT_KEY_PROFILE):number{
 const profile=KEY_PROFILES[profileType][mode];
 return pearson(profile.map((_,i)=>chroma[(i+tonic)%12]),profile);
}
function scoreKeyEnsemble(chroma:number[],tonic:number,mode:"major"|"minor"):number{
 return scoreKey(chroma,tonic,mode,"shaath")*0.5+scoreKey(chroma,tonic,mode,"temperley")*0.3+scoreKey(chroma,tonic,mode,"edma")*0.2;
}
export function scoreKeyForTonic(chroma:number[],tonic:string,mode:"major"|"minor"):number{
 const index=NOTE_NAMES.indexOf(tonic);
 if(chroma.length!==12||index<0||chroma.some(value=>!Number.isFinite(value)))return -1;
 return scoreKeyEnsemble(chroma,index,mode);
}
export function estimateKey(chroma:number[],profileType?:KeyProfileType):TonalKey|null{
 if(chroma.length!==12||chroma.some(v=>!Number.isFinite(v))||chroma.every(v=>v<=0))return null;
 let best:TonalKey|null=null,second=-Infinity;
 for(let tonic=0;tonic<12;tonic++)for(const mode of ["major","minor"] as const){
  const score=profileType?scoreKey(chroma,tonic,mode,profileType):scoreKeyEnsemble(chroma,tonic,mode);
  if(!best||score>best.score){second=best?.score??-Infinity;best={tonic:NOTE_NAMES[tonic],mode,score,confidence:0}}
  else if(score>second)second=score;
 }
 if(!best)return null;
 if((!profileType||profileType==="edma")&&KEY_PROFILES.edma.other){
  const other=KEY_PROFILES.edma.other;
  const otherScore=Math.max(...Array.from({length:12},(_,tonic)=>pearson(other.map((_,i)=>chroma[(i+tonic)%12]),other)));
  let edmaBest=-Infinity;
  for(let tonic=0;tonic<12;tonic++)for(const mode of ["major","minor"] as const)edmaBest=Math.max(edmaBest,scoreKey(chroma,tonic,mode,"edma"));
  if(Number.isFinite(otherScore)&&Number.isFinite(edmaBest)&&otherScore>edmaBest)return null;
 }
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
  const ordered = candidates.filter(candidate => Number.isFinite(candidate.score) && Number.isFinite(candidate.confidence)).sort((a, b) => b.score - a.score);
  if (!ordered.length || chroma.length !== 12 || chroma.some(value => !Number.isFinite(value))) return ordered[0] ?? null;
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
    + count(minorRoot + 5, ["m", "m7"])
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
 if(size<512||!Number.isFinite(sampleRate)||sampleRate<=0||!Number.isFinite(minHz)||!Number.isFinite(maxHz)||minHz<=0||maxHz<=minHz)return null;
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
 let selectedLag=bestLag;
 const peakThreshold=Math.max(0.6,best*0.92);
 for(let lag=minLag+1;lag<maxLag;lag++){
  const value=correlations[lag];
  if(value>=peakThreshold&&value>=correlations[lag-1]&&value>=correlations[lag+1]){selectedLag=lag;break}
 }
 const selectedCorrelation=correlations[selectedLag];
 const left=selectedLag>minLag?correlations[selectedLag-1]:selectedCorrelation;
 const right=selectedLag<maxLag?correlations[selectedLag+1]:selectedCorrelation;
 const denominator=left-2*selectedCorrelation+right;
 const offset=Math.abs(denominator)>1e-12?Math.max(-0.5,Math.min(0.5,0.5*(left-right)/denominator)):0;
 const period=selectedLag+offset;
 if(period<=0)return null;
 const hz=sampleRate/period;
 if(!Number.isFinite(hz)||hz<minHz||hz>maxHz)return null;
 const midiFloat=69+12*Math.log2(hz/REFERENCE_A4_HZ),midi=Math.round(midiFloat);
 return{frequency:hz,midi,note:NOTE_NAMES[(midi%12+12)%12]+(Math.floor(midi/12)-1),cents:(midiFloat-midi)*100,clarity:Math.max(0,Math.min(1,selectedCorrelation))};
}
export class AdaptiveStabilizer{private history:Array<{key:string;weight:number}>=[];constructor(private readonly windowSize=9,private readonly minimumVotes=3){}push(key:TonalKey|null):TonalKey|null{if(key)this.history.push({key:key.tonic+":"+key.mode,weight:Math.max(0.01,key.confidence)});if(this.history.length>this.windowSize)this.history.shift();const totals=new Map<string,number>();for(const item of this.history)totals.set(item.key,(totals.get(item.key)??0)+item.weight);const winner=[...totals.entries()].sort((a,b)=>b[1]-a[1])[0];if(!winner||winner[1]<this.minimumVotes*0.01)return null;const[tonic,mode]=winner[0].split(":");const matching=this.history.filter(x=>x.key===winner[0]);return{tonic,mode:mode as "major"|"minor",score:mean(matching.map(x=>x.weight)),confidence:Math.min(1,winner[1]/this.history.reduce((s,x)=>s+x.weight,0))}}reset():void{this.history=[]}}
export class TonalidadezAudioEngine{
 private hpcpAccumulator=Array(12).fill(0) as number[];
 private hpcpAccumulatedSeconds=0;
 private chordFrames:Array<{at:number;chroma:number[]}>=[];
 private smoothedChroma=Array(12).fill(0) as number[];
 private lastSignalAt=Number.NEGATIVE_INFINITY;
 private gateEnvelope=0;
 private finalizedKey:TonalKey|null=null;
 private chordCounts=new Map<string,number>();
 private chordTransitions=new Map<string,number>();
 private previousSequenceChord:string|null=null;
 private chordRootSequence:number[]=[];
 private lastSequenceChordAt=0;
 constructor(public mode:AnalysisMode="hybrid"){}
 analyze(input:Float32Array,sampleRate:number,noiseGateDb=DEFAULT_NOISE_GATE_DB,now=Date.now(),deltaSeconds=1/24,pitchHint?:PitchHint|null):AudioAnalysis{
  const safeNow=Number.isFinite(now)?now:Date.now();
  if(!(input instanceof Float32Array)||input.length===0||!Number.isFinite(sampleRate)||sampleRate<=0)return{rms:0,db:-100,chroma:this.smoothedChroma.slice(),key:this.finalizedKey,pitch:null,chord:null,gated:true,phase:this.finalizedKey?"final":"listening"};
  let energy=0;for(let i=0;i<input.length;i++){const sample=Number.isFinite(input[i])?input[i]:0;energy+=sample*sample}
  const rms=Math.sqrt(energy/input.length),db=20*Math.log10(Math.max(Number.isFinite(rms)?rms:0,1e-8)),aboveGate=db>=(Number.isFinite(noiseGateDb)?noiseGateDb:DEFAULT_NOISE_GATE_DB);
  const activeDelta=Number.isFinite(deltaSeconds)?Math.max(0,Math.min(0.25,deltaSeconds)):0;
  if(aboveGate){
   this.lastSignalAt=safeNow;
   const attack=1-Math.exp(-Math.max(activeDelta,0.01)/0.01);
   this.gateEnvelope+=attack*(1-this.gateEnvelope);
  }else if(safeNow-this.lastSignalAt<=850){
   this.gateEnvelope=1;
  }else{
   const releaseSeconds=Math.max(0,safeNow-(this.lastSignalAt+850))/1000;
   this.gateEnvelope=Math.exp(-releaseSeconds/0.45);
  }
  const gated=this.gateEnvelope<0.1;
  if(gated){
   const decay=Math.exp(-activeDelta/0.45);
   this.smoothedChroma=this.smoothedChroma.map(value=>value*decay);
   return{rms,db,chroma:this.smoothedChroma.slice(),key:this.finalizedKey,pitch:null,chord:this.smoothedChord(now),gated:true,phase:this.finalizedKey?"final":"listening"};
  }
  const vocal=this.mode==="instrumental"?null:vocalBandpass(input,sampleRate),inst=calculateChroma(input,sampleRate,8192,pitchHint),voc=vocal?calculateChroma(vocal,sampleRate,8192,pitchHint):null,instant=this.mode==="hybrid"&&voc?inst.map((v,i)=>(v+voc[i])/2):this.mode==="vocal"&&voc?voc:inst;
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
  this.chordFrames.push({at:safeNow,chroma});this.chordFrames=this.chordFrames.filter(frame=>safeNow-frame.at<=450);
  const chord=this.smoothedChord(safeNow);
  if(aboveGate&&chord&&!chord.startsWith("Nota:")&&safeNow-this.lastSequenceChordAt>=180){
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
   const tonicName=NOTE_NAMES[tonic],keyScore=scoreKeyEnsemble(fused,tonic,mode);let cadence=0;
   for(const [edge,count] of this.chordTransitions){const parts=edge.split(" -> "),from=rootOf(parts[0]??""),to=rootOf(parts[1]??"");if(from===(tonic+7)%12&&to===tonic)cadence+=Math.min(3,count)*0.018;if(from===(tonic+5)%12&&to===(tonic+7)%12)cadence+=Math.min(3,count)*(mode==="major"?0.008:0.012)}
   for(let i=2;i<this.chordRootSequence.length;i++){const a=this.chordRootSequence[i-2],b=this.chordRootSequence[i-1],c=this.chordRootSequence[i];if(a===(tonic+5)%12&&b===(tonic+7)%12&&c===tonic)cadence+=mode==="major"?0.035:0.04}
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
 private smoothedChord(now:number):string|null{this.chordFrames=this.chordFrames.filter(frame=>now-frame.at<=450);if(!this.chordFrames.length)return null;const avg=Array(12).fill(0) as number[];for(const frame of this.chordFrames)for(let i=0;i<12;i++)avg[i]+=frame.chroma[i]/this.chordFrames.length;return estimateChord(avg)}
 reset():void{this.hpcpAccumulator.fill(0);this.hpcpAccumulatedSeconds=0;this.chordFrames=[];this.smoothedChroma.fill(0);this.lastSignalAt=Number.NEGATIVE_INFINITY;this.gateEnvelope=0;this.finalizedKey=null;this.chordCounts.clear();this.chordTransitions.clear();this.previousSequenceChord=null;this.chordRootSequence=[];this.lastSequenceChordAt=0}
}