export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-20">
      <p className="mb-4 text-sm font-semibold tracking-[0.35em] text-tonalidadez-accent">ANÁLISE MUSICAL EM TEMPO REAL</p>
      <h1 className="text-5xl font-bold tracking-tight sm:text-7xl">TONALIDADEZ</h1>
      <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-400">
        Identifique tonalidades, acompanhe o comportamento harmônico e explore a música com precisão.
      </p>
      <div className="mt-12 rounded-2xl border border-white/10 bg-tonalidadez-900 p-6">
        <p className="text-sm text-slate-400">Motor de áudio</p>
        <p className="mt-2 text-xl font-semibold">Base técnica inicial instalada</p>
        <p className="mt-2 text-sm text-slate-500">A interface de captura e análise será conectada na Etapa 2.</p>
      </div>
    </main>
  );
}
