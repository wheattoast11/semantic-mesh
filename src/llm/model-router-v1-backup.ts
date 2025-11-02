/**
 * ModelRouter - Intelligent model selection based on task complexity
 *
 * Automatically routes tasks to optimal models:
 * - Simple tasks (0-0.3): Small models (4B-10B)
 * - Medium tasks (0.3-0.7): Medium models (10B-40B)
 * - Complex tasks (0.7-1.0): Large models (40B+)
 *
 * Features:
 * - Complexity estimation using heuristics
 * - Performance tracking for adaptive routing
 * - Cost/latency constraints
 * - Streaming support
 */

import type { ModelCapability, ModelSelection, LLMRequest, LLMResponse } from './types.js';
import { LMStudioClient } from './lmstudio-client.js';

export interface RouterConfig {
  lmstudioURL?: string;
  defaultModel?: string;
  models?: ModelCapability[];  // Pre-configured models
  complexityThresholds?: {
    simple: number;    // 0-0.3
    medium: number;    // 0.3-0.7
    complex: number;   // 0.7-1.0
  };
}

interface ModelPerformance {
  avgLatency: number;
  avgTokensPerSec: number;
  successRate: number;
  callCount: number;
}

export class ModelRouter {
  private client: LMStudioClient;
  private models: Map<string, ModelCapability> = new Map();
  private complexityThresholds: { simple: number; medium: number; complex: number };
  private defaultModel?: string;

  // Performance tracking
  private modelPerformance: Map<string, ModelPerformance> = new Map();

  constructor(config: RouterConfig = {}) {
    this.client = new LMStudioClient({ baseURL: config.lmstudioURL || 'http://localhost:1234' });
    this.complexityThresholds = config.complexityThresholds || {
      simple: 0.3,
      medium: 0.7,
      complex: 1.0,
    };
    this.defaultModel = config.defaultModel;

    // Add pre-configured models
    if (config.models) {
      config.models.forEach(m => this.models.set(m.id, m));
    }
  }

  /**
   * Initialize router by discovering available models
   */
  async initialize(): Promise<void> {
    try {
      const models = await this.client.listModels();
      models.forEach(m => this.models.set(m.id, m));

      if (models.length === 0) {
        throw new Error('No models available from LMStudio');
      }

      // Set default model if not specified
      if (!this.defaultModel) {
        const mediumModels = models.filter(m => m.complexity === 'medium');
        this.defaultModel = mediumModels[0]?.id || models[0].id;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to initialize ModelRouter: ${message}`);
    }
  }

  /**
   * Estimate complexity of a task (0-1 scale)
   *
   * Uses heuristics in v1.0, can evolve to learned model in v2.0
   */
  estimateComplexity(task: string): number {
    let complexity = 0.1; // Base complexity

    const lowerTask = task.toLowerCase();

    // Length factor (longer = more complex)
    const length = task.length;
    complexity += Math.min(length / 700, 0.25);

    // Compound high-complexity phrases (0.35 each)
    const compoundPhrases = [
      'security framework', 'security infrastructure',
      'security architecture',
    ];
    for (const phrase of compoundPhrases) {
      if (lowerTask.includes(phrase)) complexity += 0.35;
    }

    // High complexity keywords (0.25 each)
    const highComplexKeywords = [
      'architecture', 'distributed', 'microservices', 'infrastructure',
      'scalability', 'concurrent', 'parallel', 'enterprise',
      'architect', 'scale',
    ];
    for (const keyword of highComplexKeywords) {
      if (lowerTask.includes(keyword)) complexity += 0.25;
    }

    // Medium complexity keywords (0.2 each)
    const mediumComplexKeywords = [
      'design', 'optimize', 'performance', 'algorithm',
      'refactor', 'implement', 'authentication', 'integration',
      'framework',
    ];
    for (const keyword of mediumComplexKeywords) {
      if (lowerTask.includes(keyword)) complexity += 0.2;
    }

    // Low complexity increase keywords (0.15 each)
    const lowComplexKeywords = [
      'database', 'api', 'system', 'caching', 'security',
      'endpoint', 'module', 'async', 'production',
    ];
    for (const keyword of lowComplexKeywords) {
      if (lowerTask.includes(keyword)) complexity += 0.15;
    }

    // Simple task keywords (reduce complexity)
    const simpleKeywords = [
      'fix', 'typo', 'rename', 'format', 'comment',
      'log', 'simple', 'basic', 'minor', 'small',
    ];
    let simpleMatches = 0;
    for (const keyword of simpleKeywords) {
      if (lowerTask.includes(keyword)) simpleMatches++;
    }
    complexity -= simpleMatches * 0.15;

    // Code structure indicators
    if (lowerTask.includes('class') || lowerTask.includes('interface')) complexity += 0.1;
    if (lowerTask.includes('test')) complexity += 0.15;

    // Multiple files = more complex
    if (lowerTask.match(/\b\d+\s+files?\b/)) complexity += 0.2;

    // Clamp to [0, 1]
    return Math.max(0, Math.min(1, complexity));
  }

  /**
   * Select optimal model based on task complexity and constraints
   */
  selectModel(task: string, options?: {
    maxLatency?: number;
    maxCost?: number;
    preferredComplexity?: 'simple' | 'medium' | 'complex';
  }): ModelSelection {
    const complexity = options?.preferredComplexity
      ? this.complexityToNumber(options.preferredComplexity)
      : this.estimateComplexity(task);

    // Find models matching complexity tier
    const targetTier = this.getComplexityTier(complexity);
    const candidateModels = Array.from(this.models.values())
      .filter(m => m.complexity === targetTier);

    if (candidateModels.length === 0) {
      // Fallback to default model
      const model = this.models.get(this.defaultModel!);
      if (!model) throw new Error('No models available');

      return {
        model,
        reasoning: 'Fallback to default model (no candidates for complexity tier)',
        estimatedComplexity: complexity,
        estimatedCost: 0,
        estimatedLatency: 1000,
      };
    }

    // Select best model from candidates based on performance history
    let bestModel = candidateModels[0];
    let bestScore = this.scoreModel(bestModel, options);

    for (const model of candidateModels.slice(1)) {
      const score = this.scoreModel(model, options);
      if (score > bestScore) {
        bestScore = score;
        bestModel = model;
      }
    }

    const perf = this.modelPerformance.get(bestModel.id);

    return {
      model: bestModel,
      reasoning: `Selected ${bestModel.complexity} model (${bestModel.name}) for complexity ${complexity.toFixed(2)}`,
      estimatedComplexity: complexity,
      estimatedCost: this.estimateCost(bestModel, task),
      estimatedLatency: perf?.avgLatency || this.estimateLatency(bestModel),
    };
  }

  /**
   * Execute task with automatic model routing
   */
  async execute(request: LLMRequest, options?: {
    maxLatency?: number;
    maxCost?: number;
    preferredComplexity?: 'simple' | 'medium' | 'complex';
  }): Promise<LLMResponse & { selection: ModelSelection }> {
    const task = request.prompt || request.messages?.[0]?.content || '';
    const selection = this.selectModel(task, options);

    const startTime = Date.now();
    try {
      const response = await this.client.completion(request, selection.model.id);
      const latency = Date.now() - startTime;

      // Update performance tracking
      this.updatePerformance(selection.model.id, latency, response.tokensUsed.total, true);

      return { ...response, selection };
    } catch (error) {
      const latency = Date.now() - startTime;
      this.updatePerformance(selection.model.id, latency, 0, false);
      throw error;
    }
  }

  /**
   * Stream execution with automatic routing
   */
  async *stream(request: LLMRequest, options?: {
    maxLatency?: number;
    maxCost?: number;
    preferredComplexity?: 'simple' | 'medium' | 'complex';
  }): AsyncGenerator<string> {
    const task = request.prompt || request.messages?.[0]?.content || '';
    const selection = this.selectModel(task, options);

    yield* this.client.streamCompletion(request, selection.model.id);
  }

  /**
   * Get router statistics
   */
  getStats() {
    return {
      availableModels: Array.from(this.models.values()),
      performance: Array.from(this.modelPerformance.entries()).map(([id, perf]) => ({
        modelId: id,
        ...perf,
      })),
    };
  }

  /**
   * Check if LMStudio is accessible
   */
  async healthCheck(): Promise<boolean> {
    return this.client.healthCheck();
  }

  private getComplexityTier(complexity: number): 'simple' | 'medium' | 'complex' {
    if (complexity < this.complexityThresholds.simple) return 'simple';
    if (complexity < this.complexityThresholds.medium) return 'medium';
    return 'complex';
  }

  private complexityToNumber(tier: 'simple' | 'medium' | 'complex'): number {
    switch (tier) {
      case 'simple': return 0.15;
      case 'medium': return 0.5;
      case 'complex': return 0.85;
    }
  }

  private scoreModel(model: ModelCapability, options?: {
    maxLatency?: number;
    maxCost?: number;
  }): number {
    let score = 1.0;

    const perf = this.modelPerformance.get(model.id);
    if (perf) {
      // Prefer models with better performance history
      score *= perf.successRate;

      // Penalize high latency
      if (options?.maxLatency && perf.avgLatency > options.maxLatency) {
        score *= 0.5;
      }

      // Prefer models with better tokens/sec
      if (perf.avgTokensPerSec > 0) {
        score *= 1 + (perf.avgTokensPerSec / 100); // Normalize to reasonable range
      }
    }

    // Penalize high cost if constraint specified
    if (options?.maxCost && model.costPerInputToken) {
      const estimatedCost = this.estimateCost(model, 'average task');
      if (estimatedCost > options.maxCost) {
        score *= 0.3;
      }
    }

    return score;
  }

  private estimateCost(model: ModelCapability, task: string): number {
    if (!model.costPerInputToken || !model.costPerOutputToken) return 0;

    // Rough estimate: 1 char ≈ 0.25 tokens
    const estimatedInputTokens = task.length * 0.25;
    const estimatedOutputTokens = 500; // Assume 500 token response

    return (
      estimatedInputTokens * model.costPerInputToken +
      estimatedOutputTokens * model.costPerOutputToken
    );
  }

  private estimateLatency(model: ModelCapability): number {
    // Heuristic: larger models are slower
    const baseLatency = 1000; // 1s base
    const paramFactor = model.totalParams / 10e9; // 10B = 1x
    return baseLatency * paramFactor;
  }

  private updatePerformance(modelId: string, latency: number, tokens: number, success: boolean): void {
    const perf = this.modelPerformance.get(modelId) || {
      avgLatency: 0,
      avgTokensPerSec: 0,
      successRate: 1,
      callCount: 0,
    };

    const count = perf.callCount + 1;
    perf.avgLatency = (perf.avgLatency * perf.callCount + latency) / count;

    if (success && tokens > 0) {
      const tokensPerSec = tokens / (latency / 1000);
      perf.avgTokensPerSec = (perf.avgTokensPerSec * perf.callCount + tokensPerSec) / count;
    }

    perf.successRate = ((perf.successRate * perf.callCount) + (success ? 1 : 0)) / count;
    perf.callCount = count;

    this.modelPerformance.set(modelId, perf);
  }
}
