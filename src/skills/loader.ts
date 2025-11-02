/**
 * Skill loader - manages installation, activation, and lifecycle of skills
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { EventEmitter } from 'events';
import * as yaml from 'yaml';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import { promisify } from 'util';
import type {
  SkillManifest,
  InstalledSkill,
  SkillRegistryData,
  SkillSource,
  InstallResult,
  Skill,
  SkillValidationError,
  SkillConflictError,
  SkillNotFoundError,
} from './types.js';
import { SkillRuntime } from './runtime.js';

const execAsync = promisify(exec);

/**
 * Skill loader configuration
 */
export interface SkillLoaderConfig {
  skillsDir?: string; // Default: ~/.zero/skills
  registryPath?: string; // Default: ~/.zero/skills/registry.json
  autoActivate?: boolean; // Auto-activate after install (default: true)
  validateChecksum?: boolean; // Verify checksums (default: true)
}

/**
 * Skill loader events
 */
export interface SkillLoaderEvents {
  'skill:installed': (skill: InstalledSkill) => void;
  'skill:uninstalled': (skillId: string) => void;
  'skill:activated': (skillId: string) => void;
  'skill:deactivated': (skillId: string) => void;
  'skill:updated': (skillId: string, oldVersion: string, newVersion: string) => void;
  'skill:error': (skillId: string, error: Error) => void;
  'registry:updated': (registry: SkillRegistryData) => void;
}

/**
 * SkillLoader manages skill installation, activation, and lifecycle
 */
export class SkillLoader extends EventEmitter {
  private skillsDir: string;
  private registryPath: string;
  private registry: SkillRegistryData;
  private config: Required<SkillLoaderConfig>;
  private runtime: SkillRuntime;

  constructor(config: SkillLoaderConfig = {}) {
    super();

    // Resolve default paths
    const homeDir = process.env.HOME || process.env.USERPROFILE || '~';
    const defaultSkillsDir = path.join(homeDir, '.zero', 'skills');
    const defaultRegistryPath = path.join(defaultSkillsDir, 'registry.json');

    this.config = {
      skillsDir: config.skillsDir || defaultSkillsDir,
      registryPath: config.registryPath || defaultRegistryPath,
      autoActivate: config.autoActivate ?? true,
      validateChecksum: config.validateChecksum ?? true,
    };

    this.skillsDir = this.config.skillsDir;
    this.registryPath = this.config.registryPath;
    this.registry = {
      version: '1.0.0',
      skills: {},
      capabilityIndex: {},
      updatedAt: new Date().toISOString(),
    };
    this.runtime = new SkillRuntime({
      compileCacheDir: path.join(this.skillsDir, '.cache'),
    });
  }

  /**
   * Initialize the skill loader (load registry)
   */
  async initialize(): Promise<void> {
    try {
      // Ensure skills directory exists
      await fs.mkdir(this.skillsDir, { recursive: true });

      // Initialize runtime
      await this.runtime.initialize();

      // Load registry if it exists
      try {
        const data = await fs.readFile(this.registryPath, 'utf-8');
        this.registry = JSON.parse(data);
      } catch (error: any) {
        if (error.code !== 'ENOENT') {
          throw error;
        }
        // Registry doesn't exist, will be created on first save
      }
    } catch (error: any) {
      throw new Error(`Failed to initialize skill loader: ${error.message}`);
    }
  }

  /**
   * Install a skill from various sources
   */
  async install(source: SkillSource): Promise<InstallResult> {
    const warnings: string[] = [];

    try {
      // Resolve source to local path
      const sourcePath = await this.resolveSource(source);

      // Parse manifest
      const manifest = await this.parseManifest(sourcePath);

      // Validate manifest
      this.validateManifest(manifest);

      // Check for conflicts
      await this.checkConflicts(manifest);

      // Create installation directory
      const installPath = path.join(this.skillsDir, manifest.id);
      const tempPath = `${installPath}.tmp`;

      try {
        // Copy to temp directory first (for rollback)
        await fs.mkdir(tempPath, { recursive: true });
        await this.copyDirectory(sourcePath, tempPath);

        // Run pre-install hook
        if (manifest.install?.pre) {
          await this.runHook(manifest.install.pre, tempPath, manifest.id);
        }

        // Calculate checksum
        const checksum = this.config.validateChecksum
          ? await this.calculateChecksum(tempPath)
          : undefined;

        // Validate and compile executable skills
        if (manifest.type === 'executable') {
          await this.validateExecutableSkill(manifest, tempPath, warnings);
        }

        // Move from temp to final location (atomic)
        await fs.rename(tempPath, installPath);

        // Create installed skill record
        const installedSkill: InstalledSkill = {
          manifest,
          installPath,
          installedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          active: false,
          checksum,
          grantedPermissions: manifest.permissions, // Initially grant requested permissions
        };

        // Precompile executable skills
        if (manifest.type === 'executable') {
          try {
            await this.runtime.precompile(installedSkill);
          } catch (error: any) {
            warnings.push(`Precompilation warning: ${error.message}`);
          }
        }

        // Add to registry
        this.registry.skills[manifest.id] = installedSkill;
        await this.updateCapabilityIndex();
        await this.saveRegistry();

        // Run post-install hook
        if (manifest.install?.post) {
          await this.runHook(manifest.install.post, installPath, manifest.id);
        }

        // Auto-activate if configured
        if (this.config.autoActivate) {
          try {
            await this.activate(manifest.id);
          } catch (error: any) {
            warnings.push(`Auto-activation failed: ${error.message}`);
          }
        }

        this.emit('skill:installed', installedSkill);
        this.emit('registry:updated', this.registry);

        return {
          success: true,
          skill: installedSkill,
          warnings: warnings.length > 0 ? warnings : undefined,
        };
      } catch (error: any) {
        // Rollback: remove temp directory
        try {
          await fs.rm(tempPath, { recursive: true, force: true });
          await fs.rm(installPath, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
        throw error;
      }
    } catch (error: any) {
      this.emit('skill:error', source.type === 'local' ? source.path : 'unknown', error);
      return {
        success: false,
        error: error.message,
        warnings: warnings.length > 0 ? warnings : undefined,
      };
    }
  }

  /**
   * Uninstall a skill
   */
  async uninstall(skillId: string): Promise<void> {
    const skill = this.registry.skills[skillId];
    if (!skill) {
      throw new Error(`Skill not found: ${skillId}`);
    }

    try {
      // Deactivate if active
      if (skill.active) {
        await this.deactivate(skillId);
      }

      // Run pre-uninstall hook
      if (skill.manifest.uninstall?.pre) {
        await this.runHook(skill.manifest.uninstall.pre, skill.installPath, skillId);
      }

      // Remove from filesystem
      await fs.rm(skill.installPath, { recursive: true, force: true });

      // Run post-uninstall hook
      if (skill.manifest.uninstall?.post) {
        // Post-uninstall runs even after directory is removed
        await this.runHook(skill.manifest.uninstall.post, this.skillsDir, skillId);
      }

      // Remove from registry
      delete this.registry.skills[skillId];
      await this.updateCapabilityIndex();
      await this.saveRegistry();

      this.emit('skill:uninstalled', skillId);
      this.emit('registry:updated', this.registry);
    } catch (error: any) {
      this.emit('skill:error', skillId, error);
      throw new Error(`Failed to uninstall skill ${skillId}: ${error.message}`);
    }
  }

  /**
   * Reload a skill (uninstall and reinstall from current location)
   */
  async reload(skillId: string): Promise<InstallResult> {
    const skill = this.registry.skills[skillId];
    if (!skill) {
      throw new Error(`Skill not found: ${skillId}`);
    }

    const wasActive = skill.active;
    const installPath = skill.installPath;

    // Uninstall
    await this.uninstall(skillId);

    // Reinstall from original location
    const result = await this.install({ type: 'local', path: installPath });

    // Restore activation state
    if (wasActive && result.success && result.skill) {
      await this.activate(skillId);
    }

    return result;
  }

  /**
   * Activate a skill
   */
  async activate(skillId: string): Promise<void> {
    const skill = this.registry.skills[skillId];
    if (!skill) {
      throw new Error(`Skill not found: ${skillId}`);
    }

    if (skill.active) {
      return; // Already active
    }

    try {
      // Run activation hook
      if (skill.manifest.activate) {
        await this.runHook(skill.manifest.activate, skill.installPath, skillId);
      }

      // Mark as active
      skill.active = true;
      skill.activatedAt = new Date().toISOString();
      skill.updatedAt = new Date().toISOString();

      await this.saveRegistry();

      this.emit('skill:activated', skillId);
      this.emit('registry:updated', this.registry);
    } catch (error: any) {
      this.emit('skill:error', skillId, error);
      throw new Error(`Failed to activate skill ${skillId}: ${error.message}`);
    }
  }

  /**
   * Deactivate a skill
   */
  async deactivate(skillId: string): Promise<void> {
    const skill = this.registry.skills[skillId];
    if (!skill) {
      throw new Error(`Skill not found: ${skillId}`);
    }

    if (!skill.active) {
      return; // Already inactive
    }

    try {
      // Run deactivation hook
      if (skill.manifest.deactivate) {
        await this.runHook(skill.manifest.deactivate, skill.installPath, skillId);
      }

      // Mark as inactive
      skill.active = false;
      skill.updatedAt = new Date().toISOString();

      await this.saveRegistry();

      this.emit('skill:deactivated', skillId);
      this.emit('registry:updated', this.registry);
    } catch (error: any) {
      this.emit('skill:error', skillId, error);
      throw new Error(`Failed to deactivate skill ${skillId}: ${error.message}`);
    }
  }

  /**
   * List all installed skills
   */
  listInstalled(): InstalledSkill[] {
    return Object.values(this.registry.skills);
  }

  /**
   * Get active skills only
   */
  getActive(): InstalledSkill[] {
    return Object.values(this.registry.skills).filter((skill) => skill.active);
  }

  /**
   * Get skill by ID
   */
  get(skillId: string): InstalledSkill | undefined {
    return this.registry.skills[skillId];
  }

  /**
   * Find skills by capability
   */
  findByCapability(capability: string): InstalledSkill[] {
    const skillIds = this.registry.capabilityIndex[capability] || [];
    return skillIds.map((id) => this.registry.skills[id]).filter(Boolean);
  }

  /**
   * Get all capabilities across all skills
   */
  getAllCapabilities(): string[] {
    return Object.keys(this.registry.capabilityIndex);
  }

  /**
   * Get registry data (for debugging/export)
   */
  getRegistry(): SkillRegistryData {
    return { ...this.registry };
  }

  // Private methods

  /**
   * Resolve skill source to local path
   */
  private async resolveSource(source: SkillSource): Promise<string> {
    switch (source.type) {
      case 'local':
        return path.resolve(source.path);

      case 'url':
        throw new Error('URL-based installation not yet implemented');

      case 'marketplace':
        throw new Error('Marketplace installation not yet implemented');

      case 'github':
        throw new Error('GitHub installation not yet implemented');

      default:
        throw new Error(`Unknown source type: ${(source as any).type}`);
    }
  }

  /**
   * Parse skill manifest from directory
   */
  private async parseManifest(skillPath: string): Promise<SkillManifest> {
    const manifestPaths = [
      path.join(skillPath, 'manifest.yaml'),
      path.join(skillPath, 'manifest.yml'),
      path.join(skillPath, 'skill.yaml'),
      path.join(skillPath, 'skill.yml'),
    ];

    for (const manifestPath of manifestPaths) {
      try {
        const content = await fs.readFile(manifestPath, 'utf-8');
        const manifest = yaml.parse(content) as SkillManifest;
        return manifest;
      } catch (error: any) {
        if (error.code !== 'ENOENT') {
          throw new Error(`Failed to parse manifest at ${manifestPath}: ${error.message}`);
        }
      }
    }

    throw new Error(`No manifest file found in ${skillPath}`);
  }

  /**
   * Validate skill manifest
   */
  private validateManifest(manifest: SkillManifest): void {
    const errors: string[] = [];

    if (!manifest.id || !/^[a-z0-9-]+$/.test(manifest.id)) {
      errors.push('id must be lowercase alphanumeric with hyphens');
    }

    if (!manifest.name) {
      errors.push('name is required');
    }

    if (!manifest.version || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
      errors.push('version must be semantic version (x.y.z)');
    }

    if (!manifest.capabilities || manifest.capabilities.length === 0) {
      errors.push('capabilities is required and must not be empty');
    }

    if (errors.length > 0) {
      throw new Error(`Invalid skill manifest: ${errors.join(', ')}`);
    }
  }

  /**
   * Check for conflicts with existing skills
   */
  private async checkConflicts(manifest: SkillManifest): Promise<void> {
    const existing = this.registry.skills[manifest.id];

    if (existing) {
      // Skill already installed - check if it's an update
      if (existing.manifest.version === manifest.version) {
        throw new Error(
          `Skill ${manifest.id} version ${manifest.version} is already installed`
        );
      }

      // Check if version is newer
      const existingParts = existing.manifest.version.split('.').map(Number);
      const newParts = manifest.version.split('.').map(Number);

      for (let i = 0; i < 3; i++) {
        if (newParts[i] > existingParts[i]) {
          // This is an upgrade
          break;
        } else if (newParts[i] < existingParts[i]) {
          throw new Error(
            `Cannot downgrade skill ${manifest.id} from ${existing.manifest.version} to ${manifest.version}`
          );
        }
      }
    }

    // Check for capability conflicts (future: allow configuration to control this)
    // For now, we allow multiple skills to provide the same capability
  }

  /**
   * Copy directory recursively
   */
  private async copyDirectory(src: string, dest: string): Promise<void> {
    await fs.mkdir(dest, { recursive: true });

    const entries = await fs.readdir(src, { withFileTypes: true });

    for (const entry of entries) {
      const srcPath = path.join(src, entry.name);
      const destPath = path.join(dest, entry.name);

      if (entry.isDirectory()) {
        await this.copyDirectory(srcPath, destPath);
      } else {
        await fs.copyFile(srcPath, destPath);
      }
    }
  }

  /**
   * Calculate checksum of skill directory
   */
  private async calculateChecksum(skillPath: string): Promise<string> {
    const hash = crypto.createHash('sha256');
    const files = await this.getAllFiles(skillPath);

    // Sort files for deterministic checksum
    files.sort();

    for (const file of files) {
      const content = await fs.readFile(file);
      hash.update(content);
    }

    return hash.digest('hex');
  }

  /**
   * Get all files in directory recursively
   */
  private async getAllFiles(dir: string): Promise<string[]> {
    const files: string[] = [];
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await this.getAllFiles(fullPath)));
      } else {
        files.push(fullPath);
      }
    }

    return files;
  }

  /**
   * Run a lifecycle hook
   */
  private async runHook(hook: string, cwd: string, skillId: string): Promise<void> {
    try {
      const { stdout, stderr } = await execAsync(hook, {
        cwd,
        env: {
          ...process.env,
          SKILL_ID: skillId,
          SKILL_PATH: cwd,
        },
        timeout: 30000, // 30 second timeout
      });

      if (stderr) {
        console.warn(`[${skillId}] Hook stderr:`, stderr);
      }
    } catch (error: any) {
      throw new Error(`Hook failed: ${error.message}`);
    }
  }

  /**
   * Update capability index
   */
  private async updateCapabilityIndex(): Promise<void> {
    const index: Record<string, string[]> = {};

    for (const [skillId, skill] of Object.entries(this.registry.skills)) {
      for (const capability of skill.manifest.capabilities) {
        if (!index[capability]) {
          index[capability] = [];
        }
        index[capability].push(skillId);
      }
    }

    this.registry.capabilityIndex = index;
    this.registry.updatedAt = new Date().toISOString();
  }

  /**
   * Save registry to disk
   */
  private async saveRegistry(): Promise<void> {
    await fs.mkdir(path.dirname(this.registryPath), { recursive: true });
    await fs.writeFile(this.registryPath, JSON.stringify(this.registry, null, 2), 'utf-8');
  }

  /**
   * Validate executable skill
   */
  private async validateExecutableSkill(
    manifest: SkillManifest,
    skillPath: string,
    warnings: string[]
  ): Promise<void> {
    // Check entry file exists
    if (!manifest.entry) {
      throw new Error('Executable skill must have "entry" field');
    }

    const entryPath = path.join(skillPath, manifest.entry);

    try {
      await fs.access(entryPath);
    } catch {
      throw new Error(`Entry file not found: ${manifest.entry}`);
    }

    // Validate TypeScript syntax
    const validation = await this.runtime.validateSyntax(entryPath);

    if (!validation.valid) {
      throw new Error(`TypeScript validation failed:\n${validation.errors.join('\n')}`);
    }

    // Check permissions
    if (manifest.permissions) {
      // Warn about dangerous permissions
      if (manifest.sandbox === 'none') {
        warnings.push('Skill requests no sandboxing (full system access)');
      }

      if (manifest.permissions.filesystem?.includes('write')) {
        warnings.push('Skill requests filesystem write access');
      }

      if (manifest.permissions.network?.includes('internet')) {
        warnings.push('Skill requests internet access');
      }

      if (manifest.permissions.gpu) {
        warnings.push('Skill requests GPU access');
      }
    }
  }

  /**
   * Get runtime instance (for external execution)
   */
  getRuntime(): SkillRuntime {
    return this.runtime;
  }
}
