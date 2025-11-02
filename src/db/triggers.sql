-- Function to notify on convergence issues
CREATE OR REPLACE FUNCTION notify_convergence_issue() RETURNS TRIGGER AS $$
BEGIN
  -- Alert if age pressure increasing significantly
  IF NEW.age_pressure > OLD.age_pressure * 1.2 THEN
    PERFORM pg_notify('convergence_alert', json_build_object(
      'type', 'age_pressure_increase',
      'old_pressure', OLD.age_pressure,
      'new_pressure', NEW.age_pressure,
      'timestamp', NOW()
    )::text);
  END IF;
  
  -- Alert if stale tasks increasing
  IF NEW.stale_tasks > OLD.stale_tasks + 5 THEN
    PERFORM pg_notify('convergence_alert', json_build_object(
      'type', 'stale_tasks_increase',
      'old_count', OLD.stale_tasks,
      'new_count', NEW.stale_tasks,
      'timestamp', NOW()
    )::text);
  END IF;
  
  -- Alert if health score dropping
  IF NEW.health_score < OLD.health_score - 0.1 THEN
    PERFORM pg_notify('convergence_alert', json_build_object(
      'type', 'health_score_drop',
      'old_score', OLD.health_score,
      'new_score', NEW.health_score,
      'timestamp', NOW()
    )::text);
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to notify agents of available work
CREATE OR REPLACE FUNCTION notify_agent_work() RETURNS TRIGGER AS $$
BEGIN
  PERFORM pg_notify('agent_work_' || NEW.agent_id::text, json_build_object(
    'task_id', NEW.task_id,
    'similarity', NEW.similarity,
    'path', NEW.path,
    'priority', NEW.priority,
    'timestamp', NOW()
  )::text);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to log task lifecycle events
CREATE OR REPLACE FUNCTION log_task_transition() RETURNS TRIGGER AS $$
BEGIN
  -- Log state transitions for audit trail
  IF OLD.type = 'task_pending' AND NEW.type = 'task_claimed' THEN
    INSERT INTO events (type, parent_id, payload)
    VALUES ('task_transition', NEW.id, json_build_object(
      'from', 'pending',
      'to', 'claimed',
      'agent_id', NEW.claimed_by,
      'timestamp', NOW()
    ));
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to update agent metrics on task completion
CREATE OR REPLACE FUNCTION update_agent_metrics() RETURNS TRIGGER AS $$
DECLARE
  task_duration INTERVAL;
  completion_success BOOLEAN;
BEGIN
  IF NEW.type = 'task_completed' THEN
    -- Calculate task duration
    SELECT claimed_at INTO task_duration
    FROM events
    WHERE id = NEW.parent_id;
    
    task_duration := NEW.created_at - task_duration;
    
    -- Update agent metrics
    UPDATE agents
    SET 
      metrics = jsonb_set(
        jsonb_set(
          jsonb_set(
            metrics,
            '{tasks_completed}',
            to_jsonb((metrics->>'tasks_completed')::int + 1)
          ),
          '{avg_duration}',
          to_jsonb(
            ((metrics->>'avg_duration')::float * (metrics->>'tasks_completed')::int + 
             EXTRACT(EPOCH FROM task_duration)) / 
            ((metrics->>'tasks_completed')::int + 1)
          )
        ),
        '{last_completed}',
        to_jsonb(NEW.created_at)
      ),
      last_heartbeat = NOW()
    WHERE id = NEW.claimed_by;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers
CREATE TRIGGER convergence_monitor
  AFTER UPDATE ON system_potential
  FOR EACH ROW
  WHEN (
    NEW.age_pressure > OLD.age_pressure * 1.2 OR
    NEW.stale_tasks > OLD.stale_tasks + 5 OR
    NEW.health_score < OLD.health_score - 0.1
  )
  EXECUTE FUNCTION notify_convergence_issue();

CREATE TRIGGER agent_work_notifier
  AFTER INSERT ON agent_work_matches
  FOR EACH ROW
  EXECUTE FUNCTION notify_agent_work();

CREATE TRIGGER task_lifecycle_logger
  AFTER UPDATE ON events
  FOR EACH ROW
  WHEN (OLD.type != NEW.type)
  EXECUTE FUNCTION log_task_transition();

CREATE TRIGGER agent_metrics_updater
  AFTER INSERT ON events
  FOR EACH ROW
  WHEN (NEW.type IN ('task_completed', 'task_failed'))
  EXECUTE FUNCTION update_agent_metrics();
