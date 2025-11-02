// Core type definitions for semantic mesh

export type EventType =
  | 'task_pending'
  | 'task_claimed'
  | 'task_completed'
  | 'task_failed'
  | 'llm_request'
  | 'llm_response'
  | 'agent_registered'
  | 'agent_heartbeat'
  | 'agent_destroyed'
  | 'session_ended'
  | 'decomposition'
  | 'convergence_alert'
  | 'approval_requested'
  | 'approval_granted'
  | 'approval_denied'
  | 'approval_timeout'
  | 'approval_escalated'
  | 'semantic_chunk'  // Code chunk in semantic field
  | 'consolidation_event'  // Memory consolidation
  | 'training_example'  // Training examples for learning
  // Test event types (used in integration/performance tests)
  | 'benchmark_event'
  | 'insert_perf_test'
  | 'concurrent_emit'
  | 'consistency_test'
  | 'burst_test'
  | 'mixed_workload'
  | 'memory_pressure'
  | 'sustained_load'
  | 'traced_event'
  | 'perf_test'
  | 'concurrent_perf'
  | 'volume_test'
  | 'searchable'
  | 'memory_test'
  | 'query_test'
  | 'resource_test';

export type AgentStatus = 'idle' | 'busy' | 'offline';

export interface Event {
  id: string;
  created_at: Date;
  type: EventType;
  room_id: string; // Room isolation for multi-tenant support
  embedding?: number[];
  embedding_cloud?: number[];
  path?: string;
  parent_id?: string;
  claimed_by?: string;
  claimed_at?: Date;
  payload: Record<string, any>;
  metadata?: Record<string, string>;
  duration_estimate?: [number, number];
  confidence?: number;
}

export interface Agent {
  id: string;
  created_at: Date;
  room_id: string; // Room isolation for multi-tenant support
  capabilities: number[];
  capabilities_description?: string;
  status: AgentStatus;
  last_heartbeat: Date;
  metrics: {
    tasks_completed: number;
    avg_duration: number;
    success_rate: number;
  };
  config: Record<string, any>;
}

export interface Task extends Event {
  type: 'task_pending' | 'task_claimed' | 'task_completed' | 'task_failed';
  description?: string;
  priority?: number;
}

export interface SemanticPattern {
  semantic?: {
    embedding?: number[];
    capabilities?: string[];
    threshold: number;
  };
  semanticThreshold?: number; // Alternative shorthand for semantic.threshold
  structural?: string; // ltree pattern
  temporal?: string; // SQL temporal condition
  types?: EventType[];
}

export interface AgentContext {
  agent_id: string;
  timestamp: Date;
  capabilities: number[];
  capabilities_description?: string;
  task: Task;
  relevant_history: Event[];
  system_state: SystemState;
}

export interface SystemState {
  unclaimed_tasks: number;
  in_progress_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  active_agents: number;
  avg_completion_time: number;
  updated_at: Date;
  embedding_model?: {
    type: string;
    name: string;
    dimensions: number;
    parameters?: string;
    using_transformers: boolean;
    using_fallback: boolean;
    fallback_reason?: string;
  };
}

export interface SystemPotential {
  unclaimed_tasks: number;
  stale_tasks: number;
  age_pressure: number;
  health_score: number;
  updated_at: Date;
}

export interface HNSWConfig {
  m?: number; // Max connections per layer (default: 16, range: 2-100)
  efConstruction?: number; // Build quality (default: 64, higher = better recall)
  efSearch?: number; // Search quality (default: 40, higher = better recall)
}

export interface ViewRefreshConfig {
  /** Enable background refresh (default: true) */
  enabled?: boolean;
  /** Refresh interval in milliseconds (default: 5000 = 5s) */
  intervalMs?: number;
  /** Views to refresh (default: all) */
  views?: string[];
  /** Error handler for failed refreshes */
  onError?: (error: Error, viewName: string) => void;
}

export interface MeshConfig {
  dataDir?: string;
  roomId?: string; // Room isolation for multi-tenant support (default: 'default')
  embeddingModel?: 'local' | 'openai' | 'custom';
  embeddingDimensions?: number;
  semanticThreshold?: number;
  cacheThreshold?: number;
  cacheTTL?: number; // hours
  enableMonitoring?: boolean;
  hnsw?: HNSWConfig; // pgvector 0.8.1 HNSW configuration
  viewRefresh?: ViewRefreshConfig; // Background materialized view refresh configuration
}

export interface LLMAdapter {
  complete(context: AgentContext, schema?: any): Promise<any>;
}

export interface CacheEntry {
  query: string;
  response: any;
  embedding: number[];
  created_at: Date;
  hit_count: number;
}

export interface IndexStats {
  index_name: string;
  index_type: string;
  table_name: string;
  index_size: string;
  index_size_bytes: number;
  tuple_count: number;
  is_valid: boolean;
  // HNSW-specific stats
  hnsw_m?: number;
  hnsw_ef_construction?: number;
}

// Approval system types
export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'timeout' | 'escalated';

export type ApprovalSensitivity = 'low' | 'medium' | 'high' | 'critical';

export interface ApprovalPolicy {
  // Approver configuration
  requiredApprovers?: number; // Minimum number of approvers (default: 1)
  allowedApprovers?: string[]; // List of approver IDs (empty = any)

  // Timeout configuration
  timeoutMs?: number; // Timeout in milliseconds (default: 60000)
  timeoutAction?: 'deny' | 'allow' | 'escalate'; // What to do on timeout (default: deny)

  // Escalation configuration
  escalate?: boolean; // Enable escalation (default: false)
  escalateAfterMs?: number; // Auto-escalate after this time (default: no auto-escalate)
  escalateTo?: string[]; // Escalation approver IDs
  escalateOnDeny?: boolean; // Escalate on deny (default: false)
}

export interface ApprovalRequest {
  id: string;
  taskId: string;
  agentId: string;

  // Request context
  reason: string;
  sensitivity: ApprovalSensitivity;
  taskContext: Record<string, any>; // Task details for approver context

  // Status tracking
  status: ApprovalStatus;
  requestedAt: Date;
  respondedAt?: Date;

  // Approvers
  approverId?: string;
  approvers?: ApprovalResponse[]; // For multi-approver scenarios

  // Policy
  policy: ApprovalPolicy;

  // Metadata
  metadata?: Record<string, any>;
}

export interface ApprovalResponse {
  approverId: string;
  approved: boolean;
  respondedAt: Date;
  comment?: string;
  metadata?: Record<string, any>;
}

export interface ApprovalDecision {
  approved: boolean;
  approvalId: string;
  status: ApprovalStatus;
  approverId?: string;
  respondedAt?: Date;
  comment?: string;
  timedOut?: boolean;
  escalated?: boolean;
}

export interface ApprovalNotification {
  type?: 'webhook' | 'event' | 'callback';
  email?: {
    to: string;
    subject?: string;
    template?: string;
  };
  webhook?: {
    url: string;
    method?: 'POST' | 'PUT';
    headers?: Record<string, string>;
    retries?: number;
  };
  event?: {
    enabled: boolean;
  };
  callback?: (request: ApprovalRequest) => Promise<void>;
}

export interface ApprovalMetrics {
  total_requests: number;
  total: number; // Alias for total_requests
  pending_requests: number;
  pending: number; // Alias for pending_requests
  approved_requests: number;
  approved: number; // Alias for approved_requests
  denied_requests: number;
  rejected: number; // Alias for denied_requests (reject is deny)
  denied: number; // Alias for denied_requests
  timeout_requests: number;
  escalated_requests: number;
  avg_response_time_ms: number;
  approval_rate: number;
}

// Budget and cost tracking types
export interface BudgetConfig {
  maxCost?: number; // Maximum cost in dollars
  maxTokens?: number; // Maximum total tokens
  warningThresholds?: number[]; // Warning at these percentages
  resetPeriod?: 'hourly' | 'daily' | 'weekly' | 'monthly' | 'never';
  rateLimits?: {
    tokensPerMinute?: number;
    requestsPerMinute?: number;
    tokensPerHour?: number;
    requestsPerHour?: number;
    tokensPerDay?: number;
    requestsPerDay?: number;
  };
}

export interface AgentBudgetConfig extends BudgetConfig {
  enabled?: boolean;
}

export interface SystemBudgetConfig {
  defaultAgentBudget?: BudgetConfig;
  systemBudget?: BudgetConfig;
  trackAllLLMCalls?: boolean;
}
