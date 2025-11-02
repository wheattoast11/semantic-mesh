/**
 * Prompt Template Engine
 *
 * Handlebars-style template engine with context injection, validation, and caching.
 * Supports conditionals, loops, and nested data structures.
 */

import type {
  TemplateContext,
  RenderOptions,
  Template,
  ValidationResult,
} from './types.js';
import { TemplateError } from './types.js';

/**
 * Template rendering engine with Handlebars-style syntax
 */
export class TemplateEngine {
  private static readonly VARIABLE_REGEX = /\{\{([^}]+)\}\}/g;
  private static readonly CONDITIONAL_REGEX = /\{\{#if\s+([^}]+)\}\}([\s\S]*?)(?:\{\{#else\}\}([\s\S]*?))?\{\{\/if\}\}/g;
  private static readonly EACH_REGEX = /\{\{#each\s+([^}]+)\}\}([\s\S]*?)\{\{\/each\}\}/g;
  private static readonly UNLESS_REGEX = /\{\{#unless\s+([^}]+)\}\}([\s\S]*?)\{\{\/unless\}\}/g;

  /**
   * Render template with context
   */
  static render(
    template: Template | string,
    context: TemplateContext,
    options: RenderOptions = {}
  ): string {
    const content = typeof template === 'string' ? template : template.content;
    const templateName =
      typeof template === 'string' ? 'inline' : template.name;

    // Validate if template is Template object and validation enabled
    if (typeof template !== 'string' && options.validate !== false) {
      const validation = template.validate(context);
      if (!validation.valid) {
        throw new TemplateError(
          `Validation failed: ${validation.errors.join(', ')}`,
          templateName,
          { errors: validation.errors, warnings: validation.warnings }
        );
      }
    }

    try {
      // Process in order: each, conditionals, then variables
      let result = this.processEach(content, context, options);
      result = this.processConditionals(result, context, options);
      result = this.processUnless(result, context, options);
      result = this.processVariables(result, context, options);

      return result;
    } catch (error) {
      if (error instanceof TemplateError) {
        throw error;
      }
      throw new TemplateError(
        error instanceof Error ? error.message : String(error),
        templateName,
        context
      );
    }
  }

  /**
   * Process {{#each}} loops
   */
  private static processEach(
    content: string,
    context: TemplateContext,
    options: RenderOptions
  ): string {
    return content.replace(
      this.EACH_REGEX,
      (match, arrayPath, template) => {
        const array = this.getValue(arrayPath.trim(), context);

        if (!Array.isArray(array)) {
          if (options.throwOnMissing) {
            throw new Error(
              `Expected array for #each but got ${typeof array}: ${arrayPath}`
            );
          }
          return '';
        }

        return array
          .map((item, index) => {
            const itemContext = {
              ...context,
              this: item,
              '@index': index,
              '@first': index === 0,
              '@last': index === array.length - 1,
            };

            // Replace {{this}} and nested properties
            let result = template;

            // Handle nested properties like {{this.name}}
            result = result.replace(/\{\{this\.([^}]+)\}\}/g, (_: string, prop: string) => {
              return this.formatValue(
                this.getValue(prop, item),
                options
              );
            });

            // Handle bare {{this}}
            result = result.replace(
              /\{\{this\}\}/g,
              this.formatValue(item, options)
            );

            // Handle special variables
            result = result.replace(/\{\{@index\}\}/g, String(index));
            result = result.replace(
              /\{\{@first\}\}/g,
              String(index === 0)
            );
            result = result.replace(
              /\{\{@last\}\}/g,
              String(index === array.length - 1)
            );

            // Process other variables in the loop context
            return this.processVariables(result, itemContext, options);
          })
          .join('');
      }
    );
  }

  /**
   * Process {{#if}} conditionals
   */
  private static processConditionals(
    content: string,
    context: TemplateContext,
    options: RenderOptions
  ): string {
    return content.replace(
      this.CONDITIONAL_REGEX,
      (match, condition, trueBranch, falseBranch = '') => {
        const conditionValue = this.evaluateCondition(
          condition.trim(),
          context
        );

        if (conditionValue) {
          return this.processVariables(trueBranch, context, options);
        } else {
          return this.processVariables(falseBranch, context, options);
        }
      }
    );
  }

  /**
   * Process {{#unless}} conditionals (inverse of if)
   */
  private static processUnless(
    content: string,
    context: TemplateContext,
    options: RenderOptions
  ): string {
    return content.replace(
      this.UNLESS_REGEX,
      (match, condition, branch) => {
        const conditionValue = this.evaluateCondition(
          condition.trim(),
          context
        );

        if (!conditionValue) {
          return this.processVariables(branch, context, options);
        }
        return '';
      }
    );
  }

  /**
   * Process {{variable}} replacements
   */
  private static processVariables(
    content: string,
    context: TemplateContext,
    options: RenderOptions
  ): string {
    return content.replace(this.VARIABLE_REGEX, (match, path) => {
      const trimmedPath = path.trim();

      // Skip special syntax that's already processed
      if (
        trimmedPath.startsWith('#') ||
        trimmedPath.startsWith('/') ||
        trimmedPath === 'else'
      ) {
        return match;
      }

      const value = this.getValue(trimmedPath, context);

      if (value === undefined || value === null) {
        if (options.throwOnMissing) {
          throw new Error(`Missing variable: ${trimmedPath}`);
        }
        return '';
      }

      return this.formatValue(value, options);
    });
  }

  /**
   * Get nested value from context using dot notation
   */
  private static getValue(path: string, context: TemplateContext): any {
    const parts = path.split('.');
    let value: any = context;

    for (const part of parts) {
      if (value === null || value === undefined) {
        return undefined;
      }
      value = value[part];
    }

    return value;
  }

  /**
   * Evaluate condition for if/unless
   */
  private static evaluateCondition(
    condition: string,
    context: TemplateContext
  ): boolean {
    const value = this.getValue(condition, context);

    // Falsy values: false, 0, "", null, undefined, empty array
    if (value === false || value === null || value === undefined) {
      return false;
    }

    if (Array.isArray(value)) {
      return value.length > 0;
    }

    if (typeof value === 'string') {
      return value.length > 0;
    }

    if (typeof value === 'number') {
      return value !== 0;
    }

    return Boolean(value);
  }

  /**
   * Format value for output
   */
  private static formatValue(value: any, options: RenderOptions): string {
    let formatted: string;

    if (typeof value === 'object') {
      formatted = JSON.stringify(value, null, 2);
    } else {
      formatted = String(value);
    }

    // HTML escaping if enabled
    if (options.escapeHtml) {
      formatted = formatted
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    return formatted;
  }

  /**
   * Extract all variable references from template content
   */
  static extractVariables(content: string): string[] {
    const variables = new Set<string>();
    const regex = new RegExp(this.VARIABLE_REGEX.source, 'g');
    let match;

    while ((match = regex.exec(content)) !== null) {
      const path = match[1].trim();
      // Skip special syntax
      if (
        !path.startsWith('#') &&
        !path.startsWith('/') &&
        path !== 'else' &&
        !path.startsWith('@')
      ) {
        // Extract root variable name
        const rootVar = path.split('.')[0];
        variables.add(rootVar);
      }
    }

    // Extract from #each and #if
    const eachRegex = new RegExp(this.EACH_REGEX.source, 'g');
    while ((match = eachRegex.exec(content)) !== null) {
      const arrayPath = match[1].trim();
      const rootVar = arrayPath.split('.')[0];
      variables.add(rootVar);
    }

    const conditionalRegex = new RegExp(this.CONDITIONAL_REGEX.source, 'g');
    while ((match = conditionalRegex.exec(content)) !== null) {
      const condition = match[1].trim();
      const rootVar = condition.split('.')[0];
      variables.add(rootVar);
    }

    return Array.from(variables);
  }
}
