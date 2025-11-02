# Bun Runtime Troubleshooting Guide

## Quick Diagnosis Table

| Symptom | Likely Cause | Solution | Reference |
|---------|--------------|----------|-----------|
| "Cannot find module" | Missing dependencies | `bun install` | [Module Resolution](#module-resolution) |
| "bun: command not found" | PATH not set | Add ~/.bun/bin to PATH | [Installation](#installation-issues) |
| WASM loading hangs | Bun.serve interference | Load WASM before server | [WASM Issues](#wasm-loading-issues) |
| Compilation fails with WASM | bun build --compile bug | Use `bun run` instead | [Bundling](#bundling-issues) |
| SharedArrayBuffer error | Missing COOP/COEP headers | Add cross-origin headers | [SharedArrayBuffer](#sharedarraybuffer-issues) |
| Permission denied | File permissions | `chmod +x` on executables | [Permissions](#permission-issues) |
| Slow performance | Wrong engine/config | Check Bun version | [Performance](#performance-issues) |

## Installation Issues

### Bun Command Not Found

**Symptoms**:
```bash
$ bun --version
bash: bun: command not found
```

**Solution 1: Add to PATH**
```bash
# For bash
echo 'export PATH="$HOME/.bun/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc

# For zsh
echo 'export PATH="$HOME/.bun/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

**Solution 2: Reinstall Bun**
```bash
curl -fsSL https://bun.sh/install | bash
```

### Installation Verification

```bash
# Check Bun version (should be v1.3 or later)
bun --version

# Verify installation location
which bun

# Check if it's executable
ls -l $(which bun)
```

## Module Resolution

### Cannot Find Module Errors

**Symptom**:
```
error: Cannot find module "@electric-sql/pglite"
```

**Solution 1: Install Dependencies**
```bash
# Clean install
rm -rf node_modules
rm bun.lockb
bun install
```

**Solution 2: Clear Cache**
```bash
# Clear Bun cache
rm -rf ~/.bun/install/cache

# Reinstall
bun install
```

**Solution 3: Check package.json**
```bash
# Verify dependencies are listed
cat package.json | grep -A 20 "dependencies"

# Add missing dependency
bun add @electric-sql/pglite
```

### Module Format Issues

**Symptom**:
```
error: require() of ES Module not supported
```

**Solution**: Ensure package.json has:
```json
{
  "type": "module"
}
```

## WASM Loading Issues

### WASM Module Loading Hangs

**Symptom**: Application hangs for 1+ seconds when loading WASM

**Root Cause**: Known issue when loading WASM while Bun.serve is running (Issue #2353)

**Solution 1: Load WASM First**
```typescript
// Load WASM modules BEFORE starting server
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite('./data');

// THEN start server
Bun.serve({
  fetch(req) {
    // Use db here
  }
});
```

**Solution 2: Lazy Loading**
```typescript
// Load WASM on first request
let db: PGlite | null = null;

Bun.serve({
  async fetch(req) {
    if (!db) {
      db = new PGlite('./data');
      await db.initialize(); // If applicable
    }
    // Use db
  }
});
```

### Fetch API Cannot Load WASM

**Symptom**:
```
error: Fetch API cannot load bun://node_modules/@electric-sql/pglite/dist/pglite.wasm
URL scheme 'bun' is not supported
```

**Root Cause**: Bun Issue #19910 (May 2025)

**Solution 1: Use File System APIs**
```typescript
import { readFileSync } from 'fs';
import { resolve } from 'path';

const wasmPath = resolve('./node_modules/@electric-sql/pglite/dist/pglite.wasm');
const wasmBuffer = readFileSync(wasmPath);
```

**Solution 2: Direct Import**
```typescript
// Bun supports importing .wasm files directly
import wasmModule from './path/to/module.wasm';
```

**Solution 3: Relative Paths**
```typescript
// Don't use bun:// scheme
// Use relative or absolute paths instead
const response = await fetch('./node_modules/@electric-sql/pglite/dist/pglite.wasm');
```

## Bundling Issues

### bun build --compile Fails with WASM

**Symptom**:
```
error: ENOENT: no such file or directory, open '/$bunfs/root/module.wasm'
```

Or on Windows:
```
panic(main thread): Internal assertion failure
Bun has crashed. This indicates a bug in Bun, not your code.
```

**Root Cause**: Known bug with `bun build --compile` and WASM dependencies (Issues #6567, #18145)

**Solution 1: Use Direct Execution (Recommended)**
```bash
# Instead of compiling to executable
bun build --compile app.ts

# Run TypeScript directly
bun run app.ts

# Or use JavaScript after compilation
bun run build
bun dist/app.js
```

**Solution 2: Wait for Fix**
- Track Issue #18145 on Bun GitHub
- Expected fix in future Bun releases
- For now, avoid standalone compilation with WASM deps

**Workaround for Development**
```bash
# Create a shell script wrapper instead
cat > run.sh <<'EOF'
#!/bin/bash
bun run app.ts "$@"
EOF
chmod +x run.sh
```

## SharedArrayBuffer Issues

### SharedArrayBuffer Not Defined

**Symptom**:
```
ReferenceError: SharedArrayBuffer is not defined
```

**Cause**: Cross-origin isolation not enabled (required for security)

**Solution 1: Add COOP/COEP Headers**
```typescript
Bun.serve({
  fetch(req) {
    const response = new Response("content", {
      headers: {
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Opener-Policy": "same-origin",
        // Your other headers
      }
    });
    return response;
  }
});
```

**Solution 2: Development Flag (Local Only)**
```bash
# macOS/Linux - Launch Chrome with flag
google-chrome --enable-features=SharedArrayBuffer

# Windows
"C:\Program Files\Google\Chrome\Application\chrome.exe" --enable-features=SharedArrayBuffer

# WARNING: Only for local development, not production
```

**Important Notes**:
- Only enable if you specifically need multi-threaded WASM
- PGlite and transformers.js work WITHOUT SharedArrayBuffer for most use cases
- COOP/COEP breaks cross-origin resources (APIs, CDNs, auth)

## Permission Issues

### Permission Denied on Executable

**Symptom**:
```
bash: ./node_modules/.bin/bun: Permission denied
```

**Solution**:
```bash
# Fix Bun binary permissions
chmod +x ~/.bun/bin/bun

# Fix local bin permissions
chmod +x ./node_modules/.bin/*

# Fix project scripts
chmod +x ./scripts/*.sh
```

### File System Access Denied

**Symptom**:
```
error: EACCES: permission denied, open './data/mesh.db'
```

**Solution**:
```bash
# Fix data directory permissions
chmod 755 ./data
chmod 644 ./data/*.db

# Or create with correct permissions
mkdir -p ./data
chmod 755 ./data
```

## Performance Issues

### Slower Than Expected

**Check 1: Verify Bun Version**
```bash
bun --version
# Should be v1.3 or later for latest optimizations
```

**Check 2: Profile Performance**
```typescript
// Add timing logs
console.time('operation');
await someOperation();
console.timeEnd('operation');
```

**Check 3: Compare with Node.js**
```bash
# Test with Bun
time bun run app.ts

# Test with Node.js
time node dist/app.js

# Compare results
```

**Common Causes**:
- WASM loading during server runtime (load first)
- Large file I/O without streaming
- Blocking operations on event loop
- Inefficient database queries

### Memory Usage Higher Than Expected

**Check Memory**:
```typescript
// Add to your code
console.log('Memory:', process.memoryUsage());
```

**Common Causes**:
- Not closing database connections
- Memory leaks in subscriptions
- Large result sets not streamed
- Unclosed file handles

**Solutions**:
```typescript
// Close connections
await db.close();

// Unsubscribe from live queries
await subscription.unsubscribe();

// Use streaming for large data
const stream = Bun.file('./large.json').stream();

// Explicit garbage collection (testing only)
if (global.gc) global.gc();
```

## Semantic Mesh Specific Issues

### PGlite Initialization Fails

**Symptom**:
```
Error: Failed to initialize PGlite database
```

**Solution 1: Check Data Directory**
```bash
# Ensure directory exists and is writable
mkdir -p ./data
ls -ld ./data
```

**Solution 2: Check WASM Files**
```bash
# Verify PGlite WASM files exist
ls node_modules/@electric-sql/pglite/dist/*.wasm

# Reinstall if missing
bun remove @electric-sql/pglite
bun add @electric-sql/pglite
```

**Solution 3: Enable Debug Logging**
```typescript
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite('./data', {
  debug: console.log // Enable debug output
});
```

### Transformers.js Model Loading Fails

**Symptom**:
```
Error: Failed to load model gte-small
```

**Solution 1: Check Model Cache**
```bash
# Default cache location
ls ~/.cache/huggingface/

# Clear cache if corrupted
rm -rf ~/.cache/huggingface/
```

**Solution 2: Manual Model Download**
```typescript
import { pipeline } from '@huggingface/transformers';

// Download during initialization
const embedder = await pipeline('feature-extraction', 'Xenova/gte-small', {
  cache_dir: './models' // Custom cache location
});
```

**Solution 3: Fallback to Hash Embeddings**
```typescript
// semantic-mesh automatically falls back to hash embeddings
// Check logs for: "Using hash-based embeddings (transformers unavailable)"

// Force hash embeddings for testing
const embeddings = new LocalEmbeddings({
  forceHash: true // If this option exists
});
```

### Live Query Subscriptions Not Firing

**Symptom**: Agent subscriptions don't receive task updates

**Check 1: Verify Database Connection**
```typescript
// Test basic query
const result = await db.query('SELECT 1');
console.log('DB connected:', result.rows);
```

**Check 2: Check Subscription Pattern**
```typescript
// Ensure pattern matches events
const subscription = agent.subscribe({
  type: 'task_pending', // Must match emitted events
  minSimilarity: 0.7    // May be too high
});

// Log all events for debugging
const allEvents = await mesh.query(
  'SELECT * FROM events ORDER BY timestamp DESC LIMIT 10'
);
console.log('Recent events:', allEvents);
```

**Check 3: Verify Event Emission**
```typescript
// Ensure emit() is actually called
console.log('Emitting task...');
await mesh.emit({
  type: 'task_pending',
  payload: { description: 'test' }
});
console.log('Task emitted');
```

## Debugging Tools

### Enable Verbose Logging

```bash
# Set Bun debug flag
BUN_DEBUG_VERBOSE=1 bun run app.ts

# Set Node compatibility debug
BUN_DEBUG_QUIET_LOGS=0 bun run app.ts
```

### Inspect Module Resolution

```bash
# Show what Bun is loading
bun run --inspect app.ts

# Show module resolution details
BUN_SHOW_MODULE_RESOLUTION=1 bun run app.ts
```

### Performance Profiling

```bash
# Run with profiler (if available)
bun --prof run app.ts

# Check with Chrome DevTools (if supported)
bun --inspect-brk run app.ts
```

## Getting Help

### Before Reporting Issues

1. **Check Bun version**: `bun --version` (should be v1.3+)
2. **Check semantic-mesh version**: `cat package.json | grep version`
3. **Try with Node.js**: Confirm it's Bun-specific
4. **Check logs**: Look for error stack traces
5. **Minimal reproduction**: Create smallest failing example

### Where to Get Help

**Semantic Mesh Issues**:
- GitHub: https://github.com/terminals-tech/semantic-mesh/issues
- Include: Bun version, OS, error logs, reproduction steps

**Bun Issues**:
- GitHub: https://github.com/oven-sh/bun/issues
- Discord: https://bun.sh/discord
- Search existing issues first

**PGlite Issues**:
- GitHub: https://github.com/electric-sql/pglite/issues
- Specify: Bun runtime, version, WASM errors

**Transformers.js Issues**:
- GitHub: https://github.com/huggingface/transformers.js/issues
- Mention: Bun compatibility, model loading

## Emergency Fallback

If all else fails, revert to Node.js:

```bash
# Install dependencies with npm
npm install

# Build with npm
npm run build

# Run with Node.js
npm test
npm run example:conversational-agent

# Switch back to Bun later
bun install
bun test
```

---

**Last Updated**: November 2025
**Bun Version Tested**: v1.3
**Semantic Mesh Version**: 0.1.0
