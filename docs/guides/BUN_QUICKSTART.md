# Bun Quick Start for Semantic Mesh

## TL;DR

```bash
# Install Bun (if not already installed)
curl -fsSL https://bun.sh/install | bash

# Navigate to semantic-mesh
cd semantic-mesh

# Install dependencies
bun install

# Build
bun run build

# Run tests
bun test

# Run example
bun examples/basic-usage.ts
```

## Why Bun?

Using Bun instead of Node.js can resolve:
- ✅ WASM mutex errors with PGlite
- ✅ Threading issues with @huggingface/transformers
- ✅ Faster startup times (4x)
- ✅ Better HTTP performance (4x)
- ✅ Lower memory usage (40% less idle memory)

## Version Requirements

- **Bun**: v1.3 or later (released October 2025)
- **PGlite**: ^0.2.0 (officially supports Bun)
- **Transformers.js**: ^3.0.0 (officially supports Bun)

## Installation Steps

### 1. Install Bun

**macOS/Linux**:
```bash
curl -fsSL https://bun.sh/install | bash
```

**Windows** (WSL2 recommended):
```bash
# Inside WSL2
curl -fsSL https://bun.sh/install | bash
```

**Verify Installation**:
```bash
bun --version
# Should output: 1.3.x or higher
```

### 2. Configure Shell

Add Bun to your PATH (automatically done by installer, but verify):

```bash
# For bash
echo 'export PATH="$HOME/.bun/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc

# For zsh
echo 'export PATH="$HOME/.bun/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

### 3. Install Semantic Mesh

```bash
# Clone repository (if needed)
git clone https://github.com/terminals-tech/semantic-mesh.git
cd semantic-mesh

# Install dependencies
bun install

# This replaces: npm install
# Creates: bun.lockb (Bun's lock file)
```

### 4. Build Project

```bash
# Compile TypeScript
bun run build

# Or watch mode for development
bun run dev
```

### 5. Run Tests

```bash
# Run entire test suite
bun test

# Or use npm script wrapper
bun run test

# Run specific test file
bun test tests/mesh.test.ts
```

## Common Commands

| Task | Node.js | Bun | Notes |
|------|---------|-----|-------|
| Install deps | `npm install` | `bun install` | 10-30x faster |
| Run script | `node script.js` | `bun run script.js` | 4x faster startup |
| Run TS directly | `npx tsx script.ts` | `bun script.ts` | No transpiler needed |
| Run tests | `npm test` | `bun test` | Uses Jest config |
| Execute package script | `npm run build` | `bun run build` | Same syntax |

## Example Usage

### Basic Mesh Example

```typescript
// examples/bun-basic.ts
import { Mesh, PGliteStorage, LocalEmbeddings } from '@terminals-tech/semantic-mesh';

// Initialize components
const storage = new PGliteStorage('./data/mesh.db');
const embeddings = new LocalEmbeddings();
const mesh = new Mesh(storage, embeddings);

// Initialize database
await mesh.initialize();

// Emit an event
await mesh.emit({
  type: 'task_pending',
  payload: {
    description: 'Process customer feedback',
    priority: 'high'
  }
});

// Query events
const events = await mesh.query(
  'SELECT * FROM events WHERE type = $1 ORDER BY timestamp DESC LIMIT 10',
  ['task_pending']
);

console.log('Recent tasks:', events.rows);

// Clean up
await storage.close();
```

**Run it**:
```bash
bun examples/bun-basic.ts
```

### Agent Subscription Example

```typescript
// examples/bun-agent.ts
import { Agent, Mesh, PGliteStorage, LocalEmbeddings } from '@terminals-tech/semantic-mesh';

const storage = new PGliteStorage('./data/mesh.db');
const embeddings = new LocalEmbeddings();
const mesh = new Mesh(storage, embeddings);

await mesh.initialize();

// Create agent
const agent = new Agent('feedback-processor', mesh, embeddings);

// Register with capabilities
await agent.register({
  capabilities: ['text-analysis', 'sentiment-detection', 'priority-classification'],
  metadata: { version: '1.0' }
});

// Subscribe to matching tasks
const subscription = agent.subscribe({
  type: 'task_pending',
  minSimilarity: 0.7
});

// Process tasks
for await (const task of subscription) {
  console.log('Received task:', task.payload);

  try {
    // Claim task
    await agent.claim(task.id);

    // Do work
    const result = await processTask(task);

    // Mark complete
    await agent.complete(task.id, { result });
  } catch (error) {
    await agent.fail(task.id, { error: error.message });
  }
}

async function processTask(task: any) {
  // Your task processing logic
  return { status: 'processed', confidence: 0.95 };
}
```

**Run it**:
```bash
bun examples/bun-agent.ts
```

### HTTP Server with Mesh

```typescript
// examples/bun-server.ts
import { Mesh, PGliteStorage, LocalEmbeddings } from '@terminals-tech/semantic-mesh';

const storage = new PGliteStorage('./data/mesh.db');
const embeddings = new LocalEmbeddings();
const mesh = new Mesh(storage, embeddings);

await mesh.initialize();

// Bun's native HTTP server (blazing fast!)
Bun.serve({
  port: 3000,

  async fetch(req) {
    const url = new URL(req.url);

    // POST /tasks - Create new task
    if (url.pathname === '/tasks' && req.method === 'POST') {
      const body = await req.json();

      await mesh.emit({
        type: 'task_pending',
        payload: body
      });

      return new Response(JSON.stringify({ status: 'created' }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // GET /tasks - List tasks
    if (url.pathname === '/tasks' && req.method === 'GET') {
      const result = await mesh.query(
        'SELECT * FROM events WHERE type = $1 ORDER BY timestamp DESC LIMIT 20',
        ['task_pending']
      );

      return new Response(JSON.stringify(result.rows), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // GET /health - Health check
    if (url.pathname === '/health') {
      const state = await mesh.getSystemState();
      return new Response(JSON.stringify(state), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response('Not Found', { status: 404 });
  }
});

console.log('Server running on http://localhost:3000');
```

**Run it**:
```bash
bun examples/bun-server.ts

# Test it
curl http://localhost:3000/health
curl -X POST http://localhost:3000/tasks -H "Content-Type: application/json" -d '{"description":"test"}'
curl http://localhost:3000/tasks
```

## Performance Tips

### 1. Load WASM Before Server

```typescript
// ✅ Good - Load WASM first
const mesh = new Mesh(storage, embeddings);
await mesh.initialize(); // Loads PGlite WASM

Bun.serve({
  fetch(req) {
    // Use mesh here
  }
});
```

```typescript
// ❌ Bad - Loading WASM during requests causes hangs
Bun.serve({
  async fetch(req) {
    const mesh = new Mesh(storage, embeddings);
    await mesh.initialize(); // Hangs for 1+ seconds per request!
  }
});
```

### 2. Use Bun's Native APIs

```typescript
// ✅ Bun's native file API (faster)
const file = Bun.file('./data.json');
const data = await file.json();

// ❌ Node.js fs module (slower)
import { readFileSync } from 'fs';
const data = JSON.parse(readFileSync('./data.json', 'utf-8'));
```

### 3. Leverage HTTP Performance

```typescript
// Bun.serve is 4x faster than Node.js http/express
// No need for Express/Fastify unless you need their features

Bun.serve({
  port: 3000,
  fetch(req) {
    // Simple routing is fast enough
    return new Response('Hello');
  }
});
```

## Troubleshooting

### Common Issues

**Issue**: `bun: command not found`
```bash
# Solution: Add to PATH
export PATH="$HOME/.bun/bin:$PATH"
source ~/.bashrc
```

**Issue**: `Cannot find module "@electric-sql/pglite"`
```bash
# Solution: Reinstall dependencies
rm -rf node_modules bun.lockb
bun install
```

**Issue**: `bun build --compile` fails with WASM
```bash
# Solution: Use direct execution instead
bun run app.ts  # Don't compile to executable
```

**Issue**: WASM loading hangs
```typescript
// Solution: Load WASM before Bun.serve
// See "Performance Tips" section above
```

See [BUN_TROUBLESHOOTING.md](./BUN_TROUBLESHOOTING.md) for detailed solutions.

## Migration from Node.js

If you're currently using Node.js:

```bash
# 1. Keep your Node.js setup
# (package.json, tsconfig.json work as-is)

# 2. Install Bun
curl -fsSL https://bun.sh/install | bash

# 3. Install with Bun
bun install

# 4. Run your existing scripts
bun run build
bun test
bun examples/basic-usage.ts

# 5. Compare performance
time node dist/app.js
time bun run src/app.ts
```

No code changes needed! Semantic mesh works with both runtimes.

## Project Structure

```
semantic-mesh/
├── src/              # Source code (TypeScript)
│   ├── core/         # Mesh, Agent, Storage
│   ├── coordination/ # Decomposition, Convergence
│   ├── adapters/     # LLM integrations
│   └── db/           # SQL schemas
├── dist/             # Compiled JS (after bun run build)
├── examples/         # Usage examples (run with: bun examples/X.ts)
├── tests/            # Test suite (run with: bun test)
├── data/             # Database files (created at runtime)
├── package.json      # Dependencies (works with both npm and bun)
├── tsconfig.json     # TypeScript config (works with both)
└── bun.lockb         # Bun lock file (created by bun install)
```

## Next Steps

1. **Read the full guide**: [BUN_RUNTIME_GUIDE.md](./BUN_RUNTIME_GUIDE.md)
2. **Check troubleshooting**: [BUN_TROUBLESHOOTING.md](./BUN_TROUBLESHOOTING.md)
3. **Explore examples**: `ls examples/` and run them with `bun examples/X.ts`
4. **Run tests**: `bun test` to verify everything works
5. **Build your app**: Use semantic-mesh APIs as documented

## Getting Help

- **Semantic Mesh Docs**: [/docs](../)
- **CLAUDE.md**: Project-specific guidance for AI assistants
- **GitHub Issues**: Report Bun-specific issues
- **Bun Discord**: Community support for Bun questions

## Key Takeaways

✅ **No code changes needed** - semantic-mesh works with Bun out of the box
✅ **Faster performance** - 4x faster startup, 4x faster HTTP, 3x faster I/O
✅ **WASM workaround** - Solves Node.js mutex errors
✅ **Better DX** - Native TypeScript support, faster installs
✅ **Production ready** - PGlite and transformers.js officially support Bun

Start with:
```bash
bun install && bun run build && bun test
```

That's it! 🚀

---

**Last Updated**: November 2025
**Bun Version**: v1.3
**Semantic Mesh Version**: 0.1.0
