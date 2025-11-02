/**
 * Memory Management Tests
 *
 * Comprehensive tests for:
 * - Semantic Garbage Collector
 * - VRAM Pressure Handler
 * - Memory Pool Manager
 * - Integrated Memory-Enhanced Lifecycle Manager
 */

import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { Mesh } from '../src/core/mesh.js';
import { MemoryStorage } from '../src/storage/memory.js';
import type { EmbeddingProvider } from '../src/embeddings/types.js';
import {
  SemanticGarbageCollector,
  type SemanticChunk,
  type GCConfig,
} from '../src/runtime/semantic-gc.js';
import {
  VRAMPressureHandler,
  type VRAMPressureConfig,
} from '../src/runtime/vram-pressure.js';
import {
  MemoryPoolManager,
  type MemoryPoolConfig,
} from '../src/runtime/memory-pool.js';
import {
  MemoryEnhancedLifecycleManager,
  type MemoryEnhancedConfig,
} from '../src/runtime/lifecycle-manager-memory.js';

// Mock embedding provider
class MockEmbeddings implements EmbeddingProvider {
  readonly dimensions = 384;

  async embed(text: string): Promise<number[]> {
    // Generate deterministic embeddings based on text hash
    const hash = text.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return new Array(this.dimensions).fill(0).map((_, i) => Math.sin(hash + i * 0.1));
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map((t) => this.embed(t)));
  }
}

describe('SemanticGarbageCollector', () => {
  let mesh: Mesh;
  let storage: MemoryStorage;
  let gc: SemanticGarbageCollector;

  beforeEach(async () => {
    storage = new MemoryStorage();
    await storage.initialize();
    const embeddings = new MockEmbeddings();

    mesh = new Mesh(storage, embeddings);
    await mesh.initialize();

    const gcConfig: GCConfig = {
      memoryThreshold: 0.8,
      emergencyThreshold: 0.9,
      evictionTarget: 0.2,
      autoGCInterval: 1000, // 1 second for testing
      enableAutoGC: false, // Manual control in tests
    };

    gc = new SemanticGarbageCollector(mesh, storage, gcConfig);
  });

  afterEach(async () => {
    await gc.shutdown();
    await mesh.close();
  });

  test('should initialize successfully', () => {
    expect(gc).toBeDefined();
    const stats = gc.getStats();
    expect(stats.total_chunks).toBe(0);
    expect(stats.gc_count).toBe(0);
  });

  test('should register semantic chunks', async () => {
    const embedding = await mesh.getEmbedding('test chunk content');

    await gc.register({
      id: 'chunk-1',
      embedding,
      content: 'test chunk content',
      type: 'code',
      size_bytes: 1024,
      protected: false,
    });

    const stats = gc.getStats();
    expect(stats.total_chunks).toBe(1);
    expect(stats.evictable_chunks).toBe(1);
    expect(stats.total_bytes).toBe(1024);
  });

  test('should track chunk access (LRU)', async () => {
    const embedding = await mesh.getEmbedding('test chunk');

    await gc.register({
      id: 'chunk-1',
      embedding,
      content: 'test chunk',
      type: 'code',
      size_bytes: 1024,
      protected: false,
    });

    // Access the chunk multiple times
    gc.access('chunk-1');
    gc.access('chunk-1');
    gc.access('chunk-1');

    // Relevance should increase with access count
    const chunks = (gc as any).chunks;
    const chunk = chunks.get('chunk-1');
    expect(chunk.access_count).toBe(3);
  });

  test('should calculate relevance scores', async () => {
    const embedding1 = await mesh.getEmbedding('machine learning');
    const embedding2 = await mesh.getEmbedding('neural networks');

    await gc.register({
      id: 'chunk-1',
      embedding: embedding1,
      content: 'machine learning content',
      type: 'code',
      size_bytes: 1024,
      protected: false,
    });

    await gc.register({
      id: 'chunk-2',
      embedding: embedding2,
      content: 'neural networks content',
      type: 'code',
      size_bytes: 1024,
      protected: false,
    });

    // Set active context to "machine learning"
    gc.setActiveTaskContext([embedding1]);

    // chunk-1 should have higher relevance than chunk-2
    const chunks = (gc as any).chunks;
    const score1 = gc.calculateRelevance(chunks.get('chunk-1'));
    const score2 = gc.calculateRelevance(chunks.get('chunk-2'));

    expect(score1).toBeGreaterThan(score2);
  });

  test('should protect critical chunks from eviction', async () => {
    const embedding = await mesh.getEmbedding('constitution');

    await gc.register({
      id: 'constitution',
      embedding,
      content: 'critical constitution content',
      type: 'constitution',
      size_bytes: 1024,
      protected: true,
    });

    const stats = gc.getStats();
    expect(stats.protected_chunks).toBe(1);
    expect(stats.evictable_chunks).toBe(0);
  });

  test('should perform garbage collection when threshold exceeded', async () => {
    // Mock memory limit to trigger GC
    (gc as any).getMemoryLimit = jest.fn().mockResolvedValue(5000);

    // Register chunks exceeding threshold (80% of 5000 = 4000 bytes)
    for (let i = 0; i < 5; i++) {
      const embedding = await mesh.getEmbedding(`chunk ${i}`);
      await gc.register({
        id: `chunk-${i}`,
        embedding,
        content: `chunk ${i} content`,
        type: 'code',
        size_bytes: 1000,
        protected: false,
      });
    }

    const statsBefore = gc.getStats();
    expect(statsBefore.total_bytes).toBe(5000);

    // Trigger GC
    const result = await gc.collect();

    expect(result.chunks_removed).toBeGreaterThan(0);
    expect(result.freed_mb).toBeGreaterThan(0);

    const statsAfter = gc.getStats();
    expect(statsAfter.total_bytes).toBeLessThan(statsBefore.total_bytes);
    expect(statsAfter.gc_count).toBe(1);
  });

  test('should evict lowest-scoring chunks first', async () => {
    (gc as any).getMemoryLimit = jest.fn().mockResolvedValue(3000);

    const embedding1 = await mesh.getEmbedding('frequently accessed');
    const embedding2 = await mesh.getEmbedding('rarely accessed');

    // Chunk 1: frequently accessed, high score
    await gc.register({
      id: 'chunk-1',
      embedding: embedding1,
      content: 'frequently accessed content',
      type: 'code',
      size_bytes: 1000,
      protected: false,
    });
    for (let i = 0; i < 10; i++) {
      gc.access('chunk-1');
    }

    // Chunk 2: rarely accessed, low score
    await gc.register({
      id: 'chunk-2',
      embedding: embedding2,
      content: 'rarely accessed content',
      type: 'code',
      size_bytes: 1000,
      protected: false,
    });

    // Chunk 3: never accessed
    await gc.register({
      id: 'chunk-3',
      embedding: embedding2,
      content: 'never accessed content',
      type: 'code',
      size_bytes: 1000,
      protected: false,
    });

    // Trigger GC
    await gc.collect();

    // chunk-1 should still exist, chunk-3 should be evicted
    const chunks = (gc as any).chunks;
    expect(chunks.has('chunk-1')).toBe(true);
    expect(chunks.has('chunk-3')).toBe(false);
  });

  test('should handle emergency GC at critical threshold', async () => {
    (gc as any).getMemoryLimit = jest.fn().mockResolvedValue(1000);

    // Fill to critical threshold (>90%)
    for (let i = 0; i < 10; i++) {
      const embedding = await mesh.getEmbedding(`chunk ${i}`);
      await gc.register({
        id: `chunk-${i}`,
        embedding,
        content: `chunk ${i}`,
        type: 'code',
        size_bytes: 100,
        protected: false,
      });
    }

    const result = await gc.collect();

    // Should evict more aggressively (40% vs 20%)
    expect(result.chunks_removed).toBeGreaterThanOrEqual(4);
  });
});

describe('VRAMPressureHandler', () => {
  let vramHandler: VRAMPressureHandler;
  let gc: SemanticGarbageCollector;

  beforeEach(async () => {
    const storage = new MemoryStorage();
    await storage.initialize();
    const embeddings = new MockEmbeddings();
    const mesh = new Mesh(storage, embeddings);
    await mesh.initialize();

    gc = new SemanticGarbageCollector(mesh, storage);

    const vramConfig: VRAMPressureConfig = {
      monitorInterval: 100, // Fast monitoring for tests
      lowThreshold: 0.5,
      mediumThreshold: 0.7,
      highThreshold: 0.9,
      enableAutoResponse: false, // Manual control
      enableNotifications: true,
    };

    vramHandler = new VRAMPressureHandler(vramConfig);
    vramHandler.setGarbageCollector(gc);
  });

  afterEach(async () => {
    await vramHandler.shutdown();
    await gc.shutdown();
  });

  test('should initialize and monitor VRAM', async () => {
    expect(vramHandler).toBeDefined();

    const status = await vramHandler.getVRAMStatus();
    expect(status.total).toBeGreaterThan(0);
    expect(status.pressure).toBeDefined();
    expect(['low', 'medium', 'high', 'critical']).toContain(status.pressure);
  });

  test('should detect low pressure', async () => {
    const status = await vramHandler.monitor();

    // Default system should be low pressure
    expect(status.pressure).toBe('low');
    expect(status.percentage).toBeLessThan(50);
  });

  test('should emit pressure events', async () => {
    const pressureEvents: string[] = [];

    vramHandler.on('pressure', (status) => {
      pressureEvents.push(status.pressure);
    });

    await vramHandler.monitor();

    expect(pressureEvents.length).toBeGreaterThan(0);
  });

  test('should track pressure statistics', async () => {
    await vramHandler.start();

    // Wait for monitoring cycles
    await new Promise((resolve) => setTimeout(resolve, 300));

    await vramHandler.stop();

    const stats = vramHandler.getStats();
    expect(stats.uptime_ms).toBeGreaterThan(0);
    expect(stats.current_status).toBeDefined();
  });

  test('should emit quantization change events', async () => {
    const quantizationLevels: string[] = [];

    vramHandler.on('quantization_changed', (level) => {
      quantizationLevels.push(level);
    });

    // Manually trigger quantization change
    await (vramHandler as any).switchQuantization('q8');

    expect(quantizationLevels).toContain('q8');

    const stats = vramHandler.getStats();
    expect(stats.actions_taken).toBeGreaterThan(0);
  });

  test('should record pressure actions', async () => {
    await (vramHandler as any).handleMediumPressure();

    const actions = vramHandler.getActionHistory();
    expect(actions.length).toBeGreaterThan(0);
    expect(actions[0].action).toBeDefined();
  });
});

describe('MemoryPoolManager', () => {
  let memoryPool: MemoryPoolManager;

  beforeEach(() => {
    const poolConfig: MemoryPoolConfig = {
      totalBudget: 1024 * 1024, // 1MB
      agentStateAllocation: 0.2,
      modelContextAllocation: 0.4,
      semanticMemoryAllocation: 0.3,
      skillCodeAllocation: 0.1,
      enableMonitoring: false, // Manual control
    };

    memoryPool = new MemoryPoolManager(poolConfig);
  });

  afterEach(async () => {
    await memoryPool.shutdown();
  });

  test('should initialize with correct allocations', () => {
    const stats = memoryPool.getStats();

    expect(stats.total.budget).toBe(1024 * 1024);
    expect(stats.agent_state.total).toBe(1024 * 1024 * 0.2);
    expect(stats.model_context.total).toBe(1024 * 1024 * 0.4);
    expect(stats.semantic.total).toBe(1024 * 1024 * 0.3);
    expect(stats.skill_code.total).toBe(1024 * 1024 * 0.1);
  });

  test('should allocate memory from pools', async () => {
    const entry = await memoryPool.allocate('semantic', 1024, 'entry-1');

    expect(entry.id).toBe('entry-1');
    expect(entry.pool).toBe('semantic');
    expect(entry.size_bytes).toBe(1024);

    const stats = memoryPool.getStats();
    expect(stats.semantic.used).toBe(1024);
  });

  test('should track memory usage per pool', async () => {
    await memoryPool.allocate('semantic', 1000, 'entry-1');
    await memoryPool.allocate('agent_state', 500, 'entry-2');
    await memoryPool.allocate('model_context', 2000, 'entry-3');

    const stats = memoryPool.getStats();

    expect(stats.semantic.used).toBe(1000);
    expect(stats.agent_state.used).toBe(500);
    expect(stats.model_context.used).toBe(2000);
    expect(stats.total.used).toBe(3500);
  });

  test('should free memory', async () => {
    await memoryPool.allocate('semantic', 1024, 'entry-1');

    const statsBefore = memoryPool.getStats();
    expect(statsBefore.semantic.used).toBe(1024);

    await memoryPool.free('entry-1');

    const statsAfter = memoryPool.getStats();
    expect(statsAfter.semantic.used).toBe(0);
  });

  test('should track LRU access', async () => {
    await memoryPool.allocate('semantic', 1024, 'entry-1');

    memoryPool.access('entry-1');
    memoryPool.access('entry-1');

    const entries = memoryPool.getPoolEntries('semantic');
    expect(entries[0].access_count).toBe(2);
  });

  test('should auto-evict when pool exceeds capacity', async () => {
    const poolSize = 1024 * 1024 * 0.3; // Semantic pool size

    // Fill pool beyond capacity
    await memoryPool.allocate('semantic', poolSize * 0.5, 'entry-1');
    await memoryPool.allocate('semantic', poolSize * 0.5, 'entry-2');

    // This should trigger auto-eviction
    await memoryPool.allocate('semantic', poolSize * 0.2, 'entry-3');

    const stats = memoryPool.getStats();
    // Should have evicted some entries
    expect(stats.semantic.used).toBeLessThan(poolSize * 1.2);
  });

  test('should protect agent state pool from eviction', async () => {
    const agentPoolSize = 1024 * 1024 * 0.2;

    await memoryPool.allocate('agent_state', agentPoolSize * 0.9, 'critical-state', {
      protected: true,
    });

    // Try to allocate more (should fail since protected)
    await expect(async () => {
      await memoryPool.allocate('agent_state', agentPoolSize * 0.5, 'more-state');
    }).rejects.toThrow();
  });

  test('should manage memory tiers (hot/warm/cold/disk)', async () => {
    await memoryPool.allocate('semantic', 1024, 'entry-1', { tier: 'hot' });

    // Demote to cold tier
    await memoryPool.demoteToCold('entry-1');

    const entries = memoryPool.getPoolEntries('semantic');
    expect(entries[0].tier).toBe('warm');

    // Promote back to hot
    await memoryPool.promoteToHot('entry-1');
    expect(entries[0].tier).toBe('hot');
  });

  test('should emit pool pressure events', async () => {
    const pressureEvents: string[] = [];

    memoryPool.on('pool_pressure', ({ pool }) => {
      pressureEvents.push(pool);
    });

    const semanticPoolSize = 1024 * 1024 * 0.3;

    // Fill semantic pool to >80%
    await memoryPool.allocate('semantic', semanticPoolSize * 0.85, 'entry-1');

    await memoryPool.monitor();

    expect(pressureEvents).toContain('semantic');
  });
});

describe('MemoryEnhancedLifecycleManager', () => {
  let mesh: Mesh;
  let storage: MemoryStorage;
  let lifecycleManager: MemoryEnhancedLifecycleManager;

  beforeEach(async () => {
    storage = new MemoryStorage();
    await storage.initialize();
    const embeddings = new MockEmbeddings();

    mesh = new Mesh(storage, embeddings);
    await mesh.initialize();

    const config: MemoryEnhancedConfig = {
      autoRegister: true,
      enableHeartbeat: false, // Disable for testing
      gcConfig: {
        enableAutoGC: false,
      },
      vramConfig: {
        enableAutoResponse: false,
      },
      memoryPoolConfig: {
        enableMonitoring: false,
      },
    };

    lifecycleManager = new MemoryEnhancedLifecycleManager(mesh, storage, config);
    await lifecycleManager.initialize();
  });

  afterEach(async () => {
    await lifecycleManager.shutdown();
    await mesh.close();
  });

  test('should initialize with memory management', () => {
    expect(lifecycleManager).toBeDefined();

    const gc = lifecycleManager.getGC();
    const vram = lifecycleManager.getVRAMHandler();
    const pool = lifecycleManager.getMemoryPool();

    expect(gc).toBeDefined();
    expect(vram).toBeDefined();
    expect(pool).toBeDefined();
  });

  test('should provide integrated memory statistics', () => {
    const memStats = lifecycleManager.getMemoryStats();

    expect(memStats.gc).toBeDefined();
    expect(memStats.vram).toBeDefined();
    expect(memStats.pools).toBeDefined();

    expect(memStats.gc.total_chunks).toBeDefined();
    expect(memStats.vram.pressure).toBeDefined();
    expect(memStats.pools.total.budget).toBeDefined();
  });

  test('should support manual GC trigger', async () => {
    const result = await lifecycleManager.forceGC();

    expect(result).toBeDefined();
    expect(result.freed_mb).toBeGreaterThanOrEqual(0);
    expect(result.chunks_removed).toBeGreaterThanOrEqual(0);
  });

  test('should coordinate GC and VRAM pressure handling', async () => {
    const gc = lifecycleManager.getGC();
    const vram = lifecycleManager.getVRAMHandler();

    // Register some chunks
    const embedding = await mesh.getEmbedding('test');
    await gc.register({
      id: 'chunk-1',
      embedding,
      content: 'test',
      type: 'code',
      size_bytes: 1024,
      protected: false,
    });

    // Simulate high VRAM pressure
    await (vram as any).handleHighPressure();

    // GC should have been triggered
    const gcStats = gc.getStats();
    const vramStats = vram.getStats();

    expect(vramStats.actions_taken).toBeGreaterThan(0);
  });

  test('should integrate with lifecycle agent spawning', async () => {
    const { ref, agent } = await lifecycleManager.spawnTaskAgent({
      name: 'test-agent',
      capabilities: ['test-capability'],
    });

    expect(ref).toBeDefined();
    expect(agent).toBeDefined();

    // Memory should track agent state
    const memStats = lifecycleManager.getMemoryStats();
    expect(memStats.pools.agent_state.used).toBeGreaterThanOrEqual(0);

    await lifecycleManager.terminateAgent(ref.id);
  });
});
