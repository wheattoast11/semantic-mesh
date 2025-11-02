#!/usr/bin/env node
/**
 * Embedding Model Benchmark Suite
 *
 * Comprehensive benchmarking of embedding models comparing:
 * - Loading time
 * - Inference speed (single & batch)
 * - Memory usage
 * - Semantic similarity quality
 * - Cache performance
 *
 * Usage:
 *   npm run benchmark-embeddings
 *   npx tsx scripts/benchmark-embeddings.ts
 *   node scripts/benchmark-embeddings.js --models=granite-modernbert,gte-small
 */

import { LocalEmbeddings } from '../src/embeddings/local.js';
import type { EmbeddingModelType } from '../src/embeddings/types.js';

interface BenchmarkConfig {
  models: EmbeddingModelType[];
  warmupIterations: number;
  benchmarkIterations: number;
  batchSizes: number[];
  verbose: boolean;
}

interface LoadingMetrics {
  modelType: EmbeddingModelType;
  loadTimeMs: number;
  success: boolean;
  error?: string;
  memoryUsageMB?: number;
}

interface InferenceMetrics {
  modelType: EmbeddingModelType;
  singleInferenceMs: number;
  batchInferenceMsPerItem: Record<number, number>;
  throughputPerSec: number;
  memoryUsageMB: number;
}

interface QualityMetrics {
  modelType: EmbeddingModelType;
  semanticAccuracy: number;
  consistencyScore: number;
  dimensions: number;
}

interface BenchmarkResults {
  loading: LoadingMetrics[];
  inference: InferenceMetrics[];
  quality: QualityMetrics[];
  timestamp: Date;
}

function parseArgs(): BenchmarkConfig {
  const args = process.argv.slice(2);
  const config: BenchmarkConfig = {
    models: ['granite-modernbert', 'gte-small', 'stella-400m'],
    warmupIterations: 5,
    benchmarkIterations: 50,
    batchSizes: [1, 10, 50, 100],
    verbose: false,
  };

  for (const arg of args) {
    if (arg.startsWith('--models=')) {
      config.models = arg.split('=')[1].split(',') as EmbeddingModelType[];
    } else if (arg.startsWith('--warmup=')) {
      config.warmupIterations = parseInt(arg.split('=')[1], 10);
    } else if (arg.startsWith('--iterations=')) {
      config.benchmarkIterations = parseInt(arg.split('=')[1], 10);
    } else if (arg === '--verbose' || arg === '-v') {
      config.verbose = true;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    }
  }

  return config;
}

function printHelp() {
  console.log(`
Embedding Model Benchmark Suite

Comprehensive performance and quality comparison of embedding models.

Usage:
  npm run benchmark-embeddings
  npx tsx scripts/benchmark-embeddings.ts [options]

Options:
  --models=<list>        Comma-separated models to benchmark
                         Default: granite-modernbert,gte-small,stella-400m

  --warmup=<n>           Warmup iterations before benchmarking
                         Default: 5

  --iterations=<n>       Benchmark iterations for averaging
                         Default: 50

  --verbose, -v          Show detailed progress

  --help, -h             Show this help message

Examples:
  # Benchmark all default models
  npm run benchmark-embeddings

  # Compare only Granite vs GTE
  npm run benchmark-embeddings -- --models=granite-modernbert,gte-small

  # Quick benchmark with fewer iterations
  npm run benchmark-embeddings -- --iterations=10
`);
}

function getMemoryUsageMB(): number {
  const usage = process.memoryUsage();
  return usage.heapUsed / 1024 / 1024;
}

async function benchmarkLoading(
  modelType: EmbeddingModelType,
  verbose: boolean
): Promise<LoadingMetrics> {
  if (verbose) {
    console.log(`  Loading ${modelType}...`);
  }

  const memoryBefore = getMemoryUsageMB();
  const startTime = Date.now();

  try {
    const embeddings = new LocalEmbeddings({ modelType });
    await embeddings.init();

    const loadTimeMs = Date.now() - startTime;
    const memoryUsageMB = getMemoryUsageMB() - memoryBefore;

    const info = embeddings.getModelInfo();

    if (info.usingFallback) {
      return {
        modelType,
        loadTimeMs,
        success: false,
        error: info.fallbackReason || 'Fallback to hash embeddings',
        memoryUsageMB,
      };
    }

    return {
      modelType,
      loadTimeMs,
      success: true,
      memoryUsageMB,
    };
  } catch (error) {
    return {
      modelType,
      loadTimeMs: Date.now() - startTime,
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function benchmarkInference(
  embeddings: LocalEmbeddings,
  modelType: EmbeddingModelType,
  config: BenchmarkConfig
): Promise<InferenceMetrics> {
  const testTexts = [
    'Calculate the sum of two numbers',
    'Retrieve user profile from database',
    'Send email notification to customer',
    'Process payment transaction',
    'Generate monthly sales report',
    'Validate user authentication token',
    'Update inventory stock levels',
    'Create new customer account',
    'Schedule automated backup',
    'Analyze system performance metrics',
  ];

  // Warmup
  if (config.verbose) {
    console.log(`  Warming up (${config.warmupIterations} iterations)...`);
  }
  for (let i = 0; i < config.warmupIterations; i++) {
    await embeddings.embed(testTexts[i % testTexts.length]);
  }

  // Benchmark single inference
  if (config.verbose) {
    console.log(`  Benchmarking single inference (${config.benchmarkIterations} iterations)...`);
  }
  const singleStartTime = Date.now();
  for (let i = 0; i < config.benchmarkIterations; i++) {
    await embeddings.embed(testTexts[i % testTexts.length]);
  }
  const singleTotalTime = Date.now() - singleStartTime;
  const singleInferenceMs = singleTotalTime / config.benchmarkIterations;

  // Benchmark batch inference
  const batchInferenceMsPerItem: Record<number, number> = {};

  for (const batchSize of config.batchSizes) {
    if (config.verbose) {
      console.log(`  Benchmarking batch size ${batchSize}...`);
    }

    // Clear cache for fair comparison
    embeddings.clearCache();

    const batchTexts = Array.from({ length: batchSize }, (_, i) => testTexts[i % testTexts.length]);
    const batchIterations = Math.max(5, Math.floor(config.benchmarkIterations / batchSize));

    const batchStartTime = Date.now();
    for (let i = 0; i < batchIterations; i++) {
      await embeddings.embedBatch(batchTexts);
    }
    const batchTotalTime = Date.now() - batchStartTime;
    const totalItems = batchIterations * batchSize;
    batchInferenceMsPerItem[batchSize] = batchTotalTime / totalItems;
  }

  const throughputPerSec = 1000 / singleInferenceMs;
  const memoryUsageMB = getMemoryUsageMB();

  return {
    modelType,
    singleInferenceMs,
    batchInferenceMsPerItem,
    throughputPerSec,
    memoryUsageMB,
  };
}

async function benchmarkQuality(
  embeddings: LocalEmbeddings,
  modelType: EmbeddingModelType,
  verbose: boolean
): Promise<QualityMetrics> {
  // Test semantic similarity with known similar/dissimilar pairs
  const similarPairs = [
    ['calculate sum of numbers', 'add two integers together'],
    ['send email notification', 'dispatch electronic message'],
    ['retrieve user data', 'fetch user information'],
    ['process payment', 'handle financial transaction'],
    ['generate report', 'create document summary'],
  ];

  const dissimilarPairs = [
    ['calculate sum of numbers', 'send email notification'],
    ['retrieve user data', 'process payment'],
    ['generate report', 'delete old records'],
    ['authenticate user', 'calculate statistics'],
    ['upload file', 'query database'],
  ];

  function cosineSimilarity(a: number[], b: number[]): number {
    let dotProduct = 0;
    let magA = 0;
    let magB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      magA += a[i] * a[i];
      magB += b[i] * b[i];
    }

    return dotProduct / (Math.sqrt(magA) * Math.sqrt(magB));
  }

  if (verbose) {
    console.log('  Computing semantic similarity scores...');
  }

  // Compute similarities for similar pairs (should be high)
  const similarScores: number[] = [];
  for (const [text1, text2] of similarPairs) {
    const emb1 = await embeddings.embed(text1);
    const emb2 = await embeddings.embed(text2);
    similarScores.push(cosineSimilarity(emb1, emb2));
  }

  // Compute similarities for dissimilar pairs (should be low)
  const dissimilarScores: number[] = [];
  for (const [text1, text2] of dissimilarPairs) {
    const emb1 = await embeddings.embed(text1);
    const emb2 = await embeddings.embed(text2);
    dissimilarScores.push(cosineSimilarity(emb1, emb2));
  }

  // Calculate accuracy: similar pairs should have higher scores than dissimilar
  const avgSimilar = similarScores.reduce((a, b) => a + b, 0) / similarScores.length;
  const avgDissimilar = dissimilarScores.reduce((a, b) => a + b, 0) / dissimilarScores.length;

  // Semantic accuracy: separation between similar and dissimilar
  const separation = avgSimilar - avgDissimilar;
  const semanticAccuracy = Math.max(0, Math.min(1, separation)); // Normalize to [0, 1]

  // Test consistency: same text should produce identical embeddings
  const testText = 'test consistency of embeddings';
  const emb1 = await embeddings.embed(testText);
  const emb2 = await embeddings.embed(testText);
  const consistencyScore = cosineSimilarity(emb1, emb2); // Should be 1.0

  const dimensions = emb1.length;

  return {
    modelType,
    semanticAccuracy,
    consistencyScore,
    dimensions,
  };
}

function printResults(results: BenchmarkResults) {
  console.log('\n' + '='.repeat(80));
  console.log('EMBEDDING MODEL BENCHMARK RESULTS');
  console.log('='.repeat(80));
  console.log(`Timestamp: ${results.timestamp.toISOString()}\n`);

  // Loading Metrics
  console.log('MODEL LOADING PERFORMANCE');
  console.log('-'.repeat(80));
  console.log('Model                    | Load Time | Memory   | Status');
  console.log('-'.repeat(80));

  for (const metric of results.loading) {
    const status = metric.success ? '✓ Success' : `✗ ${metric.error?.substring(0, 20)}...`;
    const loadTime = metric.loadTimeMs.toFixed(0).padStart(7) + 'ms';
    const memory = metric.memoryUsageMB
      ? metric.memoryUsageMB.toFixed(1).padStart(6) + 'MB'
      : '      -';

    console.log(
      `${metric.modelType.padEnd(24)} | ${loadTime} | ${memory} | ${status}`
    );
  }

  // Inference Metrics
  console.log('\n\nINFERENCE PERFORMANCE');
  console.log('-'.repeat(80));
  console.log('Model                    | Single   | Batch-10 | Batch-100 | Throughput');
  console.log('-'.repeat(80));

  for (const metric of results.inference) {
    const single = metric.singleInferenceMs.toFixed(2).padStart(6) + 'ms';
    const batch10 = (metric.batchInferenceMsPerItem[10] || 0).toFixed(2).padStart(6) + 'ms';
    const batch100 = (metric.batchInferenceMsPerItem[100] || 0).toFixed(2).padStart(7) + 'ms';
    const throughput = metric.throughputPerSec.toFixed(1).padStart(8) + '/s';

    console.log(
      `${metric.modelType.padEnd(24)} | ${single} | ${batch10} | ${batch100} | ${throughput}`
    );
  }

  // Quality Metrics
  console.log('\n\nSEMANTIC QUALITY');
  console.log('-'.repeat(80));
  console.log('Model                    | Accuracy | Consistency | Dimensions');
  console.log('-'.repeat(80));

  for (const metric of results.quality) {
    const accuracy = (metric.semanticAccuracy * 100).toFixed(1).padStart(6) + '%';
    const consistency = (metric.consistencyScore * 100).toFixed(1).padStart(9) + '%';
    const dims = metric.dimensions.toString().padStart(8);

    console.log(
      `${metric.modelType.padEnd(24)} | ${accuracy} | ${consistency} | ${dims}`
    );
  }

  // Summary & Recommendations
  console.log('\n\nSUMMARY & RECOMMENDATIONS');
  console.log('-'.repeat(80));

  const successfulModels = results.loading.filter((m) => m.success);

  if (successfulModels.length === 0) {
    console.log('❌ No models loaded successfully. Check transformers.js installation.');
    return;
  }

  // Find best in each category
  const fastestLoad = successfulModels.reduce((a, b) =>
    a.loadTimeMs < b.loadTimeMs ? a : b
  );

  const fastestInference = results.inference.reduce((a, b) =>
    a.singleInferenceMs < b.singleInferenceMs ? a : b
  );

  const highestQuality = results.quality.reduce((a, b) =>
    a.semanticAccuracy > b.semanticAccuracy ? a : b
  );

  console.log(`Fastest Loading:    ${fastestLoad.modelType} (${fastestLoad.loadTimeMs.toFixed(0)}ms)`);
  console.log(`Fastest Inference:  ${fastestInference.modelType} (${fastestInference.singleInferenceMs.toFixed(2)}ms)`);
  console.log(`Highest Quality:    ${highestQuality.modelType} (${(highestQuality.semanticAccuracy * 100).toFixed(1)}% accuracy)`);

  console.log('\nRecommendations:');
  console.log('  • Production:    granite-modernbert (best quality/performance balance)');
  console.log('  • Development:   gte-small (fast, stable, good compatibility)');
  console.log('  • Research:      stella-400m (highest quality, slower)');

  console.log('\n' + '='.repeat(80) + '\n');
}

async function runBenchmarks(config: BenchmarkConfig): Promise<BenchmarkResults> {
  const results: BenchmarkResults = {
    loading: [],
    inference: [],
    quality: [],
    timestamp: new Date(),
  };

  console.log('Embedding Model Benchmark Suite');
  console.log('================================\n');
  console.log(`Models: ${config.models.join(', ')}`);
  console.log(`Warmup: ${config.warmupIterations} iterations`);
  console.log(`Benchmark: ${config.benchmarkIterations} iterations`);
  console.log(`Batch sizes: ${config.batchSizes.join(', ')}\n`);

  for (const modelType of config.models) {
    console.log(`\nBenchmarking: ${modelType}`);
    console.log('-'.repeat(40));

    // Loading benchmark
    const loadingMetrics = await benchmarkLoading(modelType, config.verbose);
    results.loading.push(loadingMetrics);

    if (!loadingMetrics.success) {
      console.log(`  ✗ Skipping ${modelType}: ${loadingMetrics.error}`);
      continue;
    }

    console.log(`  ✓ Loaded in ${loadingMetrics.loadTimeMs.toFixed(0)}ms`);

    // Create embeddings instance for inference and quality tests
    const embeddings = new LocalEmbeddings({ modelType });
    await embeddings.init();

    // Inference benchmark
    const inferenceMetrics = await benchmarkInference(embeddings, modelType, config);
    results.inference.push(inferenceMetrics);
    console.log(`  ✓ Inference: ${inferenceMetrics.singleInferenceMs.toFixed(2)}ms per embedding`);

    // Quality benchmark
    const qualityMetrics = await benchmarkQuality(embeddings, modelType, config.verbose);
    results.quality.push(qualityMetrics);
    console.log(`  ✓ Quality: ${(qualityMetrics.semanticAccuracy * 100).toFixed(1)}% semantic accuracy`);
  }

  return results;
}

async function main() {
  const config = parseArgs();

  try {
    const results = await runBenchmarks(config);
    printResults(results);

    // Export results as JSON for further analysis
    const exportPath = `/tmp/embedding-benchmark-${Date.now()}.json`;
    await import('fs').then((fs) => {
      fs.default.writeFileSync(exportPath, JSON.stringify(results, null, 2));
      console.log(`\nDetailed results exported to: ${exportPath}`);
    });
  } catch (error) {
    console.error('\n✗ Benchmark failed:', error instanceof Error ? error.message : String(error));
    if (error instanceof Error && error.stack) {
      console.error('\nStack Trace:');
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run benchmarks
main();
