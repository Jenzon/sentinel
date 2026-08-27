import { sql } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import type { Disposition } from '../db/queries/cases.js';
import { canTransitionAction } from './actions.js';

export type ActionDraft = {
  paymentId: string;
  signalType: string;
  actionType: Disposition;
  holdDurationHours: number | null;
  draftedRequest: string;
  predictedRecoveryUsd: number;
};

export async function proposeCaseAction(
  db: AppDb,
  actorEmail: string,
  draft: ActionDraft,
): Promise<{ id: string; status: 'proposed' }> {
  return db.transaction(async (tx) => {
    const audit = {
      at: new Date().toISOString(),
      by: actorEmail,
      action: 'proposed',
      notes: `${draft.actionType} proposed for human review.`,
      tool: 'propose_case_action',
    };
    const inserted = await tx.execute(sql`
      INSERT INTO workflow.case_actions (
        payment_id, signal_type, action_type, hold_duration_hours,
        drafted_request, predicted_recovery_usd, status, audit_trail
      ) VALUES (
        ${draft.paymentId}, ${draft.signalType}, ${draft.actionType},
        ${draft.holdDurationHours}, ${draft.draftedRequest},
        ${draft.predictedRecoveryUsd}, 'proposed',
        ${JSON.stringify([audit])}::jsonb
      )
      RETURNING id
    `);
    const id = String((inserted.rows[0] as { id: string }).id);
    await tx.execute(sql`
      INSERT INTO workflow.workflow_events (
        case_action_id, payment_id, event_type, actor_email, details
      ) VALUES (
        ${id}::uuid, ${draft.paymentId}, 'proposed', ${actorEmail},
        ${JSON.stringify(draft)}::jsonb
      )
    `);
    return { id, status: 'proposed' as const };
  });
}

export async function reviseCaseAction(
  db: AppDb,
  actorEmail: string,
  proposalId: string,
  changes: Omit<ActionDraft, 'paymentId' | 'signalType'>,
): Promise<{ id: string; status: 'proposed' }> {
  return db.transaction(async (tx) => {
    const audit = {
      at: new Date().toISOString(),
      by: actorEmail,
      action: 'corrected',
      notes: `${changes.actionType} proposal corrected; approval still required.`,
      tool: 'revise_case_action',
    };
    const revised = await tx.execute(sql`
      UPDATE workflow.case_actions
      SET
        action_type = ${changes.actionType},
        hold_duration_hours = ${changes.holdDurationHours},
        drafted_request = ${changes.draftedRequest},
        predicted_recovery_usd = ${changes.predictedRecoveryUsd},
        audit_trail = audit_trail || ${JSON.stringify([audit])}::jsonb,
        updated_at = now()
      WHERE id = ${proposalId}::uuid AND status = 'proposed'
      RETURNING id, payment_id
    `);
    const row = revised.rows[0] as
      | { id: string; payment_id: string }
      | undefined;
    if (!row) {
      throw new Error('Proposal not found or no longer editable.');
    }
    await tx.execute(sql`
      INSERT INTO workflow.workflow_events (
        case_action_id, payment_id, event_type, actor_email, details
      ) VALUES (
        ${row.id}::uuid, ${row.payment_id}, 'corrected', ${actorEmail},
        ${JSON.stringify(changes)}::jsonb
      )
    `);
    return { id: row.id, status: 'proposed' as const };
  });
}

export async function approveCaseAction(
  db: AppDb,
  actorEmail: string,
  proposalId: string,
): Promise<{
  id: string;
  paymentId: string;
  actionType: Disposition;
  status: 'approved';
}> {
  return db.transaction(async (tx) => {
    const locked = await tx.execute(sql`
      SELECT id, payment_id, action_type, status
      FROM workflow.case_actions
      WHERE id = ${proposalId}::uuid
      FOR UPDATE
    `);
    const proposal = locked.rows[0] as
      | {
          id: string;
          payment_id: string;
          action_type: Disposition;
          status: 'proposed' | 'approved' | 'executed' | 'overridden';
        }
      | undefined;
    if (!proposal) throw new Error('Proposal not found.');
    if (!canTransitionAction(proposal.status, 'approved')) {
      throw new Error(
        `Action ${proposal.id} cannot transition from ${proposal.status} to approved.`,
      );
    }

    const audit = {
      at: new Date().toISOString(),
      by: actorEmail,
      action: 'approved',
      notes: `${proposal.action_type} explicitly approved by reviewer.`,
      tool: 'approve_case_action',
    };
    await tx.execute(sql`
      UPDATE workflow.case_actions
      SET
        status = 'approved',
        approved_by = ${actorEmail},
        reviewed_by_role = 'program_integrity_reviewer',
        audit_trail = audit_trail || ${JSON.stringify([audit])}::jsonb,
        updated_at = now(),
        decided_at = now()
      WHERE id = ${proposal.id}::uuid AND status = 'proposed'
    `);
    await tx.execute(sql`
      INSERT INTO workflow.workflow_events (
        case_action_id, payment_id, event_type, actor_email, details
      ) VALUES (
        ${proposal.id}::uuid, ${proposal.payment_id}, 'approved',
        ${actorEmail},
        jsonb_build_object('action_type', ${proposal.action_type})
      )
    `);
    return {
      id: proposal.id,
      paymentId: proposal.payment_id,
      actionType: proposal.action_type,
      status: 'approved' as const,
    };
  });
}

export async function recordWorkflowEvent(
  db: AppDb,
  event: {
    paymentId?: string | null;
    eventType: 'search' | 'explanation' | 'what_if';
    actorEmail: string;
    details: unknown;
  },
): Promise<void> {
  await db.execute(sql`
    INSERT INTO workflow.workflow_events (
      payment_id, event_type, actor_email, details
    ) VALUES (
      ${event.paymentId ?? null}, ${event.eventType}, ${event.actorEmail},
      ${JSON.stringify(event.details)}::jsonb
    )
  `);
}
