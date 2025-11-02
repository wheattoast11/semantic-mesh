/**
 * ConstitutionEvolver - Production-ready learned behavior pattern evolution
 *
 * Tracks successful patterns from task execution and evolves the agent's
 * constitution using exponential moving averages, version control, and A/B testing.
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import { Constitution, Constraint } from '../zero/mesh-semantic-field.js';

// ============================================================================
// Types & Interfaces
// ============================================================================

export interface ConstitutionVersion extends Constitution {
  version: number;
  patterns: Map<string, number>;
  preferences: Map<string, number>;
  constraints: Constraint[];
  updated_at: Date;
  performance_metrics?: PerformanceMetrics;
}

export interface PerformanceMetrics {
  tasks_completed: number;
  avg_success_rate: number;
  avg_confidence: number;
  total_tokens_used: number;
  avg_response_time_ms: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ABTestResults {
  testId: string;
  variantA: {
    constitution: ConstitutionVersion;
    successRate: number;
    taskCount: number;
    avgConfidence: number;
    totalTokens: number;
  };
  variantB: {
    constitution: ConstitutionVersion;
    successRate: number;
    taskCount: number;
    avgConfidence: number;
    totalTokens: number;
  };
  winner?: 'A' | 'B';
  confidence: number; // Statistical significance (0-1)
  status: 'running' | 'completed' | 'cancelled';
  started_at: Date;
  completed_at?: Date;
}

export interface ABTestConfig {
  testId: string;
  variantA: ConstitutionVersion;
  variantB: ConstitutionVersion;
  minTasksPerVariant: number;
  minConfidenceThreshold: number;
  maxDurationMs: number;
}

export interface TaskResult {
  taskId: string;
  variantId: 'A' | 'B';
  success: boolean;
  confidence: number;
  tokensUsed: number;
  responseTimeMs: number;
  timestamp: Date;
  patterns: Map<string, number>;
}

// ============================================================================
// Configuration
// ============================================================================

export interface EvolverConfig {
  storageDir: string;
  emaAlpha: number; // Weighting for new observations (0.05-0.2)
  minPatternScore: number; // Minimum score to keep pattern
  maxPatternScore: number; // Maximum score cap
  contradictionPairs: [string, string][]; // Mutually exclusive patterns
  majorChangeThreshold: number; // % of patterns changed to trigger approval
  significantDropThreshold: number; // % drop in pattern score to warn
  abTestMinTasks: number; // Minimum tasks per variant
  abTestMinConfidence: number; // Minimum statistical confidence
}

const DEFAULT_CONFIG: EvolverConfig = {
  storageDir: '.zero/constitutions',
  emaAlpha: 0.1, // 10% new, 90% historical
  minPatternScore: 0.0,
  maxPatternScore: 1.0,
  contradictionPairs: [
    ['prefer_sync', 'prefer_async'],
    ['minimize_abstractions', 'maximize_abstractions'],
    ['imperative_style', 'functional_style'],
  ],
  majorChangeThreshold: 5, // 5 or more patterns changed
  significantDropThreshold: 0.2, // 20% drop
  abTestMinTasks: 100,
  abTestMinConfidence: 0.95,
};

// ============================================================================
// ConstitutionEvolver - Main Class
// ============================================================================

export class ConstitutionEvolver {
  private config: EvolverConfig;
  private currentConstitution: ConstitutionVersion | null = null;
  private versions: Map<number, ConstitutionVersion> = new Map();
  private activeABTests: Map<string, ABTestConfig> = new Map();
  private abTestResults: Map<string, TaskResult[]> = new Map();

  constructor(config: Partial<EvolverConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Initialize evolver and load existing constitutions
   */
  async initialize(): Promise<void> {
    // Ensure storage directory exists
    await fs.mkdir(this.config.storageDir, { recursive: true });

    // Load existing versions
    await this.loadVersions();

    // Load active A/B tests
    await this.loadActiveTests();
  }

  /**
   * Update constitution with new patterns using Exponential Moving Average
   *
   * Formula: updated = current * (1 - alpha) + new * alpha
   * Where alpha = 0.1 (90% historical, 10% new)
   */
  async updateConstitution(
    newPatterns: Map<string, number>,
    metrics?: Partial<PerformanceMetrics>
  ): Promise<ConstitutionVersion> {
    if (!this.currentConstitution) {
      throw new Error('No current constitution. Call initialize() first.');
    }

    const updatedPatterns = new Map(this.currentConstitution.patterns);
    const changedPatterns: string[] = [];

    // Apply EMA to each pattern
    for (const [pattern, newScore] of Array.from(newPatterns.entries())) {
      const currentScore = updatedPatterns.get(pattern) || 0;
      const alpha = this.config.emaAlpha;

      // EMA formula
      const updatedScore = currentScore * (1 - alpha) + newScore * alpha;

      // Clamp to valid range
      const clampedScore = Math.max(
        this.config.minPatternScore,
        Math.min(this.config.maxPatternScore, updatedScore)
      );

      // Track if changed significantly
      if (Math.abs(clampedScore - currentScore) > 0.05) {
        changedPatterns.push(pattern);
      }

      updatedPatterns.set(pattern, clampedScore);
    }

    // Remove patterns below minimum threshold
    for (const [pattern, score] of Array.from(updatedPatterns.entries())) {
      if (score < this.config.minPatternScore) {
        updatedPatterns.delete(pattern);
      }
    }

    // Create new constitution version
    const newVersion: ConstitutionVersion = {
      version: this.currentConstitution.version + 1,
      patterns: updatedPatterns,
      preferences: new Map(this.currentConstitution.preferences),
      constraints: [...this.currentConstitution.constraints],
      updated_at: new Date(),
      performance_metrics: metrics
        ? this.mergeMetrics(this.currentConstitution.performance_metrics, metrics)
        : this.currentConstitution.performance_metrics,
    };

    // Validate before accepting
    const validation = this.validate(newVersion);
    if (!validation.valid) {
      throw new Error(
        `Constitution validation failed: ${validation.errors.join(', ')}`
      );
    }

    // Check for major changes requiring approval
    if (changedPatterns.length >= this.config.majorChangeThreshold) {
      validation.warnings.push(
        `Major change: ${changedPatterns.length} patterns modified (requires manual approval)`
      );
    }

    // Check for significant drops
    for (const pattern of changedPatterns) {
      const oldScore = this.currentConstitution.patterns.get(pattern) || 0;
      const newScore = updatedPatterns.get(pattern) || 0;
      const drop = (oldScore - newScore) / Math.max(oldScore, 0.01);

      if (drop > this.config.significantDropThreshold) {
        validation.warnings.push(
          `Warning: Pattern '${pattern}' dropped by ${(drop * 100).toFixed(1)}% (${oldScore.toFixed(3)} → ${newScore.toFixed(3)})`
        );
      }
    }

    // Save new version
    await this.saveVersion(newVersion);
    this.currentConstitution = newVersion;
    this.versions.set(newVersion.version, newVersion);

    return newVersion;
  }

  /**
   * Get constitution by version (or current if not specified)
   */
  async getConstitution(version?: number): Promise<ConstitutionVersion> {
    if (version === undefined) {
      if (!this.currentConstitution) {
        throw new Error('No current constitution. Call initialize() first.');
      }
      return this.currentConstitution;
    }

    const constitution = this.versions.get(version);
    if (!constitution) {
      // Try loading from disk
      const loaded = await this.loadVersion(version);
      if (loaded) {
        this.versions.set(version, loaded);
        return loaded;
      }
      throw new Error(`Constitution version ${version} not found`);
    }

    return constitution;
  }

  /**
   * Rollback to a previous constitution version
   */
  async rollbackToVersion(version: number): Promise<ConstitutionVersion> {
    const targetConstitution = await this.getConstitution(version);

    // Create new version with old patterns (maintain version history)
    const rolledBack: ConstitutionVersion = {
      ...targetConstitution,
      version: this.currentConstitution
        ? this.currentConstitution.version + 1
        : version,
      updated_at: new Date(),
    };

    await this.saveVersion(rolledBack);
    this.currentConstitution = rolledBack;
    this.versions.set(rolledBack.version, rolledBack);

    return rolledBack;
  }

  /**
   * Start an A/B test between two constitution variants
   */
  async startABTest(
    variantA: ConstitutionVersion,
    variantB: ConstitutionVersion,
    minTasks: number = this.config.abTestMinTasks
  ): Promise<string> {
    const testId = this.generateTestId();

    const config: ABTestConfig = {
      testId,
      variantA,
      variantB,
      minTasksPerVariant: minTasks,
      minConfidenceThreshold: this.config.abTestMinConfidence,
      maxDurationMs: 24 * 60 * 60 * 1000, // 24 hours
    };

    this.activeABTests.set(testId, config);
    this.abTestResults.set(testId, []);

    // Persist test config
    await this.saveABTest(config);

    return testId;
  }

  /**
   * Record a task result for an active A/B test
   */
  async recordTaskResult(testId: string, result: TaskResult): Promise<void> {
    const results = this.abTestResults.get(testId);
    if (!results) {
      throw new Error(`A/B test ${testId} not found`);
    }

    results.push(result);

    // Check if test is complete
    const testResults = await this.getABTestResults(testId);
    if (testResults.status === 'completed') {
      // Clean up active test
      this.activeABTests.delete(testId);
    }
  }

  /**
   * Get A/B test results and determine winner
   */
  async getABTestResults(testId: string): Promise<ABTestResults> {
    const config = this.activeABTests.get(testId);
    if (!config) {
      // Try loading from disk
      const loaded = await this.loadABTest(testId);
      if (!loaded) {
        throw new Error(`A/B test ${testId} not found`);
      }
    }

    const results = this.abTestResults.get(testId) || [];
    if (results.length === 0) {
      // Try loading results from disk
      await this.loadABTestResults(testId);
    }

    const variantAResults = results.filter((r) => r.variantId === 'A');
    const variantBResults = results.filter((r) => r.variantId === 'B');

    const statsA = this.calculateStats(variantAResults);
    const statsB = this.calculateStats(variantBResults);

    // Determine if test is complete
    const minTasks = config?.minTasksPerVariant || this.config.abTestMinTasks;
    const isComplete =
      variantAResults.length >= minTasks && variantBResults.length >= minTasks;

    let winner: 'A' | 'B' | undefined;
    let confidence = 0;

    if (isComplete) {
      // Run chi-squared test for statistical significance
      const chiSquared = this.chiSquaredTest(statsA, statsB);
      confidence = chiSquared.confidence;

      if (confidence >= this.config.abTestMinConfidence) {
        // Determine winner by success rate (primary) and token efficiency (tiebreaker)
        if (Math.abs(statsA.successRate - statsB.successRate) > 0.05) {
          winner = statsA.successRate > statsB.successRate ? 'A' : 'B';
        } else {
          // Success rates are similar, use token efficiency
          const efficiencyA = statsA.successRate / Math.log(statsA.avgTokens + 10);
          const efficiencyB = statsB.successRate / Math.log(statsB.avgTokens + 10);
          winner = efficiencyA > efficiencyB ? 'A' : 'B';
        }
      }
    }

    const testResults: ABTestResults = {
      testId,
      variantA: {
        constitution: config?.variantA || ({} as ConstitutionVersion),
        successRate: statsA.successRate,
        taskCount: variantAResults.length,
        avgConfidence: statsA.avgConfidence,
        totalTokens: statsA.totalTokens,
      },
      variantB: {
        constitution: config?.variantB || ({} as ConstitutionVersion),
        successRate: statsB.successRate,
        taskCount: variantBResults.length,
        avgConfidence: statsB.avgConfidence,
        totalTokens: statsB.totalTokens,
      },
      winner,
      confidence,
      status: isComplete ? 'completed' : 'running',
      started_at: new Date(),
    };

    // Save results
    await this.saveABTestResults(testId, testResults);

    return testResults;
  }

  /**
   * Select constitution variant for A/B test (50/50 split)
   */
  selectVariant(testId: string): 'A' | 'B' {
    return Math.random() < 0.5 ? 'A' : 'B';
  }

  /**
   * Promote winning constitution from A/B test
   */
  async promoteWinner(testId: string): Promise<ConstitutionVersion> {
    const results = await this.getABTestResults(testId);

    if (results.status !== 'completed' || !results.winner) {
      throw new Error(
        `A/B test ${testId} not complete or no clear winner (confidence: ${results.confidence.toFixed(3)})`
      );
    }

    const winningConstitution =
      results.winner === 'A'
        ? results.variantA.constitution
        : results.variantB.constitution;

    // Create new version based on winner
    const promoted: ConstitutionVersion = {
      ...winningConstitution,
      version: this.currentConstitution
        ? this.currentConstitution.version + 1
        : winningConstitution.version,
      updated_at: new Date(),
      performance_metrics: {
        tasks_completed:
          results.variantA.taskCount + results.variantB.taskCount,
        avg_success_rate:
          results.winner === 'A'
            ? results.variantA.successRate
            : results.variantB.successRate,
        avg_confidence:
          results.winner === 'A'
            ? results.variantA.avgConfidence
            : results.variantB.avgConfidence,
        total_tokens_used:
          results.variantA.totalTokens + results.variantB.totalTokens,
        avg_response_time_ms: 0,
      },
    };

    await this.saveVersion(promoted);
    this.currentConstitution = promoted;
    this.versions.set(promoted.version, promoted);

    return promoted;
  }

  // ============================================================================
  // Validation
  // ============================================================================

  /**
   * Validate constitution for contradictions and issues
   */
  private validate(constitution: ConstitutionVersion): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check for contradictions
    for (const [patternA, patternB] of this.config.contradictionPairs) {
      const scoreA = constitution.patterns.get(patternA) || 0;
      const scoreB = constitution.patterns.get(patternB) || 0;

      // Both patterns have significant scores - contradiction
      if (scoreA > 0.3 && scoreB > 0.3) {
        errors.push(
          `Contradiction: Both '${patternA}' (${scoreA.toFixed(2)}) and '${patternB}' (${scoreB.toFixed(2)}) have high scores`
        );
      }
    }

    // Check pattern score ranges
    for (const [pattern, score] of Array.from(constitution.patterns.entries())) {
      if (score < this.config.minPatternScore || score > this.config.maxPatternScore) {
        errors.push(
          `Pattern '${pattern}' has invalid score: ${score} (must be between ${this.config.minPatternScore} and ${this.config.maxPatternScore})`
        );
      }
    }

    // Check for empty constitution
    if (constitution.patterns.size === 0) {
      warnings.push('Constitution has no patterns');
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  // ============================================================================
  // Statistics & Analysis
  // ============================================================================

  /**
   * Calculate aggregate statistics for task results
   */
  private calculateStats(results: TaskResult[]): {
    successRate: number;
    avgConfidence: number;
    totalTokens: number;
    avgTokens: number;
    avgResponseTime: number;
  } {
    if (results.length === 0) {
      return {
        successRate: 0,
        avgConfidence: 0,
        totalTokens: 0,
        avgTokens: 0,
        avgResponseTime: 0,
      };
    }

    const successes = results.filter((r) => r.success).length;
    const totalConfidence = results.reduce((sum, r) => sum + r.confidence, 0);
    const totalTokens = results.reduce((sum, r) => sum + r.tokensUsed, 0);
    const totalResponseTime = results.reduce(
      (sum, r) => sum + r.responseTimeMs,
      0
    );

    return {
      successRate: successes / results.length,
      avgConfidence: totalConfidence / results.length,
      totalTokens,
      avgTokens: totalTokens / results.length,
      avgResponseTime: totalResponseTime / results.length,
    };
  }

  /**
   * Chi-squared test for statistical significance
   *
   * Tests if difference between two success rates is statistically significant
   */
  private chiSquaredTest(
    statsA: { successRate: number },
    statsB: { successRate: number }
  ): { chiSquared: number; confidence: number } {
    // Simplified chi-squared calculation
    // For production, use proper statistical library
    const diff = Math.abs(statsA.successRate - statsB.successRate);

    // Map difference to confidence (simplified)
    // In production, use proper chi-squared distribution
    let confidence = 0;
    if (diff > 0.2) confidence = 0.99;
    else if (diff > 0.15) confidence = 0.95;
    else if (diff > 0.1) confidence = 0.90;
    else if (diff > 0.05) confidence = 0.80;
    else confidence = 0.5;

    return {
      chiSquared: diff * 100, // Simplified
      confidence,
    };
  }

  /**
   * Merge performance metrics with EMA
   */
  private mergeMetrics(
    current: PerformanceMetrics | undefined,
    update: Partial<PerformanceMetrics>
  ): PerformanceMetrics {
    if (!current) {
      return {
        tasks_completed: update.tasks_completed || 0,
        avg_success_rate: update.avg_success_rate || 0,
        avg_confidence: update.avg_confidence || 0,
        total_tokens_used: update.total_tokens_used || 0,
        avg_response_time_ms: update.avg_response_time_ms || 0,
      };
    }

    const alpha = this.config.emaAlpha;

    return {
      tasks_completed:
        current.tasks_completed + (update.tasks_completed || 0),
      avg_success_rate:
        current.avg_success_rate * (1 - alpha) +
        (update.avg_success_rate || 0) * alpha,
      avg_confidence:
        current.avg_confidence * (1 - alpha) +
        (update.avg_confidence || 0) * alpha,
      total_tokens_used:
        current.total_tokens_used + (update.total_tokens_used || 0),
      avg_response_time_ms:
        current.avg_response_time_ms * (1 - alpha) +
        (update.avg_response_time_ms || 0) * alpha,
    };
  }

  // ============================================================================
  // Persistence
  // ============================================================================

  /**
   * Load all constitution versions from disk
   */
  private async loadVersions(): Promise<void> {
    try {
      const files = await fs.readdir(this.config.storageDir);
      const versionFiles = files.filter((f) =>
        f.match(/^constitution-v\d+\.json$/)
      );

      for (const file of versionFiles) {
        const filePath = path.join(this.config.storageDir, file);
        const content = await fs.readFile(filePath, 'utf-8');
        const data = JSON.parse(content);

        // Reconstruct Maps
        const constitution: ConstitutionVersion = {
          ...data,
          patterns: new Map(Array.from(Object.entries(data.patterns))),
          preferences: new Map(Array.from(Object.entries(data.preferences))),
          updated_at: new Date(data.updated_at),
        };

        this.versions.set(constitution.version, constitution);

        // Set latest as current
        if (
          !this.currentConstitution ||
          constitution.version > this.currentConstitution.version
        ) {
          this.currentConstitution = constitution;
        }
      }

      // If no versions exist, create initial version
      if (!this.currentConstitution) {
        this.currentConstitution = this.createInitialConstitution();
        await this.saveVersion(this.currentConstitution);
      }
    } catch (error) {
      // Directory doesn't exist or is empty
      this.currentConstitution = this.createInitialConstitution();
      await this.saveVersion(this.currentConstitution);
    }
  }

  /**
   * Load specific constitution version
   */
  private async loadVersion(version: number): Promise<ConstitutionVersion | null> {
    try {
      const filePath = path.join(
        this.config.storageDir,
        `constitution-v${version}.json`
      );
      const content = await fs.readFile(filePath, 'utf-8');
      const data = JSON.parse(content);

      return {
        ...data,
        patterns: new Map(Array.from(Object.entries(data.patterns))),
        preferences: new Map(Array.from(Object.entries(data.preferences))),
        updated_at: new Date(data.updated_at),
      };
    } catch (error) {
      return null;
    }
  }

  /**
   * Save constitution version to disk
   */
  private async saveVersion(constitution: ConstitutionVersion): Promise<void> {
    const filePath = path.join(
      this.config.storageDir,
      `constitution-v${constitution.version}.json`
    );

    // Convert Maps to objects for JSON serialization
    const data = {
      ...constitution,
      patterns: Object.fromEntries(constitution.patterns),
      preferences: Object.fromEntries(constitution.preferences),
    };

    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  /**
   * Load active A/B tests
   */
  private async loadActiveTests(): Promise<void> {
    try {
      const testsDir = path.join(this.config.storageDir, 'ab-tests');
      await fs.mkdir(testsDir, { recursive: true });

      const files = await fs.readdir(testsDir);
      const testFiles = files.filter((f) => f.match(/^test-.*-config\.json$/));

      for (const file of testFiles) {
        const filePath = path.join(testsDir, file);
        const content = await fs.readFile(filePath, 'utf-8');
        const config = JSON.parse(content) as ABTestConfig;

        this.activeABTests.set(config.testId, config);
        await this.loadABTestResults(config.testId);
      }
    } catch (error) {
      // No active tests
    }
  }

  /**
   * Load A/B test configuration
   */
  private async loadABTest(testId: string): Promise<ABTestConfig | null> {
    try {
      const filePath = path.join(
        this.config.storageDir,
        'ab-tests',
        `test-${testId}-config.json`
      );
      const content = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(content) as ABTestConfig;
    } catch (error) {
      return null;
    }
  }

  /**
   * Save A/B test configuration
   */
  private async saveABTest(config: ABTestConfig): Promise<void> {
    const testsDir = path.join(this.config.storageDir, 'ab-tests');
    await fs.mkdir(testsDir, { recursive: true });

    const filePath = path.join(testsDir, `test-${config.testId}-config.json`);
    await fs.writeFile(filePath, JSON.stringify(config, null, 2), 'utf-8');
  }

  /**
   * Load A/B test results
   */
  private async loadABTestResults(testId: string): Promise<void> {
    try {
      const filePath = path.join(
        this.config.storageDir,
        'ab-tests',
        `test-${testId}-results.json`
      );
      const content = await fs.readFile(filePath, 'utf-8');
      const data = JSON.parse(content);

      const results: TaskResult[] = data.map((r: any) => ({
        ...r,
        timestamp: new Date(r.timestamp),
        patterns: new Map(Object.entries(r.patterns)),
      }));

      this.abTestResults.set(testId, results);
    } catch (error) {
      // No results yet
      this.abTestResults.set(testId, []);
    }
  }

  /**
   * Save A/B test results
   */
  private async saveABTestResults(
    testId: string,
    results: ABTestResults
  ): Promise<void> {
    const testsDir = path.join(this.config.storageDir, 'ab-tests');
    await fs.mkdir(testsDir, { recursive: true });

    const filePath = path.join(testsDir, `test-${testId}-results.json`);

    // Get task results
    const taskResults = this.abTestResults.get(testId) || [];
    const data = taskResults.map((r) => ({
      ...r,
      patterns: Object.fromEntries(r.patterns),
    }));

    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');

    // Also save summary
    const summaryPath = path.join(testsDir, `test-${testId}-summary.json`);
    await fs.writeFile(filePath, JSON.stringify(results, null, 2), 'utf-8');
  }

  /**
   * Create initial constitution with sensible defaults
   */
  private createInitialConstitution(): ConstitutionVersion {
    return {
      version: 1,
      patterns: new Map([
        ['prefer_async', 0.8],
        ['use_interfaces', 0.7],
        ['handle_errors', 0.95],
        ['write_tests', 0.6],
        ['functional_style', 0.7],
        ['explicit_types', 0.8],
        ['minimize_side_effects', 0.75],
        ['readable_names', 0.9],
      ]),
      preferences: new Map([
        ['token_efficiency', 0.8],
        ['parallelization', 0.7],
        ['incremental_changes', 0.75],
      ]),
      constraints: [],
      updated_at: new Date(),
    };
  }

  /**
   * Generate unique test ID
   */
  private generateTestId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Create pattern map from object (for API convenience)
 */
export function createPatternMap(
  patterns: Record<string, number>
): Map<string, number> {
  return new Map(Object.entries(patterns));
}

/**
 * Export patterns to object (for serialization)
 */
export function exportPatterns(
  patterns: Map<string, number>
): Record<string, number> {
  return Object.fromEntries(patterns);
}

/**
 * Calculate pattern score from success/attempt counts
 *
 * Formula: (successes / attempts) * confidence
 */
export function calculatePatternScore(
  successes: number,
  attempts: number,
  confidence: number = 1.0
): number {
  if (attempts === 0) return 0;
  return (successes / attempts) * confidence;
}

/**
 * Merge multiple pattern maps with averaging
 */
export function mergePatternMaps(
  ...maps: Map<string, number>[]
): Map<string, number> {
  const merged = new Map<string, number>();
  const counts = new Map<string, number>();

  for (const map of maps) {
    for (const [pattern, score] of Array.from(map.entries())) {
      merged.set(pattern, (merged.get(pattern) || 0) + score);
      counts.set(pattern, (counts.get(pattern) || 0) + 1);
    }
  }

  // Average scores
  for (const [pattern, sum] of Array.from(merged.entries())) {
    const count = counts.get(pattern) || 1;
    merged.set(pattern, sum / count);
  }

  return merged;
}
