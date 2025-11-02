// MCP Tool Definitions - Schema validation and type-safe tool handlers
import type { Mesh } from '../core/mesh.js';
import { Agent } from '../core/agent.js';
import type { Event, SystemState, SystemPotential } from '../core/types.js';
import { z } from 'zod';

/**
 * MCP Tool Result Format
 * Conforms to MCP protocol spec: content array + optional structured content
 */
export interface MCPToolResult {
  content: Array<{
    type: 'text' | 'resource_link';
    text?: string;
    uri?: string;
    name?: string;
    mimeType?: string;
    description?: string;
  }>;
  structuredContent?: Record<string, unknown>;
}

/**
 * Tool Handler Function Type
 */
export type ToolHandler<T = Record<string, unknown>> = (
  params: T,
  context: ToolContext
) => Promise<MCPToolResult>;

/**
 * Tool Context - provides access to mesh and agent registry
 */
export interface ToolContext {
  mesh: Mesh;
  agentRegistry: Map<string, Agent>;
}

/**
 * Tool Definition Schema
 */
export interface ToolDefinition<T = Record<string, unknown>> {
  name: string;
  title: string;
  description: string;
  inputSchema: z.ZodSchema<T>;
  outputSchema?: z.ZodSchema<unknown>;
  handler: ToolHandler<T>;
}

// ============================================================================
// INPUT SCHEMAS
// ============================================================================

const EmitTaskInputSchema = z.object({
  type: z.string().describe('Event type (e.g., task_pending, query_request)'),
  data: z.record(z.unknown()).describe('Event payload as JSON object'),
  parent_id: z.string().uuid().optional().describe('Optional parent event ID for causal linking'),
  path: z.string().optional().describe('Ltree path for hierarchical decomposition (e.g., "1.2.3")'),
});

const QueryTasksInputSchema = z.object({
  type: z.string().optional().describe('Filter by event type'),
  semantic_query: z.string().optional().describe('Semantic search query (vector similarity)'),
  claimed_by: z.string().uuid().optional().describe('Filter by agent ID'),
  limit: z.number().int().positive().max(1000).default(100).describe('Maximum results to return'),
  offset: z.number().int().min(0).default(0).describe('Result offset for pagination'),
  min_similarity: z.number().min(0).max(1).default(0.15).describe('Minimum cosine similarity threshold'),
});

const GetSystemStateInputSchema = z.object({
  include_agents: z.boolean().default(true).describe('Include agent details'),
  include_workload: z.boolean().default(true).describe('Include workload statistics'),
  include_potential: z.boolean().default(false).describe('Include system potential analysis'),
});

const RegisterAgentInputSchema = z.object({
  capabilities: z.string().describe('Agent capabilities description'),
  metadata: z.record(z.unknown()).optional().describe('Optional agent metadata'),
});

const ClaimTaskInputSchema = z.object({
  task_id: z.string().uuid().describe('Event ID to claim'),
  agent_id: z.string().uuid().describe('Agent ID claiming the task'),
});

const CompleteTaskInputSchema = z.object({
  task_id: z.string().uuid().describe('Event ID to complete'),
  result: z.record(z.unknown()).describe('Task completion result'),
  agent_id: z.string().uuid().describe('Agent ID completing the task'),
});

const FailTaskInputSchema = z.object({
  task_id: z.string().uuid().describe('Event ID to mark as failed'),
  error: z.string().describe('Error description'),
  agent_id: z.string().uuid().describe('Agent ID reporting failure'),
  retryable: z.boolean().default(true).describe('Whether task can be retried'),
});

const BuildContextInputSchema = z.object({
  agent_id: z.string().uuid().describe('Agent ID to build context for'),
  task_id: z.string().uuid().optional().describe('Optional task to build context around'),
  max_events: z.number().int().positive().max(1000).default(50).describe('Maximum context events'),
});

// ============================================================================
// OUTPUT SCHEMAS
// ============================================================================

const EventOutputSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  data: z.record(z.unknown()),
  embedding: z.array(z.number()).optional(),
  parent_id: z.string().uuid().nullable(),
  path: z.string().nullable(),
  claimed_by: z.string().uuid().nullable(),
  claimed_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  created_at: z.string(),
});

const SystemStateOutputSchema = z.object({
  total_events: z.number(),
  pending_tasks: z.number(),
  active_agents: z.number(),
  claimed_tasks: z.number(),
  completed_tasks: z.number(),
  failed_tasks: z.number(),
  agents: z.array(z.object({
    id: z.string().uuid(),
    capabilities: z.string(),
    registered_at: z.string(),
    last_heartbeat: z.string().nullable(),
  })).optional(),
  workload: z.array(z.object({
    agent_id: z.string().uuid(),
    pending: z.number(),
    claimed: z.number(),
    completed: z.number(),
  })).optional(),
  potential: z.object({
    total_value: z.number(),
    convergence_rate: z.number(),
  }).optional(),
});

// ============================================================================
// TOOL HANDLERS
// ============================================================================

/**
 * mesh_emit_task - Submit task to mesh with automatic embedding
 */
export const emitTaskHandler: ToolHandler<z.infer<typeof EmitTaskInputSchema>> = async (
  params,
  context
) => {
  const eventId = await context.mesh.emit({
    type: params.type as any,
    payload: params.data,
    parent_id: params.parent_id,
    path: params.path,
  });

  return {
    content: [
      {
        type: 'text',
        text: `Task emitted: ${eventId}\nType: ${params.type}\nPath: ${params.path || 'root'}`,
      },
    ],
    structuredContent: {
      event_id: eventId,
      type: params.type,
      path: params.path,
      created_at: new Date().toISOString(),
    },
  };
};

/**
 * mesh_query_tasks - Query tasks by semantic/structural/temporal filters
 */
export const queryTasksHandler: ToolHandler<z.infer<typeof QueryTasksInputSchema>> = async (
  params,
  context
) => {
  let query = `
    SELECT id, type, data, parent_id, path, claimed_by, claimed_at, completed_at, created_at
    FROM events
    WHERE 1=1
  `;
  const queryParams: unknown[] = [];

  if (params.type) {
    queryParams.push(params.type);
    query += ` AND type = $${queryParams.length}`;
  }

  if (params.claimed_by) {
    queryParams.push(params.claimed_by);
    query += ` AND claimed_by = $${queryParams.length}`;
  }

  if (params.semantic_query) {
    const embedding = await context.mesh.getEmbedding(params.semantic_query);
    queryParams.push(JSON.stringify(embedding), params.min_similarity);
    query += ` AND embedding <-> $${queryParams.length - 1}::vector < $${queryParams.length}`;
  }

  query += ` ORDER BY created_at DESC LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}`;
  queryParams.push(params.limit, params.offset);

  const results = await context.mesh.query(query, queryParams);

  return {
    content: [
      {
        type: 'text',
        text: `Found ${results.rows.length} tasks:\n${results.rows
          .map((r: any) => `- ${r.id}: ${r.type} (${r.created_at})`)
          .join('\n')}`,
      },
    ],
    structuredContent: {
      total: results.rows.length,
      tasks: results.rows.map((r: any) => ({
        id: r.id,
        type: r.type,
        data: r.data,
        claimed_by: r.claimed_by,
        created_at: r.created_at,
      })),
    },
  };
};

/**
 * mesh_get_system_state - Get mesh status and health metrics
 */
export const getSystemStateHandler: ToolHandler<z.infer<typeof GetSystemStateInputSchema>> = async (
  params,
  context
) => {
  const state = await context.mesh.getSystemState();

  let agents = undefined;
  let workload = undefined;
  let potential = undefined;

  if (params.include_agents) {
    const agentResults = await context.mesh.query(
      `SELECT id, capabilities, registered_at, last_heartbeat FROM agents ORDER BY registered_at DESC`
    );
    agents = agentResults.rows;
  }

  if (params.include_workload) {
    const workloadResults = await context.mesh.query(
      `SELECT * FROM agent_workload`
    );
    workload = workloadResults.rows;
  }

  if (params.include_potential) {
    const potentialData = await context.mesh.getSystemPotential();
    potential = {
      total_value: potentialData.age_pressure || 0,
      convergence_rate: potentialData.health_score || 0,
    };
  }

  const summary = `System State:
  - Unclaimed Tasks: ${state.unclaimed_tasks}
  - In Progress: ${state.in_progress_tasks}
  - Active Agents: ${state.active_agents}
  - Completed: ${state.completed_tasks}
  - Failed: ${state.failed_tasks}`;

  return {
    content: [{ type: 'text', text: summary }],
    structuredContent: {
      unclaimed_tasks: state.unclaimed_tasks,
      in_progress_tasks: state.in_progress_tasks,
      completed_tasks: state.completed_tasks,
      failed_tasks: state.failed_tasks,
      active_agents: state.active_agents,
      avg_completion_time: state.avg_completion_time,
      agents,
      workload,
      potential,
    },
  };
};

/**
 * mesh_register_agent - Register new agent in the mesh
 */
export const registerAgentHandler: ToolHandler<z.infer<typeof RegisterAgentInputSchema>> = async (
  params,
  context
) => {
  // Create temporary agent for registration
  const agent = new Agent(context.mesh, [params.capabilities]);

  await agent.register();

  // Store in registry
  context.agentRegistry.set(agent.id, agent);

  return {
    content: [
      {
        type: 'text',
        text: `Agent registered: ${agent.id}\nCapabilities: ${params.capabilities}`,
      },
    ],
    structuredContent: {
      agent_id: agent.id,
      capabilities: params.capabilities,
      metadata: params.metadata,
    },
  };
};

/**
 * mesh_claim_task - Atomically claim a task
 */
export const claimTaskHandler: ToolHandler<z.infer<typeof ClaimTaskInputSchema>> = async (
  params,
  context
) => {
  const agent = context.agentRegistry.get(params.agent_id);
  if (!agent) {
    throw new Error(`Agent not found: ${params.agent_id}`);
  }

  const claimed = await agent.claim(params.task_id);

  return {
    content: [
      {
        type: 'text',
        text: `Task claimed by ${params.agent_id}: ${params.task_id}`,
      },
    ],
    structuredContent: {
      task_id: params.task_id,
      agent_id: params.agent_id,
      claimed_at: claimed.claimed_at,
    },
  };
};

/**
 * mesh_complete_task - Mark task as completed
 */
export const completeTaskHandler: ToolHandler<z.infer<typeof CompleteTaskInputSchema>> = async (
  params,
  context
) => {
  const agent = context.agentRegistry.get(params.agent_id);
  if (!agent) {
    throw new Error(`Agent not found: ${params.agent_id}`);
  }

  await agent.complete(params.task_id, params.result);

  return {
    content: [
      {
        type: 'text',
        text: `Task completed: ${params.task_id}`,
      },
    ],
    structuredContent: {
      task_id: params.task_id,
      agent_id: params.agent_id,
      result: params.result,
      completed_at: new Date().toISOString(),
    },
  };
};

/**
 * mesh_fail_task - Mark task as failed
 */
export const failTaskHandler: ToolHandler<z.infer<typeof FailTaskInputSchema>> = async (
  params,
  context
) => {
  const agent = context.agentRegistry.get(params.agent_id);
  if (!agent) {
    throw new Error(`Agent not found: ${params.agent_id}`);
  }

  await agent.fail(params.task_id, params.error);

  return {
    content: [
      {
        type: 'text',
        text: `Task failed: ${params.task_id}\nError: ${params.error}`,
      },
    ],
    structuredContent: {
      task_id: params.task_id,
      agent_id: params.agent_id,
      error: params.error,
      retryable: params.retryable,
      failed_at: new Date().toISOString(),
    },
  };
};

/**
 * mesh_build_context - Build context for agent/task via semantic similarity
 */
export const buildContextHandler: ToolHandler<z.infer<typeof BuildContextInputSchema>> = async (
  params,
  context
) => {
  const agent = context.agentRegistry.get(params.agent_id);
  if (!agent) {
    throw new Error(`Agent not found: ${params.agent_id}`);
  }

  // Get task if task_id provided
  let task: any = { id: params.task_id, payload: {}, type: 'task_pending' };
  if (params.task_id) {
    const taskResult = await context.mesh.query(
      `SELECT * FROM events WHERE id = $1`,
      [params.task_id]
    );
    if (taskResult.rows.length > 0) {
      task = taskResult.rows[0];
    }
  }

  const agentContext = await agent.buildContext(task);
  const contextEvents = agentContext.relevant_history;

  return {
    content: [
      {
        type: 'text',
        text: `Built context: ${contextEvents.length} relevant events`,
      },
    ],
    structuredContent: {
      agent_id: params.agent_id,
      task_id: params.task_id,
      context_size: contextEvents.length,
      events: contextEvents.map((e: any) => ({
        id: e.id,
        type: e.type,
        data: e.payload,
        created_at: e.created_at,
      })),
    },
  };
};

// ============================================================================
// TOOL REGISTRY
// ============================================================================

/**
 * Complete tool definitions for MCP server registration
 */
export const MCP_TOOLS: ToolDefinition<any>[] = [
  {
    name: 'mesh_emit_task',
    title: 'Emit Task to Mesh',
    description: 'Submit a new task to the semantic mesh with automatic embedding generation',
    inputSchema: EmitTaskInputSchema,
    outputSchema: EventOutputSchema,
    handler: emitTaskHandler as ToolHandler<any>,
  },
  {
    name: 'mesh_query_tasks',
    title: 'Query Tasks',
    description: 'Query tasks by semantic similarity, type, status, or temporal filters',
    inputSchema: QueryTasksInputSchema,
    handler: queryTasksHandler as ToolHandler<any>,
  },
  {
    name: 'mesh_get_system_state',
    title: 'Get System State',
    description: 'Retrieve mesh health metrics, agent status, and workload statistics',
    inputSchema: GetSystemStateInputSchema,
    outputSchema: SystemStateOutputSchema,
    handler: getSystemStateHandler as ToolHandler<any>,
  },
  {
    name: 'mesh_register_agent',
    title: 'Register Agent',
    description: 'Register a new agent with capabilities for semantic task matching',
    inputSchema: RegisterAgentInputSchema,
    handler: registerAgentHandler as ToolHandler<any>,
  },
  {
    name: 'mesh_claim_task',
    title: 'Claim Task',
    description: 'Atomically claim a task (prevents race conditions)',
    inputSchema: ClaimTaskInputSchema,
    handler: claimTaskHandler as ToolHandler<any>,
  },
  {
    name: 'mesh_complete_task',
    title: 'Complete Task',
    description: 'Mark a task as successfully completed with result',
    inputSchema: CompleteTaskInputSchema,
    handler: completeTaskHandler as ToolHandler<any>,
  },
  {
    name: 'mesh_fail_task',
    title: 'Fail Task',
    description: 'Mark a task as failed with error information',
    inputSchema: FailTaskInputSchema,
    handler: failTaskHandler as ToolHandler<any>,
  },
  {
    name: 'mesh_build_context',
    title: 'Build Context',
    description: 'Build semantic context for agent/task from event history',
    inputSchema: BuildContextInputSchema,
    handler: buildContextHandler as ToolHandler<any>,
  },
];

/**
 * Validate and execute tool with error handling
 */
export async function executeToolSafely(
  toolName: string,
  params: unknown,
  context: ToolContext
): Promise<MCPToolResult> {
  const tool = MCP_TOOLS.find((t) => t.name === toolName);

  if (!tool) {
    throw new Error(`Unknown tool: ${toolName}`);
  }

  // Validate input
  const validatedParams = tool.inputSchema.parse(params);

  // Execute handler
  try {
    const result = await tool.handler(validatedParams, context);

    // Validate output if schema provided
    if (tool.outputSchema && result.structuredContent) {
      tool.outputSchema.parse(result.structuredContent);
    }

    return result;
  } catch (error) {
    // Convert errors to MCP format
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: 'text',
          text: `Error executing ${toolName}: ${errorMessage}`,
        },
      ],
      structuredContent: {
        error: errorMessage,
        tool: toolName,
      },
    };
  }
}
