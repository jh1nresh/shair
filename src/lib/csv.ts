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

/**
 * Generates Wise / PayPal / Stripe Connect compatible payout CSV with formula-injection protection.
 */
export function buildPayoutsCsv(rows: PayoutCsvRow[]): string {
  const headers = [
    'payout_id',
    'affiliate_code',
    'recipient_name',
    'recipient_email',
    'payout_method',
    'payout_destination',
    'amount',
    'currency',
    'commissions_included',
    'status',
    'reference',
    'paid_at',
  ];

  const lines = [headers.join(',')];
  for (const row of rows) {
    const amountDecimal = (row.amountCents / 100).toFixed(2);
    lines.push(
      [
        escapeCsvCell(row.payoutId),
        escapeCsvCell(row.affiliateCode),
        escapeCsvCell(row.affiliateName),
        escapeCsvCell(row.affiliateEmail),
        escapeCsvCell(row.payoutMethod),
        escapeCsvCell(row.payoutDetails),
        escapeCsvCell(amountDecimal),
        escapeCsvCell(row.currency.toUpperCase()),
        escapeCsvCell(row.commissionCount),
        escapeCsvCell(row.status),
        escapeCsvCell(row.referenceNote),
        escapeCsvCell(row.paidAt),
      ].join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}
