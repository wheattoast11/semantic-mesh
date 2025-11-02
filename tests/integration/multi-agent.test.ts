// Integration tests for multi-agent coordination
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { Agent } from '../../src/core/agent.js';
import {
  createTestFixture,
  cleanupTestFixture,
  waitForCondition,
  sleep,
  Timer,
  type TestFixture,
} from './test-utils.js';

describe('Multi-Agent Coordination Integration Tests', () => {
  let fixture: TestFixture;

  beforeEach(async () => {
    // Create fixture with multiple agents
    fixture = await createTestFixture([
      ['database', 'postgresql', 'sql'],
      ['api', 'rest', 'http'],
      ['ml', 'tensorflow', 'training'],
    ]);
  });

  afterEach(async () => {
    await cleanupTestFixture(fixture);
  });

  describe('Task Claiming', () => {
    test('should allow single agent to claim task', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Database migration' },
      });

      const claimResult = await agent.claim(taskId);
      expect(claimResult).toBe(true);

      // Verify task is claimed
      const event = await mesh.query(
        'SELECT * FROM events WHERE id = $1',
        [taskId]
      );
      expect(event.rows[0].claimed_by).toBe(agent.id);
      expect(event.rows[0].type).toBe('task_claimed');
    });

    test('should prevent concurrent claims (race condition)', async () => {
      const { mesh, agents } = fixture;

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Shared task' },
      });

      // All agents try to claim simultaneously
      const claimResults = await Promise.all(
        agents.map(agent => agent.claim(taskId))
      );

      // Only one should succeed
      const successCount = claimResults.filter(result => result === true).length;
      expect(successCount).toBe(1);

      // Verify exactly one claim in database
      const claims = await mesh.query(
        'SELECT claimed_by FROM events WHERE id = $1 AND claimed_by IS NOT NULL',
        [taskId]
      );
      expect(claims.rows.length).toBe(1);
    });

    test('should handle multiple agents claiming different tasks', async () => {
      const { mesh, agents } = fixture;

      // Create tasks for each agent
      const taskIds = await Promise.all([
        mesh.emit({
          type: 'task_pending',
          payload: { description: 'Database task' },
        }),
        mesh.emit({
          type: 'task_pending',
          payload: { description: 'API task' },
        }),
        mesh.emit({
          type: 'task_pending',
          payload: { description: 'ML task' },
        }),
      ]);

      // Each agent claims a task
      const claimResults = await Promise.all([
        agents[0].claim(taskIds[0]),
        agents[1].claim(taskIds[1]),
        agents[2].claim(taskIds[2]),
      ]);

      // All should succeed
      expect(claimResults).toEqual([true, true, true]);

      // Verify each task is claimed by correct agent
      for (let i = 0; i < 3; i++) {
        const event = await mesh.query(
          'SELECT claimed_by FROM events WHERE id = $1',
          [taskIds[i]]
        );
        expect(event.rows[0].claimed_by).toBe(agents[i].id);
      }
    });

    test('should reject claim after task already claimed', async () => {
      const { mesh, agents } = fixture;

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Single-claim task' },
      });

      // First agent claims
      const firstClaim = await agents[0].claim(taskId);
      expect(firstClaim).toBe(true);

      // Second agent tries to claim
      const secondClaim = await agents[1].claim(taskId);
      expect(secondClaim).toBe(false);
    });

    test('should handle high concurrency (stress test)', async () => {
      const { mesh } = fixture;

      // Create many agents
      const manyAgents = await Promise.all(
        Array.from({ length: 20 }, async (_, i) => {
          const agent = new Agent(mesh, [`agent_${i}`]);
          await agent.register();
          return agent;
        })
      );

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Contested task' },
      });

      // All agents race to claim
      const claimResults = await Promise.all(
        manyAgents.map(agent => agent.claim(taskId))
      );

      // Exactly one succeeds
      const successCount = claimResults.filter(r => r === true).length;
      expect(successCount).toBe(1);

      // Cleanup
      await Promise.all(manyAgents.map(agent => agent.unregister()));
    });
  });

  describe('Task Completion Flow', () => {
    test('should complete full task lifecycle: pending → claimed → completed', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      // Create task
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Complete lifecycle task' },
      });

      // Claim task
      const claimed = await agent.claim(taskId);
      expect(claimed).toBe(true);

      // Complete task
      await agent.complete(taskId, { result: 'success' });

      // Verify completion event
      const events = await mesh.query(
        `SELECT type, payload FROM events
         WHERE id = $1 OR parent_id = $1
         ORDER BY created_at`,
        [taskId]
      );

      const types = events.rows.map(row => row.type);
      expect(types).toContain('task_claimed');
      expect(types).toContain('task_completed');
    });

    test('should handle task failure', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Failing task' },
      });

      await agent.claim(taskId);
      await agent.fail(taskId, 'Simulated failure', { details: 'test error' });

      // Verify failure event
      const events = await mesh.query(
        "SELECT type, payload FROM events WHERE parent_id = $1 AND type = 'task_failed'",
        [taskId]
      );

      expect(events.rows.length).toBeGreaterThan(0);
      expect(events.rows[0].payload.error).toBe('Simulated failure');
    });

    test('should track task duration', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Timed task' },
      });

      const claimTime = Date.now();
      await agent.claim(taskId);

      await sleep(100); // Simulate work

      await agent.complete(taskId, { result: 'done' });
      const completeTime = Date.now();

      // Query events to verify timing
      const events = await mesh.query(
        `SELECT type, created_at FROM events
         WHERE id = $1 OR parent_id = $1
         ORDER BY created_at`,
        [taskId]
      );

      const claimedEvent = events.rows.find(row => row.type === 'task_claimed');
      const completedEvent = events.rows.find(row => row.type === 'task_completed');

      expect(claimedEvent).toBeDefined();
      expect(completedEvent).toBeDefined();

      const duration = new Date(completedEvent!.created_at).getTime() -
                      new Date(claimedEvent!.created_at).getTime();
      expect(duration).toBeGreaterThanOrEqual(100);
    });
  });

  describe('Semantic Task Matching', () => {
    test('should match tasks to agents by semantic similarity', async () => {
      const { mesh, agents } = fixture;

      // Create database-related task
      const dbTaskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Optimize PostgreSQL query performance' },
      });

      // Create ML-related task
      const mlTaskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Train neural network model' },
      });

      // Query best matches for each agent
      const dbAgent = agents[0]; // database, postgresql, sql
      const mlAgent = agents[2]; // ml, tensorflow, training

      const dbMatches = await mesh.query(
        `SELECT id, embedding <-> (SELECT capabilities FROM agents WHERE id = $1)::vector as distance
         FROM events
         WHERE type = 'task_pending'
         ORDER BY distance
         LIMIT 1`,
        [dbAgent.id]
      );

      const mlMatches = await mesh.query(
        `SELECT id, embedding <-> (SELECT capabilities FROM agents WHERE id = $1)::vector as distance
         FROM events
         WHERE type = 'task_pending'
         ORDER BY distance
         LIMIT 1`,
        [mlAgent.id]
      );

      // Database agent should match database task
      expect(dbMatches.rows[0].id).toBe(dbTaskId);

      // ML agent should match ML task
      expect(mlMatches.rows[0].id).toBe(mlTaskId);
    });

    test('should subscribe to semantically matching tasks', async () => {
      const { mesh, agents } = fixture;
      const dbAgent = agents[0];

      const matchedTasks: string[] = [];

      // Subscribe to database-related tasks
      const subscription = await dbAgent.subscribe({
        semanticThreshold: 0.3,
      });

      // Process matches in background
      const processor = (async () => {
        for await (const task of subscription) {
          matchedTasks.push(task.id);
        }
      })();

      // Wait for subscription to initialize
      await sleep(200);

      // Emit database task
      await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Database migration required' },
      });

      // Emit unrelated task
      await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Design UI mockup' },
      });

      // Wait for processing
      await sleep(500);

      await subscription.unsubscribe();

      // Should have matched database task
      expect(matchedTasks.length).toBeGreaterThan(0);
    });
  });

  describe('Agent Workload Distribution', () => {
    test('should distribute tasks across available agents', async () => {
      const { mesh, agents } = fixture;

      // Create multiple tasks
      const taskIds = await Promise.all(
        Array.from({ length: 9 }, (_, i) =>
          mesh.emit({
            type: 'task_pending',
            payload: { description: `Task ${i}` },
          })
        )
      );

      // Each agent claims 3 tasks
      const claims = await Promise.all(
        agents.flatMap((agent, agentIdx) =>
          taskIds.slice(agentIdx * 3, (agentIdx + 1) * 3).map(taskId =>
            agent.claim(taskId)
          )
        )
      );

      // All claims should succeed
      expect(claims.every(result => result === true)).toBe(true);

      // Verify distribution
      for (const agent of agents) {
        const agentTasks = await mesh.query(
          'SELECT COUNT(*) as count FROM events WHERE claimed_by = $1',
          [agent.id]
        );
        expect(parseInt(agentTasks.rows[0].count as string, 10)).toBe(3);
      }
    });

    test('should query agent workload view', async () => {
      const { mesh, agents } = fixture;

      // Assign tasks to agents
      for (let i = 0; i < 2; i++) {
        const taskId = await mesh.emit({
          type: 'task_pending',
          payload: { description: `Task for agent 0, task ${i}` },
        });
        await agents[0].claim(taskId);
      }

      // Refresh materialized view if needed
      try {
        await mesh.exec('REFRESH MATERIALIZED VIEW agent_workload');
      } catch {
        // View might not support refresh in test environment
      }

      // Query workload
      const workload = await mesh.query(
        'SELECT * FROM agent_workload WHERE agent_id = $1',
        [agents[0].id]
      );

      expect(workload.rows.length).toBeGreaterThan(0);
    });
  });

  describe('Coordination Patterns', () => {
    test('should coordinate parallel task execution', async () => {
      const { mesh, agents } = fixture;
      const timer = new Timer();

      // Create parallel tasks
      const taskIds = await Promise.all(
        agents.map((_, i) =>
          mesh.emit({
            type: 'task_pending',
            payload: { description: `Parallel task ${i}` },
          })
        )
      );

      timer.start();

      // Agents claim and complete in parallel
      await Promise.all(
        agents.map(async (agent, i) => {
          await agent.claim(taskIds[i]);
          await sleep(100); // Simulate work
          await agent.complete(taskIds[i], { result: `Result ${i}` });
        })
      );

      // Should complete faster than sequential (< 500ms vs 900ms)
      timer.assertElapsedLessThan(500);
    });

    test('should handle sequential dependencies', async () => {
      const { mesh, agents } = fixture;

      // Create root task
      const rootId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Root task' },
        structuralPath: '1',
      });

      // Agent claims and completes root
      await agents[0].claim(rootId);
      await agents[0].complete(rootId, { result: 'root complete' });

      // Create dependent task
      const dependentId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Dependent task' },
        parent_id: rootId,
        structuralPath: '1.1',
      });

      // Different agent handles dependent task
      await agents[1].claim(dependentId);

      // Build context should include root task
      const context = await agents[1].buildContext(dependentId, 5);
      expect(context.some(event => event.id === rootId)).toBe(true);
    });

    test('should aggregate results from subtasks', async () => {
      const { mesh, agents } = fixture;

      const parentId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Aggregate task' },
        structuralPath: '1',
      });

      // Create subtasks
      const subtaskIds = await Promise.all([
        mesh.emit({
          type: 'task_pending',
          payload: { description: 'Subtask 1' },
          parentId,
          structuralPath: '1.1',
        }),
        mesh.emit({
          type: 'task_pending',
          payload: { description: 'Subtask 2' },
          parentId,
          structuralPath: '1.2',
        }),
        mesh.emit({
          type: 'task_pending',
          payload: { description: 'Subtask 3' },
          parentId,
          structuralPath: '1.3',
        }),
      ]);

      // Complete all subtasks
      for (let i = 0; i < 3; i++) {
        await agents[i].claim(subtaskIds[i]);
        await agents[i].complete(subtaskIds[i], { value: i + 1 });
      }

      // Query all completions
      const completions = await mesh.query(
        `SELECT payload FROM events
         WHERE parent_id = ANY($1) AND type = 'task_completed'
         ORDER BY created_at`,
        [subtaskIds]
      );

      expect(completions.rows.length).toBe(3);

      // Aggregate results
      const sum = completions.rows.reduce(
        (acc, row) => acc + (row.payload.result?.value || 0),
        0
      );
      expect(sum).toBe(6); // 1 + 2 + 3
    });
  });

  describe('Agent Failure and Recovery', () => {
    test('should handle agent disconnection', async () => {
      const { mesh } = fixture;

      const agent = new Agent(mesh, ['temporary']);
      await agent.register();

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Task with disconnection' },
      });

      await agent.claim(taskId);

      // Simulate agent crash (unregister without completing)
      await agent.unregister();

      // Task should be marked as claimed but not completed
      const event = await mesh.query(
        'SELECT claimed_by, type FROM events WHERE id = $1',
        [taskId]
      );
      expect(event.rows[0].claimed_by).toBe(agent.id);
      expect(event.rows[0].type).toBe('task_claimed');
    });

    test('should detect stale agent heartbeats', async () => {
      const { mesh } = fixture;

      const agent = new Agent(mesh, ['stale_test']);
      await agent.register();
      agent.startHeartbeat(100);

      // Wait for heartbeat
      await sleep(200);

      // Stop heartbeat (simulate crash)
      await agent.unregister();

      // Wait longer than heartbeat interval
      await sleep(500);

      // Query stale agents (no heartbeat in last 200ms)
      const staleAgents = await mesh.query(
        `SELECT id FROM agents
         WHERE last_heartbeat < NOW() - INTERVAL '200 milliseconds'
         AND id = $1`,
        [agent.id]
      );

      expect(staleAgents.rows.length).toBeGreaterThan(0);
    });
  });
});
