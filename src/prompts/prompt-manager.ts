/**
 * Prompt Manager - Enhanced registry with usage tracking and evolution support
 *
 * Wraps TemplateRegistry with additional features:
 * - Usage statistics tracking
 * - Success rate monitoring
 * - Token usage estimation
 * - Evolution metadata for ConstitutionEvolver integration
 */

import { TemplateRegistry } from './registry.js';
import type { TemplateContext, RenderOptions } from './types.js';
import { ContextAnalyzer, ContextType, type ContextRelevance } from './context-analyzer.js';
import { TokenBudgetManager, ContextLevel, type BudgetStats } from './token-budget.js';
import type { EmbeddingProvider } from '../embeddings/types.js';
import { join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

/**
 * Usage statistics for a prompt template
 */
export interface PromptUsageStats {
  promptId: string;
  usageCount: number;
  successCount: number;
  failureCount: number;
  successRate: number;
  avgTokensInput: number;
  avgTokensOutput: number;
  totalTokens: number;
  lastUsed: Date;
  firstUsed: Date;
}

/**
 * Prompt execution result
 */
export interface PromptExecutionResult {
  promptId: string;
  rendered: string;
  tokensEstimate: number;
  timestamp: Date;
  contextOptimization?: {
    budgetStats: BudgetStats;
    tokensSaved: number;
    percentageSaved: number;
    contextLevel: ContextLevel;
  };
}

/**
 * Evolution metadata for prompt optimization
 */
export interface PromptEvolutionMetadata {
  version: string;
  generationNumber: number;
  parentVersion?: string;
  mutations: string[];
  fitnessScore: number;
  timestamp: Date;
}

/**
 * Enhanced prompt manager with tracking and evolution
 */
export class PromptManager {
  private registry: TemplateRegistry;
  private usageStats: Map<string, PromptUsageStats> = new Map();
  private evolutionMetadata: Map<string, PromptEvolutionMetadata> = new Map();
  private contextAnalyzer?: ContextAnalyzer;
  private budgetManager: TokenBudgetManager;

  constructor(promptsDir?: string, embeddings?: EmbeddingProvider) {
    const dir = promptsDir || join(__dirname, '../../prompts');
    this.registry = new TemplateRegistry({
      templateDir: dir,
      cacheEnabled: true,
      strictValidation: true,
    });

    // Initialize context optimization if embeddings provided
    if (embeddings) {
      this.contextAnalyzer = new ContextAnalyzer(embeddings);
    }

    // Default to STANDARD context level
    this.budgetManager = new TokenBudgetManager(ContextLevel.STANDARD);
  }

  /**
   * Initialize registry by loading all templates
   */
  async initialize(): Promise<void> {
    await this.registry.loadTemplates();
    console.log(`Loaded ${this.registry.listTemplates().length} prompt templates`);
  }

  /**
   * Get and render a prompt template with usage tracking
   */
  render(
    promptId: string,
    context: TemplateContext,
    options?: RenderOptions
  ): PromptExecutionResult {
    const rendered = this.registry.render(promptId, context, options);
    const tokensEstimate = this.estimateTokens(rendered);
    const timestamp = new Date();

    // Track usage
    this.trackUsage(promptId, tokensEstimate);

    return {
      promptId,
      rendered,
      tokensEstimate,
      timestamp,
    };
  }

  /**
   * Render prompt with context optimization (async version with smart filtering)
   */
  async renderOptimized(
    promptId: string,
    context: TemplateContext,
    task: string,
    options?: RenderOptions & { contextLevel?: ContextLevel }
  ): Promise<PromptExecutionResult> {
    if (!this.contextAnalyzer) {
      // Fall back to regular rendering if no embeddings
      return this.render(promptId, context, options);
    }

    // Auto-detect context level if not specified
    const contextLevel = options?.contextLevel ?? TokenBudgetManager.recommendContextLevel(task);
    this.budgetManager.setContextLevel(contextLevel);

    // Embed the task for semantic matching
    const taskEmbedding = await this.contextAnalyzer['embeddings'].embed(task);

    // Filter context by type and relevance
    const optimizedContext = await this.filterContext(context, task, taskEmbedding);

    // Render with optimized context
    const rendered = this.registry.render(promptId, optimizedContext, options);
    const tokensEstimate = this.estimateTokens(rendered);
    const timestamp = new Date();

    // Calculate token savings
    const unoptimizedRendered = this.registry.render(promptId, context, options);
    const unoptimizedTokens = this.estimateTokens(unoptimizedRendered);
    const tokensSaved = unoptimizedTokens - tokensEstimate;
    const percentageSaved = (tokensSaved / unoptimizedTokens) * 100;

    // Track usage
    this.trackUsage(promptId, tokensEstimate);

    return {
      promptId,
      rendered,
      tokensEstimate,
      timestamp,
      contextOptimization: {
        budgetStats: optimizedContext._budgetStats,
        tokensSaved,
        percentageSaved,
        contextLevel,
      },
    };
  }

  /**
   * Filter context based on relevance and token budget
   */
  private async filterContext(
    context: TemplateContext,
    task: string,
    taskEmbedding: number[]
  ): Promise<TemplateContext & { _budgetStats: BudgetStats }> {
    if (!this.contextAnalyzer) {
      return context as any;
    }

    // Categorize context items by type
    const itemsByType = new Map<ContextType, any[]>();

    // Hardware context
    if (context.hardware) {
      itemsByType.set(ContextType.HARDWARE, [context.hardware]);
    }

    // History context
    if (context.history && Array.isArray(context.history)) {
      itemsByType.set(ContextType.HISTORY, context.history);
    }

    // Semantic context (code chunks, documentation, etc.)
    if (context.semanticContext && Array.isArray(context.semanticContext)) {
      itemsByType.set(ContextType.SEMANTIC, context.semanticContext);
    }

    // Model context
    if (context.modelInfo) {
      itemsByType.set(ContextType.MODEL, [context.modelInfo]);
    }

    // Essential context (always included)
    const essential: any[] = [];
    if (context.taskId) essential.push({ taskId: context.taskId });
    if (context.agentId) essential.push({ agentId: context.agentId });
    if (context.userId) essential.push({ userId: context.userId });
    if (essential.length > 0) {
      itemsByType.set(ContextType.ESSENTIAL, essential);
    }

    // Analyze relevance for each type
    const relevanceByType = new Map<ContextType, ContextRelevance[]>();

    for (const [type, items] of itemsByType.entries()) {
      if (type === ContextType.ESSENTIAL) {
        // Essential items always have max relevance
        const essentialRelevance = items.map(item => ({
          item,
          relevanceScore: 1.0,
          reason: 'essential context',
          tokenCost: this.estimateTokens(JSON.stringify(item)),
        }));
        relevanceByType.set(type, essentialRelevance);
      } else {
        // Analyze relevance for non-essential items
        const analyses = await this.contextAnalyzer.analyzeRelevanceBatch(
          items,
          task,
          taskEmbedding
        );
        relevanceByType.set(type, analyses);
      }
    }

    // Apply token budget
    const budgetStats = this.budgetManager.allocate(relevanceByType);

    // Build optimized context
    const optimizedContext: any = {
      ...context,
      _budgetStats: budgetStats,
    };

    // Replace context items with filtered versions
    for (const allocation of budgetStats.allocations) {
      switch (allocation.type) {
        case ContextType.HARDWARE:
          optimizedContext.hardware = allocation.items[0] ?? this.getMinimalHardware(context.hardware);
          break;
        case ContextType.HISTORY:
          optimizedContext.history = allocation.items;
          break;
        case ContextType.SEMANTIC:
          optimizedContext.semanticContext = allocation.items;
          break;
        case ContextType.MODEL:
          optimizedContext.modelInfo = allocation.items[0];
          break;
        case ContextType.ESSENTIAL:
          // Essential items already in base context
          break;
      }
    }

    return optimizedContext;
  }

  /**
   * Get minimal hardware info when full hardware context is excluded
   */
  private getMinimalHardware(hardware: any): any {
    if (!hardware) return { platform: 'unknown' };

    return {
      platform: hardware.platform ?? 'unknown',
    };
  }

  /**
   * Record prompt execution outcome (success/failure)
   */
  recordOutcome(promptId: string, success: boolean, outputTokens?: number): void {
    const stats = this.getOrCreateStats(promptId);

    if (success) {
      stats.successCount++;
    } else {
      stats.failureCount++;
    }

    if (outputTokens !== undefined) {
      // Update running average
      const totalUsage = stats.usageCount;
      stats.avgTokensOutput =
        (stats.avgTokensOutput * (totalUsage - 1) + outputTokens) / totalUsage;
      stats.totalTokens += outputTokens;
    }

    stats.successRate = stats.successCount / stats.usageCount;
    this.usageStats.set(promptId, stats);
  }

  /**
   * Get usage statistics for a prompt
   */
  getStats(promptId: string): PromptUsageStats | undefined {
    return this.usageStats.get(promptId);
  }

  /**
   * Get all usage statistics
   */
  getAllStats(): PromptUsageStats[] {
    return Array.from(this.usageStats.values());
  }

  /**
   * Get top performing prompts by success rate
   */
  getTopPerformers(limit: number = 10): PromptUsageStats[] {
    return Array.from(this.usageStats.values())
      .filter(s => s.usageCount >= 5) // Minimum usage threshold
      .sort((a, b) => b.successRate - a.successRate)
      .slice(0, limit);
  }

  /**
   * Get prompts that need optimization (low success rate)
   */
  getNeedsOptimization(threshold: number = 0.7): PromptUsageStats[] {
    return Array.from(this.usageStats.values())
      .filter(s => s.usageCount >= 5 && s.successRate < threshold)
      .sort((a, b) => a.successRate - b.successRate);
  }

  /**
   * Update prompt template (for evolution)
   */
  async updatePrompt(
    promptId: string,
    newContent: string,
    evolutionData?: Partial<PromptEvolutionMetadata>
  ): Promise<void> {
    // TODO: Implement template updating
    // This will require extending TemplateRegistry to support runtime updates
    // For now, this is a placeholder for evolution integration

    if (evolutionData) {
      const metadata: PromptEvolutionMetadata = {
        version: evolutionData.version || '1.0',
        generationNumber: evolutionData.generationNumber || 1,
        parentVersion: evolutionData.parentVersion,
        mutations: evolutionData.mutations || [],
        fitnessScore: evolutionData.fitnessScore || 0,
        timestamp: new Date(),
      };
      this.evolutionMetadata.set(promptId, metadata);
    }
  }

  /**
   * Get evolution metadata for a prompt
   */
  getEvolutionMetadata(promptId: string): PromptEvolutionMetadata | undefined {
    return this.evolutionMetadata.get(promptId);
  }

  /**
   * List all available prompts
   */
  listPrompts(): string[] {
    return this.registry.listTemplates();
  }

  /**
   * Check if prompt exists
   */
  hasPrompt(promptId: string): boolean {
    return this.registry.has(promptId);
  }

  /**
   * Get prompt metadata
   */
  getMetadata(promptId: string) {
    return this.registry.getMetadata(promptId);
  }

  /**
   * Reload all templates from disk
   */
  async reload(): Promise<void> {
    await this.registry.reload();
    console.log(`Reloaded ${this.registry.listTemplates().length} prompt templates`);
  }

  /**
   * Export usage statistics for analysis
   */
  exportStats(): {
    stats: PromptUsageStats[];
    evolution: Record<string, PromptEvolutionMetadata>;
    summary: {
      totalPrompts: number;
      totalUsage: number;
      avgSuccessRate: number;
      needsOptimization: number;
    };
  } {
    const stats = this.getAllStats();
    const totalUsage = stats.reduce((sum, s) => sum + s.usageCount, 0);
    const avgSuccessRate = stats.length > 0
      ? stats.reduce((sum, s) => sum + s.successRate, 0) / stats.length
      : 0;
    const needsOptimization = this.getNeedsOptimization().length;

    return {
      stats,
      evolution: Object.fromEntries(this.evolutionMetadata.entries()),
      summary: {
        totalPrompts: this.listPrompts().length,
        totalUsage,
        avgSuccessRate,
        needsOptimization,
      },
    };
  }

  /**
   * Set context level for budget allocation
   */
  setContextLevel(level: ContextLevel): void {
    this.budgetManager.setContextLevel(level);
  }

  /**
   * Get current context level
   */
  getContextLevel(): ContextLevel | null {
    return this.budgetManager.getCurrentLevel();
  }

  /**
   * Enable or disable context optimization
   */
  setContextOptimizationEnabled(embeddings?: EmbeddingProvider): void {
    if (embeddings) {
      this.contextAnalyzer = new ContextAnalyzer(embeddings);
    } else {
      this.contextAnalyzer = undefined;
    }
  }

  /**
   * Check if context optimization is enabled
   */
  isContextOptimizationEnabled(): boolean {
    return this.contextAnalyzer !== undefined;
  }

  /**
   * Track prompt usage
   */
  private trackUsage(promptId: string, inputTokens: number): void {
    const stats = this.getOrCreateStats(promptId);

    stats.usageCount++;
    stats.lastUsed = new Date();

    // Update running average for input tokens
    stats.avgTokensInput =
      (stats.avgTokensInput * (stats.usageCount - 1) + inputTokens) / stats.usageCount;
    stats.totalTokens += inputTokens;

    this.usageStats.set(promptId, stats);
  }

  /**
   * Get or create usage statistics for a prompt
   */
  private getOrCreateStats(promptId: string): PromptUsageStats {
    let stats = this.usageStats.get(promptId);

    if (!stats) {
      stats = {
        promptId,
        usageCount: 0,
        successCount: 0,
        failureCount: 0,
        successRate: 1.0,
        avgTokensInput: 0,
        avgTokensOutput: 0,
        totalTokens: 0,
        lastUsed: new Date(),
        firstUsed: new Date(),
      };
      this.usageStats.set(promptId, stats);
    }

    return stats;
  }

  /**
   * Estimate tokens for text (rough approximation)
   */
  private estimateTokens(text: string): number {
    // Simple heuristic: ~4 characters per token for English text
    // This is a rough estimate; actual tokenization varies by model
    return Math.ceil(text.length / 4);
  }
}

/**
 * Global prompt manager singleton
 */
let globalManager: PromptManager | null = null;

/**
 * Get or create global prompt manager
 */
export async function getPromptManager(promptsDir?: string): Promise<PromptManager> {
  if (!globalManager) {
    globalManager = new PromptManager(promptsDir);
    await globalManager.initialize();
  }
  return globalManager;
}

/**
 * Reset global manager (useful for testing)
 */
export function resetPromptManager(): void {
  globalManager = null;
}
