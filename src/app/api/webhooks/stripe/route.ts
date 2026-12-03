import { NextRequest, NextResponse } from 'next/server';
import { processStripeEvent, type StripeEventPayload } from '@/lib/processor';
import { getStripeWebhookSecret, verifyStripeSignature } from '@/lib/stripe-webhook';

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signatureHeader = request.headers.get('stripe-signature');
  const webhookSecret = getStripeWebhookSecret();

  const verification = verifyStripeSignature({
    rawBody,
    signatureHeader,
    webhookSecret,
  });

  if (!verification.valid) {
    return NextResponse.json(
      {
        error: 'Webhook signature verification failed',
        reason: verification.reason,
      },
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
    return NextResponse.json(
      { error: 'Invalid Stripe event structure: id and type are required' },
      { status: 400 }
    );
  }

  try {
    const result = processStripeEvent(event);
    return NextResponse.json({ received: true, result }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected processing error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
