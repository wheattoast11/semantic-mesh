/**
 * Prompt Template Engine
 *
 * Dynamic prompt templates with runtime context injection for semantic mesh agents.
 *
 * @example
 * ```typescript
 * const engine = new PromptEngine('./templates');
 * await engine.loadTemplates();
 *
 * const prompt = engine.render('system/agent-identity', {
 *   agent_id: 'agent-123',
 *   capabilities: ['code_review', 'refactoring'],
 *   task_description: 'Review authentication code',
 *   system_state: { active_agents: 5, tasks_pending: 12 }
 * });
 * ```
 */

export { TemplateEngine } from './engine.js';
export { TemplateRegistry } from './registry.js';
export {
  Template,
  TemplateError,
  ValidationError,
  type TemplateContext,
  type TemplateMetadata,
  type TemplateVariableSchema,
  type TemplateRegistryConfig,
  type RenderOptions,
  type ValidationResult,
} from './types.js';
export {
  PromptManager,
  getPromptManager,
  resetPromptManager,
  type PromptUsageStats,
  type PromptExecutionResult,
  type PromptEvolutionMetadata,
} from './prompt-manager.js';
export {
  ContextAnalyzer,
  ContextType,
  DEFAULT_ANALYSIS_CONFIG,
  type ContextRelevance,
  type ContextItem,
  type AnalysisConfig,
} from './context-analyzer.js';
export {
  TokenBudgetManager,
  ContextLevel,
  CONTEXT_LEVEL_BUDGETS,
  type TokenBudgetConfig,
  type BudgetAllocation,
  type BudgetStats,
} from './token-budget.js';

import { TemplateRegistry } from './registry.js';
import type { TemplateContext, RenderOptions } from './types.js';

/**
 * High-level prompt engine with template management
 */
export class PromptEngine {
  private registry: TemplateRegistry;

  constructor(templateDir: string) {
    this.registry = new TemplateRegistry({
      templateDir,
      cacheEnabled: true,
      strictValidation: true,
    });
  }

  /**
   * Load all templates from directory
   */
  async loadTemplates(): Promise<void> {
    await this.registry.loadTemplates();
  }

  /**
   * Render template by name
   */
  render(
    templateName: string,
    context: TemplateContext,
    options?: RenderOptions
  ): string {
    return this.registry.render(templateName, context, options);
  }

  /**
   * Get all available template names
   */
  listTemplates(): string[] {
    return this.registry.listTemplates();
  }

  /**
   * Check if template exists
   */
  hasTemplate(name: string): boolean {
    return this.registry.has(name);
  }

  /**
   * Reload templates from disk
   */
  async reload(): Promise<void> {
    await this.registry.reload();
  }

  /**
   * Get template metadata
   */
  getMetadata(name: string) {
    return this.registry.getMetadata(name);
  }
}
