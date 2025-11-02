# Executable Skills - Quick Start Guide

## 30-Second Overview

Executable skills are TypeScript/JavaScript code modules that run in isolated V8 sandboxes with permission-based access control.

## Create Your First Executable Skill

### 1. Create Skill Directory

```bash
mkdir my-skill
cd my-skill
```

### 2. Create Manifest

**manifest.yaml:**
```yaml
id: my-skill
name: My First Skill
version: 1.0.0
capabilities:
  - custom_processing

type: executable
entry: ./handler.ts
runtime: node
sandbox: isolated

permissions:
  filesystem: [read]
  network: []
  envVars: []
```

### 3. Create Handler

**handler.ts:**
```typescript
/**
 * Required: execute function
 */
async function execute(input: any, api: any): Promise<any> {
  // Log to console
  api.console.log('Processing:', input.message);

  // Your logic here
  const result = input.message.toUpperCase();

  // Return output
  return {
    original: input.message,
    processed: result,
  };
}
```

### 4. Install and Run

```typescript
import { SkillLoader } from '@terminals-tech/semantic-mesh/skills';

const loader = new SkillLoader();
await loader.initialize();

// Install
await loader.install({
  type: 'local',
  path: './my-skill',
});

// Execute
const runtime = loader.getRuntime();
const skill = loader.get('my-skill');

const result = await runtime.execute(skill, {
  skillId: 'my-skill',
  input: { message: 'hello world' },
});

console.log(result.output);
// { original: 'hello world', processed: 'HELLO WORLD' }
```

## Common Patterns

### File Processing

```yaml
permissions:
  filesystem: [read, write]
```

```typescript
async function execute(input: any, api: any) {
  // Read file
  const content = await api.fs.readFile(input.path);

  // Process
  const processed = content.toUpperCase();

  // Write result
  await api.fs.writeFile(input.outputPath, processed);

  return { processed: true };
}
```

### API Calls

```yaml
permissions:
  network: [internet]
```

```typescript
async function execute(input: any, api: any) {
  const response = await api.fetch('https://api.example.com/data');
  const data = await response.json();

  return { data };
}
```

### Environment Variables

```yaml
permissions:
  envVars: [API_KEY, DATABASE_URL]
```

```typescript
async function execute(input: any, api: any) {
  const apiKey = api.env.API_KEY;

  const response = await api.fetch('https://api.example.com/', {
    headers: { 'Authorization': `Bearer ${apiKey}` },
  });

  return await response.json();
}
```

## Available APIs

### Console (Always Available)
```typescript
api.console.log(...args);
api.console.error(...args);
api.console.warn(...args);
api.console.info(...args);
api.console.debug(...args);
```

### Filesystem (Requires Permission)
```typescript
const content = await api.fs.readFile(path);
await api.fs.writeFile(path, content);
const files = await api.fs.readdir(path);
```

### Network (Requires Permission)
```typescript
const response = await api.fetch(url, options);
const json = await response.json();
const text = await response.text();
```

### Environment (Requires Permission)
```typescript
const value = api.env.VARIABLE_NAME;
```

## Sandbox Levels

### `isolated` (Default, Recommended)
- Maximum security
- Separate V8 context
- No access to Node.js globals

### `shared`
- Moderate security
- Shared V8 context
- Better performance
- For trusted skills

### `none`
- Minimal security
- Full Node.js access
- Maximum performance
- ⚠️ Only for fully trusted skills

## Permission Types

| Permission | Values | Description |
|------------|--------|-------------|
| `filesystem` | `[read, write]` | File system access |
| `network` | `[localhost, internet]` | Network access |
| `gpu` | `true` | GPU acceleration |
| `envVars` | `['VAR1', 'VAR2']` | Environment variables |

## Error Handling

```typescript
async function execute(input: any, api: any) {
  try {
    // Your logic
    const result = await processData(input);
    return { success: true, result };

  } catch (error: any) {
    api.console.error('Processing failed:', error.message);
    throw new Error(`Failed to process: ${error.message}`);
  }
}
```

## Testing Your Skill

```typescript
import { SkillSandbox } from '@terminals-tech/semantic-mesh/skills';

describe('My Skill', () => {
  it('should process message', async () => {
    const sandbox = new SkillSandbox();

    const code = `
      async function execute(input, api) {
        return { processed: input.message.toUpperCase() };
      }
    `;

    const result = await sandbox.execute(code, {
      skillId: 'test',
      permissions: {},
    }, { message: 'hello' });

    expect(result.success).toBe(true);
    expect(result.output.processed).toBe('HELLO');
  });
});
```

## Security Best Practices

### ✅ Do
- Request minimal permissions
- Validate all inputs
- Handle errors gracefully
- Use `isolated` sandbox
- Log security-relevant operations

### ❌ Don't
- Request unnecessary permissions
- Trust user input without validation
- Ignore errors
- Use `sandbox: none` for untrusted code
- Access system directories

## Troubleshooting

### Compilation Errors
```bash
# Check syntax
tsc --noEmit handler.ts

# Clear cache
runtime.clearCache('skill-id')
```

### Permission Denied
```typescript
// Check granted permissions
const skill = loader.get('skill-id');
console.log(skill.grantedPermissions);

// Reinstall to regrant
await loader.uninstall('skill-id');
await loader.install({ type: 'local', path: './skill' });
```

### Timeout Errors
```typescript
// Increase timeout
await runtime.execute(skill, {
  skillId: 'my-skill',
  input: {},
  timeout: 60000, // 60 seconds
});
```

## Examples

See complete examples in:
- `skills/examples/code-formatter/` - Production-ready formatter
- `examples/executable-skill-demo.ts` - Interactive demo
- `tests/skills-executable.test.ts` - Test patterns

## Next Steps

1. **Read Full Docs:** `docs/executable-skills.md`
2. **Study Examples:** `skills/examples/code-formatter/`
3. **Run Tests:** `npm test tests/skills-executable.test.ts`
4. **Try Demo:** `npm run dev examples/executable-skill-demo.ts`

## Quick Reference

```typescript
// Minimal skill structure
async function execute(input: any, api: any): Promise<any> {
  // 1. Validate input
  if (!input.data) throw new Error('Missing data');

  // 2. Process
  api.console.log('Processing...');
  const result = processData(input.data);

  // 3. Return output
  return { result };
}
```

## Links

- Schema: `src/skills/schema.ts`
- Sandbox: `src/skills/sandbox.ts`
- Runtime: `src/skills/runtime.ts`
- Tests: `tests/skills-executable.test.ts`
