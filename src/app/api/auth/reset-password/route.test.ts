// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  findToken: vi.fn(),
  updateMany: vi.fn(),
  updateUser: vi.fn(),
  deleteRefresh: vi.fn(),
  transaction: vi.fn(),
  clearLoginRateLimits: vi.fn(),
  hashPassword: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    passwordResetToken: { findUnique: h.findToken },
    $transaction: h.transaction,
  },
}));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: async () => ({ allowed: true, remaining: 9, resetAt: Date.now() + 60000 }),
  clearLoginRateLimits: h.clearLoginRateLimits,
  getClientIp: () => '203.0.113.10',
  rateLimitedResponse: vi.fn(),
}));
vi.mock('@/lib/csrf', () => ({ validateCsrfToken: () => true }));
vi.mock('bcryptjs', () => ({ default: { hash: h.hashPassword } }));

const { POST } = await import('./route');

function request() {
  return new NextRequest('http://localhost/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'valid' },
    body: JSON.stringify({ token: 'valid-reset-token', password: 'Secret123!' }),
  });
}

describe('POST /api/auth/reset-password', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.findToken.mockResolvedValue({
      id: 'reset-1',
      userId: 'user-1',
      expiresAt: new Date(Date.now() + 3600000),
      usedAt: null,
      user: { email: 'client@example.it' },
    });
    h.updateMany.mockResolvedValue({ count: 1 });
    h.updateUser.mockResolvedValue({ id: 'user-1' });
    h.deleteRefresh.mockResolvedValue({ count: 1 });
    h.clearLoginRateLimits.mockResolvedValue(true);
    h.hashPassword.mockResolvedValue('new-hash');
    h.transaction.mockImplementation(async (callback) => callback({
      passwordResetToken: { updateMany: h.updateMany },
      user: { update: h.updateUser },
      refreshToken: { deleteMany: h.deleteRefresh },
    }));
  });

  it('updates atomically and clears every login bucket after recovery', async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(h.transaction).toHaveBeenCalledTimes(1);
    expect(h.clearLoginRateLimits).toHaveBeenCalledWith('client@example.it');
  });

  it('rejects a concurrently consumed token without changing the password', async () => {
    h.updateMany.mockResolvedValue({ count: 0 });

    const response = await POST(request());

    expect(response.status).toBe(400);
    expect(h.updateUser).not.toHaveBeenCalled();
    expect(h.clearLoginRateLimits).not.toHaveBeenCalled();
  });

  it('does not clear login limits when the transaction fails', async () => {
    h.transaction.mockRejectedValue(new Error('database unavailable'));

    const response = await POST(request());

    expect(response.status).toBe(500);
    expect(h.clearLoginRateLimits).not.toHaveBeenCalled();
  });
});
