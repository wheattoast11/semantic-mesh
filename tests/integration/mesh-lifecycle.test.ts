// Integration tests for complete mesh lifecycle
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { Mesh } from '../../src/core/mesh.js';
import { Agent } from '../../src/core/agent.js';
import {
  createTestFixture,
  cleanupTestFixture,
  createTestTask,
  waitForTaskState,
  getEvent,
  countEvents,
  Timer,
  type TestFixture,
} from './test-utils.js';
import { v4 as uuidv4 } from 'uuid';

describe('Mesh Lifecycle Integration Tests', () => {
  let fixture: TestFixture;

  beforeEach(async () => {
    fixture = await createTestFixture();
  });

  afterEach(async () => {
    await cleanupTestFixture(fixture);
  });

  describe('Initialization', () => {
    test('should initialize mesh with all database components', async () => {
      const { mesh } = fixture;

      // Verify events table exists
      const eventsResult = await mesh.query(
        "SELECT COUNT(*) as count FROM events"
      );
      expect(eventsResult.rows).toBeDefined();

      // Verify agents table exists
      const agentsResult = await mesh.query(
        "SELECT COUNT(*) as count FROM agents"
      );
      expect(agentsResult.rows).toBeDefined();

      // Verify vector extension is loaded
      const vectorResult = await mesh.query(
        "SELECT COUNT(*) as count FROM pg_extension WHERE extname = 'vector'"
      );
      expect(parseInt(vectorResult.rows[0].count as string, 10)).toBeGreaterThan(0);
    });

    test('should initialize with HNSW index on embeddings', async () => {
      const { mesh } = fixture;

      // Query index configuration
      const indexResult = await mesh.query(
        `SELECT indexname, indexdef
         FROM pg_indexes
         WHERE tablename = 'events'
         AND indexname LIKE '%hnsw%'`
      );

      expect(indexResult.rows.length).toBeGreaterThan(0);
    });

    test('should handle concurrent initialization gracefully', async () => {
      const { storage, embeddings } = fixture;

      // Create new mesh instances
      const mesh1 = new Mesh(storage, embeddings);
      const mesh2 = new Mesh(storage, embeddings);

      // Initialize concurrently
      await Promise.all([
        mesh1.initialize(),
        mesh2.initialize(),
      ]);

      // Both should work
      const id1 = await mesh1.emit({ type: 'test_event', payload: {} });
      const id2 = await mesh2.emit({ type: 'test_event', payload: {} });

      expect(id1).toBeDefined();
      expect(id2).toBeDefined();
      expect(id1).not.toBe(id2);

      await mesh1.close();
      await mesh2.close();
    });

    test('should load all SQL components in correct order', async () => {
      const { mesh } = fixture;

      // Verify views exist
      const viewsResult = await mesh.query(
        `SELECT viewname FROM pg_views
         WHERE schemaname = 'public'
         AND viewname IN ('system_state', 'system_potential', 'agent_workload')`
      );
      expect(viewsResult.rows.length).toBeGreaterThan(0);

      // Verify triggers exist
      const triggersResult = await mesh.query(
        `SELECT tgname FROM pg_trigger
         WHERE tgname LIKE '%convergence%' OR tgname LIKE '%cache%'`
      );
      expect(triggersResult.rows.length).toBeGreaterThan(0);
    });
  });

  describe('Event Emission', () => {
    test('should emit event with automatic embedding generation', async () => {
      const { mesh } = fixture;

      const eventId = await mesh.emit({
        type: 'task_pending',
        payload: {
          description: 'Test task with embedding',
          priority: 'high',
        },
      });

      const event = await getEvent(mesh, eventId);
      expect(event.id).toBe(eventId);
      expect(event.type).toBe('task_pending');
      expect(event.payload.description).toBe('Test task with embedding');
      expect(event.embedding).toBeDefined();
      expect(Array.isArray(event.embedding)).toBe(true);
      expect(event.embedding.length).toBe(384);
    });

    test('should emit event with parent linkage', async () => {
      const { mesh } = fixture;

      const parentId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Parent task' },
      });

      const childId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Child task' },
        parentId,
      });

      const childEvent = await getEvent(mesh, childId);
      expect(childEvent.parent_id).toBe(parentId);
    });

    test('should emit event with custom timestamp', async () => {
      const { mesh } = fixture;

      const customTime = new Date('2024-01-01T00:00:00Z');
      const eventId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Backdated task' },
        timestamp: customTime,
      });

      const event = await getEvent(mesh, eventId);
      const eventTime = new Date(event.created_at);
      expect(eventTime.toISOString()).toBe(customTime.toISOString());
    });

    test('should emit events with structural hierarchy', async () => {
      const { mesh } = fixture;

      const rootId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Root task' },
        structuralPath: '1',
      });

      const child1Id = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Child 1' },
        parentId: rootId,
        structuralPath: '1.1',
      });

      const child2Id = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Child 2' },
        parentId: rootId,
        structuralPath: '1.2',
      });

      // Query children using ltree operators
      const childrenResult = await mesh.query(
        "SELECT * FROM events WHERE structural_path <@ '1' AND id != $1",
        [rootId]
      );

      expect(childrenResult.rows.length).toBe(2);
    });

    test('should handle high-frequency event emission', async () => {
      const { mesh } = fixture;
      const timer = new Timer();
      timer.start();

      // Emit 100 events rapidly
      const eventIds: string[] = [];
      for (let i = 0; i < 100; i++) {
        const id = await mesh.emit({
          type: 'test_event',
          payload: { index: i },
        });
        eventIds.push(id);
      }

      // Should complete in reasonable time
      timer.assertElapsedLessThan(5000, 'Event emission took too long');

      // All events should be persisted
      const count = await countEvents(mesh, "type = 'test_event'");
      expect(count).toBe(100);

      // All IDs should be unique
      const uniqueIds = new Set(eventIds);
      expect(uniqueIds.size).toBe(100);
    });
  });

  describe('Agent Registration and Discovery', () => {
    test('should register agent with capabilities', async () => {
      const { mesh } = fixture;

      const agent = new Agent(mesh, ['database', 'sql', 'postgresql']);
      await agent.register();

      const result = await mesh.query(
        'SELECT * FROM agents WHERE id = $1',
        [agent.id]
      );

      expect(result.rows.length).toBe(1);
      expect(result.rows[0].id).toBe(agent.id);
      expect(result.rows[0].status).toBe('idle');
      expect(result.rows[0].capabilities).toBeDefined();
    });

    test('should update agent capabilities on re-registration', async () => {
      const { mesh } = fixture;

      const agentId = uuidv4();
      const agent1 = new Agent(mesh, ['capability_a'], agentId);
      await agent1.register();

      // Re-register with new capabilities
      const agent2 = new Agent(mesh, ['capability_b', 'capability_c'], agentId);
      await agent2.register();

      const result = await mesh.query(
        'SELECT capabilities_description FROM agents WHERE id = $1',
        [agentId]
      );

      expect(result.rows[0].capabilities_description).toBe('capability_b, capability_c');
    });

    test('should maintain agent heartbeat', async () => {
      const { mesh } = fixture;

      const agent = new Agent(mesh, ['test']);
      await agent.register();
      agent.startHeartbeat(500); // 500ms interval

      // Wait for heartbeat
      await new Promise(resolve => setTimeout(resolve, 1000));

      const result = await mesh.query<{ last_heartbeat: Date }>(
        'SELECT last_heartbeat FROM agents WHERE id = $1',
        [agent.id]
      );

      const lastHeartbeat = new Date(result.rows[0].last_heartbeat);
      const now = new Date();
      const timeDiff = now.getTime() - lastHeartbeat.getTime();

      // Heartbeat should be recent (within 2 seconds)
      expect(timeDiff).toBeLessThan(2000);

      await agent.unregister();
    });
  });

  describe('System Monitoring', () => {
    test('should retrieve system state', async () => {
      const { mesh } = fixture;

      // Create some test data
      await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Task 1' },
      });
      await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Task 2' },
      });

      const state = await mesh.getSystemState();

      expect(state).toBeDefined();
      expect(typeof state.total_events).toBe('number');
      expect(state.total_events).toBeGreaterThanOrEqual(2);
    });

    test('should retrieve system potential', async () => {
      const { mesh } = fixture;

      const agent = new Agent(mesh, ['task_executor']);
      await agent.register();

      await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Executable task' },
      });

      const potential = await mesh.getSystemPotential();

      expect(potential).toBeDefined();
      expect(typeof potential.active_agents).toBe('number');
      expect(potential.active_agents).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Query Operations', () => {
    test('should execute parameterized queries', async () => {
      const { mesh } = fixture;

      const id1 = await mesh.emit({
        type: 'task_pending',
        payload: { priority: 'high' },
      });
      const id2 = await mesh.emit({
        type: 'task_pending',
        payload: { priority: 'low' },
      });

      const result = await mesh.query(
        "SELECT * FROM events WHERE type = $1 AND payload->>'priority' = $2",
        ['task_pending', 'high']
      );

      expect(result.rows.length).toBe(1);
      expect(result.rows[0].id).toBe(id1);
    });

    test('should handle complex JSON queries', async () => {
      const { mesh } = fixture;

      await mesh.emit({
        type: 'task_pending',
        payload: {
          tags: ['urgent', 'database'],
          metadata: { owner: 'agent-1' },
        },
      });

      const result = await mesh.query(
        `SELECT * FROM events
         WHERE payload @> '{"tags": ["urgent"]}'::jsonb`
      );

      expect(result.rows.length).toBe(1);
      expect(result.rows[0].payload.tags).toContain('urgent');
    });

    test('should execute vector similarity queries', async () => {
      const { mesh, embeddings } = fixture;

      const task1Id = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'database migration task' },
      });

      const task2Id = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'machine learning model training' },
      });

      // Search for similar tasks
      const queryEmbedding = await embeddings.embed('database schema update');
      const result = await mesh.query(
        `SELECT id, embedding <-> $1::vector as distance
         FROM events
         WHERE type = 'task_pending'
         ORDER BY distance
         LIMIT 1`,
        [JSON.stringify(queryEmbedding)]
      );

      // Most similar should be task1 (database related)
      expect(result.rows[0].id).toBe(task1Id);
    });
  });

  describe('Resource Management', () => {
    test('should cleanup resources on close', async () => {
      const { storage, embeddings } = fixture;

      const mesh = new Mesh(storage, embeddings);
      await mesh.initialize();

      await mesh.emit({
        type: 'test_event',
        payload: { data: 'test' },
      });

      await mesh.close();

      // After close, operations should fail gracefully
      await expect(
        mesh.emit({
          type: 'test_event',
          payload: { data: 'after close' },
        })
      ).rejects.toThrow();
    });

    test('should handle multiple close calls gracefully', async () => {
      const { storage, embeddings } = fixture;

      const mesh = new Mesh(storage, embeddings);
      await mesh.initialize();

      await mesh.close();
      await mesh.close(); // Should not throw

      expect(true).toBe(true); // Test passes if no error
    });
  });

  describe('Error Handling', () => {
    test('should validate event structure', async () => {
      const { mesh } = fixture;

      await expect(
        mesh.emit({
          type: '',
          payload: {},
        })
      ).rejects.toThrow();
    });

    test('should handle invalid parent references', async () => {
      const { mesh } = fixture;

      const invalidParentId = uuidv4();

      await expect(
        mesh.emit({
          type: 'task_pending',
          payload: { description: 'Child task' },
          parentId: invalidParentId,
        })
      ).rejects.toThrow();
    });

    test('should handle storage errors gracefully', async () => {
      const { mesh } = fixture;

      // Attempt invalid SQL
      await expect(
        mesh.query('SELECT * FROM nonexistent_table')
      ).rejects.toThrow();
    });
  });
});
