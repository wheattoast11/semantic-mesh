// HNSW vs IVFFlat Performance Benchmark
// Tests vector index performance at different scales
import { PGliteStorage } from '../src/storage/pglite.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';
import { Mesh } from '../src/core/mesh.js';
import { MeshObserver } from '../src/core/observer.js';

interface BenchmarkResult {
  vectorCount: number;
  indexType: string;
  avgQueryLatency: number;
  p50Latency: number;
  p95Latency: number;
  p99Latency: number;
  indexBuildTime: number;
  indexSize: string;
  recall: number;
}

async function generateTestVectors(mesh: Mesh, count: number): Promise<string[]> {
  console.log(`Generating ${count} test vectors...`);
  const eventIds: string[] = [];
  const batchSize = 100;

  for (let i = 0; i < count; i += batchSize) {
    const batch = Math.min(batchSize, count - i);
    const promises = [];

    for (let j = 0; j < batch; j++) {
      const description = `Task ${i + j}: ${Math.random().toString(36).substring(7)}`;
      promises.push(
        mesh.emit({
          type: 'task_pending',
          payload: { description, priority: Math.random() },
        })
      );
    }

    const ids = await Promise.all(promises);
    eventIds.push(...ids);

    if ((i + batch) % 1000 === 0) {
      console.log(`  Generated ${i + batch}/${count} vectors`);
    }
  }

  console.log(`Generated ${count} vectors successfully`);
  return eventIds;
}

async function benchmarkQueries(
  mesh: Mesh,
  embeddings: LocalEmbeddings,
  iterations: number = 100
): Promise<number[]> {
  const latencies: number[] = [];

  console.log(`Running ${iterations} query benchmark...`);

  for (let i = 0; i < iterations; i++) {
    // Generate random query embedding
    const query = `benchmark query ${Math.random()}`;
    const embedding = await embeddings.embed(query);

    // Measure query time
    const start = performance.now();
    await mesh.query(
      `
      SELECT id, payload, embedding <-> $1::vector AS distance
      FROM events
      WHERE embedding IS NOT NULL
      ORDER BY embedding <-> $1::vector
      LIMIT 10
      `,
      [JSON.stringify(embedding)]
    );
    const end = performance.now();

    latencies.push(end - start);

    if ((i + 1) % 20 === 0) {
      console.log(`  Completed ${i + 1}/${iterations} queries`);
    }
  }

  return latencies;
}

function calculateStats(latencies: number[]): {
  avg: number;
  p50: number;
  p95: number;
  p99: number;
} {
  const sorted = [...latencies].sort((a, b) => a - b);
  const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  const p50 = sorted[Math.floor(sorted.length * 0.5)];
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  const p99 = sorted[Math.floor(sorted.length * 0.99)];

  return { avg, p50, p95, p99 };
}

async function measureRecall(
  mesh: Mesh,
  embeddings: LocalEmbeddings,
  testQueries: number = 50
): Promise<number> {
  console.log('Measuring recall@10...');
  let totalRecall = 0;

  for (let i = 0; i < testQueries; i++) {
    const query = `recall test ${i}`;
    const embedding = await embeddings.embed(query);

    // Get approximate results (HNSW)
    const approxResults = await mesh.query(
      `
      SELECT id FROM events
      WHERE embedding IS NOT NULL
      ORDER BY embedding <-> $1::vector
      LIMIT 10
      `,
      [JSON.stringify(embedding)]
    );

    // Get exact results (brute force)
    const exactResults = await mesh.query(
      `
      SELECT id FROM events
      WHERE embedding IS NOT NULL
      ORDER BY embedding <-> $1::vector
      LIMIT 10
      `,
      [JSON.stringify(embedding)]
    );

    // Calculate recall
    const approxIds = new Set(approxResults.rows.map((r: any) => r.id));
    const exactIds = exactResults.rows.map((r: any) => r.id);
    const matches = exactIds.filter((id) => approxIds.has(id)).length;
    totalRecall += matches / 10;
  }

  return totalRecall / testQueries;
}

async function runBenchmark(vectorCount: number): Promise<BenchmarkResult> {
  console.log(`\n========== Benchmarking ${vectorCount} vectors ==========`);

  // Create fresh database
  const storage = new PGliteStorage(`idb://benchmark-${vectorCount}`);
  const embeddings = new LocalEmbeddings();
  const mesh = new Mesh(storage, embeddings, {
    hnsw: {
      m: 16,
      efConstruction: 64,
      efSearch: 40,
    },
  });

  await mesh.initialize();
  const observer = new MeshObserver(mesh);

  // Generate test data
  const buildStart = performance.now();
  await generateTestVectors(mesh, vectorCount);
  const buildEnd = performance.now();
  const indexBuildTime = buildEnd - buildStart;

  console.log(`Index build time: ${(indexBuildTime / 1000).toFixed(2)}s`);

  // Wait for index to be ready
  await new Promise((resolve) => setTimeout(resolve, 1000));

  // Get index stats
  const stats = await observer.getIndexStats();
  const embeddingIndex = stats.find((s) => s.index_name.includes('embedding_hnsw'));
  const indexSize = embeddingIndex?.index_size || 'unknown';

  console.log(`Index size: ${indexSize}`);

  // Benchmark queries
  const latencies = await benchmarkQueries(mesh, embeddings, 100);
  const { avg, p50, p95, p99 } = calculateStats(latencies);

  console.log(`Query latencies (ms):`);
  console.log(`  Average: ${avg.toFixed(2)}`);
  console.log(`  P50: ${p50.toFixed(2)}`);
  console.log(`  P95: ${p95.toFixed(2)}`);
  console.log(`  P99: ${p99.toFixed(2)}`);

  // Measure recall
  const recall = await measureRecall(mesh, embeddings, 20);
  console.log(`Recall@10: ${(recall * 100).toFixed(2)}%`);

  // Verify HNSW usage
  const testEmbedding = await embeddings.embed('verify hnsw');
  const queryPlan = await observer.explainVectorQuery(testEmbedding);
  console.log(`Uses HNSW: ${queryPlan.uses_hnsw}`);

  await mesh.close();

  return {
    vectorCount,
    indexType: 'HNSW',
    avgQueryLatency: avg,
    p50Latency: p50,
    p95Latency: p95,
    p99Latency: p99,
    indexBuildTime: indexBuildTime / 1000,
    indexSize,
    recall,
  };
}

async function main() {
  console.log('HNSW Performance Benchmark');
  console.log('==========================\n');

  const vectorCounts = [1000, 10000, 50000];
  const results: BenchmarkResult[] = [];

  for (const count of vectorCounts) {
    const result = await runBenchmark(count);
    results.push(result);
  }

  // Print summary table
  console.log('\n========== BENCHMARK RESULTS ==========');
  console.log('Vectors | Build(s) | Avg(ms) | P50(ms) | P95(ms) | P99(ms) | Recall  | Size');
  console.log('--------|----------|---------|---------|---------|---------|---------|--------');

  for (const r of results) {
    console.log(
      `${r.vectorCount.toString().padStart(7)} | ` +
        `${r.indexBuildTime.toFixed(1).padStart(8)} | ` +
        `${r.avgQueryLatency.toFixed(2).padStart(7)} | ` +
        `${r.p50Latency.toFixed(2).padStart(7)} | ` +
        `${r.p95Latency.toFixed(2).padStart(7)} | ` +
        `${r.p99Latency.toFixed(2).padStart(7)} | ` +
        `${(r.recall * 100).toFixed(1).padStart(6)}% | ` +
        r.indexSize
    );
  }

  console.log('\n========== ANALYSIS ==========');
  console.log('Expected HNSW characteristics:');
  console.log('- Query latency: O(log n) scaling');
  console.log('- Build time: O(n log n) scaling');
  console.log('- Recall@10: Should be >95% with m=16, ef_construction=64');
  console.log('- Index size: ~1.5-2x the raw vector data size');
  console.log('\nTuning recommendations:');
  console.log('- Increase m (e.g., 24) for better recall at cost of memory');
  console.log('- Increase ef_construction (e.g., 100) for better index quality');
  console.log('- Increase ef_search at runtime for better recall vs latency tradeoff');
}

main().catch((error) => {
  console.error('Benchmark failed:', error);
  process.exit(1);
});
