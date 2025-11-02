# Observability Guide

This guide explains how to use OpenTelemetry tracing for production observability in semantic-mesh.

## Overview

Semantic-mesh includes comprehensive OpenTelemetry instrumentation for:

- **Mesh operations**: Event emission, queries, system state retrieval
- **Agent operations**: Registration, task claiming, completion, context building
- **Embedding operations**: Text embedding generation (local and cloud)
- **Distributed tracing**: Trace context propagation across events

## Quick Start

### 1. Install Dependencies

The required OpenTelemetry packages are already in `package.json`:

```bash
npm install
```

### 2. Initialize Tracing

```typescript
import { initializeTracing, DEFAULT_TRACING_CONFIG } from '@terminals-tech/semantic-mesh';

// Initialize with default configuration (Jaeger at localhost:4318)
initializeTracing();

// Or customize configuration
initializeTracing({
  enabled: true,
  serviceName: 'my-agent-system',
  serviceVersion: '1.0.0',
  exporterEndpoint: 'http://jaeger:4318/v1/traces',
  samplingRate: 0.1, // 10% sampling for production
  console: false, // Disable console output in production
});
```

### 3. Use Traced Operations

All mesh and agent operations are automatically traced:

```typescript
// Mesh operations are automatically traced
await mesh.emit({
  type: 'task_pending',
  payload: { description: 'Process image' },
});

// Agent operations are automatically traced
await agent.register();
const task = await agent.claim(taskId);
await agent.complete(taskId, result);
```

## Configuration Options

### Default Configuration

```typescript
const DEFAULT_TRACING_CONFIG = {
  enabled: true,
  serviceName: 'semantic-mesh',
  serviceVersion: '0.1.0',
  exporterEndpoint: 'http://localhost:4318/v1/traces',
  samplingRate: 1.0, // 100% sampling
  console: false,
};
```

### Production Configuration

```typescript
import { PRODUCTION_TRACING_CONFIG } from '@terminals-tech/semantic-mesh';

initializeTracing(PRODUCTION_TRACING_CONFIG);
// Uses 10% sampling to reduce overhead in high-volume production
```

### Development Configuration

```typescript
import { DEVELOPMENT_TRACING_CONFIG } from '@terminals-tech/semantic-mesh';

initializeTracing(DEVELOPMENT_TRACING_CONFIG);
// Uses 100% sampling and console output for debugging
```

### Environment Variables

You can configure tracing via environment variables:

```bash
OTEL_EXPORTER_OTLP_ENDPOINT=http://jaeger:4318/v1/traces
OTEL_SAMPLING_RATE=0.1
OTEL_CONSOLE=true  # Enable console exporter
```

## Backend Setup

### Jaeger (Recommended)

Jaeger is the recommended tracing backend for development and production.

**Docker Compose:**

```yaml
version: '3'
services:
  jaeger:
    image: jaegertracing/all-in-one:latest
    ports:
      - "16686:16686"  # Jaeger UI
      - "4318:4318"    # OTLP HTTP receiver
    environment:
      - COLLECTOR_OTLP_ENABLED=true
```

Start Jaeger:

```bash
docker-compose up -d jaeger
```

Access Jaeger UI at http://localhost:16686

### Zipkin

**Docker:**

```bash
docker run -d -p 9411:9411 openzipkin/zipkin
```

**Configuration:**

```typescript
initializeTracing({
  exporterEndpoint: 'http://localhost:9411/api/v2/spans',
  // ...other options
});
```

### Grafana Tempo

**Configuration:**

```typescript
initializeTracing({
  exporterEndpoint: 'http://tempo:4318/v1/traces',
  // ...other options
});
```

### Cloud Providers

#### Datadog

```typescript
initializeTracing({
  exporterEndpoint: 'https://trace.agent.datadoghq.com/v1/traces',
  // Add Datadog API key to headers (requires custom exporter config)
});
```

#### New Relic

```typescript
initializeTracing({
  exporterEndpoint: 'https://otlp.nr-data.net:4318/v1/traces',
  // Add New Relic license key to headers
});
```

#### Honeycomb

```typescript
initializeTracing({
  exporterEndpoint: 'https://api.honeycomb.io/v1/traces',
  // Add Honeycomb API key to headers
});
```

## Trace Attributes

Semantic-mesh adds rich semantic attributes to spans:

### Event Attributes

- `mesh.event.id`: Event UUID
- `mesh.event.type`: Event type (task_pending, task_claimed, etc.)
- `mesh.event.payload_size`: Size of event payload in bytes
- `mesh.event.has_embedding`: Whether event has a vector embedding
- `mesh.event.parent_id`: Parent event ID for causal linking
- `mesh.event.path`: Ltree path for hierarchical tasks

### Agent Attributes

- `mesh.agent.id`: Agent UUID
- `mesh.agent.capabilities`: Agent capability description
- `mesh.agent.status`: Agent status (idle, busy, offline)

### Task Attributes

- `mesh.task.id`: Task UUID
- `mesh.task.claimed`: Whether task was successfully claimed
- `mesh.task.result_size`: Size of task result in bytes

### Embedding Attributes

- `mesh.embedding.model`: Model name (gte-small, text-embedding-3-small, etc.)
- `mesh.embedding.dimensions`: Embedding dimensions
- `mesh.embedding.text_length`: Length of input text
- `mesh.embedding.cache_hit`: Whether result came from cache

### Query Attributes

- `mesh.query.params_count`: Number of query parameters
- `mesh.query.result_count`: Number of rows returned
- `mesh.query.duration_ms`: Query execution time in milliseconds

### System Attributes

- `mesh.system.unclaimed_tasks`: Number of unclaimed tasks
- `mesh.system.active_agents`: Number of active agents
- `mesh.system.health_score`: System health score (0-1)

## Trace Context Propagation

Semantic-mesh automatically propagates trace context through events:

```typescript
// Parent operation creates a span
await mesh.emit({
  type: 'task_pending',
  payload: { description: 'Parent task' },
});
// Trace context automatically stored in event metadata

// Child operations inherit trace context
await mesh.emit({
  type: 'task_completed',
  parent_id: parentTaskId,
  payload: { result: 'done' },
});
// Child span links to parent via trace_id
```

### Manual Trace Context Injection

You can manually inject trace context:

```typescript
import { injectTraceContext, extractTraceContext } from '@terminals-tech/semantic-mesh';

// Inject trace context into a carrier
const metadata = {};
injectTraceContext(metadata);

// Extract trace context from a carrier
const context = extractTraceContext(metadata);
```

## Custom Spans

Add custom spans for your application logic:

```typescript
import { withSpan, SEMANTIC_ATTRIBUTES } from '@terminals-tech/semantic-mesh';

async function processImage(imageUrl: string) {
  return withSpan(
    'processImage',
    async (span) => {
      span.setAttributes({
        'image.url': imageUrl,
        'image.processor': 'my-processor',
      });

      // Your processing logic
      const result = await doProcessing(imageUrl);

      span.setAttribute('image.result_size', result.length);
      return result;
    },
    { kind: SpanKind.INTERNAL }
  );
}
```

### Synchronous Spans

For synchronous operations:

```typescript
import { withSpanSync } from '@terminals-tech/semantic-mesh';

function computeScore(data: any) {
  return withSpanSync(
    'computeScore',
    (span) => {
      span.setAttribute('data.size', JSON.stringify(data).length);
      const score = calculateScore(data);
      span.setAttribute('score.value', score);
      return score;
    }
  );
}
```

## Viewing Traces

### Jaeger UI

1. Open http://localhost:16686
2. Select service: `semantic-mesh` (or your custom service name)
3. Click "Find Traces"
4. Click on a trace to see detailed span timeline

### Key Views

**Service Map**: Visualize service dependencies and call patterns

**Trace Timeline**: See span hierarchy and timing

**Span Details**: View attributes, events, and errors

## Common Debugging Patterns

### Finding Slow Operations

In Jaeger:
1. Select "Tags" filter
2. Add filter: `mesh.query.duration_ms > 1000` (queries over 1 second)
3. Find traces with slow database queries

### Tracking Task Lifecycle

In Jaeger:
1. Filter by `mesh.task.id = <task-uuid>`
2. See complete task lifecycle: pending → claimed → completed
3. View all operations related to that task

### Finding Failed Tasks

In Jaeger:
1. Filter by `error = true`
2. See error details in span exception events
3. Trace back to root cause

### Monitoring Agent Activity

In Jaeger:
1. Filter by `mesh.agent.id = <agent-uuid>`
2. See all operations performed by that agent
3. Track agent performance over time

### Cache Hit Rates

In Jaeger:
1. Search for spans with name `embedding.generate`
2. Group by `mesh.embedding.cache_hit`
3. Calculate cache hit percentage

## Performance Impact

### Sampling

Sampling reduces overhead in high-volume production:

```typescript
// Production: 10% sampling
initializeTracing({ samplingRate: 0.1 });

// Development: 100% sampling
initializeTracing({ samplingRate: 1.0 });
```

### Overhead

- **No tracing**: 0ms overhead
- **With tracing (100% sampling)**: ~0.1-0.5ms per operation
- **With tracing (10% sampling)**: ~0.01-0.05ms per operation

The instrumentation uses OpenTelemetry's efficient span recording and batching.

## Production Best Practices

### 1. Use Sampling

```typescript
initializeTracing({
  samplingRate: 0.1, // 10% of traces
});
```

### 2. Set Service Name

```typescript
initializeTracing({
  serviceName: 'production-mesh-cluster-01',
  serviceVersion: process.env.VERSION,
});
```

### 3. Configure Batching

The OTLP exporter uses batching by default:
- Batch size: 512 spans
- Batch timeout: 5 seconds
- Max queue size: 2048 spans

### 4. Monitor Exporter Health

Check exporter logs for connection issues:

```typescript
initializeTracing({
  exporterEndpoint: process.env.OTEL_ENDPOINT,
  // Exporter will log errors if backend is unreachable
});
```

### 5. Graceful Shutdown

Always shutdown tracing on process exit:

```typescript
import { shutdownTracing } from '@terminals-tech/semantic-mesh';

process.on('SIGTERM', async () => {
  await shutdownTracing(); // Flush pending spans
  process.exit(0);
});
```

## Database Trace Queries

Events store trace context in the database:

```sql
-- Find all events in a trace
SELECT * FROM events
WHERE trace_id = '4bf92f3577b34da6a3ce929d0e0e4736';

-- Find parent-child relationships within a trace
SELECT
  parent.id as parent_id,
  parent.type as parent_type,
  child.id as child_id,
  child.type as child_type
FROM events parent
JOIN events child ON child.parent_id = parent.id
WHERE parent.trace_id = '4bf92f3577b34da6a3ce929d0e0e4736'
ORDER BY child.created_at;

-- Find traces with failed tasks
SELECT DISTINCT trace_id
FROM events
WHERE type = 'task_failed'
AND created_at > NOW() - INTERVAL '1 hour';
```

## Troubleshooting

### Traces Not Appearing

**Check exporter endpoint:**

```typescript
import { getTracingConfig } from '@terminals-tech/semantic-mesh';

console.log(getTracingConfig());
// Verify exporterEndpoint is correct
```

**Check backend is running:**

```bash
curl http://localhost:4318/v1/traces
# Should return method not allowed (but endpoint exists)
```

**Enable console exporter:**

```typescript
initializeTracing({ console: true });
// Spans will be printed to console
```

### No Spans Generated

**Verify tracing is enabled:**

```typescript
import { isTracingEnabled } from '@terminals-tech/semantic-mesh';

console.log(isTracingEnabled()); // Should be true
```

**Check sampling rate:**

```typescript
// If samplingRate is too low, you might not see traces
initializeTracing({ samplingRate: 1.0 }); // 100% for testing
```

### High Memory Usage

**Reduce sampling rate:**

```typescript
initializeTracing({ samplingRate: 0.01 }); // 1% sampling
```

**Check exporter connectivity:**

If spans can't be exported, they queue in memory.

## Further Reading

- [OpenTelemetry Documentation](https://opentelemetry.io/docs/)
- [Jaeger Documentation](https://www.jaegertracing.io/docs/)
- [W3C Trace Context Specification](https://www.w3.org/TR/trace-context/)
- [OpenTelemetry Semantic Conventions](https://opentelemetry.io/docs/specs/semconv/)

## Support

For issues or questions:
- GitHub Issues: [terminals-tech/semantic-mesh](https://github.com/terminals-tech/semantic-mesh)
- Documentation: [Full Documentation](../README.md)
