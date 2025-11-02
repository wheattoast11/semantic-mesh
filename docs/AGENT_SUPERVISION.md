# Agent Supervision - Erlang-style Fault Tolerance

## Overview

The Agent Supervision system provides **Erlang-style supervision trees** for fault-tolerant agent lifecycle management in the Zero Runtime Kernel. It automatically detects agent crashes, restarts failed agents with exponential backoff, and prevents cascade failures through circuit breakers.

## Key Features

✅ **Automatic Crash Detection** - Heartbeat monitoring detects unresponsive agents
✅ **Configurable Restart Strategies** - Permanent, transient, or temporary restart policies
✅ **Exponential Backoff** - Prevents restart storms with intelligent delays
✅ **Circuit Breaker** - Stops agents that exceed failure thresholds
✅ **Crash History Tracking** - Full audit trail for debugging
✅ **Health Checks** - Custom health validation logic
✅ **Lifecycle Hooks** - onInit and onCleanup callbacks
✅ **Statistics API** - Real-time supervision metrics

## Architecture

```
┌─────────────────────────────────────┐
│      AgentSupervisor                │
│  ┌─────────────────────────────┐   │
│  │  Agent Registry             │   │
│  │  - ModelRouter (permanent)  │   │
│  │  - SkillLoader (permanent)  │   │
│  │  - TaskAgent (temporary)    │   │
│  └─────────────────────────────┘   │
│                                     │
│  Heartbeat Monitor                  │
│  ├─ Check every 5s                  │
│  ├─ Detect crashes                  │
│  └─ Trigger restarts                │
│                                     │
│  Circuit Breaker                    │
│  ├─ Track restart count             │
│  ├─ Open after maxRestarts          │
│  └─ Prevent cascade failures        │
└─────────────────────────────────────┘
```

## Restart Strategies

### Permanent
Always restart the agent, regardless of why it stopped.

**Use for:** Critical infrastructure like ModelRouter, SkillLoader
**Example:**
```typescript
{
  restart: 'permanent',
  maxRestarts: 5,
  withinSeconds: 60
}
```

### Transient
Restart only if the agent crashed (not on normal shutdown).

**Use for:** Optional services like PromptEvolver
**Example:**
```typescript
{
  restart: 'transient',
  maxRestarts: 3,
  withinSeconds: 60
}
```

### Temporary
Never restart the agent.

**Use for:** One-time tasks
**Example:**
```typescript
{
  restart: 'temporary',
  maxRestarts: 0,
  withinSeconds: 60
}
```

## Usage

### Basic Spawning

```typescript
import { AgentSupervisor, DEFAULT_STRATEGIES } from '@terminals-tech/semantic-mesh';

const supervisor = new AgentSupervisor();

// Spawn a supervised agent
const ref = await supervisor.spawn({
  name: 'model-router',
  type: 'ModelRouter',
  factory: () => new ModelRouter(config),
  strategy: DEFAULT_STRATEGIES.ModelRouter,
});

console.log(`Agent spawned: ${ref.id}`);
```

### With Health Checks

```typescript
const ref = await supervisor.spawn({
  name: 'skill-loader',
  type: 'SkillLoader',
  factory: () => new SkillLoader(),
  strategy: {
    restart: 'permanent',
    maxRestarts: 5,
    withinSeconds: 60,
    heartbeatInterval: 5000, // Check every 5s
  },
  healthCheck: (loader) => {
    // Return true if healthy, false if crashed
    return loader.isReady() && !loader.hasErrors();
  },
});
```

### With Lifecycle Hooks

```typescript
const ref = await supervisor.spawn({
  name: 'prompt-evolver',
  type: 'PromptEvolver',
  factory: () => new PromptEvolver(),
  strategy: DEFAULT_STRATEGIES.PromptEvolver,
  onInit: async (evolver) => {
    // Called after spawn
    await evolver.loadPrompts();
    console.log('PromptEvolver initialized');
  },
  onCleanup: async (evolver, error) => {
    // Called before termination
    await evolver.saveState();
    console.log('PromptEvolver cleaned up');
  },
});
```

## Monitoring

### Get Agent State

```typescript
const state = supervisor.monitor(ref.id);
console.log(state);
// {
//   id: '...',
//   name: 'model-router',
//   type: 'ModelRouter',
//   status: 'running',
//   restartCount: 2,
//   lastError: Error('Connection timeout'),
//   lastHeartbeat: Date,
//   crashHistory: [...]
// }
```

### Get Supervision Statistics

```typescript
const stats = supervisor.getStats();
console.log(stats);
// {
//   totalAgents: 3,
//   runningAgents: 2,
//   crashedAgents: 1,
//   failedAgents: 0,
//   totalRestarts: 5,
//   agentStats: Map(...)
// }
```

### Crash History

```typescript
const state = supervisor.monitor(ref.id);
state.crashHistory.forEach((crash) => {
  console.log(`[${crash.timestamp}] ${crash.error.message} (restart #${crash.restartNumber})`);
});
```

## Manual Control

### Manual Restart

```typescript
await supervisor.restart(ref.id);
```

### Terminate Agent

```typescript
// Graceful termination (calls cleanup hooks)
await supervisor.terminate(ref.id, true);

// Force termination
await supervisor.terminate(ref.id, false);
```

### Shutdown All Agents

```typescript
await supervisor.shutdown();
```

## Default Strategies

Pre-configured strategies for common agent types:

```typescript
import { DEFAULT_STRATEGIES } from '@terminals-tech/semantic-mesh';

// ModelRouter - always restart
DEFAULT_STRATEGIES.ModelRouter
// {
//   restart: 'permanent',
//   maxRestarts: 5,
//   withinSeconds: 60,
//   heartbeatInterval: 10000,
//   restartDelayMs: 1000,
//   maxRestartDelayMs: 30000
// }

// SkillLoader - always restart
DEFAULT_STRATEGIES.SkillLoader
// {
//   restart: 'permanent',
//   maxRestarts: 5,
//   withinSeconds: 60,
//   heartbeatInterval: 5000
// }

// PromptEvolver - restart on crash only
DEFAULT_STRATEGIES.PromptEvolver
// {
//   restart: 'transient',
//   maxRestarts: 3,
//   withinSeconds: 60
// }

// TaskAgent - never restart
DEFAULT_STRATEGIES.TaskAgent
// {
//   restart: 'temporary',
//   maxRestarts: 0,
//   withinSeconds: 60
// }
```

## Exponential Backoff

Restart delays increase exponentially to prevent restart storms:

```
Attempt 1: 1s delay
Attempt 2: 2s delay
Attempt 3: 4s delay
Attempt 4: 8s delay
Attempt 5: 16s delay (capped at maxRestartDelayMs)
```

Configure via strategy:

```typescript
{
  restartDelayMs: 1000,      // Initial delay
  maxRestartDelayMs: 30000   // Maximum delay cap
}
```

## Circuit Breaker

Prevents agents that repeatedly crash from consuming resources:

1. **Track Failures** - Counts restarts within time window
2. **Open Circuit** - After `maxRestarts` exceeded, mark agent as `failed`
3. **Stop Restarts** - No more restart attempts
4. **Alert User** - Log circuit breaker activation

Example:
```typescript
strategy: {
  restart: 'permanent',
  maxRestarts: 5,        // Max attempts
  withinSeconds: 60,     // Within this window
}

// If agent crashes 5 times in 60s → circuit opens → status: 'failed'
```

## Zero Server Integration

The AgentSupervisor is integrated into `zero-server`:

```bash
zero-server --port 7331
```

```
[Supervisor] Initializing agent supervisor...
[Supervisor] Spawning agent: model-router (ModelRouter)
[ModelRouter] Initialized
[Supervisor] Agent spawned successfully: model-router (...)
```

### Health Endpoint

Check supervisor status via HTTP:

```bash
curl http://localhost:7331/health/supervisor
```

Response:
```json
{
  "status": "ok",
  "supervisor": {
    "totalAgents": 2,
    "runningAgents": 2,
    "crashedAgents": 0,
    "failedAgents": 0,
    "totalRestarts": 0,
    "agents": [
      {
        "id": "...",
        "name": "model-router",
        "type": "ModelRouter",
        "status": "running",
        "restartCount": 0,
        "lastError": null,
        "uptime": 45320,
        "crashes": 0
      }
    ]
  }
}
```

## Testing

Run the comprehensive test suite:

```bash
npm test tests/agent-supervisor.test.ts
```

Tests cover:
- ✅ Basic agent spawning
- ✅ Crash detection via health checks
- ✅ Restart strategies (permanent/transient/temporary)
- ✅ Exponential backoff timing
- ✅ Circuit breaker activation
- ✅ Manual restart/termination
- ✅ Supervision statistics
- ✅ Graceful shutdown

## Example

See `examples/supervisor-example.ts` for a complete working example:

```bash
npx tsx examples/supervisor-example.ts
```

Output:
```
=== Agent Supervisor Example ===

1. Spawning ModelRouter with permanent restart strategy...
✓ ModelRouter spawned (ID: ...)

2. Spawning SkillLoader with permanent restart strategy...
✓ SkillLoader spawned (ID: ...)

...

9. Crash history:
ModelRouter crashes: 2
  1. 2025-11-01T... - Routing failed - network timeout (restart #0)
  2. 2025-11-01T... - Routing failed - network timeout (restart #1)

10. Shutting down supervisor...
[Supervisor] Shutting down...
[Supervisor] Shutdown complete

=== Example Complete ===
```

## Best Practices

### 1. Choose Appropriate Strategies

- **Permanent:** Critical infrastructure (ModelRouter, SkillLoader)
- **Transient:** Optional services (PromptEvolver, analytics)
- **Temporary:** One-time tasks, ephemeral workers

### 2. Implement Health Checks

```typescript
healthCheck: (agent) => {
  // Check multiple dimensions
  return agent.isConnected() &&
         !agent.hasErrors() &&
         agent.getQueueSize() < 1000;
}
```

### 3. Set Reasonable Limits

```typescript
{
  maxRestarts: 5,         // Not too many
  withinSeconds: 60,      // Short enough window
  heartbeatInterval: 5000 // Frequent enough
}
```

### 4. Log Crash History

```typescript
onCleanup: async (agent, error) => {
  if (error) {
    logger.error('Agent crashed', {
      name: agent.name,
      error: error.message,
      stack: error.stack
    });
  }
}
```

### 5. Monitor Circuit Breakers

```typescript
const stats = supervisor.getStats();
if (stats.failedAgents > 0) {
  // Alert operations team
  alertOps('Circuit breaker opened for agents');
}
```

## Troubleshooting

### Agent Keeps Restarting

**Symptom:** Agent status cycles between `running` → `crashed` → `restarting`
**Solution:** Check health check logic, increase `maxRestarts` or fix underlying issue

### Circuit Breaker Opens Too Quickly

**Symptom:** Agent marked as `failed` after few crashes
**Solution:** Increase `maxRestarts` or `withinSeconds` window

### Agent Never Restarts

**Symptom:** Agent crashes but stays in `crashed` status
**Solution:** Check restart strategy - ensure not set to `temporary`

### Health Check Fails Immediately

**Symptom:** Agent crashes on first heartbeat
**Solution:** Add initialization time in `onInit`, or increase `heartbeatInterval`

## API Reference

### AgentSupervisor

```typescript
class AgentSupervisor {
  spawn<T>(options: SpawnOptions<T>): Promise<AgentRef>
  monitor(agentId: string): AgentState | null
  restart(agentId: string): Promise<void>
  terminate(agentId: string, graceful?: boolean): Promise<void>
  getStats(): SupervisionStats
  shutdown(): Promise<void>
}
```

### Types

```typescript
interface SpawnOptions<T> {
  name: string;
  type: string;
  factory: AgentFactory<T>;
  strategy: SupervisionStrategy;
  onInit?: AgentInitHook<T>;
  onCleanup?: AgentCleanupHook<T>;
  healthCheck?: (instance: T) => Promise<boolean> | boolean;
}

interface SupervisionStrategy {
  restart: 'permanent' | 'transient' | 'temporary';
  maxRestarts: number;
  withinSeconds: number;
  heartbeatInterval?: number;
  restartDelayMs?: number;
  maxRestartDelayMs?: number;
}

interface AgentState {
  id: string;
  name: string;
  type: string;
  status: 'running' | 'crashed' | 'restarting' | 'failed' | 'stopped';
  restartCount: number;
  lastError: Error | null;
  lastHeartbeat: Date;
  lastRestart: Date | null;
  startTime: Date;
  crashHistory: CrashRecord[];
}
```

## References

- **Erlang/OTP Supervision:** [erlang.org/doc/design_principles/sup_princ.html](https://erlang.org/doc/design_principles/sup_princ.html)
- **Circuit Breaker Pattern:** Martin Fowler's Circuit Breaker
- **Zero Runtime Kernel:** See `docs/ZERO_RUNTIME.md`
- **Health Checks:** See `src/health/index.ts`

## License

MIT
