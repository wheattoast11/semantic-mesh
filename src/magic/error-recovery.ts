/**
 * Error Recovery
 *
 * Graceful degradation and auto-fix suggestions
 */

import { v4 as uuidv4 } from 'uuid';
import type { MagicNotification, ErrorRecovery, MagicAction } from './types.js';

export interface RecoveryAction {
  name: string;
  description: string;
  autoApply: boolean;
  handler: () => Promise<void>;
}

export class ErrorRecoveryManager {
  private recoveryAttempts: Map<string, number> = new Map();
  private successfulRecoveries: number = 0;
  private failedRecoveries: number = 0;

  /**
   * Handle model unavailability
   */
  modelUnavailable(error: {
    model: string;
    fallbackModel?: string;
    reason: string;
  }): MagicNotification {
    const errorKey = `model_${error.model}`;
    const attempts = (this.recoveryAttempts.get(errorKey) || 0) + 1;
    this.recoveryAttempts.set(errorKey, attempts);

    const actions: MagicAction[] = [];

    if (error.fallbackModel) {
      actions.push({
        label: `Use ${error.fallbackModel}`,
        handler: async () => {
          console.log(`Switching to fallback model: ${error.fallbackModel}`);
          this.successfulRecoveries++;
        },
        style: 'primary',
      });
    }

    actions.push({
      label: 'Retry',
      handler: async () => {
        console.log(`Retrying model: ${error.model}`);
      },
      style: 'secondary',
    });

    return {
      id: uuidv4(),
      type: 'warning',
      title: 'Model unavailable',
      message: error.fallbackModel
        ? `${error.model} unavailable. Trying ${error.fallbackModel}...`
        : `${error.model} is not responding`,
      timestamp: new Date(),
      duration: 8000,
      icon: '⚠️',
      actions,
      metadata: {
        error,
        errorRecovery: {
          error: error.reason,
          severity: 'medium' as const,
          autoFixAvailable: !!error.fallbackModel,
          suggestion: error.fallbackModel
            ? `Switch to ${error.fallbackModel}`
            : 'Check model service',
        },
        category: 'recovery',
      },
    };
  }

  /**
   * Handle LMStudio connection failure
   */
  lmStudioNotResponding(): MagicNotification {
    const errorKey = 'lmstudio_connection';
    const attempts = (this.recoveryAttempts.get(errorKey) || 0) + 1;
    this.recoveryAttempts.set(errorKey, attempts);

    return {
      id: uuidv4(),
      type: 'error',
      title: 'LMStudio not responding',
      message: 'Cannot connect to LMStudio server',
      timestamp: new Date(),
      duration: 0, // Don't auto-dismiss errors
      icon: '❌',
      actions: [
        {
          label: 'Start LMStudio',
          handler: async () => {
            console.log('Attempting to start LMStudio...');
            this.successfulRecoveries++;
          },
          style: 'primary',
        },
        {
          label: 'Use Cloud',
          handler: async () => {
            console.log('Switching to cloud models...');
            this.successfulRecoveries++;
          },
          style: 'secondary',
        },
      ],
      metadata: {
        errorRecovery: {
          error: 'LMStudio connection failed',
          severity: 'high' as const,
          autoFixAvailable: true,
          suggestion: 'Start LMStudio or use cloud models',
        },
        category: 'recovery',
      },
    };
  }

  /**
   * Handle VRAM full error
   */
  vramFull(usage: {
    current: number;
    max: number;
    model: string;
    smallerModel?: string;
  }): MagicNotification {
    const errorKey = 'vram_full';
    const attempts = (this.recoveryAttempts.get(errorKey) || 0) + 1;
    this.recoveryAttempts.set(errorKey, attempts);

    const actions: MagicAction[] = [];

    if (usage.smallerModel) {
      actions.push({
        label: `Use ${usage.smallerModel}`,
        handler: async () => {
          console.log(`Switching to smaller model: ${usage.smallerModel}`);
          this.successfulRecoveries++;
        },
        style: 'primary',
      });
    }

    actions.push({
      label: 'Restart',
      handler: async () => {
        console.log('Restarting model with cleared VRAM...');
        this.successfulRecoveries++;
      },
      style: 'secondary',
    });

    return {
      id: uuidv4(),
      type: 'error',
      title: 'VRAM full',
      message: `${usage.current}GB / ${usage.max}GB used. ${usage.model} won't fit.`,
      timestamp: new Date(),
      duration: 0,
      icon: '💾',
      actions,
      metadata: {
        errorRecovery: {
          error: `VRAM full: ${usage.current}GB / ${usage.max}GB`,
          severity: 'high' as const,
          autoFixAvailable: !!usage.smallerModel,
          suggestion: usage.smallerModel
            ? `Switch to ${usage.smallerModel} or restart`
            : 'Restart to clear VRAM',
        },
        category: 'recovery',
      },
    };
  }

  /**
   * Handle context window exceeded
   */
  contextWindowExceeded(context: {
    currentTokens: number;
    maxTokens: number;
    model: string;
  }): MagicNotification {
    const errorKey = 'context_exceeded';
    const attempts = (this.recoveryAttempts.get(errorKey) || 0) + 1;
    this.recoveryAttempts.set(errorKey, attempts);

    return {
      id: uuidv4(),
      type: 'warning',
      title: 'Context too large',
      message: `${context.currentTokens} tokens exceeds ${context.model} limit (${context.maxTokens})`,
      timestamp: new Date(),
      duration: 8000,
      icon: '📝',
      actions: [
        {
          label: 'Auto-compress',
          handler: async () => {
            console.log('Compressing context automatically...');
            this.successfulRecoveries++;
          },
          style: 'primary',
        },
        {
          label: 'Manual trim',
          handler: async () => {
            console.log('Opening context editor...');
          },
          style: 'secondary',
        },
      ],
      metadata: {
        errorRecovery: {
          error: `Context window exceeded: ${context.currentTokens} > ${context.maxTokens}`,
          severity: 'medium' as const,
          autoFixAvailable: true,
          suggestion: 'Auto-compress context or manually trim',
        },
        category: 'recovery',
      },
    };
  }

  /**
   * Handle task timeout
   */
  taskTimeout(task: {
    taskId: string;
    elapsed: number;
    timeout: number;
  }): MagicNotification {
    const errorKey = `timeout_${task.taskId}`;
    const attempts = (this.recoveryAttempts.get(errorKey) || 0) + 1;
    this.recoveryAttempts.set(errorKey, attempts);

    return {
      id: uuidv4(),
      type: 'warning',
      title: 'Task timeout',
      message: `Task exceeded ${task.timeout}s limit (${task.elapsed}s elapsed)`,
      timestamp: new Date(),
      duration: 10000,
      icon: '⏱️',
      actions: [
        {
          label: 'Extend timeout',
          handler: async () => {
            console.log('Extending task timeout...');
            this.successfulRecoveries++;
          },
          style: 'primary',
        },
        {
          label: 'Cancel',
          handler: async () => {
            console.log('Canceling timed out task...');
            this.failedRecoveries++;
          },
          style: 'danger',
        },
      ],
      metadata: {
        errorRecovery: {
          error: `Task timeout: ${task.elapsed}s > ${task.timeout}s`,
          severity: 'medium' as const,
          autoFixAvailable: true,
          suggestion: 'Extend timeout or cancel task',
        },
        category: 'recovery',
      },
    };
  }

  /**
   * Handle generic error with recovery
   */
  genericError(error: {
    message: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    recoveryActions?: RecoveryAction[];
  }): MagicNotification {
    const errorKey = `generic_${error.message.substring(0, 20)}`;
    const attempts = (this.recoveryAttempts.get(errorKey) || 0) + 1;
    this.recoveryAttempts.set(errorKey, attempts);

    const notificationType =
      error.severity === 'critical' || error.severity === 'high' ? 'error' : 'warning';

    const actions: MagicAction[] =
      error.recoveryActions?.map((action) => ({
        label: action.name,
        handler: async () => {
          try {
            await action.handler();
            if (action.autoApply) {
              this.successfulRecoveries++;
            }
          } catch (err) {
            this.failedRecoveries++;
            console.error('Recovery action failed:', err);
          }
        },
        style: action.autoApply ? ('primary' as const) : ('secondary' as const),
      })) || [];

    return {
      id: uuidv4(),
      type: notificationType,
      title: 'Error occurred',
      message: error.message,
      timestamp: new Date(),
      duration: error.severity === 'low' ? 6000 : 0,
      icon: error.severity === 'critical' ? '🚨' : '⚠️',
      actions,
      metadata: {
        errorRecovery: {
          error: error.message,
          severity: error.severity,
          autoFixAvailable: !!error.recoveryActions?.some((a) => a.autoApply),
          suggestion: error.recoveryActions?.[0]?.description,
        },
        category: 'recovery',
      },
    };
  }

  /**
   * Get recovery stats
   */
  getStats() {
    const totalAttempts = Array.from(this.recoveryAttempts.values()).reduce(
      (sum, count) => sum + count,
      0
    );

    return {
      totalAttempts,
      successfulRecoveries: this.successfulRecoveries,
      failedRecoveries: this.failedRecoveries,
      successRate:
        totalAttempts > 0
          ? Math.round((this.successfulRecoveries / totalAttempts) * 100)
          : 0,
      errorsByType: Object.fromEntries(this.recoveryAttempts),
    };
  }

  /**
   * Reset recovery attempts for an error
   */
  resetAttempts(errorKey: string) {
    this.recoveryAttempts.delete(errorKey);
  }

  /**
   * Clear all recovery history
   */
  clearHistory() {
    this.recoveryAttempts.clear();
    this.successfulRecoveries = 0;
    this.failedRecoveries = 0;
  }
}
