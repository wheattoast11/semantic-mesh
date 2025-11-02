# LLM Module

Intelligent model routing for multi-model LMStudio setups.

## Overview

The ModelRouter automatically selects optimal models based on task complexity, enabling efficient use of 200GB VRAM with multiple models loaded.

## Quick Start

```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';

// Initialize
const router = new ModelRouter({
  lmstudioURL: 'http://localhost:1234',
});
await router.initialize();

// Execute with automatic routing
const response = await router.execute({
  prompt: 'Explain async/await in JavaScript',
});

console.log('Model:', response.selection.model.name);
console.log('Complexity:', response.selection.estimatedComplexity);
console.log('Response:', response.content);
```

## Complexity Tiers

| Tier | Range | Models | Examples |
|------|-------|--------|----------|
| Simple | 0.0-0.3 | 4B-10B | Fix typo, add comment |
| Medium | 0.3-0.7 | 10B-40B | Refactor, implement feature |
| Complex | 0.7-1.0 | 40B+ | Design architecture, optimize system |

## Files

- `types.ts` - Type definitions for models, requests, responses
- `lmstudio-client.ts` - LMStudio API client (OpenAI-compatible)
- `model-router.ts` - Intelligent routing logic with complexity estimation

## Documentation

See [MODEL-ROUTER-GUIDE.md](../../docs/MODEL-ROUTER-GUIDE.md) for complete documentation.

## Examples

See [examples/model-router-example.ts](../../examples/model-router-example.ts) for working examples.

## Testing

```bash
npm test -- tests/model-router.test.ts
```
