-- System-wide state aggregation (requires manual REFRESH MATERIALIZED VIEW)
CREATE MATERIALIZED VIEW IF NOT EXISTS system_state AS
SELECT 
  COUNT(*) FILTER (WHERE type = 'task_pending' AND claimed_by IS NULL) as unclaimed_tasks,
  COUNT(*) FILTER (WHERE type = 'task_claimed') as in_progress_tasks,
  COUNT(*) FILTER (WHERE type = 'task_completed') as completed_tasks,
  COUNT(*) FILTER (WHERE type = 'task_failed') as failed_tasks,
  COUNT(DISTINCT claimed_by) FILTER (WHERE type IN ('task_claimed', 'task_completed')) as active_agents,
  AVG(EXTRACT(EPOCH FROM (completed_at - claimed_at))) FILTER (WHERE type = 'task_completed') as avg_completion_time,
  NOW() as updated_at
FROM (
  SELECT 
    e1.*,
    e2.created_at as completed_at
  FROM events e1
  LEFT JOIN events e2 ON e2.parent_id = e1.id AND e2.type = 'task_completed'
) subq;

-- Convergence potential function (detects system divergence)
CREATE MATERIALIZED VIEW IF NOT EXISTS system_potential AS
SELECT 
  -- Number of unclaimed tasks (should decrease)
  COUNT(*) FILTER (WHERE type = 'task_pending' AND claimed_by IS NULL) as unclaimed_tasks,
  
  -- Number of stale tasks (claimed but not completed after 1 hour)
  COUNT(*) FILTER (
    WHERE type = 'task_claimed' 
    AND claimed_at < NOW() - INTERVAL '1 hour'
    AND NOT EXISTS (
      SELECT 1 FROM events e2 
      WHERE e2.parent_id = events.id 
      AND e2.type IN ('task_completed', 'task_failed')
    )
  ) as stale_tasks,
  
  -- Age pressure (sum of task ages weighted by priority)
  COALESCE(
    SUM(
      EXTRACT(EPOCH FROM (NOW() - created_at)) * 
      COALESCE((payload->>'priority')::int, 1)
    ) FILTER (WHERE type IN ('task_pending', 'task_claimed')),
    0
  ) as age_pressure,
  
  -- System health score (0-1, higher is better)
  CASE 
    WHEN COUNT(*) FILTER (WHERE type IN ('task_pending', 'task_claimed')) = 0 THEN 1.0
    ELSE 1.0 - (
      COUNT(*) FILTER (WHERE type = 'task_failed')::float / 
      NULLIF(COUNT(*) FILTER (WHERE type IN ('task_completed', 'task_failed'))::float, 0)
    )
  END as health_score,
  
  NOW() as updated_at
FROM events
WHERE created_at > NOW() - INTERVAL '24 hours';

-- Agent workload view (for load balancing)
CREATE MATERIALIZED VIEW IF NOT EXISTS agent_workload AS
SELECT 
  a.id as agent_id,
  a.status,
  COUNT(*) FILTER (WHERE e.type = 'task_claimed') as current_tasks,
  COUNT(*) FILTER (WHERE e.type = 'task_completed') as completed_tasks,
  AVG(EXTRACT(EPOCH FROM (e2.created_at - e.claimed_at))) as avg_task_duration,
  MAX(e.claimed_at) as last_active,
  a.metrics
FROM agents a
LEFT JOIN events e ON e.claimed_by = a.id AND e.created_at > NOW() - INTERVAL '24 hours'
LEFT JOIN events e2 ON e2.parent_id = e.id AND e2.type = 'task_completed'
GROUP BY a.id, a.status, a.metrics;

-- Available work per agent (semantic matching)
CREATE MATERIALIZED VIEW IF NOT EXISTS agent_work_matches AS
SELECT 
  a.id as agent_id,
  e.id as task_id,
  e.embedding <-> a.capabilities as similarity,
  e.path,
  e.created_at,
  e.payload->>'priority' as priority
FROM agents a
CROSS JOIN events e
WHERE e.type = 'task_pending'
AND e.claimed_by IS NULL
AND e.embedding <-> a.capabilities < 0.15  -- Similarity threshold
AND a.status = 'idle';

-- Semantic cache performance
CREATE MATERIALIZED VIEW IF NOT EXISTS cache_stats AS
SELECT 
  COUNT(*) FILTER (WHERE type = 'llm_request') as total_requests,
  COUNT(*) FILTER (WHERE type = 'llm_response' AND (payload->>'cache_hit')::boolean) as cache_hits,
  ROUND(
    COUNT(*) FILTER (WHERE type = 'llm_response' AND (payload->>'cache_hit')::boolean)::numeric /
    NULLIF(COUNT(*) FILTER (WHERE type = 'llm_request')::numeric, 0) * 100,
    2
  ) as hit_rate_percent,
  AVG(EXTRACT(EPOCH FROM (NOW() - created_at))) FILTER (WHERE type = 'llm_response') as avg_response_time
FROM events
WHERE created_at > NOW() - INTERVAL '1 hour';
