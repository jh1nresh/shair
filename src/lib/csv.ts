import { escapeCsvCell } from './sanitize';

export interface PayoutCsvRow {
  payoutId: string;
  affiliateCode: string;
  affiliateName: string;
  affiliateEmail: string;
  payoutMethod: string;
  payoutDetails: string;
  amountCents: number;
  currency: string;
  commissionCount: number;
  status: string;
  referenceNote: string;
  paidAt: string;
}

const HEADERS =
  'payout_id,affiliate_code,recipient_name,recipient_email,payout_method,payout_destination,amount,currency,commissions_included,status,reference,paid_at';

export function buildPayoutsCsv(rows: PayoutCsvRow[]): string {
  const lines = [HEADERS];
  for (const r of rows) {
    lines.push(
      [
        r.payoutId,
        r.affiliateCode,
        r.affiliateName,
        r.affiliateEmail,
        r.payoutMethod,
        r.payoutDetails,
        (r.amountCents / 100).toFixed(2),
        r.currency.toUpperCase(),
        r.commissionCount,
        r.status,
        r.referenceNote,
        r.paidAt,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}
