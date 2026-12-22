"use client";
import { useCallback, useState } from "react";
import type { AudioInputDevice, TunerData } from "@/types/music";
import TunerModal from "@/components/TunerModal";

type Props = {
  tuner: TunerData | null;
  running: boolean;
  microphoneActive: boolean;
  devices: AudioInputDevice[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  onStart: () => void;
  noiseGateDb: number;
};

export default function ChromaticTuner({ tuner, running, microphoneActive, devices, selectedDeviceId, onSelectDevice, onStart, noiseGateDb }: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <section className="rounded-3xl border border-[#1f2937] bg-[#111827] p-5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold tracking-widest text-emerald-300">TONALIDADEZ STUDIO</p>
          <h2 className="mt-1 text-lg font-black">Afinador Cromático &amp; Instrumentos</h2>
          <p className="mt-1 text-sm text-slate-400">{tuner ? tuner.note + " · " + tuner.frequency.toFixed(2) + " Hz" : "Aguardando nota captada"}</p>
        </div>
        <span className={"rounded-full px-3 py-1 text-[10px] font-bold " + (running ? "bg-emerald-400/10 text-emerald-300" : "bg-slate-700/50 text-slate-400")}>{running ? "ÁUDIO ATIVO" : "EM ESPERA"}</span>
      </div>
      <button onClick={() => setOpen(true)} className="mt-4 w-full rounded-xl bg-emerald-400 px-4 py-3 text-sm font-black text-slate-950 transition hover:bg-emerald-300">Afinador Cromático · Abrir Afinador Profissional</button>
    </section>
    <TunerModal open={open} onClose={close} tuner={tuner} running={running} microphoneActive={microphoneActive} devices={devices} selectedDeviceId={selectedDeviceId} onSelectDevice={onSelectDevice} onStart={onStart} noiseGateDb={noiseGateDb}/>
  </>;
}
