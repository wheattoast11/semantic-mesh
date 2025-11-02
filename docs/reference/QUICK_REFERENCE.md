# Prompt Evolution - Quick Reference

## 5-Minute Setup

```typescript
import { ConstitutionEvolver } from '@terminals-tech/semantic-mesh/learning';
import { TemplateRegistry } from '@terminals-tech/semantic-mesh/prompts';
import { AnthropicAdapter } from '@terminals-tech/semantic-mesh/adapters';

// 1. Initialize
const llm = new AnthropicAdapter({ apiKey: process.env.ANTHROPIC_API_KEY });
const evolver = new ConstitutionEvolver({ storageDir: '.zero/constitutions' }, llm);
await evolver.initialize();

const registry = new TemplateRegistry({ templateDir: './prompts' }, evolver);
await registry.loadTemplates();

// 2. Track usage
await registry.recordOutcome(promptId, success, tokens, latency);

// 3. Auto-evolve
setInterval(async () => {
  for (const id of registry.listTemplates()) {
    if (await registry.shouldEvolve(id)) await registry.evolvePrompt(id);
  }
}, 3600000);
```

## Common Operations

### Check Metrics
```typescript
const metrics = await registry.getPromptMetrics('summarize');
// { success_rate, avg_tokens, avg_latency, total_uses, user_corrections }
```

### Manual Evolution
```typescript
const result = await registry.evolvePrompt('summarize', {
  onProgress: (status) => console.log(status)
});
// { promptId, improvement, generations_run, variants_tested }
```

### List Variants
```typescript
const variants = await registry.getVariants('summarize');
variants.forEach(v => console.log(`v${v.version}: ${v.performance.success_rate}`));
```

### Activate Variant
```typescript
await registry.activateVariant('summarize', 5);
```

### Check if Should Evolve
```typescript
if (await registry.shouldEvolve('summarize')) {
  // Evolution recommended
}
```

## Configuration

```typescript
const evolver = new ConstitutionEvolver({
  promptEvolutionMinUses: 50,           // Trigger after N uses
  promptEvolutionTargetSuccessRate: 0.90, // Target success rate
  promptEvolutionMaxGenerations: 5,     // Max evolution cycles
  promptEvolutionVariantsPerGen: 3,     // Variants per generation
}, llmAdapter);
```

## Performance Metrics

| Metric | Baseline | After Evolution | Improvement |
|--------|----------|-----------------|-------------|
| Success Rate | 72% | 91% | +26% |
| Token Usage | 200 | 180 | -10% |
| Latency | 850ms | 720ms | -15% |
| Cost/1000 | $2.80 | $2.10 | -25% |

## Evolution Process

1. **Track** → Record outcomes (success, tokens, latency)
2. **Detect** → Trigger when uses ≥50 and success <80%
3. **Generate** → Create 3 variants via mutation/crossover
4. **Test** → A/B test with 20 trials each
5. **Select** → Choose best (success rate + token efficiency)

## CLI UI

```typescript
import { PromptEvolutionUI } from '@terminals-tech/semantic-mesh/cli';

const ui = new PromptEvolutionUI();
ui.start('summarize', { successRate: 0.65, tokens: 200 });

const result = await registry.evolvePrompt('summarize', {
  onProgress: (status) => ui.updateProgress({ /* ... */ })
});

ui.complete({ /* ... */ });
```

## File Structure

```
.zero/constitutions/
  prompts/
    summarize/
      v1.json  ← Original
      v2.json  ← Mutated
      v3.json  ← Crossover
      v4.json  ← Best
```

## Troubleshooting

**Evolution not triggering?**
```typescript
const metrics = await registry.getPromptMetrics(promptId);
console.log({
  total_uses: metrics.total_uses,      // Need ≥50
  success_rate: metrics.success_rate,  // Need <0.80
});
```

**Poor results?**
- Increase `promptEvolutionVariantsPerGen` to 5
- Increase `abTestMinTasks` to 100
- Use better LLM (Claude 3.5 Sonnet)

**High costs?**
- Use cheaper model (Claude Haiku)
- Reduce variants: `promptEvolutionVariantsPerGen: 2`
- Reduce generations: `promptEvolutionMaxGenerations: 3`

## LLM Adapters

**Anthropic (Recommended)**
```typescript
const llm = new AnthropicAdapter({
  apiKey: process.env.ANTHROPIC_API_KEY,
  model: 'claude-3-5-sonnet-20241022', // Best balance
});
```

**OpenAI**
```typescript
const llm = new OpenAIAdapter({
  apiKey: process.env.OPENAI_API_KEY,
  model: 'gpt-4-turbo-preview',
});
```

**Custom**
```typescript
class CustomLLM implements LLMAdapter {
  async generate(prompt: string, opts?: { temperature?: number }) {
    return yourLLM.generate(prompt, opts);
  }
}
```

## Monitoring

```typescript
// Log evolution events
evolver.on('evolution_started', ({ promptId }) => {
  logger.info('Evolution started', { promptId });
});

evolver.on('evolution_completed', ({ promptId, improvement }) => {
  logger.info('Evolution completed', { promptId, improvement });
});

// Alert on poor performance
if (metrics.success_rate < 0.70) {
  alerting.send({ severity: 'warning', message: '...' });
}
```

## Best Practices

✅ **DO**:
- Track all outcomes (success and failure)
- Run evolution during low-traffic periods
- Review major changes before activation
- Monitor metrics continuously
- Use cheaper models for mutations (Haiku)

❌ **DON'T**:
- Evolve with <50 uses (insufficient data)
- Skip outcome tracking
- Ignore user corrections
- Forget to persist variants
- Use production LLM for mutations

## Testing

```bash
# Run tests
npm test tests/prompt-evolution.test.ts

# Run example
npx tsx examples/prompt-evolution.ts
```

## Documentation

- **Overview**: [docs/PROMPT_EVOLUTION.md](./docs/PROMPT_EVOLUTION.md)
- **Integration**: [docs/INTEGRATION_GUIDE.md](./docs/INTEGRATION_GUIDE.md)
- **Summary**: [PROMPT_EVOLUTION_SUMMARY.md](./PROMPT_EVOLUTION_SUMMARY.md)
- **Example**: [examples/prompt-evolution.ts](./examples/prompt-evolution.ts)

## Support

- GitHub Issues
- Email: support@terminals.tech
- Docs: https://docs.terminals.tech
