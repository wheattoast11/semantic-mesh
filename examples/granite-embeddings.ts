/**
 * Granite ModernBERT Embeddings Example
 *
 * Demonstrates usage of IBM Granite ModernBERT embeddings, the new default
 * embedding model providing superior quality compared to legacy GTE-Small.
 *
 * Run: npx tsx examples/granite-embeddings.ts
 */

import { Mesh } from '../src/core/mesh.js';
import { PGliteBackend } from '../src/storage/pglite.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';
import { Agent } from '../src/core/agent.js';

async function main() {
  console.log('Granite ModernBERT Embeddings Example');
  console.log('======================================\n');

  // Example 1: Default Granite ModernBERT
  console.log('1. Using Granite ModernBERT (default)');
  console.log('-'.repeat(40));

  const embeddings = new LocalEmbeddings({
    modelType: 'granite-modernbert',
  });

  const mesh = new Mesh(
    new PGliteBackend('./data/granite-example'),
    embeddings
  );

  console.log('Initializing mesh...');
  await mesh.initialize();

  // Check model status
  const state = await mesh.getSystemState();
  if (state.embedding_model) {
    console.log('\nEmbedding Model Status:');
    console.log(`  Model: ${state.embedding_model.name}`);
    console.log(`  Type: ${state.embedding_model.type}`);
    console.log(`  Dimensions: ${state.embedding_model.dimensions}`);
    console.log(`  Parameters: ${state.embedding_model.parameters || 'N/A'}`);
    console.log(`  Using Transformers: ${state.embedding_model.using_transformers}`);

    if (state.embedding_model.using_fallback) {
      console.warn(`\n⚠️  Fallback Active: ${state.embedding_model.fallback_reason}`);
      console.warn('Consider using gte-small if Granite is not yet supported.');
    } else {
      console.log('\n✓ Granite ModernBERT loaded successfully!');
    }
  }

  // Example 2: Create agent with semantic capabilities
  console.log('\n2. Creating Agent with Semantic Capabilities');
  console.log('-'.repeat(40));

  const calculatorAgent = new Agent(
    mesh,
    'calculator-agent',
    [
      'perform mathematical calculations',
      'compute arithmetic operations',
      'evaluate numerical expressions',
      'solve equations',
    ]
  );

  await calculatorAgent.register();
  console.log('✓ Calculator agent registered');

  // Example 3: Submit task and demonstrate semantic matching
  console.log('\n3. Semantic Task Matching');
  console.log('-'.repeat(40));

  const taskId = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Calculate the sum of 42 and 58',
      input: { a: 42, b: 58 },
    },
  });

  console.log(`Task submitted: ${taskId}`);

  // Subscribe to semantically matching tasks
  const subscription = await calculatorAgent.subscribe({
    semantic: {
      capabilities: [
        'perform mathematical calculations',
        'arithmetic operations',
      ],
      threshold: 0.15,
    },
    types: ['task_pending'],
  });

  console.log('Agent subscribed to matching tasks...');

  // Process one task
  for await (const task of subscription) {
    console.log(`\n✓ Agent matched task: ${task.id}`);
    console.log(`  Description: ${task.payload.description}`);

    try {
      // Claim the task
      await calculatorAgent.claim(task.id);
      console.log('  ✓ Task claimed');

      // Process task
      const result = task.payload.input.a + task.payload.input.b;
      console.log(`  ✓ Calculated result: ${result}`);

      // Complete task
      await calculatorAgent.complete(task.id, { result });
      console.log('  ✓ Task completed');

      break; // Exit after one task for demo
    } catch (error) {
      console.error('  ✗ Error:', error instanceof Error ? error.message : String(error));
    }
  }

  await subscription.unsubscribe();

  // Example 4: Compare with legacy GTE-Small
  console.log('\n4. Comparing Models (Optional)');
  console.log('-'.repeat(40));

  console.log('\nGranite ModernBERT Benefits:');
  console.log('  • 16x longer context: 8192 tokens vs 512');
  console.log('  • Better semantic understanding');
  console.log('  • Modern architecture (GeGLU activations)');
  console.log('  • Same dimensions: 384 (no schema changes)');

  console.log('\nTo use legacy GTE-Small:');
  console.log('  const embeddings = new LocalEmbeddings({');
  console.log('    modelType: "gte-small"');
  console.log('  });');

  console.log('\nTo use high-quality Stella:');
  console.log('  const embeddings = new LocalEmbeddings({');
  console.log('    modelType: "stella-400m"');
  console.log('  });');

  // Example 5: System state monitoring
  console.log('\n5. System State with Model Info');
  console.log('-'.repeat(40));

  const finalState = await mesh.getSystemState();
  console.log('\nSystem State:');
  console.log(`  Tasks: ${finalState.completed_tasks} completed, ${finalState.unclaimed_tasks} unclaimed`);
  console.log(`  Agents: ${finalState.active_agents} active`);
  console.log(`  Embedding Model: ${finalState.embedding_model?.name || 'unknown'}`);
  console.log(`  Model Quality: ${finalState.embedding_model?.using_transformers ? 'High (transformer-based)' : 'Low (hash fallback)'}`);

  console.log('\n✓ Example complete!');
  console.log('\nNext Steps:');
  console.log('  • Run: npm run test-granite (verify compatibility)');
  console.log('  • Run: npm run benchmark-embeddings (compare models)');
  console.log('  • Run: npm run reembed-events (migrate existing data)');
  console.log('  • Read: docs/EMBEDDING-MIGRATION-GUIDE.md');
}

main().catch((error) => {
  console.error('\n✗ Error:', error instanceof Error ? error.message : String(error));
  if (error instanceof Error && error.stack) {
    console.error('\nStack Trace:');
    console.error(error.stack);
  }
  process.exit(1);
});
