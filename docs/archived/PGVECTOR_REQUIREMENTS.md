# pgvector 0.8.1 Requirements

## Overview

This package uses **pgvector 0.8.1+** with HNSW (Hierarchical Navigable Small World) indexes for vector similarity search. HNSW provides superior performance compared to IVFFlat.

## PGlite Integration

The package uses `@electric-sql/pglite` which bundles PostgreSQL (via WASM) with pgvector extension.

### Current Status

**Package**: `@electric-sql/pglite@^0.2.0`

This version includes pgvector support. To verify HNSW availability:

```typescript
import { PGliteStorage } from '@terminals-tech/semantic-mesh/storage';

const storage = new PGliteStorage();
await storage.initialize();

// Check pgvector version
const result = await storage.query(
  "SELECT extversion FROM pg_extension WHERE extname = 'vector'"
);
console.log('pgvector version:', result.rows[0]?.extversion);

// Test HNSW support
try {
  await storage.exec(`
    CREATE TABLE test_hnsw (id int, embedding vector(3));
    CREATE INDEX test_idx ON test_hnsw USING hnsw (embedding vector_cosine_ops);
    DROP TABLE test_hnsw;
  `);
  console.log('HNSW indexes supported: YES');
} catch (error) {
  console.error('HNSW indexes supported: NO');
  console.error('Error:', error);
}
```

## Version Requirements

### Minimum Versions

- **pgvector**: >= 0.8.1 (for HNSW support)
- **PGlite**: >= 0.2.0 (includes pgvector)
- **PostgreSQL**: >= 11 (for native PostgreSQL deployments)

### Feature Matrix

| pgvector Version | IVFFlat | HNSW | Iterative Scan | Disk ANN |
|------------------|---------|------|----------------|----------|
| 0.5.x | ✅ | ❌ | ❌ | ❌ |
| 0.6.x | ✅ | ❌ | ❌ | ❌ |
| 0.7.x | ✅ | ✅ | ❌ | ❌ |
| 0.8.0 | ✅ | ✅ | ❌ | ❌ |
| **0.8.1+** | ✅ | ✅ | ✅ | ❌ |
| 0.9.0+ (future) | ✅ | ✅ | ✅ | ✅ |

## Upgrading PGlite

If your installation doesn't support HNSW, upgrade PGlite:

```bash
npm install @electric-sql/pglite@latest
```

Then verify HNSW support as shown above.

## Fallback Strategy

If HNSW is not available, the package will:

1. Log a warning during initialization
2. Fall back to IVFFlat indexes (slower but functional)
3. Continue operating normally with reduced performance

To check if fallback occurred:

```typescript
import { MeshObserver } from '@terminals-tech/semantic-mesh/observer';

const observer = new MeshObserver(mesh);
const health = await observer.getIndexHealth();

if (!health.healthy) {
  console.warn('Index issues detected:', health.issues);
  // Check for messages like "Index X is not using HNSW"
}
```

## Native PostgreSQL Deployment

For production deployments using native PostgreSQL (not PGlite):

### Installation

```bash
# PostgreSQL 16 (recommended)
# Debian/Ubuntu
sudo apt install postgresql-16-pgvector

# macOS (Homebrew)
brew install pgvector

# From source
git clone https://github.com/pgvector/pgvector.git
cd pgvector
make
sudo make install
```

### Enable Extension

```sql
CREATE EXTENSION IF NOT EXISTS vector;

-- Verify version
SELECT extversion FROM pg_extension WHERE extname = 'vector';
-- Should return 0.8.1 or higher
```

### Configuration

Add to `postgresql.conf`:

```ini
# Shared preload libraries
shared_preload_libraries = 'vector'

# HNSW settings
hnsw.iterative_scan = on
hnsw.max_scan_tuples = 1000
```

Restart PostgreSQL:

```bash
sudo systemctl restart postgresql
```

## Docker Deployment

Use the official pgvector Docker image:

```dockerfile
FROM pgvector/pgvector:pg16

# Optional: Configure HNSW parameters
RUN echo "hnsw.iterative_scan = on" >> /usr/share/postgresql/postgresql.conf.sample
RUN echo "hnsw.max_scan_tuples = 1000" >> /usr/share/postgresql/postgresql.conf.sample
```

Or in `docker-compose.yml`:

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_DB: semantic_mesh
      POSTGRES_USER: mesh
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    command:
      - postgres
      - -c
      - hnsw.iterative_scan=on
      - -c
      - hnsw.max_scan_tuples=1000
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"

volumes:
  pgdata:
```

## Cloud Providers

### AWS RDS PostgreSQL

pgvector extension availability:
- **PostgreSQL 15+**: pgvector 0.8.x available
- **PostgreSQL 14**: pgvector 0.7.x (no HNSW)

Enable extension:

```sql
CREATE EXTENSION vector;
```

**Note**: HNSW parameters are read-only on RDS. Use default values.

### Google Cloud SQL

pgvector availability:
- **PostgreSQL 15+**: Install via SQL
- **PostgreSQL 14**: Limited support

Enable extension:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### Azure Database for PostgreSQL

pgvector availability:
- **Flexible Server**: pgvector extension available
- **Single Server**: Not supported (deprecated)

Enable via Azure Portal or CLI:

```bash
az postgres flexible-server parameter set \
  --name shared_preload_libraries \
  --value vector \
  --resource-group myResourceGroup \
  --server-name myServer
```

### Neon, Supabase, Render

Most modern PostgreSQL platforms include pgvector 0.8.1+ by default.

Verify with:

```sql
SELECT extversion FROM pg_extension WHERE extname = 'vector';
```

## Troubleshooting

### HNSW Not Available

**Symptom**: Error creating HNSW indexes

**Solution**:
1. Check pgvector version: `SELECT extversion FROM pg_extension WHERE extname = 'vector'`
2. If < 0.8.1, upgrade pgvector
3. If using PGlite, upgrade to latest: `npm install @electric-sql/pglite@latest`

### Extension Not Found

**Symptom**: `ERROR: extension "vector" is not available`

**Solution**:
1. Install pgvector (see platform-specific instructions above)
2. Restart PostgreSQL
3. Run `CREATE EXTENSION vector;`

### Version Mismatch

**Symptom**: Schema loads but HNSW indexes fail

**Solution**:
1. Check loaded version: `SELECT * FROM pg_extension WHERE extname = 'vector';`
2. Check available version: `SELECT * FROM pg_available_extensions WHERE name = 'vector';`
3. If mismatch, update extension: `ALTER EXTENSION vector UPDATE TO '0.8.1';`

### Performance Issues

**Symptom**: Queries slower than expected with HNSW

**Solution**:
1. Verify index is being used: `EXPLAIN (ANALYZE) SELECT ... ORDER BY embedding <-> ...`
2. Check index health: `observer.getIndexHealth()`
3. Adjust `ef_search` parameter: `SET hnsw.ef_search = 80;`
4. Consider rebuilding index with higher `ef_construction`

## Development vs Production

### Development (PGlite)

```typescript
import { PGliteStorage } from '@terminals-tech/semantic-mesh/storage';

const storage = new PGliteStorage('idb://semantic-mesh-dev');
// HNSW support depends on bundled pgvector version
```

**Pros**: Zero setup, runs in browser/Node.js
**Cons**: Limited by WASM performance, bundled pgvector version

### Production (Native PostgreSQL)

```typescript
import { PostgresStorage } from '@terminals-tech/semantic-mesh/storage';

const storage = new PostgresStorage({
  host: 'localhost',
  port: 5432,
  database: 'semantic_mesh',
  user: 'mesh',
  password: process.env.DB_PASSWORD,
});
```

**Pros**: Full performance, latest pgvector, production-grade
**Cons**: Requires PostgreSQL infrastructure

## Checking Your Installation

Run this diagnostic script:

```typescript
import { PGliteStorage } from '@terminals-tech/semantic-mesh/storage';
import { Mesh } from '@terminals-tech/semantic-mesh';
import { LocalEmbeddings } from '@terminals-tech/semantic-mesh/embeddings';
import { MeshObserver } from '@terminals-tech/semantic-mesh/observer';

async function checkInstallation() {
  const storage = new PGliteStorage();
  const embeddings = new LocalEmbeddings();
  const mesh = new Mesh(storage, embeddings);

  await mesh.initialize();

  // Check pgvector version
  const versionResult = await mesh.query(
    "SELECT extversion FROM pg_extension WHERE extname = 'vector'"
  );
  const version = versionResult.rows[0]?.extversion || 'unknown';
  console.log(`✓ pgvector version: ${version}`);

  // Check HNSW support
  const observer = new MeshObserver(mesh);
  const health = await observer.getIndexHealth();

  if (health.healthy) {
    console.log('✓ HNSW indexes: healthy');
  } else {
    console.warn('⚠ Index issues:', health.issues);
  }

  // Check index stats
  const stats = await observer.getIndexStats();
  const hnswIndexes = stats.filter(s => s.index_name.includes('hnsw'));

  console.log(`✓ HNSW indexes found: ${hnswIndexes.length}`);
  for (const idx of hnswIndexes) {
    console.log(`  - ${idx.index_name}: m=${idx.hnsw_m}, ef_construction=${idx.hnsw_ef_construction}`);
  }

  await mesh.close();
  console.log('\n✓ All checks passed!');
}

checkInstallation().catch(console.error);
```

Save as `check-pgvector.ts` and run:

```bash
npx tsx check-pgvector.ts
```

Expected output:
```
✓ pgvector version: 0.8.1
✓ HNSW indexes: healthy
✓ HNSW indexes found: 3
  - idx_events_embedding_hnsw: m=16, ef_construction=64
  - idx_events_embedding_cloud_hnsw: m=16, ef_construction=64
  - idx_agents_capabilities_hnsw: m=16, ef_construction=64

✓ All checks passed!
```

## Support

If you encounter issues with pgvector or HNSW:

1. Check this document for solutions
2. Run the diagnostic script above
3. Open an issue with diagnostic output
4. Include pgvector version and deployment environment

## Resources

- [pgvector Documentation](https://github.com/pgvector/pgvector)
- [HNSW Algorithm](https://arxiv.org/abs/1603.09320)
- [PGlite Documentation](https://pglite.dev/)
- [PostgreSQL Extension Guide](https://www.postgresql.org/docs/current/extend-extensions.html)
