// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  findToken: vi.fn(),
  findChainStart: vi.fn(),
  findAccount: vi.fn(),
  deleteToken: vi.fn(),
  deleteMany: vi.fn(),
  updateMany: vi.fn(),
  createToken: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    refreshToken: {
      findUnique: h.findToken,
      findFirst: h.findChainStart,
      delete: h.deleteToken,
      deleteMany: h.deleteMany,
      updateMany: h.updateMany,
      create: h.createToken,
    },
    account: { findFirst: h.findAccount },
    $transaction: h.transaction,
  },
}));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: async () => ({ allowed: true, remaining: 19, resetAt: Date.now() + 60000 }),
  getClientIp: () => '203.0.113.10',
  rateLimitedResponse: vi.fn(),
}));
vi.mock('@/lib/csrf', () => ({ validateCsrfToken: () => true }));

process.env.AUTH_SECRET = 'refresh-route-test-secret-with-enough-entropy';
const { POST } = await import('./route');

function request() {
  return new NextRequest('http://localhost/api/auth/refresh', {
    method: 'POST',
    headers: { 'X-CSRF-Token': 'valid', Cookie: 'refresh-token=raw-refresh-token' },
  });
}

function tokenForRole(role: 'ADMIN' | 'USER', createdAt: Date) {
  return {
    id: 'refresh-old',
    userId: 'user-1',
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    consumedAt: null,
    createdAt,
    user: {
      id: 'user-1',
      email: 'user@example.it',
      nome: 'Mario',
      cognome: 'Rossi',
      role,
      lockedUntil: null,
    },
  };
}

describe('POST /api/auth/refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.deleteMany.mockResolvedValue({ count: 0 });
    h.deleteToken.mockResolvedValue({ id: 'refresh-old' });
    h.updateMany.mockResolvedValue({ count: 1 });
    h.createToken.mockResolvedValue({ id: 'refresh-new' });
    h.findChainStart.mockResolvedValue(null);
    h.transaction.mockImplementation(async (callback) => callback({
      refreshToken: { updateMany: h.updateMany, create: h.createToken },
    }));
  });

  it('renews an admin session even though an admin has no bank account', async () => {
    h.findToken.mockResolvedValue(tokenForRole('ADMIN', new Date()));
    h.findAccount.mockResolvedValue(null);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(h.createToken).toHaveBeenCalledTimes(1);
  });

  it('does not shorten this session using an older unrelated session', async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    const twentyNineDaysAgo = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);
    h.findToken.mockResolvedValue(tokenForRole('USER', tenDaysAgo));
    h.findAccount.mockResolvedValue({ status: 'ACTIVE' });
    h.findChainStart.mockResolvedValue({ createdAt: twentyNineDaysAgo });

    const response = await POST(request());

    expect(response.status).toBe(200);
    const createData = h.createToken.mock.calls[0][0].data;
    const validityDays = (createData.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(validityDays).toBeGreaterThan(6.9);
    expect(validityDays).toBeLessThanOrEqual(7.01);
  });
});
