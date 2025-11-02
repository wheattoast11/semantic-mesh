# Executable Skills

Executable skills extend the semantic-mesh skill system with the ability to run TypeScript code in isolated sandboxes. This enables dynamic, programmable skills that can interact with the filesystem, network, and mesh API.

## Overview

**Skill Types:**

- **Declarative** (default): YAML-based configuration with prompts and tools
- **Executable**: TypeScript code executed in V8 sandbox
- **Workflow**: Multi-step coordination (future)

**Sandbox Levels:**

- **isolated** (recommended): Separate V8 context with permission-gated API
- **shared**: Same context with full mesh API access
- **none**: No sandboxing (trusted skills only)

## Creating an Executable Skill

### 1. Manifest Structure

```yaml
id: my-skill
name: My Executable Skill
version: 1.0.0
type: executable
entry: index.ts  # Path to TypeScript file
sandbox: isolated
capabilities:
  - my_capability

permissions:
  filesystem: [read]  # read, write
  network: [localhost]  # localhost, internet
  gpu: false
  envVars: [HOME, PATH]  # Specific environment variables

config:
  timeout: 30000  # Optional execution timeout
```

### 2. TypeScript Entry File

```typescript
/**
 * index.ts - Executable skill entry point
 *
 * Must export an async execute function
 */

interface MyInput {
  query: string;
  options?: any;
}

interface MyOutput {
  result: string;
  metadata: any;
}

/**
 * Main execution function (required)
 *
 * @param input - User-provided input
 * @param api - Sandboxed API based on permissions
 */
async function execute(input: MyInput, api: any): Promise<MyOutput> {
  // Access sandbox console
  api.console.log('Processing query:', input.query);

  // Read files (if filesystem: [read] permission granted)
  if (api.fs) {
    const content = await api.fs.readFile('./data.json');
    api.console.info('Loaded data:', content);
  }

  // Network requests (if network permission granted)
  if (api.fetch) {
    const response = await api.fetch('http://localhost:3000/api');
    const data = await response.json();
    api.console.debug('API response:', data);
  }

  // Environment variables (if envVars permission granted)
  if (api.env) {
    const home = api.env.HOME;
    api.console.log('Home directory:', home);
  }

  // Emit events to mesh (if meshAPI provided)
  if (api.mesh) {
    await api.mesh.emit('task_completed', {
      skillId: 'my-skill',
      result: 'success',
    });
  }

  return {
    result: 'Processed: ' + input.query,
    metadata: { timestamp: Date.now() },
  };
}

// Export is required
```

### 3. Sandbox API Reference

The `api` parameter provides permission-gated access:

#### Console (always available)

```typescript
api.console.log(...args: any[]): void
api.console.error(...args: any[]): void
api.console.warn(...args: any[]): void
api.console.info(...args: any[]): void
api.console.debug(...args: any[]): void
```

#### Filesystem (requires `filesystem` permission)

```typescript
api.fs.readFile(path: string): Promise<string>
api.fs.readdir(path: string): Promise<string[]>  // read permission
api.fs.writeFile(path: string, content: string): Promise<void>  // write permission
```

**Security Notes:**

- Directory traversal (`..`) is blocked
- Writing to system directories (`/etc`, `/bin`, etc.) is blocked

#### Network (requires `network` permission)

```typescript
api.fetch(url: string, options?: RequestInit): Promise<Response>
```

**Permission Enforcement:**

- `network: [localhost]` - Only localhost/127.0.0.1 allowed
- `network: [internet]` - All hosts allowed (includes localhost)

#### Environment Variables (requires `envVars` permission)

```typescript
api.env.VARIABLE_NAME: string | undefined
```

Only variables listed in `permissions.envVars` are accessible.

#### Mesh Operations (requires meshAPI injection)

```typescript
api.mesh.emit(type: string, payload: any): Promise<string>
api.mesh.query(sql: string, params?: any[]): Promise<any[]>
```

Provided by the caller when executing the skill.

## Installation and Execution

### Installing a Skill

```typescript
import { SkillLoader } from '@terminals-tech/semantic-mesh/skills';

const loader = new SkillLoader({
  skillsDir: '~/.zero/skills',
  autoActivate: true,
});

await loader.initialize();

// Install from local directory
const result = await loader.install({
  type: 'local',
  path: './my-skill',
});

if (result.success) {
  console.log('Installed:', result.skill.manifest.id);

  // Check warnings (permission requests, etc.)
  if (result.warnings) {
    console.warn('Warnings:', result.warnings);
  }
}
```

### Executing a Skill

```typescript
import { SkillRuntime } from '@terminals-tech/semantic-mesh/skills';

const runtime = new SkillRuntime({
  compileCacheDir: '~/.zero/skills/.cache',
  defaultTimeout: 30000,
});

await runtime.initialize();

// Get installed skill
const skill = loader.get('my-skill');

// Execute with input
const result = await runtime.execute(skill, {
  skillId: 'my-skill',
  input: {
    query: 'Hello, world!',
    options: {},
  },
  timeout: 10000,
  meshAPI: {
    // Optional: provide mesh operations
    mesh: {
      emit: async (type, payload) => {
        return await mesh.emit(type, payload);
      },
      query: async (sql, params) => {
        return await mesh.query(sql, params);
      },
    },
  },
});

if (result.success) {
  console.log('Output:', result.output);
  console.log('Duration:', result.duration, 'ms');

  // View execution logs
  result.logs.forEach(log => console.log(log));
} else {
  console.error('Error:', result.error);
}
```

## Permission Management

### Requesting Permissions

Skills declare required permissions in their manifest:

```yaml
permissions:
  filesystem: [read, write]
  network: [internet]
  gpu: true
  envVars: [API_KEY, DATABASE_URL]
```

### Granting Permissions

By default, all requested permissions are granted during installation. In production, you should:

1. Review requested permissions
2. Prompt user for approval
3. Update `grantedPermissions` in registry

```typescript
const skill = loader.get('my-skill');

// Check what's requested vs granted
const check = validatePermissions(
  skill.manifest.permissions,
  skill.grantedPermissions
);

if (!check.valid) {
  console.warn('Missing permissions:', check.missing);

  // Update granted permissions
  skill.grantedPermissions = {
    filesystem: ['read'],  // Grant read but not write
    network: ['localhost'],  // Only localhost, not internet
    gpu: false,
    envVars: ['HOME'],  // Only HOME, not API_KEY
  };

  // Save updated registry
  await loader.saveRegistry();
}
```

### Permission Validation

Before execution, the runtime validates permissions:

```typescript
import { validatePermissions } from '@terminals-tech/semantic-mesh/skills';

const check = validatePermissions(
  skill.manifest.permissions,
  skill.grantedPermissions
);

if (!check.valid) {
  throw new Error(`Missing permissions: ${check.missing.join(', ')}`);
}
```

## Compilation and Caching

### Automatic Compilation

TypeScript is compiled to JavaScript automatically:

- On first execution
- When source file changes (cache invalidation)
- During `precompile()` (at installation)

### Cache Management

```typescript
// Clear cache for specific skill
await runtime.clearCache('my-skill');

// Clear all cache
await runtime.clearCache();

// Precompile during installation (recommended)
await runtime.precompile(skill);
```

### Validation

Validate TypeScript syntax before installation:

```typescript
const validation = await runtime.validateSyntax('./my-skill/index.ts');

if (!validation.valid) {
  console.error('Syntax errors:', validation.errors);
}
```

## Security Considerations

### Sandbox Isolation

**Isolated sandbox (default):**

- Separate V8 context
- No access to Node.js globals (process, require, etc.)
- Permission-gated filesystem/network
- Execution timeout enforced

**Limitations:**

- Cannot escape V8 context
- Cannot access parent process memory
- Cannot require() external modules
- Cannot spawn child processes

### Dangerous Patterns

❌ **Avoid:**

```yaml
sandbox: none  # No isolation
permissions:
  filesystem: [write]  # Unrestricted write
  network: [internet]  # Unrestricted network
```

✅ **Prefer:**

```yaml
sandbox: isolated
permissions:
  filesystem: [read]  # Read-only
  network: [localhost]  # Local only
```

### Code Review

Always review skill code before installation:

1. Check for malicious patterns (eval, crypto mining, etc.)
2. Verify permission usage is legitimate
3. Test in isolated environment first
4. Use `sandbox: isolated` for untrusted skills

## Error Handling

### Common Errors

```typescript
try {
  const result = await runtime.execute(skill, context);

  if (!result.success) {
    switch (true) {
      case result.error.includes('Permission denied'):
        // Missing or denied permission
        console.error('Permission issue:', result.error);
        break;

      case result.error.includes('timeout'):
        // Execution timeout exceeded
        console.error('Timeout:', result.error);
        break;

      case result.error.includes('compile'):
        // TypeScript compilation failed
        console.error('Compilation error:', result.error);
        break;

      default:
        // Runtime error in skill code
        console.error('Execution error:', result.error);
    }
  }
} catch (error) {
  // Infrastructure error (file not found, etc.)
  console.error('System error:', error);
}
```

### Logging and Debugging

```typescript
const result = await runtime.execute(skill, context);

// View all logs from execution
result.logs.forEach(log => {
  console.log(log);
  // [LOG] Processing query: test
  // [INFO] Loaded data: {...}
  // [DEBUG] API response: {...}
});
```

## Best Practices

1. **Use TypeScript** - Type safety prevents runtime errors
2. **Handle errors gracefully** - Wrap filesystem/network calls in try-catch
3. **Log important events** - Use api.console for debugging
4. **Validate input** - Check input structure before processing
5. **Minimize permissions** - Request only what's needed
6. **Set timeouts** - Prevent infinite loops
7. **Document behavior** - Add comments explaining complex logic
8. **Test thoroughly** - Test with various inputs and edge cases

## Example: Real-World Skill

See `skills/examples/code-analyzer` for a complete example that:

- Reads files from disk
- Analyzes code structure
- Detects patterns and issues
- Returns structured output
- Handles errors gracefully
- Uses proper TypeScript types

Run the example:

```bash
npm run build
node examples/executable-skill.js
```

## Limitations

- No require() support for external modules
- No access to Node.js core modules (fs, http, etc.) directly
- No child process spawning
- No shared state between executions
- Memory limits not enforced (OS-level only)

## Future Enhancements

- **npm package support** - Install and use external dependencies
- **Skill dependencies** - Call other skills from skill code
- **Streaming output** - Real-time output for long-running tasks
- **GPU access** - Use GPU for ML inference
- **Worker threads** - Parallel execution
- **IPC** - Inter-skill communication
- **State persistence** - Maintain state across executions
