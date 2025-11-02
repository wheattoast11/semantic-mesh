# Error Handling Quick Reference Guide

## Usage Examples

### Importing Error Classes

```typescript
import {
  SemanticMeshError,
  InitializationError,
  StorageError,
  EmbeddingError,
  AgentError,
  TaskClaimError,
  ValidationError,
  TimeoutError,
  ConvergenceError,
  isValidUUID,
  withTimeout,
  withErrorContext,
} from '@terminals-tech/semantic-mesh';
```

### Catching Specific Errors

```typescript
try {
  await agent.claim(taskId);
} catch (error) {
  if (error instanceof TaskClaimError) {
    console.log('Task already claimed by another agent');
    // Try claiming a different task
  } else if (error instanceof ValidationError) {
    console.log('Invalid task ID:', error.details);
    // Handle validation error
  } else if (error instanceof TimeoutError) {
    console.log('Claim operation timed out');
    // Retry or handle timeout
  } else {
    throw error; // Unexpected error
  }
}
```

### Handling Initialization Errors

```typescript
try {
  const mesh = await new MeshBuilder()
    .storage('pglite')
    .embeddings('local')
    .build();
} catch (error) {
  if (error instanceof InitializationError) {
    console.error('Failed to initialize mesh:', error.message);
    console.error('Details:', error.details);
    // Show user-friendly error or retry
  } else if (error instanceof StorageError) {
    console.error('Storage backend failed:', error.message);
    // Try different storage backend
  } else if (error instanceof EmbeddingError) {
    console.error('Embedding service failed:', error.message);
    // Try different embedding provider
  }
}
```

### Using Timeout Helper

```typescript
import { withTimeout, TimeoutError } from '@terminals-tech/semantic-mesh';

try {
  const result = await withTimeout(
    someAsyncOperation(),
    5000,  // 5 second timeout
    'my operation'
  );
} catch (error) {
  if (error instanceof TimeoutError) {
    console.log(`Operation timed out after ${error.details.timeoutMs}ms`);
  }
}
```

### Validating UUIDs

```typescript
import { isValidUUID, ValidationError } from '@terminals-tech/semantic-mesh';

function processTask(taskId: string) {
  if (!isValidUUID(taskId)) {
    throw new ValidationError('Invalid task ID', { taskId });
  }
  // Process task
}
```

### Creating Custom Error Context

```typescript
import { withErrorContext, AgentError } from '@terminals-tech/semantic-mesh';

async function myAgentOperation() {
  return withErrorContext(async () => {
    // Your operation here
    await someRiskyOperation();
  }, 'Agent operation description', AgentError);
}
```

## Error Properties

All semantic-mesh errors have these properties:

```typescript
error.name        // Error class name (e.g., 'ValidationError')
error.message     // Human-readable error message
error.code        // Machine-readable error code (e.g., 'VALIDATION_ERROR')
error.details     // Object with additional context
error.stack       // Stack trace
```

### Example Error Details

```typescript
{
  originalError: Error,      // Original error if wrapped
  agentId: 'uuid',          // Relevant agent ID
  taskId: 'uuid',           // Relevant task ID
  timeoutMs: 5000,          // Timeout value
  operationName: 'string',  // Operation that failed
  // ... other contextual information
}
```

## Common Error Scenarios

### Agent Registration

```typescript
// ❌ Invalid - empty capabilities
try {
  const agent = new Agent(mesh, []);
} catch (error) {
  // ValidationError: Capabilities must be a non-empty array
}

// ❌ Invalid - bad UUID
try {
  const agent = new Agent(mesh, ['test'], 'invalid-uuid');
} catch (error) {
  // ValidationError: Agent ID must be a valid UUID v4
}

// ✅ Valid
const agent = new Agent(mesh, ['typescript', 'testing']);
await agent.register();
```

### Task Operations

```typescript
// ❌ Subscribe before registration
try {
  const agent = new Agent(mesh, ['test']);
  await agent.subscribe({ semantic: { threshold: 0.15 } });
} catch (error) {
  // AgentError: Agent not registered. Call register() first.
}

// ❌ Invalid task ID
try {
  await agent.claim('not-a-uuid');
} catch (error) {
  // ValidationError: Task ID must be a valid UUID v4
}

// ❌ Task already claimed
try {
  await agent.claim(validTaskId);
} catch (error) {
  // TaskClaimError: Task already claimed or not found
}
```

### Mesh Operations

```typescript
// ❌ Empty SQL query
try {
  await mesh.query('');
} catch (error) {
  // ValidationError: SQL query must be a non-empty string
}

// ❌ Missing event payload
try {
  await mesh.emit({ type: 'task_pending', payload: null });
} catch (error) {
  // ValidationError: Event payload is required
}
```

### Builder Configuration

```typescript
// ❌ Missing storage
try {
  await new MeshBuilder()
    .embeddings('local')
    .build();
} catch (error) {
  // InitializationError: Storage backend not configured
}

// ❌ Missing embeddings
try {
  await new MeshBuilder()
    .storage('memory')
    .build();
} catch (error) {
  // InitializationError: Embedding provider not configured
}
```

## Best Practices

### 1. Always Validate Input

```typescript
// ✅ Good
if (!isValidUUID(taskId)) {
  throw new ValidationError('Invalid task ID', { taskId });
}

// ❌ Bad - no validation
await processTask(taskId);
```

### 2. Catch Specific Error Types

```typescript
// ✅ Good - specific handling
try {
  await operation();
} catch (error) {
  if (error instanceof ValidationError) {
    // Handle validation error
  } else if (error instanceof TimeoutError) {
    // Handle timeout
  } else {
    throw error; // Re-throw unexpected errors
  }
}

// ❌ Bad - catch all
try {
  await operation();
} catch (error) {
  console.log('Something failed');
}
```

### 3. Add Context to Errors

```typescript
// ✅ Good - wrapped with context
return withErrorContext(async () => {
  await riskyOperation();
}, 'User operation', AgentError);

// ❌ Bad - no context
await riskyOperation();
```

### 4. Use Timeouts for External Operations

```typescript
// ✅ Good - timeout protection
await withTimeout(
  externalAPICall(),
  10000,
  'external API'
);

// ❌ Bad - no timeout
await externalAPICall();
```

### 5. Log Errors Appropriately

```typescript
// ✅ Good - structured logging
try {
  await operation();
} catch (error) {
  if (error instanceof SemanticMeshError) {
    console.error('Operation failed:', {
      code: error.code,
      message: error.message,
      details: error.details,
    });
  } else {
    console.error('Unexpected error:', error);
  }
  throw error;
}
```

## Timeout Reference

| Operation | Default Timeout | Configurable |
|-----------|----------------|--------------|
| Storage init | 30s | via withTimeout in custom storage |
| Embedding init | 60s | via withTimeout in custom embeddings |
| Mesh build | 90s | via builder config |
| Event emission | 5s | No |
| Task claim | 5s | No |
| Query execution | 15s | No |
| Agent registration | 10s (embedding) + 5s (storage) | No |
| Heartbeat | 3s per beat | Interval configurable (1s-300s) |

## Error Recovery Strategies

### Transient Failures
```typescript
// Retry with backoff
import { withRetry } from '@terminals-tech/semantic-mesh';

await withRetry(
  () => agent.claim(taskId),
  {
    maxRetries: 3,
    baseDelay: 1000,
    maxDelay: 5000,
    factor: 2,
  }
);
```

### Permanent Failures
```typescript
// Graceful degradation
try {
  await mesh.initialize();
} catch (error) {
  if (error instanceof InitializationError) {
    // Switch to fallback configuration
    return await initializeFallbackMesh();
  }
  throw error;
}
```

### Validation Errors
```typescript
// Sanitize and retry
try {
  await agent.updateCapabilities(capabilities);
} catch (error) {
  if (error instanceof ValidationError) {
    // Clean up capabilities and retry
    const cleaned = capabilities.filter(c => c && c.length > 0);
    await agent.updateCapabilities(cleaned);
  }
}
```

## Testing Error Handling

```typescript
import { ValidationError, AgentError } from '@terminals-tech/semantic-mesh';

describe('My Component', () => {
  it('should throw ValidationError for invalid input', async () => {
    await expect(
      myFunction('invalid')
    ).rejects.toThrow(ValidationError);
  });

  it('should throw AgentError when not registered', async () => {
    const agent = new Agent(mesh, ['test']);

    await expect(
      agent.subscribe({ semantic: { threshold: 0.15 } })
    ).rejects.toThrow(AgentError);
  });
});
```

## Migration Guide

If you have existing error handling code:

### Before
```typescript
try {
  await mesh.initialize();
} catch (error) {
  console.error('Initialization failed:', error.message);
}
```

### After (Enhanced)
```typescript
try {
  await mesh.initialize();
} catch (error) {
  if (error instanceof InitializationError) {
    console.error('Initialization failed:', {
      message: error.message,
      code: error.code,
      details: error.details,
    });
    // Now you can access specific error details
  } else {
    console.error('Unexpected error:', error);
  }
}
```

Your existing catch blocks will still work - the new error classes extend Error and are backward compatible.
