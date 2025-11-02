/**
 * Memory-Enhanced Lifecycle Manager
 *
 * Extension of AgentLifecycleManager with integrated memory management:
 * - Semantic Garbage Collection
 * - VRAM Pressure Handling
 * - Memory Pool Management
 *
 * Usage:
 *   const manager = new MemoryEn hancedLifecycleManager(mesh, storage, config);
 *   await manager.initialize();
 */

import { Mesh } from '../core/mesh.js';
import type { StorageBackend } from '../storage/types.js';
import {
  AgentLifecycleManager,
  type LifecycleManagerConfig,
} from './lifecycle-manager.js';
import { SemanticGarbageCollector, type GCConfig, type GCStats } from './semantic-gc.js';
import { VRAMPressureHandler, type VRAMPressureConfig, type VRAMStatus } from './vram-pressure.js';
import { MemoryPoolManager, type MemoryPoolConfig, type MemoryPoolStats } from './memory-pool.js';

/**
 * Memory-enhanced lifecycle manager configuration
 */
export interface MemoryEnhancedConfig extends LifecycleManagerConfig {
  /** Semantic GC configuration */
  gcConfig?: GCConfig;
  /** VRAM pressure handler configuration */
  vramConfig?: VRAMPressureConfig;
  /** Memory pool configuration */
  memoryPoolConfig?: MemoryPoolConfig;
}

/**
 * Memory-enhanced lifecycle manager with integrated memory management
 */
export class MemoryEnhancedLifecycleManager extends AgentLifecycleManager {
  // @ts-ignore - Storage backend preserved for future direct access
  private _storage: StorageBackend;
  private gc: SemanticGarbageCollector;
  private vramHandler: VRAMPressureHandler;
  private memoryPool: MemoryPoolManager;

  constructor(
    mesh: Mesh,
    storage: StorageBackend,
    config: MemoryEnhancedConfig = {}
  ) {
    super(mesh, config);

    this._storage = storage;

    // Initialize memory components
    this.memoryPool = new MemoryPoolManager(config.memoryPoolConfig);
    this.gc = new SemanticGarbageCollector(mesh, storage, config.gcConfig);
    this.vramHandler = new VRAMPressureHandler({
      ...config.vramConfig,
      notificationHandler: config.notificationHandler,
    });

    // Link components
    this.memoryPool.setGarbageCollector(this.gc);
    this.memoryPool.setVRAMPressureHandler(this.vramHandler);
    this.vramHandler.setGarbageCollector(this.gc);

    // Setup VRAM event handlers
    this.setupVRAMHandlers();
  }

  /**
   * Setup VRAM pressure event handlers
   */
  private setupVRAMHandlers(): void {
    this.vramHandler.on('pause_tasks', () => {
      console.warn('[MemoryLifecycleManager] VRAM critical - pausing new task agents');
    });

    this.vramHandler.on('swap_model', (modelSize: string) => {
      console.warn(`[MemoryLifecycleManager] VRAM critical - swapping to ${modelSize} model`);
    });

    this.vramHandler.on('quantization_changed', (level: string) => {
      console.log(`[MemoryLifecycleManager] Quantization changed to ${level}`);
    });

    this.vramHandler.on('action', (action) => {
      console.log(`[MemoryLifecycleManager] VRAM action: ${action.action}`);
    });
  }

  /**
   * Initialize with memory management
   */
  async initialize(): Promise<void> {
    // Call parent initialize
    await super.initialize();

    console.log('[MemoryLifecycleManager] Starting memory management systems');

    // Start memory components
    this.gc.start();
    this.vramHandler.start();
    this.memoryPool.start();

    console.log('[MemoryLifecycleManager] Memory management systems active');
  }

  /**
   * Get memory statistics
   */
  getMemoryStats(): {
    gc: GCStats;
    vram: VRAMStatus;
    pools: MemoryPoolStats;
  } {
    return {
      gc: this.gc.getStats(),
      vram: this.vramHandler.getStats().current_status,
      pools: this.memoryPool.getStats(),
    };
  }

  /**
   * Force garbage collection (manual trigger)
   */
  async forceGC(): Promise<{ freed_mb: number; chunks_removed: number }> {
    console.log('[MemoryLifecycleManager] Manual GC triggered');
    return await this.gc.forceCollect();
  }

  /**
   * Get memory pool manager
   */
  getMemoryPool(): MemoryPoolManager {
    return this.memoryPool;
  }

  /**
   * Get GC instance
   */
  getGC(): SemanticGarbageCollector {
    return this.gc;
  }

  /**
   * Get VRAM handler
   */
  getVRAMHandler(): VRAMPressureHandler {
    return this.vramHandler;
  }

  /**
   * Shutdown with memory cleanup
   */
  async shutdown(): Promise<void> {
    console.log('[MemoryLifecycleManager] Shutting down with memory cleanup');

    // Shutdown memory components first
    await this.memoryPool.shutdown();
    await this.vramHandler.shutdown();
    await this.gc.shutdown();

    // Call parent shutdown
    await super.shutdown();

    console.log('[MemoryLifecycleManager] Shutdown complete');
  }
}
