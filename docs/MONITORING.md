# Zero Monitoring & Observability Guide

## Overview

The zero system includes comprehensive observability through OpenTelemetry integration, token tracking, cost monitoring, and performance metrics. This guide covers how to instrument, monitor, and troubleshoot zero deployments.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                  Monitoring Stack                        │
│                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ OpenTelemetry│  │ Token Tracker│  │ Budget Manager│ │
│  │   Tracing    │  │  (Cost Est.) │  │  (Limits)    │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  │
│         │                  │                  │          │
│         ▼                  ▼                  ▼          │
│  ┌─────────────────────────────────────────────────┐   │
│  │              Zero Components                     │   │
│  │  • Server (rooms, sessions, operations)         │   │
│  │  • CLI (commands, navigation, UI)               │   │
│  │  • Memory (consolidation, constitution)         │   │
│  │  • Mesh (semantic field, embeddings, DB)        │   │
│  └─────────────────────────────────────────────────┘   │
│                                                          │
│         │                  │                  │          │
│         ▼                  ▼                  ▼          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │    Jaeger    │  │  Prometheus  │  │   Grafana    │  │
│  │  (Traces)    │  │  (Metrics)   │  │ (Dashboards) │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
└─────────────────────────────────────────────────────────┘
```

## Quick Start

### 1. Enable Tracing

```typescript
import { initializeTracing, PRODUCTION_TRACING_CONFIG } from '@terminals-tech/semantic-mesh';

// Start tracing
await initializeTracing({
  ...PRODUCTION_TRACING_CONFIG,
  serviceName: 'zero-server',
  endpoint: 'http://localhost:4318/v1/traces', // OTLP endpoint
});
```

### 2. Start Jaeger (for local development)

```bash
docker run -d --name jaeger \
  -e COLLECTOR_OTLP_ENABLED=true \
  -p 16686:16686 \
  -p 4318:4318 \
  jaegertracing/all-in-one:latest

# View traces at http://localhost:16686
```

### 3. Instrument Your Code

```typescript
import { withSpan } from '@terminals-tech/semantic-mesh';

async function processOperation(operation: Operation): Promise<Effects> {
  return await withSpan('zero.operation.process', async (span) => {
    span.setAttribute('operation.type', operation.type);
    span.setAttribute('operation.target', operation.target);

    const effects = await field.propagate({ operation, tokens: 1000 });

    span.setAttribute('tokens.used', effects.tokens_used);
    span.setAttribute('chunks.modified', effects.modified.length);

    return effects;
  });
}
```

## OpenTelemetry Tracing

### Configuration

```typescript
import {
  initializeTracing,
  DEVELOPMENT_TRACING_CONFIG,
  PRODUCTION_TRACING_CONFIG
} from '@terminals-tech/semantic-mesh';

// Development (console exporter, verbose logging)
await initializeTracing(DEVELOPMENT_TRACING_CONFIG);

// Production (OTLP exporter, sampled traces)
await initializeTracing({
  ...PRODUCTION_TRACING_CONFIG,
  serviceName: 'zero-server',
  endpoint: process.env.OTLP_ENDPOINT || 'http://localhost:4318/v1/traces',
  sampleRate: 0.1, // Sample 10% of traces
});

// Custom configuration
await initializeTracing({
  serviceName: 'zero-cli',
  enabled: true,
  exporterType: 'otlp',
  endpoint: 'https://api.honeycomb.io/v1/traces',
  headers: {
    'x-honeycomb-team': process.env.HONEYCOMB_API_KEY,
  },
  sampleRate: 1.0, // Sample all traces in CLI
  logLevel: 'info',
});
```

### Instrumentation Points

#### Server Operations

```typescript
import { withSpan, SPAN_NAMES } from '@terminals-tech/semantic-mesh';

class ZeroServer {
  async handleOperation(ws: WebSocket, msg: OperationMessage): Promise<void> {
    return await withSpan(SPAN_NAMES.OPERATION, async (span) => {
      span.setAttribute('room.id', this.getRoomId(ws));
      span.setAttribute('operation.type', msg.data.operation.type);

      try {
        const effects = await this.processOperation(msg.data.operation);
        span.setAttribute('operation.status', 'success');
        span.setAttribute('tokens.used', effects.tokens_used);
      } catch (error) {
        span.setAttribute('operation.status', 'error');
        span.recordException(error as Error);
        throw error;
      }
    });
  }
}
```

#### Semantic Field Operations

```typescript
class MeshSemanticField {
  async bound_context(operation: Operation): Promise<BoundedContext> {
    return await withSpan('zero.semantic.bound_context', async (span) => {
      span.setAttribute('operation.type', operation.type);

      // Context bounding with sub-spans
      const focus = await withSpan('zero.semantic.focus', async () => {
        return await this.loadFocusChunks(operation);
      });

      const peripheral = await withSpan('zero.semantic.peripheral', async () => {
        return await this.loadPeripheralChunks(operation);
      });

      span.setAttribute('chunks.focus', focus.length);
      span.setAttribute('chunks.peripheral', peripheral.length);
      span.setAttribute('tokens.total', this.estimateTokens(focus, peripheral));

      return { focus, peripheral, constraints, aperture, coordinate };
    });
  }
}
```

#### Memory Consolidation

```typescript
class ConsolidationService {
  async consolidate(): Promise<ConsolidationResult> {
    return await withSpan('zero.memory.consolidate', async (span) => {
      // Query events
      const events = await withSpan('zero.memory.query', async (subspan) => {
        const results = await this.querySuccessfulEvents(100);
        subspan.setAttribute('events.count', results.length);
        return results;
      });

      // Cluster (DBSCAN)
      const ripples = await withSpan('zero.memory.cluster', async (subspan) => {
        const clusters = await this.clusterBySemanticSimilarity(events);
        subspan.setAttribute('ripples.count', clusters.length);
        return clusters;
      });

      // Generate training examples
      const examples = await withSpan('zero.memory.extract', async (subspan) => {
        const exs = ripples.flatMap(this.extractOperationSequence);
        subspan.setAttribute('examples.count', exs.length);
        return exs;
      });

      span.setAttribute('consolidation.ripples', ripples.length);
      span.setAttribute('consolidation.examples', examples.length);

      return { rippleCount: ripples.length, exampleCount: examples.length };
    });
  }
}
```

### Trace Context Propagation

Traces are automatically propagated across WebSocket messages:

```typescript
import { getTraceContext, injectTraceContext } from '@terminals-tech/semantic-mesh';

// Client: Inject trace context into message
const context = getTraceContext();
ws.send(JSON.stringify({
  type: 'operation',
  id: uuid(),
  data: { operation },
  traceContext: context, // W3C Trace Context
}));

// Server: Extract and continue trace
const extractedContext = extractTraceContext(msg.traceContext);
await withSpan('zero.server.handle', async (span) => {
  // This span will be a child of the client's span
  await this.handleOperation(msg);
}, { parentContext: extractedContext });
```

## Token Tracking & Cost Estimation

### Automatic Token Tracking

```typescript
import { globalTokenTracker, MODEL_PRICING } from '@terminals-tech/semantic-mesh';

// Track tokens automatically
async function callLLM(prompt: string, model: string): Promise<string> {
  const inputTokens = estimateTokens(prompt);

  const response = await llmClient.generate(prompt);
  const outputTokens = estimateTokens(response);

  // Record usage
  globalTokenTracker.recordUsage({
    entityType: 'agent',
    entityId: this.agentId,
    model: model,
    tokensInput: inputTokens,
    tokensOutput: outputTokens,
  });

  return response;
}

// Get metrics
const metrics = globalTokenTracker.getMetrics('agent', agentId);
console.log(`Tokens used: ${metrics.tokensTotal}`);
console.log(`Estimated cost: $${metrics.estimatedCost.toFixed(4)}`);
```

### Model Pricing

Built-in pricing for common models:

```typescript
import { MODEL_PRICING } from '@terminals-tech/semantic-mesh';

console.log(MODEL_PRICING['claude-3-5-sonnet-20241022']);
// {
//   inputPerToken: 0.000003,  // $3/M input tokens
//   outputPerToken: 0.000015, // $15/M output tokens
//   contextWindow: 200000
// }

// Custom pricing
const customPricing = {
  'llama-3.3-70b': {
    inputPerToken: 0.0, // Free local model
    outputPerToken: 0.0,
    contextWindow: 128000,
  }
};
```

### Token Budget Management

```typescript
import { BudgetManager } from '@terminals-tech/semantic-mesh';

// Create budget manager
const budgetManager = new BudgetManager({
  maxTokensPerHour: 100000,
  maxCostPerHour: 1.0, // $1/hour
  maxTokensPerDay: 500000,
  maxCostPerDay: 10.0, // $10/day
});

// Check budget before operation
async function processWithBudget(operation: Operation): Promise<Effects> {
  const estimatedTokens = estimateOperationTokens(operation);
  const estimatedCost = estimatedTokens * MODEL_PRICING[model].inputPerToken;

  // Check budget
  if (!budgetManager.canConsume(estimatedTokens, estimatedCost)) {
    const status = budgetManager.getStatus();
    throw new BudgetExceededError(
      `Budget exceeded: ${status.tokensUsed}/${status.maxTokens} tokens, ` +
      `$${status.costUsed.toFixed(2)}/$${status.maxCost.toFixed(2)}`
    );
  }

  // Consume budget
  budgetManager.consume(estimatedTokens, estimatedCost);

  // Process operation
  return await field.propagate({ operation, tokens: estimatedTokens });
}
```

### Multi-Entity Budget Tracking

```typescript
import { MultiBudgetManager } from '@terminals-tech/semantic-mesh';

// Track budgets per agent
const budgets = new MultiBudgetManager();

// Set per-agent budgets
budgets.setBudget('agent-1', {
  maxTokensPerHour: 50000,
  maxCostPerHour: 0.5,
});

budgets.setBudget('agent-2', {
  maxTokensPerHour: 100000,
  maxCostPerHour: 1.0,
});

// Check and consume
if (budgets.canConsume('agent-1', tokens, cost)) {
  budgets.consume('agent-1', tokens, cost);
}

// Get status
const status = budgets.getStatus('agent-1');
console.log(`Agent 1: ${status.tokensUsed}/${status.maxTokens} tokens`);
```

## Rate Limiting

### Per-Entity Rate Limiting

```typescript
import { MultiEntityRateLimiter, RateLimitError } from '@terminals-tech/semantic-mesh';

// Create rate limiter
const rateLimiter = new MultiEntityRateLimiter({
  maxRequests: 100,
  windowMs: 60000, // 100 requests per minute
});

// Check and consume
async function processRequest(userId: string, request: Request): Promise<Response> {
  try {
    await rateLimiter.checkAndConsume(userId);
  } catch (error) {
    if (error instanceof RateLimitError) {
      const status = rateLimiter.getStatus(userId);
      throw new Error(
        `Rate limit exceeded. Reset in ${status.resetInMs}ms. ` +
        `Limit: ${status.limit}, Remaining: ${status.remaining}`
      );
    }
    throw error;
  }

  return await handleRequest(request);
}
```

## Zero-Specific Metrics

### Server Metrics

```typescript
interface ZeroServerMetrics {
  rooms: {
    total: number;
    active: number;
    idle: number;
  };
  clients: {
    total: number;
    connected: number;
    disconnected: number;
  };
  operations: {
    total: number;
    pending: number;
    completed: number;
    failed: number;
  };
  memory: {
    heapUsed: number;
    heapTotal: number;
    external: number;
  };
  uptime: number;
}

// Expose metrics endpoint
app.get('/metrics', async (req, res) => {
  const metrics: ZeroServerMetrics = {
    rooms: {
      total: this.rooms.size,
      active: this.getActiveRooms().length,
      idle: this.getIdleRooms().length,
    },
    clients: {
      total: this.clients.size,
      connected: this.getConnectedClients().length,
      disconnected: this.getDisconnectedClients().length,
    },
    operations: await this.getOperationStats(),
    memory: process.memoryUsage(),
    uptime: process.uptime(),
  };

  res.json(metrics);
});
```

### Semantic Field Metrics

```typescript
interface SemanticFieldMetrics {
  chunks: {
    total: number;
    indexed: number;
    unindexed: number;
  };
  position: SemanticCoordinate;
  history: {
    operations: number;
    avgTokensPerOp: number;
    totalTokens: number;
  };
  cache: {
    hits: number;
    misses: number;
    hitRate: number;
  };
}

class MeshSemanticField {
  async getMetrics(): Promise<SemanticFieldMetrics> {
    return await withSpan('zero.metrics.semantic_field', async (span) => {
      const chunks = await this.getAllChunks();
      const history = await this.getOperationHistory();

      const metrics = {
        chunks: {
          total: chunks.length,
          indexed: chunks.filter(c => c.embedding).length,
          unindexed: chunks.filter(c => !c.embedding).length,
        },
        position: this.position,
        history: {
          operations: history.length,
          avgTokensPerOp: history.reduce((sum, h) => sum + h.tokens, 0) / history.length,
          totalTokens: history.reduce((sum, h) => sum + h.tokens, 0),
        },
        cache: this.getCacheStats(),
      };

      span.setAttributes(metrics as any);
      return metrics;
    });
  }
}
```

### Memory System Metrics

```typescript
interface MemoryMetrics {
  consolidation: {
    lastRun: Date;
    ripplesDetected: number;
    examplesGenerated: number;
    avgSequenceLength: number;
  };
  constitution: {
    version: number;
    patternCount: number;
    topPatterns: Array<{ pattern: string; score: number }>;
  };
  training: {
    examplesGenerated: number;
    modelsCreated: number;
    avgTrainingTime: number;
  };
}

class MemorySystem {
  async getMetrics(): Promise<MemoryMetrics> {
    return await withSpan('zero.metrics.memory', async (span) => {
      const consolidationResult = await this.consolidation.getLastResult();
      const constitution = await this.constitution.getCurrentConstitution();

      const metrics = {
        consolidation: {
          lastRun: consolidationResult.timestamp,
          ripplesDetected: consolidationResult.rippleCount,
          examplesGenerated: consolidationResult.exampleCount,
          avgSequenceLength: consolidationResult.avgSequenceLength,
        },
        constitution: {
          version: constitution.version,
          patternCount: constitution.patterns.size,
          topPatterns: this.getTopPatterns(constitution.patterns, 10),
        },
        training: await this.mlx.getTrainingStats(),
      };

      span.setAttributes(metrics as any);
      return metrics;
    });
  }
}
```

## Prometheus Integration

### Expose Prometheus Metrics

```bash
npm install prom-client
```

```typescript
import { register, Counter, Histogram, Gauge } from 'prom-client';

// Define metrics
const operationCounter = new Counter({
  name: 'zero_operations_total',
  help: 'Total number of operations processed',
  labelNames: ['type', 'status', 'room'],
});

const operationDuration = new Histogram({
  name: 'zero_operation_duration_seconds',
  help: 'Operation processing duration',
  labelNames: ['type', 'room'],
  buckets: [0.1, 0.5, 1, 2, 5, 10],
});

const activeRooms = new Gauge({
  name: 'zero_active_rooms',
  help: 'Number of active rooms',
});

const tokensUsed = new Counter({
  name: 'zero_tokens_total',
  help: 'Total tokens consumed',
  labelNames: ['model', 'entity_type'],
});

// Instrument code
async function processOperation(operation: Operation): Promise<Effects> {
  const timer = operationDuration.startTimer({ type: operation.type, room: this.roomId });

  try {
    const effects = await field.propagate({ operation, tokens: 1000 });

    operationCounter.inc({ type: operation.type, status: 'success', room: this.roomId });
    tokensUsed.inc({ model: 'llama-3.3-70b', entity_type: 'agent' }, effects.tokens_used);

    return effects;
  } catch (error) {
    operationCounter.inc({ type: operation.type, status: 'error', room: this.roomId });
    throw error;
  } finally {
    timer();
  }
}

// Expose metrics endpoint
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.send(await register.metrics());
});
```

### Scrape Configuration

```yaml
# prometheus.yml
scrape_configs:
  - job_name: 'zero-server'
    scrape_interval: 15s
    static_configs:
      - targets: ['localhost:7331']
    metrics_path: '/metrics'
```

## Grafana Dashboards

### Zero Overview Dashboard

```json
{
  "dashboard": {
    "title": "Zero System Overview",
    "panels": [
      {
        "title": "Operations per Second",
        "targets": [
          {
            "expr": "rate(zero_operations_total[5m])"
          }
        ]
      },
      {
        "title": "Operation Duration (p50, p95, p99)",
        "targets": [
          {
            "expr": "histogram_quantile(0.50, rate(zero_operation_duration_seconds_bucket[5m]))",
            "legendFormat": "p50"
          },
          {
            "expr": "histogram_quantile(0.95, rate(zero_operation_duration_seconds_bucket[5m]))",
            "legendFormat": "p95"
          },
          {
            "expr": "histogram_quantile(0.99, rate(zero_operation_duration_seconds_bucket[5m]))",
            "legendFormat": "p99"
          }
        ]
      },
      {
        "title": "Active Rooms",
        "targets": [
          {
            "expr": "zero_active_rooms"
          }
        ]
      },
      {
        "title": "Token Usage by Model",
        "targets": [
          {
            "expr": "rate(zero_tokens_total[5m])",
            "legendFormat": "{{model}}"
          }
        ]
      }
    ]
  }
}
```

### Import Dashboard

```bash
# Download dashboard JSON
curl -o zero-dashboard.json https://example.com/dashboards/zero-overview.json

# Import to Grafana
curl -X POST http://localhost:3000/api/dashboards/db \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $GRAFANA_API_KEY" \
  -d @zero-dashboard.json
```

## Alerting

### Prometheus Alerts

```yaml
# alerts.yml
groups:
  - name: zero
    interval: 30s
    rules:
      # High error rate
      - alert: HighOperationErrorRate
        expr: |
          rate(zero_operations_total{status="error"}[5m]) /
          rate(zero_operations_total[5m]) > 0.05
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High operation error rate (>5%)"
          description: "Room {{ $labels.room }} has {{ $value | humanizePercentage }} error rate"

      # Slow operations
      - alert: SlowOperations
        expr: |
          histogram_quantile(0.95, rate(zero_operation_duration_seconds_bucket[5m])) > 5
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "Operations are slow (p95 > 5s)"
          description: "p95 latency is {{ $value }}s"

      # High token usage
      - alert: HighTokenUsage
        expr: |
          rate(zero_tokens_total[1h]) > 100000
        for: 5m
        labels:
          severity: info
        annotations:
          summary: "High token usage (>100k/hour)"
          description: "Token usage: {{ $value }}/hour"

      # Memory pressure
      - alert: HighMemoryUsage
        expr: |
          process_resident_memory_bytes / 1024 / 1024 / 1024 > 1.5
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "High memory usage (>1.5GB)"
          description: "Memory: {{ $value }}GB"
```

### Slack Notifications

```yaml
# alertmanager.yml
receivers:
  - name: 'slack'
    slack_configs:
      - api_url: 'https://hooks.slack.com/services/YOUR/WEBHOOK/URL'
        channel: '#zero-alerts'
        title: '{{ .GroupLabels.alertname }}'
        text: '{{ range .Alerts }}{{ .Annotations.description }}{{ end }}'

route:
  receiver: 'slack'
  group_by: ['alertname', 'severity']
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 12h
```

## Logging Best Practices

### Structured Logging

```typescript
import { createLogger, format, transports } from 'winston';

const logger = createLogger({
  format: format.combine(
    format.timestamp(),
    format.errors({ stack: true }),
    format.json()
  ),
  defaultMeta: { service: 'zero-server' },
  transports: [
    new transports.File({ filename: 'error.log', level: 'error' }),
    new transports.File({ filename: 'combined.log' }),
  ],
});

// Log with context
logger.info('Operation processed', {
  room: roomId,
  operation: operation.type,
  tokens: effects.tokens_used,
  duration: Date.now() - startTime,
  traceId: getTraceContext().traceId,
});
```

### Log Levels

- **ERROR**: System errors, exceptions, failed operations
- **WARN**: Degraded performance, approaching limits, retries
- **INFO**: Operation lifecycle, state changes, metrics
- **DEBUG**: Detailed execution flow, variable values
- **TRACE**: Very verbose, function entry/exit

### Log Correlation

Always include trace context in logs:

```typescript
import { getTraceContext } from '@terminals-tech/semantic-mesh';

const context = getTraceContext();
logger.info('Processing operation', {
  traceId: context.traceId,
  spanId: context.spanId,
  operation: operation.type,
});
```

## Performance Monitoring

### Key Metrics to Track

1. **Operation Latency**
   - p50, p95, p99 percentiles
   - By operation type
   - By room

2. **Token Usage**
   - Total tokens per hour/day
   - By model
   - By entity (agent, task, system)

3. **Memory Usage**
   - Heap used/total
   - External memory
   - GC frequency/duration

4. **Database Performance**
   - Query duration
   - Connection pool stats
   - Index usage

5. **Network**
   - WebSocket connections
   - Message throughput
   - Reconnection rate

### Continuous Profiling

```bash
# CPU profiling
node --prof dist/zero/server.js

# Analyze profile
node --prof-process isolate-*.log > profile.txt

# Heap profiling
node --inspect dist/zero/server.js

# Open chrome://inspect and take heap snapshots
```

## Troubleshooting

### High Latency

**Check traces**:
```bash
# Find slow operations in Jaeger
# Filter by: operation.duration > 5s
```

**Check query performance**:
```typescript
const observer = new MeshObserver(mesh);
const queryPlan = await observer.explainVectorQuery(embedding);
console.log('Uses HNSW:', queryPlan.uses_hnsw);
console.log('Cost:', queryPlan.estimated_cost);
```

### High Token Usage

**Check token metrics**:
```typescript
const metrics = globalTokenTracker.getMetrics('system');
console.log(`Total tokens: ${metrics.tokensTotal}`);
console.log(`Cost: $${metrics.estimatedCost.toFixed(4)}`);
console.log(`Breakdown:`, metrics.byModel);
```

**Find expensive operations**:
```bash
# Query Prometheus
topk(10, rate(zero_tokens_total[1h]))
```

### Memory Leaks

**Take heap snapshots**:
```typescript
import v8 from 'v8';
import fs from 'fs';

const before = v8.writeHeapSnapshot();
// Run operation
const after = v8.writeHeapSnapshot();

// Compare in Chrome DevTools
```

**Check for unclosed resources**:
```typescript
// Track live queries
const liveQueries = new Set();

async function subscribe(pattern: string) {
  const lq = await mesh.liveQuery(pattern);
  liveQueries.add(lq);

  // Clean up on unsubscribe
  return () => {
    liveQueries.delete(lq);
    lq.unsubscribe();
  };
}
```

## Production Deployment

### Environment Variables

```bash
# Tracing
export OTLP_ENDPOINT=https://api.honeycomb.io/v1/traces
export OTLP_HEADERS='{"x-honeycomb-team":"YOUR_API_KEY"}'
export TRACE_SAMPLE_RATE=0.1

# Metrics
export PROMETHEUS_PORT=9090

# Logging
export LOG_LEVEL=info
export LOG_FORMAT=json
```

### Health Checks

```typescript
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

app.get('/ready', async (req, res) => {
  try {
    await mesh.query('SELECT 1'); // Check DB
    await embeddings.embed('test'); // Check embeddings
    res.json({ status: 'ready' });
  } catch (error) {
    res.status(503).json({ status: 'not ready', error: error.message });
  }
});
```

### Monitoring Stack Setup

```bash
# Start monitoring stack
docker-compose up -d

# Services:
# - Jaeger: http://localhost:16686 (traces)
# - Prometheus: http://localhost:9090 (metrics)
# - Grafana: http://localhost:3000 (dashboards)
```

```yaml
# docker-compose.yml
version: '3.8'
services:
  jaeger:
    image: jaegertracing/all-in-one:latest
    environment:
      - COLLECTOR_OTLP_ENABLED=true
    ports:
      - "16686:16686" # Jaeger UI
      - "4318:4318"   # OTLP HTTP

  prometheus:
    image: prom/prometheus:latest
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml
    ports:
      - "9090:9090"

  grafana:
    image: grafana/grafana:latest
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=admin
    ports:
      - "3000:3000"
    volumes:
      - ./grafana-dashboards:/etc/grafana/provisioning/dashboards
```

## References

- [OpenTelemetry JavaScript](https://opentelemetry.io/docs/instrumentation/js/)
- [Prometheus Best Practices](https://prometheus.io/docs/practices/)
- [Grafana Dashboards](https://grafana.com/grafana/dashboards/)
- [Winston Logger](https://github.com/winstonjs/winston)
- [prom-client](https://github.com/siimon/prom-client)
