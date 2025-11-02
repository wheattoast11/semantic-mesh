/**
 * Prompt Template Engine Types
 *
 * Type definitions for the dynamic prompt template system with runtime context injection.
 */

/**
 * Context object for template rendering
 */
export interface TemplateContext {
  [key: string]: any;
}

/**
 * Template metadata
 */
export interface TemplateMetadata {
  name: string;
  path: string;
  description?: string;
  schema?: Record<string, TemplateVariableSchema>;
}

/**
 * Schema definition for template variables
 */
export interface TemplateVariableSchema {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  required?: boolean;
  description?: string;
  default?: any;
}

/**
 * Compiled template with validation
 */
export class Template {
  constructor(
    public readonly name: string,
    public readonly content: string,
    public readonly metadata: TemplateMetadata
  ) {}

  /**
   * Validate that provided context matches template schema
   */
  validate(context: TemplateContext): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!this.metadata.schema) {
      return { valid: true, errors, warnings };
    }

    // Check required variables
    for (const [varName, schema] of Object.entries(this.metadata.schema)) {
      if (schema.required && !(varName in context)) {
        errors.push(`Missing required variable: ${varName}`);
      }
    }

    // Type check provided variables
    for (const [varName, value] of Object.entries(context)) {
      const schema = this.metadata.schema[varName];
      if (!schema) {
        warnings.push(`Unknown variable: ${varName}`);
        continue;
      }

      const actualType = Array.isArray(value) ? 'array' : typeof value;
      if (actualType !== schema.type) {
        errors.push(
          `Type mismatch for ${varName}: expected ${schema.type}, got ${actualType}`
        );
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Get required variables from schema
   */
  getRequiredVariables(): string[] {
    if (!this.metadata.schema) {
      return [];
    }

    return Object.entries(this.metadata.schema)
      .filter(([_, schema]) => schema.required)
      .map(([name, _]) => name);
  }

  /**
   * Get all variable names from schema
   */
  getAllVariables(): string[] {
    if (!this.metadata.schema) {
      return [];
    }

    return Object.keys(this.metadata.schema);
  }
}

/**
 * Result of template validation
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Template registry configuration
 */
export interface TemplateRegistryConfig {
  templateDir: string;
  cacheEnabled?: boolean;
  strictValidation?: boolean;
}

/**
 * Rendering options
 */
export interface RenderOptions {
  validate?: boolean;
  throwOnMissing?: boolean;
  escapeHtml?: boolean;
}

/**
 * Template parsing error
 */
export class TemplateError extends Error {
  constructor(
    message: string,
    public readonly templateName: string,
    public readonly context?: any
  ) {
    super(`Template error in "${templateName}": ${message}`);
    this.name = 'TemplateError';
  }
}

/**
 * Template validation error
 */
export class ValidationError extends Error {
  constructor(
    message: string,
    public readonly errors: string[],
    public readonly warnings: string[]
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}
