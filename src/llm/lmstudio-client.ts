/**
 * LMStudio Client - OpenAI-compatible local inference
 *
 * Connects to LMStudio's local server (default: http://localhost:1234)
 * Supports model discovery, completions, and streaming
 */

import type {
  ModelCapability,
  LLMRequest,
  LLMResponse,
  LMStudioListResponse,
  LMStudioModelInfo,
  LMStudioCompletionRequest,
  LMStudioCompletionResponse,
  LMStudioStreamChunk,
} from './types.js';

export interface LMStudioConfig {
  baseURL: string;               // Default: http://localhost:1234
  timeout?: number;              // Request timeout in ms
}

export class LMStudioClient {
  private baseURL: string;
  private timeout: number;

  constructor(config: LMStudioConfig = { baseURL: 'http://localhost:1234' }) {
    this.baseURL = config.baseURL || 'http://localhost:1234';
    this.timeout = config.timeout || 60000;
  }

  /**
   * List available models from LMStudio
   */
  async listModels(): Promise<ModelCapability[]> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(`${this.baseURL}/v1/models`, {
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`LMStudio API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json() as LMStudioListResponse;

      // Filter out embedding models and map to ModelCapability
      return data.data
        .filter((model: LMStudioModelInfo) => !model.id.includes('embedding'))
        .map((model: LMStudioModelInfo) => this.parseModelCapability(model));
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`LMStudio request timeout after ${this.timeout}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Send completion request to LMStudio
   */
  async completion(request: LLMRequest, model: string): Promise<LLMResponse> {
    const startTime = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const body: LMStudioCompletionRequest = {
        model,
        messages: request.messages || [{ role: 'user', content: request.prompt }],
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens ?? 2048,
        stream: false,
      };

      const response = await fetch(`${this.baseURL}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`LMStudio completion error: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const data = await response.json() as LMStudioCompletionResponse;
      const latency = Date.now() - startTime;

      return {
        content: data.choices[0].message.content,
        tokensUsed: {
          input: data.usage.prompt_tokens,
          output: data.usage.completion_tokens,
          total: data.usage.total_tokens,
        },
        latency,
        model: data.model,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`LMStudio completion timeout after ${this.timeout}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Stream completion from LMStudio
   */
  async *streamCompletion(request: LLMRequest, model: string): AsyncGenerator<string> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const body: LMStudioCompletionRequest = {
        model,
        messages: request.messages || [{ role: 'user', content: request.prompt }],
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens ?? 2048,
        stream: true,
      };

      const response = await fetch(`${this.baseURL}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errorText = await response.text();
        throw new Error(`LMStudio stream error: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');

        // Keep the last incomplete line in the buffer
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;

          const data = trimmed.slice(6);
          if (data === '[DONE]') return;

          try {
            const parsed = JSON.parse(data) as LMStudioStreamChunk;
            const content = parsed.choices[0]?.delta?.content;
            if (content) yield content;
          } catch (e) {
            // Skip invalid JSON chunks
          }
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`LMStudio stream timeout after ${this.timeout}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Health check for LMStudio connection
   */
  async healthCheck(): Promise<boolean> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(`${this.baseURL}/v1/models`, {
        signal: controller.signal,
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Parse LMStudio model info into ModelCapability
   */
  private parseModelCapability(model: LMStudioModelInfo): ModelCapability {
    const id = model.id;
    const name = model.id; // LMStudio doesn't provide display names

    // Estimate parameters from model name
    const totalParams = this.estimateParamsFromName(id);
    const contextWindow = model.context_length || 8192;

    return {
      id,
      name,
      provider: 'lmstudio',
      totalParams,
      contextWindow,
      capabilities: ['code', 'chat'], // Default capabilities
      complexity: this.guessComplexityTier(totalParams),
    };
  }

  /**
   * Extract parameter count from model name
   * Examples: "qwen2.5-coder-7b-instruct" -> 7e9
   *           "deepseek-32b" -> 32e9
   */
  private estimateParamsFromName(name: string): number {
    const match = name.match(/(\d+)[bB]/);
    if (match) {
      return parseInt(match[1]) * 1e9; // Convert to actual count
    }
    return 7e9; // Default to 7B
  }

  /**
   * Guess complexity tier based on parameter count
   */
  private guessComplexityTier(params: number): 'simple' | 'medium' | 'complex' {
    if (params < 10e9) return 'simple';      // <10B
    if (params < 40e9) return 'medium';      // 10B-40B
    return 'complex';                         // 40B+
  }
}
