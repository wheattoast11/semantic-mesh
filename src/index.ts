// Main package index - public API exports

// Core classes
export { Mesh } from './core/mesh.js';
export { Agent } from './core/agent.js';
export { RetryableAgent } from './core/agent-wrapper.js';
export { MeshBuilder } from './core/builder.js';
export { MeshObserver } from './core/observer.js';
export { SemanticCache } from './core/cache.js';
export { RoomManager } from './core/room-manager.js';
export type {
  RoomConfig,
  RoomMetadata,
  RoomData,
} from './core/room-manager.js';

// Model factory (endpoint-driven model discovery)
export { ModelFactory } from './factory/index.js';
export type {
  Model,
  ModelCapabilities,
  ModelPricing as FactoryModelPricing,
  OpenAIModel,
  OpenAIModelsResponse,
  ExtendedModelMetadata,
  PricingRegistry,
  ModelFactoryConfig,
} from './factory/index.js';

// Error classes
export {
  SemanticMeshError,
  InitializationError,
  StorageError,
  EmbeddingError,
  AgentError,
  TaskClaimError,
  ValidationError,
  TimeoutError,
  ConvergenceError,
  isValidUUID,
  withTimeout,
  withErrorContext,
} from './core/errors.js';

// Reliability utilities
export {
  withRetry,
  retryable,
  RetryError,
  Retry,
  isRetryableError,
  shouldRetryImmediately,
  shouldBackoffLonger,
  DEFAULT_RETRY_POLICY,
  AGGRESSIVE_RETRY_POLICY,
  CONSERVATIVE_RETRY_POLICY,
} from './core/retry.js';

export {
  CircuitBreaker,
  CircuitBreakerRegistry,
  CircuitState,
  CircuitOpenError,
  DEFAULT_CIRCUIT_CONFIG,
  AGGRESSIVE_CIRCUIT_CONFIG,
  CONSERVATIVE_CIRCUIT_CONFIG,
} from './core/circuit-breaker.js';

export {
  DEFAULT_AGENT_CONFIG,
  mergeAgentConfig,
} from './core/agent-retry.js';

export type {
  AgentConfig,
} from './core/agent-retry.js';

// Storage backends
export { PGliteStorage } from './storage/pglite.js';
export { MemoryStorage } from './storage/memory.js';

// Embedding providers
export { LocalEmbeddings } from './embeddings/local.js';
export type {
  LocalEmbeddingsOptions,
} from './embeddings/local.js';
export type {
  EmbeddingModelType,
  EmbeddingModelConfig,
  ModelInfo,
} from './embeddings/types.js';
export { EMBEDDING_MODELS } from './embeddings/types.js';

// Coordination
export { TaskDecomposer } from './coordination/decomposition.js';
export { ConvergenceMonitor } from './coordination/convergence.js';

// Runtime - Agent supervision and lifecycle management
export {
  AgentSupervisor,
  AgentLifecycleManager,
  DEFAULT_STRATEGIES,
} from './runtime/index.js';
export type {
  AgentRef,
  AgentState,
  AgentStatus as SupervisedAgentStatus,
  SupervisionStrategy,
  SupervisionStats,
  SpawnOptions,
  RestartStrategy,
  AgentFactory,
  AgentInitHook,
  AgentCleanupHook,
  CrashRecord,
  CircuitBreakerState,
  LifecycleManagerConfig,
  CoreAgentSpawnOptions,
  TaskAgentSpawnOptions,
  SkillAgentSpawnOptions,
} from './runtime/index.js';

// Approval system (HITL)
export { ApprovalManager, ApprovalError } from './coordination/approval-manager.js';
export type { ApprovalRequestOptions } from './coordination/approval-manager.js';
export {
  ApprovalPolicies,
  ApprovalGuards,
  ApprovalWorkflows,
  ApprovalRateLimiter,
  ApprovalAuditLogger,
} from './coordination/approval.js';

// LLM adapters
export { AnthropicAdapter } from './adapters/anthropic.js';
export { OpenAIAdapter } from './adapters/openai.js';

// MCP (Model Context Protocol) integration
export {
  MCPServer,
  startMCPServer,
  createMCPServer,
} from './adapters/mcp-server.js';

export {
  MCPClient,
  MCPClientRegistry,
  createMCPClient,
  createMCPClientRegistry,
} from './adapters/mcp-client.js';

export {
  MCP_TOOLS,
  executeToolSafely,
} from './adapters/mcp-tools.js';

export type {
  MCPServerConfig,
} from './adapters/mcp-server.js';

export type {
  MCPClientConfig,
  ExternalTool,
} from './adapters/mcp-client.js';

export type {
  MCPToolResult,
  ToolHandler,
  ToolContext,
  ToolDefinition,
} from './adapters/mcp-tools.js';

// Conversational components
export { ConversationManager } from './conversation.js';
export { ConversationalAPI } from './conversational-api.js';
export { ConversationalAgent } from './conversational-agent.js';

// Type exports
export type { StorageBackend, QueryResult, LiveQueryHandle } from './storage/types.js';
export type { EmbeddingProvider } from './embeddings/types.js';

export type {
  Event,
  Agent as AgentType,
  Task,
  SemanticPattern,
  AgentContext,
  SystemState,
  SystemPotential,
  MeshConfig,
  LLMAdapter,
  EventType,
  AgentStatus,
  ApprovalStatus,
  ApprovalSensitivity,
  ApprovalPolicy,
  ApprovalRequest,
  ApprovalResponse,
  ApprovalDecision,
  ApprovalNotification,
  ApprovalMetrics,
} from './core/types.js';

export type {
  RetryPolicy,
} from './core/retry.js';

export type {
  CircuitBreakerConfig,
  CircuitMetrics,
} from './core/circuit-breaker.js';

export type {
  DecompositionResult,
} from './coordination/decomposition.js';

export type {
  ConvergenceAlert,
} from './coordination/convergence.js';

// Observability - OpenTelemetry tracing (full implementation with all dependencies)
export {
  initializeTracing,
  shutdownTracing,
  getTracer,
  isTracingEnabled,
  getTracingConfig,
  startSpan,
  withSpan,
  withSpanSync,
  getActiveSpan,
  getTraceContext,
  injectTraceContext,
  extractTraceContext,
  addEventAttributes,
  recordEvent,
  createSpanLink,
  SPAN_NAMES,
  SEMANTIC_ATTRIBUTES,
  SpanKind,
  SpanStatusCode,
} from './observability/tracing.js';

export type {
  TracingConfig,
} from './observability/config.js';

export {
  DEFAULT_TRACING_CONFIG,
  PRODUCTION_TRACING_CONFIG,
  DEVELOPMENT_TRACING_CONFIG,
} from './observability/config.js';

// Cost tracking and budget management
export {
  TokenCounter,
  CostCalculator,
  TokenTracker,
  globalTokenTracker,
  ModelPricing,
} from './observability/token-tracking.js';

export type {
  // ModelPricing, // Duplicate - already exported above
  EntityType,
  TokenUsage,
  CostMetrics,
} from './observability/token-tracking.js';

export {
  RateLimiter,
  MultiEntityRateLimiter,
  RateLimitError,
} from './observability/rate-limiter.js';

export type {
  RateLimitConfig,
  RateLimitStatus,
} from './observability/rate-limiter.js';

export {
  BudgetManager,
  MultiBudgetManager,
  BudgetExceededError,
} from './observability/budget.js';

export type {
  BudgetConfig,
  AgentBudgetConfig,
  SystemBudgetConfig,
} from './core/types.js';

export type {
  BudgetStatus,
  BudgetAlert,
} from './observability/budget.js';

// Prometheus metrics
export {
  MeshMetrics,
  getGlobalMetrics,
  resetGlobalMetrics,
} from './observability/metrics.js';

export type {
  MetricsConfig,
} from './observability/metrics.js';

export {
  startMetricsServer,
  stopMetricsServer,
} from './observability/metrics-server.js';

export type {
  MetricsServerConfig,
} from './observability/metrics-server.js';

// Context optimization metrics
export {
  ContextMetricsTracker,
  getContextMetricsTracker,
  resetContextMetricsTracker,
} from './observability/context-metrics.js';

export type {
  OptimizationEvent,
  OptimizationMetrics,
  LevelMetrics,
  TypeMetrics,
  RelevanceAnalysis,
} from './observability/context-metrics.js';

// LLM and ModelRouter
export { LMStudioClient } from './llm/lmstudio-client.js';
export { ModelRouter } from './llm/model-router.js';
export type {
  ModelCapability,
  ModelSelection,
  LLMRequest,
  LLMResponse,
} from './llm/types.js';
export type { RouterConfig } from './llm/model-router.js';

// Magic API Layer 🪄 (noob-friendly)
export {
  mesh,
  agent,
  watch,
  task,
  emitTask,
  getAgents,
  getTasks,
  getMesh,
} from './magic/index.js';

export type {
  AgentOptions,
  EnhancedTask,
} from './magic/index.js';

// Zero Semantic Field
export {
  MeshSemanticField,
  type Vector3,
  type SemanticCoordinate,
  type CodeChunk,
  type Constraint,
  type BoundedContext,
  type Operation,
  type Action,
  type Effects,
  type ISemanticField
} from './zero/mesh-semantic-field.js';

// Security utilities
export {
  validateUUID,
  validateRoomId,
  validateFilePath,
  validateOperationType,
  validateStringLength,
  validatePayloadSize,
  sanitizeHTML,
  validateSQLParam,
  detectPromptInjection,
  ValidationRateLimiter,
  validateEmail,
  validateURL,
  validatePort,
  validateWebSocketMessage,
} from './security/validation.js';

export {
  AccessControl,
  Permission,
  OperationRateLimiter,
  SecurityAuditLogger,
  type Session,
  type AuthenticatedWebSocket,
  type SecurityEvent,
  type SecurityEventSeverity,
} from './security/access-control.js';

// Server (HTTP API + WebSocket)
export {
  MeshServer,
  startMeshServer,
  type ServerOptions,
} from './server/index.js';

export {
  MeshApiServer,
} from './server/api.js';

export {
  MeshWebSocketServer,
} from './server/websocket.js';

// Hardware detection
export {
  HardwareDetector,
  canRunModel,
  estimatePerformance,
  getRecommendedModelSizes,
  getComputePriority,
  supportsQuantization,
  getOptimalBatchSize,
  formatCapability,
  getHardwareTier,
} from './hardware/index.js';

export type {
  HardwareCapability,
  Platform,
  CPUVendor,
  GPUVendor,
  ComputeRuntime,
  CPUInfo,
  GPUInfo,
  MemoryInfo,
  OptimizationInfo,
  DetectionError,
} from './hardware/types.js';

// Runtime supervision exports are now in the Runtime section above (lines 99-122)
