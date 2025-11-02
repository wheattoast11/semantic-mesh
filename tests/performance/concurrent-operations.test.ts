// Performance benchmarks for concurrent operations
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { Agent } from '../../src/core/agent.js';
import {
  createTestFixture,
  cleanupTestFixture,
  Timer,
  runConcurrent,
  type TestFixture,
} from '../integration/test-utils.js';

describe('Concurrent Operations Performance Benchmarks', () => {
  let fixture: TestFixture;

  beforeAll(async () => {
    fixture = await createTestFixture();
  }, 60000);

  afterAll(async () => {
    await cleanupTestFixture(fixture);
  });

  describe('Concurrent Task Claiming', () => {
    test('should handle 100 agents claiming 100 tasks without deadlock', async () => {
      const { mesh } = fixture;
      const timer = new Timer();

      // Create 100 tasks
      const taskIds = await Promise.all(
        Array.from({ length: 100 }, (_, i) =>
          mesh.emit({
            type: 'task_pending',
            payload: { description: `Concurrent claim test ${i}` },
          })
        )
      );

      // Create 100 agents
      const agents = await Promise.all(
        Array.from({ length: 100 }, async (_, i) => {
          const agent = new Agent(mesh, [`capability_${i}`]);
          await agent.register();
          return agent;
        })
      );

      // Each agent tries to claim a task
      timer.start();
      const claimResults = await runConcurrent(
        agents.map((agent, i) => () => agent.claim(taskIds[i]))
      );
      const elapsed = timer.elapsed();

      expect(claimResults.errors.length).toBe(0);
      expect(claimResults.results.every((r: any) => r !== null && r !== undefined)).toBe(true);
      expect(elapsed).toBeLessThan(5000); // Should complete in < 5 seconds

      console.log(`100 concurrent claims: ${elapsed}ms`);

      // Cleanup
      await Promise.all(agents.map(agent => agent.unregister()));
    }, 30000);

    test('should handle race conditions correctly', async () => {
      const { mesh } = fixture;

      // Create single task
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Race condition test' },
      });

      // Create 50 agents competing for same task
      const agents = await Promise.all(
        Array.from({ length: 50 }, async (_, i) => {
          const agent = new Agent(mesh, [`racer_${i}`]);
          await agent.register();
          return agent;
        })
      );

      // All try to claim
      const claimResults = await runConcurrent(
        agents.map(agent => () => agent.claim(taskId))
      );

      // Exactly one should succeed
      const successCount = claimResults.results.filter((r: any) => r !== null && r !== undefined).length;
      expect(successCount).toBe(1);

      console.log(`Race condition test: ${successCount} success out of 50 attempts`);

      // Cleanup
      await Promise.all(agents.map(agent => agent.unregister()));
    }, 20000);

    test('should scale claim throughput with agent count', async () => {
      const { mesh } = fixture;

      for (const agentCount of [10, 25, 50]) {
        // Create tasks
        const taskIds = await Promise.all(
          Array.from({ length: agentCount }, (_, i) =>
            mesh.emit({
              type: 'task_pending',
              payload: { description: `Scale test ${i}` },
            })
          )
        );

        // Create agents
        const agents = await Promise.all(
          Array.from({ length: agentCount }, async (_, i) => {
            const agent = new Agent(mesh, [`scaler_${i}`]);
            await agent.register();
            return agent;
          })
        );

        const timer = new Timer();
        timer.start();

        // Concurrent claims
        await runConcurrent(
          agents.map((agent, i) => () => agent.claim(taskIds[i]))
        );

        const elapsed = timer.elapsed();
        const throughput = (agentCount / elapsed) * 1000;

        console.log(`${agentCount} agents: ${elapsed}ms (${throughput.toFixed(2)} claims/sec)`);

        // Cleanup
        await Promise.all(agents.map(agent => agent.unregister()));
      }
    }, 60000);
  });

  describe('Concurrent Event Emission', () => {
    test('should handle 1000 concurrent event emissions', async () => {
      const { mesh } = fixture;
      const timer = new Timer();
      const count = 1000;

      timer.start();
      const results = await runConcurrent(
        Array.from({ length: count }, (_, i) => () =>
          mesh.emit({
            type: 'concurrent_emit',
            payload: { index: i },
          })
        )
      );
      const elapsed = timer.elapsed();

      expect(results.errors.length).toBe(0);
      expect(results.results.length).toBe(count);
      expect(elapsed).toBeLessThan(10000); // < 10 seconds

      const throughput = (count / elapsed) * 1000;
      console.log(`1000 concurrent emits: ${elapsed}ms (${throughput.toFixed(2)} ops/sec)`);
    }, 20000);

    test('should maintain data consistency under concurrent load', async () => {
      const { mesh } = fixture;

      // Emit many events concurrently
      const eventIds = await Promise.all(
        Array.from({ length: 100 }, (_, i) =>
          mesh.emit({
            type: 'consistency_test',
            payload: { index: i, value: i * 2 },
          })
        )
      );

      // Verify all events exist
      const results = await mesh.query(
        'SELECT id, payload FROM events WHERE id = ANY($1)',
        [eventIds]
      );

      expect(results.rows.length).toBe(100);

      // Verify data integrity
      for (let i = 0; i < 100; i++) {
        const event = results.rows.find((row: { payload: { index: number } }) => row.payload.index === i);
        expect(event).toBeDefined();
        expect(event!.payload.value).toBe(i * 2);
      }
    });

    test('should handle bursty traffic patterns', async () => {
      const { mesh } = fixture;
      const bursts = [10, 50, 100, 50, 10]; // Variable burst sizes

      for (const burstSize of bursts) {
        const timer = new Timer();
        timer.start();

        await runConcurrent(
          Array.from({ length: burstSize }, (_, i) => () =>
            mesh.emit({
              type: 'burst_test',
              payload: { burstSize, index: i },
            })
          )
        );

        const elapsed = timer.elapsed();
        console.log(`Burst size ${burstSize}: ${elapsed}ms`);

        expect(elapsed).toBeLessThan(2000);
      }
    });
  });

  describe('Concurrent Query Operations', () => {
    test('should handle concurrent reads efficiently', async () => {
      const { mesh } = fixture;
      const timer = new Timer();

      timer.start();
      const results = await runConcurrent(
        Array.from({ length: 100 }, () => () =>
          mesh.query('SELECT COUNT(*) FROM events')
        )
      );
      const elapsed = timer.elapsed();

      expect(results.errors.length).toBe(0);
      expect(elapsed).toBeLessThan(2000);

      console.log(`100 concurrent reads: ${elapsed}ms`);
    });

    test('should handle mixed read/write workload', async () => {
      const { mesh } = fixture;
      const timer = new Timer();

      const operations = [
        // 70% reads
        ...Array.from({ length: 70 }, () => () =>
          mesh.query('SELECT * FROM events LIMIT 10')
        ),
        // 30% writes
        ...Array.from({ length: 30 }, (_, i) => () =>
          mesh.emit({
            type: 'mixed_workload',
            payload: { index: i },
          })
        ),
      ];

      timer.start();
      const results = await runConcurrent(operations);
      const elapsed = timer.elapsed();

      expect(results.errors.length).toBe(0);
      expect(elapsed).toBeLessThan(3000);

      console.log(`Mixed workload (70R/30W): ${elapsed}ms`);
    });

    test('should maintain query performance under concurrent load', async () => {
      const { mesh, embeddings } = fixture;

      // Prepare query embeddings
      const queryEmbeddings = await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          embeddings.embed(`concurrent query ${i}`)
        )
      );

      const timer = new Timer();
      timer.start();

      const results = await runConcurrent(
        queryEmbeddings.map(embedding => () =>
          mesh.query(
            `SELECT id FROM events
             ORDER BY embedding <-> $1::vector
             LIMIT 10`,
            [JSON.stringify(embedding)]
          )
        )
      );

      const elapsed = timer.elapsed();

      expect(results.errors.length).toBe(0);
      expect(elapsed).toBeLessThan(2000);

      console.log(`50 concurrent vector searches: ${elapsed}ms`);
    });
  });

  describe('Multi-Agent Coordination', () => {
    test('should coordinate 20 agents on shared task pool', async () => {
      const { mesh } = fixture;
      const agentCount = 20;
      const taskCount = 100;

      // Create task pool
      const taskIds = await Promise.all(
        Array.from({ length: taskCount }, (_, i) =>
          mesh.emit({
            type: 'task_pending',
            payload: { description: `Pool task ${i}` },
          })
        )
      );

      // Create agents
      const agents = await Promise.all(
        Array.from({ length: agentCount }, async (_, i) => {
          const agent = new Agent(mesh, [`pool_agent_${i}`]);
          await agent.register();
          return agent;
        })
      );

      const timer = new Timer();
      timer.start();

      // Each agent tries to claim and complete tasks
      await Promise.all(
        agents.map(async agent => {
          for (const taskId of taskIds) {
            const claimed = await agent.claim(taskId);
            if (claimed) {
              await agent.complete(taskId, { result: `completed by ${agent.id}` });
            }
          }
        })
      );

      const elapsed = timer.elapsed();

      // Verify all tasks completed
      const completed = await mesh.query(
        "SELECT COUNT(*) as count FROM events WHERE type = 'task_completed'"
      );
      const completedCount = parseInt(completed.rows[0].count as string, 10);

      expect(completedCount).toBe(taskCount);
      console.log(`${agentCount} agents coordinated on ${taskCount} tasks: ${elapsed}ms`);

      // Cleanup
      await Promise.all(agents.map(agent => agent.unregister()));
    }, 30000);

    test('should handle concurrent agent registrations', async () => {
      const { mesh } = fixture;
      const timer = new Timer();

      timer.start();
      const agents = await Promise.all(
        Array.from({ length: 50 }, async (_, i) => {
          const agent = new Agent(mesh, [`concurrent_reg_${i}`]);
          await agent.register();
          return agent;
        })
      );
      const elapsed = timer.elapsed();

      expect(agents.length).toBe(50);
      expect(elapsed).toBeLessThan(5000);

      console.log(`50 concurrent agent registrations: ${elapsed}ms`);

      // Cleanup
      await Promise.all(agents.map(agent => agent.unregister()));
    });

    test('should handle concurrent heartbeats', async () => {
      const { mesh } = fixture;

      // Create agents with heartbeats
      const agents = await Promise.all(
        Array.from({ length: 30 }, async (_, i) => {
          const agent = new Agent(mesh, [`heartbeat_${i}`]);
          await agent.register();
          agent.startHeartbeat(100); // Fast heartbeat
          return agent;
        })
      );

      // Let heartbeats run
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Query heartbeat stats
      const heartbeats = await mesh.query(
        `SELECT id, last_heartbeat FROM agents
         WHERE id LIKE 'heartbeat_%'
         ORDER BY last_heartbeat DESC`
      );

      expect(heartbeats.rows.length).toBe(30);

      // All heartbeats should be recent
      const now = Date.now();
      for (const row of heartbeats.rows) {
        const lastHeartbeat = new Date(row.last_heartbeat).getTime();
        const age = now - lastHeartbeat;
        expect(age).toBeLessThan(2000); // < 2 seconds old
      }

      console.log(`30 agents heartbeat coordination verified`);

      // Cleanup
      await Promise.all(agents.map(agent => agent.unregister()));
    }, 15000);
  });

  describe('Transaction Concurrency', () => {
    test('should handle concurrent transactions', async () => {
      const { mesh } = fixture;
      const txCount = 20;

      const timer = new Timer();
      timer.start();

      const results = await runConcurrent(
        Array.from({ length: txCount }, (_, i) => async () => {
          const tx = await mesh.transaction();
          try {
            await tx.query(
              `INSERT INTO events (type, payload, embedding)
               VALUES ($1, $2, $3)`,
              [`tx_test_${i}`, JSON.stringify({ index: i }), null]
            );
            await tx.commit();
            return true;
          } catch (error) {
            await tx.rollback();
            throw error;
          }
        })
      );

      const elapsed = timer.elapsed();

      expect(results.errors.length).toBe(0);
      expect(results.results.every((r: any) => r !== null && r !== undefined)).toBe(true);

      console.log(`${txCount} concurrent transactions: ${elapsed}ms`);
    });

    test('should handle transaction conflicts gracefully', async () => {
      const { mesh } = fixture;

      // Create shared resource
      const eventId = await mesh.emit({
        type: 'shared_resource',
        payload: { value: 0 },
      });

      // Multiple transactions try to update same resource
      const results = await runConcurrent(
        Array.from({ length: 10 }, () => async () => {
          const tx = await mesh.transaction();
          try {
            await tx.query(
              'UPDATE events SET payload = $1 WHERE id = $2',
              [JSON.stringify({ value: Math.random() }), eventId]
            );
            await tx.commit();
            return true;
          } catch (error) {
            await tx.rollback();
            return false;
          }
        })
      );

      // Some transactions should succeed
      const successCount = results.results.filter((r: any) => r !== null && r !== undefined).length;
      expect(successCount).toBeGreaterThan(0);

      console.log(`Transaction conflicts: ${successCount}/10 succeeded`);
    });
  });

  describe('Resource Limits', () => {
    test('should handle memory pressure under concurrent load', async () => {
      const { mesh } = fixture;
      const initialMemory = process.memoryUsage().heapUsed;

      // Create memory-intensive concurrent operations
      await runConcurrent(
        Array.from({ length: 100 }, (_, i) => () =>
          mesh.emit({
            type: 'memory_pressure',
            payload: {
              index: i,
              data: 'x'.repeat(10000), // 10KB per event
            },
          })
        )
      );

      const finalMemory = process.memoryUsage().heapUsed;
      const memoryGrowth = finalMemory - initialMemory;

      // Memory growth should be bounded
      expect(memoryGrowth).toBeLessThan(100 * 1024 * 1024); // < 100MB

      console.log(`Memory growth under concurrency: ${(memoryGrowth / 1024 / 1024).toFixed(2)}MB`);
    });

    test('should maintain performance under sustained concurrent load', async () => {
      const { mesh } = fixture;
      const duration = 5000; // 5 seconds
      const startTime = Date.now();
      let operationCount = 0;

      while (Date.now() - startTime < duration) {
        await runConcurrent(
          Array.from({ length: 10 }, (_, i) => () =>
            mesh.emit({
              type: 'sustained_load',
              payload: { timestamp: Date.now(), index: i },
            })
          )
        );
        operationCount += 10;
      }

      const actualDuration = Date.now() - startTime;
      const throughput = (operationCount / actualDuration) * 1000;

      expect(throughput).toBeGreaterThan(10); // > 10 ops/sec sustained

      console.log(`Sustained concurrent load: ${throughput.toFixed(2)} ops/sec over ${actualDuration}ms`);
    }, 10000);
  });
});
