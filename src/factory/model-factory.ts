/**
 * Endpoint-Driven Model Factory
 *
 * Creates model objects from /v1/models endpoint responses.
 * The endpoint IS the source of truth - no hardcoded models or pricing.
 */

import type {
  Model,
  ModelCapabilities,
  ModelPricing,
  OpenAIModelsResponse,
  OpenAIModel,
  ExtendedModelMetadata,
  ModelFactoryConfig,
  PricingRegistry,
} from './types.js';

export class ModelFactory {
  private pricingRegistry: PricingRegistry;
  private config: Required<ModelFactoryConfig>;

  constructor(config: ModelFactoryConfig = {}) {
    this.pricingRegistry = config.pricingRegistry || {};
    this.config = {
      pricingRegistry: this.pricingRegistry,
      defaults: {
        contextWindow: 8192,
        provider: 'unknown',
        currency: 'USD',
        ...config.defaults,
      },
      inferCapabilities: config.inferCapabilities ?? true,
      timeout: config.timeout ?? 5000,
    };
  }

  /**
   * Create models from /v1/models endpoint
   */
  async createFromEndpoint(url: string): Promise<Model[]> {
    // Normalize URL
    const baseUrl = url.replace(/\/$/, '');
    const modelsUrl = baseUrl.includes('/v1/models')
      ? baseUrl
      : `${baseUrl}/v1/models`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

      const response = await fetch(modelsUrl, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = (await response.json()) as OpenAIModelsResponse;

      if (!data.data || !Array.isArray(data.data)) {
        throw new Error('Invalid response format: expected {object: "list", data: [...]}');
      }

      return data.data.map((modelData) => this.createModel(modelData, baseUrl));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to fetch models from ${modelsUrl}: ${message}`);
    }
  }

  /**
   * Create Model object from endpoint response
   */
  private createModel(data: OpenAIModel & ExtendedModelMetadata, endpoint: string): Model {
    const capabilities = this.inferCapabilities(data);
    const pricing = this.inferPricing(data);
    const contextWindow = this.inferContextWindow(data);
    const provider = this.inferProvider(data, endpoint);

    return {
      id: data.id,
      name: data.id,
      provider,
      endpoint,
      object: data.object,
      created: data.created,
      owned_by: data.owned_by,
      capabilities,
      contextWindow,
      maxOutputTokens: data.max_tokens,
      parameters: this.inferParameters(data),
      quantization: this.inferQuantization(data),
      architecture: this.inferArchitecture(data),
      pricing,
      tokensPerSecond: undefined, // Measured at runtime
      latency: undefined, // Measured at runtime
      metadata: this.extractMetadata(data),
    };
  }

  /**
   * Infer capabilities from model metadata
   */
  private inferCapabilities(data: OpenAIModel & ExtendedModelMetadata): ModelCapabilities {
    if (!this.config.inferCapabilities) {
      return {
        chat: true,
        completion: true,
        embeddings: false,
        vision: false,
        functionCalling: false,
        streaming: true,
        json: true,
      };
    }

    const id = data.id.toLowerCase();
    const capabilities = data.capabilities || [];
    const modality = data.modality || [];

    // Check explicit capabilities array
    const hasCapability = (cap: string) =>
      capabilities.some((c) => c.toLowerCase().includes(cap));

    // Embeddings models
    const isEmbedding =
      id.includes('embedding') ||
      id.includes('embed') ||
      hasCapability('embedding');

    // Vision models
    const isVision =
      id.includes('vision') ||
      id.includes('gpt-4v') ||
      id.includes('gpt-4-turbo') ||
      modality.includes('vision') ||
      modality.includes('image');

    // Function calling (most modern chat models support this)
    const supportsFunctionCalling =
      id.includes('gpt-4') ||
      id.includes('gpt-3.5') ||
      id.includes('claude') ||
      hasCapability('function') ||
      hasCapability('tool');

    return {
      chat: !isEmbedding,
      completion: !isEmbedding,
      embeddings: isEmbedding,
      vision: isVision,
      functionCalling: supportsFunctionCalling,
      streaming: !isEmbedding, // Most non-embedding models support streaming
      json: !isEmbedding, // Most modern models support JSON mode
    };
  }

  /**
   * Infer pricing from registry or default to $0 for local
   */
  private inferPricing(data: OpenAIModel & ExtendedModelMetadata): ModelPricing {
    // Check registry first
    if (this.pricingRegistry[data.id]) {
      return this.pricingRegistry[data.id];
    }

    // Check if it's a known cloud provider
    const ownedBy = data.owned_by?.toLowerCase() || '';
    const isCloud =
      ownedBy.includes('openai') ||
      ownedBy.includes('anthropic') ||
      ownedBy.includes('google') ||
      ownedBy.includes('cohere');

    if (isCloud) {
      console.warn(
        `Model ${data.id} appears to be a cloud model but has no pricing data. ` +
        `Add to pricingRegistry or use registerModel().`
      );
    }

    // Default to $0 for local models
    return {
      inputCostPer1K: 0,
      outputCostPer1K: 0,
      currency: this.config.defaults.currency,
    };
  }

  /**
   * Infer context window from metadata
   */
  private inferContextWindow(data: OpenAIModel & ExtendedModelMetadata): number {
    // Check explicit field
    if (data.context_length) {
      return data.context_length;
    }

    // Check max_tokens (often used for context window)
    if (data.max_tokens) {
      return data.max_tokens;
    }

    // Infer from model ID
    const id = data.id.toLowerCase();
    if (id.includes('32k')) return 32768;
    if (id.includes('16k')) return 16384;
    if (id.includes('128k')) return 128000;
    if (id.includes('200k')) return 200000;

    // Provider-specific defaults
    if (id.includes('claude')) return 200000;
    if (id.includes('gpt-4-turbo')) return 128000;
    if (id.includes('gpt-4')) return 8192;
    if (id.includes('gpt-3.5')) return 16385;

    return this.config.defaults.contextWindow;
  }

  /**
   * Infer provider from metadata or endpoint
   */
  private inferProvider(data: OpenAIModel & ExtendedModelMetadata, endpoint: string): string {
    // Check owned_by field
    if (data.owned_by && data.owned_by !== 'system') {
      return data.owned_by;
    }

    // Infer from model ID
    const id = data.id.toLowerCase();
    if (id.includes('gpt')) return 'openai';
    if (id.includes('claude')) return 'anthropic';
    if (id.includes('gemini')) return 'google';
    if (id.includes('command')) return 'cohere';
    if (id.includes('llama')) return 'meta';
    if (id.includes('mistral')) return 'mistralai';
    if (id.includes('mixtral')) return 'mistralai';

    // Infer from endpoint
    if (endpoint.includes('localhost') || endpoint.includes('127.0.0.1')) {
      return 'local';
    }
    if (endpoint.includes('lmstudio')) return 'lmstudio';
    if (endpoint.includes('ollama')) return 'ollama';
    if (endpoint.includes('openai')) return 'openai';
    if (endpoint.includes('anthropic')) return 'anthropic';

    return this.config.defaults.provider;
  }

  /**
   * Infer model parameters (size in billions) from metadata
   */
  private inferParameters(data: OpenAIModel & ExtendedModelMetadata): number | undefined {
    // Check explicit field
    if (data.details?.parameter_size) {
      const match = data.details.parameter_size.match(/(\d+\.?\d*)B/);
      if (match) {
        return parseFloat(match[1]);
      }
    }

    // Infer from model ID
    const id = data.id.toLowerCase();
    const patterns = [
      /(\d+\.?\d*)b/i,
      /-(\d+)b-/i,
      /:(\d+)b/i,
    ];

    for (const pattern of patterns) {
      const match = id.match(pattern);
      if (match) {
        return parseFloat(match[1]);
      }
    }

    return undefined;
  }

  /**
   * Infer quantization from metadata
   */
  private inferQuantization(data: OpenAIModel & ExtendedModelMetadata): string | undefined {
    // Check explicit field
    if (data.details?.quantization_level) {
      return data.details.quantization_level;
    }

    // Infer from model ID
    const id = data.id.toLowerCase();
    const quantPatterns = [
      /q(\d+)_k_[sml]/i, // Q4_K_M, Q8_K_S
      /q(\d+)_\d+/i,     // Q4_0, Q8_0
      /q(\d+)/i,         // Q4, Q8
      /fp16/i,
      /fp32/i,
    ];

    for (const pattern of quantPatterns) {
      const match = id.match(pattern);
      if (match) {
        return match[0].toUpperCase();
      }
    }

    return undefined;
  }

  /**
   * Infer architecture from metadata
   */
  private inferArchitecture(data: OpenAIModel & ExtendedModelMetadata): string | undefined {
    // Check explicit fields
    if (data.architecture) return data.architecture;
    if (data.details?.family) return data.details.family;
    if (data.details?.families?.[0]) return data.details.families[0];

    // Infer from model ID
    const id = data.id.toLowerCase();
    if (id.includes('llama')) return 'llama';
    if (id.includes('mistral')) return 'mistral';
    if (id.includes('mixtral')) return 'mixtral';
    if (id.includes('gpt')) return 'gpt';
    if (id.includes('claude')) return 'claude';
    if (id.includes('gemini')) return 'gemini';
    if (id.includes('phi')) return 'phi';
    if (id.includes('qwen')) return 'qwen';

    return undefined;
  }

  /**
   * Extract additional metadata
   */
  private extractMetadata(data: OpenAIModel & ExtendedModelMetadata): Record<string, any> {
    const metadata: Record<string, any> = {};

    if (data.size) metadata.size_bytes = data.size;
    if (data.digest) metadata.digest = data.digest;
    if (data.modified_at) metadata.modified_at = data.modified_at;
    if (data.details) metadata.details = data.details;
    if (data.permission) metadata.permission = data.permission;
    if (data.root) metadata.root = data.root;
    if (data.parent) metadata.parent = data.parent;

    return metadata;
  }

  /**
   * Register pricing for a model
   */
  registerPricing(modelId: string, pricing: ModelPricing): void {
    this.pricingRegistry[modelId] = pricing;
  }

  /**
   * Bulk register pricing from registry
   */
  registerPricingBulk(registry: PricingRegistry): void {
    Object.assign(this.pricingRegistry, registry);
  }

  /**
   * Get current pricing registry
   */
  getPricingRegistry(): PricingRegistry {
    return { ...this.pricingRegistry };
  }

  /**
   * Update model with runtime performance data
   */
  updatePerformance(model: Model, tokensPerSecond?: number, latency?: number): Model {
    return {
      ...model,
      tokensPerSecond,
      latency,
    };
  }

  /**
   * Create model from custom data (bypass endpoint)
   */
  createCustomModel(data: Partial<Model> & { id: string; endpoint: string }): Model {
    return {
      name: data.id,
      provider: data.provider || this.config.defaults.provider,
      capabilities: data.capabilities || {
        chat: true,
        completion: true,
        embeddings: false,
        vision: false,
        functionCalling: false,
        streaming: true,
        json: true,
      },
      contextWindow: data.contextWindow || this.config.defaults.contextWindow,
      pricing: data.pricing || {
        inputCostPer1K: 0,
        outputCostPer1K: 0,
        currency: this.config.defaults.currency,
      },
      ...data,
    } as Model;
  }
}
