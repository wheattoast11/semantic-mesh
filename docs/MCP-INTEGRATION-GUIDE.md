# Model Context Protocol (MCP) Integration Guide

This guide explains how to use semantic-mesh with the Model Context Protocol (MCP), the emerging standard for AI agent tool and context sharing.

## Table of Contents

1. [Overview](#overview)
2. [MCP Server: Expose Mesh Operations](#mcp-server)
3. [MCP Client: Use External Tools](#mcp-client)
4. [Integration Examples](#integration-examples)
5. [Tool Reference](#tool-reference)
6. [Resource Reference](#resource-reference)
7. [Prompt Reference](#prompt-reference)
8. [Configuration](#configuration)
9. [Troubleshooting](#troubleshooting)

## Overview

### What is MCP?

Model Context Protocol (MCP) is an open standard that enables AI applications to:
- **Share tools** across different systems
- **Provide context** to LLMs in a standardized way
- **Interoperate** without custom integrations

MCP is supported by:
- Anthropic (Claude Desktop, Claude.ai)
- OpenAI (ChatGPT, VS Code integration)
- Google (Gemini integrations)
- Open-source ecosystem

### Why MCP for Semantic-Mesh?

semantic-mesh + MCP enables:
1. **Universal Tool Access**: Any MCP-compatible client (Claude Desktop, VS Code, etc.) can use mesh operations
2. **External Tool Integration**: Mesh agents can use tools from filesystem, database, API, and custom MCP servers
3. **Ecosystem Interoperability**: Seamless integration with the broader AI tooling ecosystem
4. **Standardized Communication**: No custom protocols or adapters needed

## MCP Server

Expose semantic-mesh operations as MCP tools that any compatible client can use.

### Quick Start

```typescript
import { MeshBuilder } from '@terminals-tech/semantic-mesh';
import { startMCPServer } from '@terminals-tech/semantic-mesh';

// Initialize mesh
const mesh = await new MeshBuilder()
  .withMemoryStorage()
  .withLocalEmbeddings()
  .build();

// Start MCP server (stdio transport)
await startMCPServer(mesh, {
  name: 'semantic-mesh',
  version: '0.1.0',
  enableResourceContext: true,
  enablePrompts: true,
});

console.log('MCP server ready on stdio');
```

### Claude Desktop Integration

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "semantic-mesh": {
      "command": "node",
      "args": ["/path/to/your/mcp-server.js"]
    }
  }
}
```

Or use `npx tsx` for TypeScript:

```json
{
  "mcpServers": {
    "semantic-mesh": {
      "command": "npx",
      "args": ["tsx", "/path/to/examples/mcp-server-example.ts"]
    }
  }
}
```

After configuration:
1. Restart Claude Desktop
2. Look for tool icon in chat
3. Claude can now use all mesh tools

### VS Code Integration

Install the MCP extension for VS Code and configure similarly.

### Available Tools

When you start an MCP server, these tools become available:

| Tool Name | Description | Key Parameters |
|-----------|-------------|----------------|
| `mesh_emit_task` | Submit task to mesh | `type`, `data`, `path` |
| `mesh_query_tasks` | Query tasks by pattern | `semantic_query`, `type`, `limit` |
| `mesh_get_system_state` | Get mesh status | `include_agents`, `include_workload` |
| `mesh_register_agent` | Register new agent | `capabilities`, `metadata` |
| `mesh_claim_task` | Claim a task | `task_id`, `agent_id` |
| `mesh_complete_task` | Complete a task | `task_id`, `result`, `agent_id` |
| `mesh_fail_task` | Mark task as failed | `task_id`, `error`, `agent_id` |
| `mesh_build_context` | Build semantic context | `agent_id`, `task_id`, `max_events` |

### Server Configuration

```typescript
interface MCPServerConfig {
  name?: string;                    // Server name (default: 'semantic-mesh')
  version?: string;                 // Version (default: '0.1.0')
  enableResourceContext?: boolean;  // Enable resource endpoints (default: true)
  enablePrompts?: boolean;          // Enable prompt templates (default: true)
  allowedTools?: string[];          // Whitelist tools (default: all)
  deniedTools?: string[];           // Blacklist tools (default: none)
}
```

**Security Example:**

```typescript
// Only allow read operations
await startMCPServer(mesh, {
  allowedTools: [
    'mesh_query_tasks',
    'mesh_get_system_state',
    'mesh_build_context',
  ],
});
```

## MCP Client

Connect to external MCP servers and use their tools from within semantic-mesh agents.

### Quick Start

```typescript
import { createMCPClient } from '@terminals-tech/semantic-mesh';

// Connect to filesystem MCP server
const client = await createMCPClient({
  name: 'filesystem',
  command: 'npx',
  args: ['-y', '@modelcontextprotocol/server-filesystem', '/workspace'],
});

// Discover tools
const tools = client.getAvailableTools();
console.log(`Found ${tools.length} tools:`, tools.map(t => t.name));

// Execute tool
const result = await client.executeTool('read_file', {
  path: '/workspace/data.json',
});

console.log('File contents:', result.content[0].text);
```

### Client Registry (Multiple Servers)

```typescript
import { createMCPClientRegistry } from '@terminals-tech/semantic-mesh';

const registry = await createMCPClientRegistry([
  {
    name: 'filesystem',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '/workspace'],
  },
  {
    name: 'postgres',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-postgres', 'postgresql://...'],
  },
  {
    name: 'fetch',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-fetch'],
  },
]);

// Execute tool (automatically finds correct server)
const result = await registry.executeTool('read_file', { path: '/data.json' });

// Search tools
const fileTools = registry.searchTools('file');
console.log('File-related tools:', fileTools);
```

### Agent Integration

```typescript
import { Agent } from '@terminals-tech/semantic-mesh';

// Create agent with MCP access
const agent = new Agent(mesh, {
  capabilities: 'Data processing with file system access',
  metadata: { has_mcp: true },
});
await agent.register();

// Agent can use external tools in task processing
agent.subscribe(async (task) => {
  const claimed = await agent.claim(task.id);

  // Use external filesystem tool
  const fileContent = await registry.executeTool('read_file', {
    path: task.data.file_path,
  });

  // Process with mesh
  const result = processData(fileContent);

  // Complete task
  await agent.complete(claimed.id, { result });
});
```

## Integration Examples

### Example 1: Claude Desktop + Mesh Coordination

**Scenario:** Use Claude Desktop to coordinate multiple mesh agents

```typescript
// Start MCP server
await startMCPServer(mesh, {
  name: 'semantic-mesh',
  enablePrompts: true,
});
```

**In Claude Desktop:**
```
User: "I need to analyze customer sentiment from 1000 support tickets.
       Can you coordinate 3 agents to do this in parallel?"

Claude: I'll use the semantic mesh to coordinate this task.
        [Uses mesh_emit_task to create parent task]
        [Uses decompose_task prompt to break into subtasks]
        [Emits 3 subtasks with paths 1.1, 1.2, 1.3]
        [Uses mesh_get_system_state to monitor progress]

        ✓ Task decomposed and submitted to mesh
        ✓ 3 subtasks created and assigned
        ✓ Agents are processing in parallel
```

### Example 2: Mesh Agent + External APIs

**Scenario:** Agent needs to fetch data from external API and process it

```typescript
// Setup
const mesh = await new MeshBuilder().withMemoryStorage().build();
const registry = await createMCPClientRegistry([
  {
    name: 'fetch',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-fetch'],
  },
]);

// Create agent
const agent = new Agent(mesh, {
  capabilities: 'API data processing',
});
await agent.register();

// Agent workflow
agent.subscribe(async (task) => {
  await agent.claim(task.id);

  // Fetch from external API using MCP
  const apiData = await registry.executeTool('fetch', {
    url: task.data.api_url,
  });

  // Process in mesh
  const processed = await processData(apiData);

  // Store results
  await agent.complete(task.id, { processed });
});
```

### Example 3: Multi-System Integration

**Scenario:** Coordinate work across mesh, filesystem, database, and LLM

```typescript
// Connect to multiple systems
const registry = await createMCPClientRegistry([
  { name: 'filesystem', command: 'npx', args: [...] },
  { name: 'postgres', command: 'npx', args: [...] },
]);

// Emit task
const taskId = await mesh.emit({
  type: 'task_pending',
  payload: {
    description: 'Generate report from database and save to file',
    db_query: 'SELECT * FROM sales WHERE date > NOW() - INTERVAL \'30 days\'',
    output_file: '/reports/monthly_sales.json',
  },
});

// Agent processes with multiple external tools
const agent = new Agent(mesh, { capabilities: 'Report generation' });
await agent.register();

agent.subscribe(async (task) => {
  await agent.claim(task.id);

  // Query database
  const dbResult = await registry.executeTool('postgres_query', {
    query: task.data.db_query,
  });

  // Generate report (could use LLM MCP server here)
  const report = generateReport(dbResult);

  // Write to filesystem
  await registry.executeTool('write_file', {
    path: task.data.output_file,
    content: JSON.stringify(report, null, 2),
  });

  await agent.complete(task.id, { report_path: task.data.output_file });
});
```

## Tool Reference

### mesh_emit_task

Submit a new task to the semantic mesh with automatic embedding generation.

**Input Schema:**
```typescript
{
  type: string;              // Event type (e.g., 'task_pending')
  data: Record<string, any>; // Task payload
  parent_id?: string;        // Optional parent event ID (UUID)
  path?: string;             // Ltree path (e.g., '1.2.3')
}
```

**Output:**
```typescript
{
  event_id: string;    // Generated UUID
  type: string;        // Event type
  path: string | null; // Ltree path
  created_at: string;  // ISO timestamp
}
```

**Example:**
```typescript
const result = await executeTool('mesh_emit_task', {
  type: 'task_pending',
  data: {
    description: 'Analyze data',
    priority: 'high',
  },
  path: '1.1',
});
```

### mesh_query_tasks

Query tasks using semantic similarity, type filters, and temporal constraints.

**Input Schema:**
```typescript
{
  type?: string;           // Filter by event type
  semantic_query?: string; // Semantic search query (vector similarity)
  claimed_by?: string;     // Filter by agent ID
  limit?: number;          // Max results (default: 100, max: 1000)
  offset?: number;         // Pagination offset (default: 0)
  min_similarity?: number; // Similarity threshold (default: 0.15)
}
```

**Output:**
```typescript
{
  total: number;
  tasks: Array<{
    id: string;
    type: string;
    data: Record<string, any>;
    claimed_by: string | null;
    created_at: string;
  }>;
}
```

**Example:**
```typescript
// Semantic search
const result = await executeTool('mesh_query_tasks', {
  semantic_query: 'data analysis tasks',
  limit: 10,
});

// Filter by type
const pending = await executeTool('mesh_query_tasks', {
  type: 'task_pending',
});
```

### mesh_get_system_state

Retrieve mesh health metrics, agent status, and workload statistics.

**Input Schema:**
```typescript
{
  include_agents?: boolean;   // Include agent details (default: true)
  include_workload?: boolean; // Include workload stats (default: true)
  include_potential?: boolean;// Include system potential (default: false)
}
```

**Output:**
```typescript
{
  total_events: number;
  pending_tasks: number;
  active_agents: number;
  claimed_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  agents?: Array<{
    id: string;
    capabilities: string;
    registered_at: string;
    last_heartbeat: string | null;
  }>;
  workload?: Array<{
    agent_id: string;
    pending: number;
    claimed: number;
    completed: number;
  }>;
  potential?: {
    total_value: number;
    convergence_rate: number;
  };
}
```

**Example:**
```typescript
const state = await executeTool('mesh_get_system_state', {
  include_agents: true,
  include_workload: true,
});

console.log(`Pending tasks: ${state.pending_tasks}`);
console.log(`Active agents: ${state.active_agents}`);
```

### mesh_register_agent

Register a new agent in the mesh with semantic capabilities.

**Input Schema:**
```typescript
{
  capabilities: string;           // Agent capabilities description
  metadata?: Record<string, any>; // Optional metadata
}
```

**Output:**
```typescript
{
  agent_id: string;               // Generated UUID
  capabilities: string;
  metadata?: Record<string, any>;
}
```

**Example:**
```typescript
const agent = await executeTool('mesh_register_agent', {
  capabilities: 'Natural language processing and sentiment analysis',
  metadata: { version: '1.0', model: 'gpt-4' },
});

console.log(`Agent registered: ${agent.agent_id}`);
```

### mesh_claim_task

Atomically claim a task (prevents race conditions).

**Input Schema:**
```typescript
{
  task_id: string;  // Event ID to claim (UUID)
  agent_id: string; // Agent ID claiming (UUID)
}
```

**Output:**
```typescript
{
  task_id: string;
  agent_id: string;
  claimed_at: string; // ISO timestamp
}
```

**Example:**
```typescript
const claimed = await executeTool('mesh_claim_task', {
  task_id: '550e8400-e29b-41d4-a716-446655440000',
  agent_id: agent.agent_id,
});
```

### mesh_complete_task

Mark a task as successfully completed with results.

**Input Schema:**
```typescript
{
  task_id: string;              // Event ID to complete (UUID)
  result: Record<string, any>;  // Task completion result
  agent_id: string;             // Agent ID completing (UUID)
}
```

**Output:**
```typescript
{
  task_id: string;
  agent_id: string;
  result: Record<string, any>;
  completed_at: string; // ISO timestamp
}
```

**Example:**
```typescript
await executeTool('mesh_complete_task', {
  task_id: claimed.task_id,
  agent_id: agent.agent_id,
  result: {
    status: 'success',
    data: { analysis: 'positive sentiment', confidence: 0.95 },
  },
});
```

### mesh_fail_task

Mark a task as failed with error information.

**Input Schema:**
```typescript
{
  task_id: string;   // Event ID to fail (UUID)
  error: string;     // Error description
  agent_id: string;  // Agent ID reporting failure (UUID)
  retryable?: boolean; // Whether task can be retried (default: true)
}
```

**Output:**
```typescript
{
  task_id: string;
  agent_id: string;
  error: string;
  retryable: boolean;
  failed_at: string; // ISO timestamp
}
```

**Example:**
```typescript
await executeTool('mesh_fail_task', {
  task_id: claimed.task_id,
  agent_id: agent.agent_id,
  error: 'API rate limit exceeded',
  retryable: true,
});
```

### mesh_build_context

Build semantic context for an agent/task from event history.

**Input Schema:**
```typescript
{
  agent_id: string;    // Agent ID (UUID)
  task_id?: string;    // Optional task to build context around (UUID)
  max_events?: number; // Max context events (default: 50, max: 1000)
}
```

**Output:**
```typescript
{
  agent_id: string;
  task_id?: string;
  context_size: number;
  events: Array<{
    id: string;
    type: string;
    data: Record<string, any>;
    created_at: string;
  }>;
}
```

**Example:**
```typescript
const context = await executeTool('mesh_build_context', {
  agent_id: agent.agent_id,
  task_id: current_task_id,
  max_events: 20,
});

console.log(`Built context with ${context.context_size} relevant events`);
```

## Resource Reference

Resources provide read-only access to mesh state and context.

### mesh://system/state

Current system state and metrics (JSON format).

**Access:**
```typescript
// Via MCP client
const state = await client.readResource('mesh://system/state');
console.log(state.contents[0].text);
```

**Content:**
```json
{
  "total_events": 1523,
  "pending_tasks": 12,
  "active_agents": 3,
  "claimed_tasks": 5,
  "completed_tasks": 1430,
  "failed_tasks": 73
}
```

### mesh://events/recent

50 most recent events (JSON format).

**Access:**
```typescript
const events = await client.readResource('mesh://events/recent');
const eventList = JSON.parse(events.contents[0].text);
```

### mesh://agents/active

Currently active agents (last heartbeat < 5 minutes).

**Access:**
```typescript
const agents = await client.readResource('mesh://agents/active');
const agentList = JSON.parse(agents.contents[0].text);
```

## Prompt Reference

Prompts provide templates for common coordination patterns.

### coordinate_agents

Coordinate multiple agents on a complex task.

**Arguments:**
- `task` (required): Task description
- `num_agents` (optional): Number of agents to coordinate

**Usage in Claude Desktop:**
```
Use the "coordinate_agents" prompt with task="Analyze Q4 sales data"
and num_agents=3
```

### decompose_task

Decompose a task into hierarchical subtasks using ltree paths.

**Arguments:**
- `task` (required): Task to decompose

**Usage:**
```
Use the "decompose_task" prompt with task="Build customer dashboard"
```

### query_context

Query semantic context for a topic using vector similarity.

**Arguments:**
- `query` (required): Semantic query

**Usage:**
```
Use the "query_context" prompt with query="machine learning tasks"
```

## Configuration

### Server Configuration

```typescript
const config: MCPServerConfig = {
  name: 'semantic-mesh',
  version: '0.1.0',

  // Enable/disable features
  enableResourceContext: true,
  enablePrompts: true,

  // Security: whitelist tools
  allowedTools: [
    'mesh_query_tasks',
    'mesh_get_system_state',
  ],

  // Security: blacklist tools
  deniedTools: [
    'mesh_register_agent', // Prevent external agent registration
  ],
};

await startMCPServer(mesh, config);
```

### Client Configuration

```typescript
const clientConfig: MCPClientConfig = {
  name: 'filesystem',
  command: 'npx',
  args: ['-y', '@modelcontextprotocol/server-filesystem', '/workspace'],
  env: {
    // Optional environment variables
    NODE_ENV: 'production',
    LOG_LEVEL: 'info',
  },
};

const client = await createMCPClient(clientConfig);
```

### Environment Variables

```bash
# Enable debug logging
DEBUG=mcp:*

# Increase timeout for slow operations
MCP_TIMEOUT=30000

# Custom data directory
MESH_DATA_DIR=/var/lib/semantic-mesh
```

## Troubleshooting

### Server Not Connecting

**Problem:** Claude Desktop doesn't see MCP server

**Solutions:**
1. Check config path: `~/Library/Application Support/Claude/claude_desktop_config.json`
2. Verify command paths are absolute
3. Check server logs (stderr output)
4. Restart Claude Desktop
5. Test server manually: `node /path/to/server.js`

**Debug:**
```bash
# Test server directly
node mcp-server.js

# Check for errors in Claude Desktop logs
tail -f ~/Library/Logs/Claude/mcp-server-semantic-mesh.log
```

### Tool Execution Fails

**Problem:** Tool returns error or times out

**Solutions:**
1. Verify input schema matches tool requirements
2. Check agent is registered (for agent-specific tools)
3. Ensure mesh is initialized
4. Increase timeout if needed

**Debug:**
```typescript
try {
  const result = await executeTool('mesh_emit_task', params);
} catch (error) {
  console.error('Tool error:', error);
  // Check error.message for details
}
```

### Client Connection Issues

**Problem:** External MCP server won't connect

**Solutions:**
1. Verify server is installed: `npm list -g @modelcontextprotocol/server-*`
2. Test server standalone: `npx @modelcontextprotocol/server-filesystem /tmp`
3. Check command and args are correct
4. Verify permissions on paths

**Debug:**
```typescript
const client = await createMCPClient({
  name: 'test',
  command: 'node',
  args: ['--version'], // Test basic connection
});
```

### Performance Issues

**Problem:** Slow tool execution or high latency

**Solutions:**
1. Reduce `max_events` for context queries
2. Use pagination with `limit` and `offset`
3. Add indexes on frequently queried fields
4. Use semantic queries only when needed
5. Enable HNSW for vector similarity (already enabled)

**Optimization:**
```typescript
// Before: Slow
const all = await executeTool('mesh_query_tasks', { limit: 10000 });

// After: Fast
const page = await executeTool('mesh_query_tasks', {
  limit: 100,
  offset: 0,
});
```

### Schema Validation Errors

**Problem:** Input validation fails

**Solution:** Check Zod schema requirements in `mcp-tools.ts`

**Example:**
```typescript
// Error: task_id must be UUID
await executeTool('mesh_claim_task', {
  task_id: '123', // Wrong: not a UUID
  agent_id: agent_id,
});

// Correct
await executeTool('mesh_claim_task', {
  task_id: '550e8400-e29b-41d4-a716-446655440000', // Valid UUID
  agent_id: agent_id,
});
```

## Best Practices

### 1. Use Semantic Queries Wisely

```typescript
// Good: Specific query
await executeTool('mesh_query_tasks', {
  semantic_query: 'data processing tasks with Python',
  min_similarity: 0.2,
});

// Bad: Too generic
await executeTool('mesh_query_tasks', {
  semantic_query: 'tasks', // Returns too many results
});
```

### 2. Implement Proper Error Handling

```typescript
async function robustToolExecution() {
  try {
    return await executeTool('mesh_emit_task', params);
  } catch (error) {
    if (error.message.includes('validation')) {
      // Handle validation error
      console.error('Invalid parameters:', error);
    } else if (error.message.includes('timeout')) {
      // Handle timeout
      console.error('Operation timed out');
    } else {
      // Handle unknown error
      console.error('Unexpected error:', error);
    }
    throw error;
  }
}
```

### 3. Use Tool Restrictions for Security

```typescript
// Public-facing server: only allow read operations
await startMCPServer(mesh, {
  allowedTools: [
    'mesh_query_tasks',
    'mesh_get_system_state',
    'mesh_build_context',
  ],
});

// Internal server: allow all operations
await startMCPServer(internalMesh, {
  // No restrictions
});
```

### 4. Monitor System State

```typescript
// Periodic health check
setInterval(async () => {
  const state = await executeTool('mesh_get_system_state', {
    include_workload: true,
  });

  if (state.pending_tasks > 100) {
    console.warn('High task backlog:', state.pending_tasks);
  }

  if (state.active_agents === 0) {
    console.error('No active agents!');
  }
}, 60000); // Every minute
```

### 5. Use Ltree Paths for Hierarchy

```typescript
// Parent task
await executeTool('mesh_emit_task', {
  type: 'task_pending',
  data: { description: 'Main project' },
  path: '1',
});

// Subtasks
await executeTool('mesh_emit_task', {
  type: 'task_pending',
  data: { description: 'Phase 1' },
  path: '1.1',
  parent_id: parent_task_id,
});

await executeTool('mesh_emit_task', {
  type: 'task_pending',
  data: { description: 'Phase 2' },
  path: '1.2',
  parent_id: parent_task_id,
});
```

## Additional Resources

- **MCP Specification:** https://modelcontextprotocol.io
- **MCP TypeScript SDK:** https://github.com/modelcontextprotocol/typescript-sdk
- **MCP Inspector:** `npx @modelcontextprotocol/inspector`
- **semantic-mesh Documentation:** https://github.com/terminals-tech/semantic-mesh
- **Example Servers:** https://github.com/modelcontextprotocol/servers

## Support

For issues or questions:
- GitHub Issues: https://github.com/terminals-tech/semantic-mesh/issues
- Discord: [Join our community]
- Email: support@terminals.tech
