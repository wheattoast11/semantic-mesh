// MCP Client Implementation - Connect to external MCP servers
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type {
  Tool,
  Resource,
  Prompt,
  CallToolResult,
  ReadResourceResult,
  GetPromptResult,
} from '@modelcontextprotocol/sdk/types.js';

/**
 * MCP Client Configuration
 */
export interface MCPClientConfig {
  name: string;
  version?: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

/**
 * External Tool Definition
 */
export interface ExternalTool {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
  serverName: string;
}

/**
 * MCPClient - Connect to external MCP servers and execute tools
 *
 * Enables semantic-mesh agents to use tools from other MCP-compatible systems:
 * - File systems (filesystem MCP server)
 * - Databases (postgres MCP server)
 * - APIs (fetch MCP server)
 * - Custom integrations
 */
export class MCPClient {
  private client: Client;
  private transport: StdioClientTransport | null = null;
  private config: MCPClientConfig;
  private connected: boolean = false;
  private availableTools: Map<string, ExternalTool> = new Map();
  private availableResources: Map<string, Resource> = new Map();
  private availablePrompts: Map<string, Prompt> = new Map();

  constructor(config: MCPClientConfig) {
    this.config = {
      name: config.name,
      version: config.version || '0.1.0',
      command: config.command,
      args: config.args || [],
      env: config.env || {},
    };

    this.client = new Client(
      {
        name: 'semantic-mesh-client',
        version: '0.1.0',
      },
      {
        capabilities: {
          roots: {
            listChanged: false,
          },
          sampling: {},
        },
      }
    );
  }

  /**
   * Connect to external MCP server
   */
  async connect(): Promise<void> {
    if (this.connected) {
      return;
    }

    try {
      // Create stdio transport to external server
      this.transport = new StdioClientTransport({
        command: this.config.command,
        args: this.config.args,
      } as any);

      // Connect client to transport
      await this.client.connect(this.transport);

      // Discover available tools, resources, and prompts
      await this.discoverCapabilities();

      this.connected = true;
      console.error(`Connected to MCP server: ${this.config.name}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to connect to ${this.config.name}: ${errorMessage}`);
    }
  }

  /**
   * Discover available tools, resources, and prompts from server
   */
  private async discoverCapabilities(): Promise<void> {
    try {
      // Discover tools
      const toolsResponse = await this.client.listTools();
      if (toolsResponse.tools) {
        for (const tool of toolsResponse.tools) {
          this.availableTools.set(tool.name, {
            name: tool.name,
            description: tool.description || '',
            inputSchema: tool.inputSchema,
            serverName: this.config.name,
          });
        }
        console.error(
          `Discovered ${toolsResponse.tools.length} tools from ${this.config.name}`
        );
      }

      // Discover resources
      try {
        const resourcesResponse = await this.client.listResources();
        if (resourcesResponse.resources) {
          for (const resource of resourcesResponse.resources) {
            this.availableResources.set(resource.uri, resource);
          }
          console.error(
            `Discovered ${resourcesResponse.resources.length} resources from ${this.config.name}`
          );
        }
      } catch {
        // Resources may not be supported
      }

      // Discover prompts
      try {
        const promptsResponse = await this.client.listPrompts();
        if (promptsResponse.prompts) {
          for (const prompt of promptsResponse.prompts) {
            this.availablePrompts.set(prompt.name, prompt);
          }
          console.error(
            `Discovered ${promptsResponse.prompts.length} prompts from ${this.config.name}`
          );
        }
      } catch {
        // Prompts may not be supported
      }
    } catch (error) {
      console.error(`Warning: Error discovering capabilities: ${error}`);
    }
  }

  /**
   * Execute tool on external server
   */
  async executeTool(toolName: string, args: Record<string, unknown>): Promise<any> {
    if (!this.connected) {
      throw new Error('Client not connected. Call connect() first.');
    }

    if (!this.availableTools.has(toolName)) {
      throw new Error(
        `Tool not found: ${toolName}. Available tools: ${Array.from(
          this.availableTools.keys()
        ).join(', ')}`
      );
    }

    try {
      const result = await this.client.callTool({
        name: toolName,
        arguments: args,
      });

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new Error(`Tool execution failed (${toolName}): ${errorMessage}`);
    }
  }

  /**
   * Read resource from external server
   */
  async readResource(uri: string): Promise<any> {
    if (!this.connected) {
      throw new Error('Client not connected. Call connect() first.');
    }

    if (!this.availableResources.has(uri)) {
      throw new Error(
        `Resource not found: ${uri}. Available resources: ${Array.from(
          this.availableResources.keys()
        ).join(', ')}`
      );
    }

    try {
      const result = await this.client.readResource({ uri });
      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new Error(`Resource read failed (${uri}): ${errorMessage}`);
    }
  }

  /**
   * Get prompt from external server
   */
  async getPrompt(
    promptName: string,
    args?: Record<string, string>
  ): Promise<any> {
    if (!this.connected) {
      throw new Error('Client not connected. Call connect() first.');
    }

    if (!this.availablePrompts.has(promptName)) {
      throw new Error(
        `Prompt not found: ${promptName}. Available prompts: ${Array.from(
          this.availablePrompts.keys()
        ).join(', ')}`
      );
    }

    try {
      const result = await this.client.getPrompt({
        name: promptName,
        arguments: args,
      });
      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new Error(`Prompt get failed (${promptName}): ${errorMessage}`);
    }
  }

  /**
   * Get all available tools
   */
  getAvailableTools(): ExternalTool[] {
    return Array.from(this.availableTools.values());
  }

  /**
   * Get all available resources
   */
  getAvailableResources(): Resource[] {
    return Array.from(this.availableResources.values());
  }

  /**
   * Get all available prompts
   */
  getAvailablePrompts(): Prompt[] {
    return Array.from(this.availablePrompts.values());
  }

  /**
   * Check if tool is available
   */
  hasTool(toolName: string): boolean {
    return this.availableTools.has(toolName);
  }

  /**
   * Check if resource is available
   */
  hasResource(uri: string): boolean {
    return this.availableResources.has(uri);
  }

  /**
   * Check if prompt is available
   */
  hasPrompt(promptName: string): boolean {
    return this.availablePrompts.has(promptName);
  }

  /**
   * Get server name
   */
  getServerName(): string {
    return this.config.name;
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Disconnect from server
   */
  async disconnect(): Promise<void> {
    if (!this.connected) {
      return;
    }

    try {
      await this.client.close();
      this.connected = false;
      this.availableTools.clear();
      this.availableResources.clear();
      this.availablePrompts.clear();
      console.error(`Disconnected from MCP server: ${this.config.name}`);
    } catch (error) {
      console.error(`Error disconnecting from ${this.config.name}: ${error}`);
    }
  }
}

/**
 * MCPClientRegistry - Manage multiple MCP client connections
 */
export class MCPClientRegistry {
  private clients: Map<string, MCPClient> = new Map();

  /**
   * Register and connect to an MCP server
   */
  async registerClient(config: MCPClientConfig): Promise<MCPClient> {
    if (this.clients.has(config.name)) {
      throw new Error(`Client already registered: ${config.name}`);
    }

    const client = new MCPClient(config);
    await client.connect();

    this.clients.set(config.name, client);
    return client;
  }

  /**
   * Get client by name
   */
  getClient(name: string): MCPClient | undefined {
    return this.clients.get(name);
  }

  /**
   * Get all registered clients
   */
  getAllClients(): MCPClient[] {
    return Array.from(this.clients.values());
  }

  /**
   * Execute tool across all clients (finds first matching tool)
   */
  async executeTool(
    toolName: string,
    args: Record<string, unknown>
  ): Promise<any> {
    for (const client of Array.from(this.clients.values())) {
      if (client.hasTool(toolName)) {
        return await client.executeTool(toolName, args);
      }
    }

    throw new Error(
      `Tool not found in any registered client: ${toolName}. Available clients: ${Array.from(
        this.clients.keys()
      ).join(', ')}`
    );
  }

  /**
   * Get all available tools across all clients
   */
  getAllAvailableTools(): ExternalTool[] {
    const tools: ExternalTool[] = [];
    for (const client of Array.from(this.clients.values())) {
      tools.push(...client.getAvailableTools());
    }
    return tools;
  }

  /**
   * Get all available resources across all clients
   */
  getAllAvailableResources(): Resource[] {
    const resources: Resource[] = [];
    for (const client of Array.from(this.clients.values())) {
      resources.push(...client.getAvailableResources());
    }
    return resources;
  }

  /**
   * Search for tools by keyword
   */
  searchTools(keyword: string): ExternalTool[] {
    const allTools = this.getAllAvailableTools();
    const lowerKeyword = keyword.toLowerCase();

    return allTools.filter(
      (tool) =>
        tool.name.toLowerCase().includes(lowerKeyword) ||
        tool.description.toLowerCase().includes(lowerKeyword)
    );
  }

  /**
   * Disconnect all clients
   */
  async disconnectAll(): Promise<void> {
    const disconnectPromises = Array.from(this.clients.values()).map((client) =>
      client.disconnect()
    );
    await Promise.all(disconnectPromises);
    this.clients.clear();
  }

  /**
   * Disconnect specific client
   */
  async disconnectClient(name: string): Promise<void> {
    const client = this.clients.get(name);
    if (client) {
      await client.disconnect();
      this.clients.delete(name);
    }
  }

  /**
   * Get number of connected clients
   */
  getClientCount(): number {
    return this.clients.size;
  }
}

/**
 * Create and connect to an MCP client
 */
export async function createMCPClient(config: MCPClientConfig): Promise<MCPClient> {
  const client = new MCPClient(config);
  await client.connect();
  return client;
}

/**
 * Create a registry with multiple clients
 */
export async function createMCPClientRegistry(
  configs: MCPClientConfig[]
): Promise<MCPClientRegistry> {
  const registry = new MCPClientRegistry();

  for (const config of configs) {
    await registry.registerClient(config);
  }

  return registry;
}
