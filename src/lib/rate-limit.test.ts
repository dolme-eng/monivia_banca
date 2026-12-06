import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock prisma before importing the module.
// Implementation uses an interactive transaction with raw SQL.
const mockQueryRawUnsafe = vi.fn();
const mockExecuteRawUnsafe = vi.fn();
const mockTx = {
  $queryRawUnsafe: mockQueryRawUnsafe,
  $executeRawUnsafe: mockExecuteRawUnsafe,
};
const mockTransaction = vi.fn(async (fn: any) => fn(mockTx));

vi.mock('./prisma', () => ({
  prisma: {
    $transaction: (...args: unknown[]) => (mockTransaction as any)(...args),
    $executeRawUnsafe: (...args: unknown[]) => (mockExecuteRawUnsafe as any)(...args),
  },
}));

const {
  checkRateLimit,
  clearRateLimit,
  clearLoginRateLimits,
  getLoginRateLimitKey,
  getClientIp,
  rateLimitedResponse,
} = await import('./rate-limit');

describe('Rate Limiting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows first request when no existing entry', async () => {
    mockQueryRawUnsafe.mockResolvedValue([]);
    mockExecuteRawUnsafe.mockResolvedValue(1);

    const result = await checkRateLimit('key-1', 5, 60000);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
    // INSERT must include a generated id (NOT NULL column)
    expect(mockExecuteRawUnsafe.mock.calls[0][0]).toMatch(/INSERT INTO "RateLimitEntry" \(id, key, count/);
  });

  it('allows request when window has expired', async () => {
    mockQueryRawUnsafe.mockResolvedValue([{ count: 3, resetAt: new Date(Date.now() - 1000) }]);

    const result = await checkRateLimit('key-2', 5, 60000);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
  });

  it('increments count for existing entry within window', async () => {
    mockQueryRawUnsafe.mockResolvedValue([{ count: 2, resetAt: new Date(Date.now() + 60000) }]);

    const result = await checkRateLimit('key-3', 5, 60000);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(2);
    expect(mockExecuteRawUnsafe).toHaveBeenCalled();
  });

  it('blocks when limit exceeded', async () => {
    mockQueryRawUnsafe.mockResolvedValue([{ count: 5, resetAt: new Date(Date.now() + 60000) }]);

    const result = await checkRateLimit('key-4', 5, 60000);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it('returns correct resetAt timestamp', async () => {
    mockQueryRawUnsafe.mockResolvedValue([]);

    const now = Date.now();
    const result = await checkRateLimit('key-5', 5, 10000);
    expect(result.resetAt).toBeGreaterThanOrEqual(now + 10000 - 1000);
    expect(result.resetAt).toBeLessThanOrEqual(now + 10000 + 1000);
  });

  it('DENIES on database error by default (fail-closed)', async () => {
    mockTransaction
      .mockRejectedValueOnce(new Error('DB connection failed'))
      .mockRejectedValueOnce(new Error('DB connection failed'));

    const result = await checkRateLimit('key-6', 5, 60000);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it('recovers when the store fails once then succeeds', async () => {
    mockQueryRawUnsafe.mockResolvedValue([]);
    mockExecuteRawUnsafe.mockResolvedValue(1);
    mockTransaction.mockRejectedValueOnce(new Error('DB connection failed'));

    const result = await checkRateLimit('key-retry', 5, 60000);
    expect(result.allowed).toBe(true);
    expect(mockTransaction).toHaveBeenCalledTimes(2);
  });

  it('allows on database error only with explicit fail-open opt-in', async () => {
    mockTransaction
      .mockRejectedValueOnce(new Error('DB connection failed'))
      .mockRejectedValueOnce(new Error('DB connection failed'));

    const result = await checkRateLimit('key-7', 5, 60000, { failClosed: false });
    expect(result.allowed).toBe(true);
  });

  it('locks the row with SELECT ... FOR UPDATE', async () => {
    mockQueryRawUnsafe.mockResolvedValue([]);

    await checkRateLimit('key-8', 5, 60000);
    expect(mockQueryRawUnsafe.mock.calls[0][0]).toMatch(/FOR UPDATE/);
  });

  it('marks a store outage distinctly from a real rate limit', async () => {
    mockTransaction
      .mockRejectedValueOnce(new Error('DB connection failed'))
      .mockRejectedValueOnce(new Error('DB connection failed'));

    const result = await checkRateLimit('key-outage', 5, 60000);
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('STORE_UNAVAILABLE');
  });

  it('can inspect a bucket without consuming a login attempt', async () => {
    mockQueryRawUnsafe.mockResolvedValue([{ count: 2, resetAt: new Date(Date.now() + 60000) }]);

    const result = await checkRateLimit('key-inspect', 5, 60000, { consume: false });
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(3);
    expect(mockExecuteRawUnsafe).not.toHaveBeenCalled();
  });

  it('inspection blocks at the threshold without incrementing the counter', async () => {
    mockQueryRawUnsafe.mockResolvedValue([{ count: 5, resetAt: new Date(Date.now() + 60000) }]);

    const result = await checkRateLimit('key-inspect-full', 5, 60000, { consume: false });
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('RATE_LIMITED');
    expect(mockExecuteRawUnsafe).not.toHaveBeenCalled();
  });
});

describe('login limit resets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('clears the current IP bucket after valid credentials', async () => {
    mockExecuteRawUnsafe.mockResolvedValue(1);
    await expect(clearRateLimit('login:hash:ip')).resolves.toBe(true);
    expect(mockExecuteRawUnsafe.mock.calls[0][0]).toContain('WHERE key = $1');
    expect(mockExecuteRawUnsafe.mock.calls[0][1]).toBe('login:hash:ip');
  });

  it('reports a reset failure without turning it into a login failure', async () => {
    mockExecuteRawUnsafe.mockRejectedValue(new Error('database unavailable'));
    await expect(clearRateLimit('login:hash:ip')).resolves.toBe(false);
  });

  it('normalizes and hashes the email instead of storing it in the key', () => {
    const lower = getLoginRateLimitKey('client@example.it', 'ip');
    const mixed = getLoginRateLimitKey(' Client@Example.IT ', 'ip');
    expect(mixed).toBe(lower);
    expect(lower).not.toContain('client@example.it');
    expect(lower).toMatch(/^login:[a-f0-9]{64}:ip$/);
  });

  it('clears every IP bucket for an account after password recovery', async () => {
    mockExecuteRawUnsafe.mockResolvedValue(3);
    await expect(clearLoginRateLimits('Client@Example.IT')).resolves.toBe(true);
    const prefix = mockExecuteRawUnsafe.mock.calls[0][1];
    expect(prefix).toMatch(/^login:[a-f0-9]{64}:%$/);
    expect(prefix).not.toContain('Client@Example.IT');
  });

  it('reports an account-wide reset failure', async () => {
    mockExecuteRawUnsafe.mockRejectedValue(new Error('database unavailable'));
    await expect(clearLoginRateLimits('client@example.it')).resolves.toBe(false);
  });
});

describe('rateLimitedResponse', () => {
  it('returns 429 with Retry-After header', () => {
    const res = rateLimitedResponse({ allowed: false, remaining: 0, resetAt: Date.now() + 30000 });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBeTruthy();
  });

  it('returns 503 instead of a misleading 429 when the store is unavailable', async () => {
    const res = rateLimitedResponse({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 30000,
      reason: 'STORE_UNAVAILABLE',
    }, 'Troppi tentativi. Riprova tra 15 minuti.');
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.code).toBe('SERVICE_UNAVAILABLE');
    expect(body.error).not.toContain('Troppi tentativi');
    expect(res.headers.get('Retry-After')).toBeTruthy();
  });
});

describe('getClientIp', () => {
  // A client-settable header must never pick its own rate-limit bucket. This
  // test used to assert the opposite — it encoded the bypass — which is why it
  // failed once getClientIp stopped trusting x-real-ip.
  it('ignores a forged x-real-ip and uses the rightmost XFF entry', () => {
    const req = new Request('http://localhost', {
      headers: { 'x-real-ip': '9.9.9.9', 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
    });
    expect(getClientIp(req)).toBe('5.6.7.8');
  });

  it('does not let a forged x-real-ip override the Vercel header', () => {
    const req = new Request('http://localhost', {
      headers: { 'x-real-ip': '9.9.9.9', 'x-vercel-forwarded-for': '203.0.113.7' },
    });
    expect(getClientIp(req)).toBe('203.0.113.7');
  });

  it('prefers x-vercel-forwarded-for over x-forwarded-for', () => {
    const req = new Request('http://localhost', {
      headers: { 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
    });
    expect(getClientIp(req)).toBe('203.0.113.7');
  });

  it('prefers cf-connecting-ip', () => {
    const req = new Request('http://localhost', {
      headers: { 'cf-connecting-ip': '7.7.7.7', 'x-forwarded-for': '1.2.3.4' },
    });
    expect(getClientIp(req)).toBe('7.7.7.7');
  });

  it('takes the rightmost XFF entry (edge-appended, not attacker-controlled leftmost)', () => {
    const req = new Request('http://localhost', {
      headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
    });
    expect(getClientIp(req)).toBe('5.6.7.8');
  });

  it('trims whitespace from x-forwarded-for', () => {
    const req = new Request('http://localhost', {
      headers: { 'x-forwarded-for': '  10.0.0.1  , 192.168.1.1  ' },
    });
    expect(getClientIp(req)).toBe('192.168.1.1');
  });

  it('returns unknown when no IP headers', () => {
    const req = new Request('http://localhost');
    expect(getClientIp(req)).toBe('unknown');
  });

  it('handles single IP in x-forwarded-for', () => {
    const req = new Request('http://localhost', {
      headers: { 'x-forwarded-for': '8.8.8.8' },
    });
    expect(getClientIp(req)).toBe('8.8.8.8');
  });
});
