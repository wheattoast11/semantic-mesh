# Progressive Disclosure UI

The Zero CLI implements progressive disclosure with 4 levels of output detail, allowing users to see exactly as much information as they need.

## Display Levels

### Level 0: Compact (Default)
**Just the results, nothing more.**

```bash
zero "add error handling to auth.ts"
```

Output:
```
✓ File modified: auth.ts (+24 -3)
```

Perfect for:
- Quick tasks
- Production scripts
- When you trust the system
- Minimal terminal noise

---

### Level 1: Thinking (--thinking or Ctrl+O)
**Show the reasoning process.**

```bash
zero --thinking "add error handling to auth.ts"
# OR press Ctrl+O while running
```

Output:
```
⦿ Task: Add error handling to auth.ts
  🧠 Analyzing semantic field
  🧠 Scanning codebase for auth patterns
  🧠 Building context from similar tasks
  🧠 Generating code modifications
  🧠 Validating changes against constitution
✓ Task completed successfully
  ⏱ Total execution: 2573ms
```

Perfect for:
- Understanding what's happening
- Learning how the system thinks
- Debugging task interpretation
- Building trust through transparency

---

### Level 2: Verbose (--verbose)
**Full details with metrics.**

```bash
zero --verbose "add error handling to auth.ts"
```

Output:
```
⦿ Task: Add error handling to auth.ts
  🧠 Analyzing semantic field
  🧠 Scanning codebase for auth patterns
     Found 3 matching files
  🧠 Building context from similar tasks
  Semantic similarity scores: [0.87, 0.82, 0.79]
  Tokens: {
    input: 1247,
    output: 583,
    total: 1830,
    estimated_cost: "$0.0037"
  }
  Files analyzed: [
    "src/auth/login.ts",
    "src/auth/register.ts",
    "src/middleware/auth.ts"
  ]
✓ Task completed successfully
  Details: {
    files_modified: 1,
    lines_added: 24,
    lines_removed: 3
  }
  Timing: Total execution: 2573ms
  Timing: Vector search: 142ms
  Timing: LLM call: 1831ms
  Timing: File operations: 87ms
```

Perfect for:
- Performance optimization
- Cost tracking
- Understanding system behavior
- Detailed audit trails

---

### Level 3: Debug (--debug)
**System internals, SQL, vectors.**

```bash
zero --debug "add error handling to auth.ts"
```

Output:
```
⦿ Task: Add error handling to auth.ts
  🧠 Analyzing semantic field
  🧠 Scanning codebase for auth patterns
     Found 3 matching files
  [SQL] SELECT * FROM events WHERE embedding <-> $1 < 0.3
        ORDER BY embedding <-> $1 LIMIT 10
  [HNSW] {
    m: 16,
    ef_construction: 64,
    ef_search: 40,
    nodes_visited: 1840,
    distance_computations: 3721
  }
  [Vector Distance Calculations] {
    query_vector_dim: 384,
    closest_match: 0.19,
    average_distance: 0.34,
    farthest_match: 0.72
  }
  ... (all previous verbose output)
```

Perfect for:
- System debugging
- Understanding HNSW performance
- Semantic search analysis
- Development and research

---

## Interactive Toggle: Ctrl+O

**The magic shortcut: Ctrl+O toggles thinking mode on/off while running.**

Start at any level, then press `Ctrl+O` to toggle thinking visibility:

```bash
# Start compact
zero "add feature X"

# Press Ctrl+O mid-execution
🧠 Thinking mode: ON
  🧠 Analyzing semantic field...

# Press Ctrl+O again
🧠 Thinking mode: OFF
```

This is perfect for:
- Exploratory workflows
- When you're not sure how much detail you need
- Learning the system interactively
- Quick debugging without restarting

---

## Implementation Details

### Architecture

The progressive disclosure system is built in `src/cli/progressive-disclosure.ts`:

```typescript
export class ProgressiveDisclosure {
  // Display level: 0 (compact) | 1 (thinking) | 2 (verbose) | 3 (debug)
  getDisplayLevel(): DisplayLevel

  // Output methods
  compact(message: string): void           // Level 0+
  thinking(step: string, detail?: string): void  // Level 1+
  verbose(label: string, value: any): void       // Level 2+
  debug(category: string, data: any): void       // Level 3+

  // Utilities
  success(message: string, details?: any): void
  error(message: string, error?: Error): void
  warn(message: string): void
  info(message: string): void  // Only at level 1+
  timing(label: string, ms: number): void
  spinner(text: string): Ora
}
```

### Keyboard Handler

The Ctrl+O handler is set up automatically when you initialize:

```typescript
const disclosure = new ProgressiveDisclosure({ thinking: true });
disclosure.setupKeyboardHandlers();  // Enables Ctrl+O

// Cleanup on exit
process.on('exit', () => disclosure.cleanup());
```

### Integration Example

```typescript
// In your CLI command
const disclosure = new ProgressiveDisclosure({
  verbose: options.verbose,
  debug: options.debug,
  thinking: options.thinking
});

disclosure.setupKeyboardHandlers();

disclosure.thinking('Starting task analysis');
const spinner = disclosure.spinner('Processing...');
spinner.start();

disclosure.verbose('Configuration', config);
disclosure.debug('SQL Query', query);

spinner.succeed('Complete');
disclosure.success('Task finished', { files: 3 });
```

---

## Design Philosophy

Progressive disclosure follows these principles:

1. **Simple by Default**: Most users see minimal output (level 0)
2. **Detailed on Demand**: Power users can request more (levels 1-3)
3. **Interactive Toggle**: Ctrl+O allows real-time adjustment
4. **Semantic Levels**: Each level adds meaningful information
5. **Zero Configuration**: Works out of the box with sensible defaults

### Information Hierarchy

- **Level 0**: What happened
- **Level 1**: How it happened (thought process)
- **Level 2**: How well it happened (metrics, performance)
- **Level 3**: How it works internally (system internals)

---

## Examples

### Basic Usage

```bash
# Compact (default)
zero "fix bug in api.ts"

# Thinking mode
zero --thinking "refactor auth logic"

# Verbose mode
zero --verbose "optimize database queries"

# Debug mode
zero --debug "analyze semantic field"
```

### Combined with Other Options

```bash
# Debug mode with custom server
zero --debug --server ws://localhost:8080 "your task"

# Verbose with thinking
zero --verbose --thinking "complex task"
```

### In Scripts

```bash
#!/bin/bash
# Production script - compact output
zero "deploy changes" > deploy.log 2>&1

# Development script - verbose output
zero --verbose "run tests" | tee test-output.log
```

---

## Testing

Run the progressive disclosure demo:

```bash
# See all levels demonstrated
npx tsx examples/progressive-disclosure.ts

# Test level behavior
npx tsx examples/test-progressive-levels.ts
```

---

## Tips

1. **Start Compact**: Default to level 0, only increase when needed
2. **Use Ctrl+O**: Toggle thinking during execution for quick insights
3. **Debug Sparingly**: Level 3 is very verbose, use only for deep debugging
4. **Scripts Get Verbose**: Use `--verbose` in CI/CD for audit trails
5. **Learning Mode**: Use `--thinking` when learning how the system works

---

## Future Enhancements

Potential improvements:

- [ ] Save preferred level to config
- [ ] Per-command level overrides
- [ ] Structured JSON output mode (level 4?)
- [ ] Custom level configurations
- [ ] Output to file while showing compact in terminal
- [ ] Real-time streaming at different levels

---

## Related

- [Zero CLI Documentation](../README.md)
- [HNSW Performance Guide](./HNSW.md)
- [Observability & Tracing](./OBSERVABILITY.md)
