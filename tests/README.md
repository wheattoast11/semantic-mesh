# Semantic Mesh Test Suite

Comprehensive integration and performance tests for production readiness.

## Directory Structure

```
tests/
├── integration/          # Integration tests (full system)
│   ├── test-utils.ts            # Shared test utilities and fixtures
│   ├── mesh-lifecycle.test.ts   # Complete mesh initialization and lifecycle
│   ├── multi-agent.test.ts      # Multi-agent coordination scenarios
│   ├── transactions.test.ts     # Database transaction handling
│   ├── mcp-integration.test.ts  # Model Context Protocol integration
│   ├── hitl-integration.test.ts # Human-in-the-loop approval workflows
│   ├── cost-tracking-integration.test.ts # Cost tracking through full lifecycle
│   └── tracing-integration.test.ts # OpenTelemetry tracing integration
│
├── performance/         # Performance benchmarks
│   ├── vector-search-benchmark.test.ts    # Vector search performance
│   └── concurrent-operations.test.ts      # Concurrency and race conditions
│
└── README.md           # This file
```

## Test Categories

### Integration Tests

**Purpose:** Verify that multiple components work together correctly in realistic scenarios.

#### 1. Mesh Lifecycle (`mesh-lifecycle.test.ts`)
- Database initialization with all extensions (vector, ltree, hstore, pg_trgm, bloom)
- HNSW index creation and configuration
- Event emission with automatic embedding generation
- Agent registration and discovery
- System state and potential monitoring
- Resource cleanup

**Key Tests:**
- Concurrent initialization handling
- Vector format validation
- Live query subscriptions
- Materialized view functionality

#### 2. Multi-Agent Coordination (`multi-agent.test.ts`)
- Atomic task claiming (race condition prevention)
- Task lifecycle: pending → claimed → completed
- Semantic task-agent matching via vector similarity
- Parallel and sequential task execution
- Agent workload distribution
- Failure recovery and heartbeat monitoring

**Key Tests:**
- Race conditions with 20+ agents competing for single task
- Distributed task decomposition and aggregation
- Agent failure detection and recovery

#### 3. Transaction Handling (`transactions.test.ts`)
- ACID transaction guarantees
- Isolation levels and concurrent transactions
- Rollback and commit behavior
- Deadlock detection and recovery
- Constraint violation handling

**Key Tests:**
- Concurrent transactions on shared resources
- Savepoint support
- Transaction conflict resolution
- Performance under transactional load

#### 4. MCP Integration (`mcp-integration.test.ts`)
- MCP server setup and tool exposure
- Tool execution (mesh_emit, mesh_query, mesh_claim, etc.)
- Resource access (system state, agent info, events)
- Prompt templates for coordination
- Security and permission enforcement

**Key Tests:**
- Concurrent tool execution
- Resource URI validation
- Error handling and validation
- Webhook and notification integration

#### 5. HITL Approval Workflows (`hitl-integration.test.ts`)
- Approval request creation with sensitivity levels
- Multi-approver requirements
- Timeout and escalation policies
- Notification delivery (webhooks, email)
- Approval metrics and response time tracking

**Key Tests:**
- Sequential and parallel approval chains
- Role-based approver restrictions
- Cancellation on task failure
- Budget approval workflows

#### 6. Cost Tracking (`cost-tracking-integration.test.ts`)
- Token estimation and cost calculation
- Multi-model pricing (GPT-4, Claude, local)
- Cost tracking through task lifecycle
- Budget enforcement and alerting
- Aggregation by entity and model

**Key Tests:**
- Full lifecycle cost tracking
- Multi-agent collaboration costs
- Budget threshold monitoring
- Time-based cost filtering

#### 7. Tracing Integration (`tracing-integration.test.ts`)
- OpenTelemetry span creation and propagation
- Nested span hierarchies
- Error tracking and span status
- Distributed tracing across agents
- Performance monitoring

**Key Tests:**
- Trace context propagation
- Custom span attributes and events
- High-volume trace handling
- Resource monitoring (memory, connections)

### Performance Benchmarks

**Purpose:** Ensure system meets production performance requirements.

#### 1. Vector Search Benchmark (`vector-search-benchmark.test.ts`)
- Embedding generation throughput
- Vector similarity search latency
- HNSW index performance
- Concurrent query handling
- Filtering with semantic thresholds

**Performance Targets:**
- 1000 event search in < 100ms
- 100 embeddings/sec throughput
- Logarithmic scaling with HNSW
- 20 concurrent searches in < 1 second

#### 2. Concurrent Operations (`concurrent-operations.test.ts`)
- Task claiming concurrency (100+ agents)
- Event emission throughput (1000+ ops)
- Transaction concurrency and conflicts
- Multi-agent coordination at scale
- Resource usage under load

**Performance Targets:**
- 100 concurrent claims without deadlock
- > 10 ops/sec sustained throughput
- Memory growth < 100MB under heavy load
- Correct atomicity with 50 agents racing

## Test Utilities

### `test-utils.ts`

Provides shared infrastructure for all integration tests:

#### Fixtures
- `createTestFixture(capabilities[])` - Initialize mesh with agents
- `cleanupTestFixture(fixture)` - Cleanup resources

#### Timing & Conditions
- `waitForCondition(fn, timeout)` - Wait for async condition
- `Timer` - Measure operation duration
- `measureThroughput(op, iterations)` - Throughput measurement
- `runConcurrent(operations[])` - Concurrent execution with error tracking

#### Test Data
- `DeterministicEmbeddings` - Consistent embeddings for reproducible tests
- `createTestTask(mesh, description)` - Create test tasks
- `waitForTaskState(mesh, taskId, type)` - Wait for state transitions

#### Mocking
- `MockWebhookServer` - Test webhook notifications
- `assertError(error, type, pattern)` - Error validation

## Running Tests

```bash
# Run all tests
npm test

# Run integration tests only
npm test -- tests/integration

# Run specific test file
npm test -- tests/integration/mesh-lifecycle.test.ts

# Run specific test
npm test -- --testNamePattern="should initialize mesh"

# Run with coverage
npm test -- --coverage

# Run performance benchmarks
npm test -- tests/performance

# Run in watch mode
npm test -- --watch
```

## Test Configuration

### `tsconfig.test.json`
Extends base TypeScript config to include test files outside `src/`.

### `jest.config.js`
- ES module support via `ts-jest`
- Custom module resolution for `.js` extensions
- Test file pattern: `tests/**/*.test.ts`
- Coverage collection from `src/**/*.ts`

## Writing New Tests

### Integration Test Template

```typescript
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import {
  createTestFixture,
  cleanupTestFixture,
  type TestFixture,
} from './test-utils.js';

describe('My Integration Tests', () => {
  let fixture: TestFixture;

  beforeEach(async () => {
    fixture = await createTestFixture([
      ['agent_capability_1'],
      ['agent_capability_2'],
    ]);
  });

  afterEach(async () => {
    await cleanupTestFixture(fixture);
  });

  test('should verify behavior', async () => {
    const { mesh, agents } = fixture;

    // Your test logic here
    const taskId = await mesh.emit({
      type: 'task_pending',
      payload: { description: 'test task' },
    });

    expect(taskId).toBeDefined();
  });
});
```

### Performance Test Template

```typescript
import { Timer, measureThroughput } from '../integration/test-utils.js';

test('should meet performance target', async () => {
  const timer = new Timer();
  timer.start();

  // Operation to benchmark
  await performOperation();

  timer.assertElapsedLessThan(1000); // Must complete in < 1 second
});
```

## Continuous Integration

Tests are designed to run in CI/CD environments:

1. **Deterministic**: Use `DeterministicEmbeddings` for consistent results
2. **Isolated**: Each test creates its own fixture
3. **Fast**: Target < 5 minutes for full suite
4. **Clean**: Proper resource cleanup to prevent leaks
5. **Clear Failures**: Descriptive error messages

## Test Coverage

Integration tests cover:
- ✅ End-to-end workflows
- ✅ Multi-component interactions
- ✅ Database operations (PGlite, transactions, indexes)
- ✅ External integrations (MCP, webhooks, tracing)
- ✅ Error scenarios and edge cases
- ✅ Concurrency and race conditions
- ✅ Performance benchmarks

## Performance Baselines

All performance tests include console output for baseline tracking:

```
Embedding throughput: 125.50 embeddings/sec
Vector search (1000 events): 45ms
100 concurrent claims: 1250ms
Sustained load: 85.30 queries/sec over 5000ms
```

Track these metrics over time to detect performance regressions.

## Debugging Tests

```bash
# Run single test with verbose output
npm test -- tests/integration/mesh-lifecycle.test.ts --verbose

# Run with Node debugger
node --inspect-brk node_modules/.bin/jest tests/integration/mesh-lifecycle.test.ts

# Increase timeout for debugging
npm test -- --testTimeout=30000
```

## Known Limitations

1. **Memory Storage**: Tests use `MemoryStorage` instead of persistent PGlite
2. **External Services**: MCP client tests require external servers (skipped in CI)
3. **Sampling**: Tracing tests create spans but don't export (requires collector)
4. **Embeddings**: Use deterministic hash-based embeddings, not real transformers

## Future Improvements

- [ ] Real PGlite database tests with persistence
- [ ] End-to-end MCP client/server communication
- [ ] Actual OTLP trace export verification
- [ ] Real webhook delivery testing
- [ ] Load testing with production data volumes
- [ ] Chaos engineering (network failures, crashes)
- [ ] Property-based testing for edge cases

## References

- [Jest Documentation](https://jestjs.io/)
- [ts-jest](https://kulshekhar.github.io/ts-jest/)
- [OpenTelemetry](https://opentelemetry.io/)
- [Model Context Protocol](https://modelcontextprotocol.io/)
- [PGlite Documentation](https://pglite.dev/)
