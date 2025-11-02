# @terminals-tech/semantic-mesh

> Temporal semantic hypergraph substrate for multi-agent coordination

A revolutionary approach to multi-agent orchestration that uses PostgreSQL (via PGlite) with vector embeddings, reactive queries, and ACID transactions to create a self-coordinating agent mesh.

## Core Concept

Instead of explicit message passing and state management, agents coordinate by:
- **Semantic addressing**: Tasks find agents via vector similarity, not hardcoded routing
- **Reactive subscriptions**: Live queries push matching work to agents instantly
- **Temporal grounding**: Every event has spacetime coordinates (UUID + timestamp)
- **Structural decomposition**: Task hierarchies in ltree for queryable task graphs
- **Append-only events**: Immutable log provides perfect audit trail and cache substrate

## Features

### Core Capabilities
- ✅ **Local-first**: Runs entirely in WASM (via PGlite), no servers required
- ✅ **Semantic coordination**: Vector similarity replaces explicit routing (O(log n) vs O(n²))
- ✅ **HNSW indexing**: 2-5x faster vector queries vs IVFFlat, configurable parameters
- ✅ **Built-in caching**: Semantic cache using vector similarity for LLM responses
- ✅ **ACID guarantees**: No coordination races, transactions ensure consistency
- ✅ **Reactive by default**: Live queries eliminate polling overhead
- ✅ **Historical learning**: Task decomposition uses similarity to past successful patterns
- ✅ **Convergence monitoring**: Automatic system health tracking and alerts
- ✅ **Multimodal ready**: Large object (BLOB) storage for images, PDFs, etc.

### Production-Ready Features
- ✅ **Security**: SQL injection prevention, parameterized queries, input validation
- ✅ **Reliability**: Resource leak protection, automatic cleanup, comprehensive error handling
- ✅ **Resilience**: Retry/circuit breaker patterns, timeout handling, graceful degradation
- ✅ **Observability**: OpenTelemetry tracing, token cost tracking, performance monitoring
- ✅ **HITL workflows**: Human-in-the-loop approval system with sensitivity levels and policies
- ✅ **MCP protocol**: Model Context Protocol server/client for tool integration
- ✅ **CLI interface**: Beautiful terminal interface with interactive commands
- ✅ **Intelligent routing**: ModelRouter for automatic model selection based on task complexity
- ✅ **Comprehensive tests**: 2,000+ lines of tests covering all critical paths

## Installation

```bash
npm install @terminals-tech/semantic-mesh
```

### Peer Dependencies (Optional)

For LLM integration:
```bash
npm install @anthropic-ai/sdk  # For Claude
npm install openai             # For GPT
```

## Quick Start

```typescript
import { Mesh, Agent } from '@terminals-tech/semantic-mesh';

// Initialize mesh
const mesh = new Mesh({ dataDir: 'idb://my-mesh' });
await mesh.initialize();

// Create agent with capabilities
const agent = new Agent(mesh, ['typescript', 'debugging', 'testing']);
await agent.register();

// Subscribe to matching tasks (semantic similarity threshold: 0.85)
for await (const task of await agent.subscribe({ 
  semantic: { threshold: 0.85 } 
})) {
  // Claim task (atomic, only one agent succeeds)
  const claimed = await agent.claim(task.id);
  
  // Do work...
  const result = await doWork(claimed);
  
  // Complete task
  await agent.complete(task.id, result);
}
```

## Conversational Agent

```typescript
import { Mesh, ConversationalAgent } from '@terminals-tech/semantic-mesh';

// Initialize mesh
const mesh = new Mesh({ dataDir: 'idb://my-mesh' });
await mesh.initialize();

// Create conversational agent with capabilities
const agent = new ConversationalAgent(mesh, ['typescript', 'debugging', 'testing']);
await agent.initialize();

// Create conversation session
const sessionId = agent.createSession('user123');

// Process natural language input
const result = await agent.processInput('Create a TypeScript function to parse CSV files');
console.log(result.response); // Processed response

// Get session information
const sessionInfo = agent.getSessionInfo();
console.log(sessionInfo);

// Subscribe to tasks matching capabilities
for await (const task of await agent.subscribeToTasks({
  semantic: { threshold: 0.85 }
})) {
  // Claim task
  const claimed = await agent.claimTask(task.id);
  
  // Do work...
  const result = await doWork(claimed);
  
  // Complete task
  await agent.completeTask(task.id, result);
}
```

## Architecture

### Fundamental Components

1. **Events Table**: Append-only log of all coordination events
   - Vector embeddings for semantic search
   - ltree paths for hierarchical decomposition
   - JSONB payloads for flexible data
   - Temporal tracking (timestamps on everything)

2. **Agents Table**: Agent registry with capability profiles
   - Capability vectors for semantic matching
   - Status tracking (idle/busy/offline)
   - Performance metrics

3. **Materialized Views**: Auto-updating system state
   - System state (task counts, agent counts)
   - Convergence potential (health metrics)
   - Work matches (agent-task pairings)
   - Cache statistics

4. **Triggers**: Reactive coordination
   - Convergence monitoring
   - Agent notifications
   - Metric updates

### How Coordination Works

```
Task Submitted → Embedded → Stored in Events
                               ↓
            Live Query Matches (Vector Similarity)
                               ↓
            Agent Notified → Claims Task (ACID)
                               ↓
            Executes → Emits Completion Event
                               ↓
            Triggers Fire → Views Update
```

## Key APIs

### Mesh

Core coordination substrate.

```typescript
const mesh = new Mesh({
  dataDir: 'idb://mesh',
  semanticThreshold: 0.15,  // Similarity threshold for matching
  cacheThreshold: 0.02,     // Similarity threshold for cache hits
  cacheTTL: 24,             // Cache expiration (hours)
  enableMonitoring: true
});

await mesh.initialize();

// Emit events
const taskId = await mesh.emit({
  type: 'task_pending',
  payload: { description: 'Parse CSV file' },
  path: '1.2.3'  // Optional ltree path
});

// Query system state
const state = await mesh.getSystemState();
console.log(`Unclaimed tasks: ${state.unclaimed_tasks}`);

// Monitor convergence
const potential = await mesh.getSystemPotential();
console.log(`Health score: ${potential.health_score}`);
```

### Agent

Reactive agent with semantic subscriptions.

```typescript
const agent = new Agent(mesh, ['python', 'data science', 'pandas']);
await agent.register();

// Subscribe with patterns
const subscription = await agent.subscribe({
  semantic: { threshold: 0.8 },           // Similarity to capabilities
  structural: '*.data.*',                  // ltree pattern
  temporal: "created_at > NOW() - INTERVAL '1 hour'"  // SQL condition
});

// Process tasks
for await (const task of subscription) {
  const claimed = await agent.claim(task.id);
  const result = await processTask(claimed);
  await agent.complete(task.id, result);
}

// Heartbeat (maintains liveness)
agent.startHeartbeat(30000);  // 30 seconds

// Update capabilities dynamically
await agent.updateCapabilities(['python', 'machine learning', 'pytorch']);
```

### SemanticCache

Vector similarity-based LLM response caching.

```typescript
const cache = new SemanticCache(mesh, 0.02, 24);

// Check cache before LLM call
const cached = await cache.check('What is the capital of France?');
if (cached) {
  return cached;  // Cache hit!
}

// Call LLM
const response = await llm.complete(prompt);

// Store in cache
await cache.store(prompt, response);

// Get statistics
const stats = await cache.getStats();
console.log(`Cache hit rate: ${stats.hit_rate_percent}%`);
```

### TaskDecomposer

Semantic similarity-based task decomposition.

```typescript
const decomposer = new TaskDecomposer(mesh, 0.1);

// Decompose task using historical patterns
const result = await decomposer.decompose(task);

if (result.confidence > 0.8) {
  // High confidence - found similar past decomposition
  const subtaskIds = await decomposer.emitSubtasks(result.subtasks);
}
```

### ConvergenceMonitor

System health tracking and alerting.

```typescript
const monitor = new ConvergenceMonitor(mesh);

// Register alert handler
monitor.onAlert((alert) => {
  console.warn(`Convergence issue: ${alert.type}`, alert);
});

// Start monitoring
await monitor.start(60000);  // Check every minute

// Get metrics
const metrics = await monitor.getMetrics();
if (!metrics.is_converging) {
  console.log('Recommendations:', metrics.recommendations);
}
```

### LLM Adapters

Integrate with Claude, GPT, or local models via LMStudio.

**Cloud Models (Claude/GPT):**
```typescript
import { AnthropicAdapter } from '@terminals-tech/semantic-mesh';

const llm = new AnthropicAdapter(process.env.ANTHROPIC_API_KEY);

// Build context
const context = await agent.buildContext(task);

// Get completion
const result = await llm.complete(context, {
  type: 'object',
  properties: {
    solution: { type: 'string' },
    confidence: { type: 'number' }
  }
});
```

**Local Models (LMStudio) with Intelligent Routing:**
```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';

// Automatically routes tasks to optimal model based on complexity
const router = new ModelRouter({
  lmstudioURL: 'http://localhost:1234',  // LMStudio endpoint
});
await router.initialize();

// Execute with automatic routing
// Simple tasks → small models (4B-10B)
// Medium tasks → medium models (10B-40B)
// Complex tasks → large models (40B+)
const response = await router.execute({
  prompt: 'Refactor this function for better performance',
  temperature: 0.7,
  maxTokens: 2048,
});

console.log('Model:', response.selection.model.name);
console.log('Complexity:', response.selection.estimatedComplexity);
console.log('Response:', response.content);
```

See [Model Router Guide](./docs/MODEL-ROUTER-GUIDE.md) for complete documentation on intelligent model routing.

## Advanced Patterns

### Multi-Stage Task Pipeline

```typescript
// Stage 1: Planning
await mesh.emit({
  type: 'task_pending',
  path: '1',
  payload: { description: 'Build data pipeline', priority: 3 }
});

// Decompose into stages
const decomposer = new TaskDecomposer(mesh);
const plan = await decomposer.decompose(task);

// Subtasks automatically get paths: 1.1, 1.2, 1.3, etc.
await decomposer.emitSubtasks(plan.subtasks);

// Agents subscribe to leaf tasks
for await (const subtask of await agent.subscribe({
  structural: '*.{1}'  // ltree: leaf nodes only
})) {
  // Process subtask
}
```

### Dynamic Agent Scaling

```typescript
// Monitor workload
const state = await mesh.getSystemState();

if (state.unclaimed_tasks > threshold) {
  // Spawn new agent
  const newAgent = new Agent(mesh, capabilities);
  await newAgent.register();
  // Start processing
}
```

### Historical Learning

```typescript
// System automatically learns from successful patterns
// When decomposing tasks, it finds similar past tasks
// and reuses their decomposition structure

const result = await decomposer.decompose(task);
if (result.based_on) {
  console.log(`Using pattern from task ${result.based_on}`);
}
```

## Why This Architecture?

### The Problem

Traditional multi-agent systems need:
- Message brokers (Kafka, RabbitMQ)
- State stores (Redis, etcd)
- Vector databases (Pinecone, Weaviate)
- Task queues (Celery, Bull)
- Separate coordination services

Each adds latency, complexity, and failure modes.

### The Solution

PostgreSQL with extensions **is** all of those:
- Live queries = message broker
- ACID transactions = state store
- pgvector = vector database
- ltree + semantic matching = task queue
- Triggers + views = coordination service

**One dependency. Zero infrastructure. WASM-deployable.**

### The Breakthrough

Semantic addressing eliminates O(n²) routing:
```typescript
// Traditional: explicit routing (doesn't scale)
if (task.type === 'code') route(coderAgent);
else if (task.type === 'data') route(dataAgent);
// ... n² combinations

// Semantic mesh: geometric proximity (scales automatically)
SELECT * FROM events 
WHERE embedding <-> agent.capabilities < threshold
// O(log n) vector index lookup
```

## Persistence

### Browser (IndexedDB)
```typescript
const mesh = new Mesh({ dataDir: 'idb://my-mesh' });
```

### Node.js (File System)
```typescript
const mesh = new Mesh({ dataDir: 'file://./mesh-data' });
```

### In-Memory (Testing)
```typescript
const mesh = new Mesh({ dataDir: 'memory://' });
```

## Performance

- **Embedding**: ~50ms (gte-small, 384 dims) per text
- **Vector search**: ~10ms for 10K events
- **Cache lookup**: ~5ms (with bloom filter pre-check)
- **Transaction**: ~2ms (claim/complete cycle)
- **Live query notification**: <1ms

## Monitoring

```typescript
// System state
const state = await mesh.getSystemState();
console.log(state);
// { unclaimed_tasks: 5, in_progress_tasks: 3, completed_tasks: 42, ... }

// Convergence metrics
const potential = await mesh.getSystemPotential();
console.log(potential);
// { unclaimed_tasks: 5, stale_tasks: 1, age_pressure: 3500, health_score: 0.91 }

// Cache stats
const stats = await cache.getStats();
console.log(stats);
// { total_requests: 100, cache_hits: 75, hit_rate_percent: 75, ... }
```

## Production Features Documentation

### Human-in-the-Loop (HITL) Workflows

```typescript
import { ApprovalManager } from '@terminals-tech/semantic-mesh';

const approvalManager = new ApprovalManager(mesh);

// Request approval for sensitive operations
const request = await approvalManager.requestApproval(
  taskId,
  agentId,
  {
    reason: 'Database schema migration required',
    sensitivity: 'high',
    policy: {
      timeout: 300000, // 5 minutes
      escalationTimeout: 600000, // 10 minutes
      requiredApprovals: 1
    }
  }
);

// Approve or reject
await approvalManager.approveRequest(request.id, approverId, {
  comment: 'Reviewed and approved'
});
```

### OpenTelemetry Tracing

```typescript
import { initializeTracing } from '@terminals-tech/semantic-mesh/observability';

// Initialize tracing
initializeTracing({
  serviceName: 'my-agent-system',
  endpoint: 'http://localhost:4318/v1/traces',
  samplingRate: 1.0
});

// All mesh operations automatically traced with spans
```

### Token Cost Tracking

```typescript
import { TokenCounter } from '@terminals-tech/semantic-mesh/observability';

// Automatic cost estimation for LLM calls
const llm = new AnthropicAdapter(apiKey);
llm.onTokenUsage((usage) => {
  console.log(`Model: ${usage.model}`);
  console.log(`Input tokens: ${usage.input_tokens}`);
  console.log(`Output tokens: ${usage.output_tokens}`);
  console.log(`Estimated cost: $${usage.estimated_cost}`);
});
```

### Model Context Protocol (MCP)

```typescript
import { MCPServer } from '@terminals-tech/semantic-mesh/adapters';

// Expose mesh as MCP server
const server = new MCPServer(mesh);
await server.start({ transport: 'stdio' });

// Available MCP tools:
// - mesh_emit: Create new tasks
// - mesh_query: Query tasks
// - mesh_agent_register: Register agents
// - mesh_system_state: Get system status
```

### CLI Interface

```bash
# Initialize new mesh
mesh init my-project

# Check system status
mesh status

# Emit new task
mesh emit "Analyze log files from /var/log"

# Query tasks
mesh query --type task_pending --limit 10

# Register agent
mesh agent register "python,data-analysis,pandas"

# Interactive mode
mesh
```

## Documentation

Comprehensive documentation is available in the [`docs/`](./docs/) directory:

- **[Documentation Index](./docs/INDEX.md)** - Complete documentation map
- **[Quick Start Guide](./docs/guides/QUICKSTART.md)** - Get started in 5 minutes
- **[Feature Guides](./docs/)** - Detailed guides for all features
- **[Implementation Notes](./docs/implementation/)** - Architecture and design details

## Examples

See `/examples` directory:
- `basic-usage.ts` - Simple agent coordination
- `with-llm.ts` - LLM-powered agents with token tracking
- `decomposition.ts` - Task breakdown patterns
- `monitoring.ts` - Convergence tracking
- `tracing-example.ts` - OpenTelemetry integration
- `conversational-agent.ts` - HITL approval workflows
- `benchmark-hnsw.ts` - Vector index performance testing

## Testing

Run the comprehensive test suite:

```bash
npm test
```

Test coverage includes:
- Core mesh operations (initialization, emit, query)
- Agent lifecycle (register, subscribe, claim, complete)
- Error handling and recovery
- Resource leak prevention
- Transaction safety and ACID guarantees
- Security (SQL injection prevention)
- Retry/circuit breaker resilience patterns

## Roadmap

- [ ] React hooks for UI integration
- [ ] Web worker support for parallel agents
- [ ] Cloud embedding upgrade path (OpenAI, Cohere)
- [ ] Advanced decomposition strategies
- [ ] Multi-tenancy support
- [ ] Performance profiler
- [ ] Dashboard UI
- [ ] Distributed mesh clustering
- [ ] Real-time collaboration features

## License

MIT

## Contributing

Issues and PRs welcome at https://github.com/terminals-tech/semantic-mesh
