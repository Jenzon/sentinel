import type { ActionOption } from '../db/schema.js';

export type WorkflowActionStatus =
  | 'proposed'
  | 'approved'
  | 'executed'
  | 'overridden';

const transitions: Record<
  WorkflowActionStatus,
  readonly WorkflowActionStatus[]
> = {
  proposed: ['approved', 'overridden'],
  approved: ['executed', 'overridden'],
  executed: [],
  overridden: [],
};

export function canTransitionAction(
  current: WorkflowActionStatus,
  target: WorkflowActionStatus,
): boolean {
  return transitions[current].includes(target);
}

export function isCommittedAction(status: WorkflowActionStatus): boolean {
  return status === 'approved' || status === 'executed';
}

export function calculateDispositionScenario(
  option: ActionOption,
  scale: number,
) {
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error('Scenario scale must be greater than zero.');
  }

  const rounded = (value: number) => Math.round(value * scale * 100) / 100;
  return {
    disposition: option.disposition,
    scale,
    holdHours: rounded(option.holdHours),
    costUsd: rounded(option.costUsd),
    predictedRecoveryUsd: rounded(option.predictedRecoveryUsd),
    predictedNetValueUsd: rounded(option.predictedNetValueUsd),
  };
}

export function normalizeActionRanking(value: unknown): ActionOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const row = raw as Record<string, unknown>;
    const disposition = row.disposition;
    if (
      disposition !== 'release' &&
      disposition !== 'hold_for_verification' &&
      disposition !== 'refer_to_investigation'
    ) {
      return [];
    }
    const number = (camel: string, snake: string) =>
      Number(row[camel] ?? row[snake] ?? 0);
    return [
      {
        disposition,
        holdHours: number('holdHours', 'hold_hours'),
        costUsd: number('costUsd', 'cost_usd'),
        predictedRecoveryUsd: number(
          'predictedRecoveryUsd',
          'predicted_recovery_usd',
        ),
        predictedNetValueUsd: number(
          'predictedNetValueUsd',
          'predicted_net_value_usd',
        ),
      },
    ];
  });
}
