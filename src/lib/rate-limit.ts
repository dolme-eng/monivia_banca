import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { prisma } from './prisma';

export type RateLimitDenialReason = 'RATE_LIMITED' | 'STORE_UNAVAILABLE';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  reason?: RateLimitDenialReason;
}

export interface RateLimitOptions {
  /**
   * When true (default), a rate-limit store outage DENIES the request.
   * Auth and money endpoints must stay fail-closed.
   * Pass { failClosed: false } only for read-only endpoints where
   * availability matters more than throttling.
   */
  failClosed?: boolean;
  /**
   * When false, inspect the bucket without consuming anything. Login uses this
   * before password verification, then consumes exactly one attempt only after
   * an authentication failure. Every other endpoint keeps the default true.
   */
  consume?: boolean;
}

/**
 * Supabase's pooler drops connections sporadically (cold starts, slot limits).
 * One short retry absorbs transient failures so a hiccup doesn't lock a user
 * out; persistent failures still fall through to the caller's fail-closed path.
 */
async function withStoreRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 150 + Math.random() * 150));
      }
    }
  }
  throw lastError;
}

export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  opts: RateLimitOptions = {}
): Promise<RateLimitResult> {
  const { failClosed = true, consume = true } = opts;
  const now = Date.now();
  const resetAt = new Date(now + windowMs);
  const unavailable: RateLimitResult = {
    allowed: false,
    remaining: 0,
    // An outage is not a 15-minute penalty. Ask the client to retry shortly,
    // while keeping the sensitive operation closed.
    resetAt: now + Math.min(windowMs, 60_000),
    reason: 'STORE_UNAVAILABLE',
  };

  try {
    const outcome: RateLimitResult = await withStoreRetry(() => (prisma as any).$transaction(async (tx: any) => {
      const rows: any[] = await tx.$queryRawUnsafe(
        `SELECT count, "resetAt" FROM "RateLimitEntry" WHERE key = $1 LIMIT 1 FOR UPDATE`,
        key
      );

      if (!rows || rows.length === 0) {
        if (!consume) {
          return { allowed: true, remaining: maxRequests, resetAt: resetAt.getTime() };
        }
        await tx.$executeRawUnsafe(
          `INSERT INTO "RateLimitEntry" (id, key, count, "resetAt") VALUES (gen_random_uuid()::text, $1, 1, to_timestamp($2 / 1000.0))`,
          key,
          resetAt.getTime()
        );
        return { allowed: true, remaining: maxRequests - 1, resetAt: resetAt.getTime() };
      }

      const entry = rows[0];
      const entryResetMs = new Date(entry.resetAt).getTime();

      if (now >= entryResetMs) {
        if (!consume) {
          return { allowed: true, remaining: maxRequests, resetAt: resetAt.getTime() };
        }
        await tx.$executeRawUnsafe(
          `UPDATE "RateLimitEntry" SET count = 1, "resetAt" = to_timestamp($1 / 1000.0) WHERE key = $2`,
          resetAt.getTime(),
          key
        );
        return { allowed: true, remaining: maxRequests - 1, resetAt: resetAt.getTime() };
      }

      const currentCount = Number(entry.count);

      // Login pre-flight: a full bucket rejects the request, but inspecting it
      // must never extend or increment the punishment.
      if (!consume) {
        if (currentCount >= maxRequests) {
          return {
            allowed: false,
            remaining: 0,
            resetAt: entryResetMs,
            reason: 'RATE_LIMITED' as const,
          };
        }
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - currentCount),
          resetAt: entryResetMs,
        };
      }

      const newCount = currentCount + 1;
      await tx.$executeRawUnsafe(`UPDATE "RateLimitEntry" SET count = $1 WHERE key = $2`, newCount, key);

      if (newCount > maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          resetAt: entryResetMs,
          reason: 'RATE_LIMITED' as const,
        };
      }

      return { allowed: true, remaining: maxRequests - newCount, resetAt: entryResetMs };
    }));

    // Probabilistic lazy cleanup (~1% of calls): no scheduler invokes the SQL
    // cleanup function, so expired rows are purged inline.
    if (Math.random() < 0.01) {
      try {
        await (prisma as any).$executeRawUnsafe(`DELETE FROM "RateLimitEntry" WHERE "resetAt" < NOW()`);
      } catch {
        console.error('[RATE-LIMIT] lazy cleanup failed');
      }
    }
    return outcome;
  } catch (error) {
    // Never log the key: it may embed userId/IP. Error names are enough for
    // operational correlation and cannot contain connection strings.
    console.error('[RATE-LIMIT] store unavailable', error instanceof Error ? error.name : 'UnknownError');
    if (failClosed) return unavailable;
    return { allowed: true, remaining: maxRequests, resetAt: resetAt.getTime() };
  }
}

/** Best-effort reset after credentials have been proven. */
export async function clearRateLimit(key: string): Promise<boolean> {
  try {
    await (prisma as any).$executeRawUnsafe(`DELETE FROM "RateLimitEntry" WHERE key = $1`, key);
    return true;
  } catch {
    console.error('[RATE-LIMIT] reset failed');
    return false;
  }
}

function loginKeyPrefix(email: string): string {
  // A deterministic hash lets recovery flows clear every IP bucket for the
  // account without storing the email in this operational table. The hex digest
  // also makes the LIKE prefix safe from wildcard injection.
  const digest = createHash('sha256').update(email.trim().toLowerCase(), 'utf8').digest('hex');
  return `login:${digest}`;
}

export function getLoginRateLimitKey(email: string, ip: string): string {
  return `${loginKeyPrefix(email)}:${ip}`;
}

/** Clears every IP bucket after a password reset or an admin unlock. */
export async function clearLoginRateLimits(email: string): Promise<boolean> {
  try {
    await (prisma as any).$executeRawUnsafe(
      `DELETE FROM "RateLimitEntry" WHERE key LIKE $1`,
      `${loginKeyPrefix(email)}:%`
    );
    return true;
  } catch {
    console.error('[RATE-LIMIT] account reset failed');
    return false;
  }
}

export function getClientIp(req: Request): string {
  // Only platform-rewritten headers are trustworthy for selecting a bucket.
  const vercelIp = req.headers.get('x-vercel-forwarded-for');
  if (vercelIp && vercelIp.trim()) return firstAddress(vercelIp);

  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) return firstAddress(cfIp);

  // Vercel appends the real client IP: the RIGHTMOST entry is the trustworthy
  // one; everything to its left may be client-supplied.
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }

  // A missing header collapses to one shared bucket instead of dodging limits.
  return 'unknown';
}

function firstAddress(value: string): string {
  const first = value.split(',')[0]?.trim();
  return first || 'unknown';
}

/**
 * 429 means a real bucket was exhausted. A store outage is 503 instead: it must
 * never be presented to a user as "too many attempts".
 */
export function rateLimitedResponse(rl: RateLimitResult, message = 'Troppe richieste') {
  const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
  const unavailable = rl.reason === 'STORE_UNAVAILABLE';
  return NextResponse.json({
    success: false,
    error: unavailable
      ? 'Servizio temporaneamente non disponibile. Riprova tra qualche istante.'
      : message,
    code: unavailable ? 'SERVICE_UNAVAILABLE' : 'RATE_LIMITED',
  }, {
    status: unavailable ? 503 : 429,
    headers: { 'Retry-After': String(retryAfter) },
  });
}
