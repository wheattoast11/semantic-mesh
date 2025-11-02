/**
 * Type definitions for LLM and ModelRouter
 */

export interface ModelCapability {
  id: string;                    // Model identifier (e.g., "qwen-4b", "deepseek-32b")
  name: string;                  // Display name
  provider: 'lmstudio' | 'openai' | 'anthropic';
  totalParams: number;           // Total parameter count (e.g., 120e9 for 120B)
  activeParams?: number;         // Active params for MoE models (e.g., 10e9)
  contextWindow: number;         // Max context tokens
  costPerInputToken?: number;    // For cloud models (USD per token)
  costPerOutputToken?: number;   // For cloud models (USD per token)
  capabilities: string[];        // ['code', 'vision', 'function-calling', etc.]
  complexity: 'simple' | 'medium' | 'complex';  // Complexity tier
}

export interface ModelSelection {
  model: ModelCapability;
  reasoning: string;             // Why this model was chosen
  estimatedComplexity: number;   // 0-1 scale
  estimatedCost: number;         // Estimated cost in USD
  estimatedLatency: number;      // Estimated latency in ms
}

export interface LLMRequest {
  prompt: string;
  messages?: Array<{role: string; content: string}>;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
}

export interface LLMResponse {
  content: string;
  tokensUsed: {
    input: number;
    output: number;
    total: number;
  };
  latency: number;
  model: string;
}

export interface LMStudioListResponse {
  data: LMStudioModelInfo[];
}

export interface LMStudioModelInfo {
  id: string;
  object: string;
  owned_by?: string;
  context_length?: number;
  architecture?: {
    modality?: string;
    tokenizer?: string;
    instruction_format?: string;
  };
}

export interface LMStudioCompletionRequest {
  model: string;
  messages: Array<{role: string; content: string}>;
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
}

export interface LMStudioCompletionResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: string;
      content: string;
    };
    finish_reason: string;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface LMStudioStreamChunk {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: {
      role?: string;
      content?: string;
    };
    finish_reason: string | null;
  }>;
}
