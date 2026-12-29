/**
 * Real recorded instrument samples from nbrosowsky/tonejs-instruments.
 * Samples are CC BY 3.0; source attribution and original sample authors:
 * https://github.com/nbrosowsky/tonejs-instruments
 * https://github.com/nbrosowsky/tonejs-instruments/blob/master/sample-source-info.txt
 *
 * Karplus–Strong remains a local fallback only when a remote sample cannot load.
 */
const NOTE_SEMITONES:Record<string,number>={C:0,"C#":1,Db:1,D:2,"D#":3,Eb:3,E:4,F:5,"F#":6,Gb:6,G:7,"G#":8,Ab:8,A:9,"A#":10,Bb:10,B:11};
export type PluckedInstrument="acoustic-guitar"|"electric-guitar"|"bass"|"ukulele"|"cavaquinho"|"viola-caipira"|"acoustic-bass"|"cello"|"piano";

const SAMPLE_BASE="https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples";
type SampleInstrument={folder:string;notes:string[]};
const SAMPLE_INSTRUMENTS:Record<PluckedInstrument,SampleInstrument>={
 "acoustic-guitar":{folder:"guitar-acoustic",notes:["F4","F#2","F#3","F#4","G2","G3","G4","G#2","G#3","G#4","A2","A3","A4","A#2","A#3","A#4","B2","B3","B4","C3","C4","C5","C#3","C#4","C#5","D2","D3","D4","D5","D#2","D#3","D#4","E2","E3","E4","F2","F3"]},
 "electric-guitar":{folder:"guitar-electric",notes:["D#3","D#4","D#5","E2","F#2","F#3","F#4","F#5","A2","A3","A4","A5","C3","C4","C5","C6","C#2"]},
 bass:{folder:"bass-electric",notes:["A#1","A#2","A#3","A#4","C#1","C#2","C#3","C#4","E1","E2","E3","E4","G1","G2","G3","G4"]},
 ukulele:{folder:"guitar-nylon",notes:["F#2","F#3","F#4","F#5","G3","G5","G#2","G#4","G#5","A2","A3","A4","A5","A#5","B1","B2","B3","B4","C#3","C#4","C#5","D2","D3","D5","D#4","E2","E3","E4","E5"]},
 cavaquinho:{folder:"guitar-acoustic",notes:["F4","F#2","F#3","F#4","G2","G3","G4","G#2","G#3","G#4","A2","A3","A4","A#2","A#3","A#4","B2","B3","B4","C3","C4","C5","C#3","C#4","C#5","D2","D3","D4","D5","D#2","D#3","D#4","E2","E3","E4","F2","F3"]},
 "viola-caipira":{folder:"guitar-acoustic",notes:["F4","F#2","F#3","F#4","G2","G3","G4","G#2","G#3","G#4","A2","A3","A4","A#2","A#3","A#4","B2","B3","B4","C3","C4","C5","C#3","C#4","C#5","D2","D3","D4","D5","D#2","D#3","D#4","E2","E3","E4","F2","F3"]},
 "acoustic-bass":{folder:"contrabass",notes:["C2","C#3","D2","E2","E3","F#1","F#2","G1","G#2","G#3","A2","A#1","B3"]},
 cello:{folder:"cello",notes:["E2","E3","E4","F2","F3","F4","F#3","F#4","G2","G3","G4","G#2","G#3","G#4","A2","A3","A4","A#2","A#3","B2","B3","B4","C2","C3","C4","C5","C#3","C#4","D2","D3","D4","D#2","D#3","D#4"]},
 piano:{folder:"piano",notes:Array.from({length:75},(_,i)=>midiToNote(33+i))}
};
function noteToMidi(note:string):number{
 const match=/^([A-G](?:#|b)?)(-?\d+)$/.exec(note);
 if(!match||NOTE_SEMITONES[match[1]]===undefined)throw new Error("Nota inválida.");
 return 12*(Number(match[2])+1)+NOTE_SEMITONES[match[1]];
}
function midiToNote(midi:number):string{
 const names=["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
 return names[((midi%12)+12)%12]+(Math.floor(midi/12)-1);
}
function canonicalSampleNote(note:string):string{
 const midi=noteToMidi(note);
 return midiToNote(midi);
}
export function noteFrequency(note:string,referenceA4=440):number{
 if(!Number.isFinite(referenceA4)||referenceA4<=0)throw new Error("Referência A4 inválida.");
 return referenceA4*Math.pow(2,(noteToMidi(note)-69)/12);
}
function nearestSample(instrument:PluckedInstrument,note:string):string{
 const target=noteToMidi(note);
 const available=SAMPLE_INSTRUMENTS[instrument].notes;
 return available.reduce((best,current)=>Math.abs(noteToMidi(current)-target)<Math.abs(noteToMidi(best)-target)?current:best,available[0]);
}
function sampleUrl(instrument:PluckedInstrument,sampleNote:string):string{
 const fileNote=canonicalSampleNote(sampleNote).replace("#","s");
 return SAMPLE_BASE+"/"+SAMPLE_INSTRUMENTS[instrument].folder+"/"+fileNote+".mp3";
}
type ActiveSamplePlayback={sources:AudioBufferSourceNode[];gain:GainNode};
type SamplePlaybackState={active:ActiveSamplePlayback|null;requestId:number};
const samplePlaybackStates=new WeakMap<BaseAudioContext,SamplePlaybackState>();
function playbackState(context:BaseAudioContext):SamplePlaybackState{
 let state=samplePlaybackStates.get(context);
 if(!state){state={active:null,requestId:0};samplePlaybackStates.set(context,state);}
 return state;
}
/** Stops the active recorded note with a short anti-pop fade and invalidates pending loads. */
export function stopInstrumentSample(context:BaseAudioContext):void{
 const state=playbackState(context);
 state.requestId++;
 const active=state.active;
 state.active=null;
 if(!active)return;
 const now=context.currentTime, end=now+0.02;
 try{
  active.gain.gain.cancelScheduledValues(now);
  active.gain.gain.setValueAtTime(Math.max(0.0001,active.gain.gain.value),now);
  active.gain.gain.linearRampToValueAtTime(0.0001,end);
 }catch{/* Context may already be closing. */}
 for(const source of active.sources){
  try{source.stop(end);}catch{/* A source may already have ended. */}
 }
}
const audioBufferCache=new WeakMap<BaseAudioContext,Map<string,Promise<AudioBuffer>>>();
function getAudioBuffer(context:BaseAudioContext,instrument:PluckedInstrument,sampleNote:string):Promise<AudioBuffer>{
 let cache=audioBufferCache.get(context);
 if(!cache){cache=new Map();audioBufferCache.set(context,cache);}
 const key=instrument+":"+sampleNote;
 const cached=cache.get(key);
 if(cached)return cached;
 const pending=(async()=>{
  const response=await fetch(sampleUrl(instrument,sampleNote),{mode:"cors",credentials:"omit"});
  if(!response.ok)throw new Error("Sample indisponível: "+response.status);
  const bytes=await response.arrayBuffer();
  return context.decodeAudioData(bytes.slice(0));
 })();
 cache.set(key,pending);
 pending.catch(()=>{if(cache?.get(key)===pending)cache.delete(key);});
 return pending;
}
/** Preloads the nearest recorded sample for every target note; safe to call only in browser effects. */
export async function preloadInstrumentSamples(context:BaseAudioContext,notes:readonly string[],instrument:PluckedInstrument):Promise<void>{
 const unique=[...new Set(notes.map(note=>nearestSample(instrument,note)))];
 await Promise.allSettled(unique.map(sample=>getAudioBuffer(context,instrument,sample)));
}
/** Plays a real recording, pitch-shifted from its nearest mapped sample to the requested A4 tuning. */
export async function playInstrumentSample(context:BaseAudioContext,note:string,referenceA4=440,instrument:PluckedInstrument="acoustic-guitar",volume=0.82):Promise<number|false|null>{
 const state=playbackState(context);
 stopInstrumentSample(context);
 const requestId=state.requestId;
 try{
  const targetFrequency=noteFrequency(note,referenceA4);
  const sampleNote=nearestSample(instrument,note);
  const buffer=await getAudioBuffer(context,instrument,sampleNote);
  if(state.requestId!==requestId)return null;
  const sampleFrequency=noteFrequency(sampleNote,440);
  const playbackRate=targetFrequency/sampleFrequency;
  const start=context.currentTime;
  const gain=context.createGain();
  gain.gain.setValueAtTime(volume,start);
  gain.connect(context.destination);
  const sources:AudioBufferSourceNode[]=[];
  const voices=instrument==="viola-caipira"?[-3,3]:[0];
  let remaining=voices.length;
  for(const cents of voices){
   const source=context.createBufferSource();
   source.buffer=buffer;
   source.playbackRate.setValueAtTime(playbackRate,start);
   if(cents!==0)source.detune.setValueAtTime(cents,start);
   source.connect(gain);
   source.onended=()=>{
    source.disconnect();
    remaining--;
    if(remaining===0){
     if(state.active?.sources===sources)state.active=null;
     gain.disconnect();
    }
   };
   sources.push(source);
  }
  state.active={sources,gain};
  for(const source of sources)source.start(start);
  return buffer.duration/playbackRate;
 }catch(error){
  if(state.requestId!==requestId)return null;
  console.warn("Sample real indisponível; usando fallback local.",error);
  return false;
 }
}

const TIMBRES:Record<PluckedInstrument,{decay:number;brightness:number;attack:number;body:number;secondHarmonic:number}>={
 "acoustic-guitar":{decay:2.4,brightness:.78,attack:.004,body:.23,secondHarmonic:.16},
 "electric-guitar":{decay:3,brightness:.94,attack:.002,body:.08,secondHarmonic:.12},
 bass:{decay:2.6,brightness:.58,attack:.008,body:.18,secondHarmonic:.2},
 ukulele:{decay:1.4,brightness:.92,attack:.0015,body:.1,secondHarmonic:.17},
 cavaquinho:{decay:1.4,brightness:.96,attack:.0015,body:.08,secondHarmonic:.19},
 "viola-caipira":{decay:2.2,brightness:.9,attack:.003,body:.14,secondHarmonic:.18},
 "acoustic-bass":{decay:2.6,brightness:.56,attack:.009,body:.3,secondHarmonic:.22},
 cello:{decay:2.6,brightness:.62,attack:.01,body:.32,secondHarmonic:.16},
 piano:{decay:2,brightness:.98,attack:.001,body:.06,secondHarmonic:.3}
};
/** Offline-safe Karplus–Strong fallback; never used while the real sample is available. */
export function createKarplusStrongSamples(frequency:number,sampleRate:number,durationSeconds=2.2,instrument:PluckedInstrument="acoustic-guitar"):Float32Array{
 if(!Number.isFinite(sampleRate)||sampleRate<=0||!Number.isFinite(frequency)||frequency<=0||frequency>=sampleRate/2)throw new Error("Frequência fora do intervalo audível.");
 if(!Number.isFinite(durationSeconds)||durationSeconds<=0)throw new Error("Duração inválida.");
 const timbre=TIMBRES[instrument],duration=Math.min(durationSeconds,timbre.decay),length=Math.floor(sampleRate*duration),output=new Float32Array(length);
 const delay=sampleRate/frequency,ringLength=Math.max(2,Math.ceil(delay)+2),line=new Float32Array(ringLength);
 let seed=0x6d2b79f5,noiseState=0;
 for(let i=0;i<ringLength;i++){seed=(Math.imul(seed^(seed>>>15),1|seed)+0x6d2b79f5)|0;const noise=((seed>>>0)/0xffffffff)*2-1;noiseState=noise*timbre.brightness+noiseState*(1-timbre.brightness);line[i]=noiseState;}
 let write=0,previous=0,chorusPhase=0;
 const feedback=Math.exp(-6.9078/(sampleRate*timbre.decay*frequency*.0007)),lowNote=frequency<90;
 for(let i=0;i<length;i++){
  let read=write-delay;while(read<0)read+=ringLength;
  const base=Math.floor(read),fraction=read-base,delayed=line[base%ringLength]*(1-fraction)+line[(base+1)%ringLength]*fraction;
  line[write]=(delayed+previous)*.5*feedback;write=(write+1)%ringLength;previous=delayed;
  const time=i/sampleRate,envelope=Math.exp(-time*6.9078/timbre.decay),attack=1-Math.exp(-time/Math.max(.0002,timbre.attack));
  let sample=delayed*envelope*attack;
  sample+=Math.sin(2*Math.PI*frequency*2*time)*timbre.secondHarmonic*(lowNote?1.35:1)*envelope*attack*.12;
  sample+=Math.sin(2*Math.PI*frequency*3*time)*timbre.body*envelope*attack*.045;
  if(instrument==="viola-caipira"){chorusPhase+=2*Math.PI*frequency*Math.pow(2,3/1200)/sampleRate;sample+=Math.sin(chorusPhase)*.13*envelope*attack;}
  if(instrument==="piano"){sample+=Math.sin(2*Math.PI*frequency*5*time)*.12*Math.exp(-time*20)+Math.sin(2*Math.PI*frequency*7*time)*.055*Math.exp(-time*24);}
  if(instrument==="acoustic-guitar"||instrument==="acoustic-bass"||instrument==="cello")sample+=Math.sin(2*Math.PI*frequency*.5*time)*timbre.body*.025*envelope;
  output[i]=sample*.78;
 }
 return output;
}
export function createPluckedStringBuffer(context:BaseAudioContext,note:string,referenceA4=440,instrument:PluckedInstrument="acoustic-guitar"):AudioBuffer{
 const timbre=TIMBRES[instrument],samples=createKarplusStrongSamples(noteFrequency(note,referenceA4),context.sampleRate,timbre.decay,instrument),buffer=context.createBuffer(1,samples.length,context.sampleRate);
 buffer.getChannelData(0).set(samples);return buffer;
}
