// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => ({
  findUser: vi.fn(),
  sendClientWelcomeEmail: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: h.findUser } } }));
vi.mock('@/lib/api-auth', () => ({ requireAdmin: async () => ({ session: { userId: 'admin-1' } }) }));
vi.mock('@/lib/origin', () => ({ checkOrigin: () => true }));
vi.mock('@/lib/csrf', () => ({ validateCsrfToken: () => true }));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: async () => ({ allowed: true, remaining: 19, resetAt: Date.now() + 60000 }),
  getClientIp: () => '203.0.113.10',
  rateLimitedResponse: vi.fn(),
}));
vi.mock('@/lib/email-notify', () => ({ sendClientWelcomeEmail: h.sendClientWelcomeEmail }));

const { POST } = await import('./route');

function request() {
  return new NextRequest('http://localhost/api/admin/send-credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'valid' },
    body: JSON.stringify({
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'client@example.it',
      nome: 'Mario',
      cognome: 'Rossi',
      iban: 'IT60X0542811101000000123456',
      cardLast4: '3456',
      inviteUrl: 'https://banca.monivia.it/invite/token',
    }),
  });
}

describe('POST /api/admin/send-credentials', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.findUser.mockResolvedValue({ id: '11111111-1111-4111-8111-111111111111', email: 'client@example.it' });
  });

  it('reports success after confirmed delivery', async () => {
    h.sendClientWelcomeEmail.mockResolvedValue(true);
    const response = await POST(request());
    expect(response.status).toBe(200);
  });

  it('returns 502 instead of a false success when delivery failed', async () => {
    h.sendClientWelcomeEmail.mockResolvedValue(false);
    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/email/i);
  });
});
