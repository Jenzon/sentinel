import type { Request } from 'express';
import { sql } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import { authHeaders } from '../lib/auth.js';
import { buildPaymentDocument } from './hybrid.js';

const EMBEDDING_ENDPOINT = 'databricks-gte-large-en';
const EMBEDDING_DIMENSIONS = 1024;

type SourceRow = {
  payment_id: string;
  program: string | null;
  state: string | null;
  risk_level: string | null;
  signals: string | null;
  payment_amount_usd: number | string | null;
  improper_payment_exposure_usd: number | string | null;
  projected_recovery_usd: number | string | null;
};

export type PaymentSearchHit = {
  paymentId: string;
  content: string;
  rrfScore: number;
  keywordRank: number | null;
  semanticRank: number | null;
};

export async function setupLakebaseSearch(db: AppDb): Promise<boolean> {
  try {
    // Lakebase requires this exact extension order.
    await db.execute(sql.raw('CREATE EXTENSION IF NOT EXISTS vector'));
    await db.execute(sql.raw('CREATE EXTENSION IF NOT EXISTS lakebase_vector'));
    await db.execute(sql.raw('CREATE EXTENSION IF NOT EXISTS lakebase_text'));
    await db.execute(sql`
      CREATE SCHEMA IF NOT EXISTS search;
      CREATE TABLE IF NOT EXISTS search.payment_documents (
        payment_id text PRIMARY KEY,
        content text NOT NULL,
        content_tsv tsvector GENERATED ALWAYS AS (
          to_tsvector('english', content)
        ) STORED,
        embedding vector(1024) NOT NULL,
        content_hash text NOT NULL,
        indexed_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT payment_documents_embedding_dimensions CHECK (
          vector_dims(embedding) = ${EMBEDDING_DIMENSIONS}
        )
      );
    `);
    return true;
  } catch (error) {
    console.warn(
      '[search] Lakebase Search is unavailable; enable Search on the project and restart:',
      error instanceof Error ? error.message : String(error),
    );
    return false;
  }
}

async function embedTexts(
  req: Request,
  host: string,
  texts: string[],
): Promise<number[][]> {
  if (texts.length === 0) return [];
  const headers = await authHeaders(req);
  headers.set('Content-Type', 'application/json');
  const response = await fetch(
    `${host.replace(/\/+$/, '')}/serving-endpoints/${EMBEDDING_ENDPOINT}/invocations`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ input: texts }),
    },
  );
  if (!response.ok) {
    throw new Error(
      `Embedding endpoint failed (${response.status}): ${(await response.text()).slice(0, 500)}`,
    );
  }
  const payload = (await response.json()) as {
    data?: Array<{ index?: number; embedding?: number[] }>;
  };
  const sorted = [...(payload.data ?? [])].sort(
    (a, b) => (a.index ?? 0) - (b.index ?? 0),
  );
  const embeddings = sorted.map((row) => row.embedding ?? []);
  if (
    embeddings.length !== texts.length ||
    embeddings.some((embedding) => embedding.length !== EMBEDDING_DIMENSIONS)
  ) {
    throw new Error(
      `Expected ${texts.length} ${EMBEDDING_DIMENSIONS}-dimensional embeddings; received ${embeddings.length}.`,
    );
  }
  return embeddings;
}

export async function indexPaymentDocuments(args: {
  db: AppDb;
  req: Request;
  databricksHost: string;
}): Promise<number> {
  const managed = process.env.MANAGED_SYNC_ENABLED === '1';
  const table = sql.raw(
    managed ? 'readonly.payment_position' : 'app.payment_position',
  );
  const amount = sql.raw(
    managed ? 'p.payment_amount_usd' : 'p.payment_amount',
  );
  const signals = sql.raw(
    managed ? 'p.signal_list::text' : 'p.signals',
  );
  const rows = await args.db.execute(sql`
    SELECT
      p.payment_id, p.program, p.state, p.risk_level,
      ${signals} AS signals,
      ${amount} AS payment_amount_usd,
      p.improper_payment_exposure_usd,
      p.projected_recovery_if_investigated_usd AS projected_recovery_usd
    FROM ${table} p
    ORDER BY p.payment_id
    LIMIT 1000
  `);
  const sourceRows = rows.rows as SourceRow[];
  const documents = sourceRows.map((row) =>
    buildPaymentDocument({
      paymentId: row.payment_id,
      program: row.program,
      state: row.state,
      riskLevel: row.risk_level,
      signals: row.signals,
      paymentAmountUsd:
        row.payment_amount_usd === null
          ? null
          : Number(row.payment_amount_usd),
      improperPaymentExposureUsd:
        row.improper_payment_exposure_usd === null
          ? null
          : Number(row.improper_payment_exposure_usd),
      projectedRecoveryUsd:
        row.projected_recovery_usd === null
          ? null
          : Number(row.projected_recovery_usd),
    }),
  );

  const embeddings = await embedTexts(
    args.req,
    args.databricksHost,
    documents,
  );
  for (let i = 0; i < sourceRows.length; i += 1) {
    const paymentId = sourceRows[i]!.payment_id;
    const content = documents[i]!;
    const embedding = JSON.stringify(embeddings[i]);
    await args.db.execute(sql`
      INSERT INTO search.payment_documents (
        payment_id, content, embedding, content_hash, indexed_at
      ) VALUES (
        ${paymentId}, ${content}, ${embedding}::vector, md5(${content}), now()
      )
      ON CONFLICT (payment_id) DO UPDATE SET
        content = EXCLUDED.content,
        embedding = EXCLUDED.embedding,
        content_hash = EXCLUDED.content_hash,
        indexed_at = now()
      WHERE search.payment_documents.content_hash <> EXCLUDED.content_hash
    `);
  }

  // Build after data is present: BM25 corpus statistics are fixed at build time.
  await args.db.execute(sql.raw(`
    CREATE INDEX IF NOT EXISTS payment_documents_ann
      ON search.payment_documents
      USING lakebase_ann (embedding vector_cosine_ops);
    CREATE INDEX IF NOT EXISTS payment_documents_bm25
      ON search.payment_documents
      USING lakebase_bm25 (content_tsv)
      WITH (default_limit = 40);
  `));
  return sourceRows.length;
}

export async function hybridSearchPayments(args: {
  db: AppDb;
  req: Request;
  databricksHost: string;
  query: string;
  limit?: number;
}): Promise<PaymentSearchHit[]> {
  const [embedding] = await embedTexts(
    args.req,
    args.databricksHost,
    [args.query],
  );
  const vector = JSON.stringify(embedding);
  const limit = Math.max(1, Math.min(args.limit ?? 5, 20));
  const result = await args.db.execute(sql`
    WITH vector_ranked AS (
      SELECT payment_id, RANK() OVER (ORDER BY distance) AS rank
      FROM (
        SELECT payment_id, embedding <=> ${vector}::vector AS distance
        FROM search.payment_documents
        ORDER BY distance
        LIMIT 40
      ) semantic
    ),
    keyword_ranked AS (
      SELECT payment_id, RANK() OVER (ORDER BY score) AS rank
      FROM (
        SELECT
          payment_id,
          content_tsv <@> to_bm25query(
            to_tsvector('english', ${args.query}),
            'payment_documents_bm25'
          ) AS score
        FROM search.payment_documents
        ORDER BY score
        LIMIT 40
      ) keyword
    )
    SELECT
      d.payment_id,
      d.content,
      COALESCE(1.0 / (60 + v.rank), 0) +
        COALESCE(1.0 / (60 + k.rank), 0) AS rrf_score,
      k.rank AS keyword_rank,
      v.rank AS semantic_rank
    FROM search.payment_documents d
    LEFT JOIN vector_ranked v ON v.payment_id = d.payment_id
    LEFT JOIN keyword_ranked k ON k.payment_id = d.payment_id
    WHERE v.payment_id IS NOT NULL OR k.payment_id IS NOT NULL
    ORDER BY rrf_score DESC, d.payment_id
    LIMIT ${limit}
  `);
  return (
    result.rows as Array<{
      payment_id: string;
      content: string;
      rrf_score: number | string;
      keyword_rank: number | string | null;
      semantic_rank: number | string | null;
    }>
  ).map((row) => ({
    paymentId: row.payment_id,
    content: row.content,
    rrfScore: Number(row.rrf_score),
    keywordRank:
      row.keyword_rank === null ? null : Number(row.keyword_rank),
    semanticRank:
      row.semantic_rank === null ? null : Number(row.semantic_rank),
  }));
}
