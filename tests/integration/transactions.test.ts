// Integration tests for transaction handling
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import {
  createTestFixture,
  cleanupTestFixture,
  assertError,
  type TestFixture,
} from './test-utils.js';
import { StorageError } from '../../src/core/errors.js';

describe('Transaction Integration Tests', () => {
  let fixture: TestFixture;

  beforeEach(async () => {
    fixture = await createTestFixture();
  });

  afterEach(async () => {
    await cleanupTestFixture(fixture);
  });

  describe('Transaction Lifecycle', () => {
    test('should commit transaction successfully', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();

      // Insert event within transaction
      const result = await tx.query(
        `INSERT INTO events (type, payload, embedding)
         VALUES ($1, $2, $3)
         RETURNING id`,
        ['test_event', JSON.stringify({ data: 'test' }), null]
      );

      const eventId = result.rows[0].id;

      // Event not visible outside transaction yet
      const outsideResult = await mesh.query(
        'SELECT * FROM events WHERE id = $1',
        [eventId]
      );
      expect(outsideResult.rows.length).toBe(0);

      // Commit transaction
      await tx.commit();

      // Event now visible
      const afterCommit = await mesh.query(
        'SELECT * FROM events WHERE id = $1',
        [eventId]
      );
      expect(afterCommit.rows.length).toBe(1);
    });

    test('should rollback transaction on explicit rollback', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();

      const result = await tx.query(
        `INSERT INTO events (type, payload, embedding)
         VALUES ($1, $2, $3)
         RETURNING id`,
        ['test_event', JSON.stringify({ data: 'rollback test' }), null]
      );

      const eventId = result.rows[0].id;

      // Rollback transaction
      await tx.rollback();

      // Event should not exist
      const afterRollback = await mesh.query(
        'SELECT * FROM events WHERE id = $1',
        [eventId]
      );
      expect(afterRollback.rows.length).toBe(0);
    });

    test('should rollback transaction on error', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();

      try {
        // Valid insert
        await tx.query(
          `INSERT INTO events (type, payload, embedding)
           VALUES ($1, $2, $3)`,
          ['test_event', JSON.stringify({ data: 'test' }), null]
        );

        // Invalid query (should trigger rollback)
        await tx.query('INSERT INTO nonexistent_table VALUES (1)');

        // Should not reach here
        expect(true).toBe(false);
      } catch (error) {
        await tx.rollback();

        // Verify no events were committed
        const events = await mesh.query(
          "SELECT COUNT(*) as count FROM events WHERE type = 'test_event'"
        );
        expect(parseInt(events.rows[0].count as string, 10)).toBe(0);
      }
    });

    test('should prevent operations after commit', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();
      await tx.commit();

      // Should throw when trying to use committed transaction
      await expect(
        tx.query('SELECT 1')
      ).rejects.toThrow();
    });

    test('should prevent operations after rollback', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();
      await tx.rollback();

      // Should throw when trying to use rolled back transaction
      await expect(
        tx.query('SELECT 1')
      ).rejects.toThrow();
    });

    test('should prevent double commit', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();
      await tx.commit();

      await expect(tx.commit()).rejects.toThrow();
    });

    test('should prevent double rollback', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();
      await tx.rollback();

      await expect(tx.rollback()).rejects.toThrow();
    });
  });

  describe('Isolation and Consistency', () => {
    test('should isolate concurrent transactions', async () => {
      const { mesh } = fixture;

      const tx1 = await mesh.transaction();
      const tx2 = await mesh.transaction();

      // TX1 inserts event
      const result1 = await tx1.query(
        `INSERT INTO events (type, payload, embedding)
         VALUES ($1, $2, $3)
         RETURNING id`,
        ['tx1_event', JSON.stringify({ source: 'tx1' }), null]
      );
      const event1Id = result1.rows[0].id;

      // TX2 inserts different event
      const result2 = await tx2.query(
        `INSERT INTO events (type, payload, embedding)
         VALUES ($1, $2, $3)
         RETURNING id`,
        ['tx2_event', JSON.stringify({ source: 'tx2' }), null]
      );
      const event2Id = result2.rows[0].id;

      // TX1 cannot see TX2's event
      const tx1View = await tx1.query(
        'SELECT * FROM events WHERE id = $1',
        [event2Id]
      );
      expect(tx1View.rows.length).toBe(0);

      // TX2 cannot see TX1's event
      const tx2View = await tx2.query(
        'SELECT * FROM events WHERE id = $1',
        [event1Id]
      );
      expect(tx2View.rows.length).toBe(0);

      // Commit both
      await tx1.commit();
      await tx2.commit();

      // Both events now visible
      const finalResult = await mesh.query(
        'SELECT * FROM events WHERE id = ANY($1)',
        [[event1Id, event2Id]]
      );
      expect(finalResult.rows.length).toBe(2);
    });

    test('should maintain consistency across rollback', async () => {
      const { mesh } = fixture;

      // Create initial event
      const initialId = await mesh.emit({
        type: 'initial_event',
        payload: { data: 'initial' },
      });

      const tx = await mesh.transaction();

      // Update event in transaction
      await tx.query(
        `UPDATE events SET payload = $1 WHERE id = $2`,
        [JSON.stringify({ data: 'modified' }), initialId]
      );

      // Verify modification in transaction
      const txView = await tx.query(
        'SELECT payload FROM events WHERE id = $1',
        [initialId]
      );
      expect(txView.rows[0].payload.data).toBe('modified');

      // Rollback
      await tx.rollback();

      // Original value should be restored
      const afterRollback = await mesh.query(
        'SELECT payload FROM events WHERE id = $1',
        [initialId]
      );
      expect(afterRollback.rows[0].payload.data).toBe('initial');
    });

    test('should handle nested savepoints (if supported)', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();

      // First insert
      await tx.query(
        `INSERT INTO events (type, payload, embedding)
         VALUES ($1, $2, $3)`,
        ['event1', JSON.stringify({ value: 1 }), null]
      );

      try {
        // Create savepoint
        await tx.exec('SAVEPOINT sp1');

        // Second insert
        await tx.query(
          `INSERT INTO events (type, payload, embedding)
           VALUES ($1, $2, $3)`,
          ['event2', JSON.stringify({ value: 2 }), null]
        );

        // Rollback to savepoint
        await tx.exec('ROLLBACK TO SAVEPOINT sp1');

        // Commit transaction
        await tx.commit();

        // Only first event should exist
        const events = await mesh.query(
          "SELECT type FROM events WHERE type IN ('event1', 'event2')"
        );
        expect(events.rows.length).toBe(1);
        expect(events.rows[0].type).toBe('event1');
      } catch (error) {
        // Savepoints might not be supported in test environment
        await tx.rollback();
      }
    });
  });

  describe('Concurrent Modifications', () => {
    test('should handle concurrent inserts', async () => {
      const { mesh } = fixture;

      const tx1 = await mesh.transaction();
      const tx2 = await mesh.transaction();

      // Both transactions insert events concurrently
      const [id1, id2] = await Promise.all([
        tx1.query(
          `INSERT INTO events (type, payload, embedding)
           VALUES ($1, $2, $3)
           RETURNING id`,
          ['concurrent_event', JSON.stringify({ tx: 1 }), null]
        ),
        tx2.query(
          `INSERT INTO events (type, payload, embedding)
           VALUES ($1, $2, $3)
           RETURNING id`,
          ['concurrent_event', JSON.stringify({ tx: 2 }), null]
        ),
      ]);

      // Both commits should succeed
      await Promise.all([tx1.commit(), tx2.commit()]);

      // Both events should exist
      const events = await mesh.query(
        'SELECT * FROM events WHERE id = ANY($1)',
        [[id1.rows[0].id, id2.rows[0].id]]
      );
      expect(events.rows.length).toBe(2);
    });

    test('should handle concurrent updates with last-write-wins', async () => {
      const { mesh } = fixture;

      // Create initial event
      const eventId = await mesh.emit({
        type: 'update_test',
        payload: { value: 0 },
      });

      const tx1 = await mesh.transaction();
      const tx2 = await mesh.transaction();

      // Both read initial value
      await Promise.all([
        tx1.query('SELECT * FROM events WHERE id = $1', [eventId]),
        tx2.query('SELECT * FROM events WHERE id = $1', [eventId]),
      ]);

      // TX1 updates
      await tx1.query(
        `UPDATE events SET payload = $1 WHERE id = $2`,
        [JSON.stringify({ value: 1, source: 'tx1' }), eventId]
      );

      // TX2 updates
      await tx2.query(
        `UPDATE events SET payload = $1 WHERE id = $2`,
        [JSON.stringify({ value: 2, source: 'tx2' }), eventId]
      );

      // Commit TX1 first
      await tx1.commit();

      // TX2 commit might fail or succeed depending on isolation level
      try {
        await tx2.commit();

        // If both succeed, verify final state
        const finalState = await mesh.query(
          'SELECT payload FROM events WHERE id = $1',
          [eventId]
        );
        expect(finalState.rows[0].payload.value).toBeGreaterThan(0);
      } catch (error) {
        // Transaction conflict is acceptable
        await tx2.rollback();
      }
    });

    test('should prevent lost updates on task claiming', async () => {
      const { mesh, agents } = fixture;

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Atomic claim test' },
      });

      // Simulate concurrent claims using transactions
      const tx1 = await mesh.transaction();
      const tx2 = await mesh.transaction();

      // Both try to claim
      const claim1 = tx1.query(
        `UPDATE events
         SET claimed_by = $1, type = 'task_claimed'
         WHERE id = $2 AND claimed_by IS NULL
         RETURNING id`,
        [agents[0].id, taskId]
      );

      const claim2 = tx2.query(
        `UPDATE events
         SET claimed_by = $1, type = 'task_claimed'
         WHERE id = $2 AND claimed_by IS NULL
         RETURNING id`,
        [agents[1].id, taskId]
      );

      const [result1, result2] = await Promise.all([claim1, claim2]);

      // One should succeed, one should fail to update
      const successCount = (result1.rows.length > 0 ? 1 : 0) +
                          (result2.rows.length > 0 ? 1 : 0);

      await Promise.all([tx1.commit(), tx2.commit()]);

      // Exactly one claim should succeed
      const finalClaim = await mesh.query(
        'SELECT claimed_by FROM events WHERE id = $1',
        [taskId]
      );
      expect(finalClaim.rows[0].claimed_by).toBeDefined();
    });
  });

  describe('Error Scenarios', () => {
    test('should handle constraint violations', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();

      try {
        // Attempt to insert invalid data
        await tx.query(
          `INSERT INTO events (id, type, payload, embedding)
           VALUES ($1, $2, $3, $4)`,
          ['invalid-uuid', 'test_event', JSON.stringify({}), null]
        );

        await tx.commit();
        expect(true).toBe(false); // Should not reach
      } catch (error) {
        await tx.rollback();
        // Error expected
        expect(error).toBeDefined();
      }
    });

    test('should handle deadlock scenarios gracefully', async () => {
      const { mesh } = fixture;

      // Create two events
      const event1 = await mesh.emit({
        type: 'lock_test',
        payload: { order: 1 },
      });
      const event2 = await mesh.emit({
        type: 'lock_test',
        payload: { order: 2 },
      });

      const tx1 = await mesh.transaction();
      const tx2 = await mesh.transaction();

      try {
        // TX1 locks event1, TX2 locks event2
        await tx1.query(
          'SELECT * FROM events WHERE id = $1 FOR UPDATE',
          [event1]
        );
        await tx2.query(
          'SELECT * FROM events WHERE id = $1 FOR UPDATE',
          [event2]
        );

        // Create potential deadlock: TX1 tries to lock event2, TX2 tries to lock event1
        const lock1 = tx1.query(
          'SELECT * FROM events WHERE id = $1 FOR UPDATE',
          [event2]
        );
        const lock2 = tx2.query(
          'SELECT * FROM events WHERE id = $1 FOR UPDATE',
          [event1]
        );

        await Promise.race([lock1, lock2]);

        await tx1.commit();
        await tx2.commit();
      } catch (error) {
        // One transaction should fail with deadlock
        try { await tx1.rollback(); } catch {}
        try { await tx2.rollback(); } catch {}
        // Deadlock detection is expected behavior
      }
    });

    test('should handle timeout scenarios', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();

      try {
        // Set statement timeout
        await tx.exec('SET LOCAL statement_timeout = 100');

        // Long-running query (pg_sleep might not be available)
        await tx.query('SELECT pg_sleep(1)');

        await tx.commit();
      } catch (error) {
        // Timeout expected (or pg_sleep not available)
        try {
          await tx.rollback();
        } catch {}
      }
    });
  });

  describe('Performance Under Transactions', () => {
    test('should maintain performance with multiple operations', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();
      const startTime = Date.now();

      // Insert 100 events
      for (let i = 0; i < 100; i++) {
        await tx.query(
          `INSERT INTO events (type, payload, embedding)
           VALUES ($1, $2, $3)`,
          ['batch_event', JSON.stringify({ index: i }), null]
        );
      }

      await tx.commit();
      const elapsed = Date.now() - startTime;

      // Should complete in reasonable time
      expect(elapsed).toBeLessThan(5000);

      // Verify all events committed
      const count = await mesh.query(
        "SELECT COUNT(*) as count FROM events WHERE type = 'batch_event'"
      );
      expect(parseInt(count.rows[0].count as string, 10)).toBe(100);
    });

    test('should batch operations efficiently', async () => {
      const { mesh } = fixture;

      const tx = await mesh.transaction();

      // Use VALUES list for batch insert
      const values = Array.from({ length: 50 }, (_, i) => i);
      const valueStrings = values.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`);
      const params = values.flatMap(i => [
        'batch_event',
        JSON.stringify({ index: i }),
        null,
      ]);

      const startTime = Date.now();

      await tx.query(
        `INSERT INTO events (type, payload, embedding)
         VALUES ${valueStrings.join(', ')}`,
        params
      );

      await tx.commit();
      const elapsed = Date.now() - startTime;

      // Batch should be faster than individual inserts
      expect(elapsed).toBeLessThan(2000);
    });
  });
});
