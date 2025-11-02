/**
 * Skill system types and classes
 */

/**
 * Skill manifest structure
 */
export interface SkillManifest {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  homepage?: string;
  license?: string;
  capabilities: string[];

  // Skill type and execution
  type?: 'declarative' | 'executable' | 'workflow';
  entry?: string; // Path to TypeScript entry file for executable skills
  runtime?: 'node' | 'deno' | 'bun'; // Runtime environment for executable skills

  // Dependencies
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;

  // Skill dependencies
  skillDependencies?: string[]; // Other skill IDs required
  mcpServers?: string[]; // MCP server names required
  npmPackages?: string[]; // NPM packages required

  // Sandboxing and permissions
  sandbox?: 'isolated' | 'shared' | 'none';
  permissions?: {
    filesystem?: ('read' | 'write')[];
    network?: ('localhost' | 'internet')[];
    gpu?: boolean;
    envVars?: string[];
  };

  endpoints?: {
    url: string;
    priority?: number;
    models?: string[];
  }[];

  prompts?: {
    id: string;
    template: string;
    variables?: string[];
  }[];

  tools?: {
    name: string;
    type: 'mcp' | 'function';
    server?: string;
    schema?: object;
  }[];

  install?: {
    pre?: string;
    post?: string;
  };

  uninstall?: {
    pre?: string;
    post?: string;
  };

  activate?: string;
  deactivate?: string;

  config?: Record<string, any>;
}

/**
 * Installed skill metadata (persisted to registry.json)
 */
export interface InstalledSkill {
  manifest: SkillManifest;
  installPath: string;
  installedAt: string;
  updatedAt: string;
  active: boolean;
  activatedAt?: string;
  config?: Record<string, any>;
  checksum?: string;
  compiledPath?: string; // Path to compiled JS for executable skills
  grantedPermissions?: {
    filesystem?: ('read' | 'write')[];
    network?: ('localhost' | 'internet')[];
    gpu?: boolean;
    envVars?: string[];
  };
}

/**
 * Skill registry data structure (persisted to ~/.zero/skills/registry.json)
 */
export interface SkillRegistryData {
  version: string;
  skills: Record<string, InstalledSkill>; // skillId -> InstalledSkill
  capabilityIndex: Record<string, string[]>; // capability -> skillIds[]
  updatedAt: string;
}

/**
 * Skill installation source
 */
export type SkillSource =
  | { type: 'local'; path: string }
  | { type: 'url'; url: string }
  | { type: 'marketplace'; skillId: string; version?: string }
  | { type: 'github'; repo: string; ref?: string };

/**
 * Skill installation result
 */
export interface InstallResult {
  success: boolean;
  skill?: InstalledSkill;
  error?: string;
  warnings?: string[];
}

/**
 * Skill prompt template
 */
export interface SkillPrompt {
  id: string;
  template: string;
  variables: string[];
}

/**
 * Skill endpoint configuration
 */
export interface SkillEndpoint {
  url: string;
  priority: number;
  models: string[];
}

/**
 * Skill tool definition
 */
export interface SkillTool {
  name: string;
  type: 'mcp' | 'function';
  server?: string;
  schema?: object;
}

/**
 * Installation hooks
 */
export interface SkillInstall {
  pre?: string;
  post?: string;
}

/**
 * Skill class representing a loaded skill
 */
export class Skill {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly author?: string;
  readonly description?: string;
  readonly capabilities: ReadonlyArray<string>;
  readonly endpoints: ReadonlyArray<SkillEndpoint>;
  readonly prompts: ReadonlyArray<SkillPrompt>;
  readonly tools: ReadonlyArray<SkillTool>;
  readonly install?: SkillInstall;
  readonly config: Readonly<Record<string, any>>;

  constructor(manifest: SkillManifest) {
    this.id = manifest.id;
    this.name = manifest.name;
    this.version = manifest.version;
    this.author = manifest.author;
    this.description = manifest.description;
    this.capabilities = Object.freeze([...manifest.capabilities]);

    this.endpoints = Object.freeze(
      (manifest.endpoints || []).map(e => ({
        url: e.url,
        priority: e.priority ?? 0,
        models: e.models || [],
      }))
    );

    this.prompts = Object.freeze(
      (manifest.prompts || []).map(p => ({
        id: p.id,
        template: p.template,
        variables: p.variables || this.extractVariables(p.template),
      }))
    );

    this.tools = Object.freeze([...(manifest.tools || [])]);
    this.install = manifest.install;
    this.config = Object.freeze({ ...(manifest.config || {}) });
  }

  /**
   * Extract template variables from Handlebars-style template
   */
  private extractVariables(template: string): string[] {
    const matches = Array.from(template.matchAll(/\{\{([^}#\/]+)\}\}/g));
    const variables = new Set<string>();

    for (const match of matches) {
      const varName = match[1].trim();
      // Skip Handlebars helpers (each, unless, etc.)
      if (!varName.startsWith('#') && !varName.startsWith('/') && !varName.startsWith('@')) {
        variables.add(varName);
      }
    }

    return Array.from(variables);
  }

  /**
   * Get prompt by ID
   */
  getPrompt(id: string): SkillPrompt | undefined {
    return this.prompts.find(p => p.id === id);
  }

  /**
   * Get tool by name
   */
  getTool(name: string): SkillTool | undefined {
    return this.tools.find(t => t.name === name);
  }

  /**
   * Check if skill has capability
   */
  hasCapability(capability: string): boolean {
    return this.capabilities.includes(capability);
  }

  /**
   * Get endpoints sorted by priority (highest first)
   */
  getSortedEndpoints(): SkillEndpoint[] {
    return [...this.endpoints].sort((a, b) => b.priority - a.priority);
  }
}

/**
 * Skill error types
 */
export class SkillError extends Error {
  constructor(message: string, public readonly cause?: Error) {
    super(message);
    this.name = 'SkillError';
  }
}

export class SkillParseError extends SkillError {
  constructor(message: string, cause?: Error) {
    super(message, cause);
    this.name = 'SkillParseError';
  }
}

export class SkillValidationError extends SkillError {
  constructor(
    message: string,
    public readonly errors: Array<{ path: string; message: string }>,
    cause?: Error
  ) {
    super(message, cause);
    this.name = 'SkillValidationError';
  }
}

export class SkillNotFoundError extends SkillError {
  constructor(skillId: string) {
    super(`Skill not found: ${skillId}`);
    this.name = 'SkillNotFoundError';
  }
}

export class SkillConflictError extends SkillError {
  constructor(skillId: string, existingVersion: string, newVersion: string) {
    super(
      `Skill conflict: ${skillId} is already registered with version ${existingVersion}, cannot register version ${newVersion}`
    );
    this.name = 'SkillConflictError';
  }
}

/**
 * Skill registry for managing installed skills
 */
export class SkillRegistry {
  private skills = new Map<string, Skill>();

  /**
   * Register a skill
   */
  register(skill: Skill): void {
    const existing = this.skills.get(skill.id);
    if (existing && existing.version !== skill.version) {
      throw new SkillConflictError(skill.id, existing.version, skill.version);
    }
    this.skills.set(skill.id, skill);
  }

  /**
   * Unregister a skill
   */
  unregister(skillId: string): boolean {
    return this.skills.delete(skillId);
  }

  /**
   * Get skill by ID
   */
  get(skillId: string): Skill | undefined {
    return this.skills.get(skillId);
  }

  /**
   * Get all skills
   */
  getAll(): Skill[] {
    return Array.from(this.skills.values());
  }

  /**
   * Find skills by capability
   */
  findByCapability(capability: string): Skill[] {
    return this.getAll().filter(skill => skill.hasCapability(capability));
  }

  /**
   * Get all capabilities across all skills
   */
  getAllCapabilities(): Set<string> {
    const capabilities = new Set<string>();
    for (const skill of Array.from(this.skills.values())) {
      for (const cap of skill.capabilities) {
        capabilities.add(cap);
      }
    }
    return capabilities;
  }

  /**
   * Check if skill is registered
   */
  has(skillId: string): boolean {
    return this.skills.has(skillId);
  }

  /**
   * Get registry size
   */
  get size(): number {
    return this.skills.size;
  }

  /**
   * Clear all skills
   */
  clear(): void {
    this.skills.clear();
  }
}
