// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => {
  const tx = {
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    account: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    transaction: { create: vi.fn() },
    card: { findUnique: vi.fn(), create: vi.fn() },
    inviteToken: { create: vi.fn() },
  };
  return {
    tx,
    transaction: vi.fn(),
    hashPassword: vi.fn(),
    sendAdminInviteNotification: vi.fn(),
    logAudit: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: h.transaction } }));
vi.mock('@/lib/api-auth', () => ({ requireAdmin: async () => ({ session: { userId: 'admin-1' } }) }));
vi.mock('@/lib/origin', () => ({ checkOrigin: () => true }));
vi.mock('@/lib/csrf', () => ({ validateCsrfToken: () => true }));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: async () => ({ allowed: true, remaining: 9, resetAt: Date.now() + 60000 }),
  getClientIp: () => '203.0.113.10',
  rateLimitedResponse: vi.fn(),
}));
vi.mock('@/lib/pan-crypto', () => ({ encryptPan: () => 'encrypted-pan', hashPan: () => 'pan-hash' }));
vi.mock('@/lib/audit', () => ({ logAudit: h.logAudit }));
vi.mock('@/lib/email-notify', () => ({ sendAdminInviteNotification: h.sendAdminInviteNotification }));
vi.mock('bcryptjs', () => ({ default: { hash: h.hashPassword } }));

const { POST } = await import('./route');

function request() {
  return new NextRequest('http://localhost/api/accounts/provision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'valid' },
    body: JSON.stringify({
      email: 'Nuovo.Cliente@example.it',
      nome: 'Mario',
      cognome: 'Rossi',
      amount: 100,
      password: 'Secret123!',
    }),
  });
}

describe('POST /api/accounts/provision', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.transaction.mockImplementation(async (callback) => callback(h.tx));
    h.hashPassword.mockResolvedValue('hashed-password');
    h.sendAdminInviteNotification.mockResolvedValue(true);
    h.logAudit.mockResolvedValue(undefined);
    h.tx.user.findUnique.mockResolvedValue(null);
    h.tx.user.create.mockResolvedValue({ id: 'user-new', email: 'nuovo.cliente@example.it' });
    h.tx.account.findFirst.mockResolvedValue(null);
    h.tx.account.findUnique.mockResolvedValue(null);
    h.tx.account.create.mockResolvedValue({ id: 'account-new' });
    h.tx.account.update.mockResolvedValue({ iban: 'IT60X0542811101000000123456', balance: 100 });
    h.tx.transaction.create.mockResolvedValue({ id: 'tx-new' });
    h.tx.card.findUnique.mockResolvedValue(null);
    h.tx.card.create.mockResolvedValue({ id: 'card-new' });
    h.tx.inviteToken.create.mockResolvedValue({ id: 'invite-new' });
  });

  it('returns the user id required by the send-credentials flow', async () => {
    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.userId).toBe('user-new');
  });
});
