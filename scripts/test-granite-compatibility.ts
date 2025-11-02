#!/usr/bin/env node
/**
 * Granite ModernBERT Compatibility Test
 *
 * Tests whether IBM Granite ModernBERT can be loaded with transformers.js.
 * This is a quick check to verify model compatibility before full migration.
 *
 * Usage:
 *   npm run test-granite
 *   npx tsx scripts/test-granite-compatibility.ts
 */

import { LocalEmbeddings } from '../src/embeddings/local.js';

interface TestResult {
  model: string;
  success: boolean;
  loadTimeMs?: number;
  inferenceTimeMs?: number;
  dimensions?: number;
  error?: string;
  fallbackReason?: string;
}

async function testModel(modelType: 'granite-modernbert' | 'gte-small'): Promise<TestResult> {
  const result: TestResult = {
    model: modelType,
    success: false,
  };

  console.log(`\nTesting ${modelType}...`);
  console.log('-'.repeat(50));

  try {
    // Initialize embeddings
    const startLoad = Date.now();
    const embeddings = new LocalEmbeddings({ modelType });

    console.log('  Initializing...');
    await embeddings.init();
    result.loadTimeMs = Date.now() - startLoad;

    // Get model info
    const info = embeddings.getModelInfo();
    console.log(`  Model: ${info.modelName}`);
    console.log(`  Dimensions: ${info.dimensions}`);
    console.log(`  Using Transformers: ${info.usingTransformers}`);

    if (info.usingFallback) {
      result.fallbackReason = info.fallbackReason;
      console.log(`  ⚠️  Fallback Active: ${info.fallbackReason}`);
      return result;
    }

    // Test inference
    console.log('  Testing inference...');
    const testText = 'Calculate the sum of two numbers';
    const startInference = Date.now();
    const embedding = await embeddings.embed(testText);
    result.inferenceTimeMs = Date.now() - startInference;

    result.dimensions = embedding.length;
    result.success = true;

    console.log(`  ✓ Load Time: ${result.loadTimeMs}ms`);
    console.log(`  ✓ Inference Time: ${result.inferenceTimeMs}ms`);
    console.log(`  ✓ Dimensions: ${result.dimensions}`);
    console.log(`  ✓ Embedding (first 5): [${embedding.slice(0, 5).map(n => n.toFixed(4)).join(', ')}...]`);

    // Test semantic similarity
    console.log('  Testing semantic similarity...');
    const similar1 = await embeddings.embed('add two numbers');
    const similar2 = await embeddings.embed('send email notification');

    const similarity1 = cosineSimilarity(embedding, similar1);
    const similarity2 = cosineSimilarity(embedding, similar2);

    console.log(`  Similarity with "add two numbers": ${(similarity1 * 100).toFixed(1)}% (should be high)`);
    console.log(`  Similarity with "send email": ${(similarity2 * 100).toFixed(1)}% (should be low)`);

    if (similarity1 > similarity2) {
      console.log('  ✓ Semantic similarity working correctly');
    } else {
      console.log('  ⚠️  Unexpected similarity pattern');
    }

  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
    console.log(`  ✗ Error: ${result.error}`);
  }

  return result;
}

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

async function main() {
  console.log('Granite ModernBERT Compatibility Test');
  console.log('======================================\n');
  console.log('Testing IBM Granite ModernBERT with transformers.js\n');

  // Test Granite ModernBERT (new default)
  const graniteResult = await testModel('granite-modernbert');

  // Test GTE-Small (legacy fallback)
  const gteResult = await testModel('gte-small');

  // Summary
  console.log('\n' + '='.repeat(50));
  console.log('COMPATIBILITY TEST RESULTS');
  console.log('='.repeat(50) + '\n');

  console.log('IBM Granite ModernBERT:');
  if (graniteResult.success) {
    console.log('  ✓ COMPATIBLE - Ready for production use');
    console.log(`  Load Time: ${graniteResult.loadTimeMs}ms`);
    console.log(`  Inference: ${graniteResult.inferenceTimeMs}ms`);
    console.log(`  Dimensions: ${graniteResult.dimensions}`);
  } else if (graniteResult.fallbackReason) {
    console.log('  ⚠️  FALLBACK - Using hash-based embeddings');
    console.log(`  Reason: ${graniteResult.fallbackReason}`);
    console.log('  Recommendation: Use gte-small until model is supported');
  } else {
    console.log('  ✗ FAILED - Cannot load model');
    console.log(`  Error: ${graniteResult.error}`);
  }

  console.log('\nLegacy GTE-Small:');
  if (gteResult.success) {
    console.log('  ✓ COMPATIBLE - Stable fallback option');
    console.log(`  Load Time: ${gteResult.loadTimeMs}ms`);
    console.log(`  Inference: ${gteResult.inferenceTimeMs}ms`);
  } else {
    console.log('  ✗ FAILED - Transformers.js may not be installed');
    console.log(`  Error: ${gteResult.error}`);
  }

  // Recommendations
  console.log('\n' + '='.repeat(50));
  console.log('RECOMMENDATIONS');
  console.log('='.repeat(50) + '\n');

  if (graniteResult.success) {
    console.log('✓ Granite ModernBERT is working!');
    console.log('  • Use as default: new LocalEmbeddings({ modelType: "granite-modernbert" })');
    console.log('  • Benefits: 16x longer context (8192 vs 512), better quality');
    console.log('  • Safe to migrate existing deployments');
  } else if (gteResult.success) {
    console.log('⚠️  Granite ModernBERT not yet supported by transformers.js');
    console.log('  • Use GTE-Small for now: new LocalEmbeddings({ modelType: "gte-small" })');
    console.log('  • Monitor transformers.js releases for Granite support');
    console.log('  • Easy migration once supported (same 384 dimensions)');
  } else {
    console.log('✗ No models working - transformers.js installation issue');
    console.log('  • Install: npm install @huggingface/transformers');
    console.log('  • Check Node version: node --version (requires v18+)');
    console.log('  • Check memory: ensure sufficient RAM for model loading');
  }

  console.log('\n' + '='.repeat(50) + '\n');

  // Exit code
  if (graniteResult.success || gteResult.success) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

// Run test
main().catch((error) => {
  console.error('\n✗ Fatal Error:', error instanceof Error ? error.message : String(error));
  if (error instanceof Error && error.stack) {
    console.error('\nStack Trace:');
    console.error(error.stack);
  }
  process.exit(1);
});
