import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/auth';
import { generateId, getDb, hashApiKey, stmt } from '@/lib/db';
import { sanitizeDisplayText } from '@/lib/sanitize';

export async function GET(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  return NextResponse.json({
    apiKeys: stmt(
      getDb(),
      'SELECT id, name, key_prefix, scope, last_used_at, created_at FROM api_keys ORDER BY created_at DESC'
    ).all(),
  });
}

export async function POST(request: NextRequest) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const name = sanitizeDisplayText(body.name, 64) || 'Production Server Key';
  const rawKey = `shair_live_${crypto.randomBytes(20).toString('hex')}`;
  const keyPrefix = rawKey.slice(0, 14);
  const id = generateId('key');
  const now = new Date().toISOString();

  stmt(
    getDb(),
    "INSERT INTO api_keys (id, name, key_prefix, key_hash, scope, last_used_at, created_at) VALUES (?, ?, ?, ?, 'admin', NULL, ?)"
  ).run(id, name, keyPrefix, hashApiKey(rawKey), now);

  return NextResponse.json(
    { apiKey: { id, name, key_prefix: keyPrefix, scope: 'admin', created_at: now }, secretKey: rawKey },
    { status: 201 }
  );
}
