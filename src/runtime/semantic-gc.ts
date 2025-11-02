/**
 * Semantic Garbage Collector - Intelligent memory management for semantic chunks
 *
 * Features:
 * - LRU + Relevance hybrid scoring
 * - Protects critical memory (constitution, agent state, active tasks)
 * - Automatic eviction when memory pressure exceeds thresholds
 * - Semantic relevance-based retention (keeps contextually relevant chunks)
 *
 * Eviction Algorithm:
 *   Score = 0.4 * recency + 0.3 * frequency + 0.3 * semantic_relevance
 *   - Recency: 1 - (age_minutes / 60) [decays over 1 hour]
 *   - Frequency: min(access_count / 10, 1.0)
 *   - Relevance: cosine similarity to active task context
 *
 * Memory Thresholds:
 *   - 0-50%: Normal operation
 *   - 50-80%: Monitor mode
 *   - 80%+: Trigger GC (evict lowest 20%)
 *   - 90%+: Emergency GC (aggressive eviction)
 */

import type { Mesh } from '../core/mesh.js';
import type { StorageBackend } from '../storage/types.js';

/**
 * Semantic chunk tracked by GC
 */
export interface SemanticChunk {
  id: string;
  embedding: number[];
  content: string;
  type: 'code' | 'context' | 'state' | 'constitution';
  last_accessed: Date;
  access_count: number;
  size_bytes: number;
  protected: boolean; // If true, never evict
}

/**
 * GC statistics
 */
export interface GCStats {
  total_chunks: number;
  protected_chunks: number;
  evictable_chunks: number;
  total_bytes: number;
  freed_bytes: number;
  chunks_removed: number;
  last_gc: Date | null;
  gc_count: number;
}

/**
 * GC configuration
 */
export interface GCConfig {
  /** Memory threshold to trigger GC (0-1, default: 0.8 = 80%) */
  memoryThreshold?: number;
  /** Emergency GC threshold (0-1, default: 0.9 = 90%) */
  emergencyThreshold?: number;
  /** Percentage of memory to free during GC (0-1, default: 0.2 = 20%) */
  evictionTarget?: number;
  /** Emergency eviction target (0-1, default: 0.4 = 40%) */
  emergencyEvictionTarget?: number;
  /** Automatic GC interval (ms, default: 300000 = 5 minutes) */
  autoGCInterval?: number;
  /** Enable automatic GC (default: true) */
  enableAutoGC?: boolean;
  /** Relevance decay time (minutes, default: 60) */
  relevanceDecayMinutes?: number;
  /** Frequency normalization factor (default: 10) */
  frequencyNormalizationFactor?: number;
  /** Active task context embeddings for relevance scoring */
  activeTaskEmbeddings?: number[][];
}

/**
 * Semantic Garbage Collector
 */
export class SemanticGarbageCollector {
  // @ts-ignore - Mesh reference preserved for future semantic operations
  private _mesh: Mesh;
  private storage: StorageBackend;
  private config: Required<GCConfig>;
  private stats: GCStats;
  private chunks: Map<string, SemanticChunk> = new Map();
  private gcTimer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(mesh: Mesh, storage: StorageBackend, config: GCConfig = {}) {
    this._mesh = mesh;
    this.storage = storage;
    this.config = {
      memoryThreshold: config.memoryThreshold ?? 0.8,
      emergencyThreshold: config.emergencyThreshold ?? 0.9,
      evictionTarget: config.evictionTarget ?? 0.2,
      emergencyEvictionTarget: config.emergencyEvictionTarget ?? 0.4,
      autoGCInterval: config.autoGCInterval ?? 300000,
      enableAutoGC: config.enableAutoGC ?? true,
      relevanceDecayMinutes: config.relevanceDecayMinutes ?? 60,
      frequencyNormalizationFactor: config.frequencyNormalizationFactor ?? 10,
      activeTaskEmbeddings: config.activeTaskEmbeddings ?? [],
    };

    this.stats = {
      total_chunks: 0,
      protected_chunks: 0,
      evictable_chunks: 0,
      total_bytes: 0,
      freed_bytes: 0,
      chunks_removed: 0,
      last_gc: null,
      gc_count: 0,
    };
  }

  /**
   * Start automatic garbage collection
   */
  start(): void {
    if (this.isRunning) {
      console.warn('[SemanticGC] Already running');
      return;
    }

    console.log(`[SemanticGC] Starting automatic GC (interval: ${this.config.autoGCInterval}ms)`);
    this.isRunning = true;

    if (this.config.enableAutoGC) {
      this.gcTimer = setInterval(() => {
        this.collect().catch((error) => {
          console.error('[SemanticGC] Automatic GC failed:', error);
        });
      }, this.config.autoGCInterval);
    }
  }

  /**
   * Stop automatic garbage collection
   */
  stop(): void {
    if (!this.isRunning) {
      return;
    }

    console.log('[SemanticGC] Stopping automatic GC');
    if (this.gcTimer) {
      clearInterval(this.gcTimer);
      this.gcTimer = null;
    }
    this.isRunning = false;
  }

  /**
   * Register a semantic chunk for tracking
   */
  async register(chunk: Omit<SemanticChunk, 'last_accessed' | 'access_count'>): Promise<void> {
    const trackedChunk: SemanticChunk = {
      ...chunk,
      last_accessed: new Date(),
      access_count: 0,
    };

    this.chunks.set(chunk.id, trackedChunk);
    this.updateStats();
  }

  /**
   * Record access to a chunk (updates LRU tracking)
   */
  access(chunkId: string): void {
    const chunk = this.chunks.get(chunkId);
    if (chunk) {
      chunk.last_accessed = new Date();
      chunk.access_count++;
    }
  }

  /**
   * Update active task context for relevance scoring
   */
  setActiveTaskContext(embeddings: number[][]): void {
    this.config.activeTaskEmbeddings = embeddings;
  }

  /**
   * Calculate memory usage percentage
   */
  async getMemoryUsage(): Promise<number> {
    const total = this.stats.total_bytes;
    const limit = await this.getMemoryLimit();
    return total / limit;
  }

  /**
   * Get memory limit (bytes) - placeholder for now, can be system-specific
   */
  private async getMemoryLimit(): Promise<number> {
    // Default to 2GB limit for semantic memory pool
    // In production, this should query actual system memory
    return 2 * 1024 * 1024 * 1024;
  }

  /**
   * Run garbage collection
   */
  async collect(): Promise<{ freed_mb: number; chunks_removed: number }> {
    console.log('[SemanticGC] Starting garbage collection cycle');

    const memoryUsage = await this.getMemoryUsage();
    console.log(`[SemanticGC] Memory usage: ${(memoryUsage * 100).toFixed(1)}%`);

    // Check if GC is needed
    if (memoryUsage < this.config.memoryThreshold) {
      console.log('[SemanticGC] Memory usage below threshold, skipping GC');
      return { freed_mb: 0, chunks_removed: 0 };
    }

    // Determine eviction target
    const isEmergency = memoryUsage >= this.config.emergencyThreshold;
    const evictionTarget = isEmergency
      ? this.config.emergencyEvictionTarget
      : this.config.evictionTarget;

    console.log(
      `[SemanticGC] ${isEmergency ? 'EMERGENCY' : 'Normal'} GC triggered (target: ${(evictionTarget * 100).toFixed(0)}%)`
    );

    // Get evictable chunks (exclude protected)
    const evictableChunks = Array.from(this.chunks.values()).filter((chunk) => !chunk.protected);

    if (evictableChunks.length === 0) {
      console.warn('[SemanticGC] No evictable chunks available');
      return { freed_mb: 0, chunks_removed: 0 };
    }

    // Score chunks
    const scoredChunks = evictableChunks.map((chunk) => ({
      chunk,
      score: this.calculateRelevance(chunk),
    }));

    // Sort by score (ascending - lowest scores evicted first)
    scoredChunks.sort((a, b) => a.score - b.score);

    // Calculate how many chunks to evict
    const targetBytes = this.stats.total_bytes * evictionTarget;
    const chunksToEvict: string[] = [];
    let bytesToEvict = 0;

    for (const { chunk } of scoredChunks) {
      if (bytesToEvict >= targetBytes) {
        break;
      }
      chunksToEvict.push(chunk.id);
      bytesToEvict += chunk.size_bytes;
    }

    // Evict chunks
    const result = await this.evict(chunksToEvict);

    // Update stats
    this.stats.freed_bytes += result.freed_bytes;
    this.stats.chunks_removed += result.chunks_removed;
    this.stats.last_gc = new Date();
    this.stats.gc_count++;

    const freedMB = result.freed_bytes / (1024 * 1024);
    console.log(
      `[SemanticGC] Completed: freed ${freedMB.toFixed(2)}MB, removed ${result.chunks_removed} chunks`
    );

    return {
      freed_mb: freedMB,
      chunks_removed: result.chunks_removed,
    };
  }

  /**
   * Evict chunks by IDs
   */
  async evict(chunkIds: string[]): Promise<{ freed_bytes: number; chunks_removed: number }> {
    if (chunkIds.length === 0) {
      return { freed_bytes: 0, chunks_removed: 0 };
    }

    console.log(`[SemanticGC] Evicting ${chunkIds.length} chunks`);

    let freedBytes = 0;
    const evicted: string[] = [];

    // Delete chunks from database
    try {
      for (const chunkId of chunkIds) {
        const chunk = this.chunks.get(chunkId);
        if (!chunk) continue;

        // Delete from events table (semantic chunks stored as events)
        await this.storage.query(
          'DELETE FROM events WHERE id = $1 AND type = $2',
          [chunkId, 'semantic_chunk']
        );

        freedBytes += chunk.size_bytes;
        this.chunks.delete(chunkId);
        evicted.push(chunkId);
      }

      this.updateStats();
    } catch (error) {
      console.error('[SemanticGC] Eviction failed:', error);
      throw error;
    }

    return {
      freed_bytes: freedBytes,
      chunks_removed: evicted.length,
    };
  }

  /**
   * Calculate relevance score for a chunk
   *
   * Score = 0.4 * recency + 0.3 * frequency + 0.3 * semantic_relevance
   */
  calculateRelevance(chunk: SemanticChunk): number {
    // Recency: 1 - (age_minutes / decay_time)
    const ageMinutes = (Date.now() - chunk.last_accessed.getTime()) / (1000 * 60);
    const recency = Math.max(0, 1 - ageMinutes / this.config.relevanceDecayMinutes);

    // Frequency: normalized access count
    const frequency = Math.min(
      chunk.access_count / this.config.frequencyNormalizationFactor,
      1.0
    );

    // Semantic relevance: average cosine similarity to active tasks
    let semanticRelevance = 0;
    if (this.config.activeTaskEmbeddings.length > 0) {
      const similarities = this.config.activeTaskEmbeddings.map((activeEmbedding) =>
        this.cosineSimilarity(chunk.embedding, activeEmbedding)
      );
      semanticRelevance = similarities.reduce((sum, sim) => sum + sim, 0) / similarities.length;
    }

    // Weighted score
    const score = 0.4 * recency + 0.3 * frequency + 0.3 * semanticRelevance;

    return score;
  }

  /**
   * Calculate cosine similarity between two embeddings
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Embedding dimensions must match');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const denominator = Math.sqrt(normA) * Math.sqrt(normB);
    return denominator === 0 ? 0 : dotProduct / denominator;
  }

  /**
   * Get GC statistics
   */
  getStats(): GCStats {
    return { ...this.stats };
  }

  /**
   * Update internal statistics
   */
  private updateStats(): void {
    const allChunks = Array.from(this.chunks.values());
    this.stats.total_chunks = allChunks.length;
    this.stats.protected_chunks = allChunks.filter((c) => c.protected).length;
    this.stats.evictable_chunks = allChunks.filter((c) => !c.protected).length;
    this.stats.total_bytes = allChunks.reduce((sum, c) => sum + c.size_bytes, 0);
  }

  /**
   * Force immediate garbage collection (emergency mode)
   */
  async forceCollect(): Promise<{ freed_mb: number; chunks_removed: number }> {
    console.log('[SemanticGC] Force collect requested');
    const originalThreshold = this.config.memoryThreshold;
    this.config.memoryThreshold = 0; // Force GC regardless of usage
    try {
      return await this.collect();
    } finally {
      this.config.memoryThreshold = originalThreshold;
    }
  }

  /**
   * Shutdown garbage collector
   */
  async shutdown(): Promise<void> {
    console.log('[SemanticGC] Shutting down');
    this.stop();
    this.chunks.clear();
  }
}
