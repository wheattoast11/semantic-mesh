/**
 * Model Factory Usage Examples
 *
 * Demonstrates endpoint-driven model discovery and dynamic pricing.
 */

import { ModelFactory } from '../src/factory/model-factory.js';
import { TokenTracker, CostCalculator } from '../src/observability/token-tracking.js';
import { AnthropicAdapter } from '../src/adapters/anthropic.js';
import { OpenAIAdapter } from '../src/adapters/openai.js';
import type { PricingRegistry } from '../src/factory/types.js';

/**
 * Example 1: Discover local models from LM Studio
 */
async function discoverLocalModels() {
  console.log('Example 1: Discovering local models...\n');

  const factory = new ModelFactory();

  try {
    // Discover models from local LM Studio instance
    const models = await factory.createFromEndpoint('http://localhost:1234');

    console.log(`Found ${models.length} models:\n`);

    for (const model of models) {
      console.log(`ID: ${model.id}`);
      console.log(`Provider: ${model.provider}`);
      console.log(`Context: ${model.contextWindow} tokens`);
      console.log(`Parameters: ${model.parameters}B`);
      console.log(`Quantization: ${model.quantization}`);
      console.log(`Capabilities: ${Object.entries(model.capabilities).filter(([_, v]) => v).map(([k]) => k).join(', ')}`);
      console.log(`Pricing: $${model.pricing.inputCostPer1K}/1K input, $${model.pricing.outputCostPer1K}/1K output`);
      console.log();
    }

    return models;
  } catch (error) {
    console.error('Failed to discover models:', error);
    return [];
  }
}

/**
 * Example 2: Register models for token tracking
 */
async function registerModelsForTracking() {
  console.log('Example 2: Registering models for token tracking...\n');

  const factory = new ModelFactory();
  const tracker = new TokenTracker();

  // Discover and register models
  const models = await factory.createFromEndpoint('http://localhost:1234');
  tracker.registerModels(models);

  console.log(`Registered ${models.length} models for cost tracking`);
  console.log(`Available models: ${tracker.getRegisteredModels().join(', ')}\n`);

  // Simulate token usage
  if (models.length > 0) {
    const modelId = models[0].id;
    const usage = tracker.record({
      entity_type: 'agent',
      entity_id: 'agent-123',
      model: modelId,
      tokens_input: 1000,
      tokens_output: 500,
    });

    console.log('Recorded usage:');
    console.log(`Model: ${usage.model}`);
    console.log(`Input tokens: ${usage.tokens_input}`);
    console.log(`Output tokens: ${usage.tokens_output}`);
    console.log(`Cost: $${usage.estimated_cost.toFixed(6)}`);
  }
}

/**
 * Example 3: Use custom pricing registry for cloud models
 */
async function useCustomPricingRegistry() {
  console.log('\nExample 3: Using custom pricing registry...\n');

  // Define pricing for cloud models
  const pricingRegistry: PricingRegistry = {
    'gpt-4-turbo': {
      inputCostPer1K: 0.01,
      outputCostPer1K: 0.03,
      currency: 'USD',
    },
    'claude-sonnet-4-20250514': {
      inputCostPer1K: 0.003,
      outputCostPer1K: 0.015,
      currency: 'USD',
    },
    'gpt-3.5-turbo': {
      inputCostPer1K: 0.0005,
      outputCostPer1K: 0.0015,
      currency: 'USD',
    },
  };

  const factory = new ModelFactory({ pricingRegistry });

  // Create custom models (when endpoint doesn't provide pricing)
  const gpt4 = factory.createCustomModel({
    id: 'gpt-4-turbo',
    endpoint: 'https://api.openai.com/v1',
    contextWindow: 128000,
  });

  console.log(`Created custom model: ${gpt4.id}`);
  console.log(`Pricing: $${gpt4.pricing.inputCostPer1K}/1K input, $${gpt4.pricing.outputCostPer1K}/1K output`);
  console.log(`Context: ${gpt4.contextWindow} tokens\n`);

  // Register for tracking
  const tracker = new TokenTracker();
  tracker.registerModel(gpt4);

  // Calculate cost estimate
  const cost = CostCalculator.estimateRequestCost(gpt4.id, 'Hello, world!'.repeat(100), 1000);
  console.log(`Estimated cost for request: $${cost.toFixed(6)}`);
}

/**
 * Example 4: Use with adapters (dynamic model selection)
 */
async function useWithAdapters() {
  console.log('\nExample 4: Using with adapters...\n');

  const factory = new ModelFactory();

  try {
    // Discover available models
    const models = await factory.createFromEndpoint('http://localhost:1234');

    if (models.length === 0) {
      console.log('No models available');
      return;
    }

    // Filter for chat models
    const chatModels = models.filter(m => m.capabilities.chat);

    if (chatModels.length === 0) {
      console.log('No chat models available');
      return;
    }

    console.log(`Found ${chatModels.length} chat-capable models:`);
    chatModels.forEach(m => console.log(`  - ${m.id}`));
    console.log();

    // Select best model (largest context window, for example)
    const bestModel = chatModels.reduce((best, current) =>
      current.contextWindow > best.contextWindow ? current : best
    );

    console.log(`Selected model: ${bestModel.id}`);
    console.log(`Context window: ${bestModel.contextWindow} tokens`);
    console.log(`Parameters: ${bestModel.parameters}B\n`);

    // Note: In production, you would pass actual API keys
    console.log('Usage with adapters:');
    console.log(`  const adapter = new OpenAIAdapter(apiKey, '${bestModel.id}');`);
    console.log(`  const adapter = new AnthropicAdapter(apiKey, '${bestModel.id}');`);
  } catch (error) {
    console.error('Failed to discover models:', error);
  }
}

/**
 * Example 5: Update model with runtime performance
 */
async function trackPerformance() {
  console.log('\nExample 5: Tracking runtime performance...\n');

  const factory = new ModelFactory();
  const models = await factory.createFromEndpoint('http://localhost:1234');

  if (models.length === 0) {
    console.log('No models available');
    return;
  }

  let model = models[0];
  console.log(`Model: ${model.id}`);
  console.log(`Initial performance: ${model.tokensPerSecond || 'unknown'} tokens/sec\n`);

  // Simulate performance measurement
  const measuredTPS = 45.5;
  const measuredLatency = 123;

  model = factory.updatePerformance(model, measuredTPS, measuredLatency);

  console.log('After measurement:');
  console.log(`Tokens/sec: ${model.tokensPerSecond}`);
  console.log(`Latency: ${model.latency}ms`);
}

/**
 * Example 6: Multiple endpoints with fallback
 */
async function multipleEndpoints() {
  console.log('\nExample 6: Multiple endpoints with fallback...\n');

  const factory = new ModelFactory();
  const endpoints = [
    'http://localhost:1234',
    'http://localhost:8080',
    'http://localhost:11434', // Ollama
  ];

  const allModels = [];

  for (const endpoint of endpoints) {
    try {
      console.log(`Trying ${endpoint}...`);
      const models = await factory.createFromEndpoint(endpoint);
      console.log(`  Found ${models.length} models`);
      allModels.push(...models);
    } catch (error) {
      console.log(`  Failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(`\nTotal models discovered: ${allModels.length}`);

  // Group by endpoint
  const byEndpoint = allModels.reduce((acc, model) => {
    acc[model.endpoint] = (acc[model.endpoint] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  console.log('Models by endpoint:');
  Object.entries(byEndpoint).forEach(([endpoint, count]) => {
    console.log(`  ${endpoint}: ${count} models`);
  });
}

/**
 * Run all examples
 */
async function main() {
  console.log('='.repeat(60));
  console.log('Model Factory Usage Examples');
  console.log('='.repeat(60));
  console.log();

  await discoverLocalModels();
  await registerModelsForTracking();
  await useCustomPricingRegistry();
  await useWithAdapters();
  await trackPerformance();
  await multipleEndpoints();

  console.log('\n' + '='.repeat(60));
  console.log('All examples completed!');
  console.log('='.repeat(60));
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}

export {
  discoverLocalModels,
  registerModelsForTracking,
  useCustomPricingRegistry,
  useWithAdapters,
  trackPerformance,
  multipleEndpoints,
};
