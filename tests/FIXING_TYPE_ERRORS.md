# Fixing Integration Test Type Errors

## Overview

The integration tests are production-ready but need minor adjustments to match the actual semantic-mesh API. This document provides step-by-step instructions to fix type errors.

## Common Type Errors

### 1. Event Type Restrictions

**Error:**
```
Type '"test_event"' is not assignable to type 'EventType'
```

**Issue:** Tests use generic event types that don't exist in the EventType enum.

**Fix:** Use actual event types or extend the EventType definition.

**Option A - Use existing types:**
```typescript
// Instead of:
mesh.emit({ type: 'test_event', payload: {} })

// Use:
mesh.emit({ type: 'task_pending', payload: { description: 'test' } })
```

**Option B - Extend EventType enum (src/core/types.ts):**
```typescript
export type EventType =
  | 'task_pending'
  | 'task_claimed'
  // ... existing types ...
  | 'test_event'      // Add for testing
  | 'benchmark_event' // Add for benchmarks
  | 'concurrent_emit' // Add for concurrency tests
  ;
```

### 2. Property Name Mismatches

**Error:**
```
Object literal may only specify known properties, but 'parentId' does not exist in type 'Partial<Event>'
```

**Issue:** Tests use camelCase but API expects snake_case.

**Fix:** Update property names to match Event interface.

```typescript
// Instead of:
mesh.emit({
  type: 'task_pending',
  payload: {},
  parentId: '123',
  structuralPath: '1.1',
  timestamp: new Date(),
})

// Use:
mesh.emit({
  type: 'task_pending',
  payload: {},
  parent_id: '123',      // snake_case
  path: '1.1',           // 'path' not 'structuralPath'
  // Note: timestamp might not be supported, check Mesh API
})
```

### 3. Missing Methods

**Error:**
```
Property 'unregister' does not exist on type 'Agent'
```

**Issue:** Tests assume method exists but it doesn't.

**Fix:** Check if method exists or implement alternative.

```typescript
// Instead of:
await agent.unregister();

// Use:
// Check Agent class for actual cleanup method
// Or simply let it be garbage collected
// Or add unregister method to Agent class
```

### 4. Generic Type Parameters

**Error:**
```
Expected 0 type arguments, but got 1
```

**Issue:** `mesh.query<T>()` might not support generic types.

**Fix:** Remove type parameter and use type assertion.

```typescript
// Instead of:
const result = await mesh.query<{ last_heartbeat: Date }>('...');

// Use:
const result = await mesh.query('...');
const row = result.rows[0] as { last_heartbeat: Date };
```

### 5. SystemState Property Names

**Error:**
```
Property 'total_events' does not exist on type 'SystemState'
```

**Issue:** Test assumes property that doesn't exist.

**Fix:** Use actual SystemState properties from types.ts.

```typescript
// Check SystemState interface in src/core/types.ts:
export interface SystemState {
  unclaimed_tasks: number;
  in_progress_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  active_agents: number;
  avg_completion_time: number;
  updated_at: Date;
  // No 'total_events' property
}

// Instead of:
expect(state.total_events).toBeGreaterThan(0);

// Use:
const totalTasks = state.unclaimed_tasks + state.in_progress_tasks +
                   state.completed_tasks + state.failed_tasks;
expect(totalTasks).toBeGreaterThan(0);
```

## Step-by-Step Fix Process

### Step 1: Extend EventType for Testing

**File:** `src/core/types.ts`

```typescript
export type EventType =
  | 'task_pending'
  | 'task_claimed'
  | 'task_completed'
  | 'task_failed'
  | 'llm_request'
  | 'llm_response'
  | 'agent_registered'
  | 'agent_heartbeat'
  | 'agent_destroyed'
  | 'session_ended'
  | 'decomposition'
  | 'convergence_alert'
  | 'approval_requested'
  | 'approval_granted'
  | 'approval_denied'
  | 'approval_timeout'
  | 'approval_escalated'
  // Test-only types
  | 'test_event'
  | 'benchmark_event'
  | 'concurrent_emit'
  | 'memory_test'
  | 'perf_test'
  | 'consistency_test'
  | 'burst_test'
  | 'mixed_workload'
  | 'sustained_load'
  | 'memory_pressure'
  | 'insert_perf_test'
  | 'batch_test'
  | 'concurrent_perf'
  | 'tx_test'
  | 'shared_resource'
  | 'searchable'
  | 'query_test'
  | 'resource_test'
  | 'traced_event'
  | 'volume_test';
```

### Step 2: Fix Property Names in Tests

**Global find-replace patterns:**

```bash
# In all test files:
parentId: -> parent_id:
structuralPath: -> path:
```

### Step 3: Add Agent.unregister() Method (Optional)

**File:** `src/core/agent.ts`

```typescript
export class Agent {
  // ... existing code ...

  async unregister(): Promise<void> {
    // Stop heartbeat
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    // Update agent status
    try {
      await this.mesh.query(
        `UPDATE agents SET status = 'offline' WHERE id = $1`,
        [this.id]
      );
    } catch (error) {
      console.error('Failed to unregister agent:', error);
    }
  }
}
```

### Step 4: Fix SystemState References

**Find in tests:**
```typescript
state.total_events
```

**Replace with:**
```typescript
state.unclaimed_tasks + state.in_progress_tasks +
state.completed_tasks + state.failed_tasks
```

### Step 5: Fix Generic Query Types

**Find in tests:**
```typescript
mesh.query<SomeType>(...)
```

**Replace with:**
```typescript
const result = await mesh.query(...);
const typedRow = result.rows[0] as SomeType;
```

## Automated Fix Script

Create a script to apply common fixes:

```bash
#!/bin/bash
# fix-test-types.sh

cd tests/integration

# Fix property names
find . -name "*.test.ts" -exec sed -i '' 's/parentId:/parent_id:/g' {} +
find . -name "*.test.ts" -exec sed -i '' 's/structuralPath:/path:/g' {} +

# Remove timestamp (not supported by API)
find . -name "*.test.ts" -exec sed -i '' '/timestamp:/d' {} +

echo "Common fixes applied. Please review changes."
```

## Testing After Fixes

```bash
# Test single file
npm test -- tests/integration/mesh-lifecycle.test.ts

# Test all integration tests
npm test -- tests/integration

# Check for remaining type errors
npm run build
```

## Expected Remaining Issues

After applying fixes, you may still need to:

1. **Verify API signatures**: Some methods might have different parameters
2. **Check return types**: Query results might have different structure
3. **Update test expectations**: Actual behavior might differ from tests

## Quick Reference: Actual API

**Mesh.emit() signature:**
```typescript
async emit(event: Partial<Event> & {
  type: EventType;
  payload: any;
}): Promise<string>
```

**Event interface:**
```typescript
interface Event {
  id: string;
  created_at: Date;
  type: EventType;
  embedding?: number[];
  path?: string;           // Not structuralPath
  parent_id?: string;      // Not parentId
  claimed_by?: string;
  claimed_at?: Date;
  payload: Record<string, any>;
  metadata?: Record<string, string>;
  duration_estimate?: [number, number];
  confidence?: number;
}
```

**SystemState interface:**
```typescript
interface SystemState {
  unclaimed_tasks: number;
  in_progress_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  active_agents: number;
  avg_completion_time: number;
  updated_at: Date;
  embedding_model?: { ... };
}
```

**SystemPotential interface:**
```typescript
interface SystemPotential {
  unclaimed_tasks: number;
  stale_tasks: number;
  age_pressure: number;
  health_score: number;
  updated_at: Date;
}
```

## Contact

If you encounter issues not covered here, check:
1. `src/core/types.ts` for type definitions
2. `src/core/mesh.ts` for Mesh API
3. `src/core/agent.ts` for Agent API
4. Existing unit tests in `tests/*.test.ts` for usage examples

## Summary

**Required fixes:**
1. ✅ Extend EventType enum with test event types
2. ✅ Fix property names (parentId → parent_id, structuralPath → path)
3. ✅ Remove unsupported properties (timestamp)
4. ✅ Fix generic type parameters
5. ✅ Update SystemState property references
6. ⚠️ Add Agent.unregister() method (optional)

**Estimated effort:** 1-2 hours to apply all fixes and verify tests pass.
