// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  clearRateLimit: vi.fn(),
  findUser: vi.fn(),
  updateMany: vi.fn(),
  updateUser: vi.fn(),
  findAccount: vi.fn(),
  createRefresh: vi.fn(),
  compare: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: h.findUser,
      updateMany: h.updateMany,
      update: h.updateUser,
    },
    account: { findFirst: h.findAccount },
    refreshToken: { create: h.createRefresh },
  },
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rate-limit')>();
  return {
    ...actual,
    checkRateLimit: h.checkRateLimit,
    clearRateLimit: h.clearRateLimit,
    getClientIp: () => '203.0.113.10',
  };
});

vi.mock('@/lib/csrf', () => ({ validateCsrfToken: () => true }));
vi.mock('bcryptjs', () => ({
  default: {
    compare: h.compare,
    hashSync: () => 'dummy-hash',
  },
}));

process.env.AUTH_SECRET = 'login-route-test-secret-with-enough-entropy';
const { POST } = await import('./route');

function request(email = 'client@example.it', password = 'Secret123!') {
  return new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': 'valid',
      Origin: 'http://localhost',
      Host: 'localhost',
    },
    body: JSON.stringify({ email, password }),
  });
}

const activeUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'client@example.it',
  hashedPassword: 'stored-hash',
  nome: 'Mario',
  cognome: 'Rossi',
  role: 'USER',
  failedAttempts: 0,
  lockedUntil: null,
};

describe('POST /api/auth/login', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.checkRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 5,
      resetAt: Date.now() + 900000,
      reason: null,
    });
    h.clearRateLimit.mockResolvedValue(true);
    h.findUser.mockResolvedValue(activeUser);
    h.compare.mockResolvedValue(true);
    h.updateMany.mockResolvedValue({ count: 1 });
    h.updateUser.mockResolvedValue(activeUser);
    h.findAccount.mockResolvedValue({ status: 'ACTIVE' });
    h.createRefresh.mockResolvedValue({ id: 'refresh-1' });
  });

  it('inspects the bucket on success and clears it without consuming an attempt', async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(h.checkRateLimit).toHaveBeenCalledTimes(1);
    expect(h.checkRateLimit.mock.calls[0][3]).toMatchObject({ consume: false });
    expect(h.clearRateLimit).toHaveBeenCalledTimes(1);
  });

  it('records a wrong password exactly once', async () => {
    h.compare.mockResolvedValue(false);

    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(h.checkRateLimit).toHaveBeenCalledTimes(2);
    expect(h.checkRateLimit.mock.calls[0][3]).toMatchObject({ consume: false });
    expect(h.clearRateLimit).not.toHaveBeenCalled();
  });

  it('returns 503, not a false too-many-attempts error, when the store is down', async () => {
    h.checkRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 30000,
      reason: 'STORE_UNAVAILABLE',
    });

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.code).toBe('SERVICE_UNAVAILABLE');
    expect(body.error).not.toContain('Troppi tentativi');
    expect(h.findUser).not.toHaveBeenCalled();
  });

  it('clears the throttle after valid credentials even if the account is pending', async () => {
    h.findAccount.mockResolvedValue({ status: 'PENDING' });

    const response = await POST(request());

    expect(response.status).toBe(403);
    expect(h.clearRateLimit).toHaveBeenCalledTimes(1);
  });

  it('records unknown-account failures without revealing account existence', async () => {
    h.findUser.mockResolvedValue(null);
    h.compare.mockResolvedValue(false);

    const response = await POST(request('unknown@example.it'));

    expect(response.status).toBe(401);
    expect((await response.json()).error).toBe('Credenziali non valide');
    expect(h.checkRateLimit).toHaveBeenCalledTimes(2);
  });

  it('sets the account lock on the fifth wrong password', async () => {
    h.findUser.mockResolvedValue({ ...activeUser, failedAttempts: 4 });
    h.compare.mockResolvedValue(false);

    const response = await POST(request());

    expect(response.status).toBe(429);
    const updateData = h.updateMany.mock.calls[0][0].data;
    expect(updateData.lockedUntil).toBeInstanceOf(Date);
  });

  it('does not clear the throttle while the account lock is still active', async () => {
    h.findUser.mockResolvedValue({
      ...activeUser,
      failedAttempts: 5,
      lockedUntil: new Date(Date.now() + 60000),
    });

    const response = await POST(request());

    expect(response.status).toBe(429);
    expect(h.clearRateLimit).not.toHaveBeenCalled();
  });

  it('clears an expired account lock after valid credentials', async () => {
    h.findUser.mockResolvedValue({
      ...activeUser,
      failedAttempts: 5,
      lockedUntil: new Date(Date.now() - 60000),
    });

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(h.updateUser).toHaveBeenCalledWith({
      where: { id: activeUser.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
  });

  it('does not report a durable session when refresh-token creation failed', async () => {
    h.createRefresh.mockRejectedValue(new Error('database unavailable'));

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(response.cookies.get('authjs.session-token')).toBeUndefined();
  });
});
