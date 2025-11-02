/**
 * Tests for executable skills with sandboxing
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { SkillLoader } from '../src/skills/loader.js';
import { SkillRuntime } from '../src/skills/runtime.js';
import { SkillSandbox, validatePermissions } from '../src/skills/sandbox.js';
import type { SkillManifest, InstalledSkill } from '../src/skills/types.js';

describe('Executable Skills', () => {
  let tempDir: string;
  let loader: SkillLoader;
  let runtime: SkillRuntime;

  beforeEach(async () => {
    // Create temporary directory for test skills
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'skills-test-'));

    loader = new SkillLoader({
      skillsDir: path.join(tempDir, 'skills'),
      registryPath: path.join(tempDir, 'registry.json'),
    });

    await loader.initialize();
    runtime = loader.getRuntime();
  });

  afterEach(async () => {
    // Clean up temp directory
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('SkillSandbox', () => {
    it('should execute simple JavaScript code', async () => {
      const sandbox = new SkillSandbox();

      const code = `
        async function execute(input, api) {
          api.console.log('Hello from sandbox');
          return { result: input.value * 2 };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {},
      }, { value: 21 });

      expect(result.success).toBe(true);
      expect(result.output).toEqual({ result: 42 });
      expect(result.logs).toContain('[LOG] Hello from sandbox');
    });

    it('should enforce timeout', async () => {
      const sandbox = new SkillSandbox({ timeout: 100 });

      const code = `
        async function execute(input, api) {
          while (true) {} // Infinite loop
          return { result: 'never' };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {},
        timeout: 100,
      }, {});

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should require execute function', async () => {
      const sandbox = new SkillSandbox();

      const code = `
        // No execute function defined
        const foo = 42;
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {},
      }, {});

      expect(result.success).toBe(false);
      expect(result.error).toContain('execute');
    });

    it('should isolate global scope', async () => {
      const sandbox = new SkillSandbox();

      const code = `
        async function execute(input, api) {
          // These should not be available in sandbox
          const hasProcess = typeof process !== 'undefined';
          const hasRequire = typeof require !== 'undefined';
          const hasFs = typeof fs !== 'undefined';

          return { hasProcess, hasRequire, hasFs };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {},
      }, {});

      expect(result.success).toBe(true);
      expect(result.output.hasProcess).toBe(false);
      expect(result.output.hasRequire).toBe(false);
      expect(result.output.hasFs).toBe(false);
    });

    it('should provide console API', async () => {
      const sandbox = new SkillSandbox();

      const code = `
        async function execute(input, api) {
          api.console.log('log message');
          api.console.error('error message');
          api.console.warn('warn message');
          api.console.info('info message');
          api.console.debug('debug message');
          return { done: true };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {},
      }, {});

      expect(result.success).toBe(true);
      expect(result.logs).toContain('[LOG] log message');
      expect(result.logs).toContain('[ERROR] error message');
      expect(result.logs).toContain('[WARN] warn message');
      expect(result.logs).toContain('[INFO] info message');
      expect(result.logs).toContain('[DEBUG] debug message');
    });

    it('should provide filesystem API when permitted', async () => {
      const sandbox = new SkillSandbox();
      const testFile = path.join(tempDir, 'test.txt');
      await fs.writeFile(testFile, 'test content', 'utf-8');

      const code = `
        async function execute(input, api) {
          const content = await api.fs.readFile(input.path);
          return { content };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {
          filesystem: ['read'],
        },
      }, { path: testFile });

      expect(result.success).toBe(true);
      expect(result.output.content).toBe('test content');
    });

    it('should block filesystem access without permission', async () => {
      const sandbox = new SkillSandbox();

      const code = `
        async function execute(input, api) {
          // api.fs should be undefined without permission
          return { hasFs: api.fs !== undefined };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {}, // No filesystem permission
      }, {});

      expect(result.success).toBe(true);
      expect(result.output.hasFs).toBe(false);
    });

    it('should prevent directory traversal', async () => {
      const sandbox = new SkillSandbox();

      const code = `
        async function execute(input, api) {
          await api.fs.readFile('../../../etc/passwd');
          return { success: true };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {
          filesystem: ['read'],
        },
      }, {});

      expect(result.success).toBe(false);
      expect(result.error).toContain('traversal');
    });

    it('should provide environment variables when permitted', async () => {
      const sandbox = new SkillSandbox();
      process.env.TEST_VAR = 'test_value';

      const code = `
        async function execute(input, api) {
          return { value: api.env.TEST_VAR };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {
          envVars: ['TEST_VAR'],
        },
      }, {});

      expect(result.success).toBe(true);
      expect(result.output.value).toBe('test_value');

      delete process.env.TEST_VAR;
    });

    it('should handle errors gracefully', async () => {
      const sandbox = new SkillSandbox();

      const code = `
        async function execute(input, api) {
          throw new Error('Test error');
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {},
      }, {});

      expect(result.success).toBe(false);
      expect(result.error).toContain('Test error');
    });

    it('should track execution duration', async () => {
      const sandbox = new SkillSandbox();

      const code = `
        async function execute(input, api) {
          await new Promise(resolve => setTimeout(resolve, 50));
          return { done: true };
        }
      `;

      const result = await sandbox.execute(code, {
        skillId: 'test-skill',
        permissions: {},
      }, {});

      expect(result.success).toBe(true);
      expect(result.duration).toBeGreaterThanOrEqual(50);
    });
  });

  describe('SkillRuntime', () => {
    it('should compile and execute TypeScript skill', async () => {
      // Create a test skill
      const skillDir = path.join(tempDir, 'test-skill');
      await fs.mkdir(skillDir, { recursive: true });

      const manifest: SkillManifest = {
        id: 'test-skill',
        name: 'Test Skill',
        version: '1.0.0',
        capabilities: ['testing'],
        type: 'executable',
        entry: 'handler.ts',
        sandbox: 'isolated',
        permissions: {},
      };

      await fs.writeFile(
        path.join(skillDir, 'manifest.yaml'),
        `id: ${manifest.id}
name: ${manifest.name}
version: ${manifest.version}
capabilities:
  - testing
type: executable
entry: handler.ts
sandbox: isolated`,
        'utf-8'
      );

      await fs.writeFile(
        path.join(skillDir, 'handler.ts'),
        `
async function execute(input: any, api: any) {
  api.console.log('TypeScript execution');
  return { result: input.value + 1 };
}
`,
        'utf-8'
      );

      // Install skill
      const installResult = await loader.install({
        type: 'local',
        path: skillDir,
      });

      expect(installResult.success).toBe(true);

      const skill = loader.get('test-skill');
      expect(skill).toBeDefined();

      // Execute skill
      const result = await runtime.execute(skill!, {
        skillId: 'test-skill',
        input: { value: 41 },
      });

      expect(result.success).toBe(true);
      expect(result.output.result).toBe(42);
      expect(result.logs).toContain('[LOG] TypeScript execution');
    });

    it('should cache compiled code', async () => {
      const skillDir = path.join(tempDir, 'cache-test-skill');
      await fs.mkdir(skillDir, { recursive: true });

      await fs.writeFile(
        path.join(skillDir, 'manifest.yaml'),
        `id: cache-test-skill
name: Cache Test
version: 1.0.0
capabilities: [testing]
type: executable
entry: handler.ts
sandbox: isolated`,
        'utf-8'
      );

      await fs.writeFile(
        path.join(skillDir, 'handler.ts'),
        `async function execute(input: any, api: any) { return { cached: true }; }`,
        'utf-8'
      );

      const installResult = await loader.install({
        type: 'local',
        path: skillDir,
      });

      expect(installResult.success).toBe(true);

      const skill = loader.get('cache-test-skill');

      // First execution (compiles)
      const result1 = await runtime.execute(skill!, {
        skillId: 'cache-test-skill',
        input: {},
      });

      expect(result1.success).toBe(true);

      // Second execution (should use cache)
      const result2 = await runtime.execute(skill!, {
        skillId: 'cache-test-skill',
        input: {},
      });

      expect(result2.success).toBe(true);
      expect(result2.output.cached).toBe(true);
    });

    it('should validate permissions before execution', async () => {
      const skillDir = path.join(tempDir, 'perm-test-skill');
      await fs.mkdir(skillDir, { recursive: true });

      await fs.writeFile(
        path.join(skillDir, 'manifest.yaml'),
        `id: perm-test-skill
name: Permission Test
version: 1.0.0
capabilities: [testing]
type: executable
entry: handler.ts
sandbox: isolated
permissions:
  filesystem: [read, write]
  network: [internet]`,
        'utf-8'
      );

      await fs.writeFile(
        path.join(skillDir, 'handler.ts'),
        `async function execute(input: any, api: any) { return {}; }`,
        'utf-8'
      );

      const installResult = await loader.install({
        type: 'local',
        path: skillDir,
      });

      expect(installResult.success).toBe(true);

      const skill = loader.get('perm-test-skill');

      // Revoke permissions
      skill!.grantedPermissions = {};

      const result = await runtime.execute(skill!, {
        skillId: 'perm-test-skill',
        input: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('permissions');
    });

    it('should reject non-executable skills', async () => {
      const skill: InstalledSkill = {
        manifest: {
          id: 'declarative-skill',
          name: 'Declarative',
          version: '1.0.0',
          capabilities: ['test'],
          type: 'declarative', // Not executable
        },
        installPath: '/tmp/test',
        installedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        active: true,
      };

      const result = await runtime.execute(skill, {
        skillId: 'declarative-skill',
        input: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('executable');
    });

    it('should handle compilation errors', async () => {
      const skillDir = path.join(tempDir, 'error-skill');
      await fs.mkdir(skillDir, { recursive: true });

      await fs.writeFile(
        path.join(skillDir, 'manifest.yaml'),
        `id: error-skill
name: Error Skill
version: 1.0.0
capabilities: [testing]
type: executable
entry: handler.ts
sandbox: isolated`,
        'utf-8'
      );

      // Invalid TypeScript
      await fs.writeFile(
        path.join(skillDir, 'handler.ts'),
        `this is not valid typescript code!!!`,
        'utf-8'
      );

      const installResult = await loader.install({
        type: 'local',
        path: skillDir,
      });

      // Should fail during validation
      expect(installResult.success).toBe(false);
    });
  });

  describe('Permission Validation', () => {
    it('should validate matching permissions', () => {
      const requested = {
        filesystem: ['read' as const],
        network: ['localhost' as const],
      };

      const granted = {
        filesystem: ['read' as const, 'write' as const],
        network: ['localhost' as const, 'internet' as const],
      };

      const result = validatePermissions(requested, granted);
      expect(result.valid).toBe(true);
      expect(result.missing).toEqual([]);
    });

    it('should detect missing filesystem permissions', () => {
      const requested = {
        filesystem: ['read' as const, 'write' as const],
      };

      const granted = {
        filesystem: ['read' as const],
      };

      const result = validatePermissions(requested, granted);
      expect(result.valid).toBe(false);
      expect(result.missing).toContain('filesystem:write');
    });

    it('should detect missing network permissions', () => {
      const requested = {
        network: ['internet' as const],
      };

      const granted = {
        network: ['localhost' as const],
      };

      const result = validatePermissions(requested, granted);
      expect(result.valid).toBe(false);
      expect(result.missing).toContain('network:internet');
    });

    it('should detect missing GPU permission', () => {
      const requested = {
        gpu: true,
      };

      const granted = {
        gpu: false,
      };

      const result = validatePermissions(requested, granted);
      expect(result.valid).toBe(false);
      expect(result.missing).toContain('gpu');
    });

    it('should detect missing environment variables', () => {
      const requested = {
        envVars: ['API_KEY', 'SECRET_TOKEN'],
      };

      const granted = {
        envVars: ['API_KEY'],
      };

      const result = validatePermissions(requested, granted);
      expect(result.valid).toBe(false);
      expect(result.missing).toContain('env:SECRET_TOKEN');
    });

    it('should handle undefined permissions', () => {
      const result = validatePermissions(undefined, undefined);
      expect(result.valid).toBe(true);
      expect(result.missing).toEqual([]);
    });

    it('should detect when no permissions granted but some requested', () => {
      const requested = {
        filesystem: ['read' as const],
      };

      const granted = undefined;

      const result = validatePermissions(requested, granted);
      expect(result.valid).toBe(false);
      expect(result.missing).toContain('filesystem');
    });
  });

  describe('Code Formatter Example Skill', () => {
    it('should install and execute code formatter', async () => {
      const formatterPath = path.join(
        process.cwd(),
        'skills',
        'examples',
        'code-formatter'
      );

      // Check if example skill exists
      try {
        await fs.access(formatterPath);
      } catch {
        console.warn('Code formatter example not found, skipping test');
        return;
      }

      const installResult = await loader.install({
        type: 'local',
        path: formatterPath,
      });

      expect(installResult.success).toBe(true);

      const skill = loader.get('code-formatter');
      expect(skill).toBeDefined();
      expect(skill!.manifest.type).toBe('executable');

      // Execute formatter
      const uglyCode = 'function hello(){console.log("world")}';

      const result = await runtime.execute(skill!, {
        skillId: 'code-formatter',
        input: {
          code: uglyCode,
          language: 'javascript',
          options: {
            indentSize: 2,
            useTabs: false,
          },
        },
      });

      expect(result.success).toBe(true);
      expect(result.output.formatted).toBeDefined();
      // Format may or may not change depending on implementation
      expect(typeof result.output.changed).toBe('boolean');
      expect(result.output.lines).toBeGreaterThan(0);
    });
  });
});
