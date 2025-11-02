/**
 * Token Budget Manager - Enforce token limits per context type with intelligent truncation
 *
 * Manages token allocation across different context types to optimize prompt size
 * while maintaining essential information.
 */

import { ContextType, type ContextRelevance } from './context-analyzer.js';

/**
 * Token budget configuration
 */
export interface TokenBudgetConfig {
  // Total maximum tokens for entire context
  totalBudget: number;

  // Budget per context type
  budgets: Record<ContextType, number>;

  // Allow budget reallocation if a type uses less than allocated
  allowReallocation: boolean;

  // Priority order for budget allocation
  priorityOrder: ContextType[];
}

/**
 * Token budget allocation result
 */
export interface BudgetAllocation {
  type: ContextType;
  allocated: number;
  used: number;
  remaining: number;
  items: any[];
}

/**
 * Budget usage statistics
 */
export interface BudgetStats {
  totalBudget: number;
  totalUsed: number;
  totalRemaining: number;
  utilizationRate: number;  // 0-1
  allocations: BudgetAllocation[];
}

/**
 * Context level presets
 */
export enum ContextLevel {
  MINIMAL = 0,       // Only essential context
  STANDARD = 1,      // + relevant history
  EXTENDED = 2,      // + semantic context
  COMPREHENSIVE = 3, // All context
}

/**
 * Predefined token budgets by context level
 */
export const CONTEXT_LEVEL_BUDGETS: Record<ContextLevel, TokenBudgetConfig> = {
  [ContextLevel.MINIMAL]: {
    totalBudget: 1000,
    budgets: {
      [ContextType.HARDWARE]: 0,
      [ContextType.HISTORY]: 0,
      [ContextType.SEMANTIC]: 0,
      [ContextType.MODEL]: 0,
      [ContextType.ESSENTIAL]: 1000,
    },
    allowReallocation: false,
    priorityOrder: [ContextType.ESSENTIAL, ContextType.HARDWARE, ContextType.HISTORY, ContextType.SEMANTIC, ContextType.MODEL],
  },
  [ContextLevel.STANDARD]: {
    totalBudget: 2500,
    budgets: {
      [ContextType.HARDWARE]: 50,
      [ContextType.HISTORY]: 500,
      [ContextType.SEMANTIC]: 500,
      [ContextType.MODEL]: 50,
      [ContextType.ESSENTIAL]: 1000,
    },
    allowReallocation: true,
    priorityOrder: [ContextType.ESSENTIAL, ContextType.HISTORY, ContextType.SEMANTIC, ContextType.HARDWARE, ContextType.MODEL],
  },
  [ContextLevel.EXTENDED]: {
    totalBudget: 5000,
    budgets: {
      [ContextType.HARDWARE]: 100,
      [ContextType.HISTORY]: 800,
      [ContextType.SEMANTIC]: 2000,
      [ContextType.MODEL]: 100,
      [ContextType.ESSENTIAL]: 1000,
    },
    allowReallocation: true,
    priorityOrder: [ContextType.ESSENTIAL, ContextType.SEMANTIC, ContextType.HISTORY, ContextType.HARDWARE, ContextType.MODEL],
  },
  [ContextLevel.COMPREHENSIVE]: {
    totalBudget: 8000,
    budgets: {
      [ContextType.HARDWARE]: 200,
      [ContextType.HISTORY]: 1500,
      [ContextType.SEMANTIC]: 3000,
      [ContextType.MODEL]: 300,
      [ContextType.ESSENTIAL]: 1000,
    },
    allowReallocation: true,
    priorityOrder: [ContextType.ESSENTIAL, ContextType.SEMANTIC, ContextType.HISTORY, ContextType.MODEL, ContextType.HARDWARE],
  },
};

/**
 * Token budget manager
 */
export class TokenBudgetManager {
  private config: TokenBudgetConfig;

  constructor(config?: Partial<TokenBudgetConfig> | ContextLevel) {
    if (typeof config === 'number') {
      // Context level preset
      this.config = { ...CONTEXT_LEVEL_BUDGETS[config] };
    } else if (config) {
      // Custom configuration
      this.config = {
        totalBudget: config.totalBudget ?? 5000,
        budgets: config.budgets ?? CONTEXT_LEVEL_BUDGETS[ContextLevel.STANDARD].budgets,
        allowReallocation: config.allowReallocation ?? true,
        priorityOrder: config.priorityOrder ?? CONTEXT_LEVEL_BUDGETS[ContextLevel.STANDARD].priorityOrder,
      };
    } else {
      // Default to STANDARD
      this.config = { ...CONTEXT_LEVEL_BUDGETS[ContextLevel.STANDARD] };
    }
  }

  /**
   * Allocate items within budget constraints
   */
  allocate(
    itemsByType: Map<ContextType, ContextRelevance[]>
  ): BudgetStats {
    const allocations: BudgetAllocation[] = [];
    let totalUsed = 0;

    // First pass: allocate within budgets
    for (const type of this.config.priorityOrder) {
      const items = itemsByType.get(type) || [];
      const budget = this.config.budgets[type];

      const { selected, tokensUsed } = this.selectItemsWithinBudget(items, budget);

      allocations.push({
        type,
        allocated: budget,
        used: tokensUsed,
        remaining: budget - tokensUsed,
        items: selected.map(r => r.item),
      });

      totalUsed += tokensUsed;
    }

    // Second pass: reallocate unused budget if enabled
    if (this.config.allowReallocation) {
      const remaining = this.config.totalBudget - totalUsed;
      if (remaining > 0) {
        totalUsed += this.reallocateUnusedBudget(allocations, itemsByType, remaining);
      }
    }

    return {
      totalBudget: this.config.totalBudget,
      totalUsed,
      totalRemaining: this.config.totalBudget - totalUsed,
      utilizationRate: totalUsed / this.config.totalBudget,
      allocations,
    };
  }

  /**
   * Select items that fit within a token budget
   */
  private selectItemsWithinBudget(
    items: ContextRelevance[],
    budget: number
  ): { selected: ContextRelevance[]; tokensUsed: number } {
    // Sort by relevance (highest first)
    const sorted = [...items].sort((a, b) => b.relevanceScore - a.relevanceScore);

    const selected: ContextRelevance[] = [];
    let tokensUsed = 0;

    for (const item of sorted) {
      if (tokensUsed + item.tokenCost <= budget) {
        selected.push(item);
        tokensUsed += item.tokenCost;
      }
    }

    return { selected, tokensUsed };
  }

  /**
   * Reallocate unused budget to other context types
   */
  private reallocateUnusedBudget(
    allocations: BudgetAllocation[],
    itemsByType: Map<ContextType, ContextRelevance[]>,
    remainingBudget: number
  ): number {
    let additionalTokens = 0;

    // Find types with items that were excluded due to budget constraints
    for (const type of this.config.priorityOrder) {
      if (remainingBudget <= 0) break;

      const allocation = allocations.find(a => a.type === type);
      if (!allocation) continue;

      const allItems = itemsByType.get(type) || [];
      const selectedIds = new Set(allocation.items);
      const excludedItems = allItems.filter(r => !selectedIds.has(r.item));

      if (excludedItems.length === 0) continue;

      // Sort excluded items by relevance
      const sorted = excludedItems.sort((a, b) => b.relevanceScore - a.relevanceScore);

      // Add as many as budget allows
      for (const item of sorted) {
        if (item.tokenCost <= remainingBudget) {
          allocation.items.push(item.item);
          allocation.used += item.tokenCost;
          allocation.remaining -= item.tokenCost;
          remainingBudget -= item.tokenCost;
          additionalTokens += item.tokenCost;
        }
      }
    }

    return additionalTokens;
  }

  /**
   * Recommend context level based on task complexity
   */
  static recommendContextLevel(task: string): ContextLevel {
    const taskLower = task.toLowerCase();
    const wordCount = task.split(/\s+/).length;

    // Simple tasks -> MINIMAL
    if (wordCount <= 10) {
      return ContextLevel.MINIMAL;
    }

    // Complex hardware/performance tasks -> EXTENDED
    const complexKeywords = [
      'optimize', 'performance', 'gpu', 'cuda', 'rocm',
      'benchmark', 'profile', 'memory', 'latency',
    ];

    const hasComplexKeywords = complexKeywords.some(kw => taskLower.includes(kw));
    if (hasComplexKeywords) {
      return ContextLevel.EXTENDED;
    }

    // Multi-step or debugging tasks -> EXTENDED
    const multiStepKeywords = [
      'implement', 'create', 'build', 'design',
      'debug', 'fix', 'error', 'troubleshoot',
    ];

    const hasMultiStepKeywords = multiStepKeywords.some(kw => taskLower.includes(kw));
    if (hasMultiStepKeywords && wordCount > 20) {
      return ContextLevel.EXTENDED;
    }

    // Default to STANDARD
    return ContextLevel.STANDARD;
  }

  /**
   * Calculate token savings compared to comprehensive context
   */
  static calculateSavings(stats: BudgetStats): {
    absoluteSavings: number;
    percentageSavings: number;
  } {
    const comprehensiveBudget = CONTEXT_LEVEL_BUDGETS[ContextLevel.COMPREHENSIVE].totalBudget;
    const absoluteSavings = comprehensiveBudget - stats.totalUsed;
    const percentageSavings = (absoluteSavings / comprehensiveBudget) * 100;

    return {
      absoluteSavings,
      percentageSavings,
    };
  }

  /**
   * Update budget configuration
   */
  updateConfig(config: Partial<TokenBudgetConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Get current configuration
   */
  getConfig(): TokenBudgetConfig {
    return { ...this.config };
  }

  /**
   * Set context level
   */
  setContextLevel(level: ContextLevel): void {
    this.config = { ...CONTEXT_LEVEL_BUDGETS[level] };
  }

  /**
   * Get current context level (if using preset)
   */
  getCurrentLevel(): ContextLevel | null {
    for (const [level, preset] of Object.entries(CONTEXT_LEVEL_BUDGETS)) {
      if (preset.totalBudget === this.config.totalBudget) {
        return parseInt(level) as ContextLevel;
      }
    }
    return null;
  }
}
