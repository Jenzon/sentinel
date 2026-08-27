import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPaymentDocument,
  reciprocalRankFusion,
} from './hybrid.ts';

describe('buildPaymentDocument', () => {
  it('builds searchable operational text with the payment identity and signals', () => {
    const text = buildPaymentDocument({
      paymentId: 'PAY-0000214',
      program: 'Child Care',
      state: 'CA',
      riskLevel: 'high',
      signals: 'duplicate_identity, cross_agency_fraud_flag',
      paymentAmountUsd: 18000,
      improperPaymentExposureUsd: 14000,
      projectedRecoveryUsd: 2100,
    });

    assert.match(text, /PAY-0000214/);
    assert.match(text, /Child Care/);
    assert.match(text, /duplicate_identity/);
    assert.match(text, /\$14,000/);
  });
});

describe('reciprocalRankFusion', () => {
  it('combines keyword and semantic rankings without duplicate payments', () => {
    const result = reciprocalRankFusion(
      [
        { paymentId: 'PAY-A', rank: 1 },
        { paymentId: 'PAY-B', rank: 2 },
      ],
      [
        { paymentId: 'PAY-B', rank: 1 },
        { paymentId: 'PAY-C', rank: 2 },
      ],
      3,
    );

    assert.deepEqual(result.map((row) => row.paymentId), [
      'PAY-B',
      'PAY-A',
      'PAY-C',
    ]);
    assert.deepEqual(result[0]?.matchedBy, ['keyword', 'semantic']);
  });
});
