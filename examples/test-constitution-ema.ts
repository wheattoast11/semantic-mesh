/**
 * Test ConstitutionEvolver EMA pattern evolution
 *
 * Demonstrates how patterns evolve over time using Exponential Moving Average.
 * Shows that frequent successful patterns increase their scores gradually.
 */

import { ConstitutionEvolver } from '../dist/learning/constitution-evolver.js';
import * as fs from 'fs/promises';

async function main() {
  console.log('='.repeat(60));
  console.log('ConstitutionEvolver EMA Pattern Evolution Test');
  console.log('='.repeat(60));

  // 1. Initialize evolver
  console.log('\n[1/4] Initializing ConstitutionEvolver...');
  const evolver = new ConstitutionEvolver({
    storageDir: '.zero/constitution-test',
    emaAlpha: 0.1,  // 10% new, 90% historical
    minPatternScore: 0.3,
    maxPatternScore: 5.0,
    contradictionPairs: [
      ['prefer_sync', 'prefer_async'],
      ['minimize_abstractions', 'maximize_abstractions']
    ],
    majorChangeThreshold: 0.3,
    significantDropThreshold: 0.2,
    abTestMinTasks: 10,
    abTestMinConfidence: 0.95
  });

  await evolver.initialize();
  console.log('✓ ConstitutionEvolver initialized');

  // 2. Get initial constitution
  console.log('\n[2/4] Initial constitution:');
  let constitution = await evolver.getConstitution();
  console.log(`Version: ${constitution.version}`);
  console.log('Initial patterns:');
  constitution.patterns.forEach((score, pattern) => {
    console.log(`  ${pattern}: ${score.toFixed(3)}`);
  });

  // 3. Simulate repeated successful operations
  console.log('\n[3/4] Simulating 10 rounds of successful operations...');

  const scenarios = [
    {
      patterns: new Map([
        ['refactor_success', 1.0],
        ['token_efficient', 0.9],
        ['prefer_async', 0.95]
      ]),
      metrics: { tasks_completed: 1, avg_success_rate: 0.95, avg_confidence: 0.95, total_tokens_used: 450, avg_response_time_ms: 100 }
    },
    {
      patterns: new Map([
        ['write_success', 1.0],
        ['explicit_types', 0.9],
        ['prefer_async', 0.85]
      ]),
      metrics: { tasks_completed: 1, avg_success_rate: 0.9, avg_confidence: 0.9, total_tokens_used: 350, avg_response_time_ms: 90 }
    },
    {
      patterns: new Map([
        ['analyze_success', 1.0],
        ['token_efficient', 1.0],
        ['functional_style', 0.8]
      ]),
      metrics: { tasks_completed: 1, avg_success_rate: 0.92, avg_confidence: 0.92, total_tokens_used: 200, avg_response_time_ms: 80 }
    }
  ];

  for (let round = 1; round <= 10; round++) {
    const scenario = scenarios[round % scenarios.length];
    await evolver.updateConstitution(scenario.patterns, scenario.metrics);

    if (round % 3 === 0) {
      constitution = await evolver.getConstitution();
      console.log(`\nRound ${round} - Version ${constitution.version}:`);

      // Show only evolved patterns
      const evolvedPatterns = ['refactor_success', 'write_success', 'analyze_success', 'token_efficient', 'prefer_async'];
      evolvedPatterns.forEach(pattern => {
        const score = constitution.patterns.get(pattern);
        if (score) {
          console.log(`  ${pattern}: ${score.toFixed(3)}`);
        }
      });
    }
  }

  console.log('\n✓ Completed 10 rounds of pattern evolution');

  // 4. Show final constitution
  console.log('\n[4/4] Final constitution after evolution:');
  constitution = await evolver.getConstitution();
  console.log(`Version: ${constitution.version}`);
  console.log('\nAll patterns (sorted by score):');

  const sortedPatterns = Array.from(constitution.patterns.entries())
    .sort(([, a], [, b]) => b - a);

  sortedPatterns.forEach(([pattern, score]) => {
    console.log(`  ${pattern}: ${score.toFixed(3)}`);
  });

  console.log('\nPerformance metrics:');
  if (constitution.performance_metrics) {
    const m = constitution.performance_metrics;
    console.log(`  Tasks completed: ${m.tasks_completed}`);
    console.log(`  Avg success rate: ${m.avg_success_rate.toFixed(3)}`);
    console.log(`  Avg confidence: ${m.avg_confidence.toFixed(3)}`);
    console.log(`  Total tokens: ${m.total_tokens_used}`);
    console.log(`  Avg response time: ${m.avg_response_time_ms.toFixed(1)}ms`);
  }

  // 5. Demonstrate rollback capability
  console.log('\n[5/5] Testing rollback to version 3...');
  const rolledBack = await evolver.rollbackToVersion(3);
  console.log(`✓ Rolled back to version 3, created new version ${rolledBack.version}`);
  console.log(`Patterns at version 3:`);
  rolledBack.patterns.forEach((score, pattern) => {
    if (score > 0.5) {
      console.log(`  ${pattern}: ${score.toFixed(3)}`);
    }
  });

  // Cleanup
  console.log('\n[Cleanup] Removing test constitution...');
  await fs.rm('.zero/constitution-test', { recursive: true, force: true });

  console.log('\n' + '='.repeat(60));
  console.log('✓ EMA pattern evolution test completed successfully!');
  console.log('='.repeat(60));
  console.log('\nKey observations:');
  console.log('  1. Patterns evolve gradually using EMA (90% historical, 10% new)');
  console.log('  2. Frequent successful patterns accumulate higher scores');
  console.log('  3. Version history is maintained for rollback');
  console.log('  4. Performance metrics are tracked across updates');
  console.log('');
}

main().catch((error) => {
  console.error('\n❌ Test failed:', error);
  process.exit(1);
});
