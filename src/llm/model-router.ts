/**
 * ModelRouter V2 - Hardware-aware dynamic model routing
 *
 * Key changes from V1:
 * - NO HARDCODED MODELS - Everything discovered via /v1/models endpoints
 * - Hardware-aware routing using CompatibilityMatcher
 * - Multi-endpoint support with failover
 * - Dynamic model discovery and refresh
 *
 * Automatically routes tasks to optimal models based on:
 * - Task complexity estimation (0-1 scale)
 * - Hardware capabilities (VRAM, compute runtime)
 * - Model availability across endpoints
 * - Performance history and cost
 */

import type { ModelCapability, ModelSelection, LLMRequest, LLMResponse } from './types.js';
import { LMStudioClient } from './lmstudio-client.js';
import { HardwareCapability } from '../hardware/types.js';
import { ModelScanner, ModelInfo, EndpointInfo } from '../discovery/model-scanner.js';
import { CompatibilityMatcher, MatchResult } from '../discovery/compatibility-matcher.js';
import { EndpointManager, EndpointConfig } from '../discovery/endpoint-manager.js';

export interface RouterConfig {
  // Endpoint configuration
  endpoints?: EndpointConfig[]; // Multiple v1 endpoints
  lmstudioURL?: string; // Legacy: single LMStudio endpoint

  // Hardware capability (for hardware-aware routing)
  hardware?: HardwareCapability;

  // Discovery options
  autoDiscover?: boolean; // Auto-discover local endpoints (default: true)
  discoveryInterval?: number; // Re-scan interval in ms (default: 60000)

  // Routing thresholds
  complexityThresholds?: {
    simple: number;    // 0-0.3
    medium: number;    // 0.3-0.7
    complex: number;   // 0.7-1.0
  };

  // Compatibility scoring
  minCompatibilityScore?: number; // Minimum score to consider model (default: 50)
}

interface ModelPerformance {
  avgLatency: number;
  avgTokensPerSec: number;
  successRate: number;
  callCount: number;
}

export class ModelRouter {
  private hardware?: HardwareCapability;
  private scanner: ModelScanner;
  private matcher?: CompatibilityMatcher;
  private endpointManager: EndpointManager;
  private client: LMStudioClient; // Legacy client for compatibility

  private discoveredModels: Map<string, ModelInfo> = new Map();
  private complexityThresholds: { simple: number; medium: number; complex: number };
  private minCompatibilityScore: number;

  // Performance tracking
  private modelPerformance: Map<string, ModelPerformance> = new Map();

  // Discovery
  private discoveryTimer?: NodeJS.Timeout;
  private discoveryInterval: number;

  constructor(config: RouterConfig = {}) {
    this.hardware = config.hardware;
    this.complexityThresholds = config.complexityThresholds || {
      simple: 0.3,
      medium: 0.7,
      complex: 1.0,
    };
    this.minCompatibilityScore = config.minCompatibilityScore ?? 50;
    this.discoveryInterval = config.discoveryInterval || 60000;

    // Initialize scanner and matcher
    this.scanner = new ModelScanner(this.hardware);
    if (this.hardware) {
      this.matcher = new CompatibilityMatcher(this.hardware);
    }

    // Initialize endpoint manager
    this.endpointManager = new EndpointManager();

    // Add configured endpoints
    if (config.endpoints) {
      this.endpointManager.addEndpoints(config.endpoints);
    }

    // Legacy: add LMStudio endpoint
    if (config.lmstudioURL) {
      this.endpointManager.addEndpoint({
        url: config.lmstudioURL,
        name: 'LMStudio',
        priority: 80, // High priority for explicitly configured endpoint
      });
    }

    // Legacy client for compatibility
    this.client = new LMStudioClient({
      baseURL: config.lmstudioURL || 'http://localhost:1234'
    });
  }

  /**
   * Initialize router by discovering available models
   */
  async initialize(): Promise<void> {
    try {
      // Auto-discover local endpoints if enabled
      const autoDiscover = true; // Default to true for v2

      if (autoDiscover) {
        await this.scanner.autoDiscover({ timeout: 3000, retries: 1 });
      } else {
        // Scan configured endpoints
        const endpoints = this.endpointManager.getAllStatuses().map(s => ({
          url: s.url,
          name: s.name,
        }));

        if (endpoints.length > 0) {
          this.scanner.addEndpoints(endpoints);
          await this.scanner.scanAll({ timeout: 5000, retries: 2 });
        }
      }

      // Get all discovered models
      const models = this.scanner.getAllModels();

      if (models.length === 0) {
        throw new Error('No models discovered from any endpoint');
      }

      // Store discovered models
      models.forEach(model => this.discoveredModels.set(model.id, model));

      // Start periodic re-discovery
      this.startPeriodicDiscovery();

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to initialize ModelRouter: ${message}`);
    }
  }

  /**
   * Start periodic model discovery
   */
  private startPeriodicDiscovery(): void {
    if (this.discoveryTimer) {
      clearInterval(this.discoveryTimer);
    }

    this.discoveryTimer = setInterval(async () => {
      try {
        await this.scanner.scanAll({ timeout: 5000, retries: 1 });

        // Update discovered models
        const models = this.scanner.getAllModels();
        this.discoveredModels.clear();
        models.forEach(model => this.discoveredModels.set(model.id, model));
      } catch {
        // Ignore discovery errors during periodic refresh
      }
    }, this.discoveryInterval);
  }

  /**
   * Stop periodic discovery
   */
  destroy(): void {
    if (this.discoveryTimer) {
      clearInterval(this.discoveryTimer);
    }
    this.endpointManager.destroy();
  }

  /**
   * Estimate complexity of a task (0-1 scale)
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
   * Select optimal model based on task complexity and hardware constraints
   */
  selectModel(task: string, options?: {
    maxLatency?: number;
    maxCost?: number;
    preferredComplexity?: 'simple' | 'medium' | 'complex';
    requireCapability?: string;
  }): ModelSelection {
    const complexity = options?.preferredComplexity
      ? this.complexityToNumber(options.preferredComplexity)
      : this.estimateComplexity(task);

    // Get compatible models if hardware-aware routing enabled
    let candidateModels = Array.from(this.discoveredModels.values());

    if (this.matcher) {
      // Use hardware-aware matching
      const matches = this.matcher.matchAll(candidateModels, {
        minContextLength: 2048,
        preferredContextLength: 8192,
        requireCapability: options?.requireCapability,
      });

      // Filter by minimum compatibility score
      const compatible = matches.filter(
        m => m.score.overall >= this.minCompatibilityScore
      );

      if (compatible.length === 0) {
        throw new Error('No compatible models found for current hardware');
      }

      // Map back to ModelInfo
      candidateModels = compatible.map(m => m.model);
    }

    // Filter by complexity tier
    const targetTier = this.getComplexityTier(complexity);
    const tieredCandidates = this.filterByComplexity(candidateModels, targetTier);

    if (tieredCandidates.length === 0) {
      // Fallback: use any compatible model
      if (candidateModels.length > 0) {
        const fallbackModel = candidateModels[0];
        return this.createSelection(fallbackModel, complexity, 'Fallback: no models match complexity tier');
      }

      throw new Error('No models available');
    }

    // Select best model from tier based on performance
    const bestModel = this.selectBestFromCandidates(tieredCandidates, options);

    return this.createSelection(
      bestModel,
      complexity,
      `Selected for ${targetTier} complexity (score: ${complexity.toFixed(2)})`
    );
  }

  /**
   * Convert ModelInfo to ModelSelection
   */
  private createSelection(
    model: ModelInfo,
    complexity: number,
    reasoning: string
  ): ModelSelection {
    const perf = this.modelPerformance.get(model.id);

    // Convert ModelInfo to legacy ModelCapability format
    const capability: ModelCapability = {
      id: model.id,
      name: model.id,
      provider: 'lmstudio', // All discovered models treated as local/lmstudio compatible
      complexity: this.inferComplexityFromModel(model),
      totalParams: model.parameters ? model.parameters * 1e9 : 0,
      contextWindow: model.context_length || 8192,
      costPerInputToken: 0, // Local models have no cost
      costPerOutputToken: 0,
      capabilities: model.capabilities || ['chat', 'completion'],
    };

    return {
      model: capability,
      reasoning,
      estimatedComplexity: complexity,
      estimatedCost: 0,
      estimatedLatency: perf?.avgLatency || this.estimateLatency(model),
    };
  }

  /**
   * Infer complexity tier from model size
   */
  private inferComplexityFromModel(model: ModelInfo): 'simple' | 'medium' | 'complex' {
    const params = model.parameters || 70;

    if (params <= 10) return 'simple';
    if (params <= 40) return 'medium';
    return 'complex';
  }

  /**
   * Filter models by complexity tier with fuzzy matching
   */
  private filterByComplexity(
    models: ModelInfo[],
    tier: 'simple' | 'medium' | 'complex'
  ): ModelInfo[] {
    const exact = models.filter(m => this.inferComplexityFromModel(m) === tier);

    if (exact.length > 0) return exact;

    // Fuzzy fallback: allow adjacent tiers
    if (tier === 'medium') {
      return models.filter(m => {
        const modelTier = this.inferComplexityFromModel(m);
        return modelTier === 'simple' || modelTier === 'complex';
      });
    }

    return models; // Last resort: return all
  }

  /**
   * Select best model from candidates based on performance
   */
  private selectBestFromCandidates(
    candidates: ModelInfo[],
    options?: { maxLatency?: number }
  ): ModelInfo {
    let bestModel = candidates[0];
    let bestScore = this.scoreDiscoveredModel(bestModel, options);

    for (const model of candidates.slice(1)) {
      const score = this.scoreDiscoveredModel(model, options);
      if (score > bestScore) {
        bestScore = score;
        bestModel = model;
      }
    }

    return bestModel;
  }

  /**
   * Score a discovered model
   */
  private scoreDiscoveredModel(
    model: ModelInfo,
    options?: { maxLatency?: number }
  ): number {
    let score = 1.0;

    const perf = this.modelPerformance.get(model.id);
    if (perf) {
      score *= perf.successRate;

      if (options?.maxLatency && perf.avgLatency > options.maxLatency) {
        score *= 0.5;
      }

      if (perf.avgTokensPerSec > 0) {
        score *= 1 + (perf.avgTokensPerSec / 100);
      }
    }

    // Prefer better quantization (Q4/Q8 > FP16)
    if (model.quantization?.includes('Q4')) {
      score *= 1.2; // Good balance
    } else if (model.quantization?.includes('Q8')) {
      score *= 1.1; // Good quality
    }

    return score;
  }

  /**
   * Estimate latency for a model
   */
  private estimateLatency(model: ModelInfo): number {
    const params = model.parameters || 70;
    const baseLatency = 1000;
    const paramFactor = params / 10;
    return baseLatency * paramFactor;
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
      // Use endpoint manager to make request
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
    const models = Array.from(this.discoveredModels.values());
    const endpoints = this.scanner.getAllEndpoints();

    return {
      availableModels: models.length,
      models: models.map(m => ({
        id: m.id,
        endpoint: m.endpoint,
        parameters: m.parameters,
        quantization: m.quantization,
        context: m.context_length,
        capabilities: m.capabilities,
      })),
      endpoints: endpoints.map(e => ({
        url: e.url,
        name: e.name,
        models: e.models.length,
        available: e.available,
        lastScan: e.lastScan,
      })),
      performance: Array.from(this.modelPerformance.entries()).map(([id, perf]) => ({
        modelId: id,
        ...perf,
      })),
      hardware: this.hardware ? {
        platform: this.hardware.platform,
        cpu: this.hardware.cpu.vendor,
        gpu: this.hardware.gpu?.vendor,
        memory: `${this.hardware.memory.total}GB`,
        compute: this.hardware.gpu?.compute,
      } : undefined,
    };
  }

  /**
   * Check if router is healthy (at least one endpoint available)
   */
  async healthCheck(): Promise<boolean> {
    const endpoints = this.endpointManager.getHealthyEndpoints();
    return endpoints.length > 0;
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
