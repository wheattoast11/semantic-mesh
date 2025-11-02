-- Migration: Upgrade from IVFFlat to HNSW indexes (pgvector 0.8.1)
--
-- This migration replaces legacy IVFFlat indexes with modern HNSW indexes
-- for improved query performance and better scaling characteristics.
--
-- HNSW Benefits:
-- - Better query performance (lower latency)
-- - More predictable query times
-- - Improved recall at same memory cost
-- - Iterative scanning for large result sets
-- - Better cost estimation for query planning
--
-- Performance Impact:
-- - Index build time: ~2-3x longer than IVFFlat (one-time cost)
-- - Query latency: ~2-5x faster than IVFFlat
-- - Memory usage: Similar to IVFFlat with same m parameter
--
-- Requires: pgvector >= 0.8.1
--
-- MANUAL MIGRATION STEPS:
-- 1. Backup database before running this migration
-- 2. Run during low-traffic period (index rebuild locks table)
-- 3. Monitor index build progress via pg_stat_progress_create_index
-- 4. Verify index health after migration using index_stats queries

BEGIN;

-- Drop old IVFFlat indexes
DROP INDEX IF EXISTS idx_events_embedding;
DROP INDEX IF EXISTS idx_events_embedding_cloud;
DROP INDEX IF EXISTS idx_agents_capabilities;

-- Configure pgvector 0.8.1 HNSW parameters
SET hnsw.iterative_scan = on;
SET hnsw.max_scan_tuples = 1000;

-- Create HNSW indexes with optimized parameters
-- Events embedding index (local embeddings, 384 dims)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_events_embedding_hnsw
ON events
USING hnsw (embedding vector_cosine_ops)
WITH (
  m = 16,              -- Max connections per layer (16 = good balance)
  ef_construction = 64 -- Construction quality (64 = good recall)
);

-- Events cloud embedding index (OpenAI/Anthropic embeddings, 1536 dims)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_events_embedding_cloud_hnsw
ON events
USING hnsw (embedding_cloud vector_cosine_ops)
WITH (
  m = 16,
  ef_construction = 64
);

-- Agents capabilities index (384 dims)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_agents_capabilities_hnsw
ON agents
USING hnsw (capabilities vector_cosine_ops)
WITH (
  m = 16,
  ef_construction = 64
);

-- Verify indexes created successfully
DO $$
DECLARE
  missing_indexes TEXT[];
BEGIN
  SELECT array_agg(idx_name)
  INTO missing_indexes
  FROM (
    VALUES
      ('idx_events_embedding_hnsw'),
      ('idx_events_embedding_cloud_hnsw'),
      ('idx_agents_capabilities_hnsw')
  ) AS expected(idx_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE indexname = expected.idx_name
  );

  IF array_length(missing_indexes, 1) > 0 THEN
    RAISE EXCEPTION 'Migration failed: missing indexes: %', array_to_string(missing_indexes, ', ');
  END IF;

  RAISE NOTICE 'Migration completed successfully. HNSW indexes created.';
END $$;

COMMIT;

-- Post-migration verification queries (run separately):
--
-- 1. Check index sizes:
-- SELECT
--   indexname,
--   pg_size_pretty(pg_relation_size(indexname::regclass)) as size
-- FROM pg_indexes
-- WHERE indexname LIKE '%hnsw%';
--
-- 2. Verify index usage:
-- EXPLAIN (ANALYZE, BUFFERS)
-- SELECT * FROM events
-- WHERE embedding IS NOT NULL
-- ORDER BY embedding <-> '[0.1, 0.2, ...]'::vector
-- LIMIT 10;
--
-- 3. Check for bloat:
-- SELECT * FROM pgstattuple('idx_events_embedding_hnsw');
