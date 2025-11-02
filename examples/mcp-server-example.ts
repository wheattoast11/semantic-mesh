#!/usr/bin/env node
/**
 * MCP Server Example - Expose semantic-mesh as Model Context Protocol server
 *
 * This example demonstrates how to start a semantic-mesh MCP server that can be
 * used by MCP-compatible clients like Claude Desktop, VS Code, etc.
 *
 * Usage:
 * 1. Run directly: npx tsx examples/mcp-server-example.ts
 * 2. Configure in Claude Desktop config:
 *    {
 *      "mcpServers": {
 *        "semantic-mesh": {
 *          "command": "npx",
 *          "args": ["tsx", "/path/to/examples/mcp-server-example.ts"]
 *        }
 *      }
 *    }
 */

import { MeshBuilder } from '../src/core/builder.js';
import { startMCPServer } from '../src/adapters/mcp-server.js';

async function main() {
  try {
    // Initialize mesh with in-memory storage for demo
    console.error('Initializing semantic mesh...');
    const mesh = await new MeshBuilder()
      .withMemoryStorage()
      .withLocalEmbeddings()
      .build();

    console.error('Mesh initialized successfully');

    // Seed with sample data for demonstration
    await seedMesh(mesh);

    // Start MCP server (stdio transport for Claude Desktop integration)
    console.error('Starting MCP server...');
    await startMCPServer(mesh, {
      name: 'semantic-mesh',
      version: '0.1.0',
      enableResourceContext: true,
      enablePrompts: true,
      // Optional: restrict tools
      // allowedTools: ['mesh_emit_task', 'mesh_query_tasks', 'mesh_get_system_state'],
      // deniedTools: ['mesh_register_agent'],
    });

    console.error('MCP server ready! Listening on stdio...');
    console.error('Tools available:');
    console.error('  - mesh_emit_task: Submit task to mesh');
    console.error('  - mesh_query_tasks: Query tasks by pattern');
    console.error('  - mesh_get_system_state: Get mesh status');
    console.error('  - mesh_register_agent: Register new agent');
    console.error('  - mesh_claim_task: Claim a task');
    console.error('  - mesh_complete_task: Complete a task');
    console.error('  - mesh_fail_task: Mark task as failed');
    console.error('  - mesh_build_context: Build semantic context');
    console.error('');
    console.error('Resources available:');
    console.error('  - mesh://system/state: System metrics');
    console.error('  - mesh://events/recent: Recent events');
    console.error('  - mesh://agents/active: Active agents');
    console.error('');
    console.error('Prompts available:');
    console.error('  - coordinate_agents: Multi-agent coordination');
    console.error('  - decompose_task: Task decomposition');
    console.error('  - query_context: Semantic context query');

    // Keep process alive
    process.on('SIGINT', async () => {
      console.error('\nShutting down MCP server...');
      await mesh.close();
      process.exit(0);
    });
  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

/**
 * Seed mesh with sample data for demonstration
 */
async function seedMesh(mesh: any) {
  console.error('Seeding sample data...');

  // Create sample tasks
  await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Analyze customer sentiment from support tickets',
      priority: 'high',
      requirements: ['NLP', 'data analysis'],
    },
    path: '1',
  });

  await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Generate quarterly financial report',
      priority: 'medium',
      requirements: ['accounting', 'reporting'],
    },
    path: '2',
  });

  await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Optimize database query performance',
      priority: 'low',
      requirements: ['database', 'SQL', 'performance'],
    },
    path: '3',
  });

  // Create completed task for context
  const completedTaskId = await mesh.emit({
    type: 'task_completed',
    payload: {
      description: 'Setup CI/CD pipeline',
      result: 'Successfully configured GitHub Actions',
    },
    path: '4',
  });

  console.error(`Seeded 4 sample tasks (1 completed: ${completedTaskId})`);
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export { main };
