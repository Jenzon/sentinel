import { sql } from 'drizzle-orm';
import type { AppDb } from './index.js';

export async function refreshSourceFingerprint(db: AppDb): Promise<void> {
  const source = sql.raw(
    process.env.MANAGED_SYNC_ENABLED === '1'
      ? 'readonly.payment_position'
      : 'app.payment_position',
  );
  await db.execute(sql`
    WITH snapshot AS (
      SELECT
        COUNT(*)::int AS row_count,
        md5(
          COUNT(*)::text || ':' ||
          COALESCE(MAX(payment_id), '') || ':' ||
          COALESCE(MAX(queue_date)::text, '')
        ) AS fingerprint
      FROM ${source}
    ),
    changed AS (
      INSERT INTO workflow.source_refresh_state (
        source_name, fingerprint, row_count, observed_at
      )
      SELECT 'payment_position', fingerprint, row_count, now()
      FROM snapshot
      ON CONFLICT (source_name) DO UPDATE SET
        fingerprint = EXCLUDED.fingerprint,
        row_count = EXCLUDED.row_count,
        observed_at = EXCLUDED.observed_at
      WHERE workflow.source_refresh_state.fingerprint
        IS DISTINCT FROM EXCLUDED.fingerprint
      RETURNING fingerprint, row_count, observed_at
    )
    INSERT INTO workflow.workflow_events (
      event_type, actor_email, details
    )
    SELECT
      'source_refresh',
      'system',
      jsonb_build_object(
        'source', 'payment_position',
        'fingerprint', fingerprint,
        'row_count', row_count,
        'observed_at', observed_at
      )
    FROM changed
  `);
}
