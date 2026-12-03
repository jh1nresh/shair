import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { generateId, getDb, hashApiKey } from '@/lib/db';
import { sanitizeDisplayText } from '@/lib/sanitize';

export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const db = getDb();
  const keys = db
    .prepare(
      'SELECT id, name, key_prefix, scope, last_used_at, created_at FROM api_keys ORDER BY created_at DESC'
    )
    .all();
  return NextResponse.json({ apiKeys: keys });
}

export async function POST(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const name = sanitizeDisplayText(body.name, 64) || 'Production Server Key';
  const rawKey = `shair_live_${crypto.randomBytes(20).toString('hex')}`;
  const keyPrefix = rawKey.slice(0, 14);
  const keyHash = hashApiKey(rawKey);
  const id = generateId('key');
  const now = new Date().toISOString();

  const db = getDb();
  db.prepare(
    `INSERT INTO api_keys (id, name, key_prefix, key_hash, scope, last_used_at, created_at)
     VALUES (?, ?, ?, ?, 'admin', NULL, ?)`
  ).run(id, name, keyPrefix, keyHash, now);

  return NextResponse.json(
    {
      apiKey: {
        id,
        name,
        key_prefix: keyPrefix,
        scope: 'admin',
        created_at: now,
      },
      secretKey: rawKey,
    },
    { status: 201 }
  );
}
