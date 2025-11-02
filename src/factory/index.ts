/**
 * Endpoint-Driven Model Factory
 *
 * Creates model objects from /v1/models endpoint responses.
 * Eliminates hardcoded model names and pricing.
 *
 * Usage:
 * ```typescript
 * import { ModelFactory } from '@terminals-tech/semantic-mesh/factory';
 *
 * const factory = new ModelFactory();
 * const models = await factory.createFromEndpoint('http://localhost:1234');
 *
 * // Register for token tracking
 * const tracker = new TokenTracker();
 * tracker.registerModels(models);
 *
 * // Use with adapters
 * const adapter = new OpenAIAdapter(apiKey, models[0].id);
 * ```
 */

export { ModelFactory } from './model-factory.js';
export type {
  Model,
  ModelCapabilities,
  ModelPricing,
  OpenAIModel,
  OpenAIModelsResponse,
  ExtendedModelMetadata,
  PricingRegistry,
  ModelFactoryConfig,
} from './types.js';
