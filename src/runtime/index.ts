/**
 * Runtime module - Agent supervision and lifecycle management
 */

export { AgentSupervisor } from './agent-supervisor.js';
export {
  AgentLifecycleManager,
  type LifecycleManagerConfig,
  type CoreAgentSpawnOptions,
  type TaskAgentSpawnOptions,
  type SkillAgentSpawnOptions,
} from './lifecycle-manager.js';
export type {
  AgentRef,
  AgentState,
  AgentStatus,
  SupervisionStrategy,
  SupervisionStats,
  SpawnOptions,
  RestartStrategy,
  AgentFactory,
  AgentInitHook,
  AgentCleanupHook,
  CrashRecord,
  CircuitBreakerState,
} from './types.js';
export { DEFAULT_STRATEGIES } from './types.js';

// Memory management exports
export {
  SemanticGarbageCollector,
  type SemanticChunk,
  type GCStats,
  type GCConfig,
} from './semantic-gc.js';
export {
  VRAMPressureHandler,
  type VRAMStatus,
  type VRAMPressureConfig,
  type VRAMPressureStats,
  type QuantizationLevel,
  type PressureAction,
} from './vram-pressure.js';
export {
  MemoryPoolManager,
  type MemoryPoolType,
  type MemoryTier,
  type MemoryPoolConfig,
  type PoolAllocation,
  type MemoryPoolStats,
  type MemoryEntry,
} from './memory-pool.js';
export {
  MemoryEnhancedLifecycleManager,
  type MemoryEnhancedConfig,
} from './lifecycle-manager-memory.js';
