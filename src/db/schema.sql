-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS ltree;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS hstore;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS bloom;

-- Core events table (append-only log)
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  type TEXT NOT NULL CHECK (type IN (
    'task_pending', 'task_claimed', 'task_completed', 'task_failed',
    'llm_request', 'llm_response', 'agent_registered', 'agent_heartbeat',
    'decomposition', 'convergence_alert', 'approval_requested', 'approval_granted',
    'approval_denied', 'approval_timeout', 'approval_escalated',
    'semantic_chunk'
  )),

  -- Room isolation for multi-tenant support
  room_id TEXT NOT NULL DEFAULT 'default',

  -- Semantic addressing
  embedding VECTOR(384), -- gte-small dimensions
  embedding_cloud VECTOR(1536), -- Optional cloud embeddings

  -- Structural hierarchy
  path LTREE,
  parent_id UUID REFERENCES events(id),

  -- Agent ownership
  claimed_by UUID,
  claimed_at TIMESTAMPTZ,

  -- Flexible payload
  payload JSONB NOT NULL DEFAULT '{}',
  metadata HSTORE,

  -- OpenTelemetry trace context (W3C Trace Context format)
  trace_id TEXT, -- 32-character hex string (16 bytes)
  span_id TEXT,  -- 16-character hex string (8 bytes)

  -- Uncertainty intervals (optional)
  duration_estimate NUMRANGE, -- Expected duration in seconds
  confidence FLOAT CHECK (confidence >= 0 AND confidence <= 1),

  -- Indexing
  CONSTRAINT valid_claim CHECK (
    (type = 'task_pending' AND claimed_by IS NULL) OR
    (type IN ('task_claimed', 'task_completed', 'task_failed') AND claimed_by IS NOT NULL)
  )
);

-- Agents table
CREATE TABLE IF NOT EXISTS agents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- Room isolation for multi-tenant support
  room_id TEXT NOT NULL DEFAULT 'default',

  -- Agent capabilities (semantic profile)
  capabilities VECTOR(384) NOT NULL,
  capabilities_description TEXT,

  -- Status tracking
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'busy', 'offline')),
  last_heartbeat TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

  -- Performance metrics (cube for multidimensional tracking)
  metrics JSONB DEFAULT '{"tasks_completed": 0, "avg_duration": 0, "success_rate": 1.0}',

  -- Agent configuration
  config JSONB DEFAULT '{}'
);

-- pgvector 0.8.1 configuration
SET hnsw.iterative_scan = on;
SET hnsw.max_scan_tuples = 1000;

-- Indexes for fast queries
-- HNSW indexes for vector similarity search (pgvector 0.8.1)
-- m: max connections per layer (higher = better recall, more memory)
-- ef_construction: build-time quality (higher = better index, slower build)
CREATE INDEX IF NOT EXISTS idx_events_embedding_hnsw ON events
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_events_embedding_cloud_hnsw ON events
  USING hnsw (embedding_cloud vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_agents_capabilities_hnsw ON agents
  USING hnsw (capabilities vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Room isolation indexes (CRITICAL for multi-tenant performance)
CREATE INDEX IF NOT EXISTS idx_events_room_id ON events (room_id);
CREATE INDEX IF NOT EXISTS idx_agents_room_id ON agents (room_id);

-- Composite indexes for room-scoped queries
CREATE INDEX IF NOT EXISTS idx_events_room_type ON events (room_id, type);
CREATE INDEX IF NOT EXISTS idx_events_room_created ON events (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agents_room_status ON agents (room_id, status);

-- Partial index for semantic chunk queries (Zero semantic field)
CREATE INDEX IF NOT EXISTS idx_events_semantic_chunks ON events (room_id, created_at DESC) WHERE type = 'semantic_chunk';

-- Non-vector indexes
CREATE INDEX IF NOT EXISTS idx_events_path_gist ON events USING gist (path);
CREATE INDEX IF NOT EXISTS idx_events_type ON events (type);
CREATE INDEX IF NOT EXISTS idx_events_created_at ON events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_claimed_by ON events (claimed_by) WHERE claimed_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_events_trace_id ON events (trace_id) WHERE trace_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_agents_status ON agents (status);

-- GIN index for JSONB queries
CREATE INDEX IF NOT EXISTS idx_events_payload_gin ON events USING gin (payload);
CREATE INDEX IF NOT EXISTS idx_events_metadata_gin ON events USING gin (metadata);

-- Trigram index for fuzzy text search
CREATE INDEX IF NOT EXISTS idx_events_payload_text_trgm ON events USING gin ((payload->>'description') gin_trgm_ops);

-- Bloom filter for fast negative lookups (cache optimization)
CREATE INDEX IF NOT EXISTS idx_events_bloom ON events USING bloom (type, created_at) WITH (length=80, col1=2, col2=2);

-- Approval requests table (HITL workflow)
CREATE TABLE IF NOT EXISTS approval_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  task_id UUID REFERENCES events(id) NOT NULL,
  agent_id UUID REFERENCES agents(id) NOT NULL,

  -- Room isolation for multi-tenant support
  room_id TEXT NOT NULL DEFAULT 'default',

  -- Request context
  reason TEXT NOT NULL,
  sensitivity TEXT NOT NULL CHECK (sensitivity IN ('low', 'medium', 'high', 'critical')),
  task_context JSONB NOT NULL DEFAULT '{}',

  -- Status tracking
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'timeout', 'escalated')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at TIMESTAMPTZ,

  -- Approvers
  approver_id TEXT,
  approvers JSONB DEFAULT '[]', -- Array of ApprovalResponse objects for multi-approver

  -- Policy (embedded for audit trail)
  policy JSONB NOT NULL DEFAULT '{"timeoutMs": 60000, "timeoutAction": "deny", "requiredApprovers": 1}',

  -- Timeout handling
  timeout_at TIMESTAMPTZ, -- Computed from requested_at + policy.timeoutMs
  escalate_at TIMESTAMPTZ, -- Computed from requested_at + policy.escalateAfterMs

  -- Metadata
  metadata JSONB DEFAULT '{}',

  -- Audit trail
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- Constraints
  CONSTRAINT valid_response CHECK (
    (status = 'pending' AND responded_at IS NULL) OR
    (status IN ('approved', 'denied', 'timeout', 'escalated') AND responded_at IS NOT NULL)
  )
);

-- Indexes for approval_requests
CREATE INDEX IF NOT EXISTS idx_approval_requests_room_id ON approval_requests(room_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_task_id ON approval_requests(task_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_agent_id ON approval_requests(agent_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_status ON approval_requests(status);
CREATE INDEX IF NOT EXISTS idx_approval_requests_approver_id ON approval_requests(approver_id) WHERE approver_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_approval_requests_requested_at ON approval_requests(requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_approval_requests_timeout_at ON approval_requests(timeout_at) WHERE status = 'pending' AND timeout_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_approval_requests_escalate_at ON approval_requests(escalate_at) WHERE status = 'pending' AND escalate_at IS NOT NULL;

-- Composite index for pending approvals by sensitivity
CREATE INDEX IF NOT EXISTS idx_approval_requests_pending ON approval_requests(status, sensitivity, requested_at DESC) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_approval_requests_room_status ON approval_requests(room_id, status);

-- GIN index for metadata queries
CREATE INDEX IF NOT EXISTS idx_approval_requests_metadata_gin ON approval_requests USING gin (metadata);
CREATE INDEX IF NOT EXISTS idx_approval_requests_task_context_gin ON approval_requests USING gin (task_context);

-- Usage metrics table for cost tracking
CREATE TABLE IF NOT EXISTS usage_metrics (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- Room isolation for multi-tenant support
  room_id TEXT NOT NULL DEFAULT 'default',

  -- Entity tracking
  entity_type TEXT NOT NULL CHECK (entity_type IN ('agent', 'task', 'system')),
  entity_id UUID,

  -- Model information
  model TEXT NOT NULL,

  -- Token counts
  tokens_input INTEGER NOT NULL CHECK (tokens_input >= 0),
  tokens_output INTEGER NOT NULL CHECK (tokens_output >= 0),

  -- Cost estimation
  estimated_cost NUMERIC(10, 6) NOT NULL CHECK (estimated_cost >= 0),

  -- Compute time for local models
  compute_time_ms INTEGER,

  -- Additional metadata
  metadata JSONB DEFAULT '{}'
);

-- Indexes for usage_metrics
CREATE INDEX IF NOT EXISTS idx_usage_metrics_room_id ON usage_metrics(room_id);
CREATE INDEX IF NOT EXISTS idx_usage_metrics_entity ON usage_metrics(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_usage_metrics_model ON usage_metrics(model);
CREATE INDEX IF NOT EXISTS idx_usage_metrics_created_at ON usage_metrics(created_at DESC);

-- Composite index for cost queries by entity and time
CREATE INDEX IF NOT EXISTS idx_usage_metrics_entity_time ON usage_metrics(entity_id, created_at DESC) WHERE entity_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_usage_metrics_room_time ON usage_metrics(room_id, created_at DESC);

-- GIN index for metadata queries
CREATE INDEX IF NOT EXISTS idx_usage_metrics_metadata_gin ON usage_metrics USING gin (metadata);
