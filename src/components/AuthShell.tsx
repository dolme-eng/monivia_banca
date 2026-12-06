import Image from 'next/image';
import Link from 'next/link';
import { Landmark, LockKeyhole, ShieldCheck, BadgeCheck } from 'lucide-react';

/**
 * Cadre partagé des écrans d'authentification : panneau de marque
 * (desktop uniquement) + colonne de contenu centrée.
 */
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* ===== Panneau de marque (desktop) ===== */}
      <aside className="relative hidden overflow-hidden bg-primary-deep lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-14">
        <Image
          src="/assets/hero_architecture.webp"
          alt=""
          fill
          priority
          sizes="50vw"
          className="object-cover object-center opacity-45"
        />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-primary-deep/85 via-primary-deep/35 to-primary-deep/90" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-primary-deep via-transparent to-primary-deep/40" />
        <div aria-hidden className="aurora aurora-cyan -left-24 top-1/4 h-[420px] w-[420px] opacity-50" />

        <Link href="/" className="relative z-10 inline-flex w-fit items-end gap-1.5" aria-label="Monivia Banca — home">
          <span className="font-display text-2xl font-bold tracking-[-0.04em] text-white">MO<span className="text-secondary">NIVIA</span></span>
          <span className="mb-0.5 text-[10px] font-bold uppercase tracking-[0.3em] text-white/45">Banca</span>
        </Link>

        <div className="relative z-10 max-w-lg">
          <p className="badge-dark mb-6 inline-flex">
            <span className="inline-flex h-2 w-2 animate-pulse-soft rounded-full bg-secondary" aria-hidden />
            Area riservata
          </p>
          <h2 className="font-display text-5xl font-bold leading-[1.04] tracking-[-0.03em] text-white xl:text-6xl">
            Il tuo capitale.<br />
            <span className="font-serif font-normal italic text-secondary">In movimento.</span>
          </h2>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-white/65">
            Saldo, movimenti, carte e prelievi in un unico spazio sicuro. Ogni operazione è verificata, ogni movimento è tracciato.
          </p>

          <ul className="mt-10 space-y-4 text-sm text-white/75">
            <li className="flex items-center gap-3">
              <ShieldCheck size={18} className="shrink-0 text-secondary" aria-hidden />
              Autenticazione a due fattori e sessioni cifrate
            </li>
            <li className="flex items-center gap-3">
              <LockKeyhole size={18} className="shrink-0 text-secondary" aria-hidden />
              Ogni operazione approvata e tracciata dal team
            </li>
            <li className="flex items-center gap-3">
              <BadgeCheck size={18} className="shrink-0 text-secondary" aria-hidden />
              Intermediario OAM n. A23741 — fondi sotto tutela
            </li>
          </ul>
        </div>

        <div className="relative z-10 flex items-center gap-3 text-[11px] uppercase tracking-[0.2em] text-white/40">
          <Landmark size={14} aria-hidden />
          Monivia S.r.l. · P.IVA 10984760583 · OAM A23741
        </div>
      </aside>

      {/* ===== Colonne formulaire ===== */}
      <main className="relative z-10 flex min-h-screen w-full flex-col items-center justify-center bg-white px-6 py-12 md:px-12">
        {children}
      </main>
    </div>
  );
}
