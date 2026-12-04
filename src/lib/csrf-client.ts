let cachedToken: string | null = null;
let fetchPromise: Promise<string> | null = null;

async function requestCsrfToken(): Promise<string> {
  const response = await fetch('/api/csrf');
  if (!response.ok) throw new Error(`CSRF token request failed (${response.status})`);

  const data = await response.json();
  if (typeof data?.csrfToken !== 'string' || data.csrfToken.length === 0) {
    throw new Error('CSRF token response is invalid');
  }
  return data.csrfToken;
}

export async function getCsrfToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  if (!fetchPromise) {
    fetchPromise = requestCsrfToken()
      .then((token) => {
        cachedToken = token;
        return token;
      })
      .finally(() => {
        // A rejected request is never cached; the next action can recover.
        fetchPromise = null;
      });
  }
  return fetchPromise;
}

async function isCsrfFailure(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  try {
    const data = await response.clone().json();
    return data?.error === 'Token CSRF non valido';
  } catch {
    return false;
  }
}

export async function csrfFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = await getCsrfToken();
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': token,
      ...options.headers,
    },
  });

  // Retry only an explicit CSRF rejection. Replaying every 403 used to submit
  // login/provisioning twice for frozen accounts, permissions and business rules.
  const stateChanging = options.method && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(options.method.toUpperCase());
  if (stateChanging && await isCsrfFailure(res)) {
    cachedToken = null;
    const newToken = await getCsrfToken();
    return fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': newToken,
        ...options.headers,
      },
    });
  }

  return res;
}
