# ModelRouter Guide

Complete guide to using the ModelRouter for intelligent model selection based on task complexity.

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Setup](#setup)
4. [Usage](#usage)
5. [Configuration](#configuration)
6. [Complexity Estimation](#complexity-estimation)
7. [Performance Tracking](#performance-tracking)
8. [Examples](#examples)
9. [Troubleshooting](#troubleshooting)
10. [Advanced Topics](#advanced-topics)

## Overview

The ModelRouter automatically selects optimal models from your LMStudio instance based on task complexity. This enables efficient use of multi-model setups, routing simple tasks to small models (4B-10B) and complex tasks to large models (40B+).

### Key Features

- **Automatic complexity estimation** - Analyzes task text to determine complexity (0-1 scale)
- **Intelligent model selection** - Routes to optimal model based on complexity tier
- **Performance tracking** - Learns from execution history to improve routing
- **Cost/latency constraints** - Respects budget and latency requirements
- **Streaming support** - Real-time token generation for interactive experiences
- **Health monitoring** - Validates LMStudio connectivity

### Complexity Tiers

| Tier | Complexity Range | Model Size | Example Tasks |
|------|------------------|------------|---------------|
| Simple | 0.0 - 0.3 | 4B-10B | Fix typo, add comment, rename variable |
| Medium | 0.3 - 0.7 | 10B-40B | Refactor code, implement feature, debug issue |
| Complex | 0.7 - 1.0 | 40B+ | Design architecture, optimize system, security review |

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        ModelRouter                          │
├─────────────────────────────────────────────────────────────┤
│  Complexity Estimation                                      │
│  ├─ Keyword Analysis (simple vs complex keywords)           │
│  ├─ Length Analysis (longer = more complex)                 │
│  ├─ Structure Analysis (code patterns, file count)          │
│  └─ Technical Depth (production, enterprise, security)      │
├─────────────────────────────────────────────────────────────┤
│  Model Selection                                            │
│  ├─ Find models matching complexity tier                    │
│  ├─ Score candidates based on performance history           │
│  ├─ Apply cost/latency constraints                          │
│  └─ Select best model                                       │
├─────────────────────────────────────────────────────────────┤
│  Performance Tracking                                       │
│  ├─ Track latency per model                                 │
│  ├─ Track tokens/sec throughput                             │
│  ├─ Track success rate                                      │
│  └─ Use history to improve future routing                   │
├─────────────────────────────────────────────────────────────┤
│  LMStudio Integration                                       │
│  ├─ Model discovery (GET /v1/models)                        │
│  ├─ Completion requests (POST /v1/chat/completions)         │
│  ├─ Streaming support (stream=true)                         │
│  └─ Health checks                                           │
└─────────────────────────────────────────────────────────────┘
```

## Setup

### Prerequisites

1. **Install LMStudio** - Download from [lmstudio.ai](https://lmstudio.ai)
2. **Load Models** - Load multiple models covering different complexity tiers:
   - Small model (4B-10B): e.g., Qwen 2.5 Coder 7B
   - Medium model (10B-40B): e.g., DeepSeek Coder 33B
   - Large model (40B+): e.g., Qwen 2.5 72B
3. **Start Server** - Enable "Start Server" in LMStudio (default: http://localhost:1234)

### Installation

```bash
npm install @terminals-tech/semantic-mesh
```

### Basic Setup

```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';

// Create router with default config
const router = new ModelRouter({
  lmstudioURL: 'http://localhost:1234',  // Optional, default shown
});

// Initialize (discovers available models)
await router.initialize();

// Check health
const healthy = await router.healthCheck();
if (!healthy) {
  throw new Error('LMStudio not accessible');
}
```

## Usage

### Basic Execution

```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';

const router = new ModelRouter();
await router.initialize();

// Simple task (will route to small model)
const response = await router.execute({
  prompt: 'Fix the typo in this variable name',
  temperature: 0.7,
  maxTokens: 500,
});

console.log('Model:', response.selection.model.name);
console.log('Complexity:', response.selection.estimatedComplexity);
console.log('Response:', response.content);
console.log('Tokens used:', response.tokensUsed.total);
```

### Streaming Execution

```typescript
// Stream tokens in real-time
for await (const chunk of router.stream({
  prompt: 'Explain how async/await works in JavaScript',
  temperature: 0.7,
  maxTokens: 2000,
})) {
  process.stdout.write(chunk);
}
```

### Manual Model Selection

```typescript
// Get model selection without executing
const selection = router.selectModel('Design a distributed caching system');

console.log('Selected:', selection.model.name);
console.log('Reasoning:', selection.reasoning);
console.log('Estimated latency:', selection.estimatedLatency, 'ms');
console.log('Estimated cost:', selection.estimatedCost);
```

### Using Messages Array

```typescript
// Use conversational format
const response = await router.execute({
  messages: [
    { role: 'system', content: 'You are a helpful coding assistant.' },
    { role: 'user', content: 'How do I implement a binary search tree?' },
  ],
  temperature: 0.7,
  maxTokens: 1500,
});
```

## Configuration

### Router Configuration

```typescript
import { ModelRouter, ModelCapability } from '@terminals-tech/semantic-mesh';

const router = new ModelRouter({
  // LMStudio endpoint
  lmstudioURL: 'http://localhost:1234',

  // Default model to use as fallback
  defaultModel: 'qwen2.5-coder-32b',

  // Pre-configure models (optional, auto-discovered if omitted)
  models: [
    {
      id: 'qwen2.5-coder-7b',
      name: 'Qwen 2.5 Coder 7B',
      provider: 'lmstudio',
      totalParams: 7e9,
      contextWindow: 32768,
      capabilities: ['code', 'chat'],
      complexity: 'simple',
    },
    {
      id: 'deepseek-coder-33b',
      name: 'DeepSeek Coder 33B',
      provider: 'lmstudio',
      totalParams: 33e9,
      contextWindow: 16384,
      capabilities: ['code', 'chat'],
      complexity: 'medium',
    },
  ],

  // Customize complexity thresholds
  complexityThresholds: {
    simple: 0.3,   // 0.0-0.3 = simple
    medium: 0.7,   // 0.3-0.7 = medium
    complex: 1.0,  // 0.7-1.0 = complex
  },
});
```

### Execution Options

```typescript
const response = await router.execute({
  prompt: 'Your task here',
  temperature: 0.7,
  maxTokens: 2048,
}, {
  // Constraints
  maxLatency: 5000,        // Prefer faster models
  maxCost: 0.01,           // Budget constraint (for cloud models)

  // Override complexity estimation
  preferredComplexity: 'complex',  // Force complex tier
});
```

## Complexity Estimation

The router uses multiple heuristics to estimate task complexity:

### Keyword Analysis

**Complex Keywords** (increase complexity):
- Architecture: `refactor`, `optimize`, `architecture`, `design`
- Performance: `algorithm`, `performance`, `scalability`
- Systems: `security`, `distributed`, `concurrent`, `async`, `parallel`
- Integration: `database`, `API`, `infrastructure`, `integration`

**Simple Keywords** (decrease complexity):
- Basic ops: `add`, `remove`, `update`, `fix`, `typo`
- Formatting: `format`, `rename`, `delete`, `comment`, `log`

### Length Analysis

Longer prompts generally indicate more complex tasks. Contribution capped at 0.2 to avoid over-weighting.

### Structure Indicators

- Class/interface definitions: +0.1
- Test requirements: +0.15
- Creation tasks: +0.2
- Multiple files: +0.15

### Technical Depth

- Production/enterprise context: +0.1
- Debugging/troubleshooting: +0.15

### Examples

```typescript
const router = new ModelRouter();

// Simple: 0.1-0.2
router.estimateComplexity('Fix typo in README')
router.estimateComplexity('Add logging statement')

// Medium: 0.4-0.6
router.estimateComplexity('Refactor user authentication module')
router.estimateComplexity('Implement caching layer with Redis')

// Complex: 0.8-0.9
router.estimateComplexity('Design distributed system architecture')
router.estimateComplexity('Optimize database queries for production scale')
```

## Performance Tracking

The router learns from execution history to improve routing decisions.

### Tracked Metrics

- **Average latency** - Response time per model
- **Tokens/second** - Throughput per model
- **Success rate** - Completion success rate
- **Call count** - Total executions per model

### Accessing Performance Data

```typescript
const stats = router.getStats();

console.log('Available models:', stats.availableModels.length);

for (const perf of stats.performance) {
  console.log(`\nModel: ${perf.modelId}`);
  console.log(`  Calls: ${perf.callCount}`);
  console.log(`  Avg Latency: ${perf.avgLatency.toFixed(0)}ms`);
  console.log(`  Tokens/sec: ${perf.avgTokensPerSec.toFixed(1)}`);
  console.log(`  Success Rate: ${(perf.successRate * 100).toFixed(1)}%`);
}
```

### Adaptive Routing

The router uses performance history to score candidate models:

1. **Success rate** - Models with higher success rates score better
2. **Latency** - Models exceeding latency constraints are penalized
3. **Throughput** - Models with better tokens/sec are preferred

## Examples

### Example 1: Code Review Assistant

```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';

const router = new ModelRouter();
await router.initialize();

async function reviewCode(code: string): Promise<string> {
  const response = await router.execute({
    messages: [
      {
        role: 'system',
        content: 'You are a code review expert. Analyze code for issues, suggest improvements, and ensure best practices.',
      },
      {
        role: 'user',
        content: `Review this code:\n\n${code}`,
      },
    ],
    temperature: 0.3,  // Lower temperature for consistent reviews
    maxTokens: 2000,
  });

  console.log(`Reviewed with ${response.selection.model.name}`);
  return response.content;
}

const review = await reviewCode(`
function processUsers(users) {
  var result = [];
  for (var i = 0; i < users.length; i++) {
    if (users[i].active == true) {
      result.push(users[i].name);
    }
  }
  return result;
}
`);

console.log(review);
```

### Example 2: Multi-Tier Task Pipeline

```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';

const router = new ModelRouter();
await router.initialize();

async function generateTests(sourceCode: string) {
  // Step 1: Analyze code structure (simple task)
  const analysis = await router.execute({
    prompt: `List all functions in this code:\n${sourceCode}`,
    preferredComplexity: 'simple',
  });

  // Step 2: Generate comprehensive tests (complex task)
  const tests = await router.execute({
    prompt: `Generate comprehensive unit tests for:\n${sourceCode}\n\nFunctions: ${analysis.content}`,
    preferredComplexity: 'complex',
  });

  return tests.content;
}
```

### Example 3: Batch Processing with Streaming

```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';

const router = new ModelRouter();
await router.initialize();

async function explainConcepts(concepts: string[]) {
  for (const concept of concepts) {
    console.log(`\n${'='.repeat(50)}`);
    console.log(`Explaining: ${concept}`);
    console.log('='.repeat(50));

    let fullResponse = '';
    for await (const chunk of router.stream({
      prompt: `Explain ${concept} in simple terms with examples`,
      temperature: 0.8,
      maxTokens: 1000,
    })) {
      process.stdout.write(chunk);
      fullResponse += chunk;
    }

    console.log('\n');
  }
}

await explainConcepts([
  'async/await',
  'closures',
  'prototypal inheritance',
]);
```

### Example 4: Interactive Chat Loop

```typescript
import { ModelRouter } from '@terminals-tech/semantic-mesh';
import * as readline from 'readline';

const router = new ModelRouter();
await router.initialize();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const messages: Array<{role: string; content: string}> = [
  { role: 'system', content: 'You are a helpful coding assistant.' },
];

async function chat() {
  rl.question('You: ', async (input) => {
    if (input.toLowerCase() === 'exit') {
      rl.close();
      return;
    }

    messages.push({ role: 'user', content: input });

    process.stdout.write('Assistant: ');
    let response = '';

    for await (const chunk of router.stream({
      messages,
      temperature: 0.7,
      maxTokens: 2000,
    })) {
      process.stdout.write(chunk);
      response += chunk;
    }

    console.log('\n');
    messages.push({ role: 'assistant', content: response });

    chat(); // Continue conversation
  });
}

console.log('Chat started. Type "exit" to quit.\n');
chat();
```

## Troubleshooting

### LMStudio Connection Issues

**Problem**: `Failed to initialize ModelRouter: fetch failed`

**Solutions**:
1. Verify LMStudio is running
2. Check "Start Server" is enabled in LMStudio
3. Verify port (default: 1234)
4. Test endpoint manually:
   ```bash
   curl http://localhost:1234/v1/models
   ```

### No Models Available

**Problem**: `No models available from LMStudio`

**Solutions**:
1. Load models in LMStudio UI
2. Verify models are loaded (not just downloaded)
3. Check LMStudio logs for loading errors
4. Ensure sufficient VRAM available

### Wrong Model Selected

**Problem**: Router selects unexpected model

**Solutions**:
1. Check complexity estimation:
   ```typescript
   const complexity = router.estimateComplexity('your task');
   console.log('Complexity:', complexity);
   ```
2. Adjust complexity thresholds:
   ```typescript
   const router = new ModelRouter({
     complexityThresholds: {
       simple: 0.4,  // Wider simple range
       medium: 0.75,
       complex: 1.0,
     },
   });
   ```
3. Override with `preferredComplexity`:
   ```typescript
   await router.execute(request, { preferredComplexity: 'complex' });
   ```

### Timeout Errors

**Problem**: `LMStudio completion timeout after 60000ms`

**Solutions**:
1. Increase timeout:
   ```typescript
   const client = new LMStudioClient({
     baseURL: 'http://localhost:1234',
     timeout: 120000, // 2 minutes
   });
   ```
2. Reduce `maxTokens` in request
3. Use faster model
4. Check VRAM utilization in LMStudio

### Slow Performance

**Problem**: Responses are slower than expected

**Solutions**:
1. Check model loading status in LMStudio
2. Verify VRAM isn't full (unload unused models)
3. Monitor performance stats:
   ```typescript
   const stats = router.getStats();
   console.log(stats.performance);
   ```
4. Use GPU acceleration if available
5. Consider smaller models for non-critical tasks

## Advanced Topics

### Custom Complexity Estimation

For specialized domains, you can extend the router:

```typescript
class CustomRouter extends ModelRouter {
  estimateComplexity(task: string): number {
    let complexity = super.estimateComplexity(task);

    // Add domain-specific logic
    if (task.includes('quantum')) complexity += 0.3;
    if (task.includes('medical')) complexity += 0.2;

    return Math.min(1, complexity);
  }
}
```

### Cloud Model Integration

Combine local and cloud models:

```typescript
const models: ModelCapability[] = [
  // Local models (free)
  { id: 'qwen-7b', provider: 'lmstudio', ... },

  // Cloud models (paid)
  {
    id: 'claude-3-opus',
    name: 'Claude 3 Opus',
    provider: 'anthropic',
    totalParams: 100e9,
    contextWindow: 200000,
    capabilities: ['code', 'reasoning', 'vision'],
    complexity: 'complex',
    costPerInputToken: 0.000015,
    costPerOutputToken: 0.000075,
  },
];

const router = new ModelRouter({ models });

// Use cost constraints to prefer local models
const response = await router.execute(request, {
  maxCost: 0.001, // Stay under $0.001
});
```

### Performance Benchmarking

Benchmark your models:

```typescript
async function benchmarkModels(router: ModelRouter, tasks: string[]) {
  const results = new Map<string, number[]>();

  for (const task of tasks) {
    const start = Date.now();
    const response = await router.execute({ prompt: task });
    const latency = Date.now() - start;

    const modelId = response.selection.model.id;
    if (!results.has(modelId)) results.set(modelId, []);
    results.get(modelId)!.push(latency);
  }

  // Report results
  for (const [modelId, latencies] of results) {
    const avg = latencies.reduce((a, b) => a + b) / latencies.length;
    console.log(`${modelId}: ${avg.toFixed(0)}ms avg (${latencies.length} tasks)`);
  }
}
```

### Multi-Model Consensus

Use multiple models for critical decisions:

```typescript
async function getConsensus(task: string) {
  const models = ['qwen-7b', 'deepseek-33b', 'qwen-72b'];
  const responses = await Promise.all(
    models.map(model =>
      router.execute({ prompt: task }, { preferredComplexity: 'complex' })
    )
  );

  // Analyze responses for consensus
  const answers = responses.map(r => r.content);
  console.log('Consensus from', models.length, 'models:', answers);

  return answers;
}
```

### Monitoring and Observability

Integrate with OpenTelemetry:

```typescript
import { initializeTracing, withSpan } from '@terminals-tech/semantic-mesh';

initializeTracing({ serviceName: 'model-router-app' });

async function tracedExecution(task: string) {
  return withSpan('model-router.execute', async (span) => {
    const response = await router.execute({ prompt: task });

    span.setAttribute('model.id', response.selection.model.id);
    span.setAttribute('model.complexity', response.selection.estimatedComplexity);
    span.setAttribute('tokens.total', response.tokensUsed.total);

    return response;
  });
}
```

## Best Practices

1. **Initialize once** - Create router at startup, reuse across requests
2. **Use appropriate complexity** - Don't over-specify preferredComplexity
3. **Monitor performance** - Check stats regularly to validate routing
4. **Set reasonable constraints** - Use maxLatency/maxCost to control behavior
5. **Handle errors gracefully** - Wrap execute() in try/catch
6. **Stream when possible** - Better UX for long responses
7. **Batch similar tasks** - Group tasks by complexity for efficiency
8. **Keep models loaded** - Avoid loading/unloading frequently in LMStudio

## References

- [LMStudio Documentation](https://lmstudio.ai/docs)
- [OpenAI API Compatibility](https://platform.openai.com/docs/api-reference)
- [Semantic Mesh Documentation](../README.md)
