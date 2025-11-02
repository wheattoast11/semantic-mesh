/**
 * Skill sandbox - provides V8 isolation for executable skills
 */

import * as vm from 'vm';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { SkillManifest } from './types.js';

/**
 * Sandbox execution context
 */
export interface SandboxContext {
  skillId: string;
  permissions: {
    filesystem?: ('read' | 'write')[];
    network?: ('localhost' | 'internet')[];
    gpu?: boolean;
    envVars?: string[];
  };
  timeout?: number; // Execution timeout in ms (default: 30000)
}

/**
 * Sandbox API provided to skills
 */
export interface SandboxAPI {
  // Core utilities
  console: {
    log: (...args: any[]) => void;
    error: (...args: any[]) => void;
    warn: (...args: any[]) => void;
    info: (...args: any[]) => void;
    debug: (...args: any[]) => void;
  };

  // Filesystem (permission-gated)
  fs?: {
    readFile: (path: string) => Promise<string>;
    writeFile?: (path: string, content: string) => Promise<void>;
    readdir?: (path: string) => Promise<string[]>;
  };

  // Network (permission-gated)
  fetch?: (url: string, options?: RequestInit) => Promise<Response>;

  // Environment variables (permission-gated)
  env?: Record<string, string | undefined>;

  // Mesh operations (limited subset)
  mesh?: {
    emit: (type: string, payload: any) => Promise<string>;
    query: (sql: string, params?: any[]) => Promise<any[]>;
  };
}

/**
 * Sandbox execution result
 */
export interface SandboxResult<T = any> {
  success: boolean;
  output?: T;
  error?: string;
  logs: string[];
  duration: number; // ms
}

/**
 * Sandbox options
 */
export interface SandboxOptions {
  timeout?: number; // Default: 30000ms
  memoryLimit?: number; // Not enforced by Node's vm module, but documented
}

/**
 * SkillSandbox - executes skills in isolated V8 contexts
 */
export class SkillSandbox {
  private logs: string[] = [];

  constructor(private options: SandboxOptions = {}) {}

  /**
   * Execute skill code in sandbox
   */
  async execute<T = any>(
    code: string,
    context: SandboxContext,
    input: any,
    api?: Partial<SandboxAPI>
  ): Promise<SandboxResult<T>> {
    this.logs = [];
    const startTime = Date.now();

    try {
      // Build sandbox API based on permissions
      const sandboxAPI = this.buildSandboxAPI(context, api);

      // Create sandbox context
      const sandbox: any = {
        // Standard globals
        console: sandboxAPI.console,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        Promise,
        Error,
        JSON,
        Math,
        Date,
        Array,
        Object,
        String,
        Number,
        Boolean,
        RegExp,
        Map,
        Set,
        WeakMap,
        WeakSet,

        // Skill-specific
        input,
        api: sandboxAPI,
      };

      // Create context
      const vmContext = vm.createContext(sandbox);

      // Compile and run code
      const script = new vm.Script(
        `
        (async () => {
          ${code}

          // Skill must export execute function
          if (typeof execute !== 'function') {
            throw new Error('Skill must export an "execute" function');
          }

          return await execute(input, api);
        })();
      `,
        {
          filename: `skill-${context.skillId}.js`,
        }
      );

      // Execute with timeout
      const resultPromise = script.runInContext(vmContext, {
        timeout: context.timeout || this.options.timeout || 30000,
        displayErrors: true,
      });

      const output = await resultPromise;

      return {
        success: true,
        output,
        logs: this.logs,
        duration: Date.now() - startTime,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
        logs: this.logs,
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Build sandbox API based on permissions
   */
  private buildSandboxAPI(
    context: SandboxContext,
    customAPI?: Partial<SandboxAPI>
  ): SandboxAPI {
    const api: SandboxAPI = {
      console: {
        log: (...args: any[]) => {
          this.logs.push(`[LOG] ${args.map(a => this.serialize(a)).join(' ')}`);
        },
        error: (...args: any[]) => {
          this.logs.push(`[ERROR] ${args.map(a => this.serialize(a)).join(' ')}`);
        },
        warn: (...args: any[]) => {
          this.logs.push(`[WARN] ${args.map(a => this.serialize(a)).join(' ')}`);
        },
        info: (...args: any[]) => {
          this.logs.push(`[INFO] ${args.map(a => this.serialize(a)).join(' ')}`);
        },
        debug: (...args: any[]) => {
          this.logs.push(`[DEBUG] ${args.map(a => this.serialize(a)).join(' ')}`);
        },
      },
    };

    // Add filesystem if permitted
    if (context.permissions.filesystem && context.permissions.filesystem.length > 0) {
      api.fs = this.buildFilesystemAPI(context.permissions.filesystem);
    }

    // Add network if permitted
    if (context.permissions.network && context.permissions.network.length > 0) {
      api.fetch = this.buildNetworkAPI(context.permissions.network);
    }

    // Add environment variables if permitted
    if (context.permissions.envVars && context.permissions.envVars.length > 0) {
      api.env = this.buildEnvAPI(context.permissions.envVars);
    }

    // Merge custom API
    if (customAPI) {
      Object.assign(api, customAPI);
    }

    return api;
  }

  /**
   * Build filesystem API with permissions
   */
  private buildFilesystemAPI(permissions: ('read' | 'write')[]): SandboxAPI['fs'] {
    const canRead = permissions.includes('read');
    const canWrite = permissions.includes('write');

    const fsAPI: any = {};

    if (canRead) {
      fsAPI.readFile = async (filepath: string): Promise<string> => {
        // Security: prevent directory traversal
        const normalized = path.normalize(filepath);
        if (normalized.includes('..')) {
          throw new Error('Directory traversal not allowed');
        }

        return await fs.readFile(filepath, 'utf-8');
      };

      fsAPI.readdir = async (dirpath: string): Promise<string[]> => {
        const normalized = path.normalize(dirpath);
        if (normalized.includes('..')) {
          throw new Error('Directory traversal not allowed');
        }

        return await fs.readdir(dirpath);
      };
    }

    if (canWrite) {
      fsAPI.writeFile = async (filepath: string, content: string): Promise<void> => {
        const normalized = path.normalize(filepath);
        if (normalized.includes('..')) {
          throw new Error('Directory traversal not allowed');
        }

        // Security: prevent writing to sensitive locations
        const dangerous = ['/etc', '/bin', '/usr', '/var', '/sys', '/proc'];
        if (dangerous.some(dir => normalized.startsWith(dir))) {
          throw new Error('Writing to system directories not allowed');
        }

        await fs.writeFile(filepath, content, 'utf-8');
      };
    }

    return fsAPI;
  }

  /**
   * Build network API with permissions
   */
  private buildNetworkAPI(permissions: ('localhost' | 'internet')[]): SandboxAPI['fetch'] {
    return async (url: string, options?: RequestInit): Promise<Response> => {
      const parsedUrl = new URL(url);

      // Check localhost permission
      if (
        (parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1') &&
        !permissions.includes('localhost')
      ) {
        throw new Error('Network access to localhost not permitted');
      }

      // Check internet permission
      if (
        parsedUrl.hostname !== 'localhost' &&
        parsedUrl.hostname !== '127.0.0.1' &&
        !permissions.includes('internet')
      ) {
        throw new Error('Network access to internet not permitted');
      }

      // Execute fetch
      return await fetch(url, options);
    };
  }

  /**
   * Build environment variables API
   */
  private buildEnvAPI(allowedVars: string[]): Record<string, string | undefined> {
    const env: Record<string, string | undefined> = {};

    for (const varName of allowedVars) {
      env[varName] = process.env[varName];
    }

    return env;
  }

  /**
   * Serialize values for logging
   */
  private serialize(value: any): string {
    if (value === null) return 'null';
    if (value === undefined) return 'undefined';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);

    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  /**
   * Get logs from last execution
   */
  getLogs(): string[] {
    return [...this.logs];
  }

  /**
   * Clear logs
   */
  clearLogs(): void {
    this.logs = [];
  }
}

/**
 * Validate sandbox permissions
 */
export function validatePermissions(
  requested: SkillManifest['permissions'],
  granted: InstalledSkill['grantedPermissions']
): { valid: boolean; missing: string[] } {
  const missing: string[] = [];

  if (!requested) {
    return { valid: true, missing: [] };
  }

  if (!granted) {
    // No permissions granted, but some requested
    if (requested.filesystem?.length) missing.push('filesystem');
    if (requested.network?.length) missing.push('network');
    if (requested.gpu) missing.push('gpu');
    if (requested.envVars?.length) missing.push('environment variables');

    return { valid: missing.length === 0, missing };
  }

  // Check filesystem
  if (requested.filesystem) {
    for (const perm of requested.filesystem) {
      if (!granted.filesystem?.includes(perm)) {
        missing.push(`filesystem:${perm}`);
      }
    }
  }

  // Check network
  if (requested.network) {
    for (const perm of requested.network) {
      if (!granted.network?.includes(perm)) {
        missing.push(`network:${perm}`);
      }
    }
  }

  // Check GPU
  if (requested.gpu && !granted.gpu) {
    missing.push('gpu');
  }

  // Check environment variables
  if (requested.envVars) {
    for (const varName of requested.envVars) {
      if (!granted.envVars?.includes(varName)) {
        missing.push(`env:${varName}`);
      }
    }
  }

  return { valid: missing.length === 0, missing };
}

// Re-export for convenience
import type { InstalledSkill } from './types.js';
