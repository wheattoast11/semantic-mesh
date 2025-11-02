// MeshObserver - Database-first observability
import { Mesh } from './mesh.js';
import type { SystemState, Event, IndexStats } from './types.js';
import type { CostMetrics } from '../observability/token-tracking.js';
import type { BudgetStatus } from '../observability/budget.js';

export interface FailureEvent extends Event {
  type: 'task_failed';
}

export type UnsubscribeFn = () => Promise<void>;

export class MeshObserver {
  private mesh: Mesh;

  constructor(mesh: Mesh) {
    this.mesh = mesh;
  }

  async onSystemState(callback: (state: SystemState) => void): Promise<UnsubscribeFn> {
    const liveQuery = await this.mesh.liveQuery<SystemState>(
      'SELECT * FROM system_state LIMIT 1'
    );

    // Initial state
    if (liveQuery.initialResults.rows.length > 0) {
      callback(liveQuery.initialResults.rows[0]);
    }

    // Subscribe to updates
    liveQuery.subscribe((results: { rows: SystemState[] }) => {
      if (results.rows.length > 0) {
        callback(results.rows[0]);
      }
    });

    return async () => {
      await liveQuery.unsubscribe();
    };
  }

  async onFailures(callback: (failure: FailureEvent) => void): Promise<UnsubscribeFn> {
    const liveQuery = await this.mesh.liveQuery<FailureEvent>(
      "SELECT * FROM events WHERE type = 'task_failed' ORDER BY created_at DESC"
    );

    // Initial failures
    for (const failure of liveQuery.initialResults.rows) {
      callback(failure);
    }

    // Subscribe to new failures
    liveQuery.subscribe((results: { rows: FailureEvent[] }) => {
      for (const failure of results.rows) {
        callback(failure);
      }
    });

    return async () => {
      await liveQuery.unsubscribe();
    };
  }

  async findSimilarEvents(
    eventId: string,
    type?: string,
    limit: number = 10
  ): Promise<Event[]> {
    // Get the event embedding
    const eventResult = await this.mesh.query(
      'SELECT embedding FROM events WHERE id = $1',
      [eventId]
    );

    if (eventResult.rows.length === 0) {
      throw new Error(`Event ${eventId} not found`);
    }

    const embedding = eventResult.rows[0].embedding;
    if (!embedding) {
      throw new Error(`Event ${eventId} has no embedding`);
    }

    // Find similar events
    const typeCondition = type ? `AND type = '${type}'` : '';
    const result = await this.mesh.query(
      `
      SELECT * FROM events
      WHERE id != $1
      ${typeCondition}
      AND embedding IS NOT NULL
      ORDER BY embedding <-> $2::vector
      LIMIT $3
      `,
      [eventId, JSON.stringify(embedding), limit]
    );

    return result.rows as Event[];
  }

  async getRecentFailures(limit: number = 10): Promise<FailureEvent[]> {
    const result = await this.mesh.query(
      `
      SELECT * FROM events
      WHERE type = 'task_failed'
      ORDER BY created_at DESC
      LIMIT $1
      `,
      [limit]
    );

    return result.rows as FailureEvent[];
  }

  async getAgentPerformance(): Promise<Array<{
    agent_id: string;
    total_tasks: number;
    completed_tasks: number;
    failed_tasks: number;
    success_rate: number;
  }>> {
    const result = await this.mesh.query(`
      SELECT
        claimed_by as agent_id,
        COUNT(*) as total_tasks,
        COUNT(*) FILTER (WHERE type = 'task_completed') as completed_tasks,
        COUNT(*) FILTER (WHERE type = 'task_failed') as failed_tasks,
        COALESCE(
          COUNT(*) FILTER (WHERE type = 'task_completed')::float /
          NULLIF(COUNT(*), 0),
          0
        ) as success_rate
      FROM events
      WHERE claimed_by IS NOT NULL
      GROUP BY claimed_by
      ORDER BY success_rate DESC
    `);

    return result.rows as Array<{
      agent_id: string;
      total_tasks: number;
      completed_tasks: number;
      failed_tasks: number;
      success_rate: number;
    }>;
  }

  async getIndexStats(): Promise<IndexStats[]> {
    const result = await this.mesh.query(`
      SELECT
        i.indexname as index_name,
        am.amname as index_type,
        i.tablename as table_name,
        pg_size_pretty(pg_relation_size(i.indexname::regclass)) as index_size,
        pg_relation_size(i.indexname::regclass) as index_size_bytes,
        c.reltuples::bigint as tuple_count,
        idx.indisvalid as is_valid,
        -- Extract HNSW parameters from index options
        (
          SELECT CAST(substring(unnest(c.reloptions) FROM 'm=([0-9]+)') AS integer)
          FROM unnest(c.reloptions) AS opt
          WHERE opt LIKE 'm=%'
          LIMIT 1
        ) as hnsw_m,
        (
          SELECT CAST(substring(unnest(c.reloptions) FROM 'ef_construction=([0-9]+)') AS integer)
          FROM unnest(c.reloptions) AS opt
          WHERE opt LIKE 'ef_construction=%'
          LIMIT 1
        ) as hnsw_ef_construction
      FROM pg_indexes i
      JOIN pg_class c ON c.relname = i.indexname
      JOIN pg_index idx ON idx.indexrelid = c.oid
      JOIN pg_am am ON am.oid = c.relam
      WHERE i.schemaname = 'public'
        AND (i.indexname LIKE '%hnsw%' OR i.indexname LIKE '%embedding%' OR i.indexname LIKE '%capabilities%')
      ORDER BY pg_relation_size(i.indexname::regclass) DESC
    `);

    return result.rows as IndexStats[];
  }

  async getIndexHealth(): Promise<{
    healthy: boolean;
    issues: string[];
    stats: IndexStats[];
  }> {
    const stats = await this.getIndexStats();
    const issues: string[] = [];

    for (const stat of stats) {
      // Check if index is valid
      if (!stat.is_valid) {
        issues.push(`Index ${stat.index_name} is invalid (may need rebuild)`);
      }

      // Check for missing HNSW indexes (should have hnsw in name)
      if (stat.index_name.includes('embedding') && !stat.index_name.includes('hnsw')) {
        issues.push(`Index ${stat.index_name} is not using HNSW (consider upgrading to pgvector 0.8.1)`);
      }

      // Check for inefficient HNSW parameters
      if (stat.hnsw_m && stat.hnsw_m < 8) {
        issues.push(`Index ${stat.index_name} has low m parameter (${stat.hnsw_m}), consider m >= 16 for better recall`);
      }

      if (stat.hnsw_ef_construction && stat.hnsw_ef_construction < 40) {
        issues.push(`Index ${stat.index_name} has low ef_construction (${stat.hnsw_ef_construction}), consider >= 64 for better quality`);
      }

      // Warn on very large indexes (> 1GB)
      if (stat.index_size_bytes > 1024 * 1024 * 1024) {
        issues.push(`Index ${stat.index_name} is large (${stat.index_size}), monitor query performance`);
      }
    }

    return {
      healthy: issues.length === 0,
      issues,
      stats,
    };
  }

  async explainVectorQuery(embedding: number[], limit: number = 10): Promise<{
    query_plan: string;
    uses_hnsw: boolean;
    estimated_cost: number;
  }> {
    const result = await this.mesh.query(`
      EXPLAIN (FORMAT JSON)
      SELECT * FROM events
      WHERE embedding IS NOT NULL
      ORDER BY embedding <-> $1::vector
      LIMIT $2
    `, [JSON.stringify(embedding), limit]);

    const plan = result.rows[0]['QUERY PLAN'][0];
    const planText = JSON.stringify(plan, null, 2);

    return {
      query_plan: planText,
      uses_hnsw: planText.includes('hnsw') || planText.includes('Index Scan'),
      estimated_cost: plan.Plan['Total Cost'] || 0,
    };
  }

  /**
   * Get cost metrics from usage_metrics table
   */
  async getCostMetrics(filter?: {
    entity_type?: 'agent' | 'task' | 'system';
    entity_id?: string;
    model?: string;
    since?: Date;
  }): Promise<CostMetrics> {
    let whereConditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filter?.entity_type) {
      whereConditions.push(`entity_type = $${paramIndex}`);
      params.push(filter.entity_type);
      paramIndex++;
    }

    if (filter?.entity_id) {
      whereConditions.push(`entity_id = $${paramIndex}`);
      params.push(filter.entity_id);
      paramIndex++;
    }

    if (filter?.model) {
      whereConditions.push(`model = $${paramIndex}`);
      params.push(filter.model);
      paramIndex++;
    }

    if (filter?.since) {
      whereConditions.push(`created_at >= $${paramIndex}`);
      params.push(filter.since);
      paramIndex++;
    }

    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

    const result = await this.mesh.query(`
      SELECT
        SUM(tokens_input + tokens_output) as total_tokens,
        SUM(estimated_cost) as total_cost,
        SUM(tokens_input) as input_tokens,
        SUM(tokens_output) as output_tokens,
        COUNT(*) as request_count,
        json_object_agg(
          model,
          json_build_object(
            'tokens', SUM(tokens_input + tokens_output),
            'cost', SUM(estimated_cost),
            'requests', COUNT(*)
          )
        ) FILTER (WHERE model IS NOT NULL) as by_model,
        json_object_agg(
          COALESCE(entity_id::text, 'system'),
          json_build_object(
            'tokens', SUM(tokens_input + tokens_output),
            'cost', SUM(estimated_cost),
            'requests', COUNT(*)
          )
        ) as by_entity
      FROM usage_metrics
      ${whereClause}
    `, params);

    const row = result.rows[0];

    return {
      total_tokens: parseInt(row.total_tokens || '0'),
      total_cost: parseFloat(row.total_cost || '0'),
      input_tokens: parseInt(row.input_tokens || '0'),
      output_tokens: parseInt(row.output_tokens || '0'),
      request_count: parseInt(row.request_count || '0'),
      by_model: row.by_model || {},
      by_entity: row.by_entity || {},
    };
  }

  /**
   * Get budget status for all entities (requires external budget manager)
   */
  async getUsageByEntity(entityType: 'agent' | 'task' | 'system'): Promise<Array<{
    entity_id: string;
    total_tokens: number;
    total_cost: number;
    request_count: number;
  }>> {
    const result = await this.mesh.query(`
      SELECT
        COALESCE(entity_id::text, 'system') as entity_id,
        SUM(tokens_input + tokens_output) as total_tokens,
        SUM(estimated_cost) as total_cost,
        COUNT(*) as request_count
      FROM usage_metrics
      WHERE entity_type = $1
      GROUP BY entity_id
      ORDER BY total_cost DESC
    `, [entityType]);

    return result.rows.map((row: any) => ({
      entity_id: row.entity_id,
      total_tokens: parseInt(row.total_tokens),
      total_cost: parseFloat(row.total_cost),
      request_count: parseInt(row.request_count),
    }));
  }

  /**
   * Get usage metrics over time
   */
  async getUsageTimeSeries(
    interval: 'hour' | 'day' | 'week',
    limit: number = 24
  ): Promise<Array<{
    time_bucket: Date;
    total_tokens: number;
    total_cost: number;
    request_count: number;
  }>> {
    const intervalMap = {
      hour: '1 hour',
      day: '1 day',
      week: '1 week',
    };

    const result = await this.mesh.query(`
      SELECT
        date_trunc($1, created_at) as time_bucket,
        SUM(tokens_input + tokens_output) as total_tokens,
        SUM(estimated_cost) as total_cost,
        COUNT(*) as request_count
      FROM usage_metrics
      GROUP BY time_bucket
      ORDER BY time_bucket DESC
      LIMIT $2
    `, [interval, limit]);

    return result.rows.map((row: any) => ({
      time_bucket: row.time_bucket,
      total_tokens: parseInt(row.total_tokens),
      total_cost: parseFloat(row.total_cost),
      request_count: parseInt(row.request_count),
    }));
  }
}
