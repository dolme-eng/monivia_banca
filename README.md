# Monivia Banque

Dashboard interno per la gestione dei conti, transazioni e approvazioni di Monivia.

## Stack

- Next.js 16 (App Router, Turbopack)
- TypeScript strict
- Prisma 7 + PostgreSQL (Supabase)
- NextAuth v5 (JWT custom con jose)
- Tailwind CSS v4
- Zod (validation)

## Interface

- Homepage éditoriale immersive avec aperçu de compte animé et parcours responsive.
- Images WebP et polices Inter, Sora et Instrument Serif auto-hébergées dans le projet.
- Animations d'apparition désactivées lorsque `prefers-reduced-motion` est actif.
- Shells utilisateur et administrateur harmonisés avec le nouveau design system.

## Struttura

```
src/
├── app/
│   ├── (public)/          # Pagina pubblica (header + footer)
│   ├── (auth)/            # Login
│   ├── (dashboard)/       # Shell utente
│   │   └── dashboard/     # Conto, carte, pagamenti, prelievo, impostazioni
│   ├── admin/             # Shell admin
│   │   ├── dashboard/     # Statistiche
│   │   ├── provision/     # Creazione conto
│   │   ├── approvals/     # Approvazione transazioni
│   │   ├── timeline/      # Storico
│   │   └── prelievo/[id]/ # Dettaglio transazione
│   └── api/               # Route API
├── components/            # DashboardShell, AdminDashboardShell, ConfirmModal
├── lib/                   # api-auth, auth, csrf, rate-limit, email-notify, prisma
```

## Setup

```bash
npm install
cp .env.example .env
# Compila le variabili d'ambiente in .env
npx prisma generate
npx prisma db seed    # Crea admin@monivia.it
npm run dev
```

## Variabili d'ambiente

| Variabile | Obbligatoria | Descrizione |
|-----------|:---:|-------------|
| `DATABASE_URL` | Sì | PostgreSQL pooler (Supabase) |
| `DIRECT_URL` | Sì | PostgreSQL direct connection |
| `AUTH_SECRET` | Sì | Secret per JWT (genera: `openssl rand -base64 32`) |
| `CSRF_SECRET` | Sì | Secret per token CSRF |
| `NEXT_PUBLIC_BASE_URL` | Sì | URL base (es. `https://monivia-banca.vercel.app`) |
| `ADMIN_EMAIL` | No | Email admin per seed (default: `admin@monivia.it`) |
| `ADMIN_PASSWORD` | No | Password admin per seed |
| `SMTP_HOST` | No | Host SMTP (default: `smtp.hostinger.com`) |
| `SMTP_PORT` | No | Porta SMTP (default: `465`) |
| `SMTP_USER` | No | Utente SMTP |
| `SMTP_PASS` | No | Password SMTP |

## Comandi

```bash
npm run dev           # Sviluppo locale
npm run build         # Build di produzione
npm run start         # Avvia server di produzione
npm run lint          # ESLint
npm run test          # Vitest (113 test)
npm run db:seed       # Seed database con admin
```

## Autenticazione

- Login via `/api/auth/login` con JWT firmato da `jose` (non NextAuth).
- Access token: 15 minuti; refresh token ruotato: 7 giorni; durata assoluta della sessione: 30 giorni.
- Cookie httpOnly, secure, sameSite: lax; rinnovo tramite `/api/auth/refresh`.
- `src/proxy.ts` verifica il JWT sulle route protette; ogni API verifica anche ruolo e proprietà dei dati.
- Rate limiting distribuito su PostgreSQL: 5 **fallimenti** / 15 minuti per email + IP. Il controllo iniziale non consuma tentativi; una connessione riuscita li azzera.
- Una panne dello store risponde `503 SERVICE_UNAVAILABLE`, mai un falso `429` di troppi tentativi.
- Reset password e sblocco admin azzerano sia il lockout dell'utente sia i bucket di login.
- `GET /api/health` verifica la disponibilità del database senza dipendere dal rate limiter.

## Ruoli

| Ruolo | Accesso |
|-------|---------|
| `USER` | Dashboard, carte, pagamenti, prelievo, impostazioni |
| `ADMIN` | Admin dashboard, provisioning, approvazioni, timeline |

## Sicurezza

- Content-Security-Policy, X-Frame-Options: DENY, HSTS
- CSRF token HMAC-based
- Rate limiting condiviso PostgreSQL con lock di riga e distinzione tra quota e indisponibilità
- Card number mascherati nelle API responses
- hashedPassword escluso dalle risposte admin
- Transazioni atomiche con `prisma.$transaction()`
- Vérification du solde dispo (incluse transazioni pending) prima di approvazione
- Password minimo 8 caratteri

## Testing

```bash
npm run test          # Esegue tutti i test
npx vitest run src/lib/csrf.test.ts    # Test singolo
npm run build         # Build di produzione (su NTFS/Linux; Turbopack richiede junction su Windows)
```

113 test coprono:
- CSRF token e retry client solo su errore CSRF esplicito
- Rate limiting (quota reale, inspection senza consumo, panne 503, IP proxy)
- Login, refresh admin e isolamento delle sessioni
- Provisioning e conferma effettiva dell'invio email
- Health check database sanitizzato
- API auth, email notifiche, IBAN/PAN e ConfirmModal

Per l'incidente Supabase del dicembre 2026 e la procedura di ripristino, vedere `docs/runbooks/auth-database-outage.md`.

## Deploy

 automatico su Vercel al push su `main`.

```bash
git push origin main
```

## Credenziali admin

- Email: `admin@monivia.it`
- Password: definita via `ADMIN_PASSWORD` (env, mai committata).
  Generazione hash: `node gen-hash.cjs "<password>"`
