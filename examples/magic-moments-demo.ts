/**
 * Magic Moments Demo
 *
 * Demonstrates all magic moment features:
 * - Auto-optimization notifications
 * - Proactive skill suggestions
 * - Performance insights
 * - Learning feedback
 * - Error recovery
 */

import { MagicManager } from '../src/magic/manager.js';

async function runDemo() {
  console.log('🪄 Magic Moments Demo\n');

  // Initialize magic manager
  const magic = new MagicManager({
    enableAutoOptimization: true,
    enableSkillSuggestions: true,
    enablePerformanceInsights: true,
    enableLearningFeedback: true,
    enableErrorRecovery: true,
  });

  // Listen to notifications
  magic.on('notification', (notification) => {
    console.log(`\n[${notification.type.toUpperCase()}] ${notification.title}`);
    console.log(`  ${notification.message}`);
    if (notification.actions) {
      console.log(`  Actions: ${notification.actions.map((a) => a.label).join(', ')}`);
    }
  });

  magic.initialize();

  // ============================================================================
  // 1. Hardware Optimization
  // ============================================================================
  console.log('\n--- 1. Hardware Optimization ---\n');

  magic.notifyHardwareOptimized({
    vram: 96,
    cpu: 'AMD Ryzen 9 7950X',
    gpu: 'NVIDIA RTX 4090',
    optimizations: [
      'Batch size: 32',
      'Context window: 8192',
      'Quantization: Q4_K_M',
      'Attention: Flash Attention 2',
    ],
  });

  await sleep(1000);

  magic.notifyModelsDiscovered([
    { name: 'llama-70b-q4', compatibility: 0.98, size: '48GB' },
    { name: 'llama-13b-q4', compatibility: 0.95, size: '12GB' },
    { name: 'mistral-7b-q4', compatibility: 0.92, size: '8GB' },
  ]);

  await sleep(1000);

  magic.notifyModelUpgraded({
    from: 'llama-13b',
    to: 'llama-70b',
    reason: 'Task complexity increased',
    complexityScore: 0.85,
    keywords: ['advanced', 'multi-step', 'reasoning'],
  });

  await sleep(1000);

  magic.notifyQuantizationOptimized({
    from: 'Q8_0',
    to: 'Q4_K_M',
    speedup: 2.3,
    qualityLoss: 1.2,
  });

  await sleep(1000);

  magic.notifyContextOptimized({
    originalSize: 12000,
    optimizedSize: 7500,
    method: 'Semantic compression',
    retainedQuality: 95,
  });

  // ============================================================================
  // 2. Skill Suggestions
  // ============================================================================
  console.log('\n--- 2. Skill Suggestions ---\n');
  await sleep(1000);

  // Track tasks to trigger suggestions
  magic.trackTask('Review code in main.ts', true);
  magic.trackTask('Check code quality in utils.ts', true);
  magic.trackTask('Review PR changes', true);
  magic.trackTask('Analyze code structure', false);
  magic.trackTask('Code review for API endpoints', true);

  await sleep(1000);

  // Suggest for failure
  magic.suggestSkillForFailure('Debug authentication error', 3);

  await sleep(1000);

  // Semantic suggestion
  magic.suggestSkillBySemantic('Write unit tests for payment module');

  // ============================================================================
  // 3. Performance Insights
  // ============================================================================
  console.log('\n--- 3. Performance Insights ---\n');
  await sleep(1000);

  // Track some task metrics
  for (let i = 0; i < 50; i++) {
    magic.trackTaskMetrics({
      taskId: `task-${i}`,
      model: i % 3 === 0 ? 'llama-70b' : i % 2 === 0 ? 'llama-13b' : 'mistral-7b',
      success: Math.random() > 0.15,
      duration: 2000 + Math.random() * 5000,
      tokensUsed: 500 + Math.floor(Math.random() * 1500),
      timestamp: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000),
      promptVersion: Math.floor(Math.random() * 5),
    });
  }

  await sleep(500);

  magic.notifyPromptEvolution({
    iterations: 12,
    improvement: 15,
    bestVersion: 8,
  });

  await sleep(1000);

  magic.notifyCostSavings({
    period: 'weekly',
    localCost: 2.5,
    cloudCost: 127.3,
    tasksProcessed: 47,
  });

  await sleep(1000);

  magic.suggestOptimization({
    title: 'Switch to Q4 quantization',
    description: 'Move to Q4 quantization for 2x speed with minimal quality loss',
    impact: 'high',
    estimatedImprovement: '2x faster inference',
  });

  // ============================================================================
  // 4. Learning Feedback
  // ============================================================================
  console.log('\n--- 4. Learning Feedback ---\n');
  await sleep(1000);

  magic.notifyTaskLearned({
    taskType: 'code-review',
    improvement: 'Similar tasks will be faster',
    metric: {
      name: 'speed',
      value: 12,
      unit: '%',
    },
  });

  await sleep(1000);

  magic.notifyConstitutionEvolved({
    capability: 'debugging',
    improvement: 'better',
    confidence: 0.87,
  });

  await sleep(1000);

  magic.notifySkillActivated({
    skillName: 'test-generator',
    taskType: 'testing',
    successRateIncrease: 12,
  });

  await sleep(1000);

  magic.notifyPatternRecognized({
    type: 'refactoring',
    description: 'Detected refactoring pattern in recent tasks',
    confidence: 0.92,
    actions: ['Apply pattern', 'Learn more', 'Ignore'],
  });

  // ============================================================================
  // 5. Error Recovery
  // ============================================================================
  console.log('\n--- 5. Error Recovery ---\n');
  await sleep(1000);

  magic.handleModelUnavailable({
    model: 'llama-70b',
    fallbackModel: 'llama-13b',
    reason: 'Model not loaded in LMStudio',
  });

  await sleep(1000);

  magic.handleLMStudioFailure();

  await sleep(1000);

  magic.handleVRAMFull({
    current: 94,
    max: 96,
    model: 'llama-70b',
    smallerModel: 'llama-13b',
  });

  await sleep(1000);

  magic.handleContextExceeded({
    currentTokens: 16384,
    maxTokens: 8192,
    model: 'llama-13b',
  });

  await sleep(1000);

  magic.handleTaskTimeout({
    taskId: 'task-123',
    elapsed: 125,
    timeout: 120,
  });

  // ============================================================================
  // Stats
  // ============================================================================
  console.log('\n--- Final Stats ---\n');
  await sleep(1000);

  const stats = magic.getStats();
  console.log('Total notifications:', stats.totalNotifications);
  console.log('By type:', stats.byType);
  console.log('Auto-optimizations applied:', stats.autoOptimizationsApplied);
  console.log('Skill suggestions accepted:', stats.skillSuggestionsAccepted);
  console.log('Errors recovered:', stats.errorsRecovered);

  console.log('\nRecent notifications:');
  const recent = magic.getRecentNotifications(5);
  recent.forEach((n) => {
    console.log(`  - [${n.type}] ${n.title}`);
  });

  // Cleanup
  magic.shutdown();

  console.log('\n✨ Demo complete!\n');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Run the demo
runDemo().catch(console.error);
