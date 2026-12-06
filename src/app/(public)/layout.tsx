import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-white focus:px-5 focus:py-3 focus:font-bold focus:text-primary focus:shadow-xl">
        Vai al contenuto principale
      </a>
      <header className="fixed left-0 top-0 z-50 w-full px-3 pt-3 sm:px-5 sm:pt-5">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between rounded-2xl border border-white/15 bg-primary-deep/70 px-4 text-white shadow-[0_18px_50px_-25px_rgba(0,0,0,0.8)] backdrop-blur-xl sm:px-6">
          <Link href="/" aria-label="Monivia Banca — home" className="flex items-end gap-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-secondary">
            <span className="font-display text-xl font-bold tracking-[-0.04em]">MO<span className="text-secondary">NIVIA</span></span>
            <span className="mb-0.5 text-[9px] font-bold uppercase tracking-[0.3em] text-white/45">Banca</span>
          </Link>
          <nav aria-label="Navigazione principale" className="hidden items-center gap-7 text-[13px] font-semibold text-white/70 md:flex">
            <a href="#funzionalita" className="transition-colors hover:text-white">Funzionalità</a>
            <a href="#sicurezza" className="transition-colors hover:text-white">Sicurezza</a>
            <a href="#come-funziona" className="transition-colors hover:text-white">Come funziona</a>
          </nav>
          <Link href="/login" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-xs font-bold uppercase tracking-[0.12em] text-primary transition-all hover:-translate-y-0.5 hover:bg-secondary sm:px-5">
            Accedi <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="grain relative overflow-hidden bg-primary-deep text-white">
        <div className="dot-grid-dark pointer-events-none absolute inset-0 opacity-35" aria-hidden />
        <div className="site-container relative z-10 grid gap-12 py-14 md:grid-cols-[1.35fr_0.65fr_0.8fr] md:py-18">
          <div>
            <Link href="/" className="text-2xl font-bold tracking-[-0.04em] text-white">MO<span className="text-secondary">NIVIA</span><span className="ml-2 align-top text-[9px] uppercase tracking-[0.3em] text-white/40">Banca</span></Link>
            <p className="mt-5 max-w-md text-sm leading-7 text-white/58">Una piattaforma chiara, sicura e sempre disponibile per monitorare il tuo capitale e gestire le operazioni quotidiane.</p>
            <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.22em] text-secondary">Monivia S.r.l. · OAM A23741</p>
          </div>
          <nav aria-label="Link rapidi">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Esplora</p>
            <ul className="mt-4 space-y-3 text-sm text-white/70"><li><a href="#funzionalita" className="transition-colors hover:text-white">Funzionalità</a></li><li><a href="#sicurezza" className="transition-colors hover:text-white">Sicurezza</a></li><li><a href="#come-funziona" className="transition-colors hover:text-white">Come funziona</a></li><li><Link href="/login" className="transition-colors hover:text-white">Area personale</Link></li></ul>
          </nav>
          <div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Assistenza</p><ul className="mt-4 space-y-3 text-sm text-white/70"><li>contatto@monivia.it</li><li>Via Savona, 15 — Milano</li><li>Risposta in 48 ore lavorative</li></ul></div>
        </div>
        <div className="relative z-10 border-t border-white/10"><div className="site-container flex flex-col gap-2 py-5 text-[10px] uppercase tracking-[0.15em] text-white/35 sm:flex-row sm:items-center sm:justify-between"><span>© 2026 Monivia S.r.l. · P.IVA 10984760583</span><span>Operazioni bancarie soggette ad approvazione</span></div></div>
      </footer>
    </>
  );
}
