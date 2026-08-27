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
    ALTER TABLE app.payment_position
      ADD COLUMN IF NOT EXISTS program text,
      ADD COLUMN IF NOT EXISTS state text,
      ADD COLUMN IF NOT EXISTS queue_date text,
      ADD COLUMN IF NOT EXISTS n_signals integer,
      ADD COLUMN IF NOT EXISTS signals text,
      ADD COLUMN IF NOT EXISTS projected_recovery_if_investigated_usd double precision;

    ALTER TABLE app.open_queue
      ADD COLUMN IF NOT EXISTS n_signals integer;

    ALTER TABLE app.disposition_recommendations
      ADD COLUMN IF NOT EXISTS confidence_score double precision;
  `);
}
