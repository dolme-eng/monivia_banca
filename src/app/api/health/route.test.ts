// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRawUnsafe: h.query } }));

const { GET } = await import('./route');

describe('GET /api/health', () => {
  it('reports 200 only when the database answers', async () => {
    h.query.mockResolvedValueOnce([{ '?column?': 1 }]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
  });

  it('reports 503 without leaking internal database errors', async () => {
    h.query.mockRejectedValueOnce(new Error('secret connection string'));
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe('unavailable');
    expect(JSON.stringify(body)).not.toContain('secret connection string');
  });
});
