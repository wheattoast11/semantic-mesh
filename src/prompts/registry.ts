/**
 * Template Registry
 *
 * Loads and manages prompt templates from filesystem with caching.
 */

import { readFile, readdir, stat } from 'fs/promises';
import { join, relative, parse } from 'path';
import type {
  Template,
  TemplateMetadata,
  TemplateRegistryConfig,
  TemplateContext,
  RenderOptions,
} from './types.js';
import { Template as TemplateClass, TemplateError } from './types.js';
import { TemplateEngine } from './engine.js';

/**
 * Template registry with filesystem loading, caching, and evolution support
 */
export class TemplateRegistry {
  private templates: Map<string, Template> = new Map();
  private config: Required<TemplateRegistryConfig>;
  private evolver?: any; // ConstitutionEvolver instance for evolution

  constructor(config: TemplateRegistryConfig, evolver?: any) {
    this.config = {
      templateDir: config.templateDir,
      cacheEnabled: config.cacheEnabled ?? true,
      strictValidation: config.strictValidation ?? true,
    };
    this.evolver = evolver;
  }

  /**
   * Load all templates from directory
   */
  async loadTemplates(): Promise<void> {
    await this.scanDirectory(this.config.templateDir);
  }

  /**
   * Recursively scan directory for template files
   */
  private async scanDirectory(dir: string, baseDir: string = dir): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = join(dir, entry.name);

      if (entry.isDirectory()) {
        await this.scanDirectory(fullPath, baseDir);
      } else if (entry.isFile() && this.isTemplateFile(entry.name)) {
        await this.loadTemplate(fullPath, baseDir);
      }
    }
  }

  /**
   * Check if file is a template file
   */
  private isTemplateFile(filename: string): boolean {
    return filename.endsWith('.txt') || filename.endsWith('.md');
  }

  /**
   * Load single template from file
   */
  private async loadTemplate(filepath: string, baseDir: string): Promise<void> {
    const content = await readFile(filepath, 'utf-8');
    const relativePath = relative(baseDir, filepath);
    const parsed = parse(relativePath);

    // Template name is relative path without extension
    // e.g., "system/agent-identity.txt" -> "system/agent-identity"
    const templateName = join(parsed.dir, parsed.name).replace(/\\/g, '/');

    // Parse frontmatter if present (YAML-style metadata)
    const { metadata, content: templateContent } = this.parseFrontmatter(content);

    const template = new TemplateClass(templateName, templateContent, {
      name: templateName,
      path: filepath,
      ...metadata,
    });

    this.templates.set(templateName, template);
  }

  /**
   * Parse frontmatter metadata from template
   *
   * Format:
   * ---
   * description: Template description
   * schema:
   *   variable_name:
   *     type: string
   *     required: true
   * ---
   * Template content here...
   */
  private parseFrontmatter(content: string): {
    metadata: Partial<TemplateMetadata>;
    content: string;
  } {
    const frontmatterRegex = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
    const match = content.match(frontmatterRegex);

    if (!match) {
      return { metadata: {}, content };
    }

    const [, frontmatter, templateContent] = match;

    try {
      // Simple YAML-like parser for our limited needs
      const metadata = this.parseSimpleYaml(frontmatter);
      return { metadata, content: templateContent };
    } catch (error) {
      console.warn('Failed to parse frontmatter:', error);
      return { metadata: {}, content };
    }
  }

  /**
   * Simple YAML parser for frontmatter
   */
  private parseSimpleYaml(yaml: string): Partial<TemplateMetadata> {
    const metadata: any = {};
    const lines = yaml.split('\n');
    let currentKey: string | null = null;
    let currentObject: any = null;
    let indent = 0;

    for (const line of lines) {
      if (!line.trim()) continue;

      const lineIndent = line.search(/\S/);
      const trimmed = line.trim();

      if (trimmed.startsWith('#')) continue; // Skip comments

      if (lineIndent === 0) {
        // Top-level key
        const [key, value] = trimmed.split(':').map((s) => s.trim());
        currentKey = key;

        if (value) {
          metadata[key] = value;
          currentObject = null;
        } else {
          metadata[key] = {};
          currentObject = metadata[key];
          indent = lineIndent;
        }
      } else if (currentObject) {
        // Nested property
        const [key, value] = trimmed.split(':').map((s) => s.trim());

        if (value) {
          // Try to parse as JSON for booleans/numbers
          try {
            currentObject[key] = JSON.parse(value);
          } catch {
            currentObject[key] = value;
          }
        } else {
          currentObject[key] = {};
        }
      }
    }

    return metadata;
  }

  /**
   * Get template by name
   */
  get(name: string): Template | undefined {
    return this.templates.get(name);
  }

  /**
   * Check if template exists
   */
  has(name: string): boolean {
    return this.templates.has(name);
  }

  /**
   * Render template by name with context
   */
  render(
    name: string,
    context: TemplateContext,
    options?: RenderOptions
  ): string {
    const template = this.templates.get(name);

    if (!template) {
      throw new TemplateError(
        `Template not found: ${name}`,
        name,
        { availableTemplates: Array.from(this.templates.keys()) }
      );
    }

    return TemplateEngine.render(
      template,
      context,
      options ?? { validate: this.config.strictValidation }
    );
  }

  /**
   * Get all template names
   */
  listTemplates(): string[] {
    return Array.from(this.templates.keys());
  }

  /**
   * Clear template cache
   */
  clearCache(): void {
    this.templates.clear();
  }

  /**
   * Reload templates from disk
   */
  async reload(): Promise<void> {
    this.clearCache();
    await this.loadTemplates();
  }

  /**
   * Get template metadata
   */
  getMetadata(name: string): TemplateMetadata | undefined {
    const template = this.templates.get(name);
    return template?.metadata;
  }

  /**
   * Set evolver instance for prompt evolution
   */
  setEvolver(evolver: any): void {
    this.evolver = evolver;
  }

  /**
   * Record outcome of prompt usage for evolution tracking
   */
  async recordOutcome(
    promptId: string,
    success: boolean,
    tokens: number,
    latency: number,
    userCorrected: boolean = false
  ): Promise<void> {
    if (!this.evolver) {
      return; // Evolution not enabled
    }

    // Get current version from evolver
    try {
      const currentVersion = this.evolver.getCurrentPromptVersion(promptId);
      await this.evolver.recordPromptOutcome(promptId, currentVersion.version, {
        success,
        tokens,
        latency,
        user_corrected: userCorrected,
      });
    } catch (error) {
      // Prompt not registered for evolution yet - register it
      const template = this.templates.get(promptId);
      if (template) {
        await this.evolver.registerPrompt(
          promptId,
          template.content,
          template.getAllVariables()
        );
        // Record outcome for newly registered prompt
        await this.evolver.recordPromptOutcome(promptId, 1, {
          success,
          tokens,
          latency,
          user_corrected: userCorrected,
        });
      }
    }
  }

  /**
   * Get all variants of a prompt
   */
  async getVariants(promptId: string): Promise<any[]> {
    if (!this.evolver) {
      return [];
    }

    try {
      return this.evolver.getPromptVersions(promptId);
    } catch (error) {
      return [];
    }
  }

  /**
   * Activate a specific variant version
   */
  async activateVariant(promptId: string, version: number): Promise<void> {
    if (!this.evolver) {
      throw new Error('Evolution not enabled');
    }

    const variant = await this.evolver.activatePromptVersion(promptId, version);

    // Update template in registry
    const template = this.templates.get(promptId);
    if (template) {
      const updatedTemplate = new TemplateClass(
        promptId,
        variant.template,
        template.metadata
      );
      this.templates.set(promptId, updatedTemplate);
    }
  }

  /**
   * Evolve a prompt through mutation and A/B testing
   */
  async evolvePrompt(
    promptId: string,
    options?: {
      onProgress?: (status: string) => void;
    }
  ): Promise<any> {
    if (!this.evolver) {
      throw new Error('Evolution not enabled - provide ConstitutionEvolver instance');
    }

    return this.evolver.evolvePrompt(promptId, options);
  }

  /**
   * Get prompt performance metrics
   */
  async getPromptMetrics(promptId: string): Promise<any | null> {
    if (!this.evolver) {
      return null;
    }

    try {
      const currentVersion = this.evolver.getCurrentPromptVersion(promptId);
      return currentVersion.performance;
    } catch (error) {
      return null;
    }
  }

  /**
   * Check if prompt should be evolved based on performance
   */
  async shouldEvolve(promptId: string): Promise<boolean> {
    if (!this.evolver) {
      return false;
    }

    try {
      const currentVersion = this.evolver.getCurrentPromptVersion(promptId);
      const { total_uses, success_rate } = currentVersion.performance;
      return total_uses >= 50 && success_rate < 0.80;
    } catch (error) {
      return false;
    }
  }
}
