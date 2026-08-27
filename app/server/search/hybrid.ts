export type PaymentDocumentInput = {
  paymentId: string;
  program: string | null;
  state: string | null;
  riskLevel: string | null;
  signals: string | null;
  paymentAmountUsd: number | null;
  improperPaymentExposureUsd: number | null;
  projectedRecoveryUsd: number | null;
};

export type RankedPayment = {
  paymentId: string;
  rank: number;
};

export type FusedPayment = {
  paymentId: string;
  score: number;
  matchedBy: Array<'keyword' | 'semantic'>;
};

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

export function buildPaymentDocument(input: PaymentDocumentInput): string {
  return [
    `Payment ${input.paymentId}.`,
    input.program ? `Program: ${input.program}.` : '',
    input.state ? `State: ${input.state}.` : '',
    input.riskLevel ? `Risk level: ${input.riskLevel}.` : '',
    input.signals ? `Fraud and eligibility signals: ${input.signals}.` : '',
    input.paymentAmountUsd === null
      ? ''
      : `Payment amount: ${usd.format(input.paymentAmountUsd)}.`,
    input.improperPaymentExposureUsd === null
      ? ''
      : `Improper payment exposure: ${usd.format(input.improperPaymentExposureUsd)}.`,
    input.projectedRecoveryUsd === null
      ? ''
      : `Projected recovery if investigated: ${usd.format(input.projectedRecoveryUsd)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function reciprocalRankFusion(
  keyword: RankedPayment[],
  semantic: RankedPayment[],
  limit: number,
  rankConstant = 60,
): FusedPayment[] {
  const scores = new Map<string, FusedPayment>();
  const add = (
    rows: RankedPayment[],
    source: 'keyword' | 'semantic',
  ) => {
    for (const row of rows) {
      const current = scores.get(row.paymentId) ?? {
        paymentId: row.paymentId,
        score: 0,
        matchedBy: [],
      };
      current.score += 1 / (rankConstant + row.rank);
      if (!current.matchedBy.includes(source)) current.matchedBy.push(source);
      scores.set(row.paymentId, current);
    }
  };

  add(keyword, 'keyword');
  add(semantic, 'semantic');

  return [...scores.values()]
    .sort(
      (a, b) =>
        b.score - a.score || a.paymentId.localeCompare(b.paymentId),
    )
    .slice(0, Math.max(0, limit));
}
