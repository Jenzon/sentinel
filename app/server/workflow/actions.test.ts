import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateDispositionScenario,
  canTransitionAction,
  isCommittedAction,
  normalizeActionRanking,
} from './actions.ts';

describe('action state transitions', () => {
  it('requires a proposal before approval', () => {
    assert.equal(canTransitionAction('proposed', 'approved'), true);
    assert.equal(canTransitionAction('proposed', 'executed'), false);
    assert.equal(canTransitionAction('approved', 'executed'), true);
    assert.equal(canTransitionAction('executed', 'proposed'), false);
  });

  it('only treats approved or executed decisions as committed', () => {
    assert.equal(isCommittedAction('proposed'), false);
    assert.equal(isCommittedAction('overridden'), false);
    assert.equal(isCommittedAction('approved'), true);
    assert.equal(isCommittedAction('executed'), true);
  });
});

describe('calculateDispositionScenario', () => {
  it('scales recovery and delay cost without recalling the model', () => {
    assert.deepEqual(
      calculateDispositionScenario(
        {
          disposition: 'hold_for_verification',
          holdHours: 48,
          costUsd: 500,
          predictedRecoveryUsd: 2500,
          predictedNetValueUsd: 2000,
        },
        0.5,
      ),
      {
      disposition: 'hold_for_verification',
      scale: 0.5,
      holdHours: 24,
      costUsd: 250,
      predictedRecoveryUsd: 1250,
      predictedNetValueUsd: 1000,
      },
    );
  });
});

describe('normalizeActionRanking', () => {
  it('normalizes managed Synced Table JSON field names', () => {
    assert.deepEqual(
      normalizeActionRanking([
        {
          disposition: 'refer_to_investigation',
          hold_hours: 72,
          cost_usd: 300,
          predicted_recovery_usd: 4200,
          predicted_net_value_usd: 3900,
        },
      ]),
      [
        {
          disposition: 'refer_to_investigation',
          holdHours: 72,
          costUsd: 300,
          predictedRecoveryUsd: 4200,
          predictedNetValueUsd: 3900,
        },
      ],
    );
  });
});
