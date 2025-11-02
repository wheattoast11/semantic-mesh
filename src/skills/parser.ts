/**
 * Skill file parser
 */

import { readFile } from 'fs/promises';
import { parse as parseYaml } from 'yaml';
import { SkillValidator } from './validator.js';
import { Skill, SkillManifest, SkillParseError } from './types.js';

/**
 * Supported skill file formats
 */
export type SkillFileFormat = 'json' | 'yaml' | 'yml';

/**
 * Parse options
 */
export interface ParseOptions {
  format?: SkillFileFormat;
  validate?: boolean;
  strict?: boolean;
}

/**
 * Skill file parser
 */
export class SkillParser {
  private validator: SkillValidator;

  constructor() {
    this.validator = new SkillValidator();
  }

  /**
   * Parse skill file from path
   */
  async parseFile(filePath: string, options: ParseOptions = {}): Promise<Skill> {
    try {
      const content = await readFile(filePath, 'utf-8');
      const format = options.format || this.detectFormat(filePath);
      return this.parseString(content, format, options);
    } catch (error) {
      if (error instanceof SkillParseError) {
        throw error;
      }
      throw new SkillParseError(
        `Failed to read skill file: ${filePath}`,
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Parse skill from string content
   */
  parseString(content: string, format: SkillFileFormat, options: ParseOptions = {}): Skill {
    const validate = options.validate !== false;
    const strict = options.strict || false;

    let data: unknown;

    try {
      data = this.parseContent(content, format);
    } catch (error) {
      throw new SkillParseError(
        `Failed to parse ${format.toUpperCase()} content`,
        error instanceof Error ? error : undefined
      );
    }

    if (validate) {
      if (strict) {
        const result = this.validator.validateComprehensive(data);
        if (!result.valid) {
          const errorMessages = result.errors
            .filter(e => e.severity === 'error')
            .map(e => `${e.path}: ${e.message}`)
            .join('\n');
          throw new SkillParseError(`Skill validation failed:\n${errorMessages}`);
        }
        if (result.warnings.length > 0) {
          console.warn('Skill validation warnings:');
          result.warnings.forEach(w => console.warn(`  ${w.path}: ${w.message}`));
        }
      } else {
        const manifest = this.validator.validateOrThrow(data);
        return new Skill(manifest);
      }
    }

    return new Skill(data as SkillManifest);
  }

  /**
   * Parse skill from object (already loaded data)
   */
  parseObject(data: unknown, options: ParseOptions = {}): Skill {
    const validate = options.validate !== false;
    const strict = options.strict || false;

    if (validate) {
      if (strict) {
        const result = this.validator.validateComprehensive(data);
        if (!result.valid) {
          const errorMessages = result.errors
            .filter(e => e.severity === 'error')
            .map(e => `${e.path}: ${e.message}`)
            .join('\n');
          throw new SkillParseError(`Skill validation failed:\n${errorMessages}`);
        }
      } else {
        const manifest = this.validator.validateOrThrow(data);
        return new Skill(manifest);
      }
    }

    return new Skill(data as SkillManifest);
  }

  /**
   * Parse content based on format
   */
  private parseContent(content: string, format: SkillFileFormat): unknown {
    switch (format) {
      case 'json':
        return this.parseJson(content);
      case 'yaml':
      case 'yml':
        return this.parseYamlContent(content);
      default:
        throw new SkillParseError(`Unsupported format: ${format}`);
    }
  }

  /**
   * Parse JSON content
   */
  private parseJson(content: string): unknown {
    try {
      return JSON.parse(content);
    } catch (error) {
      throw new SkillParseError(
        'Invalid JSON syntax',
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Parse YAML content
   */
  private parseYamlContent(content: string): unknown {
    try {
      return parseYaml(content);
    } catch (error) {
      throw new SkillParseError(
        'Invalid YAML syntax',
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Detect format from file extension
   */
  private detectFormat(filePath: string): SkillFileFormat {
    const extension = filePath.toLowerCase().split('.').pop();
    switch (extension) {
      case 'json':
        return 'json';
      case 'yaml':
      case 'yml':
        return 'yaml';
      default:
        throw new SkillParseError(`Cannot detect format from extension: ${extension}`);
    }
  }

  /**
   * Validate skill manifest without creating Skill instance
   */
  validate(data: unknown, strict = false) {
    if (strict) {
      return this.validator.validateComprehensive(data);
    }
    return this.validator.validate(data);
  }

  /**
   * Parse multiple skill files
   */
  async parseFiles(filePaths: string[], options: ParseOptions = {}): Promise<Skill[]> {
    const skills: Skill[] = [];
    const errors: Array<{ path: string; error: Error }> = [];

    for (const filePath of filePaths) {
      try {
        const skill = await this.parseFile(filePath, options);
        skills.push(skill);
      } catch (error) {
        errors.push({
          path: filePath,
          error: error instanceof Error ? error : new Error(String(error)),
        });
      }
    }

    if (errors.length > 0 && options.strict) {
      const errorMessages = errors.map(e => `${e.path}: ${e.error.message}`).join('\n');
      throw new SkillParseError(`Failed to parse ${errors.length} skill file(s):\n${errorMessages}`);
    }

    return skills;
  }

  /**
   * Convert skill manifest to JSON string
   */
  toJson(skill: Skill, pretty = false): string {
    const manifest: SkillManifest = {
      id: skill.id,
      name: skill.name,
      version: skill.version,
      ...(skill.author && { author: skill.author }),
      ...(skill.description && { description: skill.description }),
      capabilities: [...skill.capabilities],
      ...(skill.endpoints.length > 0 && {
        endpoints: skill.endpoints.map(e => ({
          url: e.url,
          ...(e.priority !== 0 && { priority: e.priority }),
          ...(e.models.length > 0 && { models: e.models }),
        })),
      }),
      ...(skill.prompts.length > 0 && {
        prompts: skill.prompts.map(p => ({
          id: p.id,
          template: p.template,
          ...(p.variables.length > 0 && { variables: p.variables }),
        })),
      }),
      ...(skill.tools.length > 0 && { tools: [...skill.tools] }),
      ...(skill.install && { install: skill.install }),
      ...(Object.keys(skill.config).length > 0 && { config: skill.config }),
    };

    return JSON.stringify(manifest, null, pretty ? 2 : 0);
  }

  /**
   * Convert skill manifest to YAML string
   */
  async toYaml(skill: Skill): Promise<string> {
    const manifest: SkillManifest = {
      id: skill.id,
      name: skill.name,
      version: skill.version,
      ...(skill.author && { author: skill.author }),
      ...(skill.description && { description: skill.description }),
      capabilities: [...skill.capabilities],
      ...(skill.endpoints.length > 0 && {
        endpoints: skill.endpoints.map(e => ({
          url: e.url,
          ...(e.priority !== 0 && { priority: e.priority }),
          ...(e.models.length > 0 && { models: e.models }),
        })),
      }),
      ...(skill.prompts.length > 0 && {
        prompts: skill.prompts.map(p => ({
          id: p.id,
          template: p.template,
          ...(p.variables.length > 0 && { variables: p.variables }),
        })),
      }),
      ...(skill.tools.length > 0 && { tools: [...skill.tools] }),
      ...(skill.install && { install: skill.install }),
      ...(Object.keys(skill.config).length > 0 && { config: skill.config }),
    };

    try {
      const yaml = await import('yaml');
      return yaml.stringify(manifest);
    } catch {
      throw new SkillParseError('YAML library not available');
    }
  }
}
