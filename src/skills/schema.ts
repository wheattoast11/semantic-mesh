/**
 * Skill manifest schema validation using Zod
 */

import { z } from 'zod';

/**
 * Capability name validation (alphanumeric + underscore)
 */
const capabilitySchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9_]+$/, 'Capability must be lowercase alphanumeric with underscores');

/**
 * Skill ID validation (lowercase, alphanumeric, hyphens)
 */
const skillIdSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9-]+$/, 'Skill ID must be lowercase alphanumeric with hyphens');

/**
 * Semantic version validation
 */
const semverSchema = z
  .string()
  .regex(
    /^\d+\.\d+\.\d+(-[a-z0-9.-]+)?(\+[a-z0-9.-]+)?$/i,
    'Version must follow semantic versioning (e.g., 1.0.0)'
  );

/**
 * URL validation
 */
const urlSchema = z.string().url();

/**
 * Prompt template variable validation
 */
const promptVariableSchema = z
  .string()
  .min(1)
  .max(50)
  .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'Variable must be valid identifier');

/**
 * Shell command validation (basic security check)
 */
const shellCommandSchema = z.string().refine(
  cmd => {
    // Block dangerous patterns
    const dangerous = [
      /rm\s+-rf\s+\//, // rm -rf /
      /:\(\)\{.*\}:/, // fork bomb
      /wget.*\|.*sh/, // wget pipe to shell
      /curl.*\|.*sh/, // curl pipe to shell
      /eval\s*\(/, // eval
      /exec\s*\(/, // exec
    ];
    return !dangerous.some(pattern => pattern.test(cmd));
  },
  { message: 'Shell command contains potentially dangerous patterns' }
);

/**
 * Endpoint schema
 */
const endpointSchema = z.object({
  url: urlSchema,
  priority: z.number().int().min(0).max(100).optional(),
  models: z.array(z.string()).optional(),
});

/**
 * Prompt schema
 */
const promptSchema = z.object({
  id: z.string().min(1).max(100),
  template: z.string().min(1),
  variables: z.array(promptVariableSchema).optional(),
});

/**
 * Tool schema
 */
const toolSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['mcp', 'function']),
  server: z.string().optional(),
  schema: z.record(z.any()).optional(),
});

/**
 * Install hooks schema
 */
const installSchema = z.object({
  pre: shellCommandSchema.optional(),
  post: shellCommandSchema.optional(),
});

/**
 * Sandbox level validation
 */
const sandboxSchema = z.enum(['isolated', 'shared', 'none']);

/**
 * Permissions schema
 */
const permissionsSchema = z.object({
  filesystem: z.array(z.enum(['read', 'write'])).optional(),
  network: z.array(z.enum(['localhost', 'internet'])).optional(),
  gpu: z.boolean().optional(),
  envVars: z.array(z.string()).optional(),
});

/**
 * Runtime validation
 */
const runtimeSchema = z.enum(['node', 'deno', 'bun']).optional();

/**
 * Complete skill manifest schema
 */
export const skillManifestSchema = z
  .object({
    id: skillIdSchema,
    name: z.string().min(1).max(200),
    version: semverSchema,
    author: z.string().max(200).optional(),
    description: z.string().max(1000).optional(),
    capabilities: z.array(capabilitySchema).min(1),

    // Skill type and execution
    type: z.enum(['declarative', 'executable', 'workflow']).optional(),
    entry: z.string().optional(),
    runtime: runtimeSchema,

    // Dependencies
    skillDependencies: z.array(skillIdSchema).optional(),
    mcpServers: z.array(z.string()).optional(),
    npmPackages: z.array(z.string()).optional(),

    // Sandboxing
    sandbox: sandboxSchema.optional(),
    permissions: permissionsSchema.optional(),

    endpoints: z.array(endpointSchema).optional(),
    prompts: z.array(promptSchema).optional(),
    tools: z.array(toolSchema).optional(),
    install: installSchema.optional(),
    config: z.record(z.any()).optional(),
  })
  .refine(
    manifest => {
      // Validate tool references
      if (manifest.tools) {
        for (const tool of manifest.tools) {
          if (tool.type === 'mcp' && !tool.server) {
            return false;
          }
          if (tool.type === 'function' && !tool.schema) {
            return false;
          }
        }
      }
      return true;
    },
    {
      message: 'MCP tools must have server, function tools must have schema',
      path: ['tools'],
    }
  )
  .refine(
    manifest => {
      // Validate prompt IDs are unique
      if (manifest.prompts) {
        const ids = manifest.prompts.map(p => p.id);
        return ids.length === new Set(ids).size;
      }
      return true;
    },
    {
      message: 'Prompt IDs must be unique',
      path: ['prompts'],
    }
  )
  .refine(
    manifest => {
      // Validate tool names are unique
      if (manifest.tools) {
        const names = manifest.tools.map(t => t.name);
        return names.length === new Set(names).size;
      }
      return true;
    },
    {
      message: 'Tool names must be unique',
      path: ['tools'],
    }
  )
  .refine(
    manifest => {
      // Validate capabilities are unique
      return manifest.capabilities.length === new Set(manifest.capabilities).size;
    },
    {
      message: 'Capabilities must be unique',
      path: ['capabilities'],
    }
  )
  .refine(
    manifest => {
      // Validate executable skills have entry field
      if (manifest.type === 'executable' && !manifest.entry) {
        return false;
      }
      return true;
    },
    {
      message: 'Executable skills must have "entry" field',
      path: ['entry'],
    }
  )
  .refine(
    manifest => {
      // Validate entry field only for executable skills
      if (manifest.entry && manifest.type !== 'executable') {
        return false;
      }
      return true;
    },
    {
      message: 'Only executable skills can have "entry" field',
      path: ['entry'],
    }
  );

/**
 * Type inference from schema
 */
export type SkillManifestSchema = z.infer<typeof skillManifestSchema>;
