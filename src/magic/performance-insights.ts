/**
 * Performance Insights
 *
 * Generates weekly summaries and performance insights
 */

import { v4 as uuidv4 } from 'uuid';
import type { MagicNotification, PerformanceInsight } from './types.js';

export interface TaskMetrics {
  taskId: string;
  model: string;
  success: boolean;
  duration: number;
  tokensUsed?: number;
  timestamp: Date;
  promptVersion?: number;
}

export class PerformanceInsights {
  private taskMetrics: TaskMetrics[] = [];
  private lastInsightTimestamp: Date | null = null;

  /**
   * Track task completion
   */
  trackTask(metrics: TaskMetrics) {
    this.taskMetrics.push(metrics);

    // Limit history to 1000 tasks
    if (this.taskMetrics.length > 1000) {
      this.taskMetrics = this.taskMetrics.slice(-1000);
    }
  }

  /**
   * Generate weekly summary
   */
  generateWeeklySummary(): MagicNotification {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const weeklyTasks = this.taskMetrics.filter((t) => t.timestamp >= weekAgo);

    const insight = this.calculateInsights(weeklyTasks, 'weekly');

    this.lastInsightTimestamp = new Date();

    return {
      id: uuidv4(),
      type: 'success',
      title: 'Weekly Performance Summary',
      message: `Completed ${insight.tasksCompleted} tasks this week. Top model: ${insight.topModel.name} (${Math.round(insight.topModel.successRate)}% success rate)`,
      timestamp: new Date(),
      duration: 12000,
      icon: '📊',
      actions: [
        {
          label: 'View Full Report',
          handler: async () => {
            console.log('Full weekly report:', insight);
          },
          style: 'primary',
        },
      ],
      metadata: {
        insight,
        category: 'performance',
      },
    };
  }

  /**
   * Generate daily summary
   */
  generateDailySummary(): MagicNotification {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const dailyTasks = this.taskMetrics.filter((t) => t.timestamp >= dayAgo);

    const insight = this.calculateInsights(dailyTasks, 'daily');

    return {
      id: uuidv4(),
      type: 'info',
      title: 'Daily Performance',
      message: `${insight.tasksCompleted} tasks completed today`,
      timestamp: new Date(),
      duration: 8000,
      icon: '📈',
      metadata: {
        insight,
        category: 'performance',
      },
    };
  }

  /**
   * Prompt evolution notification
   */
  promptEvolutionUpdate(evolution: {
    iterations: number;
    improvement: number;
    bestVersion: number;
  }): MagicNotification {
    return {
      id: uuidv4(),
      type: 'magic',
      title: 'Prompts evolved',
      message: `${evolution.improvement}% improvement over ${evolution.iterations} iterations`,
      timestamp: new Date(),
      duration: 7000,
      icon: '🧬',
      actions: [
        {
          label: 'View Changes',
          handler: async () => {
            console.log('Prompt evolution:', evolution);
          },
          style: 'secondary',
        },
      ],
      metadata: {
        evolution,
        category: 'learning',
      },
    };
  }

  /**
   * Cost savings notification
   */
  costSavingsReport(savings: {
    period: 'daily' | 'weekly' | 'monthly';
    localCost: number;
    cloudCost: number;
    tasksProcessed: number;
  }): MagicNotification {
    const saved = savings.cloudCost - savings.localCost;
    const percentage = Math.round((saved / savings.cloudCost) * 100);

    return {
      id: uuidv4(),
      type: 'success',
      title: `Saved $${saved.toFixed(2)} this ${savings.period}`,
      message: `Local inference vs cloud APIs (${percentage}% savings)`,
      timestamp: new Date(),
      duration: 9000,
      icon: '💰',
      actions: [
        {
          label: 'View Breakdown',
          handler: async () => {
            console.log('Cost breakdown:', savings);
          },
          style: 'secondary',
        },
      ],
      metadata: {
        savings,
        category: 'cost',
      },
    };
  }

  /**
   * Optimization tip notification
   */
  optimizationTip(tip: {
    title: string;
    description: string;
    impact: 'low' | 'medium' | 'high';
    estimatedImprovement: string;
  }): MagicNotification {
    const icons = { low: '💡', medium: '⚡', high: '🚀' };

    return {
      id: uuidv4(),
      type: 'info',
      title: tip.title,
      message: tip.description,
      timestamp: new Date(),
      duration: 10000,
      icon: icons[tip.impact],
      actions: [
        {
          label: 'Apply',
          handler: async () => {
            console.log('Applying optimization:', tip);
          },
          style: 'primary',
        },
        {
          label: 'Learn More',
          handler: async () => {
            console.log('Optimization details:', tip);
          },
          style: 'secondary',
        },
      ],
      metadata: {
        tip,
        category: 'optimization',
      },
    };
  }

  /**
   * Calculate insights from task metrics
   */
  private calculateInsights(tasks: TaskMetrics[], period: 'daily' | 'weekly' | 'monthly'): PerformanceInsight {
    const tasksCompleted = tasks.length;
    const successfulTasks = tasks.filter((t) => t.success);

    // Calculate top model
    const modelStats = new Map<
      string,
      { total: number; successful: number; totalTokens: number }
    >();

    for (const task of tasks) {
      const stats = modelStats.get(task.model) || { total: 0, successful: 0, totalTokens: 0 };
      stats.total++;
      if (task.success) stats.successful++;
      if (task.tokensUsed) stats.totalTokens += task.tokensUsed;
      modelStats.set(task.model, stats);
    }

    let topModel = { name: 'none', successRate: 0, usage: 0 };
    for (const [name, stats] of Array.from(modelStats.entries())) {
      const successRate = (stats.successful / stats.total) * 100;
      if (stats.total > topModel.usage || (stats.total === topModel.usage && successRate > topModel.successRate)) {
        topModel = { name, successRate, usage: stats.total };
      }
    }

    // Calculate prompt evolution
    const promptVersions = tasks
      .filter((t) => t.promptVersion !== undefined)
      .map((t) => t.promptVersion!);
    const promptEvolution = promptVersions.length > 1
      ? {
          improvement: Math.round(
            ((promptVersions[promptVersions.length - 1] - promptVersions[0]) /
              promptVersions[0]) *
              100
          ),
          iterations: new Set(promptVersions).size,
        }
      : undefined;

    // Calculate cost savings (rough estimates)
    const totalTokens = tasks.reduce((sum, t) => sum + (t.tokensUsed || 0), 0);
    const localCost = totalTokens * 0.0000001; // Very low cost for local
    const cloudCost = totalTokens * 0.00001; // Typical cloud cost
    const costSavings = cloudCost > 0
      ? {
          amount: Math.round(cloudCost - localCost),
          vsCloud: `vs $${cloudCost.toFixed(2)} cloud`,
        }
      : undefined;

    // Generate optimization tips
    const optimizationTips: string[] = [];

    // Tip: Model selection
    if (modelStats.size > 1) {
      const sortedModels = Array.from(modelStats.entries()).sort(
        (a, b) => (b[1].successful / b[1].total) - (a[1].successful / a[1].total)
      );
      if (sortedModels[0][1].successful / sortedModels[0][1].total > 0.9) {
        optimizationTips.push(
          `${sortedModels[0][0]} has ${Math.round((sortedModels[0][1].successful / sortedModels[0][1].total) * 100)}% success rate - consider using it more`
        );
      }
    }

    // Tip: Quantization
    const avgDuration = tasks.reduce((sum, t) => sum + t.duration, 0) / tasks.length;
    if (avgDuration > 5000) {
      optimizationTips.push('Consider Q4 quantization for 2x speed with minimal quality loss');
    }

    // Tip: Success rate
    const successRate = (successfulTasks.length / tasksCompleted) * 100;
    if (successRate < 70) {
      optimizationTips.push('Low success rate detected - try prompt evolution or skill installation');
    }

    return {
      period,
      tasksCompleted,
      topModel,
      promptEvolution,
      costSavings,
      optimizationTips,
    };
  }

  /**
   * Get stats
   */
  getStats() {
    const last24h = this.taskMetrics.filter(
      (t) => t.timestamp >= new Date(Date.now() - 24 * 60 * 60 * 1000)
    );
    const last7d = this.taskMetrics.filter(
      (t) => t.timestamp >= new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    );

    return {
      totalTasks: this.taskMetrics.length,
      last24h: last24h.length,
      last7d: last7d.length,
      successRate:
        this.taskMetrics.length > 0
          ? (this.taskMetrics.filter((t) => t.success).length / this.taskMetrics.length) * 100
          : 0,
      lastInsight: this.lastInsightTimestamp,
    };
  }
}
