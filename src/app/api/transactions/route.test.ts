// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  findAccount: vi.fn(),
  findTransaction: vi.fn(),
  transaction: vi.fn(),
  createTx: vi.fn(),
  aggregate: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    account: { findUnique: h.findAccount },
    transaction: { findFirst: h.findTransaction },
    $transaction: h.transaction,
  },
}));

vi.mock('@/lib/api-auth', () => ({
  requireAuth: async () => ({ session: { userId: 'user-1' } }),
}));
vi.mock('@/lib/origin', () => ({ checkOrigin: () => true }));
vi.mock('@/lib/csrf', () => ({ validateCsrfToken: () => true }));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: async () => ({ allowed: true, remaining: 19, resetAt: Date.now() + 60000 }),
  getClientIp: () => '203.0.113.10',
  rateLimitedResponse: vi.fn(),
}));

const { POST } = await import('./route');

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';

function request(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/transactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'valid' },
    body: JSON.stringify(body),
  });
}

function prismaUniqueError() {
  const error = new Error('Unique constraint failed on the fields: (`reference`)');
  (error as Error & { code?: string }).code = 'P2002';
  return error;
}

describe('POST /api/transactions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.findAccount.mockResolvedValue({
      id: ACCOUNT_ID,
      userId: 'user-1',
      status: 'ACTIVE',
      blockedAt: null,
    });
    h.findTransaction.mockResolvedValue(null);
    h.queryRaw.mockResolvedValue([{ id: ACCOUNT_ID, balance: 1000 }]);
    h.aggregate.mockResolvedValue({ _sum: { amount: null } });
    h.createTx.mockResolvedValue({ id: 'tx-1' });
    h.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
      callback({
        $queryRaw: h.queryRaw,
        transaction: { aggregate: h.aggregate, create: h.createTx },
      })
    );
  });

  it('accepts a valid request', async () => {
    const response = await POST(
      request({ accountId: ACCOUNT_ID, type: 'DEBIT', amount: 10, description: 'test' })
    );
    expect(response.status).toBe(200);
  });

  it('answers 400 when the reference is already taken by another account', async () => {
    h.createTx.mockRejectedValue(prismaUniqueError());

    const response = await POST(
      request({
        accountId: ACCOUNT_ID,
        type: 'DEBIT',
        amount: 10,
        description: 'test',
        idempotencyKey: '22222222-2222-4222-8222-222222222222',
      })
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/riferimento|già utilizzat/i);
  });

  it('keeps a 500 for unexpected database failures', async () => {
    h.createTx.mockRejectedValue(new Error('connection reset'));

    const response = await POST(
      request({ accountId: ACCOUNT_ID, type: 'DEBIT', amount: 10, description: 'test' })
    );
    expect(response.status).toBe(500);
  });
});
