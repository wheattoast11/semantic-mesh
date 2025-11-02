#!/usr/bin/env node
/**
 * MCP Client Example - Connect to external MCP servers and use their tools
 *
 * This example demonstrates how semantic-mesh agents can use tools from external
 * MCP-compatible servers (filesystem, database, APIs, etc.).
 *
 * Prerequisites:
 * - Install MCP servers you want to connect to
 * - Example servers: @modelcontextprotocol/server-filesystem,
 *                    @modelcontextprotocol/server-postgres,
 *                    @modelcontextprotocol/server-fetch
 *
 * Usage: npx tsx examples/mcp-client-example.ts
 */

import { MeshBuilder } from '../src/core/builder.js';
import { Agent } from '../src/core/agent.js';
import {
  createMCPClientRegistry,
  MCPClient,
} from '../src/adapters/mcp-client.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

async function main() {
  console.log('=== MCP Client Example ===\n');

  // Initialize mesh
  console.log('1. Initializing semantic mesh...');
  const mesh = await new MeshBuilder()
    .withMemoryStorage()
    .withLocalEmbeddings()
    .build();

  console.log('   ✓ Mesh initialized\n');

  // Connect to external MCP servers
  console.log('2. Connecting to external MCP servers...');

  const registry = await createMCPClientRegistry([
    // Example: Filesystem MCP server
    // Install: npm install -g @modelcontextprotocol/server-filesystem
    // {
    //   name: 'filesystem',
    //   command: 'npx',
    //   args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'],
    // },

    // Example: Custom demo server (you'd need to create this)
    {
      name: 'demo-server',
      command: 'node',
      args: ['./demo-mcp-server.js'], // This would be a simple demo server
    },
  ]);

  console.log(`   ✓ Connected to ${registry.getClientCount()} MCP servers\n`);

  // Discover available tools
  console.log('3. Discovering available tools...');
  const allTools = registry.getAllAvailableTools();

  if (allTools.length === 0) {
    console.log('   ⚠ No tools discovered. Make sure MCP servers are running.');
    console.log('   This example works best with external MCP servers installed.\n');
  } else {
    console.log(`   ✓ Found ${allTools.length} tools:\n`);
    for (const tool of allTools) {
      console.log(`     - ${tool.name} (from ${tool.serverName})`);
      console.log(`       ${tool.description}\n`);
    }
  }

  // Create agent that uses external tools
  console.log('4. Creating agent with external tool access...');
  const agent = new Agent(mesh, {
    capabilities: 'I can coordinate tasks and use external tools from MCP servers',
    metadata: { has_mcp_access: true },
  });
  await agent.register();
  console.log(`   ✓ Agent registered: ${agent.id}\n`);

  // Example 1: Search for specific tools
  console.log('5. Example: Search for tools...');
  const fileTools = registry.searchTools('file');
  console.log(`   Found ${fileTools.length} file-related tools\n`);

  // Example 2: Use external tool (if available)
  if (allTools.length > 0) {
    console.log('6. Example: Execute external tool...');

    try {
      // Try to execute first available tool with sample params
      const tool = allTools[0];
      console.log(`   Executing: ${tool.name}`);

      // Note: In real usage, you'd construct appropriate params based on tool schema
      const result = await registry.executeTool(tool.name, {});

      console.log('   Result:', JSON.stringify(result, null, 2));
    } catch (error) {
      console.log(`   ⚠ Tool execution failed: ${error}`);
    }
  }

  // Example 3: Agent workflow with external tools
  console.log('\n7. Example: Agent workflow using external tools...');

  await demonstrateAgentWorkflow(mesh, agent, registry);

  // Cleanup
  console.log('\n8. Cleaning up...');
  await registry.disconnectAll();
  await mesh.close();

  console.log('   ✓ Done!\n');
}

/**
 * Demonstrate agent workflow that combines mesh operations with external tools
 */
async function demonstrateAgentWorkflow(
  mesh: any,
  agent: any,
  registry: any
) {
  console.log('   Workflow: Coordinate task with external tool support\n');

  // Step 1: Emit task
  console.log('   [1/4] Emitting task to mesh...');
  const taskId = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Process data using external tools',
      requires_external_tools: true,
    },
  });
  console.log(`         Task ID: ${taskId}`);

  // Step 2: Query available external tools
  console.log('   [2/4] Checking available external tools...');
  const tools = registry.getAllAvailableTools();
  console.log(`         Available: ${tools.length} external tools`);

  // Step 3: Claim task
  console.log('   [3/4] Agent claiming task...');
  try {
    await agent.claim(taskId);
    console.log('         ✓ Task claimed');

    // Step 4: Complete task (with external tool results if available)
    console.log('   [4/4] Completing task...');

    let externalToolResults: Record<string, any> = {};

    if (tools.length > 0) {
      console.log('         (Simulating external tool usage)');
      externalToolResults = {
        external_tools_used: tools.map(t => t.name),
        external_tools_available: true,
      };
    }

    await agent.complete(taskId, {
      status: 'success',
      external_tool_results: externalToolResults,
    });

    console.log('         ✓ Task completed');
  } catch (error) {
    console.log(`         ⚠ Error: ${error}`);
  }
}

/**
 * Example: Create a simple demo MCP server for testing
 * (You would save this as demo-mcp-server.js)
 */
function printDemoServerCode() {
  console.log('\n=== Demo Server Code (demo-mcp-server.js) ===\n');
  console.log(`
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const server = new Server(
  { name: 'demo-server', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

// Register a simple tool
server.setRequestHandler('tools/list', async () => ({
  tools: [
    {
      name: 'demo_echo',
      description: 'Echo back the input',
      inputSchema: {
        type: 'object',
        properties: {
          message: { type: 'string' }
        },
        required: ['message']
      }
    }
  ]
}));

server.setRequestHandler('tools/call', async (request) => {
  const { name, arguments: args } = request.params;

  if (name === 'demo_echo') {
    return {
      content: [
        {
          type: 'text',
          text: \`Echo: \${args.message}\`
        }
      ]
    };
  }

  throw new Error(\`Unknown tool: \${name}\`);
});

const transport = new StdioServerTransport();
server.connect(transport);
  `);
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

export { main, printDemoServerCode };
