import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Lightweight liveness check for the dependency that gates authentication.
 * It deliberately has no rate limiter: during an outage it must be able to say
 * "unavailable" instead of depending on the same failing table.
 */
export async function GET() {
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    return NextResponse.json(
      { status: 'ok' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    console.error('[HEALTH] database unavailable');
    return NextResponse.json(
      { status: 'unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
