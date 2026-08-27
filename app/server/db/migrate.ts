import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import type { AppDb } from './index.js';

/**
 * Runs committed SQL migrations from ./drizzle/ at app startup.
 *
 * - Safe to call on every boot: Drizzle's migrator tracks applied migrations
 *   in a meta table and is a no-op if everything is up to date.
 * - In dev, the current user is the project owner (DDL allowed).
 * - In prod, the service principal runs this on first deploy, becomes the
 *   owner of `app` schema, and can run future migrations.
 *
 * NB: the migrations folder path is computed relative to this source file so
 * it resolves both under tsx-watch (dev) and tsdown-bundled (prod).
 */
export async function runMigrations(db: AppDb): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  // Dev: server/db/migrate.ts → ../../drizzle
  // Prod (bundled to dist/server.js): dist/ → ../drizzle
  const candidates = [
    resolve(here, '../../drizzle'),
    resolve(here, '../drizzle'),
  ];
  const fs = await import('node:fs');
  const migrationsFolder = candidates.find((p) => fs.existsSync(p));
  if (!migrationsFolder) {
    throw new Error(
      `No Drizzle migrations folder found. Tried: ${candidates.join(', ')}. ` +
        `Run \`npm run db:generate\` first.`,
    );
  }
  const existingSchema = await db.execute(sql`
    SELECT to_regclass('app.payment_position') IS NOT NULL AS exists
  `);
  const hasExistingSchema =
    (existingSchema.rows[0] as { exists?: boolean } | undefined)?.exists === true;

  // app.yaml currently generates a baseline migration inside each fresh
  // container. Reapplying that regenerated baseline to an existing database
  // tries to CREATE SCHEMA app again, so only use it for first-time setup.
  if (!hasExistingSchema) {
    await migrate(db, { migrationsFolder });
  }

  // The Sentinel app was repurposed from an older queue schema while its
  // generated migration directory remained deployment-local. Keep upgrades
  // additive so an existing Lakebase database gains the fields used by the
  // current server without dropping conversations or case actions.
  await db.execute(sql`
    DO $$
    BEGIN
      IF to_regclass('app.payment_position') IS NOT NULL THEN
        ALTER TABLE app.payment_position
          ADD COLUMN IF NOT EXISTS program text,
          ADD COLUMN IF NOT EXISTS state text,
          ADD COLUMN IF NOT EXISTS queue_date text,
          ADD COLUMN IF NOT EXISTS n_signals integer,
          ADD COLUMN IF NOT EXISTS signals text,
          ADD COLUMN IF NOT EXISTS projected_recovery_if_investigated_usd double precision;
      END IF;
      IF to_regclass('app.open_queue') IS NOT NULL THEN
        ALTER TABLE app.open_queue
          ADD COLUMN IF NOT EXISTS n_signals integer;
      END IF;
      IF to_regclass('app.disposition_recommendations') IS NOT NULL THEN
        ALTER TABLE app.disposition_recommendations
          ADD COLUMN IF NOT EXISTS confidence_score double precision;
      END IF;
    END $$;

    CREATE SCHEMA IF NOT EXISTS workflow;

    CREATE TABLE IF NOT EXISTS workflow.case_actions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      payment_id text NOT NULL,
      signal_type text NOT NULL,
      action_type text NOT NULL CHECK (
        action_type IN (
          'release',
          'hold_for_verification',
          'refer_to_investigation'
        )
      ),
      hold_duration_hours integer,
      drafted_request text,
      predicted_recovery_usd double precision,
      status text NOT NULL DEFAULT 'proposed' CHECK (
        status IN ('proposed', 'approved', 'executed', 'overridden')
      ),
      approved_by text,
      reviewed_by_role text,
      audit_trail jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      decided_at timestamptz
    );

    CREATE INDEX IF NOT EXISTS workflow_case_actions_payment_idx
      ON workflow.case_actions (payment_id, signal_type);
    CREATE INDEX IF NOT EXISTS workflow_case_actions_created_idx
      ON workflow.case_actions (created_at DESC);

    CREATE TABLE IF NOT EXISTS workflow.workflow_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      case_action_id uuid REFERENCES workflow.case_actions(id),
      payment_id text,
      event_type text NOT NULL CHECK (
        event_type IN (
          'source_refresh',
          'search',
          'explanation',
          'what_if',
          'proposed',
          'corrected',
          'approved',
          'executed',
          'overridden'
        )
      ),
      actor_email text NOT NULL,
      details jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS workflow_events_payment_idx
      ON workflow.workflow_events (payment_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS workflow.source_refresh_state (
      source_name text PRIMARY KEY,
      fingerprint text NOT NULL,
      row_count integer NOT NULL,
      observed_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE workflow.case_actions REPLICA IDENTITY FULL;
    ALTER TABLE workflow.workflow_events REPLICA IDENTITY FULL;
    ALTER TABLE workflow.source_refresh_state REPLICA IDENTITY FULL;

    INSERT INTO workflow.case_actions (
      id, payment_id, signal_type, action_type, hold_duration_hours,
      drafted_request, predicted_recovery_usd, status, approved_by,
      reviewed_by_role, audit_trail, created_at, updated_at, decided_at
    )
    SELECT
      id, payment_id, signal_type, action_type, hold_duration_hours,
      drafted_request, predicted_recovery_usd, status, approved_by,
      reviewed_by_role, audit_trail, created_at, created_at, decided_at
    FROM app.case_actions
    WHERE to_regclass('app.case_actions') IS NOT NULL
    ON CONFLICT (id) DO NOTHING;
  `);
}
