/**
 * Memory Pool Management - Multi-tiered memory management for Zero Runtime
 *
 * Features:
 * - Semantic Memory Pool: PGlite vector store (disk-backed)
 * - Agent State Pool: In-memory (critical, never evict)
 * - Model Context Pool: Hybrid (hot = RAM, cold = disk)
 * - Skill Code Pool: Disk with hot-path caching
 *
 * Pool Allocation:
 *   Total Memory Budget: 100%
 *   - Agent State: 20% (critical, protected)
 *   - Model Context: 40% (hybrid, managed by VRAM handler)
 *   - Semantic Memory: 30% (disk-backed, managed by GC)
 *   - Skill Code: 10% (disk with hot cache)
 */

import type { SemanticGarbageCollector } from './semantic-gc.js';
import type { VRAMPressureHandler } from './vram-pressure.ts';
import { EventEmitter } from 'events';

/**
 * Memory pool type
 */
export type MemoryPoolType = 'semantic' | 'agent_state' | 'model_context' | 'skill_code';

/**
 * Memory tier
 */
export type MemoryTier = 'hot' | 'warm' | 'cold' | 'disk';

/**
 * Memory pool configuration
 */
export interface MemoryPoolConfig {
  /** Total memory budget (bytes, default: 2GB) */
  totalBudget?: number;
  /** Agent state pool allocation (0-1, default: 0.2 = 20%) */
  agentStateAllocation?: number;
  /** Model context pool allocation (0-1, default: 0.4 = 40%) */
  modelContextAllocation?: number;
  /** Semantic memory pool allocation (0-1, default: 0.3 = 30%) */
  semanticMemoryAllocation?: number;
  /** Skill code pool allocation (0-1, default: 0.1 = 10%) */
  skillCodeAllocation?: number;
  /** Enable pool monitoring (default: true) */
  enableMonitoring?: boolean;
  /** Monitor interval (ms, default: 5000 = 5s) */
  monitorInterval?: number;
}

/**
 * Pool allocation
 */
export interface PoolAllocation {
  total: number; // bytes
  used: number; // bytes
  available: number; // bytes
  percentage: number; // 0-100
  tier: MemoryTier;
  protected: boolean;
}

/**
 * Memory pool statistics
 */
export interface MemoryPoolStats {
  semantic: PoolAllocation;
  agent_state: PoolAllocation;
  model_context: PoolAllocation;
  skill_code: PoolAllocation;
  total: {
    budget: number;
    used: number;
    available: number;
    percentage: number;
  };
  timestamp: Date;
}

/**
 * Memory entry tracked by pool
 */
export interface MemoryEntry {
  id: string;
  pool: MemoryPoolType;
  tier: MemoryTier;
  size_bytes: number;
  created_at: Date;
  last_accessed: Date;
  access_count: number;
  protected: boolean;
}

/**
 * Memory Pool Manager
 */
export class MemoryPoolManager extends EventEmitter {
  private config: Required<MemoryPoolConfig>;
  private gc: SemanticGarbageCollector | null = null;
  // @ts-ignore - VRAM handler reference preserved for future pressure monitoring integration
  private _vramHandler: VRAMPressureHandler | null = null;

  // Memory tracking
  private entries: Map<string, MemoryEntry> = new Map();
  private poolUsage: Map<MemoryPoolType, number> = new Map();

  // Pool allocations
  private allocations: Map<MemoryPoolType, PoolAllocation>;

  // Monitoring
  private monitorTimer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(config: MemoryPoolConfig = {}) {
    super();

    this.config = {
      totalBudget: config.totalBudget ?? 2 * 1024 * 1024 * 1024, // 2GB
      agentStateAllocation: config.agentStateAllocation ?? 0.2,
      modelContextAllocation: config.modelContextAllocation ?? 0.4,
      semanticMemoryAllocation: config.semanticMemoryAllocation ?? 0.3,
      skillCodeAllocation: config.skillCodeAllocation ?? 0.1,
      enableMonitoring: config.enableMonitoring ?? true,
      monitorInterval: config.monitorInterval ?? 5000,
    };

    // Validate allocations sum to 1.0
    const totalAllocation =
      this.config.agentStateAllocation +
      this.config.modelContextAllocation +
      this.config.semanticMemoryAllocation +
      this.config.skillCodeAllocation;

    if (Math.abs(totalAllocation - 1.0) > 0.001) {
      throw new Error(`Pool allocations must sum to 1.0, got ${totalAllocation}`);
    }

    // Initialize pool allocations
    this.allocations = new Map([
      [
        'semantic',
        {
          total: this.config.totalBudget * this.config.semanticMemoryAllocation,
          used: 0,
          available: this.config.totalBudget * this.config.semanticMemoryAllocation,
          percentage: 0,
          tier: 'disk',
          protected: false,
        },
      ],
      [
        'agent_state',
        {
          total: this.config.totalBudget * this.config.agentStateAllocation,
          used: 0,
          available: this.config.totalBudget * this.config.agentStateAllocation,
          percentage: 0,
          tier: 'hot',
          protected: true, // Agent state is critical
        },
      ],
      [
        'model_context',
        {
          total: this.config.totalBudget * this.config.modelContextAllocation,
          used: 0,
          available: this.config.totalBudget * this.config.modelContextAllocation,
          percentage: 0,
          tier: 'warm',
          protected: false,
        },
      ],
      [
        'skill_code',
        {
          total: this.config.totalBudget * this.config.skillCodeAllocation,
          used: 0,
          available: this.config.totalBudget * this.config.skillCodeAllocation,
          percentage: 0,
          tier: 'disk',
          protected: false,
        },
      ],
    ]);

    // Initialize usage tracking
    this.poolUsage.set('semantic', 0);
    this.poolUsage.set('agent_state', 0);
    this.poolUsage.set('model_context', 0);
    this.poolUsage.set('skill_code', 0);
  }

  /**
   * Set garbage collector reference
   */
  setGarbageCollector(gc: SemanticGarbageCollector): void {
    this.gc = gc;
  }

  /**
   * Set VRAM pressure handler reference
   */
  setVRAMPressureHandler(handler: VRAMPressureHandler): void {
    this._vramHandler = handler;
  }

  /**
   * Start memory pool monitoring
   */
  start(): void {
    if (this.isRunning) {
      console.warn('[MemoryPool] Already running');
      return;
    }

    console.log('[MemoryPool] Starting memory pool monitoring');
    this.isRunning = true;

    if (this.config.enableMonitoring) {
      this.monitorTimer = setInterval(() => {
        this.monitor().catch((error) => {
          console.error('[MemoryPool] Monitor cycle failed:', error);
        });
      }, this.config.monitorInterval);
    }
  }

  /**
   * Stop memory pool monitoring
   */
  stop(): void {
    if (!this.isRunning) {
      return;
    }

    console.log('[MemoryPool] Stopping memory pool monitoring');
    if (this.monitorTimer) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
    this.isRunning = false;
  }

  /**
   * Allocate memory from pool
   */
  async allocate(
    pool: MemoryPoolType,
    sizeBytes: number,
    id: string,
    options: { protected?: boolean; tier?: MemoryTier } = {}
  ): Promise<MemoryEntry> {
    const allocation = this.allocations.get(pool);
    if (!allocation) {
      throw new Error(`Unknown pool: ${pool}`);
    }

    // Check if allocation exceeds available space
    if (sizeBytes > allocation.available) {
      console.warn(
        `[MemoryPool] Pool '${pool}' exceeded: requested ${sizeBytes}, available ${allocation.available}`
      );

      // Try to free space if pool is not protected
      if (!allocation.protected) {
        await this.freeSpace(pool, sizeBytes - allocation.available);
      } else {
        throw new Error(`Pool '${pool}' is full and protected`);
      }
    }

    // Create memory entry
    const entry: MemoryEntry = {
      id,
      pool,
      tier: options.tier ?? allocation.tier,
      size_bytes: sizeBytes,
      created_at: new Date(),
      last_accessed: new Date(),
      access_count: 0,
      protected: options.protected ?? allocation.protected,
    };

    // Update pool usage
    this.entries.set(id, entry);
    const currentUsage = this.poolUsage.get(pool) || 0;
    this.poolUsage.set(pool, currentUsage + sizeBytes);

    // Update allocation stats
    this.updatePoolAllocation(pool);

    this.emit('allocated', { pool, entry });

    return entry;
  }

  /**
   * Free memory from pool
   */
  async free(id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) {
      console.warn(`[MemoryPool] Entry not found: ${id}`);
      return;
    }

    // Update pool usage
    const currentUsage = this.poolUsage.get(entry.pool) || 0;
    this.poolUsage.set(entry.pool, Math.max(0, currentUsage - entry.size_bytes));

    // Remove entry
    this.entries.delete(id);

    // Update allocation stats
    this.updatePoolAllocation(entry.pool);

    this.emit('freed', { pool: entry.pool, entry });
  }

  /**
   * Access memory entry (update LRU tracking)
   */
  access(id: string): void {
    const entry = this.entries.get(id);
    if (entry) {
      entry.last_accessed = new Date();
      entry.access_count++;
    }
  }

  /**
   * Free space in pool by evicting entries
   */
  private async freeSpace(pool: MemoryPoolType, bytesNeeded: number): Promise<void> {
    console.log(`[MemoryPool] Freeing ${bytesNeeded} bytes from pool '${pool}'`);

    // Get evictable entries from pool (sorted by LRU)
    const poolEntries = Array.from(this.entries.values())
      .filter((e) => e.pool === pool && !e.protected)
      .sort((a, b) => a.last_accessed.getTime() - b.last_accessed.getTime());

    let freedBytes = 0;
    const toFree: string[] = [];

    for (const entry of poolEntries) {
      if (freedBytes >= bytesNeeded) {
        break;
      }
      toFree.push(entry.id);
      freedBytes += entry.size_bytes;
    }

    // Free entries
    for (const id of toFree) {
      await this.free(id);
    }

    console.log(`[MemoryPool] Freed ${freedBytes} bytes (${toFree.length} entries)`);
  }

  /**
   * Update pool allocation stats
   */
  private updatePoolAllocation(pool: MemoryPoolType): void {
    const allocation = this.allocations.get(pool);
    if (!allocation) return;

    const used = this.poolUsage.get(pool) || 0;
    allocation.used = used;
    allocation.available = allocation.total - used;
    allocation.percentage = (used / allocation.total) * 100;
  }

  /**
   * Monitor all pools
   */
  async monitor(): Promise<MemoryPoolStats> {
    // Update all pool allocations
    for (const pool of this.allocations.keys()) {
      this.updatePoolAllocation(pool);
    }

    const stats = this.getStats();

    // Emit monitoring event
    this.emit('stats', stats);

    // Check for pool pressure
    for (const [pool, allocation] of this.allocations.entries()) {
      if (allocation.percentage > 80 && !allocation.protected) {
        console.warn(`[MemoryPool] Pool '${pool}' at ${allocation.percentage.toFixed(1)}%`);
        this.emit('pool_pressure', { pool, allocation });

        // Trigger pool-specific cleanup
        if (pool === 'semantic' && this.gc) {
          await this.gc.collect();
        }
      }
    }

    return stats;
  }

  /**
   * Get memory pool statistics
   */
  getStats(): MemoryPoolStats {
    const semantic = this.allocations.get('semantic')!;
    const agentState = this.allocations.get('agent_state')!;
    const modelContext = this.allocations.get('model_context')!;
    const skillCode = this.allocations.get('skill_code')!;

    const totalUsed = semantic.used + agentState.used + modelContext.used + skillCode.used;

    return {
      semantic: { ...semantic },
      agent_state: { ...agentState },
      model_context: { ...modelContext },
      skill_code: { ...skillCode },
      total: {
        budget: this.config.totalBudget,
        used: totalUsed,
        available: this.config.totalBudget - totalUsed,
        percentage: (totalUsed / this.config.totalBudget) * 100,
      },
      timestamp: new Date(),
    };
  }

  /**
   * Get entries for a specific pool
   */
  getPoolEntries(pool: MemoryPoolType): MemoryEntry[] {
    return Array.from(this.entries.values()).filter((e) => e.pool === pool);
  }

  /**
   * Get memory usage by tier
   */
  getUsageByTier(): Map<MemoryTier, number> {
    const tierUsage = new Map<MemoryTier, number>();

    for (const entry of this.entries.values()) {
      const current = tierUsage.get(entry.tier) || 0;
      tierUsage.set(entry.tier, current + entry.size_bytes);
    }

    return tierUsage;
  }

  /**
   * Move entry to different tier (hot → warm → cold → disk)
   */
  async moveTier(id: string, newTier: MemoryTier): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) {
      throw new Error(`Entry not found: ${id}`);
    }

    console.log(`[MemoryPool] Moving ${id} from ${entry.tier} to ${newTier}`);
    entry.tier = newTier;

    this.emit('tier_changed', { id, oldTier: entry.tier, newTier });
  }

  /**
   * Promote entry to hot tier (frequent access optimization)
   */
  async promoteToHot(id: string): Promise<void> {
    await this.moveTier(id, 'hot');
  }

  /**
   * Demote entry to colder tier (free up hot memory)
   */
  async demoteToCold(id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) return;

    const newTier: MemoryTier = entry.tier === 'hot' ? 'warm' : entry.tier === 'warm' ? 'cold' : 'disk';
    await this.moveTier(id, newTier);
  }

  /**
   * Shutdown memory pool manager
   */
  async shutdown(): Promise<void> {
    console.log('[MemoryPool] Shutting down');
    this.stop();

    // Free all entries
    for (const id of this.entries.keys()) {
      await this.free(id);
    }

    this.removeAllListeners();
  }
}
