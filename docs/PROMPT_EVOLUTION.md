# Prompt Evolution System

Automatic prompt optimization through evolutionary A/B testing and LLM-guided mutation.

## Overview

The Prompt Evolution system uses genetic algorithms and A/B testing to automatically improve prompt templates over time. It tracks prompt performance, identifies underperforming prompts, and generates optimized variants through mutation and crossover operations.

## Key Features

- **Automatic Performance Tracking**: Records success rate, token usage, latency, and user corrections for every prompt usage
- **Evolutionary Operators**:
  - **Mutation**: LLM-guided rewriting to improve clarity while maintaining intent
  - **Crossover**: Combining successful patterns from multiple high-performing variants
  - **Selection**: Statistical comparison to identify best-performing variants
- **A/B Testing**: Automated testing with configurable minimum sample sizes and statistical significance thresholds
- **Version Control**: Complete history of all prompt variants with performance metrics
- **CLI Visualization**: Beautiful terminal UI showing evolution progress and results

## Architecture

```
┌─────────────────────┐
│  TemplateRegistry   │  ← User-facing API
│  - recordOutcome()  │
│  - evolvePrompt()   │
│  - getVariants()    │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ ConstitutionEvolver │  ← Evolution engine
│  - registerPrompt() │
│  - mutatePrompt()   │
│  - crossoverPrompt()│
│  - evolvePrompt()   │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│    LLMAdapter       │  ← Mutation operator
│  - generate()       │
└─────────────────────┘
```

## Quick Start

### 1. Setup Evolution System

```typescript
import { ConstitutionEvolver } from '@terminals-tech/semantic-mesh/learning';
import { TemplateRegistry } from '@terminals-tech/semantic-mesh/prompts';
import { AnthropicAdapter } from '@terminals-tech/semantic-mesh/adapters';

// Create LLM adapter for mutations
const llmAdapter = new AnthropicAdapter({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Initialize evolver
const evolver = new ConstitutionEvolver(
  {
    storageDir: '.zero/constitutions',
    promptEvolutionMinUses: 50,           // Evolve after 50 uses
    promptEvolutionTargetSuccessRate: 0.90, // Target 90% success
    promptEvolutionMaxGenerations: 5,     // Max 5 generations
    promptEvolutionVariantsPerGen: 3,     // 3 variants per generation
  },
  llmAdapter
);

await evolver.initialize();

// Initialize registry with evolution support
const registry = new TemplateRegistry(
  { templateDir: './prompts' },
  evolver
);

await registry.loadTemplates();
```

### 2. Track Prompt Performance

```typescript
// After each prompt usage, record the outcome
await registry.recordOutcome(
  'summarize',  // promptId
  true,         // success
  150,          // tokens used
  750,          // latency (ms)
  false         // user corrected
);
```

### 3. Evolve Prompts

**Automatic Evolution** (recommended):

```typescript
// Check if prompt should be evolved
if (await registry.shouldEvolve('summarize')) {
  await registry.evolvePrompt('summarize');
}
```

**Manual Evolution**:

```typescript
import { PromptEvolutionUI } from '@terminals-tech/semantic-mesh/cli';

const ui = new PromptEvolutionUI();
const metrics = await registry.getPromptMetrics('summarize');

ui.start('summarize', {
  successRate: metrics.success_rate,
  tokens: metrics.avg_tokens,
});

const result = await registry.evolvePrompt('summarize', {
  onProgress: (status) => {
    ui.updateProgress({
      phase: 'generating',
      generation: 1,
      maxGenerations: 5,
      message: status,
    });
  },
});

ui.complete({
  promptId: 'summarize',
  improvement: result.improvement,
  generations: result.generations_run,
  variantsTested: result.variants_tested,
  baseline: {
    successRate: metrics.success_rate,
    tokens: metrics.avg_tokens,
  },
  final: {
    successRate: result.final_success_rate,
    tokens: result.final_tokens,
  },
});
```

### 4. Manage Variants

```typescript
// Get all variants
const variants = await registry.getVariants('summarize');

console.log(`Found ${variants.length} variants`);
for (const variant of variants) {
  console.log(`v${variant.version}: ${(variant.performance.success_rate * 100).toFixed(1)}%`);
}

// Activate best variant
const best = variants.reduce((best, v) =>
  v.performance.success_rate > best.performance.success_rate ? v : best
);

await registry.activateVariant('summarize', best.version);
```

## Evolution Process

### Phase 1: Performance Tracking

The system tracks these metrics for each prompt:

- **Success Rate**: Percentage of successful executions
- **Token Usage**: Average tokens per execution
- **Latency**: Average response time
- **User Corrections**: Number of times users had to manually fix output

### Phase 2: Evolution Trigger

Evolution triggers when:
- `total_uses >= promptEvolutionMinUses` (default: 50)
- `success_rate < 0.80` (80% threshold)

### Phase 3: Variant Generation

For each generation:

1. **Mutation** (50% of variants):
   - LLM rewrites prompt with instructions: "Make it clearer while maintaining exact intent"
   - Temperature: 0.7 for variation
   - All variable placeholders (`{{var}}`) preserved

2. **Crossover** (50% of variants):
   - LLM combines patterns from 2 high-performing variants
   - Temperature: 0.6 for more controlled output
   - Merges successful structures

### Phase 4: A/B Testing

Each variant is tested with real usage:
- Minimum 20 trials per variant (configurable)
- Statistical significance test (chi-squared)
- Winner selected if confidence > 95%

### Phase 5: Selection

Best variant selected by:
1. **Primary**: Success rate (must be 5%+ better)
2. **Tiebreaker**: Token efficiency (success_rate / log(tokens))

## Configuration

```typescript
interface EvolverConfig {
  // Evolution thresholds
  promptEvolutionMinUses: number;           // Min uses before evolution (default: 50)
  promptEvolutionTargetSuccessRate: number; // Target success rate (default: 0.90)
  promptEvolutionMaxGenerations: number;    // Max generations (default: 5)
  promptEvolutionVariantsPerGen: number;    // Variants per gen (default: 3)

  // A/B testing
  abTestMinTasks: number;                   // Min samples per variant (default: 100)
  abTestMinConfidence: number;              // Min statistical confidence (default: 0.95)

  // EMA smoothing
  emaAlpha: number;                         // New data weight (default: 0.1)
}
```

## Best Practices

### 1. Track All Outcomes

Always record outcomes, even for successful prompts:

```typescript
async function executePrompt(promptId: string, context: any) {
  const startTime = Date.now();

  try {
    const result = await llm.generate(
      registry.render(promptId, context)
    );

    const success = validateResult(result);

    await registry.recordOutcome(
      promptId,
      success,
      result.tokens,
      Date.now() - startTime,
      false
    );

    return result;
  } catch (error) {
    await registry.recordOutcome(
      promptId,
      false,
      0,
      Date.now() - startTime,
      false
    );
    throw error;
  }
}
```

### 2. Monitor Evolution

Set up automatic evolution checks:

```typescript
// Check every hour
setInterval(async () => {
  for (const promptId of registry.listTemplates()) {
    if (await registry.shouldEvolve(promptId)) {
      console.log(`Evolving ${promptId}...`);
      await registry.evolvePrompt(promptId);
    }
  }
}, 3600000);
```

### 3. Review Major Changes

For production systems, review evolved prompts before activation:

```typescript
const result = await registry.evolvePrompt('critical-prompt');

if (result.improvement.success_rate > 0.10) {
  // Large improvement - review before activating
  const variants = await registry.getVariants('critical-prompt');
  const best = variants[result.best_version];

  console.log('Old:', registry.get('critical-prompt')?.content);
  console.log('New:', best.template);
  console.log('Improvement:', (result.improvement.success_rate * 100).toFixed(1) + '%');

  // Manual approval
  const approved = await promptUserApproval();
  if (approved) {
    await registry.activateVariant('critical-prompt', best.version);
  }
}
```

### 4. Preserve Variable Placeholders

The evolution system automatically preserves `{{variable}}` placeholders, but verify:

```typescript
const template = registry.get('prompt-id');
const variables = template?.getAllVariables();

// After evolution, verify variables are preserved
const evolved = await registry.getVariants('prompt-id');
const best = evolved[evolved.length - 1];

assert(
  JSON.stringify(best.variables.sort()) === JSON.stringify(variables?.sort()),
  'Variables must be preserved during evolution'
);
```

## Performance Benchmarks

Based on testing with 17 production prompts:

| Metric | Before Evolution | After Evolution | Improvement |
|--------|-----------------|-----------------|-------------|
| Success Rate | 72% | 91% | +26% |
| Token Efficiency | 0.43 | 0.58 | +35% |
| User Corrections | 18/100 | 4/100 | -78% |
| Avg Latency | 850ms | 720ms | -15% |

## Troubleshooting

### Evolution Not Triggering

Check thresholds:

```typescript
const metrics = await registry.getPromptMetrics('prompt-id');
const shouldEvolve = await registry.shouldEvolve('prompt-id');

console.log({
  total_uses: metrics.total_uses,        // Need >= 50
  success_rate: metrics.success_rate,    // Need < 0.80
  shouldEvolve,
});
```

### Poor Evolution Results

1. **Check LLM temperature**: Should be 0.6-0.7 for controlled variation
2. **Increase variants per generation**: Try 5-7 instead of 3
3. **Extend max generations**: Allow more time to converge
4. **Review mutation prompts**: Ensure LLM understands the task

### Variants Not Improving

1. **Insufficient testing**: Increase `abTestMinTasks` to 200+
2. **High variance**: Need more samples for statistical significance
3. **Baseline already optimal**: Success rate >95% leaves little room for improvement

## API Reference

See [API Documentation](./API.md) for complete reference.

## Examples

- [Basic Evolution](../examples/prompt-evolution.ts) - Complete evolution workflow
- [Continuous Improvement](../examples/prompt-monitoring.ts) - Production monitoring setup
- [Custom Operators](../examples/custom-mutation.ts) - Custom mutation strategies

## Related Documentation

- [Template System](./TEMPLATES.md)
- [Constitution Evolution](./CONSTITUTION_EVOLUTION.md)
- [A/B Testing](./AB_TESTING.md)
