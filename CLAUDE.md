# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

`@terminals-tech/semantic-mesh` is a temporal semantic hypergraph substrate for multi-agent coordination. It uses PostgreSQL (via PGlite in WASM) with vector embeddings to create a self-coordinating agent mesh. The key innovation is **semantic addressing** - tasks find agents via vector similarity rather than explicit routing, eliminating O(n²) coordination complexity.

## Development Commands

### Build
```bash
npm run build          # Compile TypeScript to dist/
# Or with Bun (faster, see Bun Runtime Guide):
bun run build
```

### Testing
```bash
npm test              # Run Jest tests with experimental VM modules
# Or with Bun:
bun test
```

### Development
```bash
npm run dev           # Watch mode - recompile on changes
# Or with Bun:
bun run dev
```

### Alternative Runtime: Bun

Bun v1.3+ can be used as an alternative to Node.js, particularly to work around WASM mutex errors:

```bash
# Install Bun
curl -fsSL https://bun.sh/install | bash

# Use Bun for all commands
bun install
bun run build
bun test
bun examples/basic-usage.ts
```

**See**: [docs/guides/BUN_QUICKSTART.md](./docs/guides/BUN_QUICKSTART.md) for complete Bun setup and troubleshooting.

## Architecture Overview

### Core Components

1. **Mesh** (`src/core/mesh.ts`)
   - Core coordination substrate built on PGlite (PostgreSQL in WASM)
   - Initializes database with extensions: vector, ltree, hstore, pg_trgm, bloom
   - Loads schema, views, and triggers from `src/db/` on initialization
   - Provides `emit()` for creating events with automatic embedding generation
   - Exposes `liveQuery()` for reactive subscriptions
   - System monitoring via `getSystemState()` and `getSystemPotential()`

2. **Agent** (`src/core/agent.ts`)
   - Reactive agents that subscribe to semantically-matching tasks
   - `register()` embeds capabilities and inserts into agents table
   - `subscribe(pattern)` creates live query with semantic/structural/temporal filters
   - `claim(taskId)` atomically acquires tasks via UPDATE WHERE claimed_by IS NULL
   - `complete()` and `fail()` emit completion/failure events
   - `buildContext()` retrieves relevant history via vector similarity
   - `startHeartbeat()` maintains liveness tracking

3. **Database Schema** (`src/db/`)
   - `schema.sql` - Events table (append-only), agents table, indexes
   - `views.sql` - Materialized views: system_state, system_potential, agent_workload, agent_work_matches, cache_stats
   - `triggers.sql` - Reactive triggers for convergence monitoring and view updates

4. **Embeddings** (`src/core/embeddings.ts`)
   - Local embedding service using @huggingface/transformers (gte-small, 384 dims)
   - Fallback to hash-based embeddings if transformers unavailable
   - Used for semantic task-agent matching and cache lookups

5. **Coordination** (`src/coordination/`)
   - `decomposition.ts` - Historical pattern-based task decomposition with ltree hierarchies
   - `convergence.ts` - System health monitoring and alerting

6. **Adapters** (`src/adapters/`)
   - `anthropic.ts` - Claude integration with structured outputs
   - `openai.ts` - GPT integration with JSON mode

### Key Concepts

**Semantic Addressing**: Tasks and agents have vector embeddings. Matching occurs via cosine similarity (pgvector's `<->` operator), not hardcoded routing. This enables O(log n) scaling via HNSW index (pgvector 0.8.1+).

**Append-Only Events**: All coordination happens through immutable events in the events table. No updates, only inserts (except for atomic task claiming). Provides perfect audit trail and supports time-travel queries.

**Temporal Grounding**: Every event has a timestamp and optional parent_id for causal linking. Enables historical pattern matching.

**Structural Decomposition**: Tasks organized in ltree hierarchies (paths like '1.2.3'). Queryable with ltree operators for parent/child relationships.

**Reactive Subscriptions**: Agents use PGlite's live query feature to receive real-time task notifications instead of polling.

**ACID Guarantees**: Task claiming is atomic - UPDATE WHERE claimed_by IS NULL ensures only one agent succeeds.

## Critical Implementation Details

### Vector Index Configuration (pgvector 0.8.1)

The system uses **HNSW (Hierarchical Navigable Small World)** indexes for vector similarity search instead of IVFFlat. HNSW provides:
- Better query performance (2-5x faster than IVFFlat)
- More predictable latency
- Superior recall at same memory cost
- Iterative scanning support for large result sets

**HNSW Parameters** (configurable via `MeshConfig.hnsw`):
- `m` (default: 16): Max connections per layer. Higher = better recall but more memory. Range: 2-100.
- `ef_construction` (default: 64): Build quality. Higher = better index but slower build. Range: 4-1000.
- `ef_search` (default: 40): Runtime search quality. Higher = better recall but slower queries. Range: 1-1000.

**Configuration Example**:
```typescript
const mesh = new Mesh(storage, embeddings, {
  hnsw: {
    m: 24,              // Better recall, more memory
    efConstruction: 100, // Higher quality index
    efSearch: 60,        // Better query recall
  }
});
```

**Index Monitoring**: Use `MeshObserver.getIndexHealth()` to check index status and identify optimization opportunities.

### Initialization Order
The Mesh class loads SQL files in specific order:
1. schema.sql (tables, indexes with HNSW configuration)
2. views.sql (materialized views)
3. triggers.sql (reactive triggers)

If modifying SQL, maintain this dependency order.

### Vector Format
Embeddings are stored as VECTOR(384) but passed as JSON strings in queries:
```typescript
embedding ? JSON.stringify(embedding) : null
```

Vector operations use the `<->` cosine distance operator with threshold comparisons.

### Live Queries
PGlite's live query pattern:
```typescript
const liveQuery = await db.live.query<T>(sql, params);
// Initial results
liveQuery.initialResults.rows
// Subscribe to changes
liveQuery.subscribe((results) => { ... })
// Clean up
await liveQuery.unsubscribe()
```

### Task Claiming Pattern
Always use atomic UPDATE to prevent races:
```sql
UPDATE events
SET claimed_by = $1, claimed_at = NOW(), type = 'task_claimed'
WHERE id = $2 AND claimed_by IS NULL AND type = 'task_pending'
RETURNING *
```

### Module System
Uses ES modules (type: "module" in package.json). All imports need `.js` extensions even for TypeScript files:
```typescript
import { Mesh } from './core/mesh.js';  // Not mesh.ts
```

## Dependencies

**Core**:
- `@electric-sql/pglite` - PostgreSQL in WASM with vector extension
- `uuid` - Event and agent ID generation

**Optional**:
- `@huggingface/transformers` - Local embeddings (falls back to hash if missing)
- `@anthropic-ai/sdk` - Claude integration (peer dependency)
- `openai` - GPT integration (peer dependency)

## TypeScript Configuration

Uses ES2022 target with `moduleResolution: "bundler"`. The bundler resolution allows bare specifiers while still requiring .js extensions in imports. Strict mode enabled.

## Example Pattern

See `examples/basic-usage.ts` for complete working example showing:
- Mesh initialization
- Agent registration with capabilities
- Task submission
- Semantic subscriptions
- Atomic task claiming
- Completion flow
- System state monitoring

## Common Gotchas

1. **Must call `mesh.initialize()` before any operations** - Database needs schema loaded
2. **Must call `agent.register()` before subscribing** - Capabilities need embedding
3. **Live queries return async iterators** - Use `for await (const task of subscription)`
4. **Task claiming can fail** - Another agent may claim first, wrap in try/catch
5. **Materialized views need manual refresh** - Call `REFRESH MATERIALIZED VIEW` or use triggers
6. **PGlite doesn't support LISTEN/NOTIFY** - Use live queries instead
7. **File path resolution in Mesh** - Uses `__dirname` from `fileURLToPath(import.meta.url)` to load SQL files
8. **WASM mutex errors in Node.js** - If experiencing WASM threading issues, try Bun runtime as alternative (see [docs/guides/BUN_QUICKSTART.md](./docs/guides/BUN_QUICKSTART.md))

## Performance Benchmarking

### HNSW vs IVFFlat Comparison

Use the benchmark script to compare index performance:

```typescript
// examples/benchmark-hnsw.ts
import { Mesh, PGliteStorage, LocalEmbeddings } from '@terminals-tech/semantic-mesh';
import { MeshObserver } from '@terminals-tech/semantic-mesh/observer';

// Generate test data with varying vector counts
const vectorCounts = [1000, 10000, 100000];

for (const count of vectorCounts) {
  // 1. Build test dataset
  // 2. Run queries and measure latency
  // 3. Compare HNSW vs IVFFlat performance
  // 4. Measure recall@10 accuracy
}
```

**Expected Results** (based on pgvector benchmarks):
- **Query latency**: HNSW 2-5x faster than IVFFlat
- **Build time**: HNSW 2-3x slower (one-time cost)
- **Memory usage**: Similar (HNSW slightly more with high m)
- **Recall@10**: HNSW 95-98% vs IVFFlat 85-90%

### Monitoring Index Health

Check index health regularly in production:

```typescript
const observer = new MeshObserver(mesh);
const health = await observer.getIndexHealth();

if (!health.healthy) {
  console.warn('Index issues detected:', health.issues);
}

// View detailed stats
const stats = await observer.getIndexStats();
for (const stat of stats) {
  console.log(`${stat.index_name}: ${stat.index_size} (${stat.tuple_count} tuples)`);
  if (stat.hnsw_m) {
    console.log(`  HNSW: m=${stat.hnsw_m}, ef_construction=${stat.hnsw_ef_construction}`);
  }
}

// Verify HNSW usage in queries
const embedding = await embeddings.embed('test query');
const queryPlan = await observer.explainVectorQuery(embedding);
console.log('Uses HNSW:', queryPlan.uses_hnsw);
console.log('Estimated cost:', queryPlan.estimated_cost);
```

## Migration Guide

### Upgrading Existing Databases to HNSW

If you have an existing database using IVFFlat indexes:

1. **Backup your database** before proceeding
2. **Run migration during low-traffic period** (index rebuild locks tables)
3. **Execute migration script**:
   ```bash
   psql -f src/db/migrations/001-hnsw-upgrade.sql
   ```
4. **Monitor build progress**:
   ```sql
   SELECT * FROM pg_stat_progress_create_index;
   ```
5. **Verify indexes created**:
   ```typescript
   const health = await observer.getIndexHealth();
   console.log(health);
   ```

**Rollback**: If issues occur, re-run schema.sql with IVFFlat indexes (git revert to previous schema).

## Test Suite

The project has a comprehensive test suite with 2,000+ lines of tests covering:
- `tests/mesh.test.ts` - Core mesh functionality
- `tests/agent.test.ts` - Agent registration and subscriptions
- `tests/error-handling.test.ts` - Error handling and recovery
- `tests/resource-leaks.test.ts` - Resource cleanup and memory management
- `tests/retry-circuit-breaker.test.ts` - Resilience patterns
- `tests/security-fixes.test.ts` - SQL injection prevention and security
- `tests/transactions.test.ts` - Transaction safety and ACID guarantees
- `test/conversational-agent.test.ts` - Conversational agent interface

Run tests with: `npm test`

## Production Features (Recently Added)

### Security & Reliability
- **SQL injection prevention**: All queries use parameterized statements
- **Resource leak protection**: Automatic cleanup of connections, subscriptions, and timers
- **Error handling**: Comprehensive error classes with context (InitializationError, StorageError, EmbeddingError, ValidationError, TimeoutError, etc.)
- **Retry/circuit breaker**: Resilience patterns for external calls
- **Transaction safety**: Proper transaction boundaries and rollback

### Observability
- **OpenTelemetry tracing**: Full distributed tracing support with spans for mesh operations, embeddings, and queries
- **Token tracking**: Automatic cost estimation and usage tracking for LLM calls (supports Claude, GPT-4, etc.)
- **Performance monitoring**: HNSW index health checks, query plan analysis

### Human-in-the-Loop (HITL)
- **Approval workflows**: Production-ready approval system with `ApprovalManager`
- **Sensitivity levels**: low, medium, high, critical
- **Approval policies**: Timeout handling, escalation, quorum requirements
- **Notification system**: Pluggable notification handlers

### Model Context Protocol (MCP)
- **MCP server**: Expose mesh capabilities as MCP tools
- **MCP client**: Connect to other MCP servers
- **MCP tools**: Pre-built tools for task management, agent coordination

### CLI Interface
- **Interactive CLI**: Beautiful terminal interface with `mesh` command
- **Commands**: init, status, emit, query, agent commands
- **Progress visualization**: CLI progress bars, spinners, formatted output

### Embedding Improvements
- **HNSW indexing**: Upgraded from IVFFlat to HNSW for 2-5x faster vector queries
- **Configurable HNSW**: Tune m, ef_construction, ef_search parameters
- **Better models**: Support for gte-small (384 dims), with upgrade path to cloud embeddings
- **Migration scripts**: Tools to re-embed existing events with new models

## Future Improvements

Current limitations noted in IMPLEMENTATION.md:
- Live queries use polling fallback instead of true reactive (PGlite limitation)
- Simplified transaction handling (not using full PGlite transaction API)
- Hash-based embedding fallback is crude (better fallback needed)
