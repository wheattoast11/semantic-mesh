/**
 * Dynamic model types - inferred from endpoint responses
 * NO hardcoded models or pricing
 */

/**
 * Model capabilities inferred from endpoint metadata
 */
export interface ModelCapabilities {
  chat: boolean;
  completion: boolean;
  embeddings: boolean;
  vision: boolean;
  functionCalling: boolean;
  streaming: boolean;
  json: boolean;
}

/**
 * Model pricing - $0 for local, optional registry for cloud
 */
export interface ModelPricing {
  inputCostPer1K: number;
  outputCostPer1K: number;
  currency: string;
}

/**
 * Runtime model object created from endpoint
 */
export interface Model {
  id: string;
  name: string;
  provider: string;
  endpoint: string;

  // Metadata from /v1/models
  object?: string;
  created?: number;
  owned_by?: string;

  // Capabilities inferred from metadata
  capabilities: ModelCapabilities;

  // Technical specifications
  contextWindow: number;
  maxOutputTokens?: number;
  parameters?: number; // Model size in billions
  quantization?: string; // e.g., 'Q4_K_M', 'Q8_0'
  architecture?: string; // e.g., 'llama', 'mistral'

  // Pricing (defaults to $0 for local)
  pricing: ModelPricing;

  // Performance metadata
  tokensPerSecond?: number;
  latency?: number;

  // Additional metadata
  metadata?: Record<string, any>;
}

/**
 * OpenAI /v1/models endpoint response format
 * Reference: https://platform.openai.com/docs/api-reference/models
 */
export interface OpenAIModel {
  id: string;
  object: string;
  created: number;
  owned_by: string;
  permission?: any[];
  root?: string;
  parent?: string;
}

export interface OpenAIModelsResponse {
  object: 'list';
  data: OpenAIModel[];
}

/**
 * Extended model metadata from custom endpoints
 * LM Studio, Ollama, etc. may include additional fields
 */
export interface ExtendedModelMetadata {
  // LM Studio specific
  size?: number; // bytes
  digest?: string;
  details?: {
    parent_model?: string;
    format?: string;
    family?: string;
    families?: string[];
    parameter_size?: string; // e.g., "7B", "70B"
    quantization_level?: string; // e.g., "Q4_K_M"
  };

  // Ollama specific
  model?: string;
  modified_at?: string;

  // Generic metadata
  context_length?: number;
  capabilities?: string[];
  modality?: string[];
  max_tokens?: number;
  architecture?: string;
}

/**
 * Pricing registry for cloud models
 * Optional - can be updated at runtime
 */
export interface PricingRegistry {
  [modelId: string]: ModelPricing;
}

/**
 * Model factory configuration
 */
export interface ModelFactoryConfig {
  // Custom pricing registry for cloud models
  pricingRegistry?: PricingRegistry;

  // Default values for missing metadata
  defaults?: {
    contextWindow?: number;
    provider?: string;
    currency?: string;
  };

  // Capability inference rules
  inferCapabilities?: boolean; // Default: true

  // Timeout for endpoint requests
  timeout?: number; // Default: 5000ms
}
