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
  onPluckStart: (durationMs?: number) => void;
  noiseGateDb: number;
  error: string | null;
};

export default function ChromaticTuner(props: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}
      className="inline-flex items-center gap-2 rounded-xl border border-violet-400/30 bg-[#17152a] px-4 py-3 text-sm font-bold text-violet-100 shadow-sm transition hover:border-emerald-400/60 hover:bg-[#201d38] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/>
      </svg>
      <span>Afinador</span>
      {props.tuner && <span className="hidden border-l border-white/10 pl-2 text-xs font-medium text-emerald-300 sm:inline">{props.tuner.note}</span>}
    </button>
    <TunerModal open={open} onClose={close} tuner={props.tuner} running={props.running}
      microphoneActive={props.microphoneActive} devices={props.devices} selectedDeviceId={props.selectedDeviceId}
      onSelectDevice={props.onSelectDevice} onStart={props.onStart} onPluckStart={props.onPluckStart} noiseGateDb={props.noiseGateDb} error={props.error}/>
  </>;
}
