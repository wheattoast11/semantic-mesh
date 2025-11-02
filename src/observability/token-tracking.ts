// Token tracking and cost estimation for LLM operations
import { v4 as uuidv4 } from 'uuid';
import type { Model } from '../factory/types.js';

/**
 * Model pricing configuration (per 1K tokens)
 * DYNAMIC - populated at runtime via registerModel()
 */
export interface ModelPricing {
  inputCostPer1K: number;
  outputCostPer1K: number;
  contextWindow: number;
}

/**
 * Entity type for cost tracking
 */
export type EntityType = 'agent' | 'task' | 'system';

/**
 * Token usage record
 */
export interface TokenUsage {
  id: string;
  entity_type: EntityType;
  entity_id?: string;
  model: string;
  tokens_input: number;
  tokens_output: number;
  estimated_cost: number;
  compute_time_ms?: number; // For local models
  created_at: Date;
  metadata?: Record<string, any>;
}

/**
 * Aggregated cost metrics
 */
export interface CostMetrics {
  total_tokens: number;
  total_cost: number;
  input_tokens: number;
  output_tokens: number;
  request_count: number;
  by_model: Record<string, {
    tokens: number;
    cost: number;
    requests: number;
  }>;
  by_entity: Record<string, {
    tokens: number;
    cost: number;
    requests: number;
  }>;
}

/**
 * Token counter using tiktoken-style estimation
 */
export class TokenCounter {
  /**
   * Calculate cost for token usage (delegates to CostCalculator)
   */
  static calculateCost(model: string, inputTokens: number, outputTokens: number): number {
    return CostCalculator.calculateCost(model, inputTokens, outputTokens);
  }

  /**
   * Estimate token count for text
   * Uses character-based heuristic: ~4 chars per token for English
   * For production, integrate tiktoken or provider-specific tokenizers
   */
  static estimateTokens(text: string, model?: string): number {
    if (!text) return 0;

    // More accurate estimation based on model
    if (model?.startsWith('gpt-')) {
      // GPT models: ~4 chars per token average
      return Math.ceil(text.length / 4);
    } else if (model?.startsWith('claude-')) {
      // Claude models: slightly different tokenization
      return Math.ceil(text.length / 3.8);
    }

    // Default heuristic
    return Math.ceil(text.length / 4);
  }

  /**
   * Count tokens in structured data
   */
  static estimateStructuredTokens(data: any, model?: string): number {
    const jsonString = JSON.stringify(data);
    return this.estimateTokens(jsonString, model);
  }

  /**
   * Estimate tokens for message array (chat format)
   */
  static estimateMessageTokens(messages: Array<{ role: string; content: string }>, model?: string): number {
    // Count tokens for each message plus overhead
    let total = 0;

    for (const msg of messages) {
      // Message overhead: ~4 tokens per message (role, formatting)
      total += 4;
      total += this.estimateTokens(msg.content, model);
    }

    // Add 3 tokens for reply priming
    total += 3;

    return total;
  }
}

/**
 * Cost calculator for LLM operations
 * DYNAMIC - uses runtime model registry instead of hardcoded pricing
 */
export class CostCalculator {
  private static modelRegistry: Map<string, ModelPricing> = new Map();

  /**
   * Register a model's pricing (call this after discovering models)
   */
  static registerModel(model: Model): void {
    this.modelRegistry.set(model.id, {
      inputCostPer1K: model.pricing.inputCostPer1K,
      outputCostPer1K: model.pricing.outputCostPer1K,
      contextWindow: model.contextWindow,
    });
  }

  /**
   * Register bulk models
   */
  static registerModels(models: Model[]): void {
    for (const model of models) {
      this.registerModel(model);
    }
  }

  /**
   * Register custom pricing (for models not discovered via endpoints)
   */
  static registerPricing(modelId: string, pricing: ModelPricing): void {
    this.modelRegistry.set(modelId, pricing);
  }

  /**
   * Get registered model pricing
   */
  static getPricing(modelId: string): ModelPricing | undefined {
    return this.modelRegistry.get(modelId);
  }

  /**
   * Calculate cost for token usage
   */
  static calculateCost(model: string, inputTokens: number, outputTokens: number): number {
    const pricing = this.modelRegistry.get(model);

    if (!pricing) {
      // Default to $0 for unknown models (assume local)
      console.warn(`Unknown model pricing: ${model}, defaulting to $0 (local model)`);
      return 0;
    }

    const inputCost = (inputTokens / 1000) * pricing.inputCostPer1K;
    const outputCost = (outputTokens / 1000) * pricing.outputCostPer1K;

    return inputCost + outputCost;
  }

  /**
   * Get model context window size
   */
  static getContextWindow(model: string): number {
    return this.modelRegistry.get(model)?.contextWindow || 4096;
  }

  /**
   * Check if request fits within context window
   */
  static fitsInContext(model: string, inputTokens: number, maxOutputTokens: number = 4096): boolean {
    const contextWindow = this.getContextWindow(model);
    return (inputTokens + maxOutputTokens) <= contextWindow;
  }

  /**
   * Estimate cost for a request before making it
   */
  static estimateRequestCost(
    model: string,
    inputText: string,
    estimatedOutputTokens: number = 1000
  ): number {
    const inputTokens = TokenCounter.estimateTokens(inputText, model);
    return this.calculateCost(model, inputTokens, estimatedOutputTokens);
  }

  /**
   * Clear all registered models (useful for testing)
   */
  static clearRegistry(): void {
    this.modelRegistry.clear();
  }

  /**
   * Get all registered model IDs
   */
  static getRegisteredModels(): string[] {
    return Array.from(this.modelRegistry.keys());
  }
}

/**
 * Token usage tracker
 */
export class TokenTracker {
  private storage: Array<TokenUsage> = [];
  private callbacks: Array<(usage: TokenUsage) => void> = [];

  /**
   * Register a model for cost tracking
   */
  registerModel(model: Model): void {
    CostCalculator.registerModel(model);
  }

  /**
   * Register multiple models
   */
  registerModels(models: Model[]): void {
    CostCalculator.registerModels(models);
  }

  /**
   * Register custom pricing
   */
  registerPricing(modelId: string, pricing: ModelPricing): void {
    CostCalculator.registerPricing(modelId, pricing);
  }

  /**
   * Get registered models
   */
  getRegisteredModels(): string[] {
    return CostCalculator.getRegisteredModels();
  }

  /**
   * Record token usage
   */
  record(usage: Omit<TokenUsage, 'id' | 'created_at' | 'estimated_cost'>): TokenUsage {
    const cost = CostCalculator.calculateCost(
      usage.model,
      usage.tokens_input,
      usage.tokens_output
    );

    const record: TokenUsage = {
      id: uuidv4(),
      ...usage,
      estimated_cost: cost,
      created_at: new Date(),
    };

    this.storage.push(record);

    // Notify callbacks
    for (const callback of this.callbacks) {
      try {
        callback(record);
      } catch (error) {
        console.error('Error in token tracking callback:', error);
      }
    }

    return record;
  }

  /**
   * Get all usage records
   */
  getRecords(filter?: {
    entity_type?: EntityType;
    entity_id?: string;
    model?: string;
    since?: Date;
  }): TokenUsage[] {
    let records = this.storage;

    if (filter) {
      if (filter.entity_type) {
        records = records.filter(r => r.entity_type === filter.entity_type);
      }
      if (filter.entity_id) {
        records = records.filter(r => r.entity_id === filter.entity_id);
      }
      if (filter.model) {
        records = records.filter(r => r.model === filter.model);
      }
      if (filter.since) {
        const sinceDate = filter.since;
        records = records.filter(r => r.created_at >= sinceDate);
      }
    }

    return records;
  }

  /**
   * Get aggregated metrics
   */
  getMetrics(filter?: {
    entity_type?: EntityType;
    entity_id?: string;
    since?: Date;
  }): CostMetrics {
    const records = this.getRecords(filter);

    const metrics: CostMetrics = {
      total_tokens: 0,
      total_cost: 0,
      input_tokens: 0,
      output_tokens: 0,
      request_count: records.length,
      by_model: {},
      by_entity: {},
    };

    for (const record of records) {
      metrics.total_tokens += record.tokens_input + record.tokens_output;
      metrics.total_cost += record.estimated_cost;
      metrics.input_tokens += record.tokens_input;
      metrics.output_tokens += record.tokens_output;

      // By model
      if (!metrics.by_model[record.model]) {
        metrics.by_model[record.model] = { tokens: 0, cost: 0, requests: 0 };
      }
      metrics.by_model[record.model].tokens += record.tokens_input + record.tokens_output;
      metrics.by_model[record.model].cost += record.estimated_cost;
      metrics.by_model[record.model].requests += 1;

      // By entity
      const entityKey = record.entity_id || 'system';
      if (!metrics.by_entity[entityKey]) {
        metrics.by_entity[entityKey] = { tokens: 0, cost: 0, requests: 0 };
      }
      metrics.by_entity[entityKey].tokens += record.tokens_input + record.tokens_output;
      metrics.by_entity[entityKey].cost += record.estimated_cost;
      metrics.by_entity[entityKey].requests += 1;
    }

    return metrics;
  }

  /**
   * Subscribe to token usage events
   */
  subscribe(callback: (usage: TokenUsage) => void): () => void {
    this.callbacks.push(callback);
    return () => {
      const index = this.callbacks.indexOf(callback);
      if (index > -1) {
        this.callbacks.splice(index, 1);
      }
    };
  }

  /**
   * Clear all records (useful for testing)
   */
  clear(): void {
    this.storage = [];
  }

  /**
   * Get total count of records
   */
  getRecordCount(): number {
    return this.storage.length;
  }
}

/**
 * Singleton instance for application-wide tracking
 */
export const globalTokenTracker = new TokenTracker();
