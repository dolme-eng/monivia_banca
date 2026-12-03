import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function loadClient() {
  vi.resetModules();
  return import('./csrf-client');
}

describe('csrfFetch', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not replay a request after a business 403', async () => {
    fetchMock.mockImplementation(async (input) => (
      input === '/api/csrf'
        ? json({ csrfToken: 'token-1' })
        : json({ success: false, error: 'Il tuo conto è congelato.' }, 403)
    ));

    const { csrfFetch } = await loadClient();
    const response = await csrfFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'client@example.it', password: 'secret' }),
    });

    expect(response.status).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await response.json()).toEqual({ success: false, error: 'Il tuo conto è congelato.' });
  });

  it('refreshes and retries once only for an actual CSRF failure', async () => {
    let loginCalls = 0;
    fetchMock.mockImplementation(async (input) => {
      if (input === '/api/csrf') {
        return json({ csrfToken: loginCalls === 0 ? 'expired-token' : 'fresh-token' });
      }
      loginCalls += 1;
      return loginCalls === 1
        ? json({ success: false, error: 'Token CSRF non valido' }, 403)
        : json({ success: true });
    });

    const { csrfFetch } = await loadClient();
    const response = await csrfFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'client@example.it', password: 'secret' }),
    });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const retryHeaders = fetchMock.mock.calls[3][1].headers;
    expect(retryHeaders['X-CSRF-Token']).toBe('fresh-token');
  });

  it('rejects a CSRF response that has no usable token', async () => {
    fetchMock.mockImplementation(async () => json({ unexpected: true }));

    const { csrfFetch } = await loadClient();
    await expect(csrfFetch('/api/auth/login', { method: 'POST', body: '{}' }))
      .rejects.toThrow(/CSRF/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
