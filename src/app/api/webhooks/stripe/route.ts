import { NextRequest, NextResponse } from 'next/server';
import { processStripeEvent, type StripeEventPayload } from '@/lib/processor';
import { getStripeWebhookSecret, verifyStripeSignature } from '@/lib/stripe-webhook';

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const verification = verifyStripeSignature({
    rawBody,
    signatureHeader: request.headers.get('stripe-signature'),
    webhookSecret: getStripeWebhookSecret(),
  });

  if (!verification.valid) {
    return NextResponse.json(
      { error: 'Webhook signature verification failed', reason: verification.reason },
      { status: 400 }
    );
  }

  let event: StripeEventPayload;
  try {
    event = JSON.parse(rawBody) as StripeEventPayload;
  } catch {
    return NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 });
  }

  if (!event || typeof event.id !== 'string' || typeof event.type !== 'string') {
    return NextResponse.json({ error: 'Invalid Stripe event structure: id and type are required' }, { status: 400 });
  }

  try {
    return NextResponse.json({ received: true, result: processStripeEvent(event) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unexpected processing error' },
      { status: 500 }
    );
  }
}
