/**
 * ModelRouter Example
 *
 * Demonstrates intelligent model routing based on task complexity
 *
 * Prerequisites:
 * 1. Install LMStudio from https://lmstudio.ai
 * 2. Load multiple models (e.g., 7B, 33B, 72B)
 * 3. Start LMStudio server (default: http://localhost:1234)
 *
 * Run: npx tsx examples/model-router-example.ts
 */

import { ModelRouter } from '../src/llm/model-router.js';

async function main() {
  console.log('ModelRouter Demo\n');
  console.log('Connecting to LMStudio...');

  // Initialize router
  const router = new ModelRouter({
    lmstudioURL: 'http://localhost:1234',
  });

  try {
    await router.initialize();
    console.log('✓ Connected to LMStudio\n');
  } catch (error) {
    console.error('Failed to connect to LMStudio:', error);
    console.error('\nMake sure:');
    console.error('1. LMStudio is running');
    console.error('2. Server is started (Tools → Start Server)');
    console.error('3. At least one model is loaded');
    process.exit(1);
  }

  // Display available models
  const stats = router.getStats();
  console.log('Available Models:');
  for (const model of stats.availableModels) {
    const params = (model.totalParams / 1e9).toFixed(0);
    console.log(`  - ${model.name} (${params}B params, ${model.complexity})`);
  }
  console.log();

  // Example tasks with varying complexity
  const tasks = [
    {
      description: 'Simple: Fix typo',
      prompt: 'Fix the typo in this sentence: "Teh quick brown fox jumps over the lazy dog"',
    },
    {
      description: 'Simple: Add comment',
      prompt: 'Add a comment explaining this function:\nfunction add(a, b) { return a + b; }',
    },
    {
      description: 'Medium: Refactor code',
      prompt: 'Refactor this code for better readability:\nfunction calc(x,y,z){return x*y+z/2-x}',
    },
    {
      description: 'Medium: Implement feature',
      prompt: 'Implement a function that validates email addresses using regex',
    },
    {
      description: 'Complex: Design system',
      prompt: 'Design a distributed caching architecture for a high-traffic API with security considerations',
    },
    {
      description: 'Complex: Optimize performance',
      prompt: 'Analyze and optimize this algorithm for production scale with millions of records',
    },
  ];

  console.log('Processing Tasks:\n');
  console.log('='.repeat(80));

  for (const task of tasks) {
    console.log(`\nTask: ${task.description}`);
    console.log('-'.repeat(80));

    // Get model selection without executing
    const selection = router.selectModel(task.prompt);

    console.log(`Complexity: ${selection.estimatedComplexity.toFixed(3)}`);
    console.log(`Selected Model: ${selection.model.name}`);
    console.log(`Reasoning: ${selection.reasoning}`);
    console.log(`Estimated Latency: ${selection.estimatedLatency.toFixed(0)}ms`);

    // Execute the task
    try {
      const startTime = Date.now();
      const response = await router.execute({
        prompt: task.prompt,
        temperature: 0.7,
        maxTokens: 500,
      });
      const actualLatency = Date.now() - startTime;

      console.log(`Actual Latency: ${actualLatency}ms`);
      console.log(`Tokens: ${response.tokensUsed.input} in, ${response.tokensUsed.output} out`);
      console.log(`Response: ${response.content.substring(0, 100)}...`);
    } catch (error) {
      console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    }

    console.log('='.repeat(80));
  }

  // Display performance statistics
  console.log('\nPerformance Statistics:\n');
  const finalStats = router.getStats();
  if (finalStats.performance.length > 0) {
    for (const perf of finalStats.performance) {
      const model = stats.availableModels.find(m => m.id === perf.modelId);
      console.log(`Model: ${model?.name || perf.modelId}`);
      console.log(`  Calls: ${perf.callCount}`);
      console.log(`  Avg Latency: ${perf.avgLatency.toFixed(0)}ms`);
      console.log(`  Tokens/sec: ${perf.avgTokensPerSec.toFixed(1)}`);
      console.log(`  Success Rate: ${(perf.successRate * 100).toFixed(1)}%`);
      console.log();
    }
  } else {
    console.log('No performance data collected yet');
  }

  // Demonstrate streaming
  console.log('\nStreaming Demo:\n');
  console.log('='.repeat(80));
  console.log('Question: Explain how promises work in JavaScript\n');

  let fullResponse = '';
  for await (const chunk of router.stream({
    prompt: 'Explain how promises work in JavaScript in 2-3 sentences',
    temperature: 0.7,
    maxTokens: 200,
  })) {
    process.stdout.write(chunk);
    fullResponse += chunk;
  }

  console.log('\n' + '='.repeat(80));
  console.log(`\nStreamed ${fullResponse.length} characters`);

  // Demonstrate complexity estimation
  console.log('\nComplexity Estimation Examples:\n');
  const exampleTasks = [
    'fix typo',
    'add logging',
    'refactor module',
    'implement authentication',
    'design microservices architecture',
    'optimize database queries for production',
  ];

  for (const example of exampleTasks) {
    const complexity = router.estimateComplexity(example);
    const tier = complexity < 0.3 ? 'simple' : complexity < 0.7 ? 'medium' : 'complex';
    console.log(`"${example}": ${complexity.toFixed(3)} (${tier})`);
  }

  console.log('\nDemo complete!');
}

main().catch(console.error);
