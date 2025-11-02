/**
 * Model Discovery Scanner for Zero agent
 * Dynamically discovers models from OpenAI v1 compatible endpoints
 *
 * NO HARDCODED MODELS - Everything discovered via /v1/models endpoints
 */

import { HardwareCapability } from '../hardware/types.js';

export interface ModelInfo {
  id: string; // Model identifier
  object: 'model'; // OpenAI v1 spec
  created?: number; // Unix timestamp
  owned_by?: string; // Provider/owner

  // Extended metadata (from model details)
  context_length?: number; // Maximum context window
  max_tokens?: number; // Alias for context_length
  parameters?: number; // Model size (e.g., 7B, 70B)
  quantization?: string; // e.g., "Q4_0", "Q8_0", "FP16"
  family?: string; // e.g., "llama", "qwen", "mistral"

  // Runtime metadata
  endpoint: string; // Which endpoint provided this model
  available: boolean; // Currently loaded/available
  capabilities?: string[]; // e.g., ["chat", "completion", "embeddings"]
}

export interface EndpointInfo {
  url: string;
  name: string; // e.g., "LMStudio", "Ollama", "vLLM"
  models: ModelInfo[];
  available: boolean;
  lastScan?: Date;
  error?: string;
}

export interface ScanOptions {
  timeout?: number; // Timeout in ms (default: 5000)
  retries?: number; // Number of retries (default: 2)
  includeMeta?: boolean; // Fetch extended metadata (default: true)
}

export class ModelScanner {
  private endpoints: Map<string, EndpointInfo> = new Map();
  private hardware?: HardwareCapability;

  constructor(hardware?: HardwareCapability) {
    this.hardware = hardware;
  }

  /**
   * Add an endpoint to scan
   */
  addEndpoint(url: string, name?: string): void {
    if (!this.endpoints.has(url)) {
      this.endpoints.set(url, {
        url,
        name: name || this.inferEndpointName(url),
        models: [],
        available: false,
      });
    }
  }

  /**
   * Add multiple endpoints
   */
  addEndpoints(endpoints: Array<{ url: string; name?: string }>): void {
    endpoints.forEach((ep) => this.addEndpoint(ep.url, ep.name));
  }

  /**
   * Scan a single endpoint for available models
   */
  async scanEndpoint(url: string, options: ScanOptions = {}): Promise<EndpointInfo> {
    const timeout = options.timeout || 5000;
    const retries = options.retries ?? 2;
    const includeMeta = options.includeMeta ?? true;

    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        try {
          // Fetch /v1/models endpoint
          const modelsURL = this.normalizeURL(url, '/v1/models');
          const response = await fetch(modelsURL, {
            signal: controller.signal,
            headers: {
              'Accept': 'application/json',
            },
          });

          clearTimeout(timeoutId);

          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }

          const data = await response.json() as any;

          // Parse models from OpenAI v1 format
          const models: ModelInfo[] = [];

          if (data.data && Array.isArray(data.data)) {
            for (const model of data.data) {
              const modelInfo: ModelInfo = {
                id: model.id,
                object: 'model',
                created: model.created,
                owned_by: model.owned_by,
                endpoint: url,
                available: true,
              };

              // Extract metadata if available
              if (includeMeta) {
                await this.enrichModelInfo(modelInfo, url, timeout);
              }

              models.push(modelInfo);
            }
          }

          // Update endpoint info
          const endpointInfo: EndpointInfo = {
            url,
            name: this.endpoints.get(url)?.name || this.inferEndpointName(url),
            models,
            available: true,
            lastScan: new Date(),
          };

          this.endpoints.set(url, endpointInfo);
          return endpointInfo;
        } finally {
          clearTimeout(timeoutId);
        }
      } catch (error: any) {
        lastError = error as Error;

        // Don't retry on abort
        if (error.name === 'AbortError') {
          break;
        }

        // Wait before retry
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
        }
      }
    }

    // All retries failed
    const endpointInfo: EndpointInfo = {
      url,
      name: this.endpoints.get(url)?.name || this.inferEndpointName(url),
      models: [],
      available: false,
      lastScan: new Date(),
      error: lastError?.message || 'Unknown error',
    };

    this.endpoints.set(url, endpointInfo);
    return endpointInfo;
  }

  /**
   * Scan all registered endpoints
   */
  async scanAll(options: ScanOptions = {}): Promise<EndpointInfo[]> {
    const urls = Array.from(this.endpoints.keys());
    const results = await Promise.all(
      urls.map((url) => this.scanEndpoint(url, options))
    );
    return results;
  }

  /**
   * Enrich model info with extended metadata
   */
  private async enrichModelInfo(
    model: ModelInfo,
    endpointURL: string,
    timeout: number
  ): Promise<void> {
    try {
      // Try to get model details from /v1/models/{id} if supported
      const modelDetailURL = this.normalizeURL(endpointURL, `/v1/models/${model.id}`);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeout);

      const response = await fetch(modelDetailURL, {
        signal: controller.signal,
        headers: { 'Accept': 'application/json' },
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const details = await response.json() as any;

        // Extract extended metadata
        if (details.context_length) model.context_length = details.context_length;
        if (details.max_tokens) model.max_tokens = details.max_tokens;
        if (details.parameters) model.parameters = details.parameters;
        if (details.quantization) model.quantization = details.quantization;

        // Infer from model ID if not provided
        this.inferModelMetadata(model);
      }
    } catch {
      // Endpoint doesn't support model details, just infer from ID
      this.inferModelMetadata(model);
    }
  }

  /**
   * Infer model metadata from model ID
   * e.g., "llama-3.3-70b-instruct-q4_0" -> family: llama, parameters: 70B, quantization: Q4_0
   */
  private inferModelMetadata(model: ModelInfo): void {
    const id = model.id.toLowerCase();

    // Infer family
    if (id.includes('llama')) model.family = 'llama';
    else if (id.includes('qwen')) model.family = 'qwen';
    else if (id.includes('mistral')) model.family = 'mistral';
    else if (id.includes('mixtral')) model.family = 'mixtral';
    else if (id.includes('deepseek')) model.family = 'deepseek';
    else if (id.includes('gemma')) model.family = 'gemma';
    else if (id.includes('phi')) model.family = 'phi';
    else if (id.includes('granite')) model.family = 'granite';

    // Infer parameter count (e.g., "7b", "70b", "3.3b")
    const paramMatch = id.match(/(\d+\.?\d*)b/);
    if (paramMatch) {
      model.parameters = parseFloat(paramMatch[1]);
    }

    // Infer quantization
    const quantMatch = id.match(/(q\d+_\d+|fp\d+|int\d+)/i);
    if (quantMatch) {
      model.quantization = quantMatch[1].toUpperCase();
    }

    // Infer capabilities from ID
    const capabilities: string[] = [];
    if (id.includes('instruct') || id.includes('chat')) capabilities.push('chat');
    if (id.includes('embed')) capabilities.push('embeddings');
    if (!id.includes('embed')) capabilities.push('completion'); // Default for non-embedding models

    if (capabilities.length > 0) {
      model.capabilities = capabilities;
    }

    // Infer context length from common patterns
    if (!model.context_length) {
      if (id.includes('128k')) model.context_length = 128000;
      else if (id.includes('32k')) model.context_length = 32000;
      else if (id.includes('16k')) model.context_length = 16000;
      else if (id.includes('8k')) model.context_length = 8000;
      else if (id.includes('4k')) model.context_length = 4096;
      // Default based on family
      else if (model.family === 'llama') model.context_length = 8192;
      else if (model.family === 'qwen') model.context_length = 32768;
      else if (model.family === 'mistral') model.context_length = 32768;
    }
  }

  /**
   * Normalize URL to include path
   */
  private normalizeURL(baseURL: string, path: string): string {
    const base = baseURL.endsWith('/') ? baseURL.slice(0, -1) : baseURL;
    const p = path.startsWith('/') ? path : `/${path}`;
    return `${base}${p}`;
  }

  /**
   * Infer endpoint name from URL
   */
  private inferEndpointName(url: string): string {
    const parsed = new URL(url);
    const hostname = parsed.hostname;

    if (hostname.includes('localhost') || hostname === '127.0.0.1') {
      // Infer from port
      const port = parsed.port;
      if (port === '1234') return 'LMStudio';
      if (port === '11434') return 'Ollama';
      if (port === '8000') return 'vLLM';
      if (port === '7331') return 'Zero';
      return `Local:${port}`;
    }

    return hostname;
  }

  /**
   * Get all discovered models across all endpoints
   */
  getAllModels(): ModelInfo[] {
    const models: ModelInfo[] = [];
    for (const endpoint of this.endpoints.values()) {
      if (endpoint.available) {
        models.push(...endpoint.models);
      }
    }
    return models;
  }

  /**
   * Get models filtered by capability
   */
  getModelsByCapability(capability: string): ModelInfo[] {
    return this.getAllModels().filter(
      (model) => model.capabilities?.includes(capability)
    );
  }

  /**
   * Get models that can fit in available hardware
   */
  getCompatibleModels(): ModelInfo[] {
    if (!this.hardware) {
      return this.getAllModels();
    }

    const availableVRAM = this.hardware.memory.isUnified
      ? this.hardware.memory.total * 0.75 // Conservative estimate
      : (this.hardware.gpu?.vram || 0);

    return this.getAllModels().filter((model) => {
      if (!model.parameters) return true; // Unknown size, assume compatible

      // Rough estimate: Parameter count * bytes per param
      // Q4_0 = ~0.5 bytes/param, Q8_0 = ~1 byte/param, FP16 = ~2 bytes/param
      let bytesPerParam = 2; // Default to FP16
      if (model.quantization?.includes('Q4')) bytesPerParam = 0.5;
      else if (model.quantization?.includes('Q8')) bytesPerParam = 1;
      else if (model.quantization?.includes('Q5')) bytesPerParam = 0.625;
      else if (model.quantization?.includes('Q6')) bytesPerParam = 0.75;

      const estimatedVRAM = model.parameters * bytesPerParam;
      return estimatedVRAM <= availableVRAM;
    });
  }

  /**
   * Get endpoint info
   */
  getEndpoint(url: string): EndpointInfo | undefined {
    return this.endpoints.get(url);
  }

  /**
   * Get all endpoints
   */
  getAllEndpoints(): EndpointInfo[] {
    return Array.from(this.endpoints.values());
  }

  /**
   * Get available endpoints (successfully scanned)
   */
  getAvailableEndpoints(): EndpointInfo[] {
    return this.getAllEndpoints().filter((ep) => ep.available);
  }

  /**
   * Clear all endpoints
   */
  clear(): void {
    this.endpoints.clear();
  }

  /**
   * Auto-discover common local endpoints
   */
  async autoDiscover(options: ScanOptions = {}): Promise<EndpointInfo[]> {
    // Common local endpoints
    const commonEndpoints = [
      { url: 'http://localhost:1234', name: 'LMStudio' },
      { url: 'http://localhost:11434', name: 'Ollama' },
      { url: 'http://localhost:8000', name: 'vLLM' },
      { url: 'http://localhost:5000', name: 'Text Generation WebUI' },
      { url: 'http://127.0.0.1:1234', name: 'LMStudio (127.0.0.1)' },
    ];

    this.addEndpoints(commonEndpoints);

    // Check environment variables
    if (process.env.LMSTUDIO_URL) {
      this.addEndpoint(process.env.LMSTUDIO_URL, 'LMStudio (env)');
    }
    if (process.env.OLLAMA_URL) {
      this.addEndpoint(process.env.OLLAMA_URL, 'Ollama (env)');
    }
    if (process.env.OPENAI_BASE_URL) {
      this.addEndpoint(process.env.OPENAI_BASE_URL, 'OpenAI Compatible (env)');
    }

    return this.scanAll(options);
  }
}
