/**
 * Tests for SemanticScheduler
 *
 * Tests:
 * - Scheduler initialization
 * - Task scheduling and retrieval
 * - Semantic similarity scoring
 * - Priority-based scheduling
 * - Age-based starvation prevention
 * - Hardware-aware scheduling
 * - Preemption support
 * - Statistics tracking
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { Mesh } from '../src/core/mesh.js';
import { PGliteStorage } from '../src/storage/pglite.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';
import { SemanticScheduler, ScheduledTask } from '../src/runtime/semantic-scheduler.js';
import { v4 as uuidv4 } from 'uuid';

describe('SemanticScheduler', () => {
  let mesh: Mesh;
  let scheduler: SemanticScheduler;
  let storage: PGliteStorage;
  let embeddings: LocalEmbeddings;

  beforeEach(async () => {
    // Initialize mesh with in-memory storage
    storage = new PGliteStorage('memory://');
    embeddings = new LocalEmbeddings();
    mesh = new Mesh(storage, embeddings);
    await mesh.initialize();

    // Initialize scheduler
    scheduler = new SemanticScheduler(mesh);
    await scheduler.initialize();
  });

  afterEach(async () => {
    if (scheduler) {
      await scheduler.shutdown();
    }
    if (mesh) {
      await mesh.close();
    }
  });

  describe('Initialization', () => {
    it('should initialize successfully', async () => {
      const newScheduler = new SemanticScheduler(mesh);
      await newScheduler.initialize();

      const stats = newScheduler.getStats();
      expect(stats).toBeDefined();
      expect(stats.total_scheduled).toBe(0);

      await newScheduler.shutdown();
    });

    it('should throw error if mesh not provided', () => {
      expect(() => new SemanticScheduler(null as any)).toThrow();
    });

    it('should handle double initialization gracefully', async () => {
      await scheduler.initialize();
      const stats = scheduler.getStats();
      expect(stats).toBeDefined();
    });
  });

  describe('Task Scheduling', () => {
    it('should schedule a task successfully', async () => {
      // Create task in mesh first
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Test task' },
      });

      const embedding = await mesh.getEmbedding('Test task');

      const scheduledTask: ScheduledTask = {
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: {
          min_vram: 0,
          requires_gpu: false,
        },
      };

      await scheduler.schedule(scheduledTask);

      const stats = scheduler.getStats();
      expect(stats.total_scheduled).toBe(1);
      expect(stats.tasks_by_priority.normal).toBe(1);
    });

    it('should throw error for invalid task ID', async () => {
      const embedding = await mesh.getEmbedding('Test task');

      const invalidTask: ScheduledTask = {
        id: 'invalid-uuid',
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: {
          min_vram: 0,
          requires_gpu: false,
        },
      };

      await expect(scheduler.schedule(invalidTask)).rejects.toThrow();
    });

    it('should throw error for missing embedding', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Test task' },
      });

      const invalidTask: ScheduledTask = {
        id: taskId,
        embedding: null as any,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: {
          min_vram: 0,
          requires_gpu: false,
        },
      };

      await expect(scheduler.schedule(invalidTask)).rejects.toThrow();
    });

    it('should throw error for invalid priority', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Test task' },
      });

      const embedding = await mesh.getEmbedding('Test task');

      const invalidTask: ScheduledTask = {
        id: taskId,
        embedding,
        priority: 1.5, // Invalid: >1
        submitted_at: new Date(),
        hardware_needs: {
          min_vram: 0,
          requires_gpu: false,
        },
      };

      await expect(scheduler.schedule(invalidTask)).rejects.toThrow();
    });
  });

  describe('Semantic Similarity Scoring', () => {
    it('should prioritize semantically similar tasks', async () => {
      // Create tasks with different semantic content
      const task1Id = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Calculate mathematical equation' },
      });
      const task1Embedding = await mesh.getEmbedding('Calculate mathematical equation');

      const task2Id = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Solve algebra problem' },
      });
      const task2Embedding = await mesh.getEmbedding('Solve algebra problem');

      const task3Id = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Cook Italian pasta recipe' },
      });
      const task3Embedding = await mesh.getEmbedding('Cook Italian pasta recipe');

      // Schedule all with same priority
      await scheduler.schedule({
        id: task1Id,
        embedding: task1Embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.schedule({
        id: task2Id,
        embedding: task2Embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.schedule({
        id: task3Id,
        embedding: task3Embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      // Agent with math context
      const mathContext = await mesh.getEmbedding('mathematics algebra solving');
      const nextTask = await scheduler.getNext(mathContext);

      expect(nextTask).toBeDefined();
      // Should prefer math-related tasks (task1 or task2) over cooking task
      expect([task1Id, task2Id]).toContain(nextTask!.id);
    });

    it('should handle no context (fallback to priority/age)', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Test task' },
      });

      const embedding = await mesh.getEmbedding('Test task');

      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.8,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      // No context provided
      const nextTask = await scheduler.getNext();

      expect(nextTask).toBeDefined();
      expect(nextTask!.id).toBe(taskId);
    });
  });

  describe('Priority-Based Scheduling', () => {
    it('should prioritize high-priority tasks', async () => {
      const lowPriorityId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Low priority task' },
      });

      const highPriorityId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'High priority task' },
      });

      const lowEmbedding = await mesh.getEmbedding('Low priority task');
      const highEmbedding = await mesh.getEmbedding('High priority task');

      // Schedule low priority first
      await scheduler.schedule({
        id: lowPriorityId,
        embedding: lowEmbedding,
        priority: 0.2,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      // Schedule high priority second
      await scheduler.schedule({
        id: highPriorityId,
        embedding: highEmbedding,
        priority: 0.9,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      const nextTask = await scheduler.getNext();

      expect(nextTask).toBeDefined();
      expect(nextTask!.id).toBe(highPriorityId);
    });

    it('should categorize tasks into priority buckets', async () => {
      const lowId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Low' },
      });
      const normalId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Normal' },
      });
      const highId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'High' },
      });
      const criticalId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Critical' },
      });

      const lowEmb = await mesh.getEmbedding('Low');
      const normalEmb = await mesh.getEmbedding('Normal');
      const highEmb = await mesh.getEmbedding('High');
      const criticalEmb = await mesh.getEmbedding('Critical');

      await scheduler.schedule({
        id: lowId,
        embedding: lowEmb,
        priority: 0.1,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.schedule({
        id: normalId,
        embedding: normalEmb,
        priority: 0.4,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.schedule({
        id: highId,
        embedding: highEmb,
        priority: 0.6,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.schedule({
        id: criticalId,
        embedding: criticalEmb,
        priority: 0.9,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      const stats = scheduler.getStats();
      expect(stats.tasks_by_priority.low).toBe(1);
      expect(stats.tasks_by_priority.normal).toBe(1);
      expect(stats.tasks_by_priority.high).toBe(1);
      expect(stats.tasks_by_priority.critical).toBe(1);
    });
  });

  describe('Age-Based Starvation Prevention', () => {
    it('should increase score for older tasks', async () => {
      const oldTaskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Old task' },
      });

      const newTaskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'New task' },
      });

      const oldEmbedding = await mesh.getEmbedding('Old task');
      const newEmbedding = await mesh.getEmbedding('New task');

      // Schedule old task with timestamp 6 minutes ago
      const sixMinutesAgo = new Date(Date.now() - 6 * 60 * 1000);
      await scheduler.schedule({
        id: oldTaskId,
        embedding: oldEmbedding,
        priority: 0.3, // Lower priority
        submitted_at: sixMinutesAgo,
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      // Schedule new task with higher priority
      await scheduler.schedule({
        id: newTaskId,
        embedding: newEmbedding,
        priority: 0.7, // Higher priority
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      // Age bonus should help old task compete with higher priority new task
      const stats = scheduler.getStats();
      expect(stats.starvation_count).toBe(1); // Old task is starving
    });

    it('should detect starvation correctly', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Starving task' },
      });

      const embedding = await mesh.getEmbedding('Starving task');

      // Task from 6 minutes ago
      const sixMinutesAgo = new Date(Date.now() - 6 * 60 * 1000);
      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: sixMinutesAgo,
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      const stats = scheduler.getStats();
      expect(stats.starvation_count).toBeGreaterThan(0);
    });
  });

  describe('Hardware-Aware Scheduling', () => {
    it('should schedule CPU tasks without GPU check', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'CPU task' },
      });

      const embedding = await mesh.getEmbedding('CPU task');

      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: {
          min_vram: 0,
          requires_gpu: false,
        },
      });

      const nextTask = await scheduler.getNext();
      expect(nextTask).toBeDefined();
      expect(nextTask!.id).toBe(taskId);
    });

    it('should schedule GPU tasks with VRAM check', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'GPU task' },
      });

      const embedding = await mesh.getEmbedding('GPU task');

      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: {
          min_vram: 8192, // 8GB
          requires_gpu: true,
        },
      });

      const nextTask = await scheduler.getNext();
      expect(nextTask).toBeDefined();
      expect(nextTask!.id).toBe(taskId);

      // Check GPU resources
      const gpus = scheduler.getGPUResources();
      expect(gpus.length).toBeGreaterThan(0);
    });

    it('should skip tasks that exceed VRAM limit', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Large GPU task' },
      });

      const embedding = await mesh.getEmbedding('Large GPU task');

      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: {
          min_vram: 100000, // 100GB - exceeds available
          requires_gpu: true,
        },
      });

      const nextTask = await scheduler.getNext();
      expect(nextTask).toBeNull(); // Can't schedule - not enough VRAM
    });
  });

  describe('Preemption Support', () => {
    it('should preempt a task successfully', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Preemptible task' },
      });

      const embedding = await mesh.getEmbedding('Preemptible task');

      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      const preempted = await scheduler.preempt(taskId);
      expect(preempted).toBe(true);

      const stats = scheduler.getStats();
      expect(stats.preemption_count).toBe(1);
    });

    it('should prevent excessive preemption', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Over-preempted task' },
      });

      const embedding = await mesh.getEmbedding('Over-preempted task');

      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
        preemption_count: 2, // Already at max
      });

      const preempted = await scheduler.preempt(taskId);
      expect(preempted).toBe(false); // Can't preempt - at limit
    });

    it('should track preemption rate', async () => {
      const taskIds = [];
      for (let i = 0; i < 5; i++) {
        const taskId = await mesh.emit({
          type: 'task_pending',
          payload: { description: `Task ${i}` },
        });
        taskIds.push(taskId);

        const embedding = await mesh.getEmbedding(`Task ${i}`);
        await scheduler.schedule({
          id: taskId,
          embedding,
          priority: 0.5,
          submitted_at: new Date(),
          hardware_needs: { min_vram: 0, requires_gpu: false },
        });
      }

      // Preempt 2 tasks
      await scheduler.preempt(taskIds[0]);
      await scheduler.preempt(taskIds[1]);

      // Complete 2 tasks
      await scheduler.complete(taskIds[2]);
      await scheduler.complete(taskIds[3]);

      const stats = scheduler.getStats();
      expect(stats.preemption_count).toBe(2);
      expect(stats.total_completed).toBe(2);
      expect(stats.preemption_rate).toBe(1.0); // 2 preemptions / 2 completions = 100%
    });
  });

  describe('Task Completion', () => {
    it('should mark task as completed', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Completable task' },
      });

      const embedding = await mesh.getEmbedding('Completable task');

      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.complete(taskId);

      const stats = scheduler.getStats();
      expect(stats.total_completed).toBe(1);
    });

    it('should track wait time on completion', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Wait time task' },
      });

      const embedding = await mesh.getEmbedding('Wait time task');

      const submittedAt = new Date(Date.now() - 2000); // 2 seconds ago
      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: submittedAt,
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.complete(taskId);

      const stats = scheduler.getStats();
      expect(stats.average_wait_time_ms).toBeGreaterThan(0);
    });

    it('should update priority-specific wait times', async () => {
      const highPriorityId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'High priority' },
      });

      const lowPriorityId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Low priority' },
      });

      const highEmb = await mesh.getEmbedding('High priority');
      const lowEmb = await mesh.getEmbedding('Low priority');

      await scheduler.schedule({
        id: highPriorityId,
        embedding: highEmb,
        priority: 0.8,
        submitted_at: new Date(Date.now() - 1000),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.schedule({
        id: lowPriorityId,
        embedding: lowEmb,
        priority: 0.2,
        submitted_at: new Date(Date.now() - 5000),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.complete(highPriorityId);
      await scheduler.complete(lowPriorityId);

      const stats = scheduler.getStats();
      expect(stats.wait_times_by_priority.high).toBeGreaterThan(0);
      expect(stats.wait_times_by_priority.low).toBeGreaterThan(0);
    });
  });

  describe('Statistics', () => {
    it('should track comprehensive statistics', async () => {
      const stats = scheduler.getStats();

      expect(stats).toHaveProperty('total_scheduled');
      expect(stats).toHaveProperty('total_completed');
      expect(stats).toHaveProperty('average_wait_time_ms');
      expect(stats).toHaveProperty('average_relevance_score');
      expect(stats).toHaveProperty('starvation_count');
      expect(stats).toHaveProperty('preemption_count');
      expect(stats).toHaveProperty('preemption_rate');
      expect(stats).toHaveProperty('tasks_by_priority');
      expect(stats).toHaveProperty('wait_times_by_priority');
    });

    it('should provide task scores for monitoring', async () => {
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Scored task' },
      });

      const embedding = await mesh.getEmbedding('Scored task');

      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.5,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      await scheduler.getNext();

      const scores = scheduler.getTaskScores();
      expect(scores.length).toBeGreaterThan(0);
      expect(scores[0]).toHaveProperty('task_id');
      expect(scores[0]).toHaveProperty('total_score');
      expect(scores[0]).toHaveProperty('similarity_score');
      expect(scores[0]).toHaveProperty('priority_score');
      expect(scores[0]).toHaveProperty('age_score');
      expect(scores[0]).toHaveProperty('hardware_penalty');
      expect(scores[0]).toHaveProperty('breakdown');
    });
  });

  describe('Integration with Mesh', () => {
    it('should work with mesh task lifecycle', async () => {
      // Emit task
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Integration test task', priority: 0.7 },
      });

      const embedding = await mesh.getEmbedding('Integration test task');

      // Schedule
      await scheduler.schedule({
        id: taskId,
        embedding,
        priority: 0.7,
        submitted_at: new Date(),
        hardware_needs: { min_vram: 0, requires_gpu: false },
      });

      // Get next
      const nextTask = await scheduler.getNext();
      expect(nextTask).toBeDefined();
      expect(nextTask!.id).toBe(taskId);
      expect(nextTask!.type).toBe('task_pending');

      // Complete
      await scheduler.complete(taskId);

      const stats = scheduler.getStats();
      expect(stats.total_scheduled).toBe(1);
      expect(stats.total_completed).toBe(1);
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid UUID in preempt', async () => {
      await expect(scheduler.preempt('invalid-uuid')).rejects.toThrow();
    });

    it('should handle invalid UUID in complete', async () => {
      await expect(scheduler.complete('invalid-uuid')).rejects.toThrow();
    });

    it('should handle missing task in preempt', async () => {
      const nonExistentId = uuidv4();
      await expect(scheduler.preempt(nonExistentId)).rejects.toThrow();
    });

    it('should handle missing task in complete', async () => {
      const nonExistentId = uuidv4();
      await expect(scheduler.complete(nonExistentId)).rejects.toThrow();
    });
  });
});
