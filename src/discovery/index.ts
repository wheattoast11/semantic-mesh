/**
 * Model discovery module for Zero agent
 * Dynamically discovers models from OpenAI v1 compatible endpoints
 */

export { ModelScanner } from './model-scanner.js';
export { CompatibilityMatcher } from './compatibility-matcher.js';
export { EndpointManager } from './endpoint-manager.js';

export type {
  ModelInfo,
  EndpointInfo,
  ScanOptions,
} from './model-scanner.js';

export type {
  MatchScore,
  MatchResult,
  MatchCriteria,
} from './compatibility-matcher.js';

export type {
  EndpointConfig,
  EndpointStatus,
} from './endpoint-manager.js';
