// Local embeddings using transformers.js with hash fallback
import type { EmbeddingProvider, EmbeddingModelType, ModelInfo, EmbeddingModelConfig } from './types.js';
import { EMBEDDING_MODELS } from './types.js';
import { CircuitBreaker, DEFAULT_CIRCUIT_CONFIG } from '../core/circuit-breaker.js';
import { withRetry, DEFAULT_RETRY_POLICY, isRetryableError } from '../core/retry.js';

let pipeline: any = null;
let transformersAvailable = false;

async function tryLoadTransformers() {
  try {
    const transformers = await import('@huggingface/transformers' as any);

    // Configure single-threaded mode to avoid mutex lock errors on macOS
    if (transformers.env) {
      transformers.env.backends.onnx.wasm.numThreads = 1;
      console.log('⚙️  Configured transformers.js for single-threaded mode (macOS compatibility)');
    }

    pipeline = transformers.pipeline;
    return true;
  } catch {
    return false;
  }
}

interface CacheEntry {
  value: number[];
  timestamp: number;
}

export interface LocalEmbeddingsOptions {
  modelType?: EmbeddingModelType;
  customModelName?: string;
  customDimensions?: number;
  maxCacheSize?: number;
  evictionBatchSize?: number;
}

export class LocalEmbeddings implements EmbeddingProvider {
  private model: any = null;
  private cache = new Map<string, CacheEntry>();
  readonly dimensions: number;
  private modelConfig: EmbeddingModelConfig;
  private modelType: EmbeddingModelType;
  private useTransformers: boolean = false;
  private readonly maxCacheSize: number;
  private readonly evictionBatchSize: number;
  private circuitBreaker: CircuitBreaker;
  private fallbackReason?: string;
  private rawDimensions: number; // For models with truncation (like Stella)

  constructor(options: LocalEmbeddingsOptions = {}) {
    // Default to Granite ModernBERT for best quality
    this.modelType = options.modelType || 'granite-modernbert';

    if (this.modelType === 'custom') {
      if (!options.customModelName) {
        throw new Error('customModelName required when modelType is "custom"');
      }
      this.modelConfig = {
        type: 'custom',
        modelName: options.customModelName,
        dimensions: options.customDimensions || 384,
      };
    } else {
      this.modelConfig = EMBEDDING_MODELS[this.modelType];
    }

    this.dimensions = 384; // Always normalize to 384 for compatibility
    this.rawDimensions = this.modelConfig.dimensions;
    this.maxCacheSize = options.maxCacheSize || 10000;
    this.evictionBatchSize = options.evictionBatchSize || 1000;

    // Circuit breaker for transformer model operations
    this.circuitBreaker = new CircuitBreaker('local-embeddings', {
      ...DEFAULT_CIRCUIT_CONFIG,
      failureThreshold: 3,
      successThreshold: 2,
      timeoutMs: 30000, // 30 seconds
      onStateChange: (oldState, newState) => {
        console.warn(`Local embeddings circuit breaker: ${oldState} -> ${newState}`);
        // If circuit opens, log that we'll fall back to hash
        if (newState === 'OPEN') {
          this.fallbackReason = 'Circuit breaker opened due to repeated failures';
          console.warn('Falling back to hash-based embeddings due to circuit breaker');
        }
      },
    });
  }

  async init(): Promise<void> {
    this.useTransformers = await tryLoadTransformers();

    if (!this.useTransformers) {
      this.fallbackReason = 'Transformers.js library not available';
      console.warn(
        `⚠️  Transformers.js unavailable, using hash-based fallback embeddings\n` +
        `    Install @huggingface/transformers for better quality: npm install @huggingface/transformers`
      );
      return;
    }

    console.log(
      `Loading embedding model: ${this.modelConfig.modelName}\n` +
      `  Type: ${this.modelType}${this.modelConfig.parameters ? ` (${this.modelConfig.parameters})` : ''}\n` +
      `  Dimensions: ${this.rawDimensions}${this.rawDimensions !== this.dimensions ? ` → ${this.dimensions} (truncated)` : ''}\n` +
      `  ${this.modelConfig.description || ''}`
    );

    // Load model with retry logic
    try {
      await withRetry(
        async () => {
          this.model = await pipeline('feature-extraction', this.modelConfig.modelName);
        },
        {
          ...DEFAULT_RETRY_POLICY,
          maxRetries: 2,
          initialBackoffMs: 1000,
          onRetry: (error, attempt, delayMs) => {
            console.warn(
              `Retrying model load (attempt ${attempt}) after ${Math.round(delayMs)}ms: ${error.message}`
            );
          },
        }
      );
      console.log(`✓ Model loaded successfully: ${this.modelConfig.modelName}`);
    } catch (error) {
      this.fallbackReason = `Failed to load model: ${error instanceof Error ? error.message : String(error)}`;
      console.error(
        `✗ Failed to load transformer model, falling back to hash-based embeddings:\n` +
        `  Model: ${this.modelConfig.modelName}\n` +
        `  Error: ${error instanceof Error ? error.message : String(error)}\n` +
        `  Note: Hash-based embeddings provide lower quality. Consider:\n` +
        `    1. Using a supported model (try 'gte-small' as fallback)\n` +
        `    2. Checking transformers.js compatibility\n` +
        `    3. Ensuring sufficient memory for model loading`
      );
      this.useTransformers = false;
    }
  }

  getModelInfo(): ModelInfo {
    return {
      modelType: this.modelType,
      modelName: this.modelConfig.modelName,
      dimensions: this.dimensions,
      parameters: this.modelConfig.parameters,
      usingTransformers: this.useTransformers && this.model !== null,
      usingFallback: !this.useTransformers || this.model === null,
      fallbackReason: this.fallbackReason,
    };
  }

  async embed(text: string): Promise<number[]> {
    const cached = this.cache.get(text);
    if (cached) {
      cached.timestamp = Date.now();
      return cached.value;
    }

    let embedding: number[];

    // Try transformer embeddings with circuit breaker protection
    if (this.useTransformers && this.model && this.circuitBreaker.isAvailable()) {
      try {
        embedding = await this.circuitBreaker.execute(() =>
          withRetry(
            () => this.embedWithTransformers(text),
            {
              maxRetries: 1,
              initialBackoffMs: 100,
              maxBackoffMs: 1000,
              retryableErrors: isRetryableError,
            }
          )
        );
      } catch (error) {
        // Circuit breaker open or embedding failed, fall back to hash
        console.warn(`Transformer embedding failed, using hash fallback: ${error instanceof Error ? error.message : String(error)}`);
        embedding = this.embedWithHash(text);
      }
    } else {
      // Use hash fallback if transformers unavailable or circuit open
      embedding = this.embedWithHash(text);
    }

    this.cache.set(text, {
      value: embedding,
      timestamp: Date.now()
    });

    if (this.cache.size > this.maxCacheSize) {
      this.evictOldEntries();
    }

    return embedding;
  }

  private evictOldEntries(): void {
    const entries = Array.from(this.cache.entries())
      .sort((a, b) => a[1].timestamp - b[1].timestamp);

    const toEvict = entries.slice(0, this.evictionBatchSize);

    for (const [key] of toEvict) {
      this.cache.delete(key);
    }
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (!this.useTransformers || !this.model || !this.circuitBreaker.isAvailable()) {
      return Promise.all(texts.map(t => this.embed(t)));
    }

    const uncached: string[] = [];
    const uncachedIndices: number[] = [];
    const results: number[][] = new Array(texts.length);

    texts.forEach((text, i) => {
      const cached = this.cache.get(text);
      if (cached) {
        cached.timestamp = Date.now();
        results[i] = cached.value;
      } else {
        uncached.push(text);
        uncachedIndices.push(i);
      }
    });

    if (uncached.length > 0) {
      try {
        const batchResult = await this.circuitBreaker.execute(() =>
          withRetry(
            async () => {
              return await this.model(uncached, {
                pooling: 'mean',
                normalize: true,
              });
            },
            {
              maxRetries: 1,
              initialBackoffMs: 100,
              maxBackoffMs: 1000,
              retryableErrors: isRetryableError,
            }
          )
        );

        uncached.forEach((text, i) => {
          let embedding = Array.from(batchResult[i].data as Float32Array);

          // Truncate if needed (e.g., Stella 768d → 384d)
          if (embedding.length > this.dimensions) {
            embedding = embedding.slice(0, this.dimensions);

            // Re-normalize after truncation
            const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
            embedding = embedding.map(val => val / (magnitude || 1));
          }

          this.cache.set(text, {
            value: embedding,
            timestamp: Date.now()
          });
          results[uncachedIndices[i]] = embedding;
        });

        if (this.cache.size > this.maxCacheSize) {
          this.evictOldEntries();
        }
      } catch (error) {
        // Batch failed, fall back to individual processing with hash
        console.warn(`Batch embedding failed, using individual hash fallback: ${error instanceof Error ? error.message : String(error)}`);
        for (let i = 0; i < uncached.length; i++) {
          const text = uncached[i];
          const embedding = this.embedWithHash(text);
          this.cache.set(text, {
            value: embedding,
            timestamp: Date.now()
          });
          results[uncachedIndices[i]] = embedding;
        }
      }
    }

    return results;
  }

  clearCache(): void {
    this.cache.clear();
  }

  getCacheStats(): { size: number; maxSize: number } {
    return {
      size: this.cache.size,
      maxSize: this.maxCacheSize
    };
  }

  private async embedWithTransformers(text: string): Promise<number[]> {
    const result = await this.model(text, {
      pooling: 'mean',
      normalize: true,
    });
    let embedding = Array.from(result.data as Float32Array);

    // Truncate if needed (e.g., Stella 768d → 384d)
    if (embedding.length > this.dimensions) {
      embedding = embedding.slice(0, this.dimensions);

      // Re-normalize after truncation
      const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
      embedding = embedding.map(val => val / (magnitude || 1));
    }

    return embedding;
  }

  private embedWithHash(text: string): number[] {
    const embedding = new Array(this.dimensions).fill(0);

    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      const idx = (char * (i + 1)) % this.dimensions;
      embedding[idx] = (embedding[idx] + Math.sin(char) * Math.cos(i)) / 2;
    }

    const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
    return embedding.map(val => val / (magnitude || 1));
  }
}
