/**
 * Skill execution runtime - compiles and executes skills
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import * as ts from 'typescript';
import type { InstalledSkill } from './types.js';
import { SkillSandbox, type SandboxAPI, type SandboxResult } from './sandbox.js';
import { validatePermissions } from './sandbox.js';

/**
 * Skill execution context
 */
export interface SkillExecutionContext {
  skillId: string;
  input: any;
  timeout?: number;
  meshAPI?: Partial<SandboxAPI>;
}

/**
 * Skill execution result
 */
export interface SkillExecutionResult<T = any> {
  success: boolean;
  output?: T;
  error?: string;
  logs: string[];
  duration: number;
  skillId: string;
}

/**
 * Runtime configuration
 */
export interface SkillRuntimeConfig {
  compileCacheDir?: string; // Default: ~/.zero/skills/.cache
  defaultTimeout?: number; // Default: 30000ms
  enableSourceMaps?: boolean; // Default: true
}

/**
 * SkillRuntime - compiles and executes executable skills
 */
export class SkillRuntime {
  private sandbox: SkillSandbox;
  private compileCacheDir: string;
  private config: Required<SkillRuntimeConfig>;

  constructor(config: SkillRuntimeConfig = {}) {
    const homeDir = process.env.HOME || process.env.USERPROFILE || '~';
    const defaultCacheDir = path.join(homeDir, '.zero', 'skills', '.cache');

    this.config = {
      compileCacheDir: config.compileCacheDir || defaultCacheDir,
      defaultTimeout: config.defaultTimeout || 30000,
      enableSourceMaps: config.enableSourceMaps ?? true,
    };

    this.compileCacheDir = this.config.compileCacheDir;
    this.sandbox = new SkillSandbox({ timeout: this.config.defaultTimeout });
  }

  /**
   * Initialize runtime (create cache directory)
   */
  async initialize(): Promise<void> {
    await fs.mkdir(this.compileCacheDir, { recursive: true });
  }

  /**
   * Execute a skill
   */
  async execute<T = any>(
    skill: InstalledSkill,
    context: SkillExecutionContext
  ): Promise<SkillExecutionResult<T>> {
    const startTime = Date.now();

    try {
      // Validate skill type
      const skillType = skill.manifest.type || 'declarative';

      if (skillType !== 'executable') {
        return {
          success: false,
          error: `Cannot execute ${skillType} skill with runtime (expected executable)`,
          logs: [],
          duration: Date.now() - startTime,
          skillId: context.skillId,
        };
      }

      // Validate permissions
      const permissionCheck = validatePermissions(
        skill.manifest.permissions,
        skill.grantedPermissions
      );

      if (!permissionCheck.valid) {
        return {
          success: false,
          error: `Missing permissions: ${permissionCheck.missing.join(', ')}`,
          logs: [],
          duration: Date.now() - startTime,
          skillId: context.skillId,
        };
      }

      // Get or compile code
      const compiledCode = await this.getCompiledCode(skill);

      // Determine sandbox level
      const sandboxLevel = skill.manifest.sandbox || 'isolated';

      // Execute in sandbox
      const result = await this.executeInSandbox<T>(
        compiledCode,
        context,
        skill,
        sandboxLevel
      );

      return {
        ...result,
        skillId: context.skillId,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        logs: [],
        duration: Date.now() - startTime,
        skillId: context.skillId,
      };
    }
  }

  /**
   * Get compiled code (from cache or compile fresh)
   */
  private async getCompiledCode(skill: InstalledSkill): Promise<string> {
    // Check if entry file exists
    if (!skill.manifest.entry) {
      throw new Error('Executable skill must have "entry" field in manifest');
    }

    const entryPath = path.join(skill.installPath, skill.manifest.entry);

    // Check cache
    const cacheKey = this.getCacheKey(skill);
    const cachePath = path.join(this.compileCacheDir, `${cacheKey}.js`);

    try {
      // Check if cached version is up to date
      const [cacheStats, entryStats] = await Promise.all([
        fs.stat(cachePath),
        fs.stat(entryPath),
      ]);

      if (cacheStats.mtime > entryStats.mtime) {
        // Cache is fresh
        return await fs.readFile(cachePath, 'utf-8');
      }
    } catch {
      // Cache miss, will compile
    }

    // Compile TypeScript to JavaScript
    const compiled = await this.compileTypeScript(entryPath);

    // Save to cache
    await fs.writeFile(cachePath, compiled, 'utf-8');

    return compiled;
  }

  /**
   * Compile TypeScript to JavaScript
   */
  private async compileTypeScript(entryPath: string): Promise<string> {
    // Read source
    const source = await fs.readFile(entryPath, 'utf-8');

    // Compile with TypeScript
    const result = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
        skipLibCheck: true,
        strict: false,
        sourceMap: this.config.enableSourceMaps,
        inlineSourceMap: this.config.enableSourceMaps,
        inlineSources: this.config.enableSourceMaps,
      },
    });

    if (result.diagnostics && result.diagnostics.length > 0) {
      const errors = result.diagnostics
        .map(d => `${d.file?.fileName}:${d.start}: ${d.messageText}`)
        .join('\n');
      throw new Error(`TypeScript compilation failed:\n${errors}`);
    }

    return result.outputText;
  }

  /**
   * Execute code in sandbox
   */
  private async executeInSandbox<T>(
    code: string,
    context: SkillExecutionContext,
    skill: InstalledSkill,
    sandboxLevel: 'isolated' | 'shared' | 'none'
  ): Promise<SandboxResult<T>> {
    if (sandboxLevel === 'none') {
      // No sandboxing - trust the skill completely
      // This is dangerous and should only be used for trusted skills
      return await this.executeUnsandboxed<T>(code, context, skill);
    }

    // Build sandbox context
    const sandboxContext = {
      skillId: context.skillId,
      permissions: skill.grantedPermissions || {},
      timeout: context.timeout || this.config.defaultTimeout,
    };

    // Execute in sandbox
    return await this.sandbox.execute<T>(code, sandboxContext, context.input, context.meshAPI);
  }

  /**
   * Execute without sandbox (trusted skills only)
   */
  private async executeUnsandboxed<T>(
    code: string,
    context: SkillExecutionContext,
    skill: InstalledSkill
  ): Promise<SandboxResult<T>> {
    const startTime = Date.now();
    const logs: string[] = [];

    try {
      // Create module context
      const module = { exports: {} };
      const require = (id: string) => {
        throw new Error(`require('${id}') not available in skill context`);
      };

      // Wrap code in function
      const wrapped = `
        (function(module, exports, require, input, api, console) {
          ${code}

          if (typeof execute !== 'function') {
            throw new Error('Skill must export an "execute" function');
          }

          return execute(input, api);
        })
      `;

      // Create function and execute
      const fn = eval(wrapped);

      const output = await fn(
        module,
        module.exports,
        require,
        context.input,
        context.meshAPI || {},
        {
          log: (...args: any[]) => logs.push(`[LOG] ${args.join(' ')}`),
          error: (...args: any[]) => logs.push(`[ERROR] ${args.join(' ')}`),
          warn: (...args: any[]) => logs.push(`[WARN] ${args.join(' ')}`),
          info: (...args: any[]) => logs.push(`[INFO] ${args.join(' ')}`),
          debug: (...args: any[]) => logs.push(`[DEBUG] ${args.join(' ')}`),
        }
      );

      return {
        success: true,
        output,
        logs,
        duration: Date.now() - startTime,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        logs,
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Get cache key for skill
   */
  private getCacheKey(skill: InstalledSkill): string {
    // Use skill ID + version + checksum
    const base = `${skill.manifest.id}-${skill.manifest.version}`;
    if (skill.checksum) {
      return `${base}-${skill.checksum.slice(0, 8)}`;
    }
    return base;
  }

  /**
   * Clear compilation cache
   */
  async clearCache(skillId?: string): Promise<void> {
    if (skillId) {
      // Clear cache for specific skill
      const files = await fs.readdir(this.compileCacheDir);
      const pattern = new RegExp(`^${skillId}-`);

      for (const file of files) {
        if (pattern.test(file)) {
          await fs.unlink(path.join(this.compileCacheDir, file));
        }
      }
    } else {
      // Clear all cache
      await fs.rm(this.compileCacheDir, { recursive: true, force: true });
      await fs.mkdir(this.compileCacheDir, { recursive: true });
    }
  }

  /**
   * Precompile a skill (useful during installation)
   */
  async precompile(skill: InstalledSkill): Promise<void> {
    await this.getCompiledCode(skill);
  }

  /**
   * Validate skill TypeScript syntax
   */
  async validateSyntax(entryPath: string): Promise<{ valid: boolean; errors: string[] }> {
    try {
      const source = await fs.readFile(entryPath, 'utf-8');

      const result = ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2020,
          noEmit: true,
        },
      });

      if (result.diagnostics && result.diagnostics.length > 0) {
        const errors = result.diagnostics.map(d => {
          const message =
            typeof d.messageText === 'string' ? d.messageText : d.messageText.messageText;
          return `Line ${d.start}: ${message}`;
        });

        return { valid: false, errors };
      }

      // Check for execute function
      if (!source.includes('function execute') && !source.includes('const execute')) {
        return {
          valid: false,
          errors: ['Skill must export an "execute" function'],
        };
      }

      return { valid: true, errors: [] };
    } catch (error: any) {
      return { valid: false, errors: [error.message] };
    }
  }
}
