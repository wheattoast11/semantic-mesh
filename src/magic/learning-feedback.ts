/**
 * Learning Feedback
 *
 * Provides feedback on system learning and improvements
 */

import { v4 as uuidv4 } from 'uuid';
import type { MagicNotification, LearningFeedback } from './types.js';

export class LearningFeedbackManager {
  private learningEvents: LearningFeedback[] = [];

  /**
   * Task completion learning feedback
   */
  taskCompletionLearned(task: {
    taskType: string;
    improvement: string;
    metric?: { name: string; value: number; unit: string };
  }): MagicNotification {
    const feedback: LearningFeedback = {
      category: 'task_completion',
      message: `Zero learned from this ${task.taskType} task`,
      improvement: task.metric
        ? {
            metric: task.metric.name,
            value: task.metric.value,
            unit: task.metric.unit,
          }
        : undefined,
      context: { taskType: task.taskType, improvement: task.improvement },
    };

    this.learningEvents.push(feedback);

    return {
      id: uuidv4(),
      type: 'success',
      title: 'Zero learned from this',
      message: task.improvement,
      timestamp: new Date(),
      duration: 6000,
      icon: '🧠',
      metadata: {
        feedback,
        category: 'learning',
      },
    };
  }

  /**
   * Constitution update feedback
   */
  constitutionEvolved(update: {
    capability: string;
    improvement: string;
    confidence: number;
  }): MagicNotification {
    const feedback: LearningFeedback = {
      category: 'constitution_update',
      message: `Agent constitution evolved - better at ${update.capability}`,
      context: update,
    };

    this.learningEvents.push(feedback);

    return {
      id: uuidv4(),
      type: 'magic',
      title: 'Constitution evolved',
      message: `Now ${update.improvement} at ${update.capability}`,
      timestamp: new Date(),
      duration: 7000,
      icon: '🧬',
      actions: [
        {
          label: 'View Changes',
          handler: async () => {
            console.log('Constitution update:', update);
          },
          style: 'secondary',
        },
      ],
      metadata: {
        feedback,
        category: 'learning',
      },
    };
  }

  /**
   * Skill activation feedback
   */
  skillActivated(activation: {
    skillName: string;
    taskType: string;
    successRateIncrease: number;
  }): MagicNotification {
    const feedback: LearningFeedback = {
      category: 'skill_activation',
      message: `Skill ${activation.skillName} increased success rate`,
      improvement: {
        metric: 'success_rate',
        value: activation.successRateIncrease,
        unit: '%',
      },
      context: activation,
    };

    this.learningEvents.push(feedback);

    return {
      id: uuidv4(),
      type: 'success',
      title: `${activation.skillName} activated`,
      message: `Increased success rate by ${activation.successRateIncrease}%`,
      timestamp: new Date(),
      duration: 7000,
      icon: '⚡',
      metadata: {
        feedback,
        category: 'learning',
      },
    };
  }

  /**
   * Pattern recognition feedback
   */
  patternRecognized(pattern: {
    type: string;
    description: string;
    confidence: number;
    actions: string[];
  }): MagicNotification {
    const feedback: LearningFeedback = {
      category: 'task_completion',
      message: `Recognized pattern: ${pattern.type}`,
      context: pattern,
    };

    this.learningEvents.push(feedback);

    return {
      id: uuidv4(),
      type: 'info',
      title: 'Pattern recognized',
      message: pattern.description,
      timestamp: new Date(),
      duration: 8000,
      icon: '🔍',
      actions: pattern.actions.map((action) => ({
        label: action,
        handler: async () => {
          console.log(`Executing pattern action: ${action}`);
        },
        style: 'secondary' as const,
      })),
      metadata: {
        feedback,
        category: 'learning',
      },
    };
  }

  /**
   * Model performance learning
   */
  modelPerformanceLearned(learning: {
    model: string;
    taskType: string;
    performance: number;
    recommendation: string;
  }): MagicNotification {
    const feedback: LearningFeedback = {
      category: 'task_completion',
      message: `Learned ${learning.model} performance for ${learning.taskType}`,
      improvement: {
        metric: 'performance',
        value: learning.performance,
        unit: '%',
      },
      context: learning,
    };

    this.learningEvents.push(feedback);

    return {
      id: uuidv4(),
      type: 'info',
      title: 'Model performance tracked',
      message: learning.recommendation,
      timestamp: new Date(),
      duration: 6000,
      icon: '📊',
      metadata: {
        feedback,
        category: 'learning',
      },
    };
  }

  /**
   * Get learning stats
   */
  getStats() {
    const byCategory = this.learningEvents.reduce((acc, event) => {
      acc[event.category] = (acc[event.category] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return {
      totalEvents: this.learningEvents.length,
      byCategory,
      recentEvents: this.learningEvents.slice(-10),
    };
  }

  /**
   * Get recent learning events
   */
  getRecentLearning(limit = 5): LearningFeedback[] {
    return this.learningEvents.slice(-limit);
  }
}
