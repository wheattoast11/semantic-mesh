// Semantic cache - vector similarity-based LLM response caching
import { Mesh } from './mesh.js';
import type { CacheEntry } from './types.js';

export class SemanticCache {
  private mesh: Mesh;
  private threshold: number;
  private ttlHours: number;

  constructor(mesh: Mesh, threshold: number = 0.02, ttlHours: number = 24) {
    this.mesh = mesh;
    this.threshold = threshold;
    this.ttlHours = ttlHours;
  }

  async check(query: string): Promise<any | null> {
    // Generate query embedding
    const queryEmbedding = await this.mesh.getEmbeddings().embed(query);

    const storage = this.mesh.getStorage();

    // Use transaction to ensure atomic read + update of hit count
    return storage.transaction(async (tx) => {
      // Search for similar cached responses with row lock
      const result = await tx.query<{
        id: string;
        response: any;
        distance: number;
        created_at: Date;
        cached_query: string;
      }>(
        `
        SELECT
          id,
          payload->'response' as response,
          embedding <-> $1::vector as distance,
          created_at,
          payload->'query' as cached_query
        FROM events
        WHERE type = 'llm_response'
        AND embedding <-> $1::vector < $2
        AND created_at > NOW() - INTERVAL '${this.ttlHours} hours'
        ORDER BY embedding <-> $1::vector ASC
        LIMIT 1
        FOR UPDATE
        `,
        [JSON.stringify(queryEmbedding), this.threshold]
      );

      if (result.rows.length > 0) {
        const hit = result.rows[0];
        console.log(
          `Cache HIT! Distance: ${hit.distance.toFixed(4)}, Age: ${
            (Date.now() - new Date(hit.created_at).getTime()) / 1000
          }s`
        );

        // Update hit count atomically in same transaction
        await tx.query(
          `
          UPDATE events
          SET payload = jsonb_set(
            payload,
            '{hit_count}',
            to_jsonb(COALESCE((payload->>'hit_count')::int, 0) + 1)
          )
          WHERE id = $1
          `,
          [hit.id]
        );

        return hit.response;
      }

      console.log('Cache MISS');
      return null;
    });
  }

  async store(query: string, response: any, metadata?: Record<string, any>): Promise<void> {
    // Generate query embedding
    const queryEmbedding = await this.mesh.getEmbeddings().embed(query);

    // Store in events table
    await this.mesh.emit({
      type: 'llm_response',
      payload: {
        query,
        response,
        cache_hit: false,
        hit_count: 0,
        ...metadata,
      },
      metadata: {
        cached_at: new Date().toISOString(),
      },
    });

    console.log(`Cached response for query: ${query.substring(0, 50)}...`);
  }

  async getStats(): Promise<{
    total_requests: number;
    cache_hits: number;
    hit_rate_percent: number;
    avg_response_time: number;
  }> {
    // Note: View is refreshed in background by Mesh.startViewRefresh()
    // No manual refresh needed

    const result = await this.mesh.query('SELECT * FROM cache_stats LIMIT 1');

    if (result.rows.length === 0) {
      return {
        total_requests: 0,
        cache_hits: 0,
        hit_rate_percent: 0,
        avg_response_time: 0,
      };
    }

    return result.rows[0];
  }

  async clearExpired(): Promise<number> {
    const result = await this.mesh.query(
      `
      DELETE FROM events 
      WHERE type = 'llm_response'
      AND created_at < NOW() - INTERVAL '${this.ttlHours} hours'
      RETURNING id
      `
    );

    const deleted = result.rows.length;
    console.log(`Cleared ${deleted} expired cache entries`);
    return deleted;
  }

  async clearAll(): Promise<void> {
    await this.mesh.query(`DELETE FROM events WHERE type = 'llm_response'`);
    console.log('Cleared all cache entries');
  }
}
