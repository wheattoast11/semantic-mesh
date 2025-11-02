# Prompt Template Registry

This directory contains centralized prompt templates for the semantic-mesh system. All prompts are extracted from hardcoded strings and organized into a structured registry for:

- **Evolutionary optimization** via ConstitutionEvolver
- **Usage tracking** and performance monitoring
- **A/B testing** and prompt comparison
- **Version control** and historical tracking

## Directory Structure

```
prompts/
├── agents/          # Agent coordination prompts
│   ├── anthropic-system.txt      # System prompt for Claude agents
│   ├── anthropic-user.txt        # User prompt for task execution
│   └── task-decomposition.txt    # Task decomposition patterns
├── skills/          # Skill-specific prompts
│   ├── code-analysis.txt         # Code quality analysis
│   └── test-generation.txt       # Test case generation
├── system/          # Core system prompts
│   ├── task-complexity-estimator.txt  # Complexity scoring
│   ├── model-selection.txt            # Model routing decisions
│   ├── semantic-matching.txt          # Agent-task matching
│   ├── zero-operation-system.txt      # Zero coding operations
│   ├── zero-operation-user.txt        # Zero user instructions
│   ├── approval-request.txt           # HITL approval workflows
│   └── convergence-alert.txt          # System health alerts
└── ui/              # User-facing prompts
    ├── agent-registration.txt    # Registration confirmations
    └── task-claimed.txt          # Task status updates
```

## Template Format

Templates use a frontmatter + content format:

```
---
description: Brief description of the prompt
schema:
  variable_name:
    type: string
    required: true
    description: What this variable represents
---
Template content with {{variables}} and {{#if conditions}}.
```

### Supported Template Syntax

- **Variables**: `{{variable_name}}` or `{{nested.property}}`
- **Conditionals**: `{{#if condition}}...{{#else}}...{{/if}}`
- **Loops**: `{{#each array}}{{this}}{{/each}}`
- **Unless**: `{{#unless condition}}...{{/unless}}`

## Usage

### TypeScript

```typescript
import { getPromptManager } from '@terminals-tech/semantic-mesh/prompts';

const manager = await getPromptManager();

// Render a prompt
const result = manager.render('system/task-complexity-estimator', {
  task: 'Implement distributed caching',
  hardware: { platform: 'darwin', cpu: { vendor: 'Apple' } }
});

console.log(result.rendered);
console.log(`Estimated tokens: ${result.tokensEstimate}`);

// Track outcomes
manager.recordOutcome('system/task-complexity-estimator', true, 150);

// Get statistics
const stats = manager.getStats('system/task-complexity-estimator');
console.log(`Success rate: ${stats.successRate * 100}%`);
```

### CLI

```bash
# List all prompts
mesh prompts list

# Render a prompt
mesh prompts render system/task-complexity-estimator --var task="Build API"

# View statistics
mesh prompts stats

# Export for analysis
mesh prompts export --format json > prompt-stats.json
```

## Integration Points

### 1. Anthropic Adapter
- `agents/anthropic-system.txt` - System prompt for Claude
- `agents/anthropic-user.txt` - User task prompt

**Modified files:**
- `src/adapters/anthropic.ts` - Updated `buildSystemPrompt()` and `buildUserPrompt()`

### 2. Model Router
- `system/task-complexity-estimator.txt` - Complexity estimation
- `system/model-selection.txt` - Model selection logic

**Target files:**
- `src/llm/model-router.ts` - `estimateComplexity()` method

### 3. Zero Operations
- `system/zero-operation-system.txt` - Zero system prompt
- `system/zero-operation-user.txt` - Code context prompt

**Modified files:**
- `src/zero/prompt-builder.ts` - `buildSystemPrompt()` and `buildUserPrompt()`

### 4. Task Decomposition
- `agents/task-decomposition.txt` - Decomposition patterns

**Target files:**
- `src/coordination/decomposition.ts` - `decompose()` method

### 5. Approval Workflows
- `system/approval-request.txt` - HITL approval formatting

**Target files:**
- `src/coordination/approval-manager.ts` - Approval request formatting

## Evolution Integration

The PromptManager tracks usage statistics for evolutionary optimization:

```typescript
// Export statistics for ConstitutionEvolver
const stats = manager.exportStats();

// Stats include:
// - Usage count
// - Success rate
// - Token averages
// - Performance metrics

// Feed to evolver for optimization
const evolver = new ConstitutionEvolver();
evolver.optimizePrompts(stats);
```

### Tracked Metrics

- **Usage count**: Total number of times prompt was rendered
- **Success rate**: Percentage of successful outcomes
- **Avg tokens input**: Average input token count
- **Avg tokens output**: Average output token count
- **Total tokens**: Cumulative token usage
- **First/last used**: Temporal tracking

## Adding New Prompts

1. Create template file in appropriate directory:
   ```bash
   touch prompts/skills/new-skill.txt
   ```

2. Add frontmatter metadata:
   ```
   ---
   description: What this prompt does
   schema:
     param1:
       type: string
       required: true
   ---
   ```

3. Write template content with variables:
   ```
   Perform {{task}} on {{code}}.
   ```

4. Use in code:
   ```typescript
   const result = manager.render('skills/new-skill', {
     task: 'refactor',
     code: sourceCode
   });
   ```

5. Track outcomes:
   ```typescript
   manager.recordOutcome('skills/new-skill', success, outputTokens);
   ```

## Performance Monitoring

View top performers:
```typescript
const topPerformers = manager.getTopPerformers(10);
topPerformers.forEach(s => {
  console.log(`${s.promptId}: ${s.successRate * 100}%`);
});
```

Find prompts needing optimization:
```typescript
const needsWork = manager.getNeedsOptimization(0.8); // <80% success
needsWork.forEach(s => {
  console.log(`${s.promptId}: ${s.successRate * 100}% - needs optimization`);
});
```

## Best Practices

1. **Use descriptive variable names** in templates
2. **Validate inputs** in schema frontmatter
3. **Track all outcomes** to gather meaningful statistics
4. **Version prompts** when making significant changes
5. **Test with edge cases** before deployment
6. **Monitor success rates** and optimize underperforming prompts
7. **Document variables** in schema descriptions

## Future Enhancements

- [ ] Automatic A/B testing framework
- [ ] Prompt versioning and rollback
- [ ] Integration with ConstitutionEvolver
- [ ] Real-time performance dashboards
- [ ] Prompt recommendation engine
- [ ] Cross-prompt optimization
- [ ] Template composition and inheritance
