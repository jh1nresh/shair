import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getEnterpriseCapabilities, getLicenseTier } from '@ee/index';

const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      out.push(full);
    }
  }
  return out;
}

describe('Repository & instruction invariants (mechanically enforced)', () => {
  it('enforces root-anchored .gitignore and zero tracked secrets or database files', () => {
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    const lines = gitignore.split(/\r?\n/).map((l) => l.trim());

    for (const required of [
      '/node_modules/',
      '/.next/',
      '/data/',
      '*.db',
      '*.sqlite',
      '.env*',
      '!.env.example',
    ]) {
      expect(lines).toContain(required);
    }

    const tracked = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean);

    const badEnv = tracked.filter((f) => /(^|\/)\.env/.test(f) && !f.endsWith('.env.example'));
    const badDb = tracked.filter((f) => /\.(db|db-wal|db-shm|sqlite|sqlite-wal|sqlite-shm)$/i.test(f));

    expect(badEnv).toEqual([]);
    expect(badDb).toEqual([]);
  });

  it('ships complete verbatim AGPL-3.0 LICENSE', () => {
    const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
    expect(license.length).toBeGreaterThan(30_000);
    expect(license).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
    expect(license).toContain('Version 3, 19 November 2007');
  });

  it('guarantees Vercel /tmp SQLite safety, Node 22 engine pin, and standalone config', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      engines?: { node?: string };
    };
    expect(pkg.engines?.node).toBe('22.x');

    const nextConfig = fs.readFileSync(path.join(ROOT, 'next.config.ts'), 'utf8');
    expect(nextConfig).toContain("serverExternalPackages: ['better-sqlite3']");
    expect(nextConfig).toContain("process.env.VERCEL ? undefined : 'standalone'");
    expect(nextConfig).toContain('poweredByHeader: false');

    const dbSrc = fs.readFileSync(path.join(ROOT, 'src/lib/db.ts'), 'utf8');
    expect(dbSrc).toContain('process.env.VERCEL');
    expect(dbSrc).toContain("'/tmp'");
  });

  it('enforces clean Open-Core ee/ boundary', () => {
    const origKey = process.env.SHAIR_LICENSE_KEY;
    try {
      delete process.env.SHAIR_LICENSE_KEY;
      expect(getLicenseTier()).toBe('community');
      const caps = getEnterpriseCapabilities();
      expect(caps.tier).toBe('community');
      expect(caps.removePoweredByBadge).toBe(false);
      expect(caps.customPortalDomain).toBeNull();
      expect(caps.automatedStripeConnectPayouts).toBe(false);
      expect(caps.automatedWisePayouts).toBe(false);
      expect(caps.multiProgramRbac).toBe(false);
    } finally {
      if (origKey !== undefined) process.env.SHAIR_LICENSE_KEY = origKey;
    }

    // src/ must only reference ee via @ee/index (no relative traversal or enterprise hooks coupling)
    const srcFiles = walkFiles(path.join(ROOT, 'src'), ['.ts', '.tsx']);
    for (const file of srcFiles) {
      const text = fs.readFileSync(file, 'utf8');
      expect(text).not.toMatch(/from\s+['"]\.\.\/.*ee\//);
      expect(text).not.toContain('@ee/enterprise-hooks');
    }

    // ee/ must never import from src/
    const eeFiles = walkFiles(path.join(ROOT, 'ee'), ['.ts', '.tsx']);
    for (const file of eeFiles) {
      const text = fs.readFileSync(file, 'utf8');
      expect(text).not.toMatch(/from\s+['"]@\/|from\s+['"]\.\.\/src/);
    }
  });

  it('maintains PostgreSQL schema table parity with SQLite engine', () => {
    const pgSchema = fs.readFileSync(path.join(ROOT, 'db/schema.postgres.sql'), 'utf8');
    const coreTables = [
      'programs',
      'affiliates',
      'clicks',
      'referrals',
      'payouts',
      'commissions',
      'webhook_events',
      'fraud_events',
      'api_keys',
    ];
    for (const tbl of coreTables) {
      expect(pgSchema).toContain(`CREATE TABLE IF NOT EXISTS ${tbl}`);
    }
  });

  it('guards against UI unslop regressions and enforces /polish craft rules across src/', () => {
    expect(fs.existsSync(path.join(ROOT, 'DESIGN.md'))).toBe(true);

    const srcFiles = walkFiles(path.join(ROOT, 'src'), ['.ts', '.tsx', '.css']);
    for (const file of srcFiles) {
      const text = fs.readFileSync(file, 'utf8');
      expect(text, `Found transition-all in ${path.relative(ROOT, file)}`).not.toContain('transition-all');
      expect(text, `Found banned font Inter/Roboto in ${path.relative(ROOT, file)}`).not.toMatch(
        /import\s*\{[^}]*\b(Inter|Roboto)\b[^}]*\}\s*from\s*['"]next\/font\/google['"]/
      );
      expect(text, `Found raw min-h-screen (use min-h-dvh) in ${path.relative(ROOT, file)}`).not.toContain(
        'min-h-screen'
      );
    }

    const css = fs.readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('cubic-bezier(0.22, 1, 0.36, 1)');
    expect(css).toContain('@media (hover: hover)');
    expect(css).toContain('touch-action: manipulation');
    expect(css).toContain('-webkit-tap-highlight-color: transparent');
    expect(css).toContain('font-size: 16px');

    const layout = fs.readFileSync(path.join(ROOT, 'src/app/layout.tsx'), 'utf8');
    expect(layout).toContain("viewportFit: 'cover'");
    expect(layout).toContain('min-h-dvh');

    const dashboard = fs.readFileSync(path.join(ROOT, 'src/components/DashboardClient.tsx'), 'utf8');
    expect(dashboard).toContain('safe-area-inset-bottom');
  });
});
