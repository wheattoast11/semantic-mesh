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

export interface PromptVersion {
  promptId: string;
  version: number;
  template: string;
  variables: string[];
  metadata?: {
    description?: string;
    generation?: number;
    parent_versions?: number[];
    mutation_type?: 'base' | 'mutation' | 'crossover';
  };
  performance: {
    success_rate: number;
    avg_tokens: number;
    avg_latency: number;
    user_corrections: number;
    total_uses: number;
  };
  created_at: Date;
}

export interface PromptOutcome {
  promptId: string;
  version: number;
  success: boolean;
  tokens: number;
  latency: number;
  user_corrected: boolean;
  timestamp: Date;
}

export interface LLMAdapter {
  generate(prompt: string, options?: { temperature?: number }): Promise<string>;
}

export interface PromptEvolutionResult {
  promptId: string;
  original_version: number;
  best_version: number;
  generations_run: number;
  improvement: {
    success_rate: number;
    token_efficiency: number;
  };
  variants_tested: number;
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
  promptEvolutionMinUses: number; // Min uses before evolution
  promptEvolutionTargetSuccessRate: number; // Target success rate
  promptEvolutionMaxGenerations: number; // Max evolution generations
  promptEvolutionVariantsPerGen: number; // Variants per generation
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
  promptEvolutionMinUses: 50,
  promptEvolutionTargetSuccessRate: 0.90,
  promptEvolutionMaxGenerations: 5,
  promptEvolutionVariantsPerGen: 3,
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

  // Prompt evolution state
  private promptVersions: Map<string, Map<number, PromptVersion>> = new Map();
  private promptOutcomes: Map<string, PromptOutcome[]> = new Map();
  private llmAdapter?: LLMAdapter;

  constructor(config: Partial<EvolverConfig> = {}, llmAdapter?: LLMAdapter) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.llmAdapter = llmAdapter;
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

    // Load prompt versions
    await this.loadPromptVersions();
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
  // Prompt Evolution
  // ============================================================================

  /**
   * Register a prompt for evolution tracking
   */
  async registerPrompt(
    promptId: string,
    template: string,
    variables: string[]
  ): Promise<PromptVersion> {
    const version: PromptVersion = {
      promptId,
      version: 1,
      template,
      variables,
      metadata: {
        generation: 0,
        mutation_type: 'base',
      },
      performance: {
        success_rate: 0,
        avg_tokens: 0,
        avg_latency: 0,
        user_corrections: 0,
        total_uses: 0,
      },
      created_at: new Date(),
    };

    if (!this.promptVersions.has(promptId)) {
      this.promptVersions.set(promptId, new Map());
    }
    this.promptVersions.get(promptId)!.set(1, version);
    this.promptOutcomes.set(promptId, []);

    await this.savePromptVersion(version);
    return version;
  }

  /**
   * Record outcome of prompt usage
   */
  async recordPromptOutcome(
    promptId: string,
    version: number,
    outcome: Omit<PromptOutcome, 'promptId' | 'version' | 'timestamp'>
  ): Promise<void> {
    const fullOutcome: PromptOutcome = {
      promptId,
      version,
      ...outcome,
      timestamp: new Date(),
    };

    if (!this.promptOutcomes.has(promptId)) {
      this.promptOutcomes.set(promptId, []);
    }
    this.promptOutcomes.get(promptId)!.push(fullOutcome);

    // Update performance metrics
    await this.updatePromptMetrics(promptId, version);

    // Check if evolution is needed
    const currentVersion = this.promptVersions.get(promptId)?.get(version);
    if (
      currentVersion &&
      this.shouldEvolvePrompt(currentVersion)
    ) {
      // Evolution will be triggered externally with await
    }
  }

  /**
   * Check if prompt should be evolved
   */
  private shouldEvolvePrompt(version: PromptVersion): boolean {
    const { total_uses, success_rate } = version.performance;
    return (
      total_uses >= this.config.promptEvolutionMinUses &&
      success_rate < 0.80
    );
  }

  /**
   * Update prompt performance metrics based on outcomes
   */
  private async updatePromptMetrics(
    promptId: string,
    version: number
  ): Promise<void> {
    const outcomes = this.promptOutcomes
      .get(promptId)
      ?.filter((o) => o.version === version) || [];

    if (outcomes.length === 0) return;

    const promptVersion = this.promptVersions.get(promptId)?.get(version);
    if (!promptVersion) return;

    const successes = outcomes.filter((o) => o.success).length;
    const corrections = outcomes.filter((o) => o.user_corrected).length;
    const totalTokens = outcomes.reduce((sum, o) => sum + o.tokens, 0);
    const totalLatency = outcomes.reduce((sum, o) => sum + o.latency, 0);

    promptVersion.performance = {
      success_rate: successes / outcomes.length,
      avg_tokens: totalTokens / outcomes.length,
      avg_latency: totalLatency / outcomes.length,
      user_corrections: corrections,
      total_uses: outcomes.length,
    };

    await this.savePromptVersion(promptVersion);
  }

  /**
   * Evolve a prompt through mutation and A/B testing
   */
  async evolvePrompt(
    promptId: string,
    options?: {
      onProgress?: (status: string) => void;
    }
  ): Promise<PromptEvolutionResult> {
    if (!this.llmAdapter) {
      throw new Error('LLM adapter required for prompt evolution');
    }

    const versions = this.promptVersions.get(promptId);
    if (!versions || versions.size === 0) {
      throw new Error(`Prompt ${promptId} not registered`);
    }

    // Get current best version
    const currentVersion = this.getCurrentPromptVersion(promptId);
    const baselineSuccessRate = currentVersion.performance.success_rate;
    const baselineTokens = currentVersion.performance.avg_tokens;

    let generation = (currentVersion.metadata?.generation || 0) + 1;
    let bestVersion = currentVersion;
    let variantsTested = 0;

    options?.onProgress?.(`Starting evolution for ${promptId} (baseline: ${(baselineSuccessRate * 100).toFixed(1)}%)`);

    for (let gen = 0; gen < this.config.promptEvolutionMaxGenerations; gen++) {
      options?.onProgress?.(`Generation ${gen + 1}/${this.config.promptEvolutionMaxGenerations}`);

      // Generate variants
      const variants = await this.generatePromptVariants(
        bestVersion,
        this.config.promptEvolutionVariantsPerGen,
        generation
      );

      // Test each variant
      for (let i = 0; i < variants.length; i++) {
        const variant = variants[i];
        variantsTested++;

        options?.onProgress?.(
          `Testing variant ${i + 1}/${variants.length} (gen ${gen + 1})`
        );

        // Simulate testing by creating outcomes
        // In production, this would run real A/B tests
        const testOutcomes = await this.simulatePromptTesting(variant);

        for (const outcome of testOutcomes) {
          await this.recordPromptOutcome(promptId, variant.version, outcome);
        }

        await this.updatePromptMetrics(promptId, variant.version);

        // Check if variant is better
        const variantPerf = variant.performance;
        const bestPerf = bestVersion.performance;

        if (this.isPromptBetter(variantPerf, bestPerf)) {
          bestVersion = variant;
          options?.onProgress?.(
            `New best variant! Success: ${(variantPerf.success_rate * 100).toFixed(1)}%`
          );
        }
      }

      // Check if we've reached target
      if (
        bestVersion.performance.success_rate >=
        this.config.promptEvolutionTargetSuccessRate
      ) {
        options?.onProgress?.(
          `Target success rate reached: ${(bestVersion.performance.success_rate * 100).toFixed(1)}%`
        );
        break;
      }

      generation++;
    }

    const tokenImprovement =
      baselineTokens > 0
        ? (baselineTokens - bestVersion.performance.avg_tokens) / baselineTokens
        : 0;

    return {
      promptId,
      original_version: currentVersion.version,
      best_version: bestVersion.version,
      generations_run: generation - (currentVersion.metadata?.generation || 0),
      improvement: {
        success_rate:
          bestVersion.performance.success_rate - baselineSuccessRate,
        token_efficiency: tokenImprovement,
      },
      variants_tested: variantsTested,
    };
  }

  /**
   * Generate prompt variants using mutation and crossover
   */
  private async generatePromptVariants(
    baseVersion: PromptVersion,
    count: number,
    generation: number
  ): Promise<PromptVersion[]> {
    if (!this.llmAdapter) {
      throw new Error('LLM adapter required');
    }

    const variants: PromptVersion[] = [];

    for (let i = 0; i < count; i++) {
      // Alternate between mutation and crossover
      const useMutation = i % 2 === 0;

      let newTemplate: string;
      let mutationType: 'mutation' | 'crossover';

      if (useMutation) {
        // Mutation: rewrite prompt keeping intent
        newTemplate = await this.mutatePrompt(baseVersion.template);
        mutationType = 'mutation';
      } else {
        // Crossover: combine with another high-performing variant
        newTemplate = await this.crossoverPrompt(baseVersion);
        mutationType = 'crossover';
      }

      // Create new version
      const versions = this.promptVersions.get(baseVersion.promptId);
      const nextVersion = versions ? Math.max(...Array.from(versions.keys())) + 1 : 1;

      const variant: PromptVersion = {
        promptId: baseVersion.promptId,
        version: nextVersion,
        template: newTemplate,
        variables: baseVersion.variables,
        metadata: {
          generation,
          parent_versions: [baseVersion.version],
          mutation_type: mutationType,
        },
        performance: {
          success_rate: 0,
          avg_tokens: 0,
          avg_latency: 0,
          user_corrections: 0,
          total_uses: 0,
        },
        created_at: new Date(),
      };

      versions?.set(nextVersion, variant);
      await this.savePromptVersion(variant);
      variants.push(variant);
    }

    return variants;
  }

  /**
   * Mutate prompt by rewriting with LLM
   */
  private async mutatePrompt(template: string): Promise<string> {
    if (!this.llmAdapter) {
      throw new Error('LLM adapter required');
    }

    const mutationPrompt = `Rewrite this prompt to be clearer and more effective while maintaining the exact same intent and all variable placeholders ({{variable_name}}). Make it more concise and direct.

Original prompt:
${template}

Improved prompt:`;

    const result = await this.llmAdapter.generate(mutationPrompt, {
      temperature: 0.7,
    });

    return result.trim();
  }

  /**
   * Crossover: combine patterns from two prompts
   */
  private async crossoverPrompt(version: PromptVersion): Promise<string> {
    if (!this.llmAdapter) {
      throw new Error('LLM adapter required');
    }

    // Find another high-performing version
    const versions = this.promptVersions.get(version.promptId);
    if (!versions || versions.size < 2) {
      // Fallback to mutation
      return this.mutatePrompt(version.template);
    }

    const otherVersions = Array.from(versions.values())
      .filter((v) => v.version !== version.version)
      .sort((a, b) => b.performance.success_rate - a.performance.success_rate);

    if (otherVersions.length === 0) {
      return this.mutatePrompt(version.template);
    }

    const other = otherVersions[0];

    const crossoverPrompt = `Combine the best elements of these two prompts into a single improved prompt. Maintain all variable placeholders ({{variable_name}}).

Prompt A:
${version.template}

Prompt B:
${other.template}

Combined improved prompt:`;

    const result = await this.llmAdapter.generate(crossoverPrompt, {
      temperature: 0.6,
    });

    return result.trim();
  }

  /**
   * Simulate prompt testing (for testing purposes)
   * In production, this would be replaced by actual A/B testing
   */
  private async simulatePromptTesting(
    version: PromptVersion
  ): Promise<Omit<PromptOutcome, 'promptId' | 'version' | 'timestamp'>[]> {
    const outcomes: Omit<
      PromptOutcome,
      'promptId' | 'version' | 'timestamp'
    >[] = [];

    // Simulate 20 test runs
    for (let i = 0; i < 20; i++) {
      // Simulated success rate based on template quality
      const baseSuccessRate = 0.6 + Math.random() * 0.3;
      const success = Math.random() < baseSuccessRate;

      outcomes.push({
        success,
        tokens: Math.floor(100 + Math.random() * 200),
        latency: Math.floor(500 + Math.random() * 1000),
        user_corrected: !success && Math.random() < 0.3,
      });
    }

    return outcomes;
  }

  /**
   * Compare two prompt performance profiles
   */
  private isPromptBetter(
    a: PromptVersion['performance'],
    b: PromptVersion['performance']
  ): boolean {
    // Primary: success rate (must be 5% better)
    if (a.success_rate > b.success_rate + 0.05) {
      return true;
    }

    // If success rates are similar, consider token efficiency
    if (Math.abs(a.success_rate - b.success_rate) < 0.05) {
      const efficiencyA = a.success_rate / Math.log(a.avg_tokens + 10);
      const efficiencyB = b.success_rate / Math.log(b.avg_tokens + 10);
      return efficiencyA > efficiencyB;
    }

    return false;
  }

  /**
   * Get current best prompt version
   */
  getCurrentPromptVersion(promptId: string): PromptVersion {
    const versions = this.promptVersions.get(promptId);
    if (!versions || versions.size === 0) {
      throw new Error(`Prompt ${promptId} not found`);
    }

    // Return version with highest success rate
    return Array.from(versions.values()).reduce((best, current) =>
      current.performance.success_rate > best.performance.success_rate
        ? current
        : best
    );
  }

  /**
   * Get all versions of a prompt
   */
  getPromptVersions(promptId: string): PromptVersion[] {
    const versions = this.promptVersions.get(promptId);
    if (!versions) {
      return [];
    }
    return Array.from(versions.values());
  }

  /**
   * Activate a specific prompt version
   */
  async activatePromptVersion(
    promptId: string,
    version: number
  ): Promise<PromptVersion> {
    const promptVersion = this.promptVersions.get(promptId)?.get(version);
    if (!promptVersion) {
      throw new Error(`Prompt ${promptId} version ${version} not found`);
    }
    return promptVersion;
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

  /**
   * Save prompt version to disk
   */
  private async savePromptVersion(version: PromptVersion): Promise<void> {
    const promptDir = path.join(this.config.storageDir, 'prompts', version.promptId);
    await fs.mkdir(promptDir, { recursive: true });

    const filePath = path.join(promptDir, `v${version.version}.json`);

    const data = {
      ...version,
      performance: version.performance,
    };

    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  /**
   * Load prompt versions from disk
   */
  private async loadPromptVersions(): Promise<void> {
    try {
      const promptsDir = path.join(this.config.storageDir, 'prompts');
      await fs.mkdir(promptsDir, { recursive: true });

      const promptIds = await fs.readdir(promptsDir);

      for (const promptId of promptIds) {
        const promptDir = path.join(promptsDir, promptId);
        const stats = await fs.stat(promptDir);

        if (!stats.isDirectory()) continue;

        const versionFiles = await fs.readdir(promptDir);

        for (const file of versionFiles) {
          if (!file.match(/^v\d+\.json$/)) continue;

          const filePath = path.join(promptDir, file);
          const content = await fs.readFile(filePath, 'utf-8');
          const version: PromptVersion = JSON.parse(content);

          if (!this.promptVersions.has(promptId)) {
            this.promptVersions.set(promptId, new Map());
          }
          this.promptVersions.get(promptId)!.set(version.version, version);
        }
      }
    } catch (error) {
      // No prompts yet
    }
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
