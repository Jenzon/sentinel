-- Flag mix: count of flagged payments by program × risk level.
-- Shows distribution of high/moderate/low risk across TANF, SNAP, Child Care,
-- Disability, Veteran — helps prioritize case-worker allocation.
-- @param catalog STRING = sentinel_demo
-- @param schema STRING = sentinel
SELECT
  p.program,
  CAST(COUNT(*) AS BIGINT) AS flag_count
FROM IDENTIFIER(:catalog || '.' || :schema || '.gold_open_queue') p
GROUP BY p.program
ORDER BY flag_count DESC
