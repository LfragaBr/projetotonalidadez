/** Native, instrument-aware Karplus–Strong plucked-string synthesis. */
const NOTE_SEMITONES:Record<string,number>={C:0,"C#":1,Db:1,D:2,"D#":3,Eb:3,E:4,F:5,"F#":6,Gb:6,G:7,"G#":8,Ab:8,A:9,"A#":10,Bb:10,B:11};
export type PluckedInstrument="acoustic-guitar"|"electric-guitar"|"bass"|"ukulele"|"cavaquinho"|"viola-caipira"|"acoustic-bass"|"cello"|"piano";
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
export function noteFrequency(note:string,referenceA4=440):number{
 const match=/^([A-G](?:#|b)?)(-?\d+)$/.exec(note);
 if(!match||!Number.isFinite(referenceA4)||referenceA4<=0)throw new Error("Nota ou referência A4 inválida.");
 const midiNote=12*(Number(match[2])+1)+NOTE_SEMITONES[match[1]];
 return referenceA4*Math.pow(2,(midiNote-69)/12);
}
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
