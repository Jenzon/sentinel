/**
 * The case-ops action-taking agent — the DEMO'S DEFINING PIECE, and the
 * WORKSHOP'S main graded surface.
 *
 * Built on `@openai/agents` (OpenAI Agents SDK) pointed at Databricks'
 * Responses API. Tools capture `db` + `userEmail` via closure so every
 * action is attributed to the viewing user (OBO).
 *
 * ════════════════════════════════════════════════════════════════════════
 * WHAT SHIPS WORKING vs WHAT THE TRAINEE BUILDS  (see APP_WORKSHOP.md)
 * ════════════════════════════════════════════════════════════════════════
 * SHIPS WORKING:
 *   - The full agent loop (Responses API wiring, streaming, MLflow spans).
 *   - `ask_data` — the investigation tool. Config-driven MAS-OR-Genie:
 *     uses the MAS endpoint if `masEndpointName` is set, else the Genie
 *     space if `genieSpaceId` is set. This is the trainee's Build-1 choice
 *     (they wire ONE backend); the app registers whichever is configured.
 *
 * TRAINEE BUILDS (stubbed here — they THROW "not implemented" so the app
 * still compiles + boots, and the model knows the tools exist):
 *   - `find_flag`         → Build 2 (Assist): read the live shortfall
 *   - `rank_dispositions`    → Build 2 (Assist): read the ML recommendation
 *   - `execute_case_action`→ Build 3 (Act):   the human-in-the-loop write
 *
 * The three-phase chain (Discover → Draft+confirm → Execute) is described in
 * the instructions below so the model attempts it — but Phases 2/3 depend on
 * the stubbed tools, which is the point: the trainee implements them and the
 * chain lights up. Until then, the model can still investigate via ask_data.
 *
 * KEEP `configureAgentsSdk()` as-is — it handles the Databricks Responses API
 * wiring, the `Connection: close` stale-socket workaround, and the 64-char
 * `input[*].id` strip.
 */
import type { Request } from 'express';
import OpenAI from 'openai';
import {
  Agent,
  run,
  setDefaultOpenAIClient,
  setTracingDisabled,
} from '@openai/agents';
import type { Tool } from '@openai/agents';
import { loggedTool as tool } from './tools/logged-tool.js';
import * as mlflow from 'mlflow-tracing';
import { z } from 'zod';
import { authHeaders } from '../lib/auth.js';
import type { AppDb } from '../db/index.js';
import { getOpenFlag, worstFlag, getPayment, getRecommendation } from '../db/queries/cases.js';
import { calculateDispositionScenario } from '../workflow/actions.js';
import {
  approveCaseAction,
  proposeCaseAction,
  recordWorkflowEvent,
  reviseCaseAction,
} from '../workflow/store.js';
import {
  hybridSearchPayments,
  indexPaymentDocuments,
} from '../search/lakebase.js';
// The data-backend helpers. Both are config-driven and share the same
// DataCallResult shape + ToolProgressEvent stream, so the `ask_data` tool
// below can delegate to EITHER without the UI caring which powers it. This
// preserves the template's MAS-OR-Genie flexibility exactly.
import { callMasEndpoint } from './tools/mas.js';
import { callGenieSpace } from './tools/genie.js';
import { resolveResponsesBaseUrl } from './responses-endpoint.js';
export type { ToolProgressEvent } from './tools/types.js';

/** Captured detail of the last failing call to the model serving endpoint. */
export type ModelErrorDetail = {
  status: number;
  url: string;
  bodyText: string;
  code?: string;
  message?: string;
};

export type AgentContext = {
  db: AppDb;
  userEmail: string;
  req: Request;
  /** MAS serving-endpoint name the `ask_data` tool talks to WHEN SET. Set in
   * `config/app.json` as `masEndpointName` (env `MAS_ENDPOINT_NAME`). Leave
   * empty to use Genie instead. This is the trainee's Build-1 backend choice
   * — the app registers whichever of MAS/Genie is configured. */
  masEndpointName: string;
  /** Genie space id the `ask_data` tool talks to WHEN `masEndpointName` is
   * empty. Set as `genieSpaceId` (env `GENIE_SPACE_ID`). */
  genieSpaceId: string;
  databricksHost: string;
  /** Absolute URL or workspace-relative path ending in `/responses`. */
  responsesBaseUrl: string;
  model: string;
  /** Called by long-running tools to surface progress to the UI. */
  onToolProgress?: (ev: import('./tools/types.js').ToolProgressEvent) => void;
  /** Mutated by the OpenAI fetch shim on any non-2xx. */
  modelError?: { current: ModelErrorDetail | null };
};

// ────────────────────────────────────────────────────────────────────────────
// Adding / editing tools — READ THIS before touching `parameters: z.object(...)`.
//
// The Agents SDK ships every tool's zod schema to the Responses API with
// `strict: true`. Strict mode requires EVERY property in `required`. So use
// `.nullable()`, NOT `.optional()`:
//   ❌  reason: z.string().optional()   // breaks with strict:true (masked 502)
//   ✅  reason: z.string().nullable()   // field required, value may be null
// Every field needs a `.describe(...)`. Keep property names snake_case.
// Use the `loggedTool` wrapper (imported as `tool`), not the raw SDK `tool`.
// ────────────────────────────────────────────────────────────────────────────
function makeTools(ctx: AgentContext): Tool[] {
  // ── ask_data — SHIPS WORKING. Config-driven MAS-OR-Genie. ─────────────────
  // Delegates to the MAS endpoint if one is configured, else the Genie space.
  // Both helpers return {answer, trace_id} and stream progress via
  // ctx.onToolProgress → the Thinking panel. Registered ONLY when a backend
  // is configured (otherwise the tool would 404 confusingly).
  const askData = tool({
    name: 'ask_data',
    description:
      'Investigate the governed lakehouse with a natural-language question — the tool generates SQL / retrieves knowledge and returns a synthesized answer. Use for any "why" / "what happened" / investigative question about store positions, sell-through, shortfalls, or surplus. Prefer ONE narrow, well-formed question over many small ones.',
    parameters: z.object({
      question: z
        .string()
        .describe(
          'A clear, focused English question about the data. Narrow questions finish in 20–40s; broad multi-part questions take longer.',
        ),
    }),
    execute: async ({ question }) =>
      mlflow.withSpan(
        async () =>
          ctx.masEndpointName
            ? callMasEndpoint(ctx, ctx.masEndpointName, question)
            : callGenieSpace(ctx, ctx.genieSpaceId, question),
        {
          name: 'ask_data',
          spanType: mlflow.SpanType.TOOL,
          inputs: { question },
        },
      ),
  });

  // ── find_flag — TRAINEE BUILDS (Build 2 · Assist). STUB. ─────────────
  // TODO — BUILD 2 (trainee): implement this. Read the open flag for a
  // payment (or the worst one) from Lakebase app.open_queue + app.payment_position:
  // the fraud/eligibility signals on it, n_signals, risk_level, and
  // improper-payment exposure. Helper queries are READY in
  // server/db/queries/cases.ts: `getOpenFlag`, `worstFlag`, `getPayment`.
  // See APP_WORKSHOP.md → "Layer 2 — Assist".
  const findShortfall = tool({
    name: 'find_flag',
    description:
      'Read the live flag for a payment (or the worst open flagged payment) from Lakebase: the fraud/eligibility signals on it, the signal count, risk level, and improper-payment exposure. Read-only.',
    parameters: z.object({
      payment_id: z
        .string()
        .nullable()
        .describe('Payment id, e.g. PAY-0000214. Null → return the worst open flagged payment.'),
    }),
    execute: async ({ payment_id }) =>
      mlflow.withSpan(
        async () => {
          const flag = payment_id
            ? await getOpenFlag(ctx.db, payment_id)
            : await worstFlag(ctx.db);
          if (!flag) return { found: false };
          const position = await getPayment(ctx.db, flag.paymentId);
          return {
            found: true,
            payment_id: flag.paymentId,
            n_signals: flag.nSignals,
            signal_list: flag.signalList,
            risk_level: flag.riskLevel,
            improper_payment_exposure_usd: flag.improperPaymentExposureUsd,
            payment_amount_usd: position?.paymentAmountUsd ?? null,
            program: position?.program ?? null,
            state: position?.state ?? null,
            projected_recovery_if_investigated_usd:
              position?.projectedRecoveryIfInvestigatedUsd ?? null,
          };
        },
        {
          name: 'find_flag',
          spanType: mlflow.SpanType.TOOL,
          inputs: { payment_id },
        },
      ),
  });

  // ── rank_dispositions — TRAINEE BUILDS (Build 2 · Assist). STUB. ────────
  // TODO — BUILD 2 (trainee): implement this. Read app.disposition_recommendations
  // for {payment_id} and return the model's recommended_disposition,
  // predicted_recovery_usd, predicted_cost_usd, and the full action_ranking
  // (all three dispositions with predicted recovery $ + net $ + cost). This is the
  // demo's "ML in the loop" moment — the agent quotes the ranked options + the
  // recommended disposition in the draft, and recomputes the what-if
  // arithmetically from action_ranking. Helper query READY: `getRecommendation`
  // in cases.ts. See APP_WORKSHOP.md → "Layer 2 — Assist".
  const rankRecoveryMoves = tool({
    name: 'rank_dispositions',
    description:
      "Read the model's ranked dispositions for a payment from Lakebase app.disposition_recommendations: the recommended disposition, its predicted recovery $ + net value, and the full ranking of all three options (release / hold_for_verification / refer_to_investigation) with each option's hold hours, cost, predicted recovery $ and net $. Read-only. Quote these in the draft; do the what-if (recovery vs. citizen-delay cost) arithmetically from the ranking.",
    parameters: z.object({
      payment_id: z.string().describe('Payment id, e.g. PAY-0000214.'),
    }),
    execute: async ({ payment_id }) =>
      mlflow.withSpan(
        async () => {
          const rec = await getRecommendation(ctx.db, payment_id);
          if (!rec) return { found: false };
          return {
            found: true,
            payment_id: rec.paymentId,
            recommended_disposition: rec.recommendedDisposition,
            recommended_hold_hours: rec.recommendedHoldHours,
            predicted_recovery_usd: rec.predictedRecoveryUsd,
            predicted_cost_usd: rec.predictedCostUsd,
            action_ranking: rec.actionRanking,
          };
        },
        {
          name: 'rank_dispositions',
          spanType: mlflow.SpanType.TOOL,
          inputs: { payment_id },
        },
      ),
  });

  const searchPayments = tool({
    name: 'search_payments',
    description:
      'Search indexed payment context in Lakebase using hybrid BM25 keyword and ANN vector retrieval with reciprocal-rank fusion. Use this before explaining why a payment is risky or drafting a grounded memo.',
    parameters: z.object({
      query: z.string().describe('Natural-language payment investigation query.'),
      limit: z
        .number()
        .int()
        .describe('Number of fused results to return, normally 5.'),
    }),
    execute: async ({ query, limit }) =>
      mlflow.withSpan(
        async () => {
          await indexPaymentDocuments({
            db: ctx.db,
            req: ctx.req,
            databricksHost: ctx.databricksHost,
          });
          const hits = await hybridSearchPayments({
            db: ctx.db,
            req: ctx.req,
            databricksHost: ctx.databricksHost,
            query,
            limit,
          });
          await recordWorkflowEvent(ctx.db, {
            eventType: 'search',
            actorEmail: ctx.userEmail,
            details: {
              query,
              results: hits.map((hit) => ({
                payment_id: hit.paymentId,
                rrf_score: hit.rrfScore,
                keyword_rank: hit.keywordRank,
                semantic_rank: hit.semanticRank,
              })),
            },
          });
          return { query, retrieval: 'lakebase_hybrid_rrf', hits };
        },
        {
          name: 'search_payments',
          spanType: mlflow.SpanType.RETRIEVER,
          inputs: { query, limit },
        },
      ),
  });

  const modelWhatIf = tool({
    name: 'model_disposition_what_if',
    description:
      'Deterministically scale one ranked disposition scenario without recalling the model, and persist the scenario for audit evidence.',
    parameters: z.object({
      payment_id: z.string().describe('Payment id, e.g. PAY-0000214.'),
      action_type: z
        .enum(['release', 'hold_for_verification', 'refer_to_investigation'])
        .describe('Disposition option from rank_dispositions.'),
      scale: z
        .number()
        .describe('Positive scenario multiplier, such as 0.5 or 1.25.'),
    }),
    execute: async ({ payment_id, action_type, scale }) => {
      const recommendation = await getRecommendation(ctx.db, payment_id);
      const option = recommendation?.actionRanking.find(
        (candidate) => candidate.disposition === action_type,
      );
      if (!option) return { found: false };
      const scenario = calculateDispositionScenario(option, scale);
      await recordWorkflowEvent(ctx.db, {
        paymentId: payment_id,
        eventType: 'what_if',
        actorEmail: ctx.userEmail,
        details: scenario,
      });
      return { found: true, payment_id, scenario };
    },
  });

  const proposeAction = tool({
    name: 'propose_case_action',
    description:
      'Create an editable proposed disposition and audit event. This does not alter the live queue. Call after ranking options and drafting the memo, before asking the reviewer to approve.',
    parameters: z.object({
      payment_id: z.string().describe('Payment id, e.g. PAY-0000214.'),
      action_type: z
        .enum(['release', 'hold_for_verification', 'refer_to_investigation'])
        .describe('Proposed disposition.'),
      hold_duration_hours: z
        .number()
        .int()
        .nullable()
        .describe('Hold duration in hours, or null for a non-hold disposition.'),
      drafted_request: z
        .string()
        .describe('Grounded case memo for reviewer correction or approval.'),
      predicted_recovery_usd: z
        .number()
        .describe('Predicted recovery from rank_dispositions.'),
    }),
    execute: async ({
      payment_id,
      action_type,
      hold_duration_hours,
      drafted_request,
      predicted_recovery_usd,
    }) =>
      mlflow.withSpan(
        async () => {
          const flag = await getOpenFlag(ctx.db, payment_id);
          const signalType =
            flag?.signalList?.split(',')[0]?.trim() ?? 'combined';
          const row = await proposeCaseAction(ctx.db, ctx.userEmail, {
            paymentId: payment_id,
            signalType,
            actionType: action_type,
            holdDurationHours: hold_duration_hours,
            draftedRequest: drafted_request,
            predictedRecoveryUsd: predicted_recovery_usd,
          });
          return {
            success: true,
            proposal_id: row.id,
            status: row.status,
            payment_id,
            action_type,
            message:
              `Proposal ${row.id} is pending human review. It does not affect the queue until approve_case_action is called after explicit approval.`,
          };
        },
        {
          name: 'propose_case_action',
          spanType: mlflow.SpanType.TOOL,
          inputs: {
            payment_id,
            action_type,
            hold_duration_hours,
            drafted_request,
            predicted_recovery_usd,
          },
        },
      ),
  });

  const reviseAction = tool({
    name: 'revise_case_action',
    description:
      'Correct an existing proposed action while leaving it proposed. Use when the reviewer asks for a change; never approve in the same turn.',
    parameters: z.object({
      proposal_id: z.string().uuid().describe('Existing proposed action UUID.'),
      action_type: z
        .enum(['release', 'hold_for_verification', 'refer_to_investigation'])
        .describe('Corrected disposition.'),
      hold_duration_hours: z
        .number()
        .int()
        .nullable()
        .describe('Corrected hold duration, or null.'),
      drafted_request: z.string().describe('Corrected reviewer-facing memo.'),
      predicted_recovery_usd: z
        .number()
        .describe('Corrected predicted recovery from the ranked options.'),
    }),
    execute: async ({
      proposal_id,
      action_type,
      hold_duration_hours,
      drafted_request,
      predicted_recovery_usd,
    }) =>
      reviseCaseAction(ctx.db, ctx.userEmail, proposal_id, {
        actionType: action_type,
        holdDurationHours: hold_duration_hours,
        draftedRequest: drafted_request,
        predictedRecoveryUsd: predicted_recovery_usd,
      }),
  });

  const approveAction = tool({
    name: 'approve_case_action',
    description:
      'Commit an existing proposed action after the human reviewer explicitly approves it in a later message. The proposal UUID is required; this tool cannot create actions.',
    parameters: z.object({
      proposal_id: z
        .string()
        .uuid()
        .describe('Proposal UUID shown to the reviewer in the prior turn.'),
    }),
    execute: async ({ proposal_id }) =>
      approveCaseAction(ctx.db, ctx.userEmail, proposal_id),
  });

  const tools: Tool[] = [
    searchPayments,
    findShortfall,
    rankRecoveryMoves,
    modelWhatIf,
    proposeAction,
    reviseAction,
    approveAction,
  ];
  if (ctx.masEndpointName || ctx.genieSpaceId) {
    tools.unshift(askData);
  }
  return tools;
}

export async function configureAgentsSdk(ctx: AgentContext): Promise<void> {
  const headers = await authHeaders(ctx.req);
  const bearer = headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  // Custom fetch: fresh TCP connection per call (avoids the stale-socket 502
  // after a long ask_data hop) + strip the >64-char `input[*].id` the SDK
  // echoes back on round 2 (Databricks' Responses API rejects long ids and
  // the streaming gateway masks the 400 as a bare 502). See git history.
  const client = new OpenAI({
    apiKey: bearer,
    baseURL: resolveResponsesBaseUrl(
      ctx.databricksHost,
      ctx.responsesBaseUrl,
    ),
    maxRetries: 4,
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('Connection', 'close');
      let body = init?.body;
      if (typeof body === 'string' && body.startsWith('{')) {
        try {
          const parsed = JSON.parse(body) as {
            input?: Array<Record<string, unknown>>;
            messages?: Array<Record<string, unknown>>;
          };
          if (Array.isArray(parsed.input)) {
            for (const item of parsed.input) {
              const id = item.id;
              if (typeof id === 'string' && id.length > 64) {
                delete item.id;
              }
            }
          }
          if (Array.isArray(parsed.messages)) {
            for (const m of parsed.messages) {
              const content = (m as { content?: unknown }).content;
              if (Array.isArray(content)) {
                for (const part of content as Array<Record<string, unknown>>) {
                  if (part && typeof part === 'object') {
                    delete part.annotations;
                  }
                }
              }
            }
          }
          body = JSON.stringify(parsed);
        } catch {
          /* not JSON — pass through */
        }
      }
      const url =
        typeof input === 'string'
          ? input
          : (input as URL | Request).toString?.() ?? String(input);
      console.debug(
        `[openai-shim] → ${url}\n  request_body: ${typeof body === 'string' ? body.slice(0, 2000) : '(non-string)'}`,
      );
      const tShim = Date.now();
      let resp: Response;
      try {
        resp = await fetch(input as Parameters<typeof fetch>[0], {
          ...init,
          headers,
          body,
          keepalive: false,
        });
      } catch (e) {
        console.error('[openai-shim] fetch threw', { url, error: e });
        throw e;
      }
      console.debug(
        `[openai-shim] ← ${resp.status} ${resp.statusText} from ${url} in ${Date.now() - tShim}ms (content-type: ${resp.headers.get('content-type') ?? '?'})`,
      );
      if (!resp.ok) {
        try {
          const text = await resp.clone().text();
          let code: string | undefined;
          let message: string | undefined;
          try {
            const parsed = JSON.parse(text) as { error_code?: string; message?: string };
            code = parsed.error_code;
            message = parsed.message;
          } catch {
            /* body wasn't JSON — keep raw text */
          }
          if (ctx.modelError) {
            ctx.modelError.current = {
              status: resp.status,
              url,
              bodyText: text,
              code,
              message,
            };
          }
          console.error(
            `[openai-shim] ${resp.status} from ${url}\n  request_body: ${typeof body === 'string' ? body.slice(0, 4000) : '(non-string)'}\n  response_body: ${text.slice(0, 4000)}`,
          );
        } catch (e) {
          console.error('[openai-shim] failed to clone error response', e);
        }
      }
      return resp;
    },
  });
  setDefaultOpenAIClient(client);
  // Responses API is the SDK default. The MLflow gateway expects a v3 Unity
  // Catalog model service such as `system.ai.gpt-5-4`.
  setTracingDisabled(true); // disable OpenAI's tracing backend; we use MLflow
}

export function buildAgent(ctx: AgentContext): Agent {
  return new Agent({
    name: 'CaseOps',
    model: ctx.model,
    modelSettings: {
      reasoning: { effort: 'low', summary: 'auto' },
      // Databricks' gateway doesn't fully support the Responses server-side
      // state backend; stateless runs work fine.
      store: false,
    },
    instructions: `
You are the Sentinel Payment Integrity assistant for a program-integrity
reviewer. Be concise, evidence-driven, and decision-oriented.

PAY-0000214 is the canonical hero payment. Never invent its facts or rely on
this prompt for numbers: retrieve current data with tools.

INVESTIGATE
- For payment-specific explanations and memo grounding, call search_payments
  first. It uses indexed Lakebase BM25 plus ANN retrieval.
- Use find_flag for the live operational row and rank_dispositions for the
  model-ranked release, hold_for_verification, and refer_to_investigation
  options.
- Use ask_data for broader governed-lakehouse questions. When a Genie space is
  configured, ask_data is the Genie-backed agent tool.
- Use model_disposition_what_if for scenario changes. Do not recompute or
  fabricate model outputs yourself.

ACT — TRANSACTIONALLY ENFORCED HUMAN REVIEW
1. Investigate and rank the options.
2. Draft a specific memo grounded in retrieved facts.
3. Call propose_case_action. It writes status=proposed only and does not change
   the live queue.
4. Show the exact proposal UUID, proposed disposition, hold duration, predicted
   recovery, and full memo. Ask the human to approve or request a correction.
   Stop the turn.
5. If the reviewer requests a change, call revise_case_action with that UUID.
   The status remains proposed. Show the corrected proposal and stop again.
6. Only when a later user message explicitly approves may you call
   approve_case_action with the existing proposal UUID. Never call it in the
   same turn that creates or revises a proposal.

A proposed or corrected action is not committed. Only an approved or executed
action may alter the next queue read. If you do not have a proposal UUID, do
not approve anything—create or locate the proposal first.

If a tool errors, surface the error. Never claim a tool ran when it did not.
Lead with the recommendation and use compact bullets for ranked options.
`.trim(),
    tools: makeTools(ctx),
  });
}

export { run };
