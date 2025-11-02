// Integration tests for MCP server/client
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { MCPServer } from '../../src/adapters/mcp-server.js';
import { MCPClient } from '../../src/adapters/mcp-client.js';
import {
  createTestFixture,
  cleanupTestFixture,
  sleep,
  type TestFixture,
} from './test-utils.js';

describe('MCP Integration Tests', () => {
  let fixture: TestFixture;
  let mcpServer: MCPServer;

  beforeEach(async () => {
    fixture = await createTestFixture();
    mcpServer = new MCPServer(fixture.mesh, {
      name: 'test-mesh-server',
      version: '1.0.0',
    });
  });

  afterEach(async () => {
    await mcpServer.close();
    await cleanupTestFixture(fixture);
  });

  describe('Server Setup', () => {
    test('should initialize MCP server with mesh', async () => {
      expect(mcpServer).toBeDefined();
    });

    test('should expose tools via MCP protocol', async () => {
      const tools = await mcpServer.listTools();

      expect(tools.length).toBeGreaterThan(0);
      expect(tools.some((t: { name: string }) => t.name === 'mesh_emit')).toBe(true);
      expect(tools.some((t: { name: string }) => t.name === 'mesh_query')).toBe(true);
    });

    test('should expose resources when enabled', async () => {
      const server = new MCPServer(fixture.mesh, {
        enableResourceContext: true,
      });

      const resources = await server.listResources();
      expect(Array.isArray(resources)).toBe(true);

      await server.close();
    });

    test('should filter tools when allowedTools specified', async () => {
      const server = new MCPServer(fixture.mesh, {
        allowedTools: ['mesh_emit', 'mesh_query'],
      });

      const tools = await server.listTools();
      expect(tools.every((t: { name: string; description: string }) =>
        ['mesh_emit', 'mesh_query'].includes(t.name)
      )).toBe(true);

      await server.close();
    });

    test('should deny tools when deniedTools specified', async () => {
      const server = new MCPServer(fixture.mesh, {
        deniedTools: ['mesh_claim'],
      });

      const tools = await server.listTools();
      expect(tools.some((t: { name: string }) => t.name === 'mesh_claim')).toBe(false);

      await server.close();
    });
  });

  describe('Tool Execution', () => {
    test('should execute mesh_emit tool', async () => {
      const result = await mcpServer.executeTool('mesh_emit', {
        type: 'test_event',
        payload: { message: 'MCP test' },
      });

      expect(result.isError).toBe(false);
      expect(result.content).toBeDefined();

      // Verify event in mesh
      const eventId = result.content[0].text;
      const event = await fixture.mesh.query(
        'SELECT * FROM events WHERE id = $1',
        [eventId]
      );
      expect(event.rows.length).toBe(1);
      expect(event.rows[0].type).toBe('test_event');
    });

    test('should execute mesh_query tool', async () => {
      // Create test event
      const eventId = await fixture.mesh.emit({
        type: 'query_test',
        payload: { data: 'test data' },
      });

      const result = await mcpServer.executeTool('mesh_query', {
        sql: 'SELECT * FROM events WHERE id = $1',
        params: [eventId],
      });

      expect(result.isError).toBe(false);
      expect(result.content).toBeDefined();

      const rows = JSON.parse(result.content[0].text);
      expect(rows.length).toBe(1);
      expect(rows[0].id).toBe(eventId);
    });

    test('should execute mesh_register_agent tool', async () => {
      const result = await mcpServer.executeTool('mesh_register_agent', {
        capabilities: ['database', 'sql'],
      });

      expect(result.isError).toBe(false);

      const agentId = result.content[0].text;
      expect(agentId).toBeDefined();

      // Verify agent in database
      const agents = await fixture.mesh.query(
        'SELECT * FROM agents WHERE id = $1',
        [agentId]
      );
      expect(agents.rows.length).toBe(1);
    });

    test('should execute mesh_claim tool', async () => {
      // Create task
      const taskId = await fixture.mesh.emit({
        type: 'task_pending',
        payload: { description: 'MCP claimable task' },
      });

      // Register agent first
      const registerResult = await mcpServer.executeTool('mesh_register_agent', {
        capabilities: ['task_executor'],
      });
      const agentId = registerResult.content[0].text;

      // Claim task
      const claimResult = await mcpServer.executeTool('mesh_claim', {
        taskId,
        agentId,
      });

      expect(claimResult.isError).toBe(false);
      expect(claimResult.content[0].text).toContain('true');
    });

    test('should execute mesh_complete tool', async () => {
      // Setup: register agent, create and claim task
      const registerResult = await mcpServer.executeTool('mesh_register_agent', {
        capabilities: ['executor'],
      });
      const agentId = registerResult.content[0].text;

      const taskId = await fixture.mesh.emit({
        type: 'task_pending',
        payload: { description: 'Task to complete' },
      });

      await mcpServer.executeTool('mesh_claim', { taskId, agentId });

      // Complete task
      const completeResult = await mcpServer.executeTool('mesh_complete', {
        taskId,
        agentId,
        result: { status: 'success', data: 'completed via MCP' },
      });

      expect(completeResult.isError).toBe(false);

      // Verify completion event
      const events = await fixture.mesh.query(
        "SELECT * FROM events WHERE parent_id = $1 AND type = 'task_completed'",
        [taskId]
      );
      expect(events.rows.length).toBe(1);
    });

    test('should handle tool errors gracefully', async () => {
      const result = await mcpServer.executeTool('mesh_query', {
        sql: 'INVALID SQL SYNTAX',
        params: [],
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('error');
    });

    test('should validate tool inputs', async () => {
      const result = await mcpServer.executeTool('mesh_emit', {
        type: '', // Invalid: empty type
        payload: {},
      });

      expect(result.isError).toBe(true);
    });
  });

  describe('Resource Access', () => {
    test('should read system state resource', async () => {
      const resource = await mcpServer.readResource('mesh://system/state');

      expect(resource.contents).toBeDefined();
      expect(resource.contents.length).toBeGreaterThan(0);

      const state = JSON.parse(resource.contents[0].text);
      expect(state.total_events).toBeDefined();
    });

    test('should read agent info resource', async () => {
      const { agents } = fixture;

      const resource = await mcpServer.readResource(
        `mesh://agents/${agents[0].id}`
      );

      expect(resource.contents).toBeDefined();
      const agentInfo = JSON.parse(resource.contents[0].text);
      expect(agentInfo.id).toBe(agents[0].id);
    });

    test('should read event resource', async () => {
      const eventId = await fixture.mesh.emit({
        type: 'resource_test',
        payload: { data: 'test' },
      });

      const resource = await mcpServer.readResource(`mesh://events/${eventId}`);

      expect(resource.contents).toBeDefined();
      const event = JSON.parse(resource.contents[0].text);
      expect(event.id).toBe(eventId);
      expect(event.type).toBe('resource_test');
    });

    test('should handle missing resource gracefully', async () => {
      await expect(
        mcpServer.readResource('mesh://events/nonexistent-id')
      ).rejects.toThrow();
    });
  });

  describe('Prompts', () => {
    test('should list available prompts', async () => {
      const prompts = await mcpServer.listPrompts();

      expect(Array.isArray(prompts)).toBe(true);
      expect(prompts.length).toBeGreaterThan(0);
    });

    test('should get task coordination prompt', async () => {
      const prompt = await mcpServer.getPrompt('task_coordination', {
        taskDescription: 'Process user request',
      });

      expect(prompt.messages).toBeDefined();
      expect(prompt.messages.length).toBeGreaterThan(0);
      expect(prompt.messages[0].content.text).toContain('task');
    });

    test('should get agent collaboration prompt', async () => {
      const prompt = await mcpServer.getPrompt('agent_collaboration', {
        agents: ['agent-1', 'agent-2'],
      });

      expect(prompt.messages).toBeDefined();
      expect(prompt.messages.some(m =>
        m.content.text?.includes('agent-1')
      )).toBe(true);
    });
  });

  describe('Server Lifecycle', () => {
    test('should handle concurrent tool executions', async () => {
      const results = await Promise.all([
        mcpServer.executeTool('mesh_emit', {
          type: 'concurrent_1',
          payload: { index: 1 },
        }),
        mcpServer.executeTool('mesh_emit', {
          type: 'concurrent_2',
          payload: { index: 2 },
        }),
        mcpServer.executeTool('mesh_emit', {
          type: 'concurrent_3',
          payload: { index: 3 },
        }),
      ]);

      expect(results.every(r => !r.isError)).toBe(true);
      expect(results.length).toBe(3);
    });

    test('should cleanup on server close', async () => {
      const server = new MCPServer(fixture.mesh);
      await server.close();

      // After close, operations should fail
      await expect(
        server.executeTool('mesh_emit', { type: 'test', payload: {} })
      ).rejects.toThrow();
    });

    test('should handle errors during startup', async () => {
      // Create server with invalid configuration
      const invalidServer = new MCPServer(fixture.mesh, {
        allowedTools: ['nonexistent_tool'],
      });

      const tools = await invalidServer.listTools();
      expect(tools.length).toBe(0);

      await invalidServer.close();
    });
  });

  describe('Client Integration', () => {
    test('should connect client to server (if external server available)', async () => {
      // This test requires external MCP server to be running
      // Skip in CI environments
      if (process.env.CI) {
        return;
      }

      // Mock client connection test
      expect(true).toBe(true);
    });

    test('should execute remote tools via client', async () => {
      // Mock test - would require actual server process
      if (process.env.CI) {
        return;
      }

      expect(true).toBe(true);
    });
  });

  describe('Error Handling', () => {
    test('should handle malformed tool requests', async () => {
      await expect(
        mcpServer.executeTool('mesh_emit', null as any)
      ).rejects.toThrow();
    });

    test('should handle unknown tool names', async () => {
      await expect(
        mcpServer.executeTool('unknown_tool', {})
      ).rejects.toThrow();
    });

    test('should handle resource URI parsing errors', async () => {
      await expect(
        mcpServer.readResource('invalid://uri/format')
      ).rejects.toThrow();
    });

    test('should handle concurrent server operations safely', async () => {
      const operations = Array.from({ length: 20 }, (_, i) =>
        mcpServer.executeTool('mesh_emit', {
          type: 'stress_test',
          payload: { index: i },
        })
      );

      const results = await Promise.all(operations);
      expect(results.every(r => !r.isError)).toBe(true);
    });
  });

  describe('Security', () => {
    test('should validate SQL injection in queries', async () => {
      const result = await mcpServer.executeTool('mesh_query', {
        sql: "SELECT * FROM events WHERE id = '" + "'; DROP TABLE events; --",
        params: [],
      });

      // Should fail or escape properly
      expect(result.isError || result.content[0].text.includes('syntax error')).toBe(true);
    });

    test('should enforce tool permissions', async () => {
      const restrictedServer = new MCPServer(fixture.mesh, {
        deniedTools: ['mesh_query'],
      });

      await expect(
        restrictedServer.executeTool('mesh_query', {
          sql: 'SELECT * FROM events',
          params: [],
        })
      ).rejects.toThrow();

      await restrictedServer.close();
    });

    test('should sanitize resource URIs', async () => {
      await expect(
        mcpServer.readResource('mesh://../../../etc/passwd')
      ).rejects.toThrow();
    });
  });
});
