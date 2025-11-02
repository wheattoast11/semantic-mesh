// Agent class - reactive agent with semantic subscriptions
import { v4 as uuidv4 } from 'uuid';
import { Mesh } from './mesh.js';
import type {
  Task,
  SemanticPattern,
  AgentContext,
  Event,
  ApprovalRequest,
  ApprovalDecision,
  ApprovalSensitivity,
} from './types.js';
import {
  AgentError,
  TaskClaimError,
  ValidationError,
  StorageError,
  EmbeddingError,
  TimeoutError,
  isValidUUID,
  withTimeout,
  withErrorContext,
} from './errors.js';
import { ApprovalManager } from '../coordination/approval-manager.js';
import type { ApprovalRequestOptions } from '../coordination/approval-manager.js';

export class Agent {
  private mesh: Mesh;
  public id: string;
  private capabilities: string[];
  private capabilityEmbedding: number[] | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private approvalManager: ApprovalManager;

  constructor(mesh: Mesh, capabilities: string[], id?: string) {
    if (!mesh) {
      throw new ValidationError('Mesh instance is required', { mesh });
    }

    if (!capabilities || !Array.isArray(capabilities) || capabilities.length === 0) {
      throw new ValidationError(
        'Capabilities must be a non-empty array of strings',
        { capabilities }
      );
    }

    if (id && !isValidUUID(id)) {
      throw new ValidationError(
        'Agent ID must be a valid UUID v4',
        { providedId: id }
      );
    }

    this.mesh = mesh;
    this.id = id || uuidv4();
    this.capabilities = capabilities;
    this.approvalManager = new ApprovalManager(mesh);
  }

  async register(): Promise<void> {
    return withErrorContext(async () => {
      try {
        // Generate capability embedding with timeout
        this.capabilityEmbedding = await withTimeout(
          this.mesh.getEmbeddings().embed(this.capabilities.join(', ')),
          10000,
          'capability embedding generation'
        );
      } catch (error) {
        if (error instanceof TimeoutError) {
          throw error;
        }
        throw new EmbeddingError(
          'Failed to generate capability embeddings',
          { originalError: error, capabilities: this.capabilities }
        );
      }

      try {
        // Insert agent into database with timeout
        await withTimeout(
          this.mesh.query(
            `
            INSERT INTO agents (id, room_id, capabilities, capabilities_description, status)
            VALUES ($1, $2, $3, $4, 'idle')
            ON CONFLICT (id) DO UPDATE
            SET capabilities = $3, capabilities_description = $4, last_heartbeat = NOW()
            `,
            [this.id, this.mesh.getRoomId(), JSON.stringify(this.capabilityEmbedding), this.capabilities.join(', ')]
          ),
          5000,
          'agent registration'
        );
      } catch (error) {
        if (error instanceof TimeoutError) {
          throw error;
        }
        throw new StorageError(
          'Failed to register agent in database',
          { originalError: error, agentId: this.id }
        );
      }

      try {
        // Emit registration event
        await this.mesh.emit({
          type: 'agent_registered',
          payload: {
            agent_id: this.id,
            capabilities: this.capabilities,
          },
        });
      } catch (error) {
        console.error(`Failed to emit registration event for agent ${this.id}:`, error);
        // Non-fatal: registration succeeded, event emission failed
      }

      console.log(`Agent ${this.id} registered with capabilities: ${this.capabilities.join(', ')}`);

      // Track metrics
      const metrics = this.mesh.getMetrics();
      if (metrics.isEnabled()) {
        metrics.agentsRegistered.inc({ room_id: this.mesh.getRoomId() });
      }
    }, 'Agent registration', AgentError);
  }

  async subscribe(pattern: SemanticPattern): Promise<AsyncIterableIterator<Task>> {
    if (!this.capabilityEmbedding) {
      throw new AgentError(
        'Agent not registered. Call register() first.',
        { agentId: this.id }
      );
    }

    return withErrorContext(async () => {

    const storage = this.mesh.getStorage();
    const roomId = this.mesh.getRoomId();

    // Build query based on pattern with parameterized queries
    // CRITICAL: Add room_id filter for multi-tenant isolation
    let whereConditions = [`type = 'task_pending'`, `claimed_by IS NULL`, `room_id = $1`];
    const params: any[] = [roomId];
    let paramIndex = 2;

    // Semantic matching with validation
    // Support both pattern.semantic.threshold and pattern.semanticThreshold shorthand
    const semanticThreshold = pattern.semantic?.threshold ?? pattern.semanticThreshold;
    if (pattern.semantic || pattern.semanticThreshold !== undefined) {
      const embedding = pattern.semantic?.embedding || this.capabilityEmbedding;
      const threshold = semanticThreshold;

      if (!embedding) {
        throw new Error('Semantic matching requires embedding or registered agent capabilities');
      }

      // Validate embedding is an array of numbers
      if (!Array.isArray(embedding) || !embedding.every((val) => typeof val === 'number' && isFinite(val))) {
        throw new Error('Invalid embedding: must be an array of finite numbers');
      }

      // Validate threshold is a finite number
      if (typeof threshold !== 'number' || !isFinite(threshold) || threshold < 0) {
        throw new Error('Invalid threshold: must be a finite non-negative number');
      }

      whereConditions.push(`embedding <-> $${paramIndex}::vector < $${paramIndex + 1}`);
      params.push(JSON.stringify(embedding), threshold);
      paramIndex += 2;
    }

    // Structural matching (ltree) with regex validation
    if (pattern.structural) {
      // Validate pattern.structural is a valid regex
      try {
        new RegExp(pattern.structural);
      } catch (e) {
        throw new Error(`Invalid structural pattern: not a valid regular expression - ${(e as Error).message}`);
      }

      // Validate it doesn't contain SQL injection attempts
      if (typeof pattern.structural !== 'string' || pattern.structural.includes('\x00')) {
        throw new Error('Invalid structural pattern: must be a valid string without null bytes');
      }

      whereConditions.push(`path ~ $${paramIndex}`);
      params.push(pattern.structural);
      paramIndex++;
    }

    // Temporal conditions - validate if provided
    if (pattern.temporal) {
      // Temporal conditions are SQL fragments, but they should not contain user input directly
      // We'll allow them but warn that they should be constructed safely by the caller
      // Since this is internal API, we validate basic structure
      if (typeof pattern.temporal !== 'string' || pattern.temporal.includes('\x00') || pattern.temporal.includes(';')) {
        throw new Error('Invalid temporal pattern: must be a valid SQL condition without semicolons or null bytes');
      }
      whereConditions.push(pattern.temporal);
    }

    // Type filtering with validation against EventType enum
    if (pattern.types && pattern.types.length > 0) {
      // Validate all types are from the allowed EventType enum
      const allowedTypes = [
        'task_pending',
        'task_claimed',
        'task_completed',
        'task_failed',
        'llm_request',
        'llm_response',
        'agent_registered',
        'agent_heartbeat',
        'agent_destroyed',
        'session_ended',
        'decomposition',
        'convergence_alert',
      ];

      const invalidTypes = pattern.types.filter((t) => !allowedTypes.includes(t));
      if (invalidTypes.length > 0) {
        throw new Error(`Invalid event types: ${invalidTypes.join(', ')}. Must be one of: ${allowedTypes.join(', ')}`);
      }

      // Use parameterized array instead of string interpolation
      whereConditions.push(`type = ANY($${paramIndex}::text[])`);
      params.push(pattern.types);
      paramIndex++;
    }

    const query = `
      SELECT * FROM events
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY created_at ASC
    `;

    console.log(`Agent ${this.id} subscribing with query:`, query, 'params:', params);

    // Queue to buffer tasks from live query
    const taskQueue: Task[] = [];
    let resolveNext: ((value: IteratorResult<Task>) => void) | null = null;
    let done = false;

    // Create live query and subscribe to updates
    const liveQuery = await storage.liveQuery<Task>(query, params);
    
    // Initial results
    if (liveQuery.initialResults.rows.length > 0) {
      taskQueue.push(...liveQuery.initialResults.rows);
    }

    // Subscribe to updates with error handling
    liveQuery.subscribe((results) => {
      try {
        if (results.rows.length > 0) {
          taskQueue.push(...results.rows);
          // If waiting, resolve immediately
          if (resolveNext) {
            const task = taskQueue.shift();
            if (task) {
              resolveNext({ done: false, value: task });
              resolveNext = null;
            }
          }
        }
      } catch (error) {
        console.error(`Error in subscription callback for agent ${this.id}:`, error);
        // Log but don't throw - prevents breaking subscription
      }
    });

    // Return async iterator with unsubscribe method
    const iterator = {
      [Symbol.asyncIterator](): AsyncIterableIterator<Task> {
        return this as AsyncIterableIterator<Task>;
      },
      async next(): Promise<IteratorResult<Task>> {
        if (done) {
          return { done: true, value: undefined };
        }

        // If task available, return immediately
        if (taskQueue.length > 0) {
          const task = taskQueue.shift()!;
          return { done: false, value: task };
        }

        // Otherwise, wait for next update
        return new Promise((resolve) => {
          resolveNext = resolve;
        });
      },
      async return(): Promise<IteratorResult<Task>> {
        done = true;
        await liveQuery.unsubscribe();
        return { done: true, value: undefined };
      },
      async throw(e: any): Promise<IteratorResult<Task>> {
        done = true;
        await liveQuery.unsubscribe();
        throw e;
      },
      async unsubscribe(): Promise<void> {
        done = true;
        await liveQuery.unsubscribe();
      },
    };

    return iterator as AsyncIterableIterator<Task> & { unsubscribe(): Promise<void> };
    }, 'Task subscription', AgentError);
  }

  async claim(taskId: string): Promise<Task> {
    return withErrorContext(async () => {
      // Validate taskId is a valid UUID
      if (!taskId || !isValidUUID(taskId)) {
        throw new ValidationError(
          'Task ID must be a valid UUID v4',
          { providedTaskId: taskId, agentId: this.id }
        );
      }

      const storage = this.mesh.getStorage();

      // Use transaction to ensure atomic claim + status update
      try {
        const task = await withTimeout(
          storage.transaction(async (tx) => {
            // Atomic claim using UPDATE with WHERE claimed_by IS NULL
            // CRITICAL: Include room_id check for multi-tenant isolation
            const result = await tx.query<Task>(
              `
              UPDATE events
              SET claimed_by = $1, claimed_at = NOW(), type = 'task_claimed'
              WHERE id = $2 AND claimed_by IS NULL AND type = 'task_pending' AND room_id = $3
              RETURNING *
              `,
              [this.id, taskId, this.mesh.getRoomId()]
            );

            if (result.rows.length === 0) {
              throw new TaskClaimError(
                'Task already claimed or not found',
                { taskId, agentId: this.id }
              );
            }

            // Update agent status in same transaction
            await tx.query(
              `UPDATE agents SET status = 'busy' WHERE id = $1`,
              [this.id]
            );

            return result.rows[0];
          }),
          5000,
          'task claim transaction'
        );

        console.log(`Agent ${this.id} claimed task ${taskId}`);

        // Track metrics
        const metrics = this.mesh.getMetrics();
        if (metrics.isEnabled()) {
          metrics.tasksClaimed.inc({ room_id: this.mesh.getRoomId(), agent_id: this.id });
        }

        return task;
      } catch (error) {
        if (error instanceof TimeoutError || error instanceof TaskClaimError) {
          throw error;
        }
        throw new StorageError(
          'Failed to execute task claim transaction',
          { originalError: error, taskId, agentId: this.id }
        );
      }
    }, 'Task claim', TaskClaimError);
  }

  async complete(taskId: string, result: any): Promise<void> {
    return withErrorContext(async () => {
      // Validate taskId
      if (!taskId || !isValidUUID(taskId)) {
        throw new ValidationError(
          'Task ID must be a valid UUID v4',
          { providedTaskId: taskId, agentId: this.id }
        );
      }

      // Emit completion event
      await this.mesh.emit({
        type: 'task_completed',
        parent_id: taskId,
        payload: {
          result,
          agent_id: this.id,
          completed_at: new Date().toISOString(),
        },
      });

      // Update agent status back to idle
      try {
        await withTimeout(
          this.mesh.query(
            `UPDATE agents SET status = 'idle' WHERE id = $1`,
            [this.id]
          ),
          3000,
          'agent status update to idle'
        );
      } catch (error) {
        console.error(`Failed to update agent status to idle after completing task ${taskId}:`, error);
        // Non-fatal: completion event was emitted successfully
      }

      console.log(`Agent ${this.id} completed task ${taskId}`);

      // Track metrics
      const metrics = this.mesh.getMetrics();
      if (metrics.isEnabled()) {
        metrics.tasksCompleted.inc({ room_id: this.mesh.getRoomId(), agent_id: this.id });

        // Track duration if we can get the task
        try {
          const taskResult = await this.mesh.query(
            'SELECT claimed_at FROM events WHERE id = $1',
            [taskId]
          );
          if (taskResult.rows.length > 0) {
            const task = taskResult.rows[0] as any;
            if (task.claimed_at) {
              const duration = (Date.now() - new Date(task.claimed_at).getTime()) / 1000;
              metrics.taskDuration.observe({ room_id: this.mesh.getRoomId(), agent_id: this.id }, duration);
              metrics.taskCompletionTime.observe({ room_id: this.mesh.getRoomId() }, duration);
            }
          }
        } catch (error) {
          // Non-fatal: metrics tracking failed
          console.error('Failed to track task duration metrics:', error);
        }
      }
    }, 'Task completion', AgentError);
  }

  async fail(taskId: string, error: any): Promise<void> {
    return withErrorContext(async () => {
      // Validate taskId
      if (!taskId || !isValidUUID(taskId)) {
        throw new ValidationError(
          'Task ID must be a valid UUID v4',
          { providedTaskId: taskId, agentId: this.id }
        );
      }

      // Emit failure event
      await this.mesh.emit({
        type: 'task_failed',
        parent_id: taskId,
        payload: {
          error: error.message || String(error),
          agent_id: this.id,
          failed_at: new Date().toISOString(),
        },
      });

      // Update agent status back to idle
      try {
        await withTimeout(
          this.mesh.query(
            `UPDATE agents SET status = 'idle' WHERE id = $1`,
            [this.id]
          ),
          3000,
          'agent status update to idle'
        );
      } catch (statusError) {
        console.error(`Failed to update agent status to idle after failing task ${taskId}:`, statusError);
        // Non-fatal: failure event was emitted successfully
      }

      console.log(`Agent ${this.id} failed task ${taskId}:`, error);

      // Track metrics
      const metrics = this.mesh.getMetrics();
      if (metrics.isEnabled()) {
        const errorType = error?.name || 'UnknownError';
        metrics.tasksFailed.inc({
          room_id: this.mesh.getRoomId(),
          agent_id: this.id,
          error_type: errorType
        });
      }
    }, 'Task failure reporting', AgentError);
  }

  async buildContext(task: Task): Promise<AgentContext> {
    return withErrorContext(async () => {
      // Validate task
      if (!task || typeof task !== 'object') {
        throw new ValidationError('Task must be a valid object', { task });
      }

      // Get relevant history via vector similarity
      // CRITICAL: Filter by room_id for multi-tenant isolation
      let relevant;
      try {
        if (task.embedding) {
          relevant = await withTimeout(
            this.mesh.query(
              `
              SELECT * FROM events
              WHERE type = 'task_completed'
              AND room_id = $2
              AND embedding <-> $1::vector < 0.15
              ORDER BY embedding <-> $1::vector
              LIMIT 5
              `,
              [JSON.stringify(task.embedding), this.mesh.getRoomId()]
            ),
            5000,
            'context history query'
          );
        } else {
          relevant = { rows: [] };
        }
      } catch (error) {
        console.error('Failed to retrieve relevant history:', error);
        // Non-fatal: continue with empty history
        relevant = { rows: [] };
      }

      // Get system state
      let systemState;
      try {
        systemState = await this.mesh.getSystemState();
      } catch (error) {
        console.error('Failed to retrieve system state:', error);
        // Non-fatal: use default state
        systemState = {
          unclaimed_tasks: 0,
          in_progress_tasks: 0,
          completed_tasks: 0,
          failed_tasks: 0,
          active_agents: 0,
          avg_completion_time: 0,
          updated_at: new Date(),
        };
      }

      return {
        agent_id: this.id,
        timestamp: new Date(),
        capabilities: this.capabilityEmbedding || [],
        capabilities_description: this.capabilities.join(', '),
        task,
        relevant_history: relevant.rows as Event[],
        system_state: systemState,
      };
    }, 'Context building', AgentError);
  }

  startHeartbeat(intervalMs: number = 30000): void {
    // Validate interval
    if (typeof intervalMs !== 'number' || intervalMs < 1000 || intervalMs > 300000) {
      throw new ValidationError(
        'Heartbeat interval must be between 1000ms and 300000ms',
        { providedInterval: intervalMs }
      );
    }

    this.heartbeatInterval = setInterval(async () => {
      try {
        await withTimeout(
          this.mesh.query(
            `UPDATE agents SET last_heartbeat = NOW() WHERE id = $1`,
            [this.id]
          ),
          3000,
          'heartbeat update'
        );

        await this.mesh.emit({
          type: 'agent_heartbeat',
          payload: {
            agent_id: this.id,
            timestamp: new Date().toISOString(),
          },
        });
      } catch (error) {
        console.error(`Heartbeat failed for agent ${this.id}:`, error);
        // Non-fatal: continue heartbeat attempts
      }
    }, intervalMs);

    console.log(`Agent ${this.id} heartbeat started (${intervalMs}ms interval)`);
  }

  stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
      console.log(`Agent ${this.id} heartbeat stopped`);
    }
  }

  async updateCapabilities(newCapabilities: string[]): Promise<void> {
    return withErrorContext(async () => {
      // Validate capabilities
      if (!newCapabilities || !Array.isArray(newCapabilities) || newCapabilities.length === 0) {
        throw new ValidationError(
          'Capabilities must be a non-empty array of strings',
          { providedCapabilities: newCapabilities }
        );
      }

      this.capabilities = newCapabilities;

      try {
        this.capabilityEmbedding = await withTimeout(
          this.mesh.getEmbeddings().embed(newCapabilities.join(', ')),
          10000,
          'capability embedding generation'
        );
      } catch (error) {
        if (error instanceof TimeoutError) {
          throw error;
        }
        throw new EmbeddingError(
          'Failed to generate embeddings for new capabilities',
          { originalError: error, capabilities: newCapabilities }
        );
      }

      try {
        await withTimeout(
          this.mesh.query(
            `
            UPDATE agents
            SET capabilities = $1, capabilities_description = $2
            WHERE id = $3 AND room_id = $4
            `,
            [JSON.stringify(this.capabilityEmbedding), newCapabilities.join(', '), this.id, this.mesh.getRoomId()]
          ),
          5000,
          'capabilities update'
        );
      } catch (error) {
        if (error instanceof TimeoutError) {
          throw error;
        }
        throw new StorageError(
          'Failed to update capabilities in database',
          { originalError: error, agentId: this.id }
        );
      }

      console.log(`Agent ${this.id} capabilities updated`);
    }, 'Capability update', AgentError);
  }

  /**
   * Get the agent's capabilities
   */
  getCapabilities(): string[] {
    return [...this.capabilities];
  }

  /**
   * Request approval for a sensitive operation
   * @param task - The task requiring approval
   * @param options - Approval request options
   * @returns Approval request with pending status
   */
  async requestApproval(
    task: Task,
    options: ApprovalRequestOptions
  ): Promise<ApprovalRequest> {
    return withErrorContext(async () => {
      if (!task || !task.id) {
        throw new ValidationError('Valid task is required for approval request', { task });
      }

      const taskContext = {
        task_id: task.id,
        task_type: task.type,
        description: task.payload?.description,
        priority: task.payload?.priority,
        created_at: task.created_at,
        ...options.taskContext,
      };

      return this.approvalManager.requestApproval(task.id, this.id, {
        ...options,
        taskContext,
      });
    }, 'Approval request', AgentError);
  }

  /**
   * Wait for approval decision (blocking)
   * @param approvalId - The approval request ID
   * @param timeoutMs - Optional timeout in milliseconds (default: 5 minutes)
   * @returns Approval decision
   */
  async waitForApproval(approvalId: string, timeoutMs?: number): Promise<ApprovalDecision> {
    return withErrorContext(async () => {
      if (!isValidUUID(approvalId)) {
        throw new ValidationError('Approval ID must be a valid UUID', { approvalId });
      }

      return this.approvalManager.waitForApproval(approvalId, timeoutMs);
    }, 'Approval wait', AgentError);
  }

  /**
   * Request approval and wait for decision (convenience method)
   * @param task - The task requiring approval
   * @param options - Approval request options
   * @returns Approval decision
   */
  async requireApproval(
    task: Task,
    options: ApprovalRequestOptions
  ): Promise<ApprovalDecision> {
    return withErrorContext(async () => {
      const request = await this.requestApproval(task, options);
      const timeoutMs = request.policy.timeoutMs || 300000;
      return this.waitForApproval(request.id, timeoutMs + 5000); // Add buffer to wait
    }, 'Approval requirement', AgentError);
  }

  /**
   * Check if task requires approval based on metadata
   * @param task - The task to check
   * @returns True if task requires approval
   */
  requiresApproval(task: Task): boolean {
    return (
      task.payload?.requiresApproval === true ||
      task.metadata?.requires_approval === 'true' ||
      task.metadata?.approval_required === 'true'
    );
  }

  /**
   * Get approval sensitivity from task metadata
   * @param task - The task to check
   * @returns Approval sensitivity level
   */
  getApprovalSensitivity(task: Task): ApprovalSensitivity {
    const sensitivity = task.payload?.sensitivity || task.metadata?.sensitivity || 'medium';
    if (['low', 'medium', 'high', 'critical'].includes(sensitivity)) {
      return sensitivity as ApprovalSensitivity;
    }
    return 'medium';
  }

  /**
   * Execute task with optional approval check
   * @param task - The task to execute
   * @param executor - Function to execute the task
   * @param approvalOptions - Optional approval options (if not specified, uses task metadata)
   * @returns Task execution result
   */
  async executeWithApproval<T>(
    task: Task,
    executor: (task: Task) => Promise<T>,
    approvalOptions?: ApprovalRequestOptions
  ): Promise<T> {
    return withErrorContext(async () => {
      // Check if approval required
      if (this.requiresApproval(task)) {
        const options: ApprovalRequestOptions = approvalOptions || {
          reason: task.payload?.approvalReason || 'Task requires approval',
          sensitivity: this.getApprovalSensitivity(task),
          taskContext: {
            description: task.payload?.description,
            priority: task.payload?.priority,
          },
        };

        const decision = await this.requireApproval(task, options);

        if (!decision.approved) {
          throw new AgentError('Task approval denied', {
            taskId: task.id,
            agentId: this.id,
            decision,
          });
        }

        console.log(`Task ${task.id} approved by ${decision.approverId}, executing...`);
      }

      // Execute task
      return executor(task);
    }, 'Task execution with approval', AgentError);
  }

  /**
   * Unregister agent from the mesh
   * Removes agent from database, stops heartbeat, and emits agent_destroyed event
   */
  async unregister(): Promise<void> {
    return withErrorContext(async () => {
      this.stopHeartbeat();

      try {
        await this.mesh.query(
          `DELETE FROM agents WHERE id = $1`,
          [this.id]
        );
      } catch (error) {
        throw new StorageError(
          'Failed to unregister agent from database',
          { originalError: error, agentId: this.id }
        );
      }

      try {
        await this.mesh.emit({
          type: 'agent_destroyed',
          payload: {
            agent_id: this.id,
            timestamp: new Date().toISOString(),
          },
        });
      } catch (error) {
        console.error(`Failed to emit agent_destroyed event for agent ${this.id}:`, error);
        // Non-fatal: unregistration succeeded, event emission failed
      }

      // Clear capability embedding
      this.capabilityEmbedding = null;

      console.log(`Agent ${this.id} unregistered`);
    }, 'Agent unregistration', AgentError);
  }

  /**
   * Clean up all agent resources including heartbeat timer and subscriptions
   */
  async destroy(): Promise<void> {
    this.stopHeartbeat();

    await this.mesh.query(
      `UPDATE agents SET status = 'offline' WHERE id = $1`,
      [this.id]
    );

    await this.mesh.emit({
      type: 'agent_destroyed',
      payload: {
        agent_id: this.id,
        timestamp: new Date().toISOString(),
      },
    });

    // Shutdown approval manager
    await this.approvalManager.shutdown();

    console.log(`Agent ${this.id} destroyed and cleaned up`);
  }
}
