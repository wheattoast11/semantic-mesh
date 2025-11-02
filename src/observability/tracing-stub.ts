// Stub for observability/tracing when dependencies not available
export const SPAN_NAMES = {
  MESH_INITIALIZE: 'mesh.initialize',
  MESH_EMIT: 'mesh.emit',
  MESH_QUERY: 'mesh.query',
  MESH_GET_SYSTEM_STATE: 'mesh.getSystemState',
  MESH_GET_SYSTEM_POTENTIAL: 'mesh.getSystemPotential',
};

export const SEMANTIC_ATTRIBUTES = {
  EMBEDDING_MODEL: 'semantic.embedding_model',
  EMBEDDING_DIMENSIONS: 'semantic.embedding_dimensions',
  EVENT_TYPE: 'semantic.event.type',
  EVENT_PAYLOAD_SIZE: 'semantic.event.payload_size',
  EVENT_PARENT_ID: 'semantic.event.parent_id',
  EVENT_PATH: 'semantic.event.path',
  EVENT_HAS_EMBEDDING: 'semantic.event.has_embedding',
  EVENT_ID: 'semantic.event.id',
  QUERY_SQL: 'semantic.query.sql',
  QUERY_PARAMS_COUNT: 'semantic.query.params_count',
  QUERY_RESULT_COUNT: 'semantic.query.result_count',
  QUERY_DURATION_MS: 'semantic.query.duration_ms',
  SYSTEM_UNCLAIMED_TASKS: 'semantic.system.unclaimed_tasks',
  SYSTEM_ACTIVE_AGENTS: 'semantic.system.active_agents',
  SYSTEM_HEALTH_SCORE: 'semantic.system.health_score',
};

export enum SpanKind {
  INTERNAL = 0,
  SERVER = 1,
  CLIENT = 2,
  PRODUCER = 3,
  CONSUMER = 4,
}

export enum SpanStatusCode {
  UNSET = 0,
  OK = 1,
  ERROR = 2,
}

// No-op span implementation
class NoOpSpan {
  setAttribute(_key: string, _value: any): void {}
  setAttributes(_attributes: Record<string, any>): void {}
  setStatus(_status: { code: SpanStatusCode; message?: string }): void {}
  recordException(_exception: Error): void {}
  end(): void {}
}

const noOpSpan = new NoOpSpan();

// No-op implementations
export async function withSpan<T>(
  _name: string,
  fn: (span: any) => Promise<T>,
  _options?: { kind?: SpanKind }
): Promise<T> {
  return fn(noOpSpan);
}

export function getTraceContext(): Record<string, string> {
  return {};
}

export function withSpanSync<T>(
  _name: string,
  fn: (span: any) => T,
  _options?: { kind?: SpanKind }
): T {
  return fn(noOpSpan);
}

export function getActiveSpan(): any {
  return noOpSpan;
}

export function injectTraceContext(_context: Record<string, string>): void {
  // No-op
}
