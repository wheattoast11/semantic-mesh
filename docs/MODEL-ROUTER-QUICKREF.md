# ModelRouter Quick Reference

## Installation & Setup

```bash
# 1. Start LMStudio with multiple models loaded
# 2. Enable server (Tools → Start Server)
# 3. Default endpoint: http://localhost:1234
```

```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';

const router = new ModelRouter();
await router.initialize();
```

## Basic Usage

### Execute with Automatic Routing
```typescript
const response = await router.execute({
  prompt: 'Your task here',
  temperature: 0.7,
  maxTokens: 2048,
});

console.log(response.content);
console.log(response.selection.model.name);
console.log(response.tokensUsed.total);
```

### Streaming
```typescript
for await (const chunk of router.stream({
  prompt: 'Explain async/await',
})) {
  process.stdout.write(chunk);
}
```

### Messages Format
```typescript
const response = await router.execute({
  messages: [
    { role: 'system', content: 'You are a coding expert.' },
    { role: 'user', content: 'How do I use async/await?' },
  ],
});
```

## Configuration

### Custom Endpoint
```typescript
const router = new ModelRouter({
  lmstudioURL: 'http://192.168.1.100:1234',
});
```

### Pre-Configure Models
```typescript
const router = new ModelRouter({
  models: [
    {
      id: 'qwen-7b',
      name: 'Qwen 2.5 Coder 7B',
      provider: 'lmstudio',
      totalParams: 7e9,
      contextWindow: 32768,
      capabilities: ['code'],
      complexity: 'simple',
    },
  ],
});
```

### Custom Complexity Thresholds
```typescript
const router = new ModelRouter({
  complexityThresholds: {
    simple: 0.4,   // Wider simple range
    medium: 0.75,
    complex: 1.0,
  },
});
```

## Execution Options

### With Constraints
```typescript
const response = await router.execute(
  { prompt: 'Task' },
  {
    maxLatency: 5000,      // Prefer faster models
    maxCost: 0.01,         // Budget limit
  }
);
```

### Override Complexity
```typescript
const response = await router.execute(
  { prompt: 'Simple task' },
  { preferredComplexity: 'complex' }  // Force large model
);
```

## Model Selection

### Dry-Run Selection
```typescript
const selection = router.selectModel('Design distributed system');

console.log('Model:', selection.model.name);
console.log('Complexity:', selection.estimatedComplexity);
console.log('Reasoning:', selection.reasoning);
console.log('Est. Latency:', selection.estimatedLatency);
```

### Complexity Estimation Only
```typescript
const complexity = router.estimateComplexity('Refactor this code');
console.log('Complexity:', complexity); // 0.0 - 1.0
```

## Monitoring

### Performance Statistics
```typescript
const stats = router.getStats();

console.log('Available models:', stats.availableModels.length);

for (const perf of stats.performance) {
  console.log(`${perf.modelId}:`);
  console.log(`  Calls: ${perf.callCount}`);
  console.log(`  Avg Latency: ${perf.avgLatency}ms`);
  console.log(`  Tokens/sec: ${perf.avgTokensPerSec}`);
  console.log(`  Success Rate: ${perf.successRate * 100}%`);
}
```

### Health Check
```typescript
const healthy = await router.healthCheck();
if (!healthy) {
  console.error('LMStudio not accessible');
}
```

## Complexity Tiers

| Tier | Range | Models | Keywords |
|------|-------|--------|----------|
| **Simple** | 0.0 - 0.3 | 4B-10B | fix, typo, rename, format, comment, log |
| **Medium** | 0.3 - 0.7 | 10B-40B | refactor, implement, design, optimize, authenticate |
| **Complex** | 0.7 - 1.0 | 40B+ | architecture, distributed, scale, microservices, infrastructure |

## Error Handling

```typescript
try {
  const response = await router.execute({ prompt: 'Task' });
} catch (error) {
  if (error.message.includes('timeout')) {
    console.error('Request timed out');
  } else if (error.message.includes('Failed to initialize')) {
    console.error('LMStudio not running or no models loaded');
  } else {
    console.error('Execution failed:', error.message);
  }
}
```

## Common Patterns

### Code Review
```typescript
async function reviewCode(code: string) {
  const response = await router.execute({
    messages: [
      { role: 'system', content: 'You are a code review expert.' },
      { role: 'user', content: `Review:\n${code}` },
    ],
    temperature: 0.3,
  });
  return response.content;
}
```

### Interactive Chat
```typescript
const messages = [
  { role: 'system', content: 'You are a helpful assistant.' }
];

async function chat(userInput: string) {
  messages.push({ role: 'user', content: userInput });

  const response = await router.execute({ messages });

  messages.push({ role: 'assistant', content: response.content });
  return response.content;
}
```

### Batch Processing
```typescript
async function processTasks(tasks: string[]) {
  const results = await Promise.all(
    tasks.map(task => router.execute({ prompt: task }))
  );

  return results.map(r => ({
    content: r.content,
    model: r.selection.model.name,
    complexity: r.selection.estimatedComplexity,
  }));
}
```

## Troubleshooting

| Error | Solution |
|-------|----------|
| Connection refused | Start LMStudio server |
| No models available | Load models in LMStudio |
| Timeout | Increase `timeout` in config or reduce `maxTokens` |
| Wrong model selected | Adjust `complexityThresholds` or use `preferredComplexity` |

## LMStudio Client (Low-Level)

For direct control without routing:

```typescript
import { LMStudioClient } from '@terminals-tech/semantic-mesh';

const client = new LMStudioClient({
  baseURL: 'http://localhost:1234',
  timeout: 60000,
});

// List models
const models = await client.listModels();

// Direct completion
const response = await client.completion(
  { prompt: 'Hello' },
  'qwen-7b'
);

// Stream
for await (const chunk of client.streamCompletion(
  { prompt: 'Hello' },
  'qwen-7b'
)) {
  console.log(chunk);
}
```

## Type Definitions

```typescript
import type {
  ModelCapability,
  ModelSelection,
  LLMRequest,
  LLMResponse,
  RouterConfig,
} from '@terminals-tech/semantic-mesh';
```

## Full Documentation

See [MODEL-ROUTER-GUIDE.md](./MODEL-ROUTER-GUIDE.md) for complete guide with examples, architecture, and advanced topics.
