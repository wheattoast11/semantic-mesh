/**
 * Auto-Optimization Notifications
 *
 * Generates delightful notifications when Zero automatically optimizes system components
 */

import { v4 as uuidv4 } from 'uuid';
import type { OptimizationNotification, MagicAction } from './types.js';

export class OptimizerNotifications {
  private optimizationHistory: Array<{
    component: string;
    timestamp: Date;
    before: any;
    after: any;
  }> = [];

  /**
   * Hardware optimization notification
   */
  hardwareOptimized(config: {
    vram: number;
    cpu: string;
    gpu?: string;
    optimizations: string[];
  }): OptimizationNotification {
    const before = { status: 'unoptimized' };
    const after = {
      vram: `${config.vram}GB`,
      optimizations: config.optimizations,
    };

    this.optimizationHistory.push({
      component: 'kernel',
      timestamp: new Date(),
      before,
      after,
    });

    return {
      id: uuidv4(),
      type: 'magic',
      title: 'Zero optimized your kernel',
      message: `Detected ${config.vram}GB VRAM and configured optimal settings`,
      timestamp: new Date(),
      duration: 8000,
      icon: '⚡',
      optimization: {
        component: 'kernel',
        before,
        after,
        improvement: config.optimizations.join(', '),
        canUndo: true,
      },
      actions: [
        {
          label: 'View Details',
          handler: async () => {
            console.log('Hardware optimization details:', config);
          },
          style: 'primary',
        },
        {
          label: 'Undo',
          handler: async () => {
            console.log('Reverting hardware optimization');
          },
          style: 'secondary',
        },
      ],
      metadata: {
        config,
        category: 'hardware',
      },
    };
  }

  /**
   * Model discovery notification
   */
  modelsDiscovered(models: Array<{
    name: string;
    compatibility: number;
    size: string;
  }>): OptimizationNotification {
    const topModels = models
      .sort((a, b) => b.compatibility - a.compatibility)
      .slice(0, 3);

    return {
      id: uuidv4(),
      type: 'magic',
      title: `Found ${models.length} compatible models`,
      message: `${topModels.length} models perfectly matched to your GPU`,
      timestamp: new Date(),
      duration: 7000,
      icon: '🎯',
      optimization: {
        component: 'model-discovery',
        before: { models: 0 },
        after: { models: models.length },
        improvement: `${topModels[0].name} (${Math.round(topModels[0].compatibility * 100)}% match)`,
      },
      actions: [
        {
          label: 'View Models',
          handler: async () => {
            console.log('Available models:', models);
          },
          style: 'primary',
        },
      ],
      metadata: {
        models,
        topModels,
        category: 'discovery',
      },
    };
  }

  /**
   * Model upgrade notification
   */
  modelUpgraded(upgrade: {
    from: string;
    to: string;
    reason: string;
    complexityScore: number;
    keywords?: string[];
  }): OptimizationNotification {
    return {
      id: uuidv4(),
      type: 'magic',
      title: `Upgraded to ${upgrade.to}`,
      message: `Your task is complex - switching to a more capable model`,
      timestamp: new Date(),
      duration: 6000,
      icon: '🚀',
      optimization: {
        component: 'model-routing',
        before: { model: upgrade.from },
        after: { model: upgrade.to },
        improvement: upgrade.reason,
        canUndo: false,
      },
      actions: [
        {
          label: 'Why?',
          handler: async () => {
            console.log('Upgrade reasoning:', {
              complexityScore: upgrade.complexityScore,
              keywords: upgrade.keywords,
              reason: upgrade.reason,
            });
          },
          style: 'secondary',
        },
      ],
      metadata: {
        upgrade,
        category: 'routing',
      },
    };
  }

  /**
   * Quantization optimization notification
   */
  quantizationOptimized(optimization: {
    from: string;
    to: string;
    speedup: number;
    qualityLoss: number;
  }): OptimizationNotification {
    return {
      id: uuidv4(),
      type: 'magic',
      title: 'Quantization optimized',
      message: `${optimization.speedup}x faster with ${optimization.qualityLoss}% quality trade-off`,
      timestamp: new Date(),
      duration: 7000,
      icon: '⚡',
      optimization: {
        component: 'quantization',
        before: { quantization: optimization.from },
        after: { quantization: optimization.to },
        improvement: `${optimization.speedup}x speed increase`,
        canUndo: true,
      },
      actions: [
        {
          label: 'Accept',
          handler: async () => {
            console.log('Quantization accepted');
          },
          style: 'primary',
        },
        {
          label: 'Revert',
          handler: async () => {
            console.log('Reverting quantization');
          },
          style: 'secondary',
        },
      ],
      metadata: {
        optimization,
        category: 'performance',
      },
    };
  }

  /**
   * Context window optimization
   */
  contextOptimized(optimization: {
    originalSize: number;
    optimizedSize: number;
    method: string;
    retainedQuality: number;
  }): OptimizationNotification {
    const reduction = Math.round(
      ((optimization.originalSize - optimization.optimizedSize) / optimization.originalSize) * 100
    );

    return {
      id: uuidv4(),
      type: 'magic',
      title: 'Context optimized',
      message: `Reduced context by ${reduction}% while retaining ${optimization.retainedQuality}% relevance`,
      timestamp: new Date(),
      duration: 6000,
      icon: '🎯',
      optimization: {
        component: 'context',
        before: { size: optimization.originalSize },
        after: { size: optimization.optimizedSize },
        improvement: `${reduction}% reduction, ${optimization.method}`,
      },
      metadata: {
        optimization,
        category: 'context',
      },
    };
  }

  /**
   * Get optimization history
   */
  getHistory(limit = 10) {
    return this.optimizationHistory
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, limit);
  }

  /**
   * Get optimization stats
   */
  getStats() {
    const byComponent = this.optimizationHistory.reduce((acc, opt) => {
      acc[opt.component] = (acc[opt.component] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return {
      total: this.optimizationHistory.length,
      byComponent,
      recent: this.getHistory(5),
    };
  }
}
