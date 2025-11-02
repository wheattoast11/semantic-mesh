# Error Recovery & Resilience Guide

## Overview

The zero system implements comprehensive error recovery mechanisms across all layers. This guide documents the error handling strategy, recovery procedures, and failure modes.

## Error Handling Architecture

```
┌─────────────────────────────────────────┐
│         Application Layer               │
│  - Input validation                     │
│  - Business logic errors                │
│  - User-friendly messages                │
└────────────┬────────────────────────────┘
             │
┌────────────▼────────────────────────────┐
│         Network Layer                   │
│  - Connection failures                  │
│  - Timeout handling                     │
│  - Retry with exponential backoff       │
│  - Circuit breaker pattern              │
└────────────┬────────────────────────────┘
             │
┌────────────▼────────────────────────────┐
│         Storage Layer                   │
│  - Transaction rollback                 │
│  - Constraint violations                │
│  - State corruption detection           │
│  - Automatic recovery                   │
└────────────┬────────────────────────────┘
             │
┌────────────▼────────────────────────────┐
│         System Layer                    │
│  - Process crashes                      │
│  - Resource exhaustion                  │
│  - Graceful degradation                 │
└─────────────────────────────────────────┘
```

## Already Implemented Recovery Mechanisms

### 1. Retry with Exponential Backoff (semantic-mesh)

**Location**: `src/core/retry.ts`

**Usage**:
```typescript
import { withRetry, DEFAULT_RETRY_POLICY } from '@terminals-tech/semantic-mesh';

const result = await withRetry(
  async () => await unreliableOperation(),
  {
    maxAttempts: 3,
    initialDelay: 1000,    // 1s
    maxDelay: 10000,       // 10s
    backoffMultiplier: 2,  // Exponential
    retryableErrors: [NetworkError, TimeoutError],
  }
);
```

**Applied to**:
- WebSocket connections (CLI ↔ Server)
- HTTP requests (health checks, API calls)
- Database queries (transient failures)
- LLM API calls (rate limits, timeouts)

### 2. Circuit Breaker Pattern (semantic-mesh)

**Location**: `src/core/circuit-breaker.ts`

**States**:
- **CLOSED**: Normal operation, all requests pass through
- **OPEN**: Too many failures, reject requests immediately
- **HALF_OPEN**: Testing if service recovered

**Configuration**:
```typescript
const breaker = new CircuitBreaker('lmstudio-api', {
  failureThreshold: 5,      // Open after 5 failures
  successThreshold: 2,      // Close after 2 successes
  timeout: 30000,           // 30s timeout per request
  resetTimeout: 60000,      // Try again after 60s
  monitoringPeriod: 10000,  // 10s monitoring window
});
```

**Applied to**:
- LMStudio API calls
- Local embedding generation
- External service integrations

### 3. Automatic Reconnection (ZeroClient)

**Location**: `/Users/terminals/Downloads/zero/src/cli.ts`

**Strategy**:
```typescript
private async handleDisconnect(): Promise<void> {
  if (this.retryCount >= 3) {
    // Give up after 3 attempts
    throw new Error('Max reconnection attempts reached');
  }

  // Exponential backoff: 1s, 2s, 4s
  const delay = Math.pow(2, this.retryCount) * 1000;
  await new Promise(resolve => setTimeout(resolve, delay));

  this.retryCount++;
  await this.connect(); // Reconnect with same room
}
```

**Triggers**:
- WebSocket connection lost
- Server becomes unreachable
- Network partition

### 4. Graceful Shutdown (ZeroServer)

**Location**: `/Users/terminals/Downloads/semantic-mesh 4/src/zero/server.ts`

**Process**:
1. Stop accepting new connections
2. Wait for in-flight operations (max 5s)
3. Close all WebSocket connections
4. Save room state to Mesh
5. Close database connections
6. Exit with code 0

**Handlers**:
```typescript
process.on('SIGTERM', async () => {
  await this.stop();
  process.exit(0);
});

process.on('SIGINT', async () => {
  await this.stop();
  process.exit(0);
});
```

### 5. State Corruption Detection (Mesh)

**Location**: `src/core/mesh.ts`

**Mechanisms**:
- Database constraints prevent invalid states
- Foreign key constraints ensure referential integrity
- Check constraints validate data ranges
- Unique constraints prevent duplicates

**Example**:
```sql
CONSTRAINT valid_claim CHECK (
  (type = 'task_pending' AND claimed_by IS NULL) OR
  (type IN ('task_claimed', 'task_completed') AND claimed_by IS NOT NULL)
)
```

### 6. Transaction Rollback (PGlite)

**Location**: `src/storage/pglite.ts`

**Pattern**:
```typescript
try {
  await db.query('BEGIN');
  await db.query('INSERT INTO events ...');
  await db.query('UPDATE agents ...');
  await db.query('COMMIT');
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
}
```

**Applied to**:
- Task claiming (atomic)
- Room state updates
- Session lifecycle transitions

## Error Recovery Procedures

### Server Crash Recovery

**Symptom**: Server process dies unexpectedly

**Automatic Recovery**:
1. Process manager (pm2) detects crash
2. Restarts server automatically
3. Server loads room state from PGlite
4. Clients reconnect automatically (exponential backoff)
5. Sessions resume from last saved state

**Setup pm2**:
```bash
npm install -g pm2
pm2 start zero-server --name zero -- --port 7331
pm2 save
pm2 startup
```

**pm2 config** (`ecosystem.config.js`):
```javascript
module.exports = {
  apps: [{
    name: 'zero-server',
    script: './bin/zero-server',
    args: '--port 7331 --log-level info',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production'
    }
  }]
};
```

### Network Partition Recovery

**Symptom**: Client loses connection to server

**Recovery Steps**:
1. Client detects disconnect (ping timeout)
2. Wait 1 second
3. Attempt reconnection
4. If fails, wait 2 seconds and retry
5. If fails, wait 4 seconds and retry
6. If all retries fail, prompt user to:
   - Switch to in-process mode, OR
   - Manually restart server

**Manual intervention**:
```bash
# Check server status
zero-server --status

# Restart if needed
zero-server --stop
zero-server --daemon
```

### Database Corruption Recovery

**Symptom**: PGlite database file corrupted

**Detection**:
```typescript
try {
  await mesh.initialize();
} catch (error) {
  if (error.message.includes('corrupt')) {
    // Database corruption detected
    await this.recoverFromBackup();
  }
}
```

**Recovery**:
1. Stop server
2. Restore from last backup:
```bash
cp ~/.zero/backups/latest.dump ~/.zero/data/room-default/
```
3. Restart server
4. Verify integrity:
```bash
sqlite3 ~/.zero/data/room-default/db.sqlite "PRAGMA integrity_check;"
```

**Backup strategy**:
```bash
# Automated daily backups (cron)
0 2 * * * /usr/local/bin/zero-backup.sh
```

**Backup script**:
```bash
#!/bin/bash
BACKUP_DIR=~/.zero/backups
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

# Create backup
cp -r ~/.zero/data $BACKUP_DIR/$TIMESTAMP

# Keep last 7 days
find $BACKUP_DIR -type d -mtime +7 -exec rm -rf {} \;
```

### Memory Exhaustion Recovery

**Symptom**: Server using >90% memory

**Detection**:
```typescript
const memUsage = process.memoryUsage();
if (memUsage.heapUsed / memUsage.heapTotal > 0.9) {
  // Memory pressure detected
  await this.freeMemory();
}
```

**Recovery**:
1. **Clear caches**:
```typescript
this.chunkCache.clear();
this.semanticCache.clear();
```

2. **Close idle rooms**:
```typescript
const inactive = await roomManager.getInactiveRooms(30 * 60 * 1000); // 30 min
for (const room of inactive) {
  await roomManager.closeRoom(room.id);
}
```

3. **Force garbage collection** (if enabled with `--expose-gc`):
```typescript
global.gc?.();
```

4. **Restart if critical**:
```typescript
if (memUsage.heapUsed > 1.5 * 1024 * 1024 * 1024) { // 1.5GB
  console.error('Critical memory usage, restarting...');
  process.exit(1); // pm2 will restart
}
```

### LMStudio Connection Failure

**Symptom**: Can't connect to LMStudio (http://localhost:1234)

**Recovery**:
1. Circuit breaker opens (after 5 failures)
2. Requests rejected immediately
3. After 60s, circuit enters half-open
4. Test request sent
5. If success, circuit closes
6. If failure, circuit reopens

**Manual recovery**:
```bash
# Check LMStudio status
curl http://localhost:1234/v1/models

# Restart LMStudio if needed
# ... (LMStudio doesn't have CLI restart, use GUI)

# Force circuit breaker reset (if needed)
# This would require adding an admin API endpoint
curl -X POST http://localhost:7331/admin/reset-circuit-breaker/lmstudio
```

## Failure Modes & Mitigations

### Failure Mode Matrix

| Failure | Detection | Recovery | Data Loss | Downtime |
|---------|-----------|----------|-----------|----------|
| Server crash | pm2 heartbeat | Auto-restart | None | <5s |
| Network partition | Ping timeout | Auto-reconnect | None | <10s |
| DB corruption | Integrity check | Restore backup | <1 day | ~1min |
| Memory exhaustion | Heap monitoring | Clear caches | None | <1s |
| LMStudio down | Health check | Circuit breaker | None | 0s |
| Disk full | Write failure | Alert + cleanup | None | Manual |

### Graceful Degradation

**Principle**: System continues operating at reduced capacity rather than failing completely.

**Examples**:

1. **No LMStudio → In-process mode**:
```typescript
if (!lmstudioAvailable) {
  console.warn('LMStudio unavailable, falling back to in-process mode');
  return new SimpleSemanticField(constitution, models);
}
```

2. **No embeddings → Hash fallback**:
```typescript
try {
  return await transformersEmbedding(text);
} catch (error) {
  console.warn('Transformers unavailable, using hash fallback');
  return hashBasedEmbedding(text);
}
```

3. **Cache miss → Compute**:
```typescript
const cached = this.cache.get(key);
if (cached) return cached;

// Cache miss, compute fresh
const result = await expensiveOperation();
this.cache.set(key, result);
return result;
```

## Monitoring & Alerts

### Health Checks

**Endpoints**:
```bash
# Liveness (is server running?)
curl http://localhost:7331/health
# Expected: {"status": "ok"}

# Readiness (is server ready?)
curl http://localhost:7331/status
# Expected: {"rooms": 5, "uptime": 3600, ...}
```

**Integration**:
- Kubernetes: liveness/readiness probes
- Docker: healthcheck directive
- pm2: health monitoring

### Error Metrics

**Track**:
- Error rate (errors/minute)
- Error types (network, DB, validation)
- Recovery success rate
- Reconnection attempts
- Circuit breaker state changes

**Implementation** (using OpenTelemetry):
```typescript
import { getTracer } from '@terminals-tech/semantic-mesh';

const meter = getTracer().getMeter('zero-server');
const errorCounter = meter.createCounter('errors', {
  description: 'Number of errors by type',
});

try {
  await operation();
} catch (error) {
  errorCounter.add(1, {
    errorType: error.constructor.name,
    severity: error.severity || 'unknown',
  });
  throw error;
}
```

### Alerts

**Critical alerts** (page on-call):
- Server down >1 minute
- Memory usage >90% for >5 minutes
- Error rate >100/minute
- Database corruption detected

**Warning alerts** (email/Slack):
- Error rate >10/minute
- Circuit breaker opened
- Reconnection attempts >10/minute
- Disk usage >80%

## Testing Error Recovery

### Unit Tests

**Test retry logic**:
```typescript
test('retries on transient failure', async () => {
  let attempts = 0;
  const operation = async () => {
    attempts++;
    if (attempts < 3) throw new NetworkError('Transient');
    return 'success';
  };

  const result = await withRetry(operation, { maxAttempts: 3 });
  expect(result).toBe('success');
  expect(attempts).toBe(3);
});
```

**Test circuit breaker**:
```typescript
test('opens circuit after failures', async () => {
  const breaker = new CircuitBreaker('test', { failureThreshold: 3 });

  // Trigger failures
  for (let i = 0; i < 3; i++) {
    await expect(breaker.execute(() => Promise.reject('fail'))).rejects.toThrow();
  }

  // Circuit should be open
  expect(breaker.getState()).toBe('OPEN');

  // Requests should be rejected immediately
  await expect(breaker.execute(() => Promise.resolve('ok'))).rejects.toThrow(CircuitOpenError);
});
```

### Integration Tests

**Test crash recovery**:
```bash
# Start server
zero-server --daemon

# Kill server
kill $(cat ~/.zero/server.pid)

# Verify auto-restart (if using pm2)
sleep 5
curl http://localhost:7331/health
```

**Test network partition**:
```typescript
test('client reconnects after network partition', async () => {
  const client = new ZeroClient('ws://localhost:7331');
  await client.connect();

  // Simulate network partition
  server.close();

  // Wait for reconnection
  await sleep(5000);

  // Verify client reconnected
  expect(client.isConnected()).toBe(true);
});
```

## Best Practices

1. **Always use try/catch** for async operations
2. **Validate inputs** before processing
3. **Use transactions** for multi-step operations
4. **Implement timeouts** for all network calls
5. **Log errors** with context (user ID, operation, timestamp)
6. **Monitor error rates** and set up alerts
7. **Test failure scenarios** in staging
8. **Document recovery procedures** for ops team
9. **Implement health checks** for all external dependencies
10. **Use circuit breakers** for unreliable services

## References

- [Microsoft Azure Error Handling](https://docs.microsoft.com/en-us/azure/architecture/best-practices/transient-faults)
- [AWS Well-Architected Framework: Reliability](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html)
- [Circuit Breaker Pattern (Martin Fowler)](https://martinfowler.com/bliki/CircuitBreaker.html)
- [Retry Pattern (Microsoft)](https://docs.microsoft.com/en-us/azure/architecture/patterns/retry)
