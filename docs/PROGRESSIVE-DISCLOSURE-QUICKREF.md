# Progressive Disclosure Quick Reference

## The Four Levels

| Level | Flag | Output | Use Case |
|-------|------|--------|----------|
| **0** | (default) | Compact - just results | Production, quick tasks |
| **1** | `--thinking` or `Ctrl+O` | Thinking - reasoning process | Learning, understanding |
| **2** | `--verbose` | Verbose - full metrics | Performance, cost tracking |
| **3** | `--debug` | Debug - system internals | Development, debugging |

## Quick Commands

```bash
# Level 0 (default)
zero "your task"

# Level 1 (thinking)
zero --thinking "your task"
zero -t "your task"

# Level 2 (verbose)
zero --verbose "your task"
zero -v "your task"

# Level 3 (debug)
zero --debug "your task"
zero -d "your task"
```

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Ctrl+O` | Toggle thinking mode on/off |
| `Ctrl+C` | Cancel and exit |

## Output Examples

### Level 0: Compact
```
✓ File modified: auth.ts (+24 -3)
```

### Level 1: Thinking
```
  🧠 Analyzing semantic field
  🧠 Scanning codebase
  🧠 Generating modifications
✓ Task completed
  ⏱ Total: 2573ms
```

### Level 2: Verbose
```
  🧠 Analyzing semantic field
     Found 3 matching files
  Semantic scores: [0.87, 0.82, 0.79]
  Tokens: { input: 1247, output: 583, cost: "$0.0037" }
✓ Task completed
  Timing: Total: 2573ms
  Timing: Vector search: 142ms
  Timing: LLM call: 1831ms
```

### Level 3: Debug
```
  [SQL] SELECT * FROM events WHERE embedding <-> $1 < 0.3
  [HNSW] { m: 16, ef_search: 40, nodes: 1840 }
  [Vector] { dim: 384, closest: 0.19, avg: 0.34 }
  ... (all verbose output)
```

## Decision Tree

```
Do you need to see what's happening?
├─ No  → Level 0 (default)
└─ Yes → Are you debugging?
         ├─ No  → Do you need metrics?
         │        ├─ No  → Level 1 (--thinking)
         │        └─ Yes → Level 2 (--verbose)
         └─ Yes → Level 3 (--debug)
```

## Tips

- **Start simple**: Use default level 0 until you need more
- **Learn with Ctrl+O**: Toggle thinking during execution
- **Production**: Level 0 for logs, level 2 for audits
- **Development**: Level 1 for exploration, level 3 for bugs
- **CI/CD**: Level 2 for complete audit trails

## Integration

```typescript
import { ProgressiveDisclosure } from './cli/progressive-disclosure.js';

const disclosure = new ProgressiveDisclosure({
  thinking: true,  // Enable level 1
  verbose: false,
  debug: false
});

disclosure.setupKeyboardHandlers();  // Enable Ctrl+O
disclosure.compact('Result');
disclosure.thinking('Processing step');
disclosure.verbose('Metric', value);
disclosure.debug('Internal', data);
```
