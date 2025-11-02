// OpenTelemetry configuration for semantic-mesh
import { SpanKind, SpanStatusCode } from '@opentelemetry/api';

export interface TracingConfig {
  enabled: boolean;
  serviceName: string;
  serviceVersion: string;
  exporterEndpoint?: string;
  samplingRate: number;
  console?: boolean;
}

export const DEFAULT_TRACING_CONFIG: TracingConfig = {
  enabled: true,
  serviceName: 'semantic-mesh',
  serviceVersion: '0.1.0',
  exporterEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318/v1/traces',
  samplingRate: parseFloat(process.env.OTEL_SAMPLING_RATE || '1.0'),
  console: process.env.OTEL_CONSOLE === 'true',
};

export const PRODUCTION_TRACING_CONFIG: TracingConfig = {
  ...DEFAULT_TRACING_CONFIG,
  samplingRate: 0.1, // 10% sampling for high-volume production
};

export const DEVELOPMENT_TRACING_CONFIG: TracingConfig = {
  ...DEFAULT_TRACING_CONFIG,
  samplingRate: 1.0, // 100% sampling for development
  console: true,
};

// Semantic attribute keys for mesh operations
export const SEMANTIC_ATTRIBUTES = {
  // Event attributes
  EVENT_ID: 'mesh.event.id',
  EVENT_TYPE: 'mesh.event.type',
  EVENT_PAYLOAD_SIZE: 'mesh.event.payload_size',
  EVENT_HAS_EMBEDDING: 'mesh.event.has_embedding',
  EVENT_PARENT_ID: 'mesh.event.parent_id',
  EVENT_PATH: 'mesh.event.path',

  // Agent attributes
  AGENT_ID: 'mesh.agent.id',
  AGENT_CAPABILITIES: 'mesh.agent.capabilities',
  AGENT_STATUS: 'mesh.agent.status',

  // Task attributes
  TASK_ID: 'mesh.task.id',
  TASK_CLAIMED: 'mesh.task.claimed',
  TASK_RESULT_SIZE: 'mesh.task.result_size',

  // Embedding attributes
  EMBEDDING_MODEL: 'mesh.embedding.model',
  EMBEDDING_DIMENSIONS: 'mesh.embedding.dimensions',
  EMBEDDING_TEXT_LENGTH: 'mesh.embedding.text_length',
  EMBEDDING_CACHE_HIT: 'mesh.embedding.cache_hit',

  // Query attributes
  QUERY_SQL: 'mesh.query.sql',
  QUERY_PARAMS_COUNT: 'mesh.query.params_count',
  QUERY_RESULT_COUNT: 'mesh.query.result_count',
  QUERY_DURATION_MS: 'mesh.query.duration_ms',

  // Transaction attributes
  TRANSACTION_SUCCESS: 'mesh.transaction.success',

  // Context attributes
  CONTEXT_HISTORY_COUNT: 'mesh.context.history_count',
  CONTEXT_SEMANTIC_THRESHOLD: 'mesh.context.semantic_threshold',

  // System attributes
  SYSTEM_UNCLAIMED_TASKS: 'mesh.system.unclaimed_tasks',
  SYSTEM_ACTIVE_AGENTS: 'mesh.system.active_agents',
  SYSTEM_HEALTH_SCORE: 'mesh.system.health_score',

  // Trace propagation
  TRACE_ID: 'mesh.trace.id',
  SPAN_ID: 'mesh.span.id',
  PARENT_SPAN_ID: 'mesh.parent_span.id',
} as const;

// Standard span names
export const SPAN_NAMES = {
  // Mesh operations
  MESH_INITIALIZE: 'mesh.initialize',
  MESH_EMIT: 'mesh.emit',
  MESH_QUERY: 'mesh.query',
  MESH_TRANSACTION: 'mesh.transaction',
  MESH_LIVE_QUERY: 'mesh.liveQuery',
  MESH_GET_SYSTEM_STATE: 'mesh.getSystemState',
  MESH_GET_SYSTEM_POTENTIAL: 'mesh.getSystemPotential',
  MESH_CLOSE: 'mesh.close',

  // Agent operations
  AGENT_REGISTER: 'agent.register',
  AGENT_SUBSCRIBE: 'agent.subscribe',
  AGENT_CLAIM: 'agent.claim',
  AGENT_COMPLETE: 'agent.complete',
  AGENT_FAIL: 'agent.fail',
  AGENT_BUILD_CONTEXT: 'agent.buildContext',
  AGENT_HEARTBEAT: 'agent.heartbeat',
  AGENT_UPDATE_CAPABILITIES: 'agent.updateCapabilities',
  AGENT_DESTROY: 'agent.destroy',

  // Embedding operations
  EMBEDDING_GENERATE: 'embedding.generate',
  EMBEDDING_GENERATE_BATCH: 'embedding.generateBatch',
  EMBEDDING_INIT: 'embedding.init',

  // Storage operations
  STORAGE_INITIALIZE: 'storage.initialize',
  STORAGE_QUERY: 'storage.query',
  STORAGE_EXEC: 'storage.exec',
  STORAGE_LIVE_QUERY: 'storage.liveQuery',
} as const;

export { SpanKind, SpanStatusCode };
