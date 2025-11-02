# ConstitutionEvolver Examples

This directory contains examples demonstrating the ConstitutionEvolver integration with semantic-mesh.

## Examples

### 1. Basic Integration Test
**File**: `test-constitution.ts`

Demonstrates:
- MeshSemanticField initialization with ConstitutionEvolver
- Recording successful operations
- Pattern learning and persistence
- Constitution file verification

Run:
```bash
npx tsx examples/test-constitution.ts
```

Expected output:
- Mesh initialized
- 3 operations recorded
- Constitution created at `.zero/constitutions/constitution-v1.json`
- Patterns applied to future actions

### 2. EMA Pattern Evolution Test
**File**: `test-constitution-ema.ts`

Demonstrates:
- Direct ConstitutionEvolver usage
- 10 rounds of pattern updates
- Exponential Moving Average evolution
- Version history and rollback

Run:
```bash
npx tsx examples/test-constitution-ema.ts
```

Expected output:
- Initial constitution with default patterns
- Gradual pattern score increases over 10 rounds
- Performance metrics aggregation
- Rollback to previous version

## Quick Start

```typescript
import { MeshBuilder } from '@terminals-tech/semantic-mesh';
import { MeshSemanticField } from '@terminals-tech/semantic-mesh/zero';

// Build mesh
const mesh = await new MeshBuilder()
  .storage('memory')
  .embeddings('local')
  .build();

// Create semantic field with constitution learning
const field = new MeshSemanticField(
  mesh,
  await mesh.getEmbeddings()
);

// Initialize - this starts the ConstitutionEvolver
await field.initialize(process.cwd());

// Execute operations - patterns learned automatically
const action = {
  operation: {
    id: '1',
    type: 'refactor',
    target: 'complex.ts',
    context: 'Simplify function',
    priority: 0.8
  },
  effects: ['simplified function'],
  confidence: 0.9,
  tokens: 500
};

const effects = await field.propagate(action);
// ✓ Operation executed
// ✓ Patterns extracted and learned
// ✓ Constitution updated with EMA
// ✓ task_completed event emitted
```

## Pattern Learning

The system automatically learns from successful operations:

### Patterns Tracked

1. **Operation Success**: `${operation_type}_success`
   - Value: 1.0 on success
   - Boosts confidence for future similar operations

2. **Edit Preference**: `prefer_edit_over_rewrite`
   - Value: 0.9 when modifications made
   - Influences action selection

3. **Token Efficiency**: `token_efficient`
   - Value: 0.85 when actual < estimated tokens
   - Affects token budgeting

### EMA Update Formula

```
new_score = (current_score * 0.9) + (observed_score * 0.1)
```

This means:
- 90% weight on historical pattern
- 10% weight on new observation
- Gradual, stable evolution
- Resistant to outliers

## Constitution Structure

Stored in `.zero/constitutions/constitution-v{version}.json`:

```json
{
  "version": 1,
  "patterns": {
    "refactor_success": 0.850,
    "write_success": 0.920,
    "token_efficient": 0.780
  },
  "preferences": {
    "token_efficiency": 0.8,
    "parallelization": 0.7
  },
  "constraints": [],
  "updated_at": "2025-11-01T01:42:52.565Z",
  "performance_metrics": {
    "tasks_completed": 10,
    "avg_success_rate": 0.914,
    "avg_confidence": 0.914,
    "total_tokens_used": 3350,
    "avg_response_time_ms": 90.2
  }
}
```

## Advanced Usage

### Direct ConstitutionEvolver Access

```typescript
import { ConstitutionEvolver } from '@terminals-tech/semantic-mesh/learning';

const evolver = new ConstitutionEvolver({
  storageDir: '.zero/constitutions',
  emaAlpha: 0.1,
  minPatternScore: 0.3,
  maxPatternScore: 5.0
});

await evolver.initialize();

// Update patterns
const patterns = new Map([
  ['custom_pattern', 1.0],
  ['another_pattern', 0.8]
]);

await evolver.updateConstitution(patterns, {
  tasks_completed: 1,
  avg_success_rate: 0.95,
  total_tokens_used: 500
});

// Get current constitution
const constitution = await evolver.getConstitution();

// Rollback to previous version
await evolver.rollbackToVersion(3);
```

### A/B Testing (Future)

```typescript
// Start A/B test
const testId = await evolver.startABTest(
  variantA,  // Current constitution
  variantB,  // Modified constitution
  100        // Min tasks per variant
);

// Record task results
await evolver.recordTaskResult(testId, {
  taskId: 'task-1',
  variantId: 'A',
  success: true,
  confidence: 0.95,
  tokensUsed: 500,
  responseTimeMs: 100,
  timestamp: new Date(),
  patterns: new Map([['pattern', 1.0]])
});

// Get results when complete
const results = await evolver.getABTestResults(testId);
if (results.winner) {
  await evolver.promoteWinner(testId);
}
```

## Files Created

After running examples:

```
.zero/
└── constitutions/
    ├── constitution-v1.json
    ├── constitution-v2.json
    ├── constitution-v3.json
    └── ab-tests/
        └── (empty for now)
```

## Troubleshooting

### Constitution not updating
- Check `.zero/constitutions/` directory exists
- Verify operations are actually succeeding
- Ensure `initialize()` was called on MeshSemanticField

### Patterns not influencing actions
- Patterns need multiple updates to accumulate score above threshold (0.3)
- Check `valid_actions()` is using constitution patterns
- Run example tests to verify integration

### Version conflicts
- Each update creates a new version
- Use `getConstitution()` without version for latest
- Use `rollbackToVersion(n)` to revert changes

## Next Steps

1. Run both test examples to verify integration
2. Implement your own pattern tracking
3. Customize EMA alpha for faster/slower learning
4. Set up A/B testing for constitution variants
5. Integrate with ConsolidationService for cross-agent learning

## References

- Main documentation: `CONSTITUTION_INTEGRATION.md`
- Source code: `src/learning/constitution-evolver.ts`
- Integration: `src/zero/mesh-semantic-field.ts`
- Type definitions: `src/learning/index.ts`
