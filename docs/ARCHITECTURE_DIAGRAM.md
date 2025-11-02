# Prompt Evolution - Architecture Diagram

## System Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          USER APPLICATION                               │
│                                                                         │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │  Application Code                                                │  │
│  │                                                                  │  │
│  │  const result = await executePrompt('summarize', { text });     │  │
│  │  await registry.recordOutcome('summarize', success, tokens);    │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        TEMPLATE REGISTRY                                │
│  src/prompts/registry.ts                                               │
│                                                                         │
│  ┌─────────────┐  ┌──────────────┐  ┌─────────────┐  ┌─────────────┐ │
│  │ Load        │  │ Render       │  │ Record      │  │ Evolve      │ │
│  │ Templates   │─→│ Template     │─→│ Outcome     │─→│ Prompt      │ │
│  └─────────────┘  └──────────────┘  └─────────────┘  └─────────────┘ │
│        │                                     │                │        │
│        ▼                                     ▼                ▼        │
│  ┌─────────────────────────────────────────────────────────────────┐  │
│  │ Template Cache: Map<promptId, Template>                        │  │
│  └─────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     CONSTITUTION EVOLVER                                │
│  src/learning/constitution-evolver.ts                                  │
│                                                                         │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ Prompt Evolution Engine                                          │  │
│  │                                                                  │  │
│  │  1. Track Outcomes → PromptOutcome[]                            │  │
│  │  2. Calculate Metrics → PerformanceMetrics                      │  │
│  │  3. Detect Low Performance → shouldEvolvePrompt()               │  │
│  │  4. Generate Variants → generatePromptVariants()                │  │
│  │  5. A/B Test → simulatePromptTesting()                          │  │
│  │  6. Select Best → isPromptBetter()                              │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│  ┌─────────────┐  ┌──────────────┐  ┌─────────────┐  ┌─────────────┐ │
│  │ Mutation    │  │ Crossover    │  │ Selection   │  │ Activation  │ │
│  │ (temp 0.7)  │  │ (temp 0.6)   │  │ (stats)     │  │ (best ver)  │ │
│  └──────┬──────┘  └──────┬───────┘  └──────┬──────┘  └─────────────┘ │
│         │                │                 │                          │
│         └────────────────┴─────────────────┘                          │
│                          │                                             │
│                          ▼                                             │
│  ┌─────────────────────────────────────────────────────────────────┐  │
│  │ Storage: Map<promptId, Map<version, PromptVersion>>            │  │
│  └─────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                          LLM ADAPTER                                    │
│  src/adapters/anthropic.ts or openai.ts                               │
│                                                                         │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ LLMAdapter Interface                                             │  │
│  │                                                                  │  │
│  │  generate(prompt: string, options?: { temperature: number })    │  │
│  │    → Promise<string>                                            │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│  ┌─────────────┐  ┌──────────────┐  ┌─────────────┐                   │
│  │ Anthropic   │  │ OpenAI       │  │ Custom      │                   │
│  │ Claude      │  │ GPT-4        │  │ Adapter     │                   │
│  └─────────────┘  └──────────────┘  └─────────────┘                   │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                       FILESYSTEM PERSISTENCE                            │
│  .zero/constitutions/prompts/                                          │
│                                                                         │
│  summarize/                                                            │
│    ├── v1.json  ← { promptId, version: 1, template, performance }     │
│    ├── v2.json  ← { promptId, version: 2, template, performance }     │
│    ├── v3.json  ← { promptId, version: 3, template, performance }     │
│    └── v4.json  ← { promptId, version: 4, template, performance }     │
│                                                                         │
│  analyze/                                                              │
│    ├── v1.json                                                         │
│    └── v2.json                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## Data Flow

### 1. Prompt Execution Flow

```
User Code
   │
   ▼
registry.render('summarize', { text })
   │
   ▼
Template Engine
   │
   ▼
LLM (Claude/GPT)
   │
   ▼
Result { text, tokens, ... }
   │
   ▼
registry.recordOutcome('summarize', success, tokens, latency)
   │
   ▼
evolver.recordPromptOutcome(promptId, version, outcome)
   │
   ▼
Update PromptVersion.performance
   │
   ▼
Save to disk (.zero/constitutions/prompts/summarize/v1.json)
```

### 2. Evolution Flow

```
Background Check (every hour)
   │
   ▼
registry.shouldEvolve('summarize')
   │
   ▼
Check: total_uses ≥ 50 && success_rate < 0.80
   │
   ▼ (yes)
registry.evolvePrompt('summarize')
   │
   ▼
evolver.evolvePrompt('summarize', { onProgress })
   │
   ├─→ Generation 1
   │   ├─→ mutatePrompt() → Variant v2
   │   ├─→ crossoverPrompt() → Variant v3
   │   ├─→ mutatePrompt() → Variant v4
   │   ├─→ A/B Test v2 (20 trials)
   │   ├─→ A/B Test v3 (20 trials)
   │   ├─→ A/B Test v4 (20 trials)
   │   └─→ Select best (v3: 78% success)
   │
   ├─→ Generation 2
   │   ├─→ mutatePrompt(v3) → Variant v5
   │   ├─→ crossoverPrompt(v3) → Variant v6
   │   ├─→ mutatePrompt(v3) → Variant v7
   │   ├─→ A/B Test v5-v7
   │   └─→ Select best (v6: 85% success)
   │
   └─→ Generation 3
       ├─→ mutatePrompt(v6) → Variant v8
       ├─→ crossoverPrompt(v6) → Variant v9
       ├─→ mutatePrompt(v6) → Variant v10
       ├─→ A/B Test v8-v10
       └─→ Select best (v9: 91% success) ✓ Target reached!
   │
   ▼
Return PromptEvolutionResult
   │
   ▼
registry.activateVariant('summarize', 9)
   │
   ▼
Update Template Cache
```

### 3. Mutation Flow

```
evolver.mutatePrompt(template)
   │
   ▼
Construct Prompt:
  "Rewrite this prompt to be clearer while maintaining
   exact intent and all variable placeholders {{var}}:

   Original: {{template}}

   Improved:"
   │
   ▼
llmAdapter.generate(prompt, { temperature: 0.7 })
   │
   ▼
Claude/GPT Response
   │
   ▼
Extract improved template
   │
   ▼
Verify variables preserved
   │
   ▼
Return mutated template
```

### 4. Crossover Flow

```
evolver.crossoverPrompt(versionA)
   │
   ▼
Find high-performing versionB
   │
   ▼
Construct Prompt:
  "Combine the best elements of these two prompts:

   Prompt A: {{versionA.template}}
   Prompt B: {{versionB.template}}

   Combined:"
   │
   ▼
llmAdapter.generate(prompt, { temperature: 0.6 })
   │
   ▼
Claude/GPT Response
   │
   ▼
Extract combined template
   │
   ▼
Return crossover template
```

## Component Interactions

```
┌──────────────────┐
│  User Code       │
└────────┬─────────┘
         │ render()
         │ recordOutcome()
         ▼
┌──────────────────┐      ┌──────────────────┐
│ TemplateRegistry │◄────→│ ConstitutionEvo. │
└────────┬─────────┘      └────────┬─────────┘
         │                         │
         │ get()                   │ mutatePrompt()
         │ set()                   │ crossoverPrompt()
         ▼                         ▼
┌──────────────────┐      ┌──────────────────┐
│ Template Cache   │      │  LLM Adapter     │
└──────────────────┘      └────────┬─────────┘
                                   │ generate()
                                   ▼
                          ┌──────────────────┐
                          │ Claude API       │
                          │ or GPT API       │
                          └──────────────────┘

         Persistence
         ──────────
┌──────────────────┐
│  Filesystem      │
│  .zero/const.    │
│  /prompts/       │
│    {promptId}/   │
│      v*.json     │
└──────────────────┘
```

## State Management

```
PromptVersion {
  promptId: string
  version: number
  template: string
  variables: string[]
  metadata: {
    generation: number
    parent_versions: number[]
    mutation_type: 'base' | 'mutation' | 'crossover'
  }
  performance: {
    success_rate: number       // 0.0 - 1.0
    avg_tokens: number         // Average tokens per use
    avg_latency: number        // Average ms per use
    user_corrections: number   // Count of corrections
    total_uses: number         // Total executions
  }
  created_at: Date
}

PromptOutcome {
  promptId: string
  version: number
  success: boolean
  tokens: number
  latency: number
  user_corrected: boolean
  timestamp: Date
}

PromptEvolutionResult {
  promptId: string
  original_version: number
  best_version: number
  generations_run: number
  improvement: {
    success_rate: number       // Δ success rate
    token_efficiency: number   // Δ efficiency
  }
  variants_tested: number
}
```

## Evolution Algorithm

```
function evolvePrompt(promptId):
  baseline = getCurrentPromptVersion(promptId)
  best = baseline

  for generation in 1..maxGenerations:
    variants = []

    // Generate variants
    for i in 1..variantsPerGen:
      if i % 2 == 0:
        variant = mutatePrompt(best)
      else:
        variant = crossoverPrompt(best)
      variants.push(variant)

    // A/B test
    for variant in variants:
      outcomes = simulatePromptTesting(variant)
      updatePromptMetrics(variant, outcomes)

      if isPromptBetter(variant, best):
        best = variant

    // Check target
    if best.performance.success_rate >= targetSuccessRate:
      break

  return {
    promptId,
    original_version: baseline.version,
    best_version: best.version,
    improvement: {
      success_rate: best.success_rate - baseline.success_rate,
      token_efficiency: calculateEfficiency(best) - calculateEfficiency(baseline)
    }
  }

function isPromptBetter(a, b):
  // Primary: success rate (5%+ improvement required)
  if a.success_rate > b.success_rate + 0.05:
    return true

  // Tiebreaker: token efficiency
  if abs(a.success_rate - b.success_rate) < 0.05:
    effA = a.success_rate / log(a.avg_tokens + 10)
    effB = b.success_rate / log(b.avg_tokens + 10)
    return effA > effB

  return false
```

## Monitoring Points

```
┌─────────────────────────────────────────────────────────────┐
│  Metrics Collection Points                                  │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  1. Prompt Execution                                        │
│     ├─ Success/Failure rate                                │
│     ├─ Token usage                                          │
│     ├─ Latency                                              │
│     └─ User corrections                                     │
│                                                             │
│  2. Evolution Triggers                                      │
│     ├─ Evolution started                                    │
│     ├─ Generation completed                                │
│     └─ Evolution completed                                  │
│                                                             │
│  3. Variant Performance                                     │
│     ├─ A/B test results                                     │
│     ├─ Success rate comparison                              │
│     └─ Token efficiency                                     │
│                                                             │
│  4. System Health                                           │
│     ├─ LLM API errors                                       │
│     ├─ Persistence failures                                 │
│     └─ Variant activation                                   │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

## Deployment Architecture

```
┌────────────────────────────────────────────────────────┐
│  Production Application Server                         │
│                                                        │
│  ┌──────────────────────────────────────────────────┐ │
│  │  Web Server (Express/Fastify)                    │ │
│  │                                                  │ │
│  │  ┌────────────────┐  ┌────────────────┐         │ │
│  │  │ API Routes     │  │ Background     │         │ │
│  │  │                │  │ Jobs           │         │ │
│  │  │ POST /summarize│  │                │         │ │
│  │  │   ↓            │  │ evolutionCheck │         │ │
│  │  │ executePrompt()│  │ (every hour)   │         │ │
│  │  │   ↓            │  │   ↓            │         │ │
│  │  │ recordOutcome()│  │ evolvePrompt() │         │ │
│  │  └────────────────┘  └────────────────┘         │ │
│  └──────────────────────────────────────────────────┘ │
│                                                        │
│  ┌──────────────────────────────────────────────────┐ │
│  │  Shared TemplateRegistry + ConstitutionEvolver  │ │
│  └──────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│  Persistent Storage                                    │
│                                                        │
│  .zero/constitutions/prompts/                         │
│    summarize/v*.json                                  │
│    analyze/v*.json                                    │
│    ...                                                │
└────────────────────────────────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│  External Services                                     │
│                                                        │
│  ┌──────────────┐  ┌──────────────┐                   │
│  │ Claude API   │  │ Monitoring   │                   │
│  │ (mutations)  │  │ (DataDog/etc)│                   │
│  └──────────────┘  └──────────────┘                   │
└────────────────────────────────────────────────────────┘
```

This architecture enables:
- **Automatic improvement** through continuous learning
- **Zero downtime** evolution in background
- **Stateful persistence** across deployments
- **Horizontal scaling** with shared storage
- **Cost optimization** through token reduction
