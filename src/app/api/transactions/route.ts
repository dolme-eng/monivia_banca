import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { validateCsrfToken } from '@/lib/csrf';
import { checkRateLimit, getClientIp, rateLimitedResponse } from '@/lib/rate-limit';
import { requireAuth } from '@/lib/api-auth';
import { checkOrigin } from '@/lib/origin';

const IBAN_REGEX = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

/**
 * Cle de controle IBAN (ISO 7064 mod 97-10). La regex ci-dessus ne verifie que
 * la forme : sans ce controle, une faute de frappe qui respecte la forme passe
 * et l'argent part vers un compte qui n'existe pas.
 */
function isValidIbanCheckDigits(iban: string): boolean {
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const value = /[0-9]/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    if (!/^\d+$/.test(value)) return false;
    for (const d of value) remainder = (remainder * 10 + Number(d)) % 97;
  }
  return remainder === 1;
}

const transactionSchema = z.object({
  accountId: z.string().uuid(),
  type: z.enum(['DEBIT', 'TRANSFER_OUT']),
  amount: z.number().positive().max(1000000, 'Importo massimo 1.000.000'),
  description: z.string().min(1).max(255).trim(),
  toIban: z.string().regex(IBAN_REGEX, 'IBAN non valido').optional(),
  idempotencyKey: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  const idempotencyKey = randomUUID();
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  // 1. Origin check
  if (!checkOrigin(req)) {
    return NextResponse.json({ success: false, error: 'Accesso negato' }, { status: 403 });
  }

  // 2. Content-Type validation
  const ct = req.headers.get('content-type');
  if (!ct?.includes('application/json')) {
    return NextResponse.json({ success: false, error: 'Content-Type non valido' }, { status: 415 });
  }

  // 3. CSRF validation
  const csrfToken = req.headers.get('x-csrf-token');
  if (!validateCsrfToken(csrfToken)) {
    return NextResponse.json({ success: false, error: 'Token CSRF non valido' }, { status: 403 });
  }

  // 4. Rate limiting (20 requests per 10 minutes per user+IP)
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`tx:${auth.session.userId}:${ip}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return rateLimitedResponse(rl);
  }

  try {
    const body = await req.json();
    const parsed = transactionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: 'Dati non validi' }, { status: 400 });
    }
    const { accountId, type, amount, description, toIban, idempotencyKey: clientKey } = parsed.data;
    const reference = clientKey || idempotencyKey;

    if (type === 'TRANSFER_OUT' && !toIban) {
      return NextResponse.json({ success: false, error: 'IBAN destinatario obbligatorio per i trasferimenti' }, { status: 400 });
    }

    // Verifie la cle de controle, pas seulement la forme : catches les fautes de
    // frappe avant qu'un virement irreversible parte vers un IBAN inexistant.
    if (toIban && !isValidIbanCheckDigits(toIban)) {
      return NextResponse.json({ success: false, error: 'IBAN destinatario non valido (cifre di controllo non corrette)' }, { status: 400 });
    }

    const account = await prisma.account.findUnique({ where: { id: accountId } });

    if (!account || account.userId !== auth.session.userId) {
      return NextResponse.json({ success: false, error: 'Conto non trovato' }, { status: 404 });
    }

    if (account.status !== 'ACTIVE') {
      return NextResponse.json({ success: false, error: 'Il conto non è attivo. Contatta l\'amministrazione.' }, { status: 403 });
    }

    if (account.blockedAt) {
      return NextResponse.json({ success: false, error: 'I trasferimenti sono bloccati sul tuo conto.' }, { status: 403 });
    }

    // Idempotency check — scoped per account so one client cannot squat another's reference
    const existingTransaction = await prisma.transaction.findFirst({
      where: { reference, accountId },
    });
    if (existingTransaction) {
      return NextResponse.json({ success: true, message: 'Transazione già elaborata' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const [lockedAccount] = await tx.$queryRaw<[{ id: string; balance: unknown }]>`
        SELECT id, balance FROM "Account" WHERE id = ${accountId} FOR UPDATE
      `;
      if (!lockedAccount) {
        return { success: false, error: 'Conto non trovato' };
      }

      const pendingSum = await tx.transaction.aggregate({
        where: { accountId, status: 'PENDING', type: { in: ['DEBIT', 'TRANSFER_OUT'] } },
        _sum: { amount: true },
      });
      // PENDING debits are stored negative — use abs() so they REDUCE available balance
      const pendingTotal = Math.abs(Number(pendingSum._sum.amount ?? 0));
      const availableBalance = Number(lockedAccount.balance) - pendingTotal;

      if (availableBalance < amount) {
        return { success: false, error: 'Fondi insufficienti (transazioni in sospeso incluse)' };
      }

      await tx.transaction.create({
        data: {
          accountId,
          type: type === 'TRANSFER_OUT' ? 'TRANSFER_OUT' : 'DEBIT',
          amount: -(Math.round(amount * 100) / 100),
          description,
          toIban: toIban ?? null,
          status: 'PENDING',
          reference,
        },
      });

      return { success: true };
    });

    if (!result.success) {
      return NextResponse.json({ success: false, error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: 'La tua richiesta è stata inviata ed è in attesa di approvazione amministrativa.',
    });
  } catch (error: any) {
    // `reference` is globally unique while the idempotency check is scoped to
    // the account: a key already used by another account violates the unique
    // constraint (P2002). That is a client-side problem, not a server crash.
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { success: false, error: 'Riferimento già utilizzato: scegli una nuova chiave di idempotenza.' },
        { status: 400 }
      );
    }
    console.error('Transaction request error:', error);
    return NextResponse.json({ success: false, error: 'Errore durante l\'invio della richiesta' }, { status: 500 });
  }
}
