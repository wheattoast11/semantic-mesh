// MeshBuilder - Convenience builder pattern for Mesh initialization
import { Mesh } from './mesh.js';
import { PGliteStorage } from '../storage/pglite.js';
import { MemoryStorage } from '../storage/memory.js';
import { LocalEmbeddings } from '../embeddings/local.js';
import type { StorageBackend } from '../storage/types.js';
import type { EmbeddingProvider } from '../embeddings/types.js';
import type { MeshConfig } from './types.js';
import { InitializationError, withTimeout } from './errors.js';

export class MeshBuilder {
  private storageBackend?: StorageBackend;
  private embeddingProvider?: EmbeddingProvider;
  private meshConfig: MeshConfig = {};

  /**
   * Create a mesh with sensible defaults (recommended for most use cases)
   *
   * This is the simplest way to get started with semantic-mesh.
   * Uses PGlite for storage and local embeddings.
   *
   * @param dataDir - Optional data directory (default: 'idb://semantic-mesh')
   * @returns Fully initialized Mesh instance
   *
   * @example
   * ```typescript
   * // Simplest usage (recommended)
   * const mesh = await MeshBuilder.create();
   *
   * // With custom data directory
   * const mesh = await MeshBuilder.create('file://./my-data');
   * ```
   */
  static async create(dataDir: string = 'idb://semantic-mesh'): Promise<Mesh> {
    return new MeshBuilder()
      .storage('pglite', { dataDir })
      .embeddings('local')
      .build();
  }

  storage(type: 'pglite', options?: { dataDir?: string }): this;
  storage(type: 'memory'): this;
  storage(type: 'pglite' | 'memory', options?: { dataDir?: string }): this {
    if (type === 'pglite') {
      this.storageBackend = new PGliteStorage(options?.dataDir || 'idb://semantic-mesh');
    } else if (type === 'memory') {
      this.storageBackend = new MemoryStorage();
    }
    return this;
  }

  embeddings(type: 'local', options?: { modelName?: string }): this;
  embeddings(type: 'openai', options?: { apiKey?: string; model?: string }): this;
  embeddings(type: 'local' | 'openai', options?: any): this {
    if (type === 'local') {
      this.embeddingProvider = new LocalEmbeddings(options?.modelName);
    } else if (type === 'openai') {
      // Lazy load OpenAI embeddings with error handling
      import('../embeddings/openai.js')
        .then(({ OpenAIEmbeddings }) => {
          this.embeddingProvider = new OpenAIEmbeddings(options?.apiKey, options?.model);
        })
        .catch((error) => {
          console.error('Failed to load OpenAI embeddings module:', error);
          throw new InitializationError(
            'Failed to dynamically import OpenAI embeddings. Ensure @openai/api is installed.',
            { originalError: error, embeddingType: 'openai' }
          );
        });
    }
    return this;
  }

  config(config: MeshConfig): this {
    this.meshConfig = { ...this.meshConfig, ...config };
    return this;
  }

  async build(): Promise<Mesh> {
    try {
      if (!this.storageBackend) {
        throw new InitializationError(
          'Storage backend not configured. Call .storage() first.',
          { availableMethods: ['storage(\'pglite\')', 'storage(\'memory\')'] }
        );
      }

      if (!this.embeddingProvider) {
        throw new InitializationError(
          'Embedding provider not configured. Call .embeddings() first.',
          { availableMethods: ['embeddings(\'local\')', 'embeddings(\'openai\')'] }
        );
      }

      const mesh = new Mesh(this.storageBackend, this.embeddingProvider, this.meshConfig);

      // Initialize with timeout
      await withTimeout(
        mesh.initialize(),
        90000,
        'mesh initialization'
      );

      return mesh;
    } catch (error) {
      if (error instanceof InitializationError) {
        throw error;
      }

      const message = error instanceof Error ? error.message : String(error);
      console.error('MeshBuilder.build() failed:', message, error);
      throw new InitializationError(
        `Failed to build and initialize mesh: ${message}`,
        { originalError: error }
      );
    }
  }
}
