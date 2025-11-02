# Bun Runtime Documentation for Semantic Mesh

This directory contains comprehensive documentation for using Bun as an alternative JavaScript runtime for semantic-mesh projects.

## Documentation Files

### 1. [BUN_QUICKSTART.md](./BUN_QUICKSTART.md) - Start Here!
**Quick reference for getting started with Bun**

- Installation commands
- Common usage patterns
- Basic examples (agent, mesh, server)
- Performance tips
- Command comparison (npm vs bun)
- Migration checklist

**Use this when**: You want to quickly set up Bun and run semantic-mesh.

### 2. [BUN_RUNTIME_GUIDE.md](./BUN_RUNTIME_GUIDE.md) - Complete Reference
**Comprehensive guide covering all aspects of Bun integration**

- Background on Node.js WASM issues
- Why Bun solves these problems
- Architecture differences (JavaScriptCore vs V8)
- Threading model comparison
- Official compatibility status
- SharedArrayBuffer configuration
- Performance benchmarks
- Production considerations
- Migration guide

**Use this when**: You need deep understanding of how Bun works with semantic-mesh, or planning production deployment.

### 3. [BUN_TROUBLESHOOTING.md](./BUN_TROUBLESHOOTING.md) - Problem Solving
**Detailed solutions for common issues**

- Quick diagnosis table
- Installation problems
- Module resolution errors
- WASM loading failures
- Bundling issues
- SharedArrayBuffer configuration
- Permission problems
- Performance debugging
- Semantic-mesh specific issues

**Use this when**: Something isn't working as expected.

## Quick Navigation

### I want to...

**...get started quickly**
→ Read [BUN_QUICKSTART.md](./BUN_QUICKSTART.md)

**...understand why Bun is recommended**
→ See "Why Bun?" section in [BUN_RUNTIME_GUIDE.md](./BUN_RUNTIME_GUIDE.md)

**...see performance comparisons**
→ See "Performance Benchmarks" in [BUN_RUNTIME_GUIDE.md](./BUN_RUNTIME_GUIDE.md)

**...fix a specific error**
→ Use Quick Diagnosis Table in [BUN_TROUBLESHOOTING.md](./BUN_TROUBLESHOOTING.md)

**...configure SharedArrayBuffer for multi-threaded WASM**
→ See "SharedArrayBuffer Configuration" in [BUN_RUNTIME_GUIDE.md](./BUN_RUNTIME_GUIDE.md)

**...migrate from Node.js**
→ See "Migration Checklist" in [BUN_RUNTIME_GUIDE.md](./BUN_RUNTIME_GUIDE.md)

**...deploy to production**
→ See "Production Considerations" in [BUN_RUNTIME_GUIDE.md](./BUN_RUNTIME_GUIDE.md)

## Common Questions

### Do I need to use Bun?

**No** - semantic-mesh works perfectly with Node.js v18+. Use Bun if:
- Experiencing WASM mutex errors in Node.js
- Want faster startup times (serverless/edge)
- Need better HTTP performance
- Building new projects and want modern tooling

### Will my code work with Bun?

**Yes** - semantic-mesh is fully compatible with Bun without code changes. The same TypeScript/JavaScript code runs on both Node.js and Bun.

### What about production stability?

**Mature** - Bun v1.3 is production-ready. Both PGlite and transformers.js officially support Bun. Many companies use Bun in production. See "Production Considerations" in the Runtime Guide.

### What if I encounter issues?

**Fallback available** - You can always switch back to Node.js:
```bash
npm install
npm run build
npm test
```

No vendor lock-in. Use the right tool for your needs.

### Is it faster?

**Yes** - Benchmarks show:
- 4x faster HTTP servers (52K vs 13K req/s)
- 4x faster startup time
- 3x faster file I/O
- 10-30x faster package installation
- Similar WASM performance (not slower)

See "Performance Benchmarks" section for details.

## Research Summary

Based on research conducted in November 2025:

### Latest Versions
- **Bun**: v1.3 (October 2025 release)
- **PGlite**: v0.2.x with official Bun support
- **Transformers.js**: v3.0+ with official Bun support

### Key Findings

#### Architecture Differences
- Bun uses JavaScriptCore (Apple's Safari engine)
- Node.js uses V8 (Google's Chrome engine)
- Different threading models affect WASM behavior
- Bun's native multi-threading vs Node's Worker Threads

#### Compatibility Status
✅ **PGlite**: Officially supported, runs on Bun/Node/Deno/Browser
✅ **Transformers.js v3**: Officially supported since v3.0.0 release
⚠️ **Known Issues**:
  - `bun build --compile` fails with WASM dependencies (#18145, #6567)
  - Fetch API bun:// scheme unsupported (#19910)
  - Use `bun run` instead of compilation for now

#### Performance Insights
- **WASM execution**: Comparable speed (Bun ≈ Node.js)
- **HTTP servers**: Bun 4x faster (52K vs 13K req/s)
- **Startup time**: Bun 4x faster
- **Memory usage**: Bun 40% less idle memory
- **Pure JavaScript**: Node.js can be 4x faster (non-WASM workloads)

#### Threading & WASM
- Bun's multi-threading better suited for CPU-intensive WASM
- Node.js better for I/O-bound operations
- SharedArrayBuffer requires COOP/COEP headers in both
- Bun handles Worker differences more seamlessly

### Community Feedback
- Active Bun Discord community
- GitHub issues tracked and resolved regularly
- Growing adoption for edge/serverless deployments
- Positive reports of PGlite + Bun combinations

### Production Readiness
- Bun v1.3 considered stable
- Multiple companies using in production
- Good fallback story (can revert to Node.js)
- Continuous improvements in compatibility

## Resources

### Official Documentation
- **Bun Docs**: https://bun.sh/docs
- **Bun GitHub**: https://github.com/oven-sh/bun
- **PGlite Docs**: https://pglite.dev/docs
- **Transformers.js**: https://huggingface.co/docs/transformers.js

### Community
- **Bun Discord**: https://bun.sh/discord
- **GitHub Issues**: https://github.com/oven-sh/bun/issues

### Semantic Mesh
- **CLAUDE.md**: Project-specific AI guidance
- **Examples**: `/examples` directory for runnable demos
- **Tests**: `/tests` for comprehensive test coverage

## Installation Command Reference

```bash
# Install Bun
curl -fsSL https://bun.sh/install | bash

# Install semantic-mesh dependencies
cd semantic-mesh
bun install

# Build project
bun run build

# Run tests
bun test

# Run examples
bun examples/basic-usage.ts
bun run example:conversational-agent

# CLI commands
bun run cli:init
bun run cli:status
```

## File Structure

```
docs/guides/
├── BUN_README.md               # This file - navigation guide
├── BUN_QUICKSTART.md           # Quick start guide
├── BUN_RUNTIME_GUIDE.md        # Complete reference
└── BUN_TROUBLESHOOTING.md      # Problem solving

semantic-mesh/
├── examples/                   # Run with: bun examples/X.ts
├── src/                        # Source code
├── tests/                      # Run with: bun test
├── package.json                # Works with both npm and bun
└── bun.lockb                   # Created by: bun install
```

## Contributing

Found an issue or have improvements? Please:
1. Check existing GitHub issues
2. Create a new issue with:
   - Bun version: `bun --version`
   - OS and architecture
   - Error messages and stack traces
   - Minimal reproduction if possible

## Version History

- **November 2025**: Initial documentation created
  - Based on Bun v1.3 (October 2025)
  - Research on PGlite and transformers.js compatibility
  - Community feedback and GitHub issues review

## Quick Links

- [Semantic Mesh GitHub](https://github.com/terminals-tech/semantic-mesh)
- [Bun Website](https://bun.sh)
- [PGlite Documentation](https://pglite.dev)
- [Transformers.js Hub](https://huggingface.co/docs/transformers.js)

---

**Documentation Version**: 1.0
**Last Updated**: November 2025
**Bun Version**: v1.3
**Semantic Mesh Version**: 0.1.0
