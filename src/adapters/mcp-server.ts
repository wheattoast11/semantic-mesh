// MCP Server Implementation - Model Context Protocol server for semantic-mesh
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import type { Mesh } from '../core/mesh.js';
import type { Agent } from '../core/agent.js';
import {
  MCP_TOOLS,
  executeToolSafely,
  type ToolContext,
  type MCPToolResult,
} from './mcp-tools.js';

/**
 * MCP Server Configuration
 */
export interface MCPServerConfig {
  name?: string;
  version?: string;
  enableResourceContext?: boolean;
  enablePrompts?: boolean;
  allowedTools?: string[];
  deniedTools?: string[];
}

/**
 * MCPServer - Exposes semantic-mesh operations via Model Context Protocol
 *
 * Implements MCP specification:
 * - Tools: mesh operations (emit, query, claim, complete, etc.)
 * - Resources: mesh state, events, agent info
 * - Prompts: agent coordination templates
 *
 * Transport: JSON-RPC 2.0 over stdio (default)
 */
export class MCPServer {
  private server: Server;
  private mesh: Mesh;
  private agentRegistry: Map<string, Agent>;
  private config: Required<MCPServerConfig>;
  private context: ToolContext;

  constructor(mesh: Mesh, config: MCPServerConfig = {}) {
    this.mesh = mesh;
    this.agentRegistry = new Map();
    this.config = {
      name: config.name || 'semantic-mesh',
      version: config.version || '0.1.0',
      enableResourceContext: config.enableResourceContext ?? true,
      enablePrompts: config.enablePrompts ?? true,
      allowedTools: config.allowedTools || [],
      deniedTools: config.deniedTools || [],
    };

    this.context = {
      mesh: this.mesh,
      agentRegistry: this.agentRegistry,
    };

    // Initialize MCP server
    this.server = new Server(
      {
        name: this.config.name,
        version: this.config.version,
      },
      {
        capabilities: {
          tools: {},
          resources: this.config.enableResourceContext ? {} : undefined,
          prompts: this.config.enablePrompts ? {} : undefined,
        },
      }
    );

    this.setupHandlers();
  }

  /**
   * Setup MCP protocol handlers
   */
  private setupHandlers(): void {
    // Tool listing
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      const tools = this.getFilteredTools();

      return {
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: {
            type: 'object',
            properties: this.zodToJsonSchema(tool.inputSchema),
            required: this.getRequiredFields(tool.inputSchema),
          },
        })),
      };
    });

    // Tool execution
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const toolName = request.params.name;
      const args = request.params.arguments || {};

      // Check if tool is allowed
      if (!this.isToolAllowed(toolName)) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Tool not allowed: ${toolName}`,
            },
          ],
          isError: true,
        } as any;
      }

      try {
        const result = await executeToolSafely(toolName, args, this.context);
        return result as any;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${errorMessage}`,
            },
          ],
          isError: true,
        } as any;
      }
    });

    // Resource listing (optional)
    if (this.config.enableResourceContext) {
      this.server.setRequestHandler(ListResourcesRequestSchema, async () => {
        return {
          resources: [
            {
              uri: 'mesh://system/state',
              name: 'System State',
              description: 'Current mesh system state and metrics',
              mimeType: 'application/json',
            },
            {
              uri: 'mesh://events/recent',
              name: 'Recent Events',
              description: 'Most recent events in the mesh',
              mimeType: 'application/json',
            },
            {
              uri: 'mesh://agents/active',
              name: 'Active Agents',
              description: 'Currently active agents',
              mimeType: 'application/json',
            },
          ],
        };
      });

      this.server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
        const uri = request.params.uri;

        try {
          let contents: { uri: string; mimeType: string; text: string }[] = [];

          if (uri === 'mesh://system/state') {
            const state = await this.mesh.getSystemState();
            contents = [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(state, null, 2),
              },
            ];
          } else if (uri === 'mesh://events/recent') {
            const events = await this.mesh.query(
              'SELECT * FROM events ORDER BY created_at DESC LIMIT 50'
            );
            contents = [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(events.rows, null, 2),
              },
            ];
          } else if (uri === 'mesh://agents/active') {
            const agents = await this.mesh.query(
              'SELECT * FROM agents WHERE last_heartbeat > NOW() - INTERVAL \'5 minutes\''
            );
            contents = [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(agents.rows, null, 2),
              },
            ];
          } else {
            throw new Error(`Unknown resource URI: ${uri}`);
          }

          return { contents };
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          return {
            contents: [
              {
                uri,
                mimeType: 'text/plain',
                text: `Error reading resource: ${errorMessage}`,
              },
            ],
          };
        }
      });
    }

    // Prompt listing (optional)
    if (this.config.enablePrompts) {
      this.server.setRequestHandler(ListPromptsRequestSchema, async () => {
        return {
          prompts: [
            {
              name: 'coordinate_agents',
              description: 'Coordinate multiple agents on a complex task',
              arguments: [
                {
                  name: 'task',
                  description: 'Task description',
                  required: true,
                },
                {
                  name: 'num_agents',
                  description: 'Number of agents to coordinate',
                  required: false,
                },
              ],
            },
            {
              name: 'decompose_task',
              description: 'Decompose a task into subtasks',
              arguments: [
                {
                  name: 'task',
                  description: 'Task to decompose',
                  required: true,
                },
              ],
            },
            {
              name: 'query_context',
              description: 'Query semantic context for a topic',
              arguments: [
                {
                  name: 'query',
                  description: 'Semantic query',
                  required: true,
                },
              ],
            },
          ],
        };
      });

      this.server.setRequestHandler(GetPromptRequestSchema, async (request) => {
        const promptName = request.params.name;
        const args = request.params.arguments || {};

        if (promptName === 'coordinate_agents') {
          const task = args['task'] as string;
          const numAgents = (typeof args['num_agents'] === 'number' ? args['num_agents'] : typeof args['num_agents'] === 'string' ? parseInt(args['num_agents']) : 3) || 3;

          return {
            messages: [
              {
                role: 'user' as const,
                content: {
                  type: 'text' as const,
                  text: `You are coordinating ${numAgents} agents in a semantic mesh to accomplish: ${task}

Please:
1. Decompose the task into ${numAgents} parallel subtasks
2. Assign each subtask to an available agent based on semantic capability matching
3. Emit each subtask to the mesh using mesh_emit_task
4. Monitor progress using mesh_get_system_state
5. Coordinate completion when all subtasks finish

Use the mesh tools to accomplish this coordination.`,
                },
              },
            ],
          };
        } else if (promptName === 'decompose_task') {
          const task = args['task'] as string;

          return {
            messages: [
              {
                role: 'user' as const,
                content: {
                  type: 'text' as const,
                  text: `Decompose this task into a hierarchical structure: ${task}

Use mesh_emit_task with ltree paths to create a task hierarchy:
- Root task: path = '1'
- Subtasks: path = '1.1', '1.2', '1.3', etc.
- Sub-subtasks: path = '1.1.1', '1.1.2', etc.

This enables agents to work on subtasks independently while maintaining causal relationships.`,
                },
              },
            ],
          };
        } else if (promptName === 'query_context') {
          const query = args['query'] as string;

          return {
            messages: [
              {
                role: 'user' as const,
                content: {
                  type: 'text' as const,
                  text: `Query the semantic mesh for context about: ${query}

Use mesh_query_tasks with semantic_query to find relevant events.
The mesh uses vector embeddings for semantic similarity matching.

Analyze the results to build context and provide insights.`,
                },
              },
            ],
          };
        }

        throw new Error(`Unknown prompt: ${promptName}`);
      });
    }
  }

  /**
   * Get filtered tools based on allow/deny lists
   */
  private getFilteredTools() {
    let tools = [...MCP_TOOLS];

    if (this.config.allowedTools.length > 0) {
      tools = tools.filter((t) => this.config.allowedTools.includes(t.name));
    }

    if (this.config.deniedTools.length > 0) {
      tools = tools.filter((t) => !this.config.deniedTools.includes(t.name));
    }

    return tools;
  }

  /**
   * Check if tool is allowed
   */
  private isToolAllowed(toolName: string): boolean {
    if (this.config.allowedTools.length > 0) {
      return this.config.allowedTools.includes(toolName);
    }

    if (this.config.deniedTools.length > 0) {
      return !this.config.deniedTools.includes(toolName);
    }

    return true;
  }

  /**
   * Convert Zod schema to JSON Schema (simplified)
   */
  private zodToJsonSchema(schema: any): Record<string, any> {
    // This is a simplified conversion. In production, use zod-to-json-schema library
    const shape = schema._def?.shape?.() || {};
    const properties: Record<string, any> = {};

    for (const [key, value] of Object.entries(shape)) {
      const zodType = (value as any)._def?.typeName;

      if (zodType === 'ZodString') {
        properties[key] = { type: 'string', description: (value as any)._def?.description };
      } else if (zodType === 'ZodNumber') {
        properties[key] = { type: 'number', description: (value as any)._def?.description };
      } else if (zodType === 'ZodBoolean') {
        properties[key] = { type: 'boolean', description: (value as any)._def?.description };
      } else if (zodType === 'ZodObject') {
        properties[key] = {
          type: 'object',
          properties: this.zodToJsonSchema(value),
          description: (value as any)._def?.description,
        };
      } else if (zodType === 'ZodArray') {
        properties[key] = {
          type: 'array',
          items: {},
          description: (value as any)._def?.description,
        };
      } else if (zodType === 'ZodRecord') {
        properties[key] = { type: 'object', description: (value as any)._def?.description };
      } else if (zodType === 'ZodOptional') {
        const innerType = (value as any)._def?.innerType;
        if (innerType) {
          properties[key] = this.zodToJsonSchema(innerType);
        } else {
          properties[key] = { type: 'string', description: (value as any)._def?.description };
        }
      } else {
        properties[key] = { type: 'string', description: (value as any)._def?.description };
      }
    }

    return properties;
  }

  /**
   * Get required fields from Zod schema
   */
  private getRequiredFields(schema: any): string[] {
    try {
      const shape = schema._def?.shape?.() || {};
      const required: string[] = [];

      for (const [key, value] of Object.entries(shape)) {
        const isOptional = (value as any)._def?.typeName === 'ZodOptional';
        if (!isOptional) {
          required.push(key);
        }
      }

      return required;
    } catch {
      return [];
    }
  }

  /**
   * Connect to transport and start server
   */
  async connect(transport: StdioServerTransport): Promise<void> {
    await this.server.connect(transport);
    console.error('MCP server connected and ready');
  }

  /**
   * Get underlying MCP server instance
   */
  getServer(): Server {
    return this.server;
  }

  /**
   * Get agent registry
   */
  getAgentRegistry(): Map<string, Agent> {
    return this.agentRegistry;
  }

  /**
   * List available tools (public API)
   */
  async listTools(): Promise<Array<{ name: string; description: string }>> {
    const tools = this.getFilteredTools();
    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
    }));
  }

  /**
   * Execute a tool by name (public API)
   */
  async executeTool(name: string, args: Record<string, any>): Promise<any> {
    // Check if tool is allowed
    if (!this.isToolAllowed(name)) {
      throw new Error(`Tool not allowed: ${name}`);
    }

    try {
      const result = await executeToolSafely(name, args, this.context);
      // Extract content from MCP result format
      if (result && typeof result === 'object' && 'content' in result) {
        const content = (result as any).content;
        if (Array.isArray(content) && content.length > 0) {
          // Return text content or full result
          return content[0].text || result;
        }
      }
      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new Error(`Tool execution failed: ${errorMessage}`);
    }
  }

  /**
   * List available resources (public API)
   */
  async listResources(): Promise<Array<{ uri: string; name: string; description?: string }>> {
    if (!this.config.enableResourceContext) {
      return [];
    }

    return [
      {
        uri: 'mesh://system/state',
        name: 'System State',
        description: 'Current mesh system state and metrics',
      },
      {
        uri: 'mesh://events/recent',
        name: 'Recent Events',
        description: 'Most recent events in the mesh',
      },
      {
        uri: 'mesh://agents/active',
        name: 'Active Agents',
        description: 'Currently active agents',
      },
    ];
  }

  /**
   * Read a resource by URI (public API)
   */
  async readResource(uri: string): Promise<{ contents: Array<{ uri: string; text?: string; blob?: string }> }> {
    if (!this.config.enableResourceContext) {
      throw new Error('Resource context is not enabled');
    }

    try {
      let contents: Array<{ uri: string; text?: string; blob?: string }> = [];

      if (uri === 'mesh://system/state') {
        const state = await this.mesh.getSystemState();
        contents = [
          {
            uri,
            text: JSON.stringify(state, null, 2),
          },
        ];
      } else if (uri === 'mesh://events/recent') {
        const events = await this.mesh.query(
          'SELECT * FROM events ORDER BY created_at DESC LIMIT 50'
        );
        contents = [
          {
            uri,
            text: JSON.stringify(events.rows, null, 2),
          },
        ];
      } else if (uri === 'mesh://agents/active') {
        const agents = await this.mesh.query(
          'SELECT * FROM agents WHERE last_heartbeat > NOW() - INTERVAL \'5 minutes\''
        );
        contents = [
          {
            uri,
            text: JSON.stringify(agents.rows, null, 2),
          },
        ];
      } else {
        throw new Error(`Unknown resource URI: ${uri}`);
      }

      return { contents };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        contents: [
          {
            uri,
            text: `Error reading resource: ${errorMessage}`,
          },
        ],
      };
    }
  }

  /**
   * Close server and cleanup
   */
  async close(): Promise<void> {
    await this.server.close();
    this.agentRegistry.clear();
  }
}

/**
 * Start MCP server with stdio transport
 * This is the standard way to run MCP servers for desktop integration
 */
export async function startMCPServer(
  mesh: Mesh,
  config: MCPServerConfig = {}
): Promise<MCPServer> {
  // Ensure mesh is initialized
  await mesh.initialize();

  // Create MCP server
  const mcpServer = new MCPServer(mesh, config);

  // Create stdio transport
  const transport = new StdioServerTransport();

  // Connect server to transport
  await mcpServer.connect(transport);

  return mcpServer;
}

/**
 * Create MCP server without auto-connecting
 * Useful for testing or custom transport setup
 */
export function createMCPServer(mesh: Mesh, config: MCPServerConfig = {}): MCPServer {
  return new MCPServer(mesh, config);
}
