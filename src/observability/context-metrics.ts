/**
 * Context Optimization Metrics - Track token savings and relevance effectiveness
 *
 * Provides metrics for monitoring context optimization performance:
 * - Token savings across prompts
 * - Relevance score distributions
 * - Success rate impact analysis
 * - Budget utilization tracking
 */

import type { BudgetStats, ContextLevel } from '../prompts/token-budget.js';
import { ContextType } from '../prompts/context-analyzer.js';

/**
 * Optimization event for tracking
 */
export interface OptimizationEvent {
  promptId: string;
  timestamp: Date;
  contextLevel: ContextLevel;
  tokensBefore: number;
  tokensAfter: number;
  tokensSaved: number;
  percentageSaved: number;
  budgetStats: BudgetStats;
  success?: boolean;
}

/**
 * Aggregated optimization metrics
 */
export interface OptimizationMetrics {
  totalEvents: number;
  totalTokensSaved: number;
  avgTokensSaved: number;
  avgPercentageSaved: number;
  avgBudgetUtilization: number;
  successRate?: number;
  byContextLevel: Record<ContextLevel, LevelMetrics>;
  byContextType: Record<ContextType, TypeMetrics>;
  recentEvents: OptimizationEvent[];
}

/**
 * Metrics by context level
 */
export interface LevelMetrics {
  count: number;
  avgTokensSaved: number;
  avgPercentageSaved: number;
  avgUtilization: number;
  successRate?: number;
}

/**
 * Metrics by context type
 */
export interface TypeMetrics {
  includedCount: number;
  excludedCount: number;
  avgTokensUsed: number;
  avgRelevanceScore: number;
}

/**
 * Relevance analysis result
 */
export interface RelevanceAnalysis {
  avgRelevanceScore: number;
  includedItemsCount: number;
  excludedItemsCount: number;
  relevanceDistribution: {
    high: number;    // >0.8
    medium: number;  // 0.6-0.8
    low: number;     // <0.6
  };
}

/**
 * Context optimization metrics tracker
 */
export class ContextMetricsTracker {
  private events: OptimizationEvent[] = [];
  private maxEvents: number;

  constructor(maxEvents: number = 1000) {
    this.maxEvents = maxEvents;
  }

  /**
   * Record an optimization event
   */
  recordEvent(event: OptimizationEvent): void {
    this.events.push(event);

    // Limit stored events to prevent memory bloat
    if (this.events.length > this.maxEvents) {
      this.events.shift();
    }
  }

  /**
   * Get aggregated metrics
   */
  getMetrics(): OptimizationMetrics {
    if (this.events.length === 0) {
      return this.getEmptyMetrics();
    }

    const totalTokensSaved = this.events.reduce((sum, e) => sum + e.tokensSaved, 0);
    const avgTokensSaved = totalTokensSaved / this.events.length;

    const totalPercentageSaved = this.events.reduce((sum, e) => sum + e.percentageSaved, 0);
    const avgPercentageSaved = totalPercentageSaved / this.events.length;

    const totalUtilization = this.events.reduce((sum, e) => sum + e.budgetStats.utilizationRate, 0);
    const avgBudgetUtilization = totalUtilization / this.events.length;

    // Calculate success rate if outcomes recorded
    const eventsWithOutcome = this.events.filter(e => e.success !== undefined);
    const successRate = eventsWithOutcome.length > 0
      ? eventsWithOutcome.filter(e => e.success).length / eventsWithOutcome.length
      : undefined;

    // Metrics by context level
    const byContextLevel = this.calculateLevelMetrics();

    // Metrics by context type
    const byContextType = this.calculateTypeMetrics();

    return {
      totalEvents: this.events.length,
      totalTokensSaved,
      avgTokensSaved,
      avgPercentageSaved,
      avgBudgetUtilization,
      successRate,
      byContextLevel,
      byContextType,
      recentEvents: this.events.slice(-10), // Last 10 events
    };
  }

  /**
   * Calculate metrics by context level
   */
  private calculateLevelMetrics(): Record<ContextLevel, LevelMetrics> {
    const metrics: Partial<Record<ContextLevel, LevelMetrics>> = {};

    for (const level of [0, 1, 2, 3]) {
      const levelEvents = this.events.filter(e => e.contextLevel === level);

      if (levelEvents.length === 0) {
        continue;
      }

      const avgTokensSaved = levelEvents.reduce((sum, e) => sum + e.tokensSaved, 0) / levelEvents.length;
      const avgPercentageSaved = levelEvents.reduce((sum, e) => sum + e.percentageSaved, 0) / levelEvents.length;
      const avgUtilization = levelEvents.reduce((sum, e) => sum + e.budgetStats.utilizationRate, 0) / levelEvents.length;

      const eventsWithOutcome = levelEvents.filter(e => e.success !== undefined);
      const successRate = eventsWithOutcome.length > 0
        ? eventsWithOutcome.filter(e => e.success).length / eventsWithOutcome.length
        : undefined;

      metrics[level as ContextLevel] = {
        count: levelEvents.length,
        avgTokensSaved,
        avgPercentageSaved,
        avgUtilization,
        successRate,
      };
    }

    return metrics as Record<ContextLevel, LevelMetrics>;
  }

  /**
   * Calculate metrics by context type
   */
  private calculateTypeMetrics(): Record<ContextType, TypeMetrics> {
    const typeMetrics: Partial<Record<ContextType, TypeMetrics>> = {};
    const types: ContextType[] = [
      ContextType.HARDWARE,
      ContextType.HISTORY,
      ContextType.SEMANTIC,
      ContextType.MODEL,
      ContextType.ESSENTIAL,
    ];

    for (const type of types) {
      let includedCount = 0;
      let excludedCount = 0;
      let totalTokensUsed = 0;

      for (const event of this.events) {
        const allocation = event.budgetStats.allocations.find(a => a.type === type);
        if (!allocation) continue;

        if (allocation.used > 0) {
          includedCount++;
          totalTokensUsed += allocation.used;
        } else {
          excludedCount++;
        }
      }

      const totalCount = includedCount + excludedCount;
      if (totalCount === 0) continue;

      typeMetrics[type] = {
        includedCount,
        excludedCount,
        avgTokensUsed: includedCount > 0 ? totalTokensUsed / includedCount : 0,
        avgRelevanceScore: 0, // Would need to track this separately
      };
    }

    return typeMetrics as Record<ContextType, TypeMetrics>;
  }

  /**
   * Get empty metrics structure
   */
  private getEmptyMetrics(): OptimizationMetrics {
    return {
      totalEvents: 0,
      totalTokensSaved: 0,
      avgTokensSaved: 0,
      avgPercentageSaved: 0,
      avgBudgetUtilization: 0,
      byContextLevel: {} as Record<ContextLevel, LevelMetrics>,
      byContextType: {} as Record<ContextType, TypeMetrics>,
      recentEvents: [],
    };
  }

  /**
   * Clear all recorded events
   */
  clear(): void {
    this.events = [];
  }

  /**
   * Get all events
   */
  getAllEvents(): OptimizationEvent[] {
    return [...this.events];
  }

  /**
   * Get events by prompt ID
   */
  getEventsByPrompt(promptId: string): OptimizationEvent[] {
    return this.events.filter(e => e.promptId === promptId);
  }

  /**
   * Get events by context level
   */
  getEventsByLevel(level: ContextLevel): OptimizationEvent[] {
    return this.events.filter(e => e.contextLevel === level);
  }

  /**
   * Get events by success outcome
   */
  getEventsBySuccess(success: boolean): OptimizationEvent[] {
    return this.events.filter(e => e.success === success);
  }

  /**
   * Calculate savings over time window
   */
  getSavingsInTimeWindow(startTime: Date, endTime: Date): {
    tokensSaved: number;
    percentageSaved: number;
    eventCount: number;
  } {
    const windowEvents = this.events.filter(
      e => e.timestamp >= startTime && e.timestamp <= endTime
    );

    if (windowEvents.length === 0) {
      return { tokensSaved: 0, percentageSaved: 0, eventCount: 0 };
    }

    const tokensSaved = windowEvents.reduce((sum, e) => sum + e.tokensSaved, 0);
    const percentageSaved = windowEvents.reduce((sum, e) => sum + e.percentageSaved, 0) / windowEvents.length;

    return {
      tokensSaved,
      percentageSaved,
      eventCount: windowEvents.length,
    };
  }

  /**
   * Export metrics as JSON
   */
  exportMetrics(): string {
    const metrics = this.getMetrics();
    return JSON.stringify(metrics, null, 2);
  }

  /**
   * Generate summary report
   */
  generateReport(): string {
    const metrics = this.getMetrics();

    if (metrics.totalEvents === 0) {
      return 'No optimization events recorded yet.';
    }

    const lines = [
      '=== Context Optimization Report ===',
      '',
      `Total Events: ${metrics.totalEvents}`,
      `Total Tokens Saved: ${metrics.totalTokensSaved.toLocaleString()}`,
      `Avg Tokens Saved: ${Math.round(metrics.avgTokensSaved).toLocaleString()}`,
      `Avg Percentage Saved: ${metrics.avgPercentageSaved.toFixed(1)}%`,
      `Avg Budget Utilization: ${(metrics.avgBudgetUtilization * 100).toFixed(1)}%`,
    ];

    if (metrics.successRate !== undefined) {
      lines.push(`Success Rate: ${(metrics.successRate * 100).toFixed(1)}%`);
    }

    lines.push('');
    lines.push('By Context Level:');

    for (const [level, levelMetrics] of Object.entries(metrics.byContextLevel)) {
      const levelName = ['MINIMAL', 'STANDARD', 'EXTENDED', 'COMPREHENSIVE'][parseInt(level)];
      lines.push(`  ${levelName}:`);
      lines.push(`    Count: ${levelMetrics.count}`);
      lines.push(`    Avg Saved: ${Math.round(levelMetrics.avgTokensSaved)} tokens (${levelMetrics.avgPercentageSaved.toFixed(1)}%)`);
      lines.push(`    Utilization: ${(levelMetrics.avgUtilization * 100).toFixed(1)}%`);
      if (levelMetrics.successRate !== undefined) {
        lines.push(`    Success Rate: ${(levelMetrics.successRate * 100).toFixed(1)}%`);
      }
    }

    lines.push('');
    lines.push('By Context Type:');

    for (const [type, typeMetrics] of Object.entries(metrics.byContextType)) {
      lines.push(`  ${type}:`);
      lines.push(`    Included: ${typeMetrics.includedCount}, Excluded: ${typeMetrics.excludedCount}`);
      lines.push(`    Avg Tokens: ${Math.round(typeMetrics.avgTokensUsed)}`);
    }

    return lines.join('\n');
  }
}

/**
 * Global metrics tracker singleton
 */
let globalTracker: ContextMetricsTracker | null = null;

/**
 * Get or create global metrics tracker
 */
export function getContextMetricsTracker(): ContextMetricsTracker {
  if (!globalTracker) {
    globalTracker = new ContextMetricsTracker();
  }
  return globalTracker;
}

/**
 * Reset global tracker (useful for testing)
 */
export function resetContextMetricsTracker(): void {
  globalTracker = null;
}
