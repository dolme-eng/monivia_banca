'use client';

import { useState, useCallback, useMemo } from 'react';
import { CheckCircle2, AlertCircle, Eye, EyeOff, Search, CreditCard, Banknote, User, Copy, ExternalLink, Mail, Loader2 } from 'lucide-react';
import { csrfFetch } from '@/lib/csrf-client';
import ConfirmModal from '@/components/ConfirmModal';

interface FoundAccount {
  id: string;
  iban: string;
  balance: number;
  currency: string;
  status: string;
  createdAt: string;
  user: { id: string; email: string; nome: string; cognome: string };
  cards: { number: string; holder: string }[];
}

interface TopupResult {
  account: { balance: number };
}

interface CreateResult {
  success: boolean;
  userId: string;
  isNew: boolean;
  inviteUrl?: string;
  account: { iban: string; balance: number; email?: string };
  card?: { number: string; holder: string };
}

export default function ProvisionPage() {
  // Le raccourci « Nuovo Provisioning » de la barre laterale pointe vers
  // ?tab=create : sans cela il debarrait sur l'onglet « Cerca Conto » alors
  // qu'il promet un nouveau compte.
  const [tab, setTab] = useState<'search' | 'create'>(
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'create'
      ? 'create'
      : 'search'
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FoundAccount[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchDone, setSearchDone] = useState(false);

  const [selectedAccount, setSelectedAccount] = useState<FoundAccount | null>(null);
  const [topupAmount, setTopupAmount] = useState('');
  const [topupLoading, setTopupLoading] = useState(false);
  const [topupResult, setTopupResult] = useState<TopupResult | null>(null);
  const [topupError, setTopupError] = useState<string | null>(null);
  const [topupConfirmOpen, setTopupConfirmOpen] = useState(false);

  const [formData, setFormData] = useState({ email: '', nome: '', cognome: '', amount: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [createResult, setCreateResult] = useState<CreateResult | null>(null);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createConfirmOpen, setCreateConfirmOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [submittedData, setSubmittedData] = useState<{ email: string; nome: string; cognome: string } | null>(null);
  const [emailSending, setEmailSending] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  const passwordChecks = useMemo(() => {
    const p = formData.password;
    return [
      { label: 'Almeno 8 caratteri', ok: p.length >= 8 },
      { label: 'Una lettera maiuscola', ok: /[A-Z]/.test(p) },
      { label: 'Una lettera minuscola', ok: /[a-z]/.test(p) },
      { label: 'Un numero', ok: /[0-9]/.test(p) },
      { label: 'Un carattere speciale', ok: /[^A-Za-z0-9]/.test(p) },
    ];
  }, [formData.password]);

  const doSearch = useCallback(async () => {
    if (searchQuery.trim().length < 2) return;
    setSearchLoading(true);
    setSearchDone(false);
    try {
      const res = await fetch(`/api/admin/accounts?q=${encodeURIComponent(searchQuery.trim())}`);
      const data = await res.json();
      setSearchResults(data.accounts || []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
      setSearchDone(true);
    }
  }, [searchQuery]);

  const executeTopup = async () => {
    if (!selectedAccount || !topupAmount) return;
    setTopupLoading(true);
    setTopupError(null);
    setTopupResult(null);
    setTopupConfirmOpen(false);
    try {
      const res = await csrfFetch('/api/admin/accounts/topup', {
        method: 'POST',
        body: JSON.stringify({ accountId: selectedAccount.id, amount: Number(topupAmount) }),
      });
      const data = await res.json();
      if (data.success) {
        setTopupResult(data);
        setSearchResults((prev) =>
          prev.map((a) =>
            a.id === selectedAccount.id
              ? { ...a, balance: data.account.balance }
              : a
          )
        );
        setSelectedAccount({ ...selectedAccount, balance: data.account.balance });
      } else {
        setTopupError(data.error || "Errore durante l'accredito");
      }
    } catch {
      setTopupError('Errore di connessione. Riprova più tardi.');
    } finally {
      setTopupLoading(false);
    }
  };

  const executeCreate = async () => {
    setCreateLoading(true);
    setCreateError(null);
    setCreateResult(null);
    setCreateConfirmOpen(false);
    setSubmittedData(null);
    try {
      const res = await csrfFetch('/api/accounts/provision', {
        method: 'POST',
        body: JSON.stringify({ ...formData, amount: Number(formData.amount) }),
      });
      const data = await res.json();
      if (data.success) {
        setCreateResult(data);
        setSubmittedData({ email: formData.email, nome: formData.nome, cognome: formData.cognome });
        setFormData({ email: '', nome: '', cognome: '', amount: '', password: '' });
      } else {
        setCreateError(data.error || 'Errore durante il provisioning');
      }
    } catch {
      setCreateError('Errore di connessione. Riprova più tardi.');
    } finally {
      setCreateLoading(false);
    }
  };

  const copyToClipboard = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(field);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(field);
      setTimeout(() => setCopied(null), 2000);
    }
  };

  const sendEmailToClient = async () => {
    if (!createResult || !submittedData) return;
    setEmailSending(true);
    setEmailSent(false);
    setEmailError(null);
    try {
      const res = await csrfFetch('/api/admin/send-credentials', {
        method: 'POST',
        body: JSON.stringify({
          userId: createResult.userId || '',
          email: submittedData.email,
          nome: submittedData.nome,
          cognome: submittedData.cognome,
          iban: createResult.account?.iban || '',
          cardLast4: createResult.card?.number?.slice(-4) || '',
          inviteUrl: createResult.inviteUrl || '',
        }),
      });
      const data = await res.json();
      if (data.success) {
        setEmailSent(true);
      } else {
        setEmailError(data.error || "Impossibile inviare l'email. Riprova.");
      }
    } catch {
      setEmailError("Errore di connessione durante l'invio. Riprova.");
    } finally {
      setEmailSending(false);
    }
  };

  return (
    <div>
      <div className="mx-auto mb-8 max-w-5xl text-left">
        <h1 className="section-heading">Gestione <span className="text-gradient-cyan">Prestiti</span></h1>
        <p className="section-copy mt-3">
          Cerca un conto esistente per accreditare un nuovo prestito, oppure crea un nuovo conto.
        </p>
      </div>

      <div className="mx-auto max-w-5xl">
        {/* Tabs */}
        <div className="mb-8 flex gap-2">
          <button
            onClick={() => setTab('search')}
            className={`flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-black transition-all ${
              tab === 'search'
                ? 'bg-primary text-white shadow-lg'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Search size={16} />
            Cerca Conto
          </button>
          <button
            onClick={() => setTab('create')}
            className={`flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-black transition-all ${
              tab === 'create'
                ? 'bg-primary text-white shadow-lg'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <CreditCard size={16} />
            Nuovo Conto
          </button>
        </div>

        {/* ── TAB: Search + Top-up ── */}
        {tab === 'search' && (
          <div className="space-y-6">
            {/* Search bar */}
            <div className="surface-card p-6">
              <h2 className="mb-4 font-black text-primary text-lg">Cerca un cliente</h2>
              <p className="mb-4 text-sm text-slate-600">
                Cerca per email, nome, cognome o IBAN.
              </p>
              <div className="flex gap-3">
                <input
                  type="text"
                  className="field-shell flex-1"
                  placeholder="es. mario.rossi@email.it"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && doSearch()}
                />
                <button
                  onClick={doSearch}
                  disabled={searchLoading || searchQuery.trim().length < 2}
                  className="btn-primary px-6"
                >
                  {searchLoading ? 'Ricerca...' : 'Cerca'}
                </button>
              </div>
            </div>

            {/* Results */}
            {searchDone && (
              <div className="surface-card p-6">
                {searchResults.length === 0 ? (
                  <div className="text-center py-8">
                    <User size={32} className="text-slate-300 mx-auto mb-3" />
                    <p className="text-sm text-slate-600">Nessun conto trovato per &ldquo;{searchQuery}&rdquo;</p>
                    <p className="text-xs text-slate-600 mt-1">Prova con un&apos;altra ricerca o crea un nuovo conto.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600">{searchResults.length} conto{searchResults.length !== 1 ? 'i' : ''} trovato{searchResults.length !== 1 ? 'i' : ''}</p>
                    {searchResults.map((account) => (
                      <div
                        key={account.id}
                        className={`rounded-xl border p-4 transition-all cursor-pointer ${
                          selectedAccount?.id === account.id
                            ? 'border-secondary bg-secondary/5 shadow-md'
                            : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedAccount(selectedAccount?.id === account.id ? null : account);
                            setTopupAmount('');
                            setTopupResult(null);
                            setTopupError(null);
                          }
                        }}
                        onClick={() => {
                          setSelectedAccount(selectedAccount?.id === account.id ? null : account);
                          setTopupAmount('');
                          setTopupResult(null);
                          setTopupError(null);
                        }}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-black text-primary shrink-0">
                              {account.user.nome[0]}{account.user.cognome[0]}
                            </div>
                            <div>
                              <p className="text-sm font-black text-primary">
                                {account.user.nome} {account.user.cognome}
                              </p>
                              <p className="text-xs text-slate-600">{account.user.email}</p>
                            </div>
                          </div>
                          <div className="text-right sm:text-right">
                            <p className="text-lg font-black text-primary">
                              {account.balance.toLocaleString('it-IT')} €
                            </p>
                            <p className="text-[11px] font-mono text-slate-600">{account.iban}</p>
                          </div>
                        </div>

                        {/* Expanded: top-up form */}
                        {selectedAccount?.id === account.id && (
                          <div className="mt-4 pt-4 border-t border-slate-100">
                            <div className="space-y-3">
                              {account.cards.length > 0 && (
                                <div className="flex items-center gap-2 text-xs text-slate-600">
                                  <CreditCard size={12} />
                                  Carta: {account.cards[0].number}
                                </div>
                              )}
                              {topupResult && (
                                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex items-center gap-2" role="status">
                                  <CheckCircle2 size={14} />
                                  {Number(topupAmount).toLocaleString('it-IT')} € accreditati. Nuovo saldo: {topupResult.account.balance.toLocaleString('it-IT')} €
                                </div>
                              )}
                              {topupError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center gap-2" role="alert">
                                  <AlertCircle size={14} />
                                  {topupError}
                                </div>
                              )}
                              <div className="flex gap-3 items-end">
                                <div className="flex-1">
                                  <label htmlFor="topup-amount" className="mb-1 block text-[11px] font-black uppercase tracking-widest text-slate-600">
                                    Importo da accreditare (€)
                                  </label>
                                  <input
                                    id="topup-amount"
                                    name="topup-amount"
                                    inputMode="decimal"
                                    type="number"
                                    min={1}
                                    className="field-shell text-lg font-black"
                                    placeholder="0"
                                    value={topupAmount}
                                    onChange={(e) => { setTopupAmount(e.target.value); setTopupResult(null); setTopupError(null); }}
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                </div>
                                <button
                                  onClick={(e) => { e.stopPropagation(); setTopupConfirmOpen(true); }}
                                  disabled={topupLoading || !topupAmount || Number(topupAmount) <= 0}
                                  className="btn-primary px-6 py-3 text-sm whitespace-nowrap"
                                >
                                  <Banknote size={14} className="inline mr-1" />
                                  {topupLoading ? 'Accredito...' : 'Accredita'}
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Create new account ── */}
        {tab === 'create' && (
          <form
            onSubmit={(e) => { e.preventDefault(); setCreateConfirmOpen(true); }}
            className="space-y-6"
          >
            <div className="surface-card p-6 sm:p-8">
              <div className="mb-6">
                <h2 className="text-xl font-black text-primary">Informazioni del cliente</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Inserisci i dati ricevuti via email o WhatsApp.
                </p>
              </div>

              {createError && (
                <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center gap-2" role="alert">
                  <AlertCircle size={16} />
                  {createError}
                </div>
              )}

              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="prov-nome" className="mb-2 block ml-1 text-[11px] font-black uppercase tracking-widest text-slate-600">Nome *</label>
                    <input id="prov-nome" name="nome" autoComplete="given-name" type="text" required className="field-shell" value={formData.nome} onChange={(e) => setFormData({ ...formData, nome: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="prov-cognome" className="mb-2 block ml-1 text-[11px] font-black uppercase tracking-widest text-slate-600">Cognome *</label>
                    <input id="prov-cognome" name="cognome" autoComplete="family-name" type="text" required className="field-shell" value={formData.cognome} onChange={(e) => setFormData({ ...formData, cognome: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label htmlFor="prov-email" className="mb-2 block ml-1 text-[11px] font-black uppercase tracking-widest text-slate-600">Email del richiedente *</label>
                  <input id="prov-email" name="email" autoComplete="email" type="email" required className="field-shell" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="prov-password" className="mb-2 block ml-1 text-[11px] font-black uppercase tracking-widest text-slate-600">Password per l&apos;accesso *</label>
                  <div className="relative">
                    <input
                      id="prov-password"
                      name="password"
                      autoComplete="new-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      className="field-shell pr-10"
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      placeholder="Minimo 8 caratteri"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:text-slate-600"
                      aria-label={showPassword ? 'Nascondi password' : 'Mostra password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {formData.password.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                      {passwordChecks.map((c) => (
                        <span key={c.label} className={`text-[11px] font-semibold ${c.ok ? 'text-emerald-700' : 'text-red-600'}`}>
                          {c.ok ? '✓' : '○'} {c.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="prov-amount" className="mb-2 block ml-1 text-[11px] font-black uppercase tracking-widest text-slate-600">Importo del prestito approvato (€) *</label>
                  <input id="prov-amount" name="amount" inputMode="decimal" type="number" required min={1} className="field-shell text-2xl font-black" value={formData.amount} onChange={(e) => setFormData({ ...formData, amount: e.target.value })} />
                </div>
              </div>

              <div className="mt-8 border-t border-slate-100 pt-6">
                <button type="submit" disabled={createLoading} className="btn-primary w-full sm:w-auto px-8">
                  {createLoading ? 'Elaborazione in corso...' : 'Crea il conto e accredita'}
                </button>
              </div>
            </div>

            {/* Success card */}
            {createResult && createResult.success && (
              <div className="surface-card p-6" role="status">
                <div className="mb-4 flex items-center gap-2">
                  <CheckCircle2 size={20} className="text-emerald-500" />
                  <h2 className="font-black text-primary text-lg">
                    {createResult.isNew ? 'Conto creato e accreditato' : 'Conto accreditato'}
                  </h2>
                </div>
                <div className="space-y-3">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-600">Email</p>
                    <div className="mt-1 flex items-center gap-2">
                      <p className="text-sm font-bold text-primary">{submittedData?.email || createResult.account?.email}</p>
                      <button
                        onClick={() => copyToClipboard(submittedData?.email || createResult.account?.email || '', 'email')}
                        className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 transition-colors"
                        aria-label="Copia email"
                      >
                        {copied === 'email' ? <CheckCircle2 size={12} className="text-emerald-500" /> : <Copy size={12} className="text-slate-600" />}
                      </button>
                    </div>
                  </div>
                  {/* L'API non restituisce mai la password: la mostra qui sarebbe un falso.
                      Il cliente la riceve dall'admin tramite canale separato. */}
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-600">Password</p>
                    <p className="mt-1 text-sm font-bold text-primary">Impostata dall&apos;admin, comunicata al cliente separatamente</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-600">IBAN</p>
                    <div className="mt-1 flex items-center gap-2">
                      <p className="font-mono text-sm font-bold text-primary">{createResult.account.iban}</p>
                      <button
                        onClick={() => copyToClipboard(createResult.account.iban, 'iban')}
                        className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 transition-colors"
                        aria-label="Copia IBAN"
                      >
                        {copied === 'iban' ? <CheckCircle2 size={12} className="text-emerald-500" /> : <Copy size={12} className="text-slate-600" />}
                      </button>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-600">Saldo attuale</p>
                    <p className="mt-1 text-lg font-black text-primary">{Number(createResult.account.balance).toLocaleString('it-IT')} €</p>
                  </div>
                  {createResult.card && (
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-[11px] font-black uppercase tracking-widest text-slate-600">Carta bancaria</p>
                      <div className="mt-1 flex items-center gap-2">
                        <p className="font-mono text-sm font-bold text-primary">{createResult.card.number}</p>
                        <button
                          onClick={() => copyToClipboard(createResult.card!.number, 'card')}
                          className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 transition-colors"
                          aria-label="Copia numero carta"
                        >
                          {copied === 'card' ? <CheckCircle2 size={12} className="text-emerald-500" /> : <Copy size={12} className="text-slate-600" />}
                        </button>
                      </div>
                      <p className="text-xs text-slate-600">{createResult.card.holder}</p>
                    </div>
                  )}
                </div>

                {/* Invite Link */}
                {createResult.inviteUrl && (
                  <div className="mt-4 rounded-lg bg-secondary/5 border border-secondary/20 p-4">
                    <p className="text-[11px] font-black uppercase tracking-widest text-secondary-text mb-2">Link di invito (scade tra 24 ore)</p>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-primary truncate">
                        {createResult.inviteUrl}
                      </div>
                      <button
                        onClick={() => copyToClipboard(createResult.inviteUrl!, 'invite')}
                        className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-secondary/30 hover:bg-secondary/10 transition-colors"
                        aria-label="Copia link invito"
                      >
                        {copied === 'invite' ? <CheckCircle2 size={14} className="text-emerald-500" /> : <Copy size={14} className="text-secondary-text" />}
                      </button>
                      <a
                        href={createResult.inviteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-secondary/30 hover:bg-secondary/10 transition-colors"
                        aria-label="Apri link invito"
                      >
                        <ExternalLink size={14} className="text-secondary-text" />
                      </a>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-600">
                      Inoltra questa email al cliente con credenziali e link, oppure copia tutto qui sotto.
                    </p>
                  </div>
                )}

                <div className="mt-4 flex flex-col sm:flex-row gap-2">
                  <button
                    onClick={sendEmailToClient}
                    disabled={emailSending || emailSent}
                    className={`flex items-center justify-center gap-2 px-5 py-3 text-sm font-black rounded-xl transition-colors min-h-[44px] ${
                      emailSent
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-secondary/10 text-secondary-text border border-secondary/30 hover:bg-secondary/20'
                    }`}
                  >
                    {emailSending ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : emailSent ? (
                      <CheckCircle2 size={14} />
                    ) : (
                      <Mail size={14} />
                    )}
                    {emailSent ? 'Inviata' : 'Invia email'}
                  </button>
                  <button
                    onClick={() => {
                      const lines = [
                        `Email: ${submittedData?.email || createResult.account?.email}`,
                        createResult.inviteUrl ? `Link di invito: ${createResult.inviteUrl}` : '',
                        `Accedi a: ${window.location.origin}/login`,
                      ].filter(Boolean);
                      copyToClipboard(lines.join('\n'), 'all');
                    }}
                    className="flex-1 btn-primary px-6 py-3 text-sm flex items-center justify-center gap-2"
                  >
                    {copied === 'all' ? <CheckCircle2 size={14} /> : <Copy size={14} />}
                    Copia tutto
                  </button>
                  <button
                    onClick={() => { setCreateResult(null); setEmailSent(false); setEmailError(null); }}
                    className="px-6 py-3 text-sm font-black rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors"
                  >
                    Nuovo
                  </button>
                </div>
                {emailError && (
                  <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                    {emailError}
                  </p>
                )}
              </div>
            )}
          </form>
        )}
      </div>

      {/* Confirm modals */}
      <ConfirmModal
        open={topupConfirmOpen}
        title="Confermare l'accredito?"
        message={`Stai per accreditare ${Number(topupAmount || 0).toLocaleString('it-IT')} € sul conto di ${selectedAccount?.user.nome} ${selectedAccount?.user.cognome}.`}
        confirmLabel="Accredita"
        variant="info"
        loading={topupLoading}
        onConfirm={executeTopup}
        onCancel={() => setTopupConfirmOpen(false)}
      />
      <ConfirmModal
        open={createConfirmOpen}
        title="Confermare il provisioning?"
        message={`Stai per creare un conto per ${formData.nome} ${formData.cognome} con un accredito di ${Number(formData.amount || 0).toLocaleString('it-IT')} €.`}
        confirmLabel="Conferma"
        variant="info"
        loading={createLoading}
        onConfirm={executeCreate}
        onCancel={() => setCreateConfirmOpen(false)}
      />
    </div>
  );
}
