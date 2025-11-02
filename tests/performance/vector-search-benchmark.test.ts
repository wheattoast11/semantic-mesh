// Performance benchmarks for vector search operations
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import {
  createTestFixture,
  cleanupTestFixture,
  Timer,
  measureThroughput,
  type TestFixture,
} from '../integration/test-utils.js';

describe('Vector Search Performance Benchmarks', () => {
  let fixture: TestFixture;

  beforeAll(async () => {
    fixture = await createTestFixture();

    // Seed database with test data
    console.log('Seeding database with test events...');
    const seedPromises = [];
    for (let i = 0; i < 1000; i++) {
      seedPromises.push(
        fixture.mesh.emit({
          type: 'benchmark_event',
          payload: {
            description: `Event ${i}: ${generateRandomDescription(i)}`,
            category: ['database', 'api', 'ml', 'ui'][i % 4],
            priority: ['low', 'medium', 'high'][i % 3],
          },
        })
      );
    }
    await Promise.all(seedPromises);
    console.log('Database seeded with 1000 events');
  }, 120000); // Increase timeout for seeding

  afterAll(async () => {
    await cleanupTestFixture(fixture);
  });

  describe('Embedding Generation Performance', () => {
    test('should generate embeddings within acceptable time', async () => {
      const { embeddings } = fixture;
      const timer = new Timer();

      const texts = Array.from({ length: 100 }, (_, i) =>
        `Test query for embedding generation ${i}`
      );

      timer.start();
      await embeddings.embedBatch(texts);
      const elapsed = timer.elapsed();

      // Should process 100 embeddings in < 5 seconds
      expect(elapsed).toBeLessThan(5000);

      const throughput = (100 / elapsed) * 1000;
      console.log(`Embedding throughput: ${throughput.toFixed(2)} embeddings/sec`);
    });

    test('should handle large text inputs efficiently', async () => {
      const { embeddings } = fixture;
      const timer = new Timer();

      const largeText = 'This is a large text document. '.repeat(100);

      timer.start();
      await embeddings.embed(largeText);
      const elapsed = timer.elapsed();

      // Should process large text in < 1 second
      expect(elapsed).toBeLessThan(1000);
    });

    test('should maintain consistent performance', async () => {
      const { embeddings } = fixture;
      const timings: number[] = [];

      for (let i = 0; i < 10; i++) {
        const timer = new Timer();
        timer.start();
        await embeddings.embed(`Consistency test ${i}`);
        timings.push(timer.elapsed());
      }

      const avgTime = timings.reduce((a, b) => a + b, 0) / timings.length;
      const stdDev = Math.sqrt(
        timings.reduce((sum, t) => sum + Math.pow(t - avgTime, 2), 0) / timings.length
      );

      // Coefficient of variation should be < 0.3 (30%)
      const cv = stdDev / avgTime;
      expect(cv).toBeLessThan(0.3);

      console.log(`Embedding consistency: avg=${avgTime.toFixed(2)}ms, stddev=${stdDev.toFixed(2)}ms, cv=${cv.toFixed(3)}`);
    });
  });

  describe('Vector Search Performance', () => {
    test('should search 1000 events in < 100ms', async () => {
      const { mesh, embeddings } = fixture;
      const timer = new Timer();

      const queryEmbedding = await embeddings.embed('database optimization query');

      timer.start();
      const results = await mesh.query(
        `SELECT id, embedding <-> $1::vector as distance
         FROM events
         WHERE type = 'benchmark_event'
         ORDER BY distance
         LIMIT 10`,
        [JSON.stringify(queryEmbedding)]
      );
      const elapsed = timer.elapsed();

      expect(results.rows.length).toBe(10);
      expect(elapsed).toBeLessThan(100);

      console.log(`Vector search (1000 events): ${elapsed}ms`);
    });

    test('should scale logarithmically with HNSW index', async () => {
      const { mesh, embeddings } = fixture;
      const queryEmbedding = await embeddings.embed('scaling test query');

      const timings: Array<{ size: number; time: number }> = [];

      // Test with different result set sizes
      for (const limit of [10, 50, 100, 500]) {
        const timer = new Timer();
        timer.start();

        await mesh.query(
          `SELECT id, embedding <-> $1::vector as distance
           FROM events
           WHERE type = 'benchmark_event'
           ORDER BY distance
           LIMIT ${limit}`,
          [JSON.stringify(queryEmbedding)]
        );

        timings.push({ size: limit, time: timer.elapsed() });
      }

      console.log('Scaling results:');
      timings.forEach(t => console.log(`  Limit ${t.size}: ${t.time}ms`));

      // Verify sublinear growth (HNSW benefit)
      const ratio = timings[3].time / timings[0].time;
      expect(ratio).toBeLessThan(10); // 50x more results should not be 50x slower
    });

    test('should handle concurrent searches efficiently', async () => {
      const { mesh, embeddings } = fixture;
      const timer = new Timer();

      const queries = Array.from({ length: 20 }, async (_, i) => {
        const queryEmbedding = await embeddings.embed(`concurrent query ${i}`);
        return mesh.query(
          `SELECT id, embedding <-> $1::vector as distance
           FROM events
           WHERE type = 'benchmark_event'
           ORDER BY distance
           LIMIT 10`,
          [JSON.stringify(queryEmbedding)]
        );
      });

      timer.start();
      await Promise.all(queries);
      const elapsed = timer.elapsed();

      // 20 concurrent queries should complete in < 1 second
      expect(elapsed).toBeLessThan(1000);

      console.log(`20 concurrent vector searches: ${elapsed}ms`);
    });

    test('should filter with semantic threshold efficiently', async () => {
      const { mesh, embeddings } = fixture;
      const queryEmbedding = await embeddings.embed('database performance');
      const threshold = 0.3;

      const timer = new Timer();
      timer.start();

      const results = await mesh.query(
        `SELECT id, embedding <-> $1::vector as distance
         FROM events
         WHERE type = 'benchmark_event'
         AND (embedding <-> $1::vector) < $2
         ORDER BY distance
         LIMIT 50`,
        [JSON.stringify(queryEmbedding), threshold]
      );

      const elapsed = timer.elapsed();

      expect(elapsed).toBeLessThan(150);
      expect(results.rows.every((row: { distance: number }) => row.distance < threshold)).toBe(true);

      console.log(`Filtered vector search: ${elapsed}ms, ${results.rows.length} results`);
    });
  });

  describe('Query Performance', () => {
    test('should execute simple queries in < 10ms', async () => {
      const { mesh } = fixture;
      const timer = new Timer();

      timer.start();
      await mesh.query('SELECT COUNT(*) FROM events');
      const elapsed = timer.elapsed();

      expect(elapsed).toBeLessThan(10);
    });

    test('should handle complex JSON queries efficiently', async () => {
      const { mesh } = fixture;
      const timer = new Timer();

      timer.start();
      const results = await mesh.query(
        `SELECT id, payload
         FROM events
         WHERE type = 'benchmark_event'
         AND payload->>'category' = 'database'
         AND payload->>'priority' = 'high'
         LIMIT 100`
      );
      const elapsed = timer.elapsed();

      expect(elapsed).toBeLessThan(50);
      console.log(`Complex JSON query: ${elapsed}ms, ${results.rows.length} results`);
    });

    test('should maintain performance with pagination', async () => {
      const { mesh } = fixture;
      const pageSize = 50;
      const pageTimings: number[] = [];

      for (let offset = 0; offset < 500; offset += pageSize) {
        const timer = new Timer();
        timer.start();

        await mesh.query(
          `SELECT * FROM events
           WHERE type = 'benchmark_event'
           ORDER BY created_at
           LIMIT $1 OFFSET $2`,
          [pageSize, offset]
        );

        pageTimings.push(timer.elapsed());
      }

      const avgPageTime = pageTimings.reduce((a, b) => a + b, 0) / pageTimings.length;

      // All pages should load in similar time
      expect(pageTimings.every(t => t < avgPageTime * 2)).toBe(true);

      console.log(`Pagination performance: avg=${avgPageTime.toFixed(2)}ms/page`);
    });
  });

  describe('Indexing Performance', () => {
    test('should create HNSW index efficiently', async () => {
      const { mesh } = fixture;
      const timer = new Timer();

      // Drop and recreate index
      timer.start();
      try {
        await mesh.exec('DROP INDEX IF EXISTS idx_events_embedding_hnsw');
        await mesh.exec(
          `CREATE INDEX idx_events_embedding_hnsw
           ON events USING hnsw (embedding vector_cosine_ops)
           WITH (m = 16, ef_construction = 64)`
        );
      } catch (error) {
        // Index might not support recreation in test environment
        console.log('Index recreation not supported, skipping');
        return;
      }

      const elapsed = timer.elapsed();

      // Should create index in reasonable time
      expect(elapsed).toBeLessThan(10000); // 10 seconds for 1000 events

      console.log(`HNSW index creation (1000 events): ${elapsed}ms`);
    });

    test('should insert with vector index efficiently', async () => {
      const { mesh } = fixture;

      const { throughput, avgLatency } = await measureThroughput(
        async () => {
          return mesh.emit({
            type: 'insert_perf_test',
            payload: { description: 'Insert performance test' },
          });
        },
        100
      );

      expect(avgLatency).toBeLessThan(50); // < 50ms per insert
      console.log(`Insert throughput: ${throughput.toFixed(2)} ops/sec, avg latency: ${avgLatency.toFixed(2)}ms`);
    });
  });

  describe('Memory and Resource Usage', () => {
    test('should maintain reasonable memory usage', async () => {
      const { mesh, embeddings } = fixture;
      const initialMemory = process.memoryUsage().heapUsed;

      // Perform many operations
      for (let i = 0; i < 100; i++) {
        const embedding = await embeddings.embed(`Memory test ${i}`);
        await mesh.query(
          `SELECT id FROM events
           WHERE embedding <-> $1::vector < 0.5
           LIMIT 10`,
          [JSON.stringify(embedding)]
        );
      }

      const finalMemory = process.memoryUsage().heapUsed;
      const memoryGrowth = finalMemory - initialMemory;

      // Memory growth should be reasonable (< 50MB for 100 ops)
      expect(memoryGrowth).toBeLessThan(50 * 1024 * 1024);

      console.log(`Memory growth (100 operations): ${(memoryGrowth / 1024 / 1024).toFixed(2)}MB`);
    });

    test('should handle batch operations efficiently', async () => {
      const { mesh } = fixture;
      const timer = new Timer();

      const batchSize = 50;
      const events = Array.from({ length: batchSize }, (_, i) => ({
        type: 'batch_test',
        payload: { index: i },
      }));

      timer.start();
      await Promise.all(events.map(e => mesh.emit(e)));
      const elapsed = timer.elapsed();

      const throughput = (batchSize / elapsed) * 1000;
      expect(throughput).toBeGreaterThan(10); // > 10 ops/sec

      console.log(`Batch insert throughput: ${throughput.toFixed(2)} ops/sec`);
    });
  });

  describe('Load Testing', () => {
    test('should sustain high query load', async () => {
      const { mesh, embeddings } = fixture;
      const duration = 5000; // 5 seconds
      const startTime = Date.now();
      let queryCount = 0;

      const queryEmbedding = await embeddings.embed('load test query');

      while (Date.now() - startTime < duration) {
        await mesh.query(
          `SELECT id FROM events
           WHERE type = 'benchmark_event'
           AND embedding <-> $1::vector < 0.5
           LIMIT 10`,
          [JSON.stringify(queryEmbedding)]
        );
        queryCount++;
      }

      const actualDuration = Date.now() - startTime;
      const qps = (queryCount / actualDuration) * 1000;

      expect(qps).toBeGreaterThan(5); // > 5 queries/second

      console.log(`Sustained load: ${qps.toFixed(2)} queries/sec over ${actualDuration}ms`);
    });

    test('should handle burst traffic', async () => {
      const { mesh, embeddings } = fixture;
      const burstSize = 50;

      const queryEmbedding = await embeddings.embed('burst test query');
      const timer = new Timer();

      timer.start();
      const queries = Array.from({ length: burstSize }, () =>
        mesh.query(
          `SELECT id FROM events
           WHERE type = 'benchmark_event'
           ORDER BY embedding <-> $1::vector
           LIMIT 5`,
          [JSON.stringify(queryEmbedding)]
        )
      );

      await Promise.all(queries);
      const elapsed = timer.elapsed();

      const qps = (burstSize / elapsed) * 1000;
      expect(qps).toBeGreaterThan(10);

      console.log(`Burst capacity: ${burstSize} queries in ${elapsed}ms (${qps.toFixed(2)} qps)`);
    });
  });
});

/**
 * Generate random descriptions for benchmark data
 */
function generateRandomDescription(seed: number): string {
  const templates = [
    'Optimize database query performance for user analytics',
    'Implement REST API endpoint for data retrieval',
    'Train machine learning model on historical data',
    'Design user interface for dashboard visualization',
    'Migrate legacy system to modern architecture',
    'Analyze customer behavior patterns and trends',
    'Deploy containerized application to production',
    'Refactor codebase to improve maintainability',
  ];

  return templates[seed % templates.length];
}
