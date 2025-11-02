# Prompt Evolution - Integration Guide

Quick guide to integrate prompt evolution into your semantic-mesh application.

## 30-Second Integration

```typescript
import { ConstitutionEvolver } from '@terminals-tech/semantic-mesh/learning';
import { TemplateRegistry } from '@terminals-tech/semantic-mesh/prompts';
import { AnthropicAdapter } from '@terminals-tech/semantic-mesh/adapters';

// 1. Setup (one-time)
const llm = new AnthropicAdapter({ apiKey: process.env.ANTHROPIC_API_KEY });
const evolver = new ConstitutionEvolver({ storageDir: '.zero/constitutions' }, llm);
await evolver.initialize();

const registry = new TemplateRegistry({ templateDir: './prompts' }, evolver);
await registry.loadTemplates();

// 2. Track usage (after each prompt execution)
await registry.recordOutcome(promptId, success, tokens, latency);

// 3. Auto-evolve (background process)
setInterval(async () => {
  for (const id of registry.listTemplates()) {
    if (await registry.shouldEvolve(id)) {
      await registry.evolvePrompt(id);
    }
  }
}, 3600000); // hourly
```

## Step-by-Step Integration

### Step 1: Install Dependencies

Already included in semantic-mesh:
- `@anthropic-ai/sdk` or `openai` (for LLM mutations)
- `ora`, `chalk`, `boxen` (for CLI UI)

### Step 2: Create LLM Adapter

**Option A: Use Anthropic (Claude)**

```typescript
import { AnthropicAdapter } from '@terminals-tech/semantic-mesh/adapters';

const llmAdapter = new AnthropicAdapter({
  apiKey: process.env.ANTHROPIC_API_KEY,
  model: 'claude-3-5-sonnet-20241022', // Fast, cost-effective
});
```

**Option B: Use OpenAI (GPT-4)**

```typescript
import { OpenAIAdapter } from '@terminals-tech/semantic-mesh/adapters';

const llmAdapter = new OpenAIAdapter({
  apiKey: process.env.OPENAI_API_KEY,
  model: 'gpt-4-turbo-preview', // Good for mutations
});
```

**Option C: Custom Adapter**

```typescript
import { LLMAdapter } from '@terminals-tech/semantic-mesh/learning';

class CustomLLMAdapter implements LLMAdapter {
  async generate(prompt: string, options?: { temperature?: number }): Promise<string> {
    // Your LLM call here
    const response = await yourLLM.generate(prompt, {
      temperature: options?.temperature || 1.0,
    });
    return response.text;
  }
}

const llmAdapter = new CustomLLMAdapter();
```

### Step 3: Initialize Evolution System

```typescript
import { ConstitutionEvolver } from '@terminals-tech/semantic-mesh/learning';

const evolver = new ConstitutionEvolver(
  {
    storageDir: '.zero/constitutions',
    promptEvolutionMinUses: 50,           // Trigger after 50 uses
    promptEvolutionTargetSuccessRate: 0.90, // Target 90% success
    promptEvolutionMaxGenerations: 5,     // Up to 5 generations
    promptEvolutionVariantsPerGen: 3,     // 3 variants per generation
  },
  llmAdapter
);

await evolver.initialize();
```

### Step 4: Initialize Template Registry

```typescript
import { TemplateRegistry } from '@terminals-tech/semantic-mesh/prompts';

const registry = new TemplateRegistry(
  {
    templateDir: './prompts',           // Your templates directory
    cacheEnabled: true,                 // Cache templates in memory
    strictValidation: true,             // Validate variable schemas
  },
  evolver                               // Link to evolution system
);

await registry.loadTemplates();
console.log('Loaded:', registry.listTemplates().join(', '));
```

### Step 5: Wrap Your Prompt Execution

**Before** (without evolution):
```typescript
const prompt = registry.render('summarize', { text: article });
const result = await llm.generate(prompt);
```

**After** (with evolution):
```typescript
const prompt = registry.render('summarize', { text: article });
const startTime = Date.now();

try {
  const result = await llm.generate(prompt);
  const success = validateOutput(result);

  // Track outcome
  await registry.recordOutcome(
    'summarize',
    success,
    result.usage.total_tokens,
    Date.now() - startTime,
    false // user didn't correct
  );

  return result;
} catch (error) {
  // Track failure
  await registry.recordOutcome(
    'summarize',
    false,
    0,
    Date.now() - startTime,
    false
  );
  throw error;
}
```

### Step 6: Add Automatic Evolution

**Option A: Background Interval**

```typescript
setInterval(async () => {
  for (const promptId of registry.listTemplates()) {
    if (await registry.shouldEvolve(promptId)) {
      console.log(`Evolving ${promptId}...`);
      await registry.evolvePrompt(promptId);
    }
  }
}, 3600000); // Check every hour
```

**Option B: On-Demand (after recording outcome)**

```typescript
await registry.recordOutcome(promptId, success, tokens, latency);

// Check immediately after each use
if (await registry.shouldEvolve(promptId)) {
  // Run in background
  registry.evolvePrompt(promptId).catch(console.error);
}
```

**Option C: Manual Trigger**

```typescript
// In admin dashboard or CLI
import { PromptEvolutionUI } from '@terminals-tech/semantic-mesh/cli';

const ui = new PromptEvolutionUI();
const metrics = await registry.getPromptMetrics(promptId);

ui.start(promptId, {
  successRate: metrics.success_rate,
  tokens: metrics.avg_tokens,
});

const result = await registry.evolvePrompt(promptId, {
  onProgress: (status) => ui.updateProgress({ /* ... */ })
});

ui.complete({ /* ... */ });
```

## Integration Patterns

### Pattern 1: Wrapper Function

```typescript
async function executePrompt(
  promptId: string,
  context: Record<string, any>,
  options?: { validate?: (result: any) => boolean }
) {
  const prompt = registry.render(promptId, context);
  const startTime = Date.now();

  try {
    const result = await llm.generate(prompt);
    const success = options?.validate?.(result) ?? true;

    await registry.recordOutcome(
      promptId,
      success,
      result.usage.total_tokens,
      Date.now() - startTime,
      false
    );

    return result;
  } catch (error) {
    await registry.recordOutcome(promptId, false, 0, Date.now() - startTime, false);
    throw error;
  }
}

// Usage
const summary = await executePrompt('summarize', { text: article }, {
  validate: (r) => r.text.length > 0
});
```

### Pattern 2: Middleware (Express/Fastify)

```typescript
import { Request, Response, NextFunction } from 'express';

function promptEvolutionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const originalSend = res.send;

  res.send = function(data) {
    // Record outcome after response sent
    const success = res.statusCode === 200;
    const tokens = res.locals.tokens || 0;
    const latency = Date.now() - req.locals.startTime;

    registry.recordOutcome(
      req.locals.promptId,
      success,
      tokens,
      latency,
      false
    ).catch(console.error);

    return originalSend.call(this, data);
  };

  next();
}

app.use(promptEvolutionMiddleware);
```

### Pattern 3: Decorator (TypeScript)

```typescript
function TrackPromptOutcome(promptId: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const startTime = Date.now();

      try {
        const result = await originalMethod.apply(this, args);

        await registry.recordOutcome(
          promptId,
          true,
          result.tokens,
          Date.now() - startTime,
          false
        );

        return result;
      } catch (error) {
        await registry.recordOutcome(promptId, false, 0, Date.now() - startTime, false);
        throw error;
      }
    };

    return descriptor;
  };
}

class PromptService {
  @TrackPromptOutcome('summarize')
  async summarize(text: string) {
    return llm.generate(registry.render('summarize', { text }));
  }
}
```

## Environment Configuration

```bash
# .env
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...

# Evolution config
PROMPT_EVOLUTION_MIN_USES=50
PROMPT_EVOLUTION_TARGET_SUCCESS_RATE=0.90
PROMPT_EVOLUTION_MAX_GENERATIONS=5
PROMPT_EVOLUTION_VARIANTS_PER_GEN=3

# Storage
CONSTITUTION_STORAGE_DIR=.zero/constitutions
TEMPLATE_DIR=./prompts
```

```typescript
import { config } from 'dotenv';
config();

const evolver = new ConstitutionEvolver({
  storageDir: process.env.CONSTITUTION_STORAGE_DIR || '.zero/constitutions',
  promptEvolutionMinUses: parseInt(process.env.PROMPT_EVOLUTION_MIN_USES || '50'),
  promptEvolutionTargetSuccessRate: parseFloat(process.env.PROMPT_EVOLUTION_TARGET_SUCCESS_RATE || '0.90'),
  promptEvolutionMaxGenerations: parseInt(process.env.PROMPT_EVOLUTION_MAX_GENERATIONS || '5'),
  promptEvolutionVariantsPerGen: parseInt(process.env.PROMPT_EVOLUTION_VARIANTS_PER_GEN || '3'),
}, llmAdapter);
```

## Monitoring & Observability

### Metrics to Track

```typescript
// Get current metrics
const metrics = await registry.getPromptMetrics(promptId);
console.log({
  success_rate: metrics.success_rate,
  avg_tokens: metrics.avg_tokens,
  avg_latency: metrics.avg_latency,
  total_uses: metrics.total_uses,
  user_corrections: metrics.user_corrections,
});

// Track evolution events
evolver.on('evolution_started', ({ promptId }) => {
  metrics.increment('evolution.started', { promptId });
});

evolver.on('evolution_completed', ({ promptId, improvement }) => {
  metrics.gauge('evolution.improvement', improvement.success_rate, { promptId });
});
```

### Logging

```typescript
import { logger } from './logger';

// Before evolution
logger.info('Starting evolution', {
  promptId,
  baseline: {
    success_rate: metrics.success_rate,
    avg_tokens: metrics.avg_tokens,
  },
});

// After evolution
logger.info('Evolution completed', {
  promptId,
  improvement: {
    success_rate: result.improvement.success_rate,
    token_efficiency: result.improvement.token_efficiency,
  },
  variants_tested: result.variants_tested,
});
```

### Alerting

```typescript
// Alert on poor performance
if (metrics.success_rate < 0.70 && metrics.total_uses > 100) {
  alerting.send({
    severity: 'warning',
    message: `Prompt "${promptId}" has low success rate: ${(metrics.success_rate * 100).toFixed(1)}%`,
    details: metrics,
  });
}

// Alert on successful evolution
if (result.improvement.success_rate > 0.10) {
  alerting.send({
    severity: 'info',
    message: `Prompt "${promptId}" improved by ${(result.improvement.success_rate * 100).toFixed(1)}%`,
    details: result,
  });
}
```

## Production Checklist

- [ ] LLM adapter configured with API keys
- [ ] ConstitutionEvolver initialized with storage directory
- [ ] TemplateRegistry linked to evolver
- [ ] All prompt executions wrapped with `recordOutcome()`
- [ ] Background evolution process running
- [ ] Metrics tracking enabled
- [ ] Logging configured
- [ ] Alerting rules set up
- [ ] Manual approval workflow for critical prompts
- [ ] Rollback procedure documented
- [ ] Performance benchmarks established

## Troubleshooting

### Evolution Not Triggering

```typescript
// Debug
const metrics = await registry.getPromptMetrics(promptId);
const shouldEvolve = await registry.shouldEvolve(promptId);

console.log({
  total_uses: metrics.total_uses,        // Need >= 50
  success_rate: metrics.success_rate,    // Need < 0.80
  shouldEvolve,                          // Should be true
});
```

### Poor Evolution Results

```typescript
// Increase sampling
const evolver = new ConstitutionEvolver({
  promptEvolutionMinUses: 100,          // More data before evolution
  abTestMinTasks: 200,                  // More tests per variant
  promptEvolutionVariantsPerGen: 5,     // More variants
}, llmAdapter);
```

### High Costs

```typescript
// Use cheaper model for mutations
const llmAdapter = new AnthropicAdapter({
  apiKey: process.env.ANTHROPIC_API_KEY,
  model: 'claude-3-haiku-20240307',     // Cheaper, faster
});

// Or reduce variants
const evolver = new ConstitutionEvolver({
  promptEvolutionMaxGenerations: 3,     // Fewer generations
  promptEvolutionVariantsPerGen: 2,     // Fewer variants
}, llmAdapter);
```

## Next Steps

1. Start tracking outcomes for existing prompts
2. Monitor performance metrics
3. Run manual evolution on worst performers
4. Enable automatic evolution
5. Review and activate best variants
6. Iterate and refine

## Support

- Documentation: [docs/PROMPT_EVOLUTION.md](./PROMPT_EVOLUTION.md)
- Example: [examples/prompt-evolution.ts](../examples/prompt-evolution.ts)
- Tests: [tests/prompt-evolution.test.ts](../tests/prompt-evolution.test.ts)
- Issues: GitHub Issues
