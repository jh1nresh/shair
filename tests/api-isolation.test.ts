import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as overviewGet } from '@/app/api/dashboard/overview/route';
import { POST as payoutsPost } from '@/app/api/payouts/route';
import { GET as payoutsExportGet } from '@/app/api/payouts/export/route';
import { GET as portalGet } from '@/app/api/portal/[code]/route';
import { GET as programsGet, POST as programsPost } from '@/app/api/programs/route';
import { PATCH as programPatch } from '@/app/api/programs/[id]/route';
import { POST as trackClickPost } from '@/app/api/track/click/route';
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  createPartnerSessionToken,
  PARTNER_COOKIE_NAME,
} from '@/lib/auth';
import { initTestDb } from '@/lib/db';

describe('API routes & strict Admin / Partner authentication isolation', () => {
  beforeEach(() => {
    initTestDb(true);
  });

  it('rejects unauthenticated access to protected admin and partner endpoints with 401', async () => {
    const resOverview = await overviewGet(
      new NextRequest('http://localhost:3104/api/dashboard/overview')
    );
    expect(resOverview.status).toBe(401);

    const resPrograms = await programsGet(
      new NextRequest('http://localhost:3104/api/programs')
    );
    expect(resPrograms.status).toBe(401);

    const resPortal = await portalGet(
      new NextRequest('http://localhost:3104/api/portal/sarah'),
      { params: Promise.resolve({ code: 'sarah' }) }
    );
    expect(resPortal.status).toBe(401);
  });

  it('enforces strict partner isolation: Partner A can view own portal, gets 403 on Partner B & all admin mutations', async () => {
    const sarahToken = createPartnerSessionToken({
      id: 'aff_sarah',
      code: 'sarah',
      email: 'sarah@buildwithsarah.dev',
    });

    // Partner A -> Partner A's portal: 200 OK
    const ownPortalRes = await portalGet(
      new NextRequest('http://localhost:3104/api/portal/sarah', {
        headers: { cookie: `${PARTNER_COOKIE_NAME}=${sarahToken}` },
      }),
      { params: Promise.resolve({ code: 'sarah' }) }
    );
    expect(ownPortalRes.status).toBe(200);
    const ownData = await ownPortalRes.json();
    expect(ownData.affiliate.code).toBe('sarah');
    expect(ownData.metrics.paidCents).toBe(29700);

    // Partner A -> Partner B's portal (via cookie): 403 Forbidden
    const otherPortalCookieRes = await portalGet(
      new NextRequest('http://localhost:3104/api/portal/marcus', {
        headers: { cookie: `${PARTNER_COOKIE_NAME}=${sarahToken}` },
      }),
      { params: Promise.resolve({ code: 'marcus' }) }
    );
    expect(otherPortalCookieRes.status).toBe(403);

    // Partner A -> Partner B's portal (via Bearer token): 403 Forbidden
    const otherPortalBearerRes = await portalGet(
      new NextRequest('http://localhost:3104/api/portal/marcus', {
        headers: { authorization: `Bearer ${sarahToken}` },
      }),
      { params: Promise.resolve({ code: 'marcus' }) }
    );
    expect(otherPortalBearerRes.status).toBe(403);

    // Partner A attempting to create a campaign -> 403 Forbidden
    const createProgRes = await programsPost(
      new NextRequest('http://localhost:3104/api/programs', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${PARTNER_COOKIE_NAME}=${sarahToken}`,
        },
        body: JSON.stringify({
          name: 'Hacked 99% Program',
          productUrl: 'https://evil.test',
          commissionPercent: 99,
        }),
      })
    );
    expect(createProgRes.status).toBe(403);

    // Partner A attempting to mutate existing campaign -> 403 Forbidden
    const patchProgRes = await programPatch(
      new NextRequest('http://localhost:3104/api/programs/prog_pulseflow', {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${sarahToken}`,
        },
        body: JSON.stringify({ commissionPercent: 95 }),
      }),
      { params: Promise.resolve({ id: 'prog_pulseflow' }) }
    );
    expect(patchProgRes.status).toBe(403);

    // Partner A attempting to trigger payout batch or view founder overview -> 403 Forbidden
    const payoutRes = await payoutsPost(
      new NextRequest('http://localhost:3104/api/payouts', {
        method: 'POST',
        headers: { cookie: `${PARTNER_COOKIE_NAME}=${sarahToken}` },
        body: JSON.stringify({}),
      })
    );
    expect(payoutRes.status).toBe(403);

    const overviewRes = await overviewGet(
      new NextRequest('http://localhost:3104/api/dashboard/overview', {
        headers: { cookie: `${PARTNER_COOKIE_NAME}=${sarahToken}` },
      })
    );
    expect(overviewRes.status).toBe(403);
  });

  it('allows authenticated founder admin to manage programs, settle payout batches, export CSV, and track clicks safely', async () => {
    const adminToken = createAdminSessionToken();

    // Create a new program
    const createRes = await programsPost(
      new NextRequest('http://localhost:3104/api/programs', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${ADMIN_COOKIE_NAME}=${adminToken}`,
        },
        body: JSON.stringify({
          name: 'SaaS Growth Partners',
          slug: 'saas-growth',
          productUrl: 'https://saasgrowth.io',
          commissionType: 'percentage',
          commissionPercent: 25,
          recurringMonths: 12,
          cookieWindowDays: 90,
          minPayoutDollars: 50,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.program.commission_bps).toBe(2500);

    // Export Due CSV
    const csvRes = await payoutsExportGet(
      new NextRequest('http://localhost:3104/api/payouts/export?mode=due', {
        headers: { cookie: `${ADMIN_COOKIE_NAME}=${adminToken}` },
      })
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain('sarah');
    expect(csvText).toContain('marcus');

    // Mark eligible payouts paid atomically
    const payRes = await payoutsPost(
      new NextRequest('http://localhost:3104/api/payouts', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${ADMIN_COOKIE_NAME}=${adminToken}`,
        },
        body: JSON.stringify({ referenceNote: 'TEST-BATCH-01' }),
      })
    );
    expect(payRes.status).toBe(201);
    const payJson = await payRes.json();
    expect(payJson.payouts.length).toBeGreaterThanOrEqual(2);

    // Track click: reject XSS payload, accept clean code
    const badClick = await trackClickPost(
      new NextRequest('http://localhost:3104/api/track/click', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: '<script>alert(1)</script>' }),
      })
    );
    expect(badClick.status).toBe(400);

    const goodClick = await trackClickPost(
      new NextRequest('http://localhost:3104/api/track/click', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: 'sarah',
          program: 'pulseflow',
          landingUrl: 'https://pulseflow.app/?via=sarah',
        }),
      })
    );
    expect(goodClick.status).toBe(201);
    const clickJson = await goodClick.json();
    expect(clickJson.attributed).toBe(true);
    expect(clickJson.cookieWindowDays).toBe(60);
  });
});
