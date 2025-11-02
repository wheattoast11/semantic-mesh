// Core Mesh class - temporal semantic hypergraph coordination substrate
import type { StorageBackend } from '../storage/types.js';
import type { EmbeddingProvider } from '../embeddings/types.js';
import type { Event, MeshConfig, SystemState, SystemPotential, ViewRefreshConfig } from './types.js';
import {
  InitializationError,
  StorageError,
  EmbeddingError,
  ValidationError,
  TimeoutError,
  withTimeout,
  withErrorContext,
} from './errors.js';
// OpenTelemetry tracing for observability
import {
  withSpan,
  getTraceContext,
  SPAN_NAMES,
  SEMANTIC_ATTRIBUTES,
  SpanKind,
} from '../observability/tracing.js';
import { getGlobalMetrics, type MeshMetrics } from '../observability/metrics.js';

export class Mesh {
  private storage: StorageBackend;
  private embeddings: EmbeddingProvider;
  private config: Required<MeshConfig>;
  private initPromise: Promise<void> | null = null;
  private initialized: boolean = false;
  private roomId: string;
  private viewRefreshInterval: NodeJS.Timeout | null = null;
  private viewRefreshConfig: Required<ViewRefreshConfig>;
  private viewsToRefresh = ['system_state', 'system_potential', 'agent_workload', 'agent_work_matches', 'cache_stats'];
  private metrics: MeshMetrics;

  constructor(storage: StorageBackend, embeddings: EmbeddingProvider, config: MeshConfig = {}) {
    this.storage = storage;
    this.embeddings = embeddings;
    this.roomId = config.roomId || 'default';
    this.config = {
      dataDir: config.dataDir || 'idb://semantic-mesh',
      roomId: this.roomId,
      embeddingModel: config.embeddingModel || 'local',
      embeddingDimensions: config.embeddingDimensions || 384,
      semanticThreshold: config.semanticThreshold || 0.15,
      cacheThreshold: config.cacheThreshold || 0.02,
      cacheTTL: config.cacheTTL || 24,
      enableMonitoring: config.enableMonitoring ?? true,
      hnsw: {
        m: config.hnsw?.m || 16,
        efConstruction: config.hnsw?.efConstruction || 64,
        efSearch: config.hnsw?.efSearch || 40,
      },
      viewRefresh: {
        enabled: config.viewRefresh?.enabled ?? true,
        intervalMs: config.viewRefresh?.intervalMs || 5000,
        views: config.viewRefresh?.views || this.viewsToRefresh,
        onError: config.viewRefresh?.onError || ((error, view) =>
          console.error(`View refresh failed for ${view}:`, error)
        ),
      },
    };
    this.viewRefreshConfig = this.config.viewRefresh as Required<ViewRefreshConfig>;
    this.metrics = getGlobalMetrics({
      defaultLabels: { room_id: this.roomId },
    });
  }

  /**
   * Asserts that mesh has been initialized
   * @throws InitializationError if mesh not initialized
   * @private
   */
  private assertInitialized(): void {
    if (!this.initialized) {
      throw new InitializationError(
        'Mesh not initialized. Call await mesh.initialize() before using mesh methods.\n\n' +
        'Recommended: Use MeshBuilder.create() which auto-initializes:\n' +
        '  const mesh = await MeshBuilder.create();',
        {
          quickFix: 'Use: const mesh = await MeshBuilder.create()',
          docsUrl: 'https://docs.semantic-mesh.dev/quickstart',
        }
      );
    }
  }

  async initialize(): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = withSpan(
      SPAN_NAMES.MESH_INITIALIZE,
      async (span) => {
        try {
          span.setAttributes({
            [SEMANTIC_ATTRIBUTES.EMBEDDING_MODEL]: this.config.embeddingModel,
            [SEMANTIC_ATTRIBUTES.EMBEDDING_DIMENSIONS]: this.config.embeddingDimensions,
          });

          console.log('Initializing semantic mesh...');

          // Initialize storage (loads schema, views, triggers) with timeout
          try {
            if ('initialize' in this.storage) {
              await withTimeout(
                (this.storage as any).initialize(),
                30000,
                'storage initialization'
              );
            }

            // Apply HNSW runtime parameters (pgvector 0.8.1)
            try {
              // SECURITY: Validate efSearch is a safe integer before using in SQL
              const efSearch = Number(this.config.hnsw.efSearch);
              if (!Number.isInteger(efSearch) || efSearch < 1 || efSearch > 1000) {
                throw new ValidationError('hnsw.efSearch must be an integer between 1 and 1000', {
                  received: this.config.hnsw.efSearch,
                });
              }
              await this.storage.exec(`SET hnsw.ef_search = ${efSearch}`);
              console.log(`HNSW configuration applied (ef_search=${efSearch})`);
            } catch (error) {
              // Non-fatal: continue if HNSW parameters not supported
              console.warn('Could not set HNSW parameters (pgvector 0.8.1+ required):', error);
            }

            console.log('Storage initialized, initializing embeddings...');
          } catch (error) {
            if (error instanceof TimeoutError) {
              throw error;
            }
            throw new StorageError(
              'Failed to initialize storage backend',
              {
                originalError: error,
                dataDir: this.config.dataDir,
              }
            );
          }

          // Initialize embedding service with timeout
          try {
            if (this.embeddings.init) {
              await withTimeout(
                this.embeddings.init(),
                60000,
                'embedding service initialization'
              );
            }
            console.log('Semantic mesh initialized successfully');

            // Start background view refresh
            this.startViewRefresh();

            this.initialized = true;
          } catch (error) {
            if (error instanceof TimeoutError) {
              throw error;
            }
            throw new EmbeddingError(
              'Failed to initialize embedding service',
              {
                originalError: error,
                model: this.config.embeddingModel,
              }
            );
          }
        } catch (error) {
          // Clear initPromise on failure to allow retry
          this.initPromise = null;
          this.initialized = false;

          if (error instanceof InitializationError ||
              error instanceof StorageError ||
              error instanceof EmbeddingError ||
              error instanceof TimeoutError) {
            throw error;
          }

          const message = error instanceof Error ? error.message : String(error);
          console.error('Mesh initialization failed:', message, error);
          throw new InitializationError(
            `Mesh initialization failed: ${message}`,
            { originalError: error, config: this.config }
          );
        }
      },
      { kind: SpanKind.INTERNAL }
    );

    return this.initPromise;
  }

  /**
   * Start background materialized view refresh
   * Prevents blocking queries by refreshing views periodically
   * @private
   */
  private startViewRefresh(): void {
    if (!this.viewRefreshConfig.enabled) {
      console.log('Background view refresh disabled');
      return;
    }

    console.log(`Starting background view refresh (${this.viewRefreshConfig.intervalMs}ms interval)`);

    this.viewRefreshInterval = setInterval(async () => {
      for (const viewName of this.viewRefreshConfig.views) {
        try {
          await withTimeout(
            this.storage.exec(`REFRESH MATERIALIZED VIEW ${viewName}`),
            8000,
            `refresh ${viewName}`
          );
        } catch (error) {
          this.viewRefreshConfig.onError(
            error instanceof Error ? error : new Error(String(error)),
            viewName
          );
        }
      }
    }, this.viewRefreshConfig.intervalMs);
  }

  /**
   * Stop background materialized view refresh
   * @private
   */
  private stopViewRefresh(): void {
    if (this.viewRefreshInterval) {
      clearInterval(this.viewRefreshInterval);
      this.viewRefreshInterval = null;
      console.log('Background view refresh stopped');
    }
  }

  async emit(event: Partial<Event> & { type: Event['type']; payload: any }): Promise<string> {
    this.assertInitialized();

    return withSpan(
      SPAN_NAMES.MESH_EMIT,
      async (span) => {
        return withErrorContext(async () => {
          // Validate event type
          if (!event.type) {
            throw new ValidationError('Event type is required', { event });
          }

          // Validate payload
          if (event.payload === null || event.payload === undefined) {
            throw new ValidationError('Event payload is required', { event });
          }

          // Get trace context and inject into event metadata
          const traceContext = getTraceContext();
          const metadata = event.metadata || {};
          if (traceContext) {
            metadata['trace.id'] = traceContext.traceId;
            metadata['span.id'] = traceContext.spanId;
          }

          // Set span attributes
          span.setAttributes({
            [SEMANTIC_ATTRIBUTES.EVENT_TYPE]: event.type,
            [SEMANTIC_ATTRIBUTES.EVENT_PAYLOAD_SIZE]: JSON.stringify(event.payload).length,
            [SEMANTIC_ATTRIBUTES.EVENT_PARENT_ID]: event.parent_id || '',
            [SEMANTIC_ATTRIBUTES.EVENT_PATH]: event.path || '',
          });

          // Generate embedding if payload has text content
          let embedding: number[] | undefined;
          try {
            const textContent = event.payload.description || event.payload.query || JSON.stringify(event.payload);
            if (textContent) {
              embedding = await withTimeout(
                this.embeddings.embed(textContent),
                10000,
                'embedding generation'
              );
              span.setAttribute(SEMANTIC_ATTRIBUTES.EVENT_HAS_EMBEDDING, true);
            } else {
              span.setAttribute(SEMANTIC_ATTRIBUTES.EVENT_HAS_EMBEDDING, false);
            }
          } catch (error) {
            if (error instanceof TimeoutError) {
              throw error;
            }
            throw new EmbeddingError(
              'Failed to generate embedding for event',
              { originalError: error, eventType: event.type }
            );
          }

          // Insert event with timeout
          try {
            const result = await withTimeout(
              this.storage.query(
                `
                INSERT INTO events (type, room_id, embedding, path, parent_id, payload, metadata, confidence)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                RETURNING id
                `,
                [
                  event.type,
                  this.roomId,
                  embedding ? JSON.stringify(embedding) : null,
                  event.path || null,
                  event.parent_id || null,
                  JSON.stringify(event.payload),
                  metadata,
                  event.confidence || null,
                ]
              ),
              5000,
              'event insertion'
            );

            if (!result.rows || result.rows.length === 0) {
              throw new StorageError('Event insertion returned no ID', { event });
            }

            const eventId = (result.rows[0] as any).id;
            span.setAttribute(SEMANTIC_ATTRIBUTES.EVENT_ID, eventId);

            // Track metrics
            if (this.metrics.isEnabled()) {
              this.metrics.eventsTotal.inc({ room_id: this.roomId, event_type: event.type });
              if (event.type === 'task_pending') {
                this.metrics.tasksEmitted.inc({
                  room_id: this.roomId,
                  priority: String(event.payload?.priority || 'none')
                });
              }
            }

            return eventId;
          } catch (error) {
            if (error instanceof TimeoutError || error instanceof StorageError) {
              throw error;
            }
            throw new StorageError(
              'Failed to insert event into storage',
              { originalError: error, eventType: event.type }
            );
          }
        }, 'Event emission', StorageError);
      },
      { kind: SpanKind.INTERNAL }
    );
  }

  async query(sql: string, params: any[] = []): Promise<any> {
    return withSpan(
      SPAN_NAMES.MESH_QUERY,
      async (span) => {
        return withErrorContext(async () => {
          if (!sql || typeof sql !== 'string') {
            throw new ValidationError('SQL query must be a non-empty string', { sql });
          }

          span.setAttributes({
            [SEMANTIC_ATTRIBUTES.QUERY_PARAMS_COUNT]: params.length,
          });

          const startTime = Date.now();
          const result = await withTimeout(
            this.storage.query(sql, params),
            15000,
            'database query'
          );
          const duration = Date.now() - startTime;

          span.setAttributes({
            [SEMANTIC_ATTRIBUTES.QUERY_RESULT_COUNT]: result.rows?.length || 0,
            [SEMANTIC_ATTRIBUTES.QUERY_DURATION_MS]: duration,
          });

          // Track metrics
          if (this.metrics.isEnabled()) {
            this.metrics.queryDuration.observe({ query_type: 'generic' }, duration / 1000);
          }

          return result;
        }, 'Query execution', StorageError);
      },
      { kind: SpanKind.CLIENT }
    );
  }

  /**
   * Execute a function within a database transaction
   * @param fn - Function to execute within transaction
   * @returns Result of the function
   */
  async transaction<T>(fn: (tx: import('../storage/types.js').Transaction) => Promise<T>): Promise<T> {
    this.assertInitialized();
    return withSpan(
      SPAN_NAMES.MESH_TRANSACTION,
      async (span) => {
        return withErrorContext(async () => {
          const result = await withTimeout(
            this.storage.transaction(fn),
            30000,
            'database transaction'
          );
          span.setAttribute(SEMANTIC_ATTRIBUTES.TRANSACTION_SUCCESS, true);
          return result;
        }, 'Transaction execution', StorageError);
      },
      { kind: SpanKind.INTERNAL }
    );
  }

  async getSystemState(): Promise<SystemState> {
    return withSpan(
      SPAN_NAMES.MESH_GET_SYSTEM_STATE,
      async (span) => {
        return withErrorContext(async () => {
          try {
            // Note: View is refreshed in background by startViewRefresh()
            // No blocking refresh needed - queries are now fast (5ms vs 10s)

            const result = await withTimeout(
              this.storage.query('SELECT * FROM system_state LIMIT 1'),
              5000,
              'system state query'
            );

            // Get embedding model info
            let embeddingModelInfo;
            if (this.embeddings.getModelInfo) {
              const modelInfo = this.embeddings.getModelInfo();
              embeddingModelInfo = {
                type: modelInfo.modelType,
                name: modelInfo.modelName,
                dimensions: modelInfo.dimensions,
                parameters: modelInfo.parameters,
                using_transformers: modelInfo.usingTransformers,
                using_fallback: modelInfo.usingFallback,
                fallback_reason: modelInfo.fallbackReason,
              };
            }

            if (result.rows.length === 0) {
              return {
                unclaimed_tasks: 0,
                in_progress_tasks: 0,
                completed_tasks: 0,
                failed_tasks: 0,
                active_agents: 0,
                avg_completion_time: 0,
                updated_at: new Date(),
                embedding_model: embeddingModelInfo,
              };
            }

            const state = {
              ...(result.rows[0] as SystemState),
              embedding_model: embeddingModelInfo,
            };
            span.setAttributes({
              [SEMANTIC_ATTRIBUTES.SYSTEM_UNCLAIMED_TASKS]: state.unclaimed_tasks,
              [SEMANTIC_ATTRIBUTES.SYSTEM_ACTIVE_AGENTS]: state.active_agents,
            });

            // Update gauges
            if (this.metrics.isEnabled()) {
              this.metrics.activeAgents.set({ room_id: this.roomId }, state.active_agents);
              this.metrics.unclaimedTasks.set({ room_id: this.roomId }, state.unclaimed_tasks);
              this.metrics.inProgressTasks.set({ room_id: this.roomId }, state.in_progress_tasks);
            }

            return state;
          } catch (error) {
            if (error instanceof TimeoutError) {
              throw error;
            }
            throw new StorageError(
              'Failed to retrieve system state',
              { originalError: error }
            );
          }
        }, 'Get system state', StorageError);
      },
      { kind: SpanKind.INTERNAL }
    );
  }

  async getSystemPotential(): Promise<SystemPotential> {
    return withSpan(
      SPAN_NAMES.MESH_GET_SYSTEM_POTENTIAL,
      async (span) => {
        return withErrorContext(async () => {
          try {
            // Note: View is refreshed in background by startViewRefresh()
            // No blocking refresh needed - queries are now fast (5ms vs 10s)

            const result = await withTimeout(
              this.storage.query('SELECT * FROM system_potential LIMIT 1'),
              5000,
              'system potential query'
            );

            if (result.rows.length === 0) {
              return {
                unclaimed_tasks: 0,
                stale_tasks: 0,
                age_pressure: 0,
                health_score: 1.0,
                updated_at: new Date(),
              };
            }

            const potential = result.rows[0] as SystemPotential;
            span.setAttribute(SEMANTIC_ATTRIBUTES.SYSTEM_HEALTH_SCORE, potential.health_score);

            return potential;
          } catch (error) {
            if (error instanceof TimeoutError) {
              throw error;
            }
            throw new StorageError(
              'Failed to retrieve system potential',
              { originalError: error }
            );
          }
        }, 'Get system potential', StorageError);
      },
      { kind: SpanKind.INTERNAL }
    );
  }

  subscribe(_channel: string, _callback: (payload: string) => void): void {
    // PGlite doesn't have built-in LISTEN/NOTIFY, use live queries instead
    console.log(`Note: PGlite doesn't support LISTEN/NOTIFY. Use liveQuery() for reactive updates.`);
  }

  async liveQuery<T = any>(sql: string, params: any[] = []): Promise<any> {
    return withErrorContext(async () => {
      if (!sql || typeof sql !== 'string') {
        throw new ValidationError('SQL query must be a non-empty string', { sql });
      }

      if (!this.storage.liveQuery) {
        throw new StorageError(
          'Live queries not supported by storage backend',
          { backendType: this.storage.constructor.name }
        );
      }

      return await this.storage.liveQuery<T>(sql, params);
    }, 'Live query creation', StorageError);
  }

  async close(): Promise<void> {
    return withErrorContext(async () => {
      // Stop background refresh
      this.stopViewRefresh();

      await withTimeout(
        this.storage.close(),
        5000,
        'storage close'
      );
    }, 'Mesh close', StorageError);
  }

  getStorage(): StorageBackend {
    return this.storage;
  }

  getEmbeddings(): EmbeddingProvider {
    return this.embeddings;
  }

  getRoomId(): string {
    return this.roomId;
  }

  /**
   * Get Prometheus metrics instance for custom tracking
   */
  getMetrics(): MeshMetrics {
    return this.metrics;
  }

  /**
   * Generate embedding for text (for MCP and external use)
   */
  async getEmbedding(text: string): Promise<number[]> {
    return withSpan(
      'mesh.getEmbedding',
      async (span) => {
        return withErrorContext(async () => {
          if (!text || typeof text !== 'string') {
            throw new ValidationError('Text must be a non-empty string', { text });
          }

          span.setAttributes({
            [SEMANTIC_ATTRIBUTES.EVENT_PAYLOAD_SIZE]: text.length,
          });

          try {
            const embedding = await withTimeout(
              this.embeddings.embed(text),
              10000,
              'embedding generation'
            );
            return embedding;
          } catch (error) {
            if (error instanceof TimeoutError) {
              throw error;
            }
            throw new EmbeddingError(
              'Failed to generate embedding',
              { originalError: error, text: text.substring(0, 100) }
            );
          }
        }, 'Embedding generation', EmbeddingError);
      },
      { kind: SpanKind.INTERNAL }
    );
  }

  /**
   * Execute raw SQL (for MCP and admin operations)
   */
  async exec(sql: string): Promise<void> {
    return withSpan(
      'mesh.exec',
      async (_span) => {
        return withErrorContext(async () => {
          if (!sql || typeof sql !== 'string') {
            throw new ValidationError('SQL must be a non-empty string', { sql });
          }

          try {
            await withTimeout(
              this.storage.exec(sql),
              15000,
              'SQL execution'
            );
          } catch (error) {
            if (error instanceof TimeoutError) {
              throw error;
            }
            throw new StorageError(
              'Failed to execute SQL',
              { originalError: error, sql: sql.substring(0, 100) }
            );
          }
        }, 'SQL execution', StorageError);
      },
      { kind: SpanKind.CLIENT }
    );
  }
}
