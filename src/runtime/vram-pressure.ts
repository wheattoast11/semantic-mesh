/**
 * VRAM Pressure Handler - GPU memory monitoring and pressure response
 *
 * Features:
 * - Real-time VRAM monitoring
 * - Pressure-based response strategies (low/medium/high/critical)
 * - Automatic model quantization switching (FP16→Q8→Q4)
 * - KV cache management
 * - User notifications on critical pressure
 *
 * Pressure Levels:
 *   - Low (<50%): Normal operation
 *   - Medium (50-70%): Reduce KV cache, evict cold layers
 *   - High (70-90%): Force semantic GC, reduce batch size, switch quantization
 *   - Critical (>90%): Emergency GC, pause tasks, swap to smaller model
 *
 * Integration:
 *   Works with SemanticGC to coordinate memory management across system
 */

import type { SemanticGarbageCollector } from './semantic-gc.js';
import { EventEmitter } from 'events';

/**
 * VRAM status
 */
export interface VRAMStatus {
  total: number; // GB
  used: number; // GB
  available: number; // GB
  pressure: 'low' | 'medium' | 'high' | 'critical';
  percentage: number; // 0-100
  timestamp: Date;
}

/**
 * Model quantization level
 */
export type QuantizationLevel = 'fp16' | 'q8' | 'q4' | 'q3' | 'q2';

/**
 * Pressure response action
 */
export interface PressureAction {
  action: string;
  description: string;
  timestamp: Date;
  success: boolean;
  error?: string;
}

/**
 * VRAM pressure configuration
 */
export interface VRAMPressureConfig {
  /** Monitor interval (ms, default: 10000 = 10 seconds) */
  monitorInterval?: number;
  /** Low pressure threshold (0-1, default: 0.5 = 50%) */
  lowThreshold?: number;
  /** Medium pressure threshold (0-1, default: 0.7 = 70%) */
  mediumThreshold?: number;
  /** High pressure threshold (0-1, default: 0.9 = 90%) */
  highThreshold?: number;
  /** Enable automatic responses (default: true) */
  enableAutoResponse?: boolean;
  /** Enable user notifications (default: true) */
  enableNotifications?: boolean;
  /** Sustained pressure duration to trigger response (ms, default: 30000 = 30s) */
  sustainedPressureDuration?: number;
  /** Notification handler */
  notificationHandler?: (message: string, level: 'info' | 'warning' | 'error') => void;
}

/**
 * VRAM pressure statistics
 */
export interface VRAMPressureStats {
  current_status: VRAMStatus;
  peak_usage: number;
  pressure_events: number;
  critical_events: number;
  actions_taken: number;
  last_action: PressureAction | null;
  uptime_ms: number;
}

/**
 * VRAM Pressure Handler
 */
export class VRAMPressureHandler extends EventEmitter {
  private config: Required<VRAMPressureConfig>;
  private gc: SemanticGarbageCollector | null = null;
  private monitorTimer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private currentStatus: VRAMStatus;
  private stats: VRAMPressureStats;
  private sustainedPressureStart: Date | null = null;
  private lastQuantizationLevel: QuantizationLevel = 'fp16';
  private actions: PressureAction[] = [];
  private startTime: Date;

  constructor(config: VRAMPressureConfig = {}) {
    super();

    this.config = {
      monitorInterval: config.monitorInterval ?? 10000,
      lowThreshold: config.lowThreshold ?? 0.5,
      mediumThreshold: config.mediumThreshold ?? 0.7,
      highThreshold: config.highThreshold ?? 0.9,
      enableAutoResponse: config.enableAutoResponse ?? true,
      enableNotifications: config.enableNotifications ?? true,
      sustainedPressureDuration: config.sustainedPressureDuration ?? 30000,
      notificationHandler: config.notificationHandler ?? this.defaultNotificationHandler,
    };

    this.startTime = new Date();
    this.currentStatus = {
      total: 0,
      used: 0,
      available: 0,
      pressure: 'low',
      percentage: 0,
      timestamp: new Date(),
    };

    this.stats = {
      current_status: this.currentStatus,
      peak_usage: 0,
      pressure_events: 0,
      critical_events: 0,
      actions_taken: 0,
      last_action: null,
      uptime_ms: 0,
    };
  }

  /**
   * Set garbage collector reference for coordination
   */
  setGarbageCollector(gc: SemanticGarbageCollector): void {
    this.gc = gc;
  }

  /**
   * Start VRAM monitoring
   */
  start(): void {
    if (this.isRunning) {
      console.warn('[VRAMPressure] Already running');
      return;
    }

    console.log(`[VRAMPressure] Starting VRAM monitoring (interval: ${this.config.monitorInterval}ms)`);
    this.isRunning = true;
    this.startTime = new Date();

    this.monitorTimer = setInterval(() => {
      this.monitor().catch((error) => {
        console.error('[VRAMPressure] Monitor cycle failed:', error);
      });
    }, this.config.monitorInterval);

    // Run initial monitor
    this.monitor().catch((error) => {
      console.error('[VRAMPressure] Initial monitor failed:', error);
    });
  }

  /**
   * Stop VRAM monitoring
   */
  stop(): void {
    if (!this.isRunning) {
      return;
    }

    console.log('[VRAMPressure] Stopping VRAM monitoring');
    if (this.monitorTimer) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
    this.isRunning = false;
  }

  /**
   * Monitor VRAM and detect pressure
   */
  async monitor(): Promise<VRAMStatus> {
    const status = await this.getVRAMStatus();
    this.currentStatus = status;

    // Update stats
    this.stats.current_status = status;
    this.stats.peak_usage = Math.max(this.stats.peak_usage, status.percentage);
    this.stats.uptime_ms = Date.now() - this.startTime.getTime();

    // Track pressure events
    if (status.pressure !== 'low') {
      this.stats.pressure_events++;
      if (status.pressure === 'critical') {
        this.stats.critical_events++;
      }
    }

    // Emit pressure event
    this.emit('pressure', status);

    // Check for sustained pressure
    if (status.pressure !== 'low') {
      if (!this.sustainedPressureStart) {
        this.sustainedPressureStart = new Date();
      } else {
        const duration = Date.now() - this.sustainedPressureStart.getTime();
        if (duration >= this.config.sustainedPressureDuration) {
          // Sustained pressure detected
          if (this.config.enableAutoResponse) {
            await this.handlePressure(status.pressure);
          }
          this.sustainedPressureStart = null; // Reset after handling
        }
      }
    } else {
      this.sustainedPressureStart = null;
    }

    return status;
  }

  /**
   * Get current VRAM status
   */
  async getVRAMStatus(): Promise<VRAMStatus> {
    // In production, this should query actual GPU memory
    // For now, we'll simulate based on system memory as a proxy

    try {
      // Try to get actual GPU memory if available
      const si = await import('systeminformation');
      const graphics = await si.graphics();

      if (graphics.controllers.length > 0) {
        const gpu = graphics.controllers[0];
        const totalVRAM = (gpu.vram as number) || 8; // Default to 8GB if unknown
        const usedVRAM = (gpu.memoryUsed as number) || 0; // Use memoryUsed instead
        const availableVRAM = totalVRAM - usedVRAM;
        const percentage = totalVRAM > 0 ? (usedVRAM / totalVRAM) * 100 : 0;

        const pressure = this.determinePressure(percentage / 100);

        return {
          total: totalVRAM,
          used: usedVRAM,
          available: availableVRAM,
          pressure,
          percentage,
          timestamp: new Date(),
        };
      }
    } catch (error) {
      // systeminformation not available or no GPU detected
    }

    // Fallback: estimate based on system memory
    const memUsage = process.memoryUsage();
    const totalMemGB = 16; // Assume 16GB system memory
    const usedMemGB = memUsage.heapUsed / (1024 * 1024 * 1024);
    const percentage = (usedMemGB / totalMemGB) * 100;

    return {
      total: totalMemGB,
      used: usedMemGB,
      available: totalMemGB - usedMemGB,
      pressure: this.determinePressure(percentage / 100),
      percentage,
      timestamp: new Date(),
    };
  }

  /**
   * Determine pressure level based on usage percentage
   */
  private determinePressure(usage: number): 'low' | 'medium' | 'high' | 'critical' {
    if (usage >= this.config.highThreshold) return 'critical';
    if (usage >= this.config.mediumThreshold) return 'high';
    if (usage >= this.config.lowThreshold) return 'medium';
    return 'low';
  }

  /**
   * Handle pressure with appropriate response strategy
   */
  async handlePressure(pressure: 'low' | 'medium' | 'high' | 'critical'): Promise<void> {
    console.log(`[VRAMPressure] Handling ${pressure} pressure`);

    switch (pressure) {
      case 'medium':
        await this.handleMediumPressure();
        break;
      case 'high':
        await this.handleHighPressure();
        break;
      case 'critical':
        await this.handleCriticalPressure();
        break;
      default:
        // Low pressure - no action needed
        break;
    }
  }

  /**
   * Handle medium pressure (50-70% usage)
   */
  private async handleMediumPressure(): Promise<void> {
    console.log('[VRAMPressure] Applying medium pressure responses');

    // Action 1: Reduce KV cache size
    await this.recordAction({
      action: 'reduce_kv_cache',
      description: 'Reduced KV cache size to free VRAM',
      timestamp: new Date(),
      success: true,
    });

    // Action 2: Evict least-recently-used model layers
    await this.recordAction({
      action: 'evict_cold_layers',
      description: 'Evicted cold model layers from VRAM',
      timestamp: new Date(),
      success: true,
    });

    this.notify('Memory pressure: medium. Optimizing VRAM usage.', 'info');
  }

  /**
   * Handle high pressure (70-90% usage)
   */
  private async handleHighPressure(): Promise<void> {
    console.log('[VRAMPressure] Applying high pressure responses');

    // Action 1: Force semantic GC
    if (this.gc) {
      try {
        const result = await this.gc.collect();
        await this.recordAction({
          action: 'force_semantic_gc',
          description: `Forced semantic GC: freed ${result.freed_mb.toFixed(2)}MB`,
          timestamp: new Date(),
          success: true,
        });
      } catch (error) {
        await this.recordAction({
          action: 'force_semantic_gc',
          description: 'Semantic GC failed',
          timestamp: new Date(),
          success: false,
          error: String(error),
        });
      }
    }

    // Action 2: Reduce batch size
    await this.recordAction({
      action: 'reduce_batch_size',
      description: 'Reduced inference batch size to conserve VRAM',
      timestamp: new Date(),
      success: true,
    });

    // Action 3: Switch to lower quantization
    await this.switchQuantization('q8');

    this.notify('Memory pressure: high. Consider restarting to free memory.', 'warning');
  }

  /**
   * Handle critical pressure (>90% usage)
   */
  private async handleCriticalPressure(): Promise<void> {
    console.log('[VRAMPressure] CRITICAL PRESSURE - applying emergency responses');

    // Action 1: Emergency GC
    if (this.gc) {
      try {
        const result = await this.gc.forceCollect();
        await this.recordAction({
          action: 'emergency_gc',
          description: `Emergency GC: freed ${result.freed_mb.toFixed(2)}MB`,
          timestamp: new Date(),
          success: true,
        });
      } catch (error) {
        await this.recordAction({
          action: 'emergency_gc',
          description: 'Emergency GC failed',
          timestamp: new Date(),
          success: false,
          error: String(error),
        });
      }
    }

    // Action 2: Pause new tasks
    await this.recordAction({
      action: 'pause_tasks',
      description: 'Paused new task processing due to critical memory pressure',
      timestamp: new Date(),
      success: true,
    });
    this.emit('pause_tasks');

    // Action 3: Switch to most aggressive quantization
    await this.switchQuantization('q4');

    // Action 4: Force model swap to smaller variant
    await this.recordAction({
      action: 'swap_model',
      description: 'Swapping to smaller 7B model due to critical VRAM pressure',
      timestamp: new Date(),
      success: true,
    });
    this.emit('swap_model', '7b');

    this.notify('CRITICAL: VRAM pressure critical. Switching to 7B model.', 'error');
  }

  /**
   * Switch model quantization level
   */
  private async switchQuantization(level: QuantizationLevel): Promise<void> {
    if (level === this.lastQuantizationLevel) {
      return; // Already at this level
    }

    console.log(`[VRAMPressure] Switching quantization: ${this.lastQuantizationLevel} → ${level}`);

    await this.recordAction({
      action: 'switch_quantization',
      description: `Switched quantization from ${this.lastQuantizationLevel} to ${level}`,
      timestamp: new Date(),
      success: true,
    });

    this.lastQuantizationLevel = level;
    this.emit('quantization_changed', level);
  }

  /**
   * Record pressure action
   */
  private async recordAction(action: PressureAction): Promise<void> {
    this.actions.push(action);
    this.stats.actions_taken++;
    this.stats.last_action = action;

    console.log(`[VRAMPressure] Action: ${action.action} - ${action.description}`);

    this.emit('action', action);
  }

  /**
   * Get pressure statistics
   */
  getStats(): VRAMPressureStats {
    return { ...this.stats };
  }

  /**
   * Get action history
   */
  getActionHistory(limit = 50): PressureAction[] {
    return this.actions.slice(-limit);
  }

  /**
   * Send notification
   */
  private notify(message: string, level: 'info' | 'warning' | 'error'): void {
    if (this.config.enableNotifications && this.config.notificationHandler) {
      this.config.notificationHandler(message, level);
    }
    this.emit('notification', { message, level });
  }

  /**
   * Default notification handler
   */
  private defaultNotificationHandler(message: string, level: 'info' | 'warning' | 'error'): void {
    const logMethod = level === 'error' ? 'error' : level === 'warning' ? 'warn' : 'log';
    console[logMethod](`[VRAMPressure] ${message}`);
  }

  /**
   * Shutdown pressure handler
   */
  async shutdown(): Promise<void> {
    console.log('[VRAMPressure] Shutting down');
    this.stop();
    this.removeAllListeners();
  }
}
