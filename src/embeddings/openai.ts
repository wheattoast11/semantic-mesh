// OpenAI embeddings provider
import type { EmbeddingProvider } from './types.js';
import { CircuitBreaker, CONSERVATIVE_CIRCUIT_CONFIG } from '../core/circuit-breaker.js';
import { withRetry, CONSERVATIVE_RETRY_POLICY } from '../core/retry.js';

interface CacheEntry {
  value: number[];
  timestamp: number;
}

export class OpenAIEmbeddings implements EmbeddingProvider {
  private apiKey: string;
  private model: string;
  private cache = new Map<string, CacheEntry>();
  readonly dimensions: number;
  private baseURL: string;
  private readonly maxCacheSize: number = 5000;
  private readonly evictionBatchSize: number = 500;
  private circuitBreaker: CircuitBreaker;

  constructor(
    apiKey: string,
    model: string = 'text-embedding-3-small',
    baseURL: string = 'https://api.openai.com/v1'
  ) {
    if (!apiKey) throw new Error('OpenAI API key required');

    this.apiKey = apiKey;
    this.model = model;
    this.baseURL = baseURL;
    this.dimensions = model === 'text-embedding-3-large' ? 3072 : 1536;

    // Circuit breaker for OpenAI API
    this.circuitBreaker = new CircuitBreaker('openai-embeddings', {
      ...CONSERVATIVE_CIRCUIT_CONFIG,
      failureThreshold: 5,
      successThreshold: 3,
      timeoutMs: 60000, // 1 minute
      windowMs: 30000, // 30 second window for failure tracking
      onStateChange: (oldState, newState) => {
        console.warn(`OpenAI embeddings circuit breaker: ${oldState} -> ${newState}`);
      },
    });
  }

  async init(): Promise<void> {
    await this.embed('test');
  }

  async embed(text: string): Promise<number[]> {
    const cached = this.cache.get(text);
    if (cached) {
      cached.timestamp = Date.now();
      return cached.value;
    }

    const embedding = await this.circuitBreaker.execute(() =>
      withRetry(
        async () => {
          const response = await fetch(`${this.baseURL}/embeddings`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${this.apiKey}`,
            },
            body: JSON.stringify({ model: this.model, input: text }),
          });

          if (!response.ok) {
            const error: any = await response.json().catch(() => ({}));
            const message = error.error?.message || response.statusText;
            const apiError = new Error(`OpenAI API error: ${message}`);
            // Add status code for retry logic
            (apiError as any).status = response.status;
            throw apiError;
          }

          const data: any = await response.json();
          return data.data[0].embedding;
        },
        {
          ...CONSERVATIVE_RETRY_POLICY,
          retryableErrors: (error: Error) => {
            const status = (error as any).status;
            // Retry on rate limits, server errors, network errors
            return (
              status === 429 ||
              status === 503 ||
              status === 502 ||
              status === 504 ||
              error.message.includes('fetch failed') ||
              error.message.includes('network') ||
              error.message.includes('timeout')
            );
          },
          onRetry: (error, attempt, delayMs) => {
            console.warn(
              `Retrying OpenAI embedding (attempt ${attempt}) after ${Math.round(delayMs)}ms: ${error.message}`
            );
          },
        }
      )
    );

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

    if (uncached.length === 0) return results;

    const data = await this.circuitBreaker.execute(() =>
      withRetry(
        async () => {
          const response = await fetch(`${this.baseURL}/embeddings`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${this.apiKey}`,
            },
            body: JSON.stringify({ model: this.model, input: uncached }),
          });

          if (!response.ok) {
            const error: any = await response.json().catch(() => ({}));
            const message = error.error?.message || response.statusText;
            const apiError = new Error(`OpenAI API error: ${message}`);
            (apiError as any).status = response.status;
            throw apiError;
          }

          return await response.json();
        },
        {
          ...CONSERVATIVE_RETRY_POLICY,
          retryableErrors: (error: Error) => {
            const status = (error as any).status;
            return (
              status === 429 ||
              status === 503 ||
              status === 502 ||
              status === 504 ||
              error.message.includes('fetch failed') ||
              error.message.includes('network') ||
              error.message.includes('timeout')
            );
          },
          onRetry: (error, attempt, delayMs) => {
            console.warn(
              `Retrying OpenAI batch embedding (attempt ${attempt}) after ${Math.round(delayMs)}ms: ${error.message}`
            );
          },
        }
      )
    );

    (data as any).data.forEach((item: any, i: number) => {
      const text = uncached[i];
      const embedding = item.embedding;
      this.cache.set(text, {
        value: embedding,
        timestamp: Date.now()
      });
      results[uncachedIndices[i]] = embedding;
    });

    if (this.cache.size > this.maxCacheSize) {
      this.evictOldEntries();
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
}
