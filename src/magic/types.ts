/**
 * Magic Moments - Type definitions
 *
 * Shared types for the magic notification and automation system
 */

export type MagicNotificationType = 'success' | 'info' | 'warning' | 'magic' | 'error';

export interface MagicNotification {
  id: string;
  type: MagicNotificationType;
  title: string;
  message: string;
  timestamp: Date;
  duration?: number; // ms, undefined = no auto-dismiss
  icon?: string;
  actions?: MagicAction[];
  metadata?: Record<string, any>;
}

export interface MagicAction {
  label: string;
  handler: () => void | Promise<void>;
  style?: 'primary' | 'secondary' | 'danger';
}

export interface OptimizationNotification extends MagicNotification {
  type: 'magic';
  optimization: {
    component: string;
    before: any;
    after: any;
    improvement?: string;
    canUndo?: boolean;
  };
}

export interface SkillSuggestion {
  skillName: string;
  reason: string;
  confidence: number;
  benefits: {
    successRate?: number;
    speedImprovement?: number;
    description: string;
  };
  pattern?: {
    taskType: string;
    frequency: number;
    recentFailures?: number;
  };
}

export interface PerformanceInsight {
  period: 'daily' | 'weekly' | 'monthly';
  tasksCompleted: number;
  topModel: {
    name: string;
    successRate: number;
    usage: number;
  };
  promptEvolution?: {
    improvement: number;
    iterations: number;
  };
  costSavings?: {
    amount: number;
    vsCloud: string;
  };
  optimizationTips?: string[];
}

export interface LearningFeedback {
  category: 'task_completion' | 'constitution_update' | 'skill_activation';
  message: string;
  improvement?: {
    metric: string;
    value: number;
    unit: string;
  };
  context?: Record<string, any>;
}

export interface ErrorRecovery {
  error: Error | string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  autoFixAvailable: boolean;
  suggestion?: string;
  actions?: MagicAction[];
}

export interface MagicConfig {
  enableAutoOptimization?: boolean;
  enableSkillSuggestions?: boolean;
  enablePerformanceInsights?: boolean;
  enableLearningFeedback?: boolean;
  enableErrorRecovery?: boolean;
  notificationDuration?: number;
  maxVisibleNotifications?: number;
}

export interface MagicManagerStats {
  totalNotifications: number;
  byType: Record<MagicNotificationType, number>;
  autoOptimizationsApplied: number;
  skillSuggestionsAccepted: number;
  errorsRecovered: number;
}
