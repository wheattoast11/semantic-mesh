# Bun Runtime Guide for Semantic Mesh

## Overview

This guide documents using Bun as an alternative JavaScript runtime to work around Node.js WASM mutex and threading issues that can occur with PGlite and @huggingface/transformers.

## Background

### The Problem

Node.js can experience WASM-related issues including:
- Mutex errors with PGlite's PostgreSQL WASM implementation
- Threading issues with @huggingface/transformers WASM models
- SharedArrayBuffer cross-isolation requirements
- Worker thread compatibility challenges

### Why Bun?

Bun offers several advantages as a workaround:

1. **Different Engine Architecture**: Uses JavaScriptCore (Safari's engine) instead of V8
2. **Native Multi-threading**: Built-in multi-threading via Bun.spawn() vs Node's Worker Threads
3. **WASM Support**: Native .wasm file support with improved streaming compilation
4. **Official Compatibility**: Both PGlite and transformers.js v3 officially support Bun
5. **Performance Benefits**: 2-5x faster HTTP servers, 3x faster file I/O, 4x faster startup

## Latest Bun Version

**Current Version**: Bun v1.3 (Released October 2025)

### Key WASM Improvements in v1.3
- WebAssembly.compileStreaming() support for more efficient WASM loading
- 100x reduction in idle CPU time
- 40% reduction in idle memory usage
- Improved garbage collection integration

### Installation

```bash
# macOS/Linux
curl -fsSL https://bun.sh/install | bash

# Upgrade existing installation
bun upgrade

# Verify installation
bun --version
```

## Compatibility Status

### PGlite
- **Status**: ✅ Officially Supported
- **Version**: @electric-sql/pglite ^0.2.0
- **Features**: File system persistence, vector extensions, live queries
- **Known Issues**:
  - Bundling with `bun build --compile` may have issues (Issue #414)
  - Fetch API limitations with bun:// URL scheme (Issue #19910)

### @huggingface/transformers
- **Status**: ✅ Officially Supported (v3.0+)
- **Version**: @huggingface/transformers ^3.0.0
- **Features**: WebGPU support, 1200+ models, 120+ architectures
- **Performance**: Up to 100x faster with WebGPU vs WASM

## Installation with Bun

### 1. Install Semantic Mesh

```bash
# Clone or navigate to semantic-mesh project
cd semantic-mesh

# Install dependencies with Bun
bun install
```

### 2. Build the Project

```bash
# TypeScript compilation
bun run build

# Watch mode for development
bun run dev
```

### 3. Run Tests

```bash
# Run Jest tests
bun test

# Or use the npm script wrapper
bun run test
```

### 4. Run Examples

```bash
# Basic usage example
bun examples/basic-usage.ts

# Conversational agent
bun run example:conversational-agent

# Tracing example
bun run example:tracing

# Zero server example
bun run example:zero-server
```

## Configuration

### package.json Considerations

The semantic-mesh package.json is already configured for ES modules:

```json
{
  "type": "module",
  "engines": {
    "node": ">=18.0.0"
  }
}
```

This configuration works with Bun without modifications. Bun is compatible with Node.js package ecosystem and respects the same package.json settings.

### TypeScript Configuration

The existing tsconfig.json works with Bun:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler"
  }
}
```

The `"moduleResolution": "bundler"` setting is particularly well-suited for Bun's module resolution strategy.

## SharedArrayBuffer Configuration

If you need SharedArrayBuffer support (for advanced WASM threading), configure cross-origin isolation headers:

### For Bun.serve()

```typescript
import { Mesh } from '@terminals-tech/semantic-mesh';

Bun.serve({
  port: 3000,
  async fetch(req) {
    // Your mesh operations here
    const response = new Response("Your content", {
      headers: {
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Content-Type": "application/json"
      }
    });

    return response;
  }
});
```

### Important Notes on Cross-Origin Isolation

1. Only enable if you specifically need SharedArrayBuffer/multi-threaded WASM
2. Breaks cross-origin content loading (affects third-party APIs)
3. May interfere with authentication services and payment gateways
4. Not required for basic semantic-mesh operations

## Performance Benchmarks

### WASM Performance: Bun vs Node.js

Based on 2025 benchmarks:

| Metric | Node.js | Bun | Winner |
|--------|---------|-----|--------|
| HTTP Server | 13K req/s | 52K req/s | Bun (4x) |
| File I/O | Baseline | 3x faster | Bun |
| Cold Start | Baseline | 4x faster | Bun |
| WASM Execution | Comparable | Comparable | Tie |
| Pure JS | 4x faster | Baseline | Node.js |

**Key Findings**:
- WASM-specific performance is similar between runtimes
- Bun excels at I/O, HTTP, and startup time
- Node.js can be faster for pure JavaScript (non-WASM) workloads
- For semantic-mesh use cases (PGlite + embeddings), Bun offers overall better performance

## Known Issues and Workarounds

### Issue #1: Bun Build Compilation with WASM

**Problem**: `bun build --compile` fails when dependencies use WASM modules.

**Workaround**:
- Use `bun run` to execute TypeScript/JavaScript directly
- Don't compile to standalone executables if you need WASM dependencies
- Wait for Bun team to resolve bundling issues

### Issue #2: Fetch API and bun:// Scheme

**Problem**: Cannot fetch WASM files using bun:// URL scheme.

**Workaround**:
- Use relative file paths instead of bun:// URLs
- Import WASM files directly using Bun's native .wasm support
- File system operations work correctly, only fetch is affected

### Issue #3: Node Compatibility Mode

**Problem**: Some Node.js-specific APIs may behave differently.

**Workaround**:
- Test thoroughly when migrating from Node.js
- Check Bun's Node.js compatibility matrix
- Report incompatibilities to Bun GitHub issues

## Architecture Differences

### Threading Model

**Node.js**:
- Single-threaded event loop
- Worker Threads API for parallelism (more boilerplate, more control)
- V8 engine optimizations

**Bun**:
- Native multi-threading via Bun.spawn()
- Simpler parallel processing API
- JavaScriptCore engine (faster startup, lower memory)

### Worker API Differences

Node.js Worker Threads differ from browser Worker APIs, which can affect WASM threading:
- Node lacks WorkerGlobalScope
- Workers may not close automatically after execution
- Different lifecycle management

Bun handles these differences more seamlessly for most use cases.

## Migration Checklist

If migrating from Node.js to Bun:

- [ ] Install Bun v1.3 or later
- [ ] Run `bun install` to install dependencies
- [ ] Run `bun test` to verify tests pass
- [ ] Test critical WASM operations (PGlite, embeddings)
- [ ] Check for Node-specific APIs that need replacement
- [ ] Verify file I/O paths (especially for SQL schema loading)
- [ ] Test WebSocket connections if using mesh subscriptions
- [ ] Monitor memory usage and performance
- [ ] Update CI/CD pipelines to use Bun

## Production Considerations

### When to Use Bun
- Experiencing WASM mutex errors in Node.js
- Need faster startup times for serverless/edge deployments
- Want better HTTP server performance
- Building new greenfield projects

### When to Stick with Node.js
- Enterprise applications with extensive dependencies
- Need guaranteed compatibility with legacy packages
- Require fine-grained Worker Threads control
- Pure JavaScript workloads (non-WASM)

### Hybrid Approach
- Development with Bun (fast, efficient)
- Production with Node.js (stable, proven)
- Or vice versa depending on your priorities

## Troubleshooting

### Problem: Bun command not found

```bash
# Add to ~/.bashrc or ~/.zshrc
export PATH="$HOME/.bun/bin:$PATH"

# Reload shell
source ~/.bashrc  # or source ~/.zshrc
```

### Problem: Permission denied errors

```bash
# macOS/Linux - fix executable permissions
chmod +x ~/.bun/bin/bun
```

### Problem: Module not found errors

```bash
# Clear Bun cache
rm -rf ~/.bun/install/cache

# Reinstall dependencies
bun install
```

### Problem: WASM loading failures

```typescript
// Use direct file imports instead of fetch
import wasmModule from './path/to/module.wasm';

// Or use file system APIs
import { readFileSync } from 'fs';
const wasmBuffer = readFileSync('./path/to/module.wasm');
```

## Resources

### Official Documentation
- Bun Documentation: https://bun.sh/docs
- Bun GitHub: https://github.com/oven-sh/bun
- PGlite Documentation: https://pglite.dev/docs
- Transformers.js: https://huggingface.co/docs/transformers.js

### Community Resources
- Bun Discord: https://bun.sh/discord
- GitHub Issues: https://github.com/oven-sh/bun/issues
- Bun Blog: https://bun.com/blog

### Semantic Mesh Resources
- Semantic Mesh GitHub: https://github.com/terminals-tech/semantic-mesh
- CLAUDE.md: Project-specific guidance
- docs/guides/: Additional implementation guides

## Conclusion

Bun offers a viable alternative to Node.js for running semantic-mesh, particularly when encountering WASM-related issues. With official support from both PGlite and transformers.js v3, improved performance characteristics, and better memory efficiency, Bun is an excellent choice for:

1. **Development workflows** - Fast iteration with hot reloading
2. **Serverless/edge deployments** - Quick cold starts
3. **High-throughput applications** - Better HTTP performance
4. **WASM-heavy workloads** - Workaround for Node.js mutex issues

The semantic-mesh codebase is already compatible with Bun without modifications, making the transition seamless. Simply install Bun, run `bun install`, and start using the same commands and APIs you're familiar with.

## Quick Start Command Reference

```bash
# Install Bun
curl -fsSL https://bun.sh/install | bash

# Install semantic-mesh dependencies
bun install

# Build the project
bun run build

# Run tests
bun test

# Start development server
bun run dev

# Run examples
bun examples/basic-usage.ts
bun run example:conversational-agent

# CLI commands
bun run cli:init
bun run cli:status
```

---

**Last Updated**: November 2025
**Bun Version**: v1.3
**Semantic Mesh Version**: 0.1.0
