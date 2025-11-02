/**
 * Zero Agent - Hardware-Aware Model Routing Example
 * Demonstrates how to use hardware detection for intelligent model selection
 */

import {
  HardwareDetector,
  HardwareCapability,
  getHardwareTier,
  canRunModel,
  estimatePerformance,
  formatCapability,
} from '../src/index.js';

// Model catalog with size requirements
interface ModelConfig {
  name: string;
  provider: 'local' | 'cloud';
  sizeGB: number;
  capabilities: string[];
  costPerToken?: number; // USD per 1M tokens
}

const MODEL_CATALOG: ModelConfig[] = [
  // Local models
  { name: 'llama-3b', provider: 'local', sizeGB: 3, capabilities: ['simple'] },
  { name: 'llama-7b', provider: 'local', sizeGB: 7, capabilities: ['simple', 'medium'] },
  { name: 'llama-13b', provider: 'local', sizeGB: 13, capabilities: ['simple', 'medium', 'complex'] },
  { name: 'llama-70b-int4', provider: 'local', sizeGB: 40, capabilities: ['simple', 'medium', 'complex', 'reasoning'] },

  // Cloud models
  { name: 'claude-haiku-3-5', provider: 'cloud', sizeGB: 0, capabilities: ['simple', 'medium'], costPerToken: 0.25 },
  { name: 'claude-sonnet-4-5', provider: 'cloud', sizeGB: 0, capabilities: ['simple', 'medium', 'complex', 'reasoning'], costPerToken: 3.0 },
  { name: 'claude-opus-4', provider: 'cloud', sizeGB: 0, capabilities: ['simple', 'medium', 'complex', 'reasoning', 'advanced'], costPerToken: 15.0 },
];

// Task complexity classification
type TaskComplexity = 'simple' | 'medium' | 'complex' | 'reasoning' | 'advanced';

function classifyTask(task: string): TaskComplexity {
  const lowerTask = task.toLowerCase();

  if (lowerTask.includes('advanced') || lowerTask.includes('research')) return 'advanced';
  if (lowerTask.includes('reason') || lowerTask.includes('analyze')) return 'reasoning';
  if (lowerTask.includes('complex') || lowerTask.includes('multi-step')) return 'complex';
  if (lowerTask.includes('translate') || lowerTask.includes('summarize')) return 'medium';

  return 'simple';
}

class ZeroModelRouter {
  private capability: HardwareCapability | null = null;
  private detector = new HardwareDetector();

  async initialize() {
    console.log('🔍 Initializing Zero Model Router...\n');

    this.capability = await this.detector.detect();

    console.log('📊 Hardware Detected:');
    console.log(formatCapability(this.capability));
    console.log();

    const tier = getHardwareTier(this.capability);
    console.log(`🏆 Hardware Tier: ${tier.toUpperCase()}`);
    console.log(`💾 Optimal VRAM: ${this.detector.getOptimalVRAM().toFixed(1)}GB`);
    console.log();

    // Show available local models
    const localModels = MODEL_CATALOG
      .filter(m => m.provider === 'local' && canRunModel(this.capability!, m.sizeGB))
      .map(m => m.name);

    console.log('✅ Available Local Models:', localModels.join(', ') || 'None');
    console.log();
  }

  /**
   * Select the best model for a task based on hardware and requirements
   */
  selectModel(task: string, options: {
    preferLocal?: boolean;
    maxCostPerToken?: number;
    minPerformance?: number;
  } = {}): ModelConfig & { reason: string; estimatedPerformance?: number } {
    if (!this.capability) {
      throw new Error('Router not initialized - call initialize() first');
    }

    const {
      preferLocal = true,
      maxCostPerToken = Infinity,
      minPerformance = 0,
    } = options;

    const complexity = classifyTask(task);
    const tier = getHardwareTier(this.capability);

    // Filter models by capability
    const capableModels = MODEL_CATALOG.filter(m =>
      m.capabilities.includes(complexity)
    );

    // Score each model
    const scoredModels = capableModels.map(model => {
      let score = 0;
      let reason = '';
      let estimatedPerformance: number | undefined;

      if (model.provider === 'local') {
        const canRun = canRunModel(this.capability!, model.sizeGB);

        if (!canRun) {
          return { model, score: -1, reason: 'Insufficient memory', estimatedPerformance };
        }

        estimatedPerformance = estimatePerformance(this.capability!, model.sizeGB);

        if (estimatedPerformance < minPerformance) {
          return { model, score: -1, reason: 'Performance below threshold', estimatedPerformance };
        }

        // Local models get bonus points
        score += preferLocal ? 100 : 50;

        // Better performance = higher score
        score += estimatedPerformance;

        // No cost = bonus
        score += 1000;

        reason = `Local execution (~${estimatedPerformance} tokens/s), zero cost`;

      } else {
        // Cloud model
        const cost = model.costPerToken || 0;

        if (cost > maxCostPerToken) {
          return { model, score: -1, reason: 'Cost exceeds budget', estimatedPerformance };
        }

        // Cloud models always work
        estimatedPerformance = 100; // Assume cloud is fast

        // Lower cost = higher score
        score += (1 / (cost + 0.01)) * 100;

        // Penalty if local is preferred
        score -= preferLocal ? 50 : 0;

        reason = `Cloud API ($${cost.toFixed(2)}/1M tokens)`;
      }

      return { model, score, reason, estimatedPerformance };
    });

    // Sort by score (highest first)
    scoredModels.sort((a, b) => b.score - a.score);

    // Return best model
    const best = scoredModels[0];

    if (best.score < 0) {
      // Fallback to cheapest cloud model
      const fallback = MODEL_CATALOG.find(m => m.name === 'claude-haiku-3-5')!;
      return {
        ...fallback,
        reason: 'Fallback - no suitable local model found',
      };
    }

    return {
      ...best.model,
      reason: best.reason,
      estimatedPerformance: best.estimatedPerformance,
    };
  }

  /**
   * Route a task to the appropriate model
   */
  async routeTask(task: string, options?: Parameters<typeof this.selectModel>[1]) {
    const selected = this.selectModel(task, options);

    console.log(`📋 Task: "${task}"`);
    console.log(`🎯 Complexity: ${classifyTask(task)}`);
    console.log(`🤖 Selected Model: ${selected.name}`);
    console.log(`📍 Provider: ${selected.provider}`);
    console.log(`💡 Reason: ${selected.reason}`);
    if (selected.estimatedPerformance) {
      console.log(`⚡ Est. Performance: ~${selected.estimatedPerformance} tokens/s`);
    }
    console.log();

    return selected;
  }
}

// Demo
async function main() {
  console.log('='.repeat(80));
  console.log('Zero Agent - Hardware-Aware Model Routing Demo');
  console.log('='.repeat(80));
  console.log();

  const router = new ZeroModelRouter();
  await router.initialize();

  console.log('🚀 Routing Tasks...\n');
  console.log('-'.repeat(80));

  // Simple task
  await router.routeTask('Translate this text to Spanish', { preferLocal: true });

  // Medium task
  await router.routeTask('Summarize this document in 3 bullet points', { preferLocal: true });

  // Complex task
  await router.routeTask('Analyze this code for security vulnerabilities', { preferLocal: true });

  // Reasoning task
  await router.routeTask('Reason through this multi-step math problem', { preferLocal: true });

  // Advanced task
  await router.routeTask('Research the latest developments in quantum computing', { preferLocal: false });

  console.log('-'.repeat(80));
  console.log();

  // Budget-constrained routing
  console.log('💰 Budget-Constrained Routing (max $1/1M tokens):\n');
  console.log('-'.repeat(80));

  await router.routeTask('Complex analysis task', {
    preferLocal: true,
    maxCostPerToken: 1.0
  });

  console.log('-'.repeat(80));
  console.log();

  console.log('✅ Routing demonstration complete!');
  console.log('='.repeat(80));
}

main().catch((error) => {
  console.error('❌ Error during routing:');
  console.error(error);
  process.exit(1);
});
