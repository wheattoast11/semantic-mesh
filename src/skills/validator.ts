/**
 * Skill validation utilities
 */

import { z } from 'zod';
import { skillManifestSchema } from './schema.js';
import { SkillManifest } from './types.js';
import { SkillValidationError } from './types.js';

/**
 * Validation result
 */
export interface ValidationResult {
  valid: boolean;
  errors: Array<{ path: string; message: string }>;
  data?: SkillManifest;
}

/**
 * Skill validator
 */
export class SkillValidator {
  /**
   * Validate skill manifest
   */
  validate(data: unknown): ValidationResult {
    const result = skillManifestSchema.safeParse(data);

    if (result.success) {
      return {
        valid: true,
        errors: [],
        data: result.data as SkillManifest,
      };
    }

    const errors = result.error.errors.map(err => ({
      path: err.path.join('.'),
      message: err.message,
    }));

    return {
      valid: false,
      errors,
    };
  }

  /**
   * Validate and throw on error
   */
  validateOrThrow(data: unknown): SkillManifest {
    const result = this.validate(data);
    if (!result.valid) {
      throw new SkillValidationError(
        `Skill validation failed: ${result.errors.length} error(s)`,
        result.errors
      );
    }
    return result.data!;
  }

  /**
   * Validate prompt template variables
   */
  validatePromptTemplate(template: string, declaredVariables?: string[]): {
    valid: boolean;
    extractedVariables: string[];
    undeclaredVariables: string[];
    unusedVariables: string[];
  } {
    const extractedVariables = this.extractTemplateVariables(template);

    if (!declaredVariables) {
      return {
        valid: true,
        extractedVariables,
        undeclaredVariables: [],
        unusedVariables: [],
      };
    }

    const declaredSet = new Set(declaredVariables);
    const extractedSet = new Set(extractedVariables);

    const undeclaredVariables = extractedVariables.filter(v => !declaredSet.has(v));
    const unusedVariables = declaredVariables.filter(v => !extractedSet.has(v));

    return {
      valid: undeclaredVariables.length === 0,
      extractedVariables,
      undeclaredVariables,
      unusedVariables,
    };
  }

  /**
   * Extract template variables from Handlebars-style template
   */
  private extractTemplateVariables(template: string): string[] {
    const matches = template.matchAll(/\{\{([^}#\/]+)\}\}/g);
    const variables = new Set<string>();

    for (const match of matches) {
      const varName = match[1].trim();
      // Skip Handlebars helpers and special references
      if (
        !varName.startsWith('#') &&
        !varName.startsWith('/') &&
        !varName.startsWith('@') &&
        !varName.startsWith('!')
      ) {
        variables.add(varName);
      }
    }

    return Array.from(variables);
  }

  /**
   * Validate security of install scripts
   */
  validateInstallSecurity(command: string): {
    safe: boolean;
    issues: string[];
  } {
    const issues: string[] = [];

    // Check for dangerous patterns
    const dangerousPatterns = [
      { pattern: /rm\s+-rf\s+\//, message: 'Dangerous: rm -rf /' },
      { pattern: /:\(\)\{.*\}:/, message: 'Dangerous: fork bomb pattern' },
      { pattern: /wget.*\|.*sh/, message: 'Dangerous: wget pipe to shell' },
      { pattern: /curl.*\|.*sh/, message: 'Dangerous: curl pipe to shell' },
      { pattern: /eval\s*\(/, message: 'Dangerous: eval() call' },
      { pattern: /exec\s*\(/, message: 'Dangerous: exec() call' },
      { pattern: /\$\(.*\)/, message: 'Warning: command substitution $()' },
      { pattern: /`.*`/, message: 'Warning: backtick command substitution' },
      { pattern: /sudo/, message: 'Warning: sudo usage' },
      { pattern: /chmod\s+777/, message: 'Warning: chmod 777' },
    ];

    for (const { pattern, message } of dangerousPatterns) {
      if (pattern.test(command)) {
        issues.push(message);
      }
    }

    return {
      safe: issues.length === 0,
      issues,
    };
  }

  /**
   * Validate URL accessibility (basic check)
   */
  isValidUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return ['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol);
    } catch {
      return false;
    }
  }

  /**
   * Validate semantic version
   */
  isValidSemver(version: string): boolean {
    return /^\d+\.\d+\.\d+(-[a-z0-9.-]+)?(\+[a-z0-9.-]+)?$/i.test(version);
  }

  /**
   * Compare semantic versions
   */
  compareSemver(v1: string, v2: string): number {
    const parse = (v: string) => {
      const [main, prerelease] = v.split('-');
      const [major, minor, patch] = main.split('.').map(Number);
      return { major, minor, patch, prerelease };
    };

    const a = parse(v1);
    const b = parse(v2);

    if (a.major !== b.major) return a.major - b.major;
    if (a.minor !== b.minor) return a.minor - b.minor;
    if (a.patch !== b.patch) return a.patch - b.patch;

    // Prerelease comparison
    if (a.prerelease && !b.prerelease) return -1;
    if (!a.prerelease && b.prerelease) return 1;
    if (a.prerelease && b.prerelease) {
      return a.prerelease.localeCompare(b.prerelease);
    }

    return 0;
  }

  /**
   * Validate capability name format
   */
  isValidCapability(capability: string): boolean {
    return /^[a-z0-9_]+$/.test(capability) && capability.length > 0 && capability.length <= 100;
  }

  /**
   * Validate skill ID format
   */
  isValidSkillId(id: string): boolean {
    return /^[a-z0-9-]+$/.test(id) && id.length > 0 && id.length <= 100;
  }

  /**
   * Comprehensive manifest validation with detailed checks
   */
  validateComprehensive(data: unknown): {
    valid: boolean;
    errors: Array<{ path: string; message: string; severity: 'error' | 'warning' }>;
    warnings: Array<{ path: string; message: string }>;
  } {
    const basicResult = this.validate(data);
    const errors: Array<{ path: string; message: string; severity: 'error' | 'warning' }> = [];
    const warnings: Array<{ path: string; message: string }> = [];

    // Add basic validation errors
    errors.push(
      ...basicResult.errors.map(e => ({
        ...e,
        severity: 'error' as const,
      }))
    );

    if (!basicResult.valid || !basicResult.data) {
      return { valid: false, errors, warnings };
    }

    const manifest = basicResult.data;

    // Validate prompts
    if (manifest.prompts) {
      for (const prompt of manifest.prompts) {
        const templateCheck = this.validatePromptTemplate(prompt.template, prompt.variables);
        if (templateCheck.undeclaredVariables.length > 0) {
          errors.push({
            path: `prompts.${prompt.id}`,
            message: `Undeclared variables: ${templateCheck.undeclaredVariables.join(', ')}`,
            severity: 'error',
          });
        }
        if (templateCheck.unusedVariables.length > 0) {
          warnings.push({
            path: `prompts.${prompt.id}`,
            message: `Unused variables: ${templateCheck.unusedVariables.join(', ')}`,
          });
        }
      }
    }

    // Validate install scripts
    if (manifest.install) {
      if (manifest.install.pre) {
        const securityCheck = this.validateInstallSecurity(manifest.install.pre);
        if (!securityCheck.safe) {
          securityCheck.issues.forEach(issue => {
            const severity = issue.startsWith('Dangerous') ? 'error' : 'warning';
            errors.push({
              path: 'install.pre',
              message: issue,
              severity,
            });
          });
        }
      }
      if (manifest.install.post) {
        const securityCheck = this.validateInstallSecurity(manifest.install.post);
        if (!securityCheck.safe) {
          securityCheck.issues.forEach(issue => {
            const severity = issue.startsWith('Dangerous') ? 'error' : 'warning';
            errors.push({
              path: 'install.post',
              message: issue,
              severity,
            });
          });
        }
      }
    }

    // Validate endpoints
    if (manifest.endpoints) {
      for (let i = 0; i < manifest.endpoints.length; i++) {
        const endpoint = manifest.endpoints[i];
        if (!this.isValidUrl(endpoint.url)) {
          errors.push({
            path: `endpoints[${i}].url`,
            message: 'Invalid URL format',
            severity: 'error',
          });
        }
      }
    }

    return {
      valid: errors.filter(e => e.severity === 'error').length === 0,
      errors,
      warnings,
    };
  }
}
