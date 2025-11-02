# Code Formatter Skill

An example executable skill that demonstrates sandboxed code execution in semantic-mesh.

## Features

- Formats TypeScript/JavaScript, JSON, and YAML code
- Runs in isolated V8 sandbox
- Requires filesystem read/write permissions
- Configurable formatting options

## Installation

```bash
# From the semantic-mesh root directory
npx ts-node examples/install-skill.ts skills/examples/code-formatter
```

## Usage

```typescript
import { SkillLoader } from '@terminals-tech/semantic-mesh/skills';

const loader = new SkillLoader();
await loader.initialize();

const runtime = loader.getRuntime();
const skill = loader.get('code-formatter');

const result = await runtime.execute(skill, {
  skillId: 'code-formatter',
  input: {
    code: 'function hello(){console.log("world")}',
    language: 'javascript',
    options: {
      indentSize: 2,
      useTabs: false,
    },
  },
});

console.log(result.output.formatted);
```

## Permissions

This skill requires:

- `filesystem: [read, write]` - To read and write code files
- `envVars: [NODE_ENV]` - Access to NODE_ENV environment variable

## Sandbox

Runs in `isolated` sandbox mode with:
- No network access
- No access to process or system APIs
- Limited to declared permissions

## Configuration

Available config options in `manifest.yaml`:

```yaml
config:
  defaultLanguage: typescript  # Default language if not specified
  maxFileSize: 1048576        # Max file size (1MB)
  indentSize: 2               # Default indentation
```
