// Budget enforcement and monitoring for cost control
import { TokenTracker, CostMetrics, EntityType } from './token-tracking.js';
import { RateLimiter, RateLimitConfig } from './rate-limiter.js';

/**
 * Budget configuration
 */
export interface BudgetConfig {
  maxCost?: number; // Maximum cost in dollars
  maxTokens?: number; // Maximum total tokens
  warningThresholds?: number[]; // Warning at these percentages (e.g., [0.8, 0.9, 0.95])
  resetPeriod?: 'hourly' | 'daily' | 'weekly' | 'monthly' | 'never';
  rateLimits?: RateLimitConfig;
}

/**
 * Budget status
 */
export interface BudgetStatus {
  entity_id: string;
  entity_type: EntityType;
  current_cost: number;
  current_tokens: number;
  budget_cost?: number;
  budget_tokens?: number;
  cost_percentage: number;
  token_percentage: number;
  exceeded: boolean;
  warnings: string[];
  reset_at?: Date;
  rate_limit_status?: any;
}

/**
 * Budget alert
 */
export interface BudgetAlert {
  level: 'warning' | 'exceeded' | 'critical';
  entity_id: string;
  entity_type: EntityType;
  message: string;
  current_cost: number;
  budget_cost?: number;
  current_tokens: number;
  budget_tokens?: number;
  timestamp: Date;
}

/**
 * Budget manager for a single entity
 */
export class BudgetManager {
  private entityId: string;
  private entityType: EntityType;
  private config: Required<BudgetConfig>;
  private tracker: TokenTracker;
  private rateLimiter?: RateLimiter;
  private alertCallbacks: Array<(alert: BudgetAlert) => void> = [];
  private warningsIssued: Set<number> = new Set();
  private resetTime: Date;

  constructor(
    entityId: string,
    entityType: EntityType,
    config: BudgetConfig,
    tracker: TokenTracker
  ) {
    this.entityId = entityId;
    this.entityType = entityType;
    this.tracker = tracker;

    // Set defaults
    this.config = {
      maxCost: config.maxCost || Infinity,
      maxTokens: config.maxTokens || Infinity,
      warningThresholds: config.warningThresholds || [0.8, 0.9, 0.95],
      resetPeriod: config.resetPeriod || 'never',
      rateLimits: config.rateLimits || {},
    };

    // Create rate limiter if config provided
    if (config.rateLimits) {
      this.rateLimiter = new RateLimiter(config.rateLimits);
    }

    this.resetTime = this.calculateResetTime();

    // Sort warning thresholds in ascending order
    this.config.warningThresholds.sort((a, b) => a - b);

    // Subscribe to token tracker for automatic monitoring
    this.tracker.subscribe((usage) => {
      if (usage.entity_id === this.entityId) {
        this.checkBudget();
      }
    });
  }

  /**
   * Check budget and issue alerts if needed
   */
  private checkBudget(): void {
    const status = this.getStatus();

    // Check for budget exceeded
    if (status.exceeded) {
      this.issueAlert({
        level: 'exceeded',
        entity_id: this.entityId,
        entity_type: this.entityType,
        message: `Budget exceeded for ${this.entityType} ${this.entityId}`,
        current_cost: status.current_cost,
        budget_cost: status.budget_cost,
        current_tokens: status.current_tokens,
        budget_tokens: status.budget_tokens,
        timestamp: new Date(),
      });
    }

    // Check warning thresholds
    for (const threshold of this.config.warningThresholds) {
      if (!this.warningsIssued.has(threshold)) {
        const costPct = status.cost_percentage;
        const tokenPct = status.token_percentage;

        if (costPct >= threshold || tokenPct >= threshold) {
          this.warningsIssued.add(threshold);
          this.issueAlert({
            level: threshold >= 0.95 ? 'critical' : 'warning',
            entity_id: this.entityId,
            entity_type: this.entityType,
            message: `Budget at ${Math.round(Math.max(costPct, tokenPct) * 100)}% for ${this.entityType} ${this.entityId}`,
            current_cost: status.current_cost,
            budget_cost: status.budget_cost,
            current_tokens: status.current_tokens,
            budget_tokens: status.budget_tokens,
            timestamp: new Date(),
          });
        }
      }
    }

    // Check if reset needed
    if (this.shouldReset()) {
      this.reset();
    }
  }

  /**
   * Get current budget status
   */
  getStatus(): BudgetStatus {
    const metrics = this.tracker.getMetrics({
      entity_id: this.entityId,
      since: this.resetTime,
    });

    const costPct = this.config.maxCost !== Infinity
      ? metrics.total_cost / this.config.maxCost
      : 0;

    const tokenPct = this.config.maxTokens !== Infinity
      ? metrics.total_tokens / this.config.maxTokens
      : 0;

    const exceeded = (
      metrics.total_cost > this.config.maxCost ||
      metrics.total_tokens > this.config.maxTokens
    );

    const warnings: string[] = [];
    if (costPct >= 0.8) {
      warnings.push(`Cost at ${Math.round(costPct * 100)}%`);
    }
    if (tokenPct >= 0.8) {
      warnings.push(`Tokens at ${Math.round(tokenPct * 100)}%`);
    }

    const status: BudgetStatus = {
      entity_id: this.entityId,
      entity_type: this.entityType,
      current_cost: metrics.total_cost,
      current_tokens: metrics.total_tokens,
      budget_cost: this.config.maxCost !== Infinity ? this.config.maxCost : undefined,
      budget_tokens: this.config.maxTokens !== Infinity ? this.config.maxTokens : undefined,
      cost_percentage: costPct,
      token_percentage: tokenPct,
      exceeded,
      warnings,
      reset_at: this.calculateResetTime(),
    };

    if (this.rateLimiter) {
      status.rate_limit_status = this.rateLimiter.getStatus();
    }

    return status;
  }

  /**
   * Check if request is allowed under budget
   */
  canAfford(estimatedTokens: number, estimatedCost: number): boolean {
    const status = this.getStatus();

    if (status.exceeded) {
      return false;
    }

    if (this.config.maxCost !== Infinity) {
      if (status.current_cost + estimatedCost > this.config.maxCost) {
        return false;
      }
    }

    if (this.config.maxTokens !== Infinity) {
      if (status.current_tokens + estimatedTokens > this.config.maxTokens) {
        return false;
      }
    }

    return true;
  }

  /**
   * Acquire budget for a request
   * Throws error if budget exceeded
   */
  async acquire(estimatedTokens: number, estimatedCost: number): Promise<void> {
    const status = this.getStatus();

    if (status.exceeded) {
      throw new BudgetExceededError(
        `Budget exceeded for ${this.entityType} ${this.entityId}`,
        status
      );
    }

    if (!this.canAfford(estimatedTokens, estimatedCost)) {
      throw new BudgetExceededError(
        `Request would exceed budget for ${this.entityType} ${this.entityId}`,
        status
      );
    }

    // Check rate limits if configured
    if (this.rateLimiter) {
      await this.rateLimiter.acquire(estimatedTokens);
    }
  }

  /**
   * Subscribe to budget alerts
   */
  onAlert(callback: (alert: BudgetAlert) => void): () => void {
    this.alertCallbacks.push(callback);
    return () => {
      const index = this.alertCallbacks.indexOf(callback);
      if (index > -1) {
        this.alertCallbacks.splice(index, 1);
      }
    };
  }

  /**
   * Issue a budget alert
   */
  private issueAlert(alert: BudgetAlert): void {
    for (const callback of this.alertCallbacks) {
      try {
        callback(alert);
      } catch (error) {
        console.error('Error in budget alert callback:', error);
      }
    }
  }

  /**
   * Calculate next reset time
   */
  private calculateResetTime(): Date {
    const now = new Date();

    switch (this.config.resetPeriod) {
      case 'hourly':
        return new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1, 0, 0, 0);
      case 'daily':
        return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
      case 'weekly':
        const daysUntilMonday = (8 - now.getDay()) % 7 || 7;
        return new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntilMonday, 0, 0, 0, 0);
      case 'monthly':
        return new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);
      case 'never':
      default:
        return new Date(now.getFullYear() + 100, 0, 1); // Far future
    }
  }

  /**
   * Check if budget should be reset
   */
  private shouldReset(): boolean {
    return new Date() >= this.resetTime;
  }

  /**
   * Reset budget counters
   */
  private reset(): void {
    this.resetTime = this.calculateResetTime();
    this.warningsIssued.clear();
    console.log(`Budget reset for ${this.entityType} ${this.entityId}. Next reset: ${this.resetTime.toISOString()}`);
  }

  /**
   * Get metrics for this entity
   */
  getMetrics(): CostMetrics {
    return this.tracker.getMetrics({
      entity_id: this.entityId,
      since: this.resetTime,
    });
  }
}

/**
 * Multi-entity budget manager
 */
export class MultiBudgetManager {
  private managers: Map<string, BudgetManager> = new Map();
  private defaultConfig: BudgetConfig;
  private tracker: TokenTracker;
  private globalAlertCallbacks: Array<(alert: BudgetAlert) => void> = [];

  constructor(defaultConfig: BudgetConfig, tracker: TokenTracker) {
    this.defaultConfig = defaultConfig;
    this.tracker = tracker;
  }

  /**
   * Set budget for entity
   */
  setBudget(entityId: string, entityType: EntityType, config?: BudgetConfig): BudgetManager {
    const finalConfig = config || this.defaultConfig;
    const manager = new BudgetManager(entityId, entityType, finalConfig, this.tracker);

    // Forward alerts to global callbacks
    manager.onAlert((alert) => {
      for (const callback of this.globalAlertCallbacks) {
        try {
          callback(alert);
        } catch (error) {
          console.error('Error in global budget alert callback:', error);
        }
      }
    });

    this.managers.set(entityId, manager);
    return manager;
  }

  /**
   * Get budget manager for entity
   */
  getBudget(entityId: string): BudgetManager | undefined {
    return this.managers.get(entityId);
  }

  /**
   * Get or create budget manager for entity
   */
  getOrCreateBudget(entityId: string, entityType: EntityType, config?: BudgetConfig): BudgetManager {
    if (!this.managers.has(entityId)) {
      return this.setBudget(entityId, entityType, config);
    }
    return this.managers.get(entityId)!;
  }

  /**
   * Get status for all entities
   */
  getAllStatuses(): Record<string, BudgetStatus> {
    const statuses: Record<string, BudgetStatus> = {};
    this.managers.forEach((manager, entityId) => {
      statuses[entityId] = manager.getStatus();
    });
    return statuses;
  }

  /**
   * Subscribe to all budget alerts
   */
  onAlert(callback: (alert: BudgetAlert) => void): () => void {
    this.globalAlertCallbacks.push(callback);
    return () => {
      const index = this.globalAlertCallbacks.indexOf(callback);
      if (index > -1) {
        this.globalAlertCallbacks.splice(index, 1);
      }
    };
  }

  /**
   * Get entities exceeding budget
   */
  getExceeded(): BudgetStatus[] {
    const exceeded: BudgetStatus[] = [];
    this.managers.forEach((manager) => {
      const status = manager.getStatus();
      if (status.exceeded) {
        exceeded.push(status);
      }
    });
    return exceeded;
  }

  /**
   * Get entities with warnings
   */
  getWarnings(): BudgetStatus[] {
    const warnings: BudgetStatus[] = [];
    this.managers.forEach((manager) => {
      const status = manager.getStatus();
      if (status.warnings.length > 0 && !status.exceeded) {
        warnings.push(status);
      }
    });
    return warnings;
  }
}

/**
 * Budget exceeded error
 */
export class BudgetExceededError extends Error {
  constructor(message: string, public status: BudgetStatus) {
    super(message);
    this.name = 'BudgetExceededError';
  }
}
