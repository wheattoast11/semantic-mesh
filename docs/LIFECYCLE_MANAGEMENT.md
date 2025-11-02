# Lifecycle Management - Erlang-Style Supervision Trees

## Overview

The lifecycle management system provides Erlang-style supervision trees for fault-tolerant agent management. It enables automatic restart on failure, circuit breaker protection, and hierarchical supervision strategies.

## Architecture

### Supervision Tree Hierarchy

```
RootSupervisor
├─ CoreAgentsSupervisor (permanent, restart always)
│  ├─ ModelRouter
│  ├─ SkillLoader
│  └─ PromptRegistry
├─ TaskAgentsSupervisor (transient, restart on abnormal exit)
│  └─ [Dynamic task agents]
└─ SkillAgentsSupervisor (temporary, never restart)
   └─ [User skill agents]
```

### Key Components

1. **AgentSupervisor** (`src/runtime/agent-supervisor.ts`)
   - Low-level supervision primitive
   - Manages individual agent lifecycle
   - Implements restart strategies and circuit breaker
   - Provides health monitoring via heartbeat

2. **AgentLifecycleManager** (`src/runtime/lifecycle-manager.ts`)
   - High-level lifecycle management interface
   - Manages hierarchical supervision tree
   - Integrates with semantic mesh Agent class
   - Provides convenient spawn methods for different agent types

3. **Types** (`src/runtime/types.ts`)
   - Supervision strategy definitions
   - Agent state tracking
   - Statistics and monitoring types

## Restart Strategies

### 1. Permanent
- **Always restart** on failure
- Used for critical system components
- Example: ModelRouter, SkillLoader, PromptRegistry

```typescript
const ref = await lifecycleManager.spawnCoreAgent({
  name: 'model-router',
  type: 'ModelRouter',
  factory: () => new ModelRouter(config),
  strategy: {
    restart: 'permanent',
    maxRestarts: 5,
    withinSeconds: 60,
  }
});
```

### 2. Transient
- **Restart only on abnormal exit** (not normal shutdown)
- Used for task processors that should recover from crashes
- Example: Dynamic task agents

```typescript
const { ref, agent } = await lifecycleManager.spawnTaskAgent({
  name: 'data-processor',
  capabilities: ['data-processing', 'etl'],
  strategy: {
    restart: 'transient',
    maxRestarts: 3,
    withinSeconds: 60,
  }
});
```

### 3. Temporary
- **Never restart** on failure
- Used for one-shot operations or user-initiated tasks
- Example: Skill agents, one-time tasks

```typescript
const ref = await lifecycleManager.spawnSkillAgent({
  name: 'export-skill',
  skillPath: './skills/export.js',
  strategy: {
    restart: 'temporary',
    maxRestarts: 0,
    withinSeconds: 60,
  }
});
```

## Crash Handling

### Exponential Backoff

When an agent crashes and needs to be restarted, the system applies exponential backoff:

```typescript
const delay = Math.min(
  baseDelay * Math.pow(2, restartCount - 1),
  maxDelay
);
```

**Default values:**
- `baseDelay`: 1000ms (1 second)
- `maxDelay`: 30000ms (30 seconds)

**Example progression:**
- Restart 1: 1 second delay
- Restart 2: 2 seconds delay
- Restart 3: 4 seconds delay
- Restart 4: 8 seconds delay
- Restart 5: 16 seconds delay
- Restart 6+: 30 seconds delay (capped)

### Circuit Breaker

Prevents cascade failures by tracking restart frequency:

```typescript
interface SupervisionStrategy {
  maxRestarts: number;      // Max restart attempts
  withinSeconds: number;    // Time window for counting
  // If exceeded, circuit breaker opens
}
```

**Behavior:**
1. Tracks crashes within time window
2. If `maxRestarts` exceeded within `withinSeconds`, circuit opens
3. Agent marked as `failed` status
4. Circuit remains open for 60 seconds
5. After timeout, circuit resets and restarts allowed again

**Example:**
```typescript
strategy: {
  restart: 'permanent',
  maxRestarts: 5,       // Allow 5 restarts
  withinSeconds: 60,    // Within 60 seconds
}
// If agent crashes 6 times in 60 seconds, circuit opens
```

## Health Monitoring

### Heartbeat System

Agents are monitored via periodic health checks:

```typescript
strategy: {
  heartbeatInterval: 5000,  // Check every 5 seconds
}

healthCheck: (instance) => {
  // Return true if healthy, false/throw if unhealthy
  return instance.isReady && instance.hasConnection;
}
```

**Health check lifecycle:**
1. Supervisor calls `healthCheck()` at regular intervals
2. If check passes: update `lastHeartbeat` timestamp
3. If check fails: trigger crash handler
4. Crash handler applies restart strategy

### Agent Status

Agents can be in one of these states:

- **running**: Agent is active and healthy
- **crashed**: Agent has crashed and needs restart
- **restarting**: Agent is being restarted (backoff delay)
- **failed**: Agent exceeded max restarts (circuit open)
- **stopped**: Agent stopped normally (won't restart)

## Usage Examples

### Basic Usage

```typescript
import { AgentLifecycleManager, Mesh, PGliteStorage, LocalEmbeddings } from '@terminals-tech/semantic-mesh';

// Initialize mesh
const storage = new PGliteStorage(':memory:');
const embeddings = new LocalEmbeddings();
const mesh = new Mesh(storage, embeddings);
await mesh.initialize();

// Create lifecycle manager
const lifecycleManager = new AgentLifecycleManager(mesh, {
  autoRegister: true,
  enableHeartbeat: true,
  heartbeatInterval: 5000,
  notifyOnCriticalFailure: true,
});

await lifecycleManager.initialize();
```

### Spawning Core Agents

```typescript
const modelRouterRef = await lifecycleManager.spawnCoreAgent({
  name: 'model-router',
  type: 'ModelRouter',
  factory: () => new ModelRouter(config),
  healthCheck: (instance) => instance.isReady(),
});

console.log(`Core agent spawned: ${modelRouterRef.id}`);
```

### Spawning Task Agents

```typescript
const { ref, agent } = await lifecycleManager.spawnTaskAgent({
  name: 'data-processor',
  capabilities: ['data-processing', 'etl'],
  onTask: async (agent, task) => {
    // Process task
    const claimed = await agent.claim(task.id);
    const result = await processData(claimed);
    await agent.complete(task.id, result);
  },
});

console.log(`Task agent spawned: ${agent.id}`);
```

### Monitoring Agents

```typescript
// Get agent state
const state = lifecycleManager.monitorAgent(ref.id);
console.log(`Status: ${state.status}`);
console.log(`Restarts: ${state.restartCount}`);
console.log(`Last heartbeat: ${state.lastHeartbeat}`);

// Get comprehensive statistics
const stats = lifecycleManager.getStats();
console.log(`Total agents: ${stats.total.totalAgents}`);
console.log(`Running: ${stats.total.runningAgents}`);
console.log(`Crashed: ${stats.total.crashedAgents}`);
console.log(`Failed: ${stats.total.failedAgents}`);
console.log(`Total restarts: ${stats.total.totalRestarts}`);
```

### Manual Restart

```typescript
// Manually trigger restart
await lifecycleManager.restartAgent(ref.id);

// Wait for restart
await new Promise(resolve => setTimeout(resolve, 200));

// Check new state
const newState = lifecycleManager.monitorAgent(ref.id);
console.log(`Restart count: ${newState.restartCount}`);
```

### Terminating Agents

```typescript
// Graceful termination (calls cleanup hooks)
await lifecycleManager.terminateAgent(ref.id, true);

// Force termination (skip cleanup)
await lifecycleManager.terminateAgent(ref.id, false);
```

### Shutdown

```typescript
// Shutdown all agents gracefully
await lifecycleManager.shutdown();

// Cleanup mesh
await mesh.close();
await storage.close();
```

## Advanced Configuration

### Custom Supervision Strategy

```typescript
const customStrategy: SupervisionStrategy = {
  restart: 'permanent',
  maxRestarts: 10,           // Allow more restarts
  withinSeconds: 120,        // Longer time window
  heartbeatInterval: 10000,  // Check every 10 seconds
  restartDelayMs: 2000,      // Start with 2 second delay
  maxRestartDelayMs: 60000,  // Cap at 1 minute
};

const ref = await lifecycleManager.spawnCoreAgent({
  name: 'resilient-agent',
  type: 'ResilientAgent',
  factory: () => new ResilientAgent(),
  strategy: customStrategy,
});
```

### Lifecycle Hooks

```typescript
const ref = await supervisor.spawn({
  name: 'hooked-agent',
  type: 'HookedAgent',
  factory: () => new MyAgent(),
  strategy: DEFAULT_STRATEGIES.ModelRouter,

  // Called after agent created
  onInit: async (instance) => {
    console.log('Agent initialized');
    await instance.loadConfig();
  },

  // Called before agent destroyed
  onCleanup: async (instance, error) => {
    console.log('Agent cleanup', error);
    await instance.saveState();
  },

  // Custom health check
  healthCheck: (instance) => {
    return instance.isHealthy && instance.hasResources();
  },
});
```

### Notification Handler

```typescript
const lifecycleManager = new AgentLifecycleManager(mesh, {
  notifyOnCriticalFailure: true,
  notificationHandler: (message, level) => {
    if (level === 'error') {
      // Send alert to monitoring system
      alerting.send({
        title: 'Agent Failure',
        message,
        severity: 'critical',
      });
    }
    console[level === 'error' ? 'error' : level === 'warning' ? 'warn' : 'log'](message);
  },
});
```

## Testing

Run lifecycle manager tests:

```bash
npm test -- tests/lifecycle-manager.test.ts
```

Run example:

```bash
npx tsx examples/lifecycle-management.ts
```

## Default Strategies

Pre-configured strategies for common agent types:

```typescript
import { DEFAULT_STRATEGIES } from '@terminals-tech/semantic-mesh';

// ModelRouter: permanent, 5 restarts in 60s
DEFAULT_STRATEGIES.ModelRouter

// SkillLoader: permanent, 5 restarts in 60s
DEFAULT_STRATEGIES.SkillLoader

// PromptEvolver: transient, 3 restarts in 60s
DEFAULT_STRATEGIES.PromptEvolver

// TaskAgent: temporary, never restart
DEFAULT_STRATEGIES.TaskAgent
```

## Integration Points

### With Mesh Events

Lifecycle manager emits events for tracking:

```typescript
// Listen for agent crashes
await mesh.emit({
  type: 'agent_destroyed',
  payload: {
    agent_id: ref.id,
    reason: 'crash',
    error: error.message,
  }
});

// Listen for restarts
await mesh.emit({
  type: 'agent_registered',
  payload: {
    agent_id: ref.id,
    restart_count: state.restartCount,
  }
});
```

### With Agent Class

Task agents are automatically integrated with semantic mesh Agent class:

```typescript
const { agent } = await lifecycleManager.spawnTaskAgent({
  name: 'integrated-agent',
  capabilities: ['integration'],
});

// Agent is already registered
console.log(agent.id);  // UUID assigned

// Subscribe to tasks
const subscription = await agent.subscribe({
  semanticThreshold: 0.3
});

// Process tasks
for await (const task of subscription) {
  await agent.claim(task.id);
  // ... process ...
  await agent.complete(task.id, result);
}
```

## Best Practices

1. **Use appropriate restart strategies**
   - Core infrastructure: `permanent`
   - Task processors: `transient`
   - One-shot operations: `temporary`

2. **Set reasonable restart limits**
   - Too low: System gives up too quickly
   - Too high: Wastes resources on failing agents
   - Recommended: 3-5 restarts in 60 seconds

3. **Implement health checks**
   - Check actual functionality, not just existence
   - Keep checks fast (< 100ms)
   - Return false/throw on failure

4. **Monitor agent states**
   - Track restart counts
   - Alert on circuit breaker opens
   - Log crash patterns

5. **Handle cleanup properly**
   - Implement cleanup hooks
   - Close connections in cleanup
   - Save state if needed

6. **Test failure scenarios**
   - Test crash recovery
   - Test circuit breaker
   - Test graceful shutdown

## Performance Considerations

- **Heartbeat interval**: Balance between quick detection and overhead
  - Too frequent: High CPU usage
  - Too infrequent: Slow crash detection
  - Recommended: 5-10 seconds

- **Restart delay**: Balance between recovery speed and stability
  - Exponential backoff prevents thundering herd
  - Max delay prevents indefinite waiting
  - Recommended: 1s initial, 30s max

- **Circuit breaker window**: Match your workload patterns
  - Short window: Sensitive to bursts
  - Long window: Tolerates temporary issues
  - Recommended: 60 seconds

## Troubleshooting

### Agent keeps restarting

**Cause**: Agent fails health check repeatedly

**Solution**:
1. Check health check implementation
2. Review agent initialization
3. Inspect agent logs for errors
4. Increase restart delay

### Circuit breaker opens too quickly

**Cause**: `maxRestarts` / `withinSeconds` too strict

**Solution**:
1. Increase `maxRestarts`
2. Increase `withinSeconds` window
3. Fix underlying agent issues
4. Review crash history: `state.crashHistory`

### Agent doesn't restart

**Cause**: Wrong restart strategy

**Solution**:
1. Check strategy: should be `permanent` or `transient`
2. For `transient`, ensure error is not "normal shutdown"
3. Check if circuit breaker is open

### Memory leak from agents

**Cause**: Agents not cleaned up properly

**Solution**:
1. Implement cleanup hooks
2. Stop subscriptions in cleanup
3. Clear timers and intervals
4. Call `lifecycleManager.shutdown()` on exit

## See Also

- [Agent Documentation](./AGENT.md)
- [Supervision Trees (Erlang)](https://www.erlang.org/doc/design_principles/sup_princ.html)
- [Circuit Breaker Pattern](https://martinfowler.com/bliki/CircuitBreaker.html)
- [Examples](../examples/lifecycle-management.ts)
- [Tests](../tests/lifecycle-manager.test.ts)
