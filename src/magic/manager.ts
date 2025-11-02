/**
 * MagicManager - Centralized magic moments orchestration
 *
 * Coordinates all magic features and notification delivery
 */

import { EventEmitter } from 'events';
import { OptimizerNotifications } from './optimizer-notifications.js';
import { SkillSuggestions } from './skill-suggestions.js';
import { PerformanceInsights, TaskMetrics } from './performance-insights.js';
import { LearningFeedbackManager } from './learning-feedback.js';
import { ErrorRecoveryManager } from './error-recovery.js';
import type {
  MagicNotification,
  MagicConfig,
  MagicManagerStats,
  MagicNotificationType,
} from './types.js';

/**
 * MagicManager orchestrates all magic moments in Zero
 */
export class MagicManager extends EventEmitter {
  private config: Required<MagicConfig>;
  private notifications: MagicNotification[] = [];
  private notificationCounts: Record<MagicNotificationType, number> = {
    success: 0,
    info: 0,
    warning: 0,
    magic: 0,
    error: 0,
  };

  // Sub-managers
  public optimizer: OptimizerNotifications;
  public skills: SkillSuggestions;
  public insights: PerformanceInsights;
  public learning: LearningFeedbackManager;
  public recovery: ErrorRecoveryManager;

  // Periodic tasks
  private weeklyInsightTimer?: NodeJS.Timeout;
  private dailyInsightTimer?: NodeJS.Timeout;

  constructor(config: MagicConfig = {}) {
    super();

    this.config = {
      enableAutoOptimization: config.enableAutoOptimization ?? true,
      enableSkillSuggestions: config.enableSkillSuggestions ?? true,
      enablePerformanceInsights: config.enablePerformanceInsights ?? true,
      enableLearningFeedback: config.enableLearningFeedback ?? true,
      enableErrorRecovery: config.enableErrorRecovery ?? true,
      notificationDuration: config.notificationDuration ?? 7000,
      maxVisibleNotifications: config.maxVisibleNotifications ?? 3,
    };

    // Initialize sub-managers
    this.optimizer = new OptimizerNotifications();
    this.skills = new SkillSuggestions();
    this.insights = new PerformanceInsights();
    this.learning = new LearningFeedbackManager();
    this.recovery = new ErrorRecoveryManager();
  }

  /**
   * Initialize periodic tasks
   */
  initialize() {
    // Weekly insights every 7 days
    if (this.config.enablePerformanceInsights) {
      this.weeklyInsightTimer = setInterval(() => {
        this.notify(this.insights.generateWeeklySummary());
      }, 7 * 24 * 60 * 60 * 1000);

      // Daily insights every 24 hours
      this.dailyInsightTimer = setInterval(() => {
        this.notify(this.insights.generateDailySummary());
      }, 24 * 60 * 60 * 1000);
    }

    console.log('[MagicManager] Initialized with config:', this.config);
  }

  /**
   * Shutdown and cleanup
   */
  shutdown() {
    if (this.weeklyInsightTimer) {
      clearInterval(this.weeklyInsightTimer);
    }
    if (this.dailyInsightTimer) {
      clearInterval(this.dailyInsightTimer);
    }
    this.removeAllListeners();
    console.log('[MagicManager] Shutdown complete');
  }

  /**
   * Send notification to UI
   */
  private notify(notification: MagicNotification) {
    // Track notification
    this.notifications.push(notification);
    this.notificationCounts[notification.type]++;

    // Limit history
    if (this.notifications.length > 100) {
      this.notifications = this.notifications.slice(-100);
    }

    // Emit to listeners (UI, etc.)
    this.emit('notification', notification);

    console.log(
      `[MagicManager] ${notification.type.toUpperCase()}: ${notification.title} - ${notification.message}`
    );
  }

  // ============================================================================
  // Hardware Optimization
  // ============================================================================

  /**
   * Notify about hardware optimization
   */
  notifyHardwareOptimized(config: {
    vram: number;
    cpu: string;
    gpu?: string;
    optimizations: string[];
  }) {
    if (!this.config.enableAutoOptimization) return;
    this.notify(this.optimizer.hardwareOptimized(config));
  }

  /**
   * Notify about model discovery
   */
  notifyModelsDiscovered(
    models: Array<{ name: string; compatibility: number; size: string }>
  ) {
    if (!this.config.enableAutoOptimization) return;
    this.notify(this.optimizer.modelsDiscovered(models));
  }

  /**
   * Notify about model upgrade
   */
  notifyModelUpgraded(upgrade: {
    from: string;
    to: string;
    reason: string;
    complexityScore: number;
    keywords?: string[];
  }) {
    if (!this.config.enableAutoOptimization) return;
    this.notify(this.optimizer.modelUpgraded(upgrade));
  }

  /**
   * Notify about quantization optimization
   */
  notifyQuantizationOptimized(optimization: {
    from: string;
    to: string;
    speedup: number;
    qualityLoss: number;
  }) {
    if (!this.config.enableAutoOptimization) return;
    this.notify(this.optimizer.quantizationOptimized(optimization));
  }

  /**
   * Notify about context optimization
   */
  notifyContextOptimized(optimization: {
    originalSize: number;
    optimizedSize: number;
    method: string;
    retainedQuality: number;
  }) {
    if (!this.config.enableAutoOptimization) return;
    this.notify(this.optimizer.contextOptimized(optimization));
  }

  // ============================================================================
  // Skill Suggestions
  // ============================================================================

  /**
   * Track task for skill suggestions
   */
  trackTask(taskDescription: string, success: boolean) {
    if (!this.config.enableSkillSuggestions) return;

    this.skills.trackTask(taskDescription, success);

    // Check for suggestions every 5 tasks
    if (this.skills.getStats().totalPatterns % 5 === 0) {
      const suggestions = this.skills.analyzePatternsAndSuggest();
      suggestions.forEach((s) => this.notify(s));
    }
  }

  /**
   * Suggest skill for failed task
   */
  suggestSkillForFailure(taskDescription: string, failureCount: number) {
    if (!this.config.enableSkillSuggestions) return;

    const suggestion = this.skills.suggestForFailure(taskDescription, failureCount);
    if (suggestion) {
      this.notify(suggestion);
    }
  }

  /**
   * Suggest skill by semantic match
   */
  suggestSkillBySemantic(taskDescription: string) {
    if (!this.config.enableSkillSuggestions) return;

    const suggestion = this.skills.suggestBySemantic(taskDescription);
    if (suggestion) {
      this.notify(suggestion);
    }
  }

  // ============================================================================
  // Performance Insights
  // ============================================================================

  /**
   * Track task metrics
   */
  trackTaskMetrics(metrics: TaskMetrics) {
    if (!this.config.enablePerformanceInsights) return;
    this.insights.trackTask(metrics);
  }

  /**
   * Notify about prompt evolution
   */
  notifyPromptEvolution(evolution: {
    iterations: number;
    improvement: number;
    bestVersion: number;
  }) {
    if (!this.config.enablePerformanceInsights) return;
    this.notify(this.insights.promptEvolutionUpdate(evolution));
  }

  /**
   * Notify about cost savings
   */
  notifyCostSavings(savings: {
    period: 'daily' | 'weekly' | 'monthly';
    localCost: number;
    cloudCost: number;
    tasksProcessed: number;
  }) {
    if (!this.config.enablePerformanceInsights) return;
    this.notify(this.insights.costSavingsReport(savings));
  }

  /**
   * Suggest optimization tip
   */
  suggestOptimization(tip: {
    title: string;
    description: string;
    impact: 'low' | 'medium' | 'high';
    estimatedImprovement: string;
  }) {
    if (!this.config.enablePerformanceInsights) return;
    this.notify(this.insights.optimizationTip(tip));
  }

  // ============================================================================
  // Learning Feedback
  // ============================================================================

  /**
   * Notify about task completion learning
   */
  notifyTaskLearned(task: {
    taskType: string;
    improvement: string;
    metric?: { name: string; value: number; unit: string };
  }) {
    if (!this.config.enableLearningFeedback) return;
    this.notify(this.learning.taskCompletionLearned(task));
  }

  /**
   * Notify about constitution evolution
   */
  notifyConstitutionEvolved(update: {
    capability: string;
    improvement: string;
    confidence: number;
  }) {
    if (!this.config.enableLearningFeedback) return;
    this.notify(this.learning.constitutionEvolved(update));
  }

  /**
   * Notify about skill activation
   */
  notifySkillActivated(activation: {
    skillName: string;
    taskType: string;
    successRateIncrease: number;
  }) {
    if (!this.config.enableLearningFeedback) return;
    this.notify(this.learning.skillActivated(activation));
  }

  /**
   * Notify about pattern recognition
   */
  notifyPatternRecognized(pattern: {
    type: string;
    description: string;
    confidence: number;
    actions: string[];
  }) {
    if (!this.config.enableLearningFeedback) return;
    this.notify(this.learning.patternRecognized(pattern));
  }

  // ============================================================================
  // Error Recovery
  // ============================================================================

  /**
   * Handle model unavailability
   */
  handleModelUnavailable(error: {
    model: string;
    fallbackModel?: string;
    reason: string;
  }) {
    if (!this.config.enableErrorRecovery) return;
    this.notify(this.recovery.modelUnavailable(error));
  }

  /**
   * Handle LMStudio connection failure
   */
  handleLMStudioFailure() {
    if (!this.config.enableErrorRecovery) return;
    this.notify(this.recovery.lmStudioNotResponding());
  }

  /**
   * Handle VRAM full error
   */
  handleVRAMFull(usage: {
    current: number;
    max: number;
    model: string;
    smallerModel?: string;
  }) {
    if (!this.config.enableErrorRecovery) return;
    this.notify(this.recovery.vramFull(usage));
  }

  /**
   * Handle context window exceeded
   */
  handleContextExceeded(context: {
    currentTokens: number;
    maxTokens: number;
    model: string;
  }) {
    if (!this.config.enableErrorRecovery) return;
    this.notify(this.recovery.contextWindowExceeded(context));
  }

  /**
   * Handle task timeout
   */
  handleTaskTimeout(task: { taskId: string; elapsed: number; timeout: number }) {
    if (!this.config.enableErrorRecovery) return;
    this.notify(this.recovery.taskTimeout(task));
  }

  // ============================================================================
  // Stats & Queries
  // ============================================================================

  /**
   * Get comprehensive stats
   */
  getStats(): MagicManagerStats {
    return {
      totalNotifications: this.notifications.length,
      byType: this.notificationCounts,
      autoOptimizationsApplied: this.optimizer.getStats().total,
      skillSuggestionsAccepted: this.skills.getStats().installedSkills,
      errorsRecovered: this.recovery.getStats().successfulRecoveries,
    };
  }

  /**
   * Get recent notifications
   */
  getRecentNotifications(limit = 10): MagicNotification[] {
    return this.notifications.slice(-limit).reverse();
  }

  /**
   * Get notifications by type
   */
  getNotificationsByType(type: MagicNotificationType, limit = 10): MagicNotification[] {
    return this.notifications
      .filter((n) => n.type === type)
      .slice(-limit)
      .reverse();
  }

  /**
   * Clear notification history
   */
  clearHistory() {
    this.notifications = [];
    console.log('[MagicManager] Notification history cleared');
  }
}
