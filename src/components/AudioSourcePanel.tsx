"use client";

import { useEffect, useRef, useState } from "react";
import type { AudioInputDevice, ListeningMode } from "@/types/music";

type YouTubePlayer = {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
};
type YouTubeApi = { Player: new (element: HTMLElement, options: Record<string, unknown>) => YouTubePlayer };
declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}
const YT_PLAYING = 1;
let youtubeApiPromise: Promise<YouTubeApi> | null = null;

export function extractYouTubeVideoId(input: string): string | null {
  const value = input.trim();
  if (/^[\w-]{11}$/.test(value)) return value;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== "youtu.be" && host !== "youtube.com" && host !== "m.youtube.com" && host !== "music.youtube.com" && !host.endsWith(".youtube.com")) return null;
    if (host === "youtu.be") return url.pathname.split("/").filter(Boolean)[0]?.match(/^[\w-]{11}$/)?.[0] ?? null;
    const queryId = url.searchParams.get("v");
    if (queryId && /^[\w-]{11}$/.test(queryId)) return queryId;
    const parts = url.pathname.split("/").filter(Boolean);
    const marker = parts.findIndex(part => ["shorts", "embed", "live"].includes(part));
    const pathId = marker >= 0 ? parts[marker + 1] : null;
    return pathId && /^[\w-]{11}$/.test(pathId) ? pathId : null;
  } catch { return null; }
}

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;
  youtubeApiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (error) reject(error);
      else if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("A API do YouTube não ficou disponível."));
    };
    const timeout = window.setTimeout(() => finish(new Error("O player do YouTube demorou para responder. Verifique a conexão e tente novamente.")), 15000);
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try { previous?.(); } catch { /* callback externo não pode interromper a inicialização */ }
      finish();
    };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => finish(new Error("Não foi possível carregar o player oficial do YouTube."));
      document.head.appendChild(script);
    }
  }).catch(error => {
    youtubeApiPromise = null;
    throw error;
  });
  return youtubeApiPromise!;
}

type Props = {
  running: boolean; error: string | null; gain: number; noiseGateDb: number;
  onNoiseGate: (db: number) => void; mode: ListeningMode;
  devices: AudioInputDevice[]; selectedDeviceId: string;
  onSelectDevice: (id: string) => void; onRefreshDevices: () => void;
  onStart: () => void; onStop: () => void; onGain: (n: number) => void;
  onMode: (m: ListeningMode) => void;
  onConnect: (el: HTMLAudioElement, type: "url" | "file") => void;
  onConnectStream: (stream: MediaStream) => Promise<void>;
  resetToken: number;
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
}

export default function AudioSourcePanel(p: Props) {
  const [tab, setTab] = useState<"mic" | "url" | "file">("mic");
  const [url, setUrl] = useState("");
  const [src, setSrc] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [youtubeId, setYoutubeId] = useState<string | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [audioConnected, setAudioConnected] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const playerHost = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const isYouTubeRef = useRef(false);
  const previousTabRef = useRef(tab);
  const lastResetTokenRef = useRef(p.resetToken);

  function destroyYouTube() {
    isYouTubeRef.current = false;
    try { playerRef.current?.pauseVideo(); playerRef.current?.destroy(); } catch { /* player may not be ready */ }
    playerRef.current = null;
    displayStreamRef.current?.getTracks().forEach(track => track.stop());
    displayStreamRef.current = null;
    setYoutubeId(null);
    setPlayerReady(false);
    setAudioConnected(false);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }

  function stopAll() {
    destroyYouTube();
    audio.current?.pause();
    p.onStop();
  }

  useEffect(() => () => {
    try { playerRef.current?.destroy(); } catch { /* cleanup */ }
    displayStreamRef.current?.getTracks().forEach(track => track.stop());
  }, []);

  useEffect(() => {
    if (previousTabRef.current !== tab) stopAll();
    previousTabRef.current = tab;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (lastResetTokenRef.current !== p.resetToken) {
      stopAll();
      lastResetTokenRef.current = p.resetToken;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.resetToken]);

  async function captureYouTube() {
    const id = extractYouTubeVideoId(url);
    if (!id) {
      setNotice("Cole uma URL válida do YouTube ou informe o ID de 11 caracteres do vídeo.");
      return;
    }
    destroyYouTube();
    audio.current?.pause();
    setSrc("");
    p.onStop();
    setYoutubeId(id);
    isYouTubeRef.current = true;
    setPlayerReady(false);
    setAudioConnected(false);
    setBusy(true);
    setNotice("Carregando o player. Autorize o compartilhamento desta guia e marque “Compartilhar áudio da guia” para analisar o som.");

    let displayPromise: Promise<MediaStream> | null = null;
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error("Este navegador não oferece captura de áudio da guia. Use Chrome ou Edge atualizado.");
      }
      // Chamar getDisplayMedia diretamente no gesto do usuário preserva a permissão do navegador.
      displayPromise = navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
        preferCurrentTab: true
      } as DisplayMediaStreamOptions & { preferCurrentTab: boolean });
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Não foi possível solicitar o compartilhamento da guia.");
      setBusy(false);
      return;
    }

    // Inicializar o player em paralelo com a janela de permissão: o card aparece imediatamente.
    const playerPromise = (async () => {
      try {
        const api = await loadYouTubeApi();
        if (!api?.Player || !playerHost.current) throw new Error("A API do YouTube não ficou pronta para criar o player.");
        const player = new api.Player(playerHost.current, {
          width: "320", height: "180", videoId: id,
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, origin: window.location.origin },
          events: {
            onReady: (event: { target: YouTubePlayer }) => {
              try {
                playerRef.current = event.target;
                setPlayerReady(true);
                event.target.playVideo();
                setPlaying(true);
                setDuration(event.target.getDuration() || 0);
                setNotice("Player YouTube pronto. Use Play/Pause e a barra para escolher o trecho; a análise começa quando o áudio da guia estiver conectado.");
              } catch {
                setNotice("O player foi carregado, mas não conseguiu iniciar a reprodução. Tente Play.");
              }
            },
            onStateChange: (event: { data: number; target: YouTubePlayer }) => {
              try {
                setPlaying(event.data === YT_PLAYING);
                setCurrentTime(event.target.getCurrentTime() || 0);
                setDuration(event.target.getDuration() || 0);
              } catch { /* O iframe pode estar encerrando. */ }
            },
            onError: () => setNotice("O YouTube não permitiu reproduzir este vídeo. Verifique se ele está disponível para incorporação.")
          }
        });
        playerRef.current = player;
      } catch (cause) {
        setNotice(cause instanceof Error ? cause.message : "Não foi possível inicializar o player do YouTube.");
      }
    })();

    try {
      const displayStream = await displayPromise;
      const audioTracks = displayStream.getAudioTracks();
      if (audioTracks.length === 0) {
        displayStream.getTracks().forEach(track => { try { track.stop(); } catch { /* track já encerrada */ } });
        throw new Error("O compartilhamento foi iniciado sem áudio. Tente novamente e marque “Compartilhar áudio da guia”.");
      }
      // Criar primeiro um stream exclusivo de áudio; só então encerrar as faixas de vídeo.
      const audioOnlyStream = new MediaStream(audioTracks);
      displayStream.getVideoTracks().forEach(track => { try { track.stop(); } catch { /* track já encerrada */ } });
      displayStreamRef.current = audioOnlyStream;
      audioTracks[0]?.addEventListener("ended", () => {
        setNotice("O compartilhamento de áudio foi encerrado. Clique em “Conectar áudio do player” para tentar novamente.");
        p.onStop();
        setPlaying(false);
      }, { once: true });
      await p.onConnectStream(audioOnlyStream);
      setAudioConnected(true);
      await playerPromise;
      setNotice("Áudio da guia conectado. Use os controles para navegar pela música.");
    } catch (cause) {
      displayStreamRef.current?.getTracks().forEach(track => { try { track.stop(); } catch { /* track já encerrada */ } });
      displayStreamRef.current = null;
      setAudioConnected(false);
      try { p.onStop(); } catch { /* falha ao interromper fonte anterior */ }
      const denied = cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "PermissionDeniedError");
      setNotice(denied
        ? "A janela de compartilhamento foi fechada ou a permissão foi negada. Clique em “Conectar áudio do player” e escolha esta guia com o áudio ativado."
        : cause instanceof Error ? cause.message : "Não foi possível conectar o áudio do YouTube.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!youtubeId) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !isYouTubeRef.current) return;
      try {
        setCurrentTime(player.getCurrentTime() || 0);
        const total = player.getDuration() || 0;
        if (total > 0) setDuration(total);
      } catch { /* O player pode estar indisponível durante a inicialização. */ }
    }, 250);
    return () => window.clearInterval(timer);
  }, [youtubeId]);

  async function loadUrl() {
    const youtubeVideoId = extractYouTubeVideoId(url);
    if (youtubeVideoId) {
      await captureYouTube();
      return;
    }
    destroyYouTube();
    audio.current?.pause();
    p.onStop();
    try {
      const response = await fetch("/api/extract-audio", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? data.message ?? "Não foi possível carregar o link.");
      setSrc(data.streamUrl);
      setNotice("Áudio carregado. Pressione reproduzir para iniciar a análise.");
      setCurrentTime(0);
      setDuration(0);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Falha ao processar URL.");
    }
  }

  function togglePlayback() {
    if (isYouTubeRef.current && playerRef.current) {
      try {
        if (playing) playerRef.current.pauseVideo(); else playerRef.current.playVideo();
        setPlaying(!playing);
      } catch { setNotice("O player do YouTube ainda não está pronto. Aguarde alguns segundos e tente novamente."); }
      return;
    }
    const element = audio.current;
    if (!element) return;
    if (element.paused) {
      p.onConnect(element, tab === "file" ? "file" : "url");
      void element.play().catch(() => setNotice("Não foi possível reproduzir o áudio. Verifique o arquivo ou a URL."));
    } else element.pause();
  }

  function seek(value: number) {
    const next = Math.max(0, Math.min(duration || 0, value));
    try {
      if (isYouTubeRef.current && playerRef.current) playerRef.current.seekTo(next, true);
      else if (audio.current) audio.current.currentTime = next;
      setCurrentTime(next);
    } catch { setNotice("Não foi possível avançar o player neste momento. Tente novamente."); }
  }

  return <section className="rounded-3xl border border-white/10 bg-[#101827] p-5">
    <div className="mb-4 flex flex-wrap gap-2">
      {([["mic", "Microfone"], ["url", "Link / YouTube"], ["file", "Arquivo local"]] as const).map(([id, name]) =>
        <button key={id} onClick={() => setTab(id)} className={`rounded-xl px-3 py-2 text-sm ${tab === id ? "bg-violet-400 font-bold text-slate-950" : "bg-white/5 text-slate-300"}`}>{name}</button>)}
    </div>
    {tab === "mic" && <div className="space-y-4">
      <label className="block text-sm text-slate-300">Dispositivo de entrada (Microfone / Interface USB)
        <div className="mt-2 flex gap-2"><select className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0b1220] p-3" value={p.selectedDeviceId} onChange={e => p.onSelectDevice(e.target.value)}><option value="">Dispositivo padrão do sistema</option>{p.devices.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select><button type="button" onClick={p.onRefreshDevices} className="rounded-xl border border-white/15 px-3 text-xs font-bold text-emerald-300">Atualizar</button></div>
      </label>
      <button onClick={p.running ? stopAll : p.onStart} className={`w-full rounded-xl py-3 font-bold ${p.running ? "bg-rose-500/15 text-rose-300" : "bg-emerald-300 text-slate-950"}`}>{p.running ? "Parar captura" : "Iniciar microfone ao vivo"}</button>
      <label className="block text-sm text-slate-300">Ganho / sensibilidade: {p.gain.toFixed(1)}×<input className="mt-2 w-full accent-emerald-300" type="range" min="0" max="4" step=".1" value={p.gain} onChange={e => p.onGain(Number(e.target.value))} /></label>
      <label className="block text-sm text-slate-300">Noise Gate: {p.noiseGateDb} dB<input className="mt-2 w-full accent-emerald-300" type="range" min="-60" max="-25" step="1" value={p.noiseGateDb} onChange={e => p.onNoiseGate(Number(e.target.value))} /></label>
      <label className="block text-sm text-slate-300">Modo auditivo<select className="mt-2 w-full rounded-xl border border-white/10 bg-[#0b1220] p-3" value={p.mode} onChange={e => p.onMode(e.target.value as ListeningMode)}><option value="instrumental">Instrumental</option><option value="vocal">Vocal</option><option value="hybrid">Híbrido</option></select></label>
    </div>}
    {tab === "url" && <div className="space-y-3">
      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">Link do YouTube ou URL direta de áudio</label>
      <input value={url} onChange={e => setUrl(e.target.value)} placeholder="Cole a URL do YouTube, ID ou link .mp3/.wav..." className="w-full rounded-xl border border-white/10 bg-[#0b1220] p-3 text-sm" />
      <button disabled={busy || !url.trim()} onClick={() => void loadUrl()} className="w-full rounded-xl bg-violet-400 py-3 font-bold text-slate-950 disabled:opacity-50">{busy ? "Conectando..." : extractYouTubeVideoId(url) ? "Carregar e Analisar YouTube" : "Carregar áudio direto"}</button>
      {youtubeId && <div className="space-y-3 rounded-2xl border border-emerald-400/20 bg-black/20 p-4">
        <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-wider text-emerald-300">Player conectado · vídeo oculto</span><button onClick={() => { destroyYouTube(); p.onStop(); setNotice("Player desconectado."); }} className="text-xs text-slate-400">Desconectar</button></div>
        <div className="flex items-center gap-3"><button disabled={!playerReady} onClick={togglePlayback} className="rounded-xl bg-emerald-300 px-5 py-3 font-black text-slate-950 disabled:opacity-40">{playing ? "Pause" : "Play"}</button><span className="min-w-[100px] text-xs tabular-nums text-slate-300">{formatTime(currentTime)} / {formatTime(duration)}</span></div>
        <input aria-label="Progresso do vídeo do YouTube" type="range" min="0" max={Math.max(1, duration)} step="0.1" value={Math.min(currentTime, duration || 0)} onChange={e => seek(Number(e.target.value))} className="w-full cursor-pointer accent-emerald-300" />
      </div>}
      {src && <div className="space-y-3 rounded-2xl border border-white/10 bg-black/20 p-4">
        <audio ref={audio} src={src} preload="metadata" crossOrigin="anonymous" className="hidden" onLoadedMetadata={e => setDuration(e.currentTarget.duration)} onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)} onDurationChange={e => setDuration(e.currentTarget.duration)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        <div className="flex items-center gap-3"><button onClick={togglePlayback} className="rounded-xl bg-emerald-300 px-5 py-3 font-black text-slate-950">{playing ? "Pause" : "Play"}</button><span className="min-w-[100px] text-xs tabular-nums text-slate-300">{formatTime(currentTime)} / {formatTime(duration)}</span></div>
        <input aria-label="Progresso do áudio" type="range" min="0" max={Math.max(1, duration)} step="0.1" value={Math.min(currentTime, duration || 0)} onChange={e => seek(Number(e.target.value))} className="w-full cursor-pointer accent-emerald-300" />
      </div>}
      {youtubeId && !audioConnected && <button onClick={() => void captureYouTube()} disabled={busy} className="w-full rounded-xl border border-emerald-400/30 py-3 text-sm font-bold text-emerald-300 disabled:opacity-40">Conectar áudio do player</button>}
      <div ref={playerHost} aria-hidden="true" className="pointer-events-none fixed -left-[9999px] top-0 h-[180px] w-[320px] overflow-hidden opacity-[0.01]" />
      <p className="text-xs leading-5 text-slate-400">No YouTube, selecione esta guia na janela do navegador e habilite “Compartilhar áudio da guia”. O vídeo permanece oculto. Para arquivos diretos, o áudio é carregado pelo proxy e usa a mesma barra de progresso.</p>
    </div>}
    {tab === "file" && <div className="space-y-3">
      <input ref={fileInput} type="file" accept=".mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,audio/*" className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-4 file:py-2 file:text-white" onChange={e => {
        const file = e.target.files?.[0]; if (!file) return;
        destroyYouTube(); p.onStop();
        const objectUrl = URL.createObjectURL(file); setSrc(objectUrl); setCurrentTime(0); setDuration(0);
        window.setTimeout(() => { if (audio.current) p.onConnect(audio.current, "file"); }, 0);
      }} />
      {src && <div className="space-y-3 rounded-2xl border border-white/10 bg-black/20 p-4">
        <audio ref={audio} src={src.startsWith("blob:") ? src : undefined} preload="metadata" className="hidden" onLoadedMetadata={e => setDuration(e.currentTarget.duration)} onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        <div className="flex items-center gap-3"><button onClick={togglePlayback} className="rounded-xl bg-emerald-300 px-5 py-3 font-black text-slate-950">{playing ? "Pause" : "Play"}</button><span className="min-w-[100px] text-xs tabular-nums text-slate-300">{formatTime(currentTime)} / {formatTime(duration)}</span></div>
        <input aria-label="Progresso do arquivo" type="range" min="0" max={Math.max(1, duration)} step="0.1" value={Math.min(currentTime, duration || 0)} onChange={e => seek(Number(e.target.value))} className="w-full cursor-pointer accent-emerald-300" />
      </div>}
    </div>}
    {p.error && <p className="mt-3 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{p.error}</p>}
    {notice && <p role="status" className="mt-3 text-xs leading-5 text-slate-400">{notice}</p>}
  </section>;
}
