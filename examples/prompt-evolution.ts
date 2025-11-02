/**
 * Prompt Evolution Example
 *
 * Demonstrates automatic prompt improvement through evolutionary A/B testing
 */

import {
  ConstitutionEvolver,
  type LLMAdapter,
} from '../src/learning/constitution-evolver.js';
import { TemplateRegistry } from '../src/prompts/registry.js';
import { PromptEvolutionUI } from '../src/cli/prompt-evolution-ui.js';
import * as fs from 'fs/promises';
import * as path from 'path';

// Example LLM adapter (replace with real Claude/GPT adapter in production)
class ExampleLLMAdapter implements LLMAdapter {
  async generate(
    prompt: string,
    options?: { temperature?: number }
  ): Promise<string> {
    console.log('\n[LLM Request]');
    console.log('Temperature:', options?.temperature || 1.0);
    console.log('Prompt:', prompt.substring(0, 200) + '...\n');

    // Simulate LLM response for mutation
    if (prompt.includes('Rewrite this prompt')) {
      const original =
        prompt.match(/Original prompt:\n([\s\S]*?)\n\nImproved/)?.[1] || '';

      // Simulated improvements
      const improvements = [
        'more concise and direct',
        'with clearer instructions',
        'optimized for accuracy',
        'structured for better results',
      ];

      const improvement =
        improvements[Math.floor(Math.random() * improvements.length)];
      return `${original.trim()} [${improvement}]`;
    }

    // Simulate crossover
    if (prompt.includes('Combine the best elements')) {
      return 'Analyze the {{input}} carefully and provide a {{output_format}} response with detailed reasoning.';
    }

    return 'Generated response';
  }
}

async function main() {
  console.log('Prompt Evolution Example\n' + '='.repeat(80) + '\n');

  // Setup directories
  const baseDir = path.join(process.cwd(), '.example-evolution');
  const templatesDir = path.join(baseDir, 'templates');
  const constitutionsDir = path.join(baseDir, 'constitutions');

  await fs.mkdir(templatesDir, { recursive: true });

  // Create example templates
  await fs.writeFile(
    path.join(templatesDir, 'summarize.txt'),
    'Summarize the {{text}} in {{format}} format.',
    'utf-8'
  );

  await fs.writeFile(
    path.join(templatesDir, 'analyze.txt'),
    'Analyze {{input}} and provide {{output_type}}.',
    'utf-8'
  );

  await fs.writeFile(
    path.join(templatesDir, 'extract.txt'),
    'Extract {{data_type}} from {{source}}.',
    'utf-8'
  );

  // Initialize evolution system
  const llmAdapter = new ExampleLLMAdapter();
  const evolver = new ConstitutionEvolver(
    {
      storageDir: constitutionsDir,
      promptEvolutionMinUses: 10,
      promptEvolutionTargetSuccessRate: 0.90,
      promptEvolutionMaxGenerations: 3,
      promptEvolutionVariantsPerGen: 3,
    },
    llmAdapter
  );

  await evolver.initialize();

  // Initialize registry
  const registry = new TemplateRegistry({ templateDir: templatesDir }, evolver);
  await registry.loadTemplates();

  console.log('Loaded templates:', registry.listTemplates().join(', '));
  console.log();

  // === Phase 1: Track Usage ===
  console.log('Phase 1: Simulating Prompt Usage\n' + '-'.repeat(80) + '\n');

  const promptId = 'summarize';

  // Simulate 30 uses with varying success rates
  console.log(`Recording outcomes for "${promptId}"...`);

  for (let i = 0; i < 30; i++) {
    const success = Math.random() < 0.65; // 65% success rate (below target)
    const tokens = Math.floor(150 + Math.random() * 100);
    const latency = Math.floor(500 + Math.random() * 500);
    const userCorrected = !success && Math.random() < 0.3;

    await registry.recordOutcome(
      promptId,
      success,
      tokens,
      latency,
      userCorrected
    );

    if ((i + 1) % 10 === 0) {
      console.log(`  ${i + 1}/30 outcomes recorded`);
    }
  }

  console.log();

  // Check metrics
  const metrics = await registry.getPromptMetrics(promptId);
  if (metrics) {
    console.log('Current Performance:');
    console.log(`  Success Rate: ${(metrics.success_rate * 100).toFixed(1)}%`);
    console.log(`  Avg Tokens: ${metrics.avg_tokens.toFixed(0)}`);
    console.log(`  Avg Latency: ${metrics.avg_latency.toFixed(0)}ms`);
    console.log(`  Total Uses: ${metrics.total_uses}`);
    console.log(`  User Corrections: ${metrics.user_corrections}`);
    console.log();
  }

  // Check if evolution is recommended
  const shouldEvolve = await registry.shouldEvolve(promptId);
  console.log(
    `Evolution Recommended: ${shouldEvolve ? 'YES' : 'NO'} (threshold: 50 uses, <80% success)\n`
  );

  if (!shouldEvolve) {
    console.log(
      'Note: In production, evolution would trigger automatically when threshold is met.'
    );
    console.log();
  }

  // === Phase 2: Evolution ===
  console.log('Phase 2: Evolving Prompt\n' + '-'.repeat(80) + '\n');

  const ui = new PromptEvolutionUI();

  const baselineMetrics = metrics || {
    success_rate: 0.65,
    avg_tokens: 200,
    avg_latency: 750,
    total_uses: 30,
    user_corrections: 3,
  };

  ui.start(promptId, {
    successRate: baselineMetrics.success_rate,
    tokens: baselineMetrics.avg_tokens,
  });

  try {
    const result = await registry.evolvePrompt(promptId, {
      onProgress: (status) => {
        // Update UI with progress
        if (status.includes('Generation')) {
          ui.updateProgress({
            phase: 'generating',
            generation: parseInt(status.match(/Generation (\d+)/)?.[1] || '1'),
            maxGenerations: 3,
            message: status,
          });
        } else if (status.includes('Testing variant')) {
          ui.updateProgress({
            phase: 'testing',
            generation: 1,
            maxGenerations: 3,
            message: status,
          });
        } else if (status.includes('best variant')) {
          const rate = parseFloat(status.match(/(\d+\.\d+)%/)?.[1] || '0') / 100;
          ui.updateProgress({
            phase: 'comparing',
            generation: 1,
            maxGenerations: 3,
            currentBest: {
              successRate: rate,
              tokens: 180,
            },
            message: status,
          });
        }
      },
    });

    // Get final metrics
    const finalMetrics = await registry.getPromptMetrics(promptId);

    ui.complete({
      promptId,
      improvement: result.improvement,
      generations: result.generations_run,
      variantsTested: result.variants_tested,
      baseline: {
        successRate: baselineMetrics.success_rate,
        tokens: baselineMetrics.avg_tokens,
      },
      final: {
        successRate: finalMetrics?.success_rate || 0.85,
        tokens: finalMetrics?.avg_tokens || 180,
      },
    });
  } catch (error) {
    ui.error('Evolution failed', error as Error);
  } finally {
    ui.cleanup();
  }

  // === Phase 3: View Variants ===
  console.log('\nPhase 3: Variant Analysis\n' + '-'.repeat(80) + '\n');

  const variants = await registry.getVariants(promptId);

  if (variants.length > 0) {
    console.log(`Found ${variants.length} variants for "${promptId}":\n`);

    const variantsForUI = variants.map((v: any) => ({
      version: v.version,
      successRate: v.performance.success_rate,
      tokens: v.performance.avg_tokens,
      generation: v.metadata?.generation || 0,
      mutationType: v.metadata?.mutation_type || 'unknown',
    }));

    ui.showVariants(promptId, variantsForUI);

    // Show templates
    console.log('Template Details:\n');
    for (const variant of variants.slice(0, 3)) {
      console.log(`Version ${variant.version}:`);
      console.log(`  ${variant.template}`);
      console.log(`  Type: ${variant.metadata?.mutation_type || 'base'}`);
      console.log(
        `  Performance: ${(variant.performance.success_rate * 100).toFixed(1)}%`
      );
      console.log();
    }
  }

  // === Phase 4: Activate Best Variant ===
  console.log('Phase 4: Activating Best Variant\n' + '-'.repeat(80) + '\n');

  const bestVariant = variants.reduce((best: any, current: any) =>
    current.performance.success_rate > best.performance.success_rate
      ? current
      : best
  );

  console.log(`Activating version ${bestVariant.version}...`);
  await registry.activateVariant(promptId, bestVariant.version);

  const activatedTemplate = registry.get(promptId);
  console.log('\nActivated template:');
  console.log(`  ${activatedTemplate?.content}\n`);

  // === Phase 5: Continuous Improvement ===
  console.log('Phase 5: Continuous Improvement\n' + '-'.repeat(80) + '\n');

  console.log('In production, the system would:');
  console.log('1. Continue tracking outcomes for the active variant');
  console.log('2. Automatically trigger evolution when performance degrades');
  console.log('3. A/B test new variants against current best');
  console.log('4. Gradually improve all prompts through use\n');

  console.log('Example monitoring loop:');
  console.log('  setInterval(async () => {');
  console.log('    for (const templateId of registry.listTemplates()) {');
  console.log('      if (await registry.shouldEvolve(templateId)) {');
  console.log("        await registry.evolvePrompt(templateId);");
  console.log('      }');
  console.log('    }');
  console.log('  }, 3600000); // Check hourly\n');

  // Cleanup
  console.log('Cleaning up example files...');
  await fs.rm(baseDir, { recursive: true, force: true });

  console.log('\nExample completed successfully!');
}

// Run example
main().catch((error) => {
  console.error('Error:', error);
  process.exit(1);
});
