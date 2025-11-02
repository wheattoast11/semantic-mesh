/**
 * SemanticScheduler - Intelligent task scheduling based on semantic relevance
 *
 * Schedules tasks by relevance rather than FIFO order, considering:
 * - Semantic similarity to current context (50% weight)
 * - User-set priority (30% weight)
 * - Age-based starvation prevention (20% weight)
 * - Hardware constraints (VRAM availability)
 *
 * Features:
 * - O(log n) scheduling via HNSW index
 * - Hardware-aware task placement
 * - Preemption support for high-priority tasks
 * - Cache-friendly task colocating
 * - Starvation detection
 *
 * Usage:
 *   const scheduler = new SemanticScheduler(mesh);
 *   await scheduler.initialize();
 *
 *   // Submit task
 *   await scheduler.schedule({
 *     id: taskId,
 *     embedding: taskEmbedding,
 *     priority: 0.8,
 *     submitted_at: new Date(),
 *     hardware_needs: { min_vram: 8192, requires_gpu: true }
 *   });
 *
 *   // Get next task for agent
 *   const task = await scheduler.getNext(agentContextEmbedding);
 */

import { Mesh } from '../core/mesh.js';
import type { Task } from '../core/types.js';
import {
  ValidationError,
  StorageError,
  TimeoutError,
  withTimeout,
  withErrorContext,
  isValidUUID,
} from '../core/errors.js';
import { getGlobalMetrics } from '../observability/metrics.js';

/**
 * Hardware requirements for task execution
 */
export interface HardwareNeeds {
  min_vram: number; // Minimum VRAM in MB
  requires_gpu: boolean; // GPU required
  requires_cpu?: boolean; // CPU execution allowed
  preferred_gpu?: number; // Preferred GPU index
}

/**
 * Task with scheduling metadata
 */
export interface ScheduledTask {
  id: string;
  embedding: number[];
  priority: number; // 0-1 scale (0=low, 0.5=normal, 1=critical)
  submitted_at: Date;
  hardware_needs: HardwareNeeds;
  preemption_count?: number; // Number of times preempted
  agent_context?: string; // Current agent context for cache affinity
}

/**
 * Scheduling score breakdown
 */
export interface ScheduleScore {
  task_id: string;
  total_score: number;
  similarity_score: number;
  priority_score: number;
  age_score: number;
  hardware_penalty: number;
  breakdown: string;
}

/**
 * Hardware resource tracking
 */
export interface GPUResource {
  gpu_index: number;
  total_vram_mb: number;
  available_vram_mb: number;
  current_tasks: string[];
}

/**
 * Scheduler statistics
 */
export interface SchedulerStats {
  total_scheduled: number;
  total_completed: number;
  average_wait_time_ms: number;
  average_relevance_score: number;
  starvation_count: number; // Tasks waiting >5min
  preemption_count: number;
  preemption_rate: number; // Percentage
  tasks_by_priority: {
    low: number;
    normal: number;
    high: number;
    critical: number;
  };
  wait_times_by_priority: {
    low: number;
    normal: number;
    high: number;
    critical: number;
  };
}

/**
 * Scheduling algorithm weights
 */
const WEIGHTS = {
  SEMANTIC_SIMILARITY: 0.5,
  PRIORITY: 0.3,
  AGE: 0.2,
};

/**
 * Scheduling constants
 */
const CONSTANTS = {
  MAX_AGE_SECONDS: 300, // 5 minutes = max age score
  MAX_PREEMPTIONS: 2, // Max preemptions per task
  STARVATION_THRESHOLD_MS: 300000, // 5 minutes
  PREEMPTION_ALERT_RATE: 0.2, // Alert if >20% preemption rate
};

/**
 * Semantic-aware task scheduler
 */
export class SemanticScheduler {
  private mesh: Mesh;
  private scheduledTasks: Map<string, ScheduledTask> = new Map();
  private taskScores: Map<string, ScheduleScore> = new Map();
  private gpuResources: Map<number, GPUResource> = new Map();
  // @ts-ignore - Metrics instance preserved for future instrumentation
  private _metrics: ReturnType<typeof getGlobalMetrics>;
  private isInitialized = false;

  // Statistics tracking
  private stats: SchedulerStats = {
    total_scheduled: 0,
    total_completed: 0,
    average_wait_time_ms: 0,
    average_relevance_score: 0,
    starvation_count: 0,
    preemption_count: 0,
    preemption_rate: 0,
    tasks_by_priority: { low: 0, normal: 0, high: 0, critical: 0 },
    wait_times_by_priority: { low: 0, normal: 0, high: 0, critical: 0 },
  };

  constructor(mesh: Mesh) {
    if (!mesh) {
      throw new ValidationError('Mesh instance is required', { mesh });
    }

    this.mesh = mesh;
    this._metrics = getGlobalMetrics({
      defaultLabels: { room_id: mesh.getRoomId() },
    });
  }

  /**
   * Initialize scheduler and create scheduling tables
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      console.warn('[SemanticScheduler] Already initialized');
      return;
    }

    console.log('[SemanticScheduler] Initializing scheduler...');

    return withErrorContext(async () => {
      // Create scheduling metadata table
      try {
        await withTimeout(
          this.mesh.exec(`
            CREATE TABLE IF NOT EXISTS scheduled_tasks (
              id UUID PRIMARY KEY,
              room_id TEXT NOT NULL,
              embedding VECTOR(384),
              priority REAL NOT NULL CHECK (priority >= 0 AND priority <= 1),
              submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              scheduled_at TIMESTAMPTZ,
              completed_at TIMESTAMPTZ,
              hardware_needs JSONB NOT NULL,
              preemption_count INTEGER DEFAULT 0,
              agent_context TEXT,
              last_score REAL,
              wait_time_ms INTEGER,
              CONSTRAINT fk_event FOREIGN KEY (id) REFERENCES events(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_priority ON scheduled_tasks(priority DESC);
            CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_submitted ON scheduled_tasks(submitted_at ASC);
            CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_embedding ON scheduled_tasks USING hnsw(embedding vector_cosine_ops);
            CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_agent_context ON scheduled_tasks(agent_context);
          `),
          10000,
          'scheduler table creation'
        );
      } catch (error) {
        if (error instanceof TimeoutError) {
          throw error;
        }
        throw new StorageError('Failed to create scheduler tables', {
          originalError: error,
        });
      }

      // Initialize GPU resources (mock for now - would be real in production)
      this.initializeGPUResources();

      this.isInitialized = true;
      console.log('[SemanticScheduler] Initialization complete');
    }, 'Scheduler initialization', StorageError);
  }

  /**
   * Initialize GPU resource tracking
   * In production, this would query actual GPU state via CUDA/ROCm
   */
  private initializeGPUResources(): void {
    // Mock GPU setup - in production, query actual GPUs
    const mockGPUs = [
      { index: 0, total_vram: 24576, available_vram: 24576 }, // 24GB
      { index: 1, total_vram: 16384, available_vram: 16384 }, // 16GB
    ];

    for (const gpu of mockGPUs) {
      this.gpuResources.set(gpu.index, {
        gpu_index: gpu.index,
        total_vram_mb: gpu.total_vram,
        available_vram_mb: gpu.available_vram,
        current_tasks: [],
      });
    }

    console.log(`[SemanticScheduler] Initialized ${mockGPUs.length} GPU resources`);
  }

  /**
   * Schedule a task for execution
   * @param task - Task with scheduling metadata
   */
  async schedule(task: ScheduledTask): Promise<void> {
    this.ensureInitialized();

    return withErrorContext(async () => {
      // Validate task
      if (!task.id || !isValidUUID(task.id)) {
        throw new ValidationError('Task ID must be a valid UUID', { taskId: task.id });
      }

      if (!task.embedding || !Array.isArray(task.embedding)) {
        throw new ValidationError('Task embedding is required', { taskId: task.id });
      }

      if (typeof task.priority !== 'number' || task.priority < 0 || task.priority > 1) {
        throw new ValidationError('Priority must be between 0 and 1', {
          taskId: task.id,
          priority: task.priority,
        });
      }

      // Store in memory map
      this.scheduledTasks.set(task.id, task);

      // Persist to database
      try {
        await withTimeout(
          this.mesh.query(
            `
            INSERT INTO scheduled_tasks (id, room_id, embedding, priority, submitted_at, hardware_needs, preemption_count, agent_context)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (id) DO UPDATE
            SET priority = $4, hardware_needs = $6, preemption_count = $7, agent_context = $8
            `,
            [
              task.id,
              this.mesh.getRoomId(),
              JSON.stringify(task.embedding),
              task.priority,
              task.submitted_at,
              JSON.stringify(task.hardware_needs),
              task.preemption_count || 0,
              task.agent_context || null,
            ]
          ),
          5000,
          'task scheduling'
        );
      } catch (error) {
        if (error instanceof TimeoutError) {
          throw error;
        }
        throw new StorageError('Failed to schedule task in database', {
          originalError: error,
          taskId: task.id,
        });
      }

      // Update statistics
      this.stats.total_scheduled++;
      const priorityBucket = this.getPriorityBucket(task.priority);
      this.stats.tasks_by_priority[priorityBucket]++;

      console.log(`[SemanticScheduler] Scheduled task ${task.id} (priority: ${task.priority})`);
    }, 'Task scheduling', StorageError);
  }

  /**
   * Get next task for agent based on current context
   * @param currentContext - Agent's current context embedding (for semantic matching)
   * @param agentId - Agent ID (for tracking)
   * @returns Next task or null if no suitable task
   */
  async getNext(currentContext?: number[], _agentId?: string): Promise<Task | null> {
    this.ensureInitialized();

    return withErrorContext(async () => {
      // Get candidate tasks from database
      const candidates = await this.getCandidateTasks(currentContext);

      if (candidates.length === 0) {
        return null;
      }

      // Score each candidate
      const scoredTasks = await Promise.all(
        candidates.map((task) => this.scoreTask(task, currentContext))
      );

      // Sort by total score (descending)
      scoredTasks.sort((a, b) => b.total_score - a.total_score);

      // Find first task that meets hardware constraints
      for (const score of scoredTasks) {
        const task = candidates.find((t) => t.id === score.task_id);
        if (!task) continue;

        const scheduledTask = this.scheduledTasks.get(task.id);
        if (!scheduledTask) continue;

        // Check hardware constraints
        if (this.meetsHardwareConstraints(scheduledTask.hardware_needs)) {
          // Store score
          this.taskScores.set(task.id, score);

          // Update statistics
          this.updateStatsOnSchedule(scheduledTask, score);

          console.log(
            `[SemanticScheduler] Selected task ${task.id} (score: ${score.total_score.toFixed(3)})`
          );
          console.log(`  Breakdown: ${score.breakdown}`);

          return task;
        }
      }

      console.log('[SemanticScheduler] No task meets hardware constraints');
      return null;
    }, 'Get next task', StorageError);
  }

  /**
   * Get candidate tasks from database
   * Uses HNSW index for fast semantic similarity search
   */
  private async getCandidateTasks(currentContext?: number[]): Promise<Task[]> {
    const roomId = this.mesh.getRoomId();

    try {
      // If context provided, use semantic similarity
      if (currentContext && currentContext.length > 0) {
        const result = await withTimeout(
          this.mesh.query(
            `
            SELECT e.*, st.priority, st.submitted_at, st.hardware_needs, st.preemption_count
            FROM events e
            JOIN scheduled_tasks st ON e.id = st.id
            WHERE e.type = 'task_pending'
              AND e.claimed_by IS NULL
              AND e.room_id = $1
              AND st.room_id = $1
              AND st.scheduled_at IS NULL
              AND st.embedding <-> $2::vector < 0.8
            ORDER BY st.embedding <-> $2::vector
            LIMIT 50
            `,
            [roomId, JSON.stringify(currentContext)]
          ),
          5000,
          'candidate task query with context'
        );

        return result.rows as Task[];
      } else {
        // No context - just get by priority and age
        const result = await withTimeout(
          this.mesh.query(
            `
            SELECT e.*, st.priority, st.submitted_at, st.hardware_needs, st.preemption_count
            FROM events e
            JOIN scheduled_tasks st ON e.id = st.id
            WHERE e.type = 'task_pending'
              AND e.claimed_by IS NULL
              AND e.room_id = $1
              AND st.room_id = $1
              AND st.scheduled_at IS NULL
            ORDER BY st.priority DESC, st.submitted_at ASC
            LIMIT 50
            `,
            [roomId]
          ),
          5000,
          'candidate task query without context'
        );

        return result.rows as Task[];
      }
    } catch (error) {
      if (error instanceof TimeoutError) {
        throw error;
      }
      throw new StorageError('Failed to query candidate tasks', {
        originalError: error,
      });
    }
  }

  /**
   * Score a task based on semantic similarity, priority, and age
   */
  private async scoreTask(task: Task, currentContext?: number[]): Promise<ScheduleScore> {
    const scheduledTask = this.scheduledTasks.get(task.id);
    if (!scheduledTask) {
      throw new ValidationError('Task not in scheduler memory', { taskId: task.id });
    }

    // 1. Semantic similarity (0-1, higher = more similar)
    let similarityScore = 0;
    if (currentContext && task.embedding) {
      similarityScore = this.cosineSimilarity(currentContext, task.embedding);
    }

    // 2. Priority score (0-1, from task.priority)
    const priorityScore = scheduledTask.priority;

    // 3. Age score (0-1, based on wait time)
    const ageSeconds = (Date.now() - scheduledTask.submitted_at.getTime()) / 1000;
    const ageScore = Math.min(ageSeconds / CONSTANTS.MAX_AGE_SECONDS, 1.0);

    // 4. Hardware penalty (reduce score if tight on resources)
    const hardwarePenalty = this.calculateHardwarePenalty(scheduledTask.hardware_needs);

    // Calculate weighted total
    const totalScore =
      WEIGHTS.SEMANTIC_SIMILARITY * similarityScore +
      WEIGHTS.PRIORITY * priorityScore +
      WEIGHTS.AGE * ageScore -
      hardwarePenalty;

    const breakdown = [
      `sim=${similarityScore.toFixed(3)}*${WEIGHTS.SEMANTIC_SIMILARITY}`,
      `pri=${priorityScore.toFixed(3)}*${WEIGHTS.PRIORITY}`,
      `age=${ageScore.toFixed(3)}*${WEIGHTS.AGE}`,
      `hw_penalty=${hardwarePenalty.toFixed(3)}`,
    ].join(', ');

    return {
      task_id: task.id,
      total_score: totalScore,
      similarity_score: similarityScore,
      priority_score: priorityScore,
      age_score: ageScore,
      hardware_penalty: hardwarePenalty,
      breakdown,
    };
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      return 0;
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
   * Check if task meets hardware constraints
   */
  private meetsHardwareConstraints(needs: HardwareNeeds): boolean {
    if (!needs.requires_gpu) {
      return true; // CPU tasks always schedulable
    }

    // Check if any GPU has enough VRAM
    for (const [_, gpu] of this.gpuResources) {
      if (gpu.available_vram_mb >= needs.min_vram) {
        return true;
      }
    }

    return false;
  }

  /**
   * Calculate hardware penalty based on resource tightness
   */
  private calculateHardwarePenalty(needs: HardwareNeeds): number {
    if (!needs.requires_gpu) {
      return 0; // No penalty for CPU tasks
    }

    // Find tightest GPU (lowest available/total ratio)
    let minAvailableRatio = 1.0;
    for (const [_, gpu] of this.gpuResources) {
      if (gpu.available_vram_mb >= needs.min_vram) {
        const ratio = gpu.available_vram_mb / gpu.total_vram_mb;
        minAvailableRatio = Math.min(minAvailableRatio, ratio);
      }
    }

    // Penalty increases as resources get tighter
    // 100% available = 0 penalty
    // 50% available = 0.1 penalty
    // 25% available = 0.2 penalty
    return (1 - minAvailableRatio) * 0.3;
  }

  /**
   * Preempt a task (pause for higher priority task)
   * @param taskId - Task to preempt
   * @returns True if preempted, false if already at max preemptions
   */
  async preempt(taskId: string): Promise<boolean> {
    this.ensureInitialized();

    return withErrorContext(async () => {
      if (!isValidUUID(taskId)) {
        throw new ValidationError('Task ID must be a valid UUID', { taskId });
      }

      const task = this.scheduledTasks.get(taskId);
      if (!task) {
        throw new ValidationError('Task not found in scheduler', { taskId });
      }

      // Check preemption limit
      const preemptionCount = task.preemption_count || 0;
      if (preemptionCount >= CONSTANTS.MAX_PREEMPTIONS) {
        console.warn(
          `[SemanticScheduler] Task ${taskId} already at max preemptions (${CONSTANTS.MAX_PREEMPTIONS})`
        );
        return false;
      }

      // Update preemption count
      task.preemption_count = preemptionCount + 1;
      this.scheduledTasks.set(taskId, task);

      try {
        await withTimeout(
          this.mesh.query(
            `
            UPDATE scheduled_tasks
            SET preemption_count = $1
            WHERE id = $2
            `,
            [task.preemption_count, taskId]
          ),
          3000,
          'preemption update'
        );
      } catch (error) {
        if (error instanceof TimeoutError) {
          throw error;
        }
        throw new StorageError('Failed to update preemption count', {
          originalError: error,
          taskId,
        });
      }

      // Update statistics
      this.stats.preemption_count++;
      this.updatePreemptionRate();

      // Alert if preemption rate too high
      if (this.stats.preemption_rate > CONSTANTS.PREEMPTION_ALERT_RATE) {
        console.warn(
          `[SemanticScheduler] HIGH PREEMPTION RATE: ${(this.stats.preemption_rate * 100).toFixed(1)}% (threshold: ${CONSTANTS.PREEMPTION_ALERT_RATE * 100}%)`
        );
      }

      console.log(
        `[SemanticScheduler] Preempted task ${taskId} (count: ${task.preemption_count}/${CONSTANTS.MAX_PREEMPTIONS})`
      );

      return true;
    }, 'Task preemption', StorageError);
  }

  /**
   * Mark task as completed and remove from scheduler
   */
  async complete(taskId: string): Promise<void> {
    this.ensureInitialized();

    return withErrorContext(async () => {
      if (!isValidUUID(taskId)) {
        throw new ValidationError('Task ID must be a valid UUID', { taskId });
      }

      const task = this.scheduledTasks.get(taskId);
      if (!task) {
        throw new ValidationError('Task not found in scheduler', { taskId });
      }

      // Calculate wait time
      const waitTimeMs = Date.now() - task.submitted_at.getTime();

      try {
        await withTimeout(
          this.mesh.query(
            `
            UPDATE scheduled_tasks
            SET completed_at = NOW(), wait_time_ms = $1
            WHERE id = $2
            `,
            [waitTimeMs, taskId]
          ),
          3000,
          'completion update'
        );
      } catch (error) {
        if (error instanceof TimeoutError) {
          throw error;
        }
        throw new StorageError('Failed to mark task as completed', {
          originalError: error,
          taskId,
        });
      }

      // Update statistics
      this.stats.total_completed++;
      this.updateAverageWaitTime(waitTimeMs);

      const priorityBucket = this.getPriorityBucket(task.priority);
      this.updatePriorityWaitTime(priorityBucket, waitTimeMs);

      // Free GPU resources if needed
      if (task.hardware_needs.requires_gpu) {
        this.freeGPUResources(taskId, task.hardware_needs.min_vram);
      }

      // Remove from memory
      this.scheduledTasks.delete(taskId);
      this.taskScores.delete(taskId);

      console.log(`[SemanticScheduler] Completed task ${taskId} (wait time: ${waitTimeMs}ms)`);
    }, 'Task completion', StorageError);
  }

  /**
   * Get scheduler statistics
   */
  getStats(): SchedulerStats {
    // Recalculate starvation count
    this.stats.starvation_count = 0;
    for (const [_, task] of this.scheduledTasks) {
      const waitTime = Date.now() - task.submitted_at.getTime();
      if (waitTime > CONSTANTS.STARVATION_THRESHOLD_MS) {
        this.stats.starvation_count++;
      }
    }

    return { ...this.stats };
  }

  /**
   * Get detailed task scores for monitoring
   */
  getTaskScores(): ScheduleScore[] {
    return Array.from(this.taskScores.values());
  }

  /**
   * Get GPU resource status
   */
  getGPUResources(): GPUResource[] {
    return Array.from(this.gpuResources.values());
  }

  /**
   * Shutdown scheduler
   */
  async shutdown(): Promise<void> {
    console.log('[SemanticScheduler] Shutting down...');

    // Clear memory
    this.scheduledTasks.clear();
    this.taskScores.clear();
    this.gpuResources.clear();

    this.isInitialized = false;
    console.log('[SemanticScheduler] Shutdown complete');
  }

  // Private helper methods

  private ensureInitialized(): void {
    if (!this.isInitialized) {
      throw new ValidationError('SemanticScheduler not initialized. Call initialize() first.');
    }
  }

  private getPriorityBucket(priority: number): 'low' | 'normal' | 'high' | 'critical' {
    if (priority < 0.25) return 'low';
    if (priority < 0.5) return 'normal';
    if (priority < 0.75) return 'high';
    return 'critical';
  }

  private updateStatsOnSchedule(_task: ScheduledTask, score: ScheduleScore): void {
    // Update average relevance score
    const totalScore =
      this.stats.average_relevance_score * (this.stats.total_completed || 1) +
      score.similarity_score;
    this.stats.average_relevance_score = totalScore / (this.stats.total_completed + 1);
  }

  private updateAverageWaitTime(waitTimeMs: number): void {
    const totalWaitTime =
      this.stats.average_wait_time_ms * (this.stats.total_completed - 1) + waitTimeMs;
    this.stats.average_wait_time_ms = totalWaitTime / this.stats.total_completed;
  }

  private updatePriorityWaitTime(
    priority: 'low' | 'normal' | 'high' | 'critical',
    waitTimeMs: number
  ): void {
    const currentCount = this.stats.tasks_by_priority[priority];
    const currentAvg = this.stats.wait_times_by_priority[priority];
    this.stats.wait_times_by_priority[priority] =
      (currentAvg * (currentCount - 1) + waitTimeMs) / currentCount;
  }

  private updatePreemptionRate(): void {
    if (this.stats.total_completed > 0) {
      this.stats.preemption_rate = this.stats.preemption_count / this.stats.total_completed;
    }
  }

  private freeGPUResources(taskId: string, vramMb: number): void {
    // Find GPU with this task
    for (const [_, gpu] of this.gpuResources) {
      const taskIndex = gpu.current_tasks.indexOf(taskId);
      if (taskIndex !== -1) {
        gpu.current_tasks.splice(taskIndex, 1);
        gpu.available_vram_mb += vramMb;
        break;
      }
    }
  }
}
