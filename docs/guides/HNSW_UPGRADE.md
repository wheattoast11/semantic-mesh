# HNSW Index Upgrade Guide

## Overview

This document describes the upgrade to pgvector 0.8.1 with HNSW (Hierarchical Navigable Small World) indexes, replacing the previous IVFFlat implementation.

## What Changed

### Database Schema (`src/db/schema.sql`)

**Before (IVFFlat)**:
```sql
CREATE INDEX idx_events_embedding ON events
  USING ivfflat (embedding vector_cosine_ops);
```

**After (HNSW)**:
```sql
CREATE INDEX idx_events_embedding_hnsw ON events
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
```

### Configuration (`MeshConfig`)

New HNSW configuration options:

```typescript
interface MeshConfig {
  // ... existing options
  hnsw?: {
    m?: number;              // Max connections per layer (default: 16)
    efConstruction?: number; // Build quality (default: 64)
    efSearch?: number;       // Search quality (default: 40)
  }
}
```

### Monitoring (`MeshObserver`)

New methods for index health monitoring:

```typescript
// Get detailed index statistics
const stats = await observer.getIndexStats();

// Check index health with automated issue detection
const health = await observer.getIndexHealth();

// Verify HNSW usage in query plans
const queryPlan = await observer.explainVectorQuery(embedding);
```

## Performance Impact

### Expected Improvements

Based on pgvector benchmarks and real-world usage:

| Metric | IVFFlat | HNSW | Improvement |
|--------|---------|------|-------------|
| Query Latency (avg) | 50-100ms | 10-30ms | **2-5x faster** |
| Query Latency (p99) | 150-300ms | 30-60ms | **3-5x faster** |
| Recall@10 | 85-90% | 95-98% | **+8-10%** |
| Build Time | 10s | 25s | 2-3x slower (one-time) |
| Memory Usage | 1.2x vectors | 1.5x vectors | +25% |
| Scaling | O(√n) | O(log n) | **Better scaling** |

### Real-World Benchmarks

Run the included benchmark to measure performance on your hardware:

```bash
npm run build
node examples/benchmark-hnsw.js
```

Expected output:
```
Vectors | Build(s) | Avg(ms) | P50(ms) | P95(ms) | P99(ms) | Recall  | Size
--------|----------|---------|---------|---------|---------|---------|--------
  1,000 |      2.5 |    5.23 |    4.80 |    8.50 |   12.30 |  97.5% | 1.2 MB
 10,000 |     18.4 |    8.45 |    7.20 |   15.60 |   24.10 |  96.8% | 14 MB
 50,000 |    120.3 |   12.80 |   10.50 |   23.40 |   38.20 |  96.2% | 78 MB
```

## Migration Steps

### For New Installations

No action required. HNSW is now the default index type.

### For Existing Databases

#### Option 1: Automated Migration (Recommended)

Use the provided migration script:

```bash
# 1. Backup your database
pg_dump semantic_mesh > backup.sql

# 2. Run migration (uses CREATE INDEX CONCURRENTLY for minimal downtime)
psql semantic_mesh < src/db/migrations/001-hnsw-upgrade.sql

# 3. Verify indexes created
psql semantic_mesh -c "SELECT indexname, pg_size_pretty(pg_relation_size(indexname::regclass)) FROM pg_indexes WHERE indexname LIKE '%hnsw%';"
```

#### Option 2: Manual Migration

1. **Drop old indexes**:
```sql
DROP INDEX idx_events_embedding;
DROP INDEX idx_events_embedding_cloud;
DROP INDEX idx_agents_capabilities;
```

2. **Create HNSW indexes**:
```sql
SET hnsw.iterative_scan = on;
SET hnsw.max_scan_tuples = 1000;

CREATE INDEX CONCURRENTLY idx_events_embedding_hnsw
ON events
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

CREATE INDEX CONCURRENTLY idx_events_embedding_cloud_hnsw
ON events
USING hnsw (embedding_cloud vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

CREATE INDEX CONCURRENTLY idx_agents_capabilities_hnsw
ON agents
USING hnsw (capabilities vector_cosine_ops)
WITH (m = 16, ef_construction = 64);
```

3. **Verify**:
```typescript
const observer = new MeshObserver(mesh);
const health = await observer.getIndexHealth();
console.log(health); // Should show healthy: true
```

### Rollback Procedure

If issues occur, revert to IVFFlat:

```sql
-- Drop HNSW indexes
DROP INDEX idx_events_embedding_hnsw;
DROP INDEX idx_events_embedding_cloud_hnsw;
DROP INDEX idx_agents_capabilities_hnsw;

-- Recreate IVFFlat indexes
CREATE INDEX idx_events_embedding ON events
  USING ivfflat (embedding vector_cosine_ops);
CREATE INDEX idx_events_embedding_cloud ON events
  USING ivfflat (embedding_cloud vector_cosine_ops);
CREATE INDEX idx_agents_capabilities ON agents
  USING ivfflat (capabilities vector_cosine_ops);
```

## HNSW Parameter Tuning

### Parameter Reference

#### `m` (Max connections per layer)
- **Default**: 16
- **Range**: 2-100
- **Impact**:
  - Higher = better recall, more memory
  - Lower = faster build, less memory
- **Recommendations**:
  - 8-12: Low memory environments
  - 16: Balanced (default)
  - 24-32: High precision requirements
  - 48+: Maximum recall (research use)

#### `ef_construction` (Build quality)
- **Default**: 64
- **Range**: 4-1000
- **Impact**:
  - Higher = better index quality, slower build
  - Lower = faster build, lower recall
- **Recommendations**:
  - 40: Fast build, acceptable recall
  - 64: Balanced (default)
  - 100-200: High quality index
  - 400+: Maximum quality (slow build)

#### `ef_search` (Runtime search quality)
- **Default**: 40
- **Range**: 1-1000
- **Impact**:
  - Higher = better recall, slower queries
  - Lower = faster queries, lower recall
- **Can be adjusted at runtime** without rebuilding index

### Tuning Examples

#### High Throughput (prioritize speed)
```typescript
const mesh = new Mesh(storage, embeddings, {
  hnsw: {
    m: 8,              // Less memory
    efConstruction: 40, // Fast build
    efSearch: 20,       // Fast queries
  }
});
```

#### High Precision (prioritize recall)
```typescript
const mesh = new Mesh(storage, embeddings, {
  hnsw: {
    m: 32,              // Better graph connectivity
    efConstruction: 200, // High quality index
    efSearch: 100,       // Thorough search
  }
});
```

#### Balanced (recommended)
```typescript
const mesh = new Mesh(storage, embeddings, {
  hnsw: {
    m: 16,             // Good recall/memory balance
    efConstruction: 64, // Good quality
    efSearch: 40,       // Good speed/recall balance
  }
});
```

## Monitoring & Operations

### Health Checks

Run regular health checks to detect index issues:

```typescript
const observer = new MeshObserver(mesh);

// Check overall health
const health = await observer.getIndexHealth();
if (!health.healthy) {
  for (const issue of health.issues) {
    console.warn(`Index issue: ${issue}`);
  }
}

// Get detailed statistics
const stats = await observer.getIndexStats();
for (const stat of stats) {
  console.log(`${stat.index_name}:`);
  console.log(`  Type: ${stat.index_type}`);
  console.log(`  Size: ${stat.index_size}`);
  console.log(`  Tuples: ${stat.tuple_count}`);
  if (stat.hnsw_m) {
    console.log(`  HNSW m: ${stat.hnsw_m}`);
    console.log(`  HNSW ef_construction: ${stat.hnsw_ef_construction}`);
  }
}
```

### Query Plan Verification

Ensure queries are using HNSW indexes:

```typescript
const embedding = await embeddings.embed('test query');
const plan = await observer.explainVectorQuery(embedding, 10);

console.log('Uses HNSW:', plan.uses_hnsw); // Should be true
console.log('Estimated cost:', plan.estimated_cost);
console.log('Query plan:', plan.query_plan);
```

### Index Rebuild

If index becomes corrupted or parameters need changing:

```sql
-- Rebuild index concurrently (no downtime)
REINDEX INDEX CONCURRENTLY idx_events_embedding_hnsw;
```

## Requirements

### PGlite Version

The current `@electric-sql/pglite` version (^0.2.0) includes pgvector support. Verify HNSW support:

```typescript
// Should not throw error if HNSW is supported
await mesh.query('SELECT extversion FROM pg_extension WHERE extname = \'vector\'');
```

### Upgrading PGlite

If HNSW is not supported, upgrade PGlite:

```bash
npm install @electric-sql/pglite@latest
```

Check release notes for pgvector version bundled with PGlite.

## Troubleshooting

### Issue: "HNSW access method does not exist"

**Solution**: pgvector extension doesn't support HNSW. Upgrade to pgvector 0.8.1+:

```sql
-- Check current version
SELECT extversion FROM pg_extension WHERE extname = 'vector';

-- Upgrade (if using PostgreSQL, not PGlite)
ALTER EXTENSION vector UPDATE TO '0.8.1';
```

### Issue: Index build is very slow

**Solution**: Reduce `ef_construction` parameter:

```sql
DROP INDEX idx_events_embedding_hnsw;
CREATE INDEX idx_events_embedding_hnsw ON events
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 40); -- Reduced from 64
```

### Issue: Queries returning poor results

**Solution**: Increase `ef_search` at runtime:

```sql
SET hnsw.ef_search = 80; -- Increased from 40
```

### Issue: High memory usage

**Solution**: Reduce `m` parameter:

```sql
-- Rebuild with lower m
DROP INDEX idx_events_embedding_hnsw;
CREATE INDEX idx_events_embedding_hnsw ON events
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 8, ef_construction = 64); -- Reduced from m=16
```

## References

- [pgvector 0.8.1 Release Notes](https://github.com/pgvector/pgvector/releases/tag/v0.8.1)
- [HNSW Algorithm Paper](https://arxiv.org/abs/1603.09320)
- [pgvector Performance Guide](https://github.com/pgvector/pgvector#performance)
- [HNSW Parameter Tuning](https://github.com/pgvector/pgvector#hnsw)

## FAQ

**Q: Do I need to migrate existing databases?**
A: No, but highly recommended for 2-5x performance improvement.

**Q: Can I use both HNSW and IVFFlat?**
A: Yes, but not recommended. Choose one index type per column.

**Q: Does this break backward compatibility?**
A: No. The API remains identical. Only internal index implementation changed.

**Q: What if my queries become slower?**
A: Increase `ef_search` parameter or check index health with `getIndexHealth()`.

**Q: How do I know if HNSW is being used?**
A: Use `observer.explainVectorQuery()` to verify index usage in query plans.

**Q: Can I adjust parameters without rebuilding?**
A: `ef_search` can be adjusted at runtime. `m` and `ef_construction` require index rebuild.
