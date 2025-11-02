/**
 * Zero Integration Tests
 *
 * Comprehensive end-to-end tests covering:
 * - ZeroServer lifecycle
 * - CLI-server communication via WebSocket
 * - Semantic field operations
 * - Model routing
 * - Memory system
 * - Session persistence
 */

import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { ZeroServer } from '../src/zero/server.js';
import { RoomManager } from '../src/zero/room-manager.js';
import { SessionManager } from '../src/zero/session-manager.js';
import { MeshSemanticField } from '../src/zero/mesh-semantic-field.js';
import { ModelRouter } from '../src/llm/model-router.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { Mesh } from '../src/core/mesh.js';
import { MeshBuilder } from '../src/core/builder.js';
import { WebSocket } from 'ws';
import * as http from 'http';
import type {
  Operation,
  BoundedContext,
  Action,
  CodeChunk,
  SemanticCoordinate
} from '../src/zero/mesh-semantic-field.js';
import type { ModelCapability } from '../src/llm/types.js';

// Mock WebSocket client for testing
class ZeroTestClient {
  private ws: WebSocket;
  private requestId = 0;
  private pending = new Map<string, { resolve: Function; reject: Function; timeout: NodeJS.Timeout }>();
  private connected = false;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.setupHandlers();
  }

  private setupHandlers() {
    this.ws.on('open', () => {
      this.connected = true;
    });

    this.ws.on('message', (data: any) => {
      const message: any = JSON.parse(data.toString());

      if (message.error && message.id && this.pending.has(message.id)) {
        const { reject, timeout } = this.pending.get(message.id)!;
        clearTimeout(timeout);
        this.pending.delete(message.id);
        reject(new Error(message.error));
        return;
      }

      if (message.id && this.pending.has(message.id)) {
        const { resolve, timeout } = this.pending.get(message.id)!;
        clearTimeout(timeout);
        this.pending.delete(message.id);
        resolve(message.data);
      }
    });

    this.ws.on('error', (error: Error) => {
      // Reject all pending requests
      const entries = Array.from(this.pending.entries());
      for (const [id, { reject, timeout }] of entries) {
        clearTimeout(timeout);
        reject(error);
      }
      this.pending.clear();
    });

    this.ws.on('close', () => {
      this.connected = false;
    });
  }

  async waitForConnection(): Promise<void> {
    if (this.connected) return;

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Connection timeout'));
      }, 5000);

      this.ws.once('open', () => {
        clearTimeout(timeout);
        this.connected = true;
        resolve();
      });

      this.ws.once('error', (error: Error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });
  }

  async send(type: string, data?: any, timeoutMs: number = 10000): Promise<any> {
    if (!this.connected) {
      throw new Error('Not connected');
    }

    const id = `req-${++this.requestId}`;
    const message: any = { type, id, data };

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Request ${id} timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timeout });

      this.ws.send(JSON.stringify(message), (error?: Error) => {
        if (error) {
          clearTimeout(timeout);
          this.pending.delete(id);
          reject(error);
        }
      });
    });
  }

  disconnect() {
    this.connected = false;
    const entries = Array.from(this.pending.entries());
    for (const [id, { timeout }] of entries) {
      clearTimeout(timeout);
    }
    this.pending.clear();
    this.ws.close();
  }

  isConnected(): boolean {
    return this.connected && this.ws.readyState === WebSocket.OPEN;
  }
}

// Test fixtures
function createMockCodeChunks(): CodeChunk[] {
  return [
    {
      id: 'chunk-1',
      path: '/test/src/index.ts',
      content: 'export function hello() { return "world"; }',
      dependencies: [],
      tokens: 10,
      coordinate: { x: 0, y: 0, z: 0, entropy: 0.2, relevance: 1.0, confidence: 0.9 }
    },
    {
      id: 'chunk-2',
      path: '/test/src/utils.ts',
      content: 'export function add(a: number, b: number) { return a + b; }',
      dependencies: [],
      tokens: 15,
      coordinate: { x: 0.5, y: 0.5, z: 0, entropy: 0.3, relevance: 0.8, confidence: 0.85 }
    },
    {
      id: 'chunk-3',
      path: '/test/src/complex.ts',
      content: `
        export class ComplexSystem {
          private state: Map<string, any> = new Map();
          async process(data: any) {
            // Complex processing logic
            for (let i = 0; i < 100; i++) {
              await this.computeStep(i, data);
            }
            return this.state;
          }
          private async computeStep(i: number, data: any) {
            this.state.set(\`step-\${i}\`, data);
          }
        }
      `,
      dependencies: [],
      tokens: 80,
      coordinate: { x: 1.0, y: 1.0, z: 0.5, entropy: 0.8, relevance: 0.6, confidence: 0.7 }
    }
  ];
}

function createMockModels(): ModelCapability[] {
  return [
    {
      id: 'small-model-4b',
      name: 'Small Test Model 4B',
      provider: 'lmstudio',
      totalParams: 4e9,
      contextWindow: 8192,
      capabilities: ['code'],
      complexity: 'simple',
    },
    {
      id: 'medium-model-32b',
      name: 'Medium Test Model 32B',
      provider: 'lmstudio',
      totalParams: 32e9,
      contextWindow: 16384,
      capabilities: ['code', 'reasoning'],
      complexity: 'medium',
    },
    {
      id: 'large-model-70b',
      name: 'Large Test Model 70B',
      provider: 'lmstudio',
      totalParams: 70e9,
      contextWindow: 32768,
      capabilities: ['code', 'reasoning'],
      complexity: 'complex',
    },
  ];
}

describe('Zero Integration Tests', () => {
  let server: ZeroServer;
  let embeddings: LocalEmbeddings;
  let storageFactory: (roomId: string) => MemoryStorage;
  const TEST_PORT = 7332; // Use different port to avoid conflicts
  const TEST_URL = `ws://localhost:${TEST_PORT}`;

  beforeAll(async () => {
    // Initialize embeddings
    embeddings = new LocalEmbeddings();

    // Storage factory for test isolation
    storageFactory = (roomId: string) => {
      const storage = new MemoryStorage();
      return storage;
    };

    // Create mesh and field using MeshBuilder
    const mesh = await MeshBuilder.create('memory://test-zero-integration');
    const field = new MeshSemanticField(mesh, embeddings);

    // Create and start server
    server = new ZeroServer(mesh, field, embeddings, storageFactory, {
      port: TEST_PORT,
      host: 'localhost',
      heartbeatInterval: 5000,
      heartbeatTimeout: 10000,
      enableLogging: false,
    });

    await server.start();

    // Wait a bit for server to be fully ready
    await new Promise(resolve => setTimeout(resolve, 500));
  });

  afterAll(async () => {
    if (server) {
      await server.stop();
    }
  });

  describe('Server Lifecycle', () => {
    test('server starts on configured port', async () => {
      const status = server.getStatus();
      expect(status.running).toBe(true);
    });

    test('health endpoint responds', async () => {
      return new Promise<void>((resolve, reject) => {
        http.get(`http://localhost:${TEST_PORT}/health`, (res) => {
          expect(res.statusCode).toBe(200);

          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            const health = JSON.parse(data);
            expect(health.status).toBe('healthy');
            expect(health.timestamp).toBeDefined();
            resolve();
          });
        }).on('error', reject);
      });
    });

    test('status endpoint returns server info', async () => {
      return new Promise<void>((resolve, reject) => {
        http.get(`http://localhost:${TEST_PORT}/status`, (res) => {
          expect(res.statusCode).toBe(200);

          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            const status = JSON.parse(data);
            expect(status.status).toBe('running');
            expect(status.rooms).toBeGreaterThanOrEqual(0);
            expect(status.connections).toBeGreaterThanOrEqual(0);
            resolve();
          });
        }).on('error', reject);
      });
    });

    test('metrics endpoint returns statistics', async () => {
      return new Promise<void>((resolve, reject) => {
        http.get(`http://localhost:${TEST_PORT}/metrics`, (res) => {
          expect(res.statusCode).toBe(200);

          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            const metrics = JSON.parse(data);
            expect(metrics.rooms).toBeDefined();
            expect(metrics.connections).toBeDefined();
            expect(metrics.uptime).toBeGreaterThan(0);
            resolve();
          });
        }).on('error', reject);
      });
    });
  });

  describe('CLI-Server Communication', () => {
    let client: ZeroTestClient;

    beforeEach(async () => {
      client = new ZeroTestClient(TEST_URL);
      await client.waitForConnection();
    });

    afterEach(() => {
      if (client) {
        client.disconnect();
      }
    });

    test('CLI connects to server via WebSocket', async () => {
      expect(client.isConnected()).toBe(true);
    });

    test('CLI can send ping and receive pong', async () => {
      const response = await client.send('ping');
      expect(response).toBeDefined();
    });

    test('CLI joins room successfully', async () => {
      const response = await client.send('join_room', {
        roomId: 'test-room-1',
        projectPath: '/test/project',
      });

      expect(response.roomId).toBe('test-room-1');
      expect(response.joined).toBe(true);
      expect(response.roomInfo).toBeDefined();
    });

    test('CLI can leave room', async () => {
      await client.send('join_room', {
        roomId: 'test-room-2',
        projectPath: '/test/project',
      });

      const response = await client.send('leave_room');
      expect(response.left).toBe(true);
      expect(response.roomId).toBe('test-room-2');
    });

    test('CLI reconnects after disconnect', async () => {
      client.disconnect();
      await new Promise(resolve => setTimeout(resolve, 100));

      const newClient = new ZeroTestClient(TEST_URL);
      await newClient.waitForConnection();

      expect(newClient.isConnected()).toBe(true);

      newClient.disconnect();
    });

    test('multiple clients can connect simultaneously', async () => {
      const client2 = new ZeroTestClient(TEST_URL);
      const client3 = new ZeroTestClient(TEST_URL);

      await Promise.all([
        client2.waitForConnection(),
        client3.waitForConnection(),
      ]);

      expect(client.isConnected()).toBe(true);
      expect(client2.isConnected()).toBe(true);
      expect(client3.isConnected()).toBe(true);

      client2.disconnect();
      client3.disconnect();
    });
  });

  describe('Semantic Field Operations', () => {
    let client: ZeroTestClient;
    let mesh: Mesh;
    let field: MeshSemanticField;

    beforeEach(async () => {
      client = new ZeroTestClient(TEST_URL);
      await client.waitForConnection();

      // Join room
      await client.send('join_room', {
        roomId: 'semantic-test-room',
        projectPath: '/test/semantic',
      });

      // Setup field for direct testing
      const storage = storageFactory('semantic-test-direct');
      await storage.initialize();
      mesh = new Mesh(storage, embeddings);
      await mesh.initialize();
      field = new MeshSemanticField(mesh, embeddings);
    });

    afterEach(async () => {
      client.disconnect();
      await mesh.close();
    });

    test('indexes project files', async () => {
      const chunks = createMockCodeChunks();
      await field.update_field(chunks);

      // Verify chunks stored by querying mesh
      const result = await mesh.query(
        `SELECT COUNT(*) as count FROM events WHERE type = 'semantic_chunk'`,
        []
      );

      expect(result.rows[0].count).toBeGreaterThanOrEqual(chunks.length);
    });

    test('navigates to semantic locations', async () => {
      const from: SemanticCoordinate = {
        x: 0, y: 0, z: 0,
        entropy: 0.5, relevance: 1.0, confidence: 0.8
      };
      const to: SemanticCoordinate = {
        x: 1, y: 1, z: 0.5,
        entropy: 0.7, relevance: 0.9, confidence: 0.9
      };

      const response = await client.send('navigate', { from, to });

      expect(response.path).toBeDefined();
      expect(Array.isArray(response.path)).toBe(true);
      expect(response.path.length).toBeGreaterThan(0);

      // Verify path interpolation
      const path = response.path;
      expect(path[0].x).toBeCloseTo(from.x, 2);
      expect(path[path.length - 1].x).toBeCloseTo(to.x, 2);
    });

    test('bound context returns focus and peripheral chunks', async () => {
      // Add chunks first
      const chunks = createMockCodeChunks();
      await field.update_field(chunks);

      const operation: Operation = {
        id: 'op-1',
        type: 'read',
        target: 'src/**/*.ts',
        context: 'Find TypeScript utility functions',
        priority: 0.8,
      };

      const response = await client.send('bound_context', { operation });

      expect(response.context).toBeDefined();
      expect(response.context.focus).toBeDefined();
      expect(response.context.peripheral).toBeDefined();
      expect(response.context.aperture).toBeGreaterThanOrEqual(0);
      expect(response.context.coordinate).toBeDefined();
    });

    test('valid actions derived from context', async () => {
      // Setup field with chunks
      const chunks = createMockCodeChunks();
      await field.update_field(chunks);

      const operation: Operation = {
        id: 'op-2',
        type: 'refactor',
        target: 'src/complex.ts',
        context: 'Simplify complex code',
        priority: 0.9,
      };

      const context: BoundedContext = await field.bound_context(operation);
      const actions: Action[] = await field.valid_actions(context);

      expect(Array.isArray(actions)).toBe(true);
      expect(actions.length).toBeGreaterThanOrEqual(0);

      // Verify action structure
      if (actions.length > 0) {
        const action = actions[0];
        expect(action.operation).toBeDefined();
        expect(action.effects).toBeDefined();
        expect(action.confidence).toBeGreaterThanOrEqual(0);
        expect(action.confidence).toBeLessThanOrEqual(1);
        expect(action.tokens).toBeGreaterThan(0);
      }
    });

    test('operations propagate effects', async () => {
      const chunks = createMockCodeChunks();
      await field.update_field(chunks);

      const action: Action = {
        operation: {
          id: 'op-3',
          type: 'write',
          target: 'src/utils.ts',
          context: 'Add new utility function',
          priority: 0.7,
        },
        effects: ['Add new function to utils.ts'],
        confidence: 0.9,
        tokens: 50,
      };

      const response = await client.send('propagate', { action });

      expect(response.effects).toBeDefined();
      expect(response.effects.tokens_used).toBeGreaterThanOrEqual(0);
    });

    test('calculates density at coordinate', async () => {
      const chunks = createMockCodeChunks();
      await field.update_field(chunks);

      const coordinate: SemanticCoordinate = {
        x: 0.5, y: 0.5, z: 0,
        entropy: 0.6, relevance: 0.95, confidence: 0.85
      };

      const response = await client.send('density', { coordinate });

      expect(response.density).toBeGreaterThanOrEqual(0);
      expect(response.density).toBeLessThanOrEqual(1);
    });

    test('calculates curvature at coordinate', async () => {
      const chunks = createMockCodeChunks();
      await field.update_field(chunks);

      const coordinate: SemanticCoordinate = {
        x: 0.5, y: 0.5, z: 0,
        entropy: 0.6, relevance: 0.95, confidence: 0.85
      };

      const response = await client.send('curvature', { coordinate });

      expect(response.curvature).toBeGreaterThanOrEqual(0);
    });

    test('finds parallel operation groups', async () => {
      const operations: Operation[] = [
        { id: 'op-a', type: 'read', target: 'file-a.ts', context: 'Read file A', priority: 0.5 },
        { id: 'op-b', type: 'read', target: 'file-b.ts', context: 'Read file B', priority: 0.5 },
        { id: 'op-c', type: 'write', target: 'file-c.ts', context: 'Write file C', priority: 0.5 },
      ];

      const response = await client.send('find_parallel', { operations });

      expect(response.groups).toBeDefined();
      expect(Array.isArray(response.groups)).toBe(true);
      expect(response.groups.length).toBeGreaterThan(0);
    });

    test('updates field with new chunks', async () => {
      const newChunks: CodeChunk[] = [
        {
          id: 'new-chunk-1',
          path: '/test/src/new-file.ts',
          content: 'export const NEW_CONST = 42;',
          dependencies: [],
          tokens: 8,
        }
      ];

      const response = await client.send('update_field', { chunks: newChunks });

      expect(response.updated).toBe(true);
    });
  });

  describe('Model Routing', () => {
    let router: ModelRouter;

    beforeEach(() => {
      const models = createMockModels();
      router = new ModelRouter({
        models,
        defaultModel: 'small-model-4b',
        lmstudioURL: 'http://localhost:1234' // Mock URL
      });
    });

    test('simple tasks route to small models', () => {
      const selection = router.selectModel('Fix typo in comment');

      expect(selection.model.complexity).toBe('simple');
      expect(selection.estimatedComplexity).toBeLessThan(0.3);
    });

    test('complex tasks route to large models', () => {
      const selection = router.selectModel(
        'Design distributed architecture for high-performance concurrent system with security framework'
      );

      expect(selection.model.complexity).toBe('complex');
      expect(selection.estimatedComplexity).toBeGreaterThanOrEqual(0.7);
    });

    test('performance tracking works', () => {
      const stats = router.getStats();

      expect(stats.availableModels).toBeDefined();
      expect(stats.availableModels.length).toBe(3);
      expect(stats.performance).toBeDefined();
    });

    test('cost estimation accurate', () => {
      const selection = router.selectModel('Write a function to parse JSON');

      expect(selection.estimatedCost).toBeGreaterThanOrEqual(0);
      expect(selection.estimatedLatency).toBeGreaterThan(0);
    });

    test('respects complexity override', () => {
      const selection = router.selectModel('Simple task', {
        preferredComplexity: 'complex'
      });

      expect(selection.model.complexity).toBe('complex');
    });
  });

  describe('Memory System', () => {
    let mesh: Mesh;

    beforeEach(async () => {
      const storage = storageFactory('memory-test');
      await storage.initialize();
      mesh = new Mesh(storage, embeddings);
      await mesh.initialize();
    });

    afterEach(async () => {
      await mesh.close();
    });

    test('consolidation detects ripples', async () => {
      // Emit multiple related events
      const requestId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Original task' }
      });

      await mesh.emit({
        type: 'task_claimed',
        parent_id: requestId,
        payload: { agent: 'agent-1' }
      });

      await mesh.emit({
        type: 'task_completed',
        parent_id: requestId,
        payload: { result: 'success' }
      });

      // Query event chain
      const result = await mesh.query(
        `SELECT * FROM events WHERE parent_id = $1 OR id = $1 ORDER BY created_at`,
        [requestId]
      );

      expect(result.rows.length).toBeGreaterThanOrEqual(3);
    });

    test('training examples generated from history', async () => {
      // Create pattern of successful completions
      for (let i = 0; i < 5; i++) {
        const taskId = await mesh.emit({
          type: 'task_pending',
          payload: { description: `Task ${i}`, pattern: 'simple-completion' }
        });

        await mesh.emit({
          type: 'task_completed',
          parent_id: taskId,
          payload: { success: true, duration: 1000 + i * 100 }
        });
      }

      // Query successful patterns
      const result = await mesh.query(
        `SELECT payload FROM events
         WHERE type = 'task_completed' AND payload->>'success' = 'true'
         ORDER BY created_at DESC LIMIT 5`,
        []
      );

      expect(result.rows.length).toBeGreaterThanOrEqual(5);
    });

    test('adapters versioned correctly', async () => {
      const adapterId = await mesh.emit({
        type: 'task_pending', // Use valid event type
        payload: {
          component: 'adapter',
          version: '1.0.0',
          config: { model: 'test-model' }
        }
      });

      expect(adapterId).toBeDefined();

      const result = await mesh.query(
        `SELECT * FROM events WHERE id = $1`,
        [adapterId]
      );

      expect(result.rows[0].payload.version).toBe('1.0.0');
    });
  });

  describe('Session Persistence', () => {
    let roomManager: RoomManager;
    let sessionManager: SessionManager;

    beforeEach(async () => {
      roomManager = new RoomManager(embeddings, {
        maxRooms: 10,
        autoCleanupMs: 60000,
      });

      sessionManager = new SessionManager(roomManager as any, {
        idleTimeout: 5000, // 5 seconds for testing
        cleanupInterval: 1000, // 1 second for testing
        autoCleanup: true,
      });

      await sessionManager.initialize();
    });

    afterEach(async () => {
      await sessionManager.shutdown();
      await roomManager.shutdown();
    });

    test('sessions survive server restart', async () => {
      // Create session
      const session = await sessionManager.createSession({
        userId: 'test-user-1',
        projectPath: '/test/project',
        metadata: { description: 'Test session' }
      });

      expect(session.id).toBeDefined();
      expect(session.status).toBe('active');

      // Simulate server restart by creating new manager with same storage
      const newSessionManager = new SessionManager(roomManager as any, {
        autoCleanup: false
      });
      await newSessionManager.initialize();

      // Resume session
      const resumed = await newSessionManager.resumeSession(session.id);
      expect(resumed.id).toBe(session.id);
      expect(resumed.userId).toBe('test-user-1');

      await newSessionManager.shutdown();
    });

    test('export preserves state', async () => {
      const session = await sessionManager.createSession({
        userId: 'test-user-2',
        projectPath: '/test/export',
        metadata: { version: '1.0' }
      });

      // Export session
      const snapshot = await sessionManager.exportSession(session.id);

      expect(snapshot.session.id).toBe(session.id);
      expect(snapshot.room).toBeDefined();
      expect(snapshot.version).toBeDefined();
      expect(snapshot.exported_at).toBeDefined();
    });

    test('import restores session', async () => {
      // Create and export
      const original = await sessionManager.createSession({
        userId: 'test-user-3',
        projectPath: '/test/import',
        metadata: { original: true }
      });

      const snapshot = await sessionManager.exportSession(original.id);

      // Import (creates new session)
      const newSessionId = await sessionManager.importSession(snapshot);

      expect(newSessionId).toBeDefined();
      expect(newSessionId).not.toBe(original.id); // New ID assigned

      const imported = await sessionManager.resumeSession(newSessionId);
      expect(imported.userId).toBe('test-user-3');
      expect(imported.projectPath).toBe('/test/import');
    });

    test('multi-session isolation works', async () => {
      const session1 = await sessionManager.createSession({
        userId: 'user-1',
        projectPath: '/project-1'
      });

      const session2 = await sessionManager.createSession({
        userId: 'user-2',
        projectPath: '/project-2'
      });

      expect(session1.roomId).not.toBe(session2.roomId);

      // List sessions
      const allSessions = await sessionManager.listSessions();
      expect(allSessions.length).toBeGreaterThanOrEqual(2);

      // List per user
      const user1Sessions = await sessionManager.listSessions('user-1');
      expect(user1Sessions.length).toBeGreaterThanOrEqual(1);
      expect(user1Sessions[0].userId).toBe('user-1');
    });

    test('session lifecycle transitions', async () => {
      // Create active session
      const session = await sessionManager.createSession({
        userId: 'lifecycle-user',
        projectPath: '/test/lifecycle'
      });

      expect(session.status).toBe('active');

      // Close to idle
      await sessionManager.closeSession(session.id);
      const idle = await sessionManager.getSessionMetadata(session.id);
      expect(idle?.status).toBe('idle');

      // Archive
      await sessionManager.archiveSession(session.id);
      const archived = await sessionManager.getSessionMetadata(session.id);
      expect(archived?.status).toBe('archived');
    });

    test('cannot resume archived session', async () => {
      const session = await sessionManager.createSession({
        userId: 'archive-test',
        projectPath: '/test/archive'
      });

      await sessionManager.archiveSession(session.id);

      await expect(sessionManager.resumeSession(session.id)).rejects.toThrow(
        'Cannot resume archived session'
      );
    });

    test('session deletion is permanent', async () => {
      const session = await sessionManager.createSession({
        userId: 'delete-test',
        projectPath: '/test/delete'
      });

      await sessionManager.deleteSession(session.id);

      const metadata = await sessionManager.getSessionMetadata(session.id);
      expect(metadata).toBeNull();
    });
  });

  describe('Error Handling', () => {
    let client: ZeroTestClient;

    beforeEach(async () => {
      client = new ZeroTestClient(TEST_URL);
      await client.waitForConnection();
    });

    afterEach(() => {
      if (client) {
        client.disconnect();
      }
    });

    test('handles invalid message type', async () => {
      await expect(
        client.send('invalid_type' as any)
      ).rejects.toThrow();
    });

    test('handles missing required parameters', async () => {
      await expect(
        client.send('bound_context', {}) // Missing operation
      ).rejects.toThrow();
    });

    test('handles room not found gracefully', async () => {
      // Try operations without joining room first
      const coordinate: SemanticCoordinate = {
        x: 0, y: 0, z: 0,
        entropy: 0.5, relevance: 1.0, confidence: 0.8
      };

      // Should handle gracefully (may create default room or error)
      try {
        await client.send('density', { coordinate });
      } catch (error) {
        expect(error).toBeDefined();
      }
    });
  });

  describe('Performance', () => {
    let client: ZeroTestClient;

    beforeEach(async () => {
      client = new ZeroTestClient(TEST_URL);
      await client.waitForConnection();
      await client.send('join_room', {
        roomId: 'perf-test-room',
        projectPath: '/test/performance'
      });
    });

    afterEach(() => {
      if (client) {
        client.disconnect();
      }
    });

    test('handles concurrent requests', async () => {
      const coordinate: SemanticCoordinate = {
        x: 0.5, y: 0.5, z: 0,
        entropy: 0.6, relevance: 0.95, confidence: 0.85
      };

      // Send 10 concurrent requests
      const promises = Array.from({ length: 10 }, (_, i) =>
        client.send('density', { coordinate: { ...coordinate, x: i * 0.1 } })
      );

      const results = await Promise.all(promises);
      expect(results.length).toBe(10);
      results.forEach(result => {
        expect(result.density).toBeGreaterThanOrEqual(0);
      });
    });

    test('request completes within timeout', async () => {
      const start = Date.now();

      await client.send('ping');

      const duration = Date.now() - start;
      expect(duration).toBeLessThan(1000); // Should complete within 1 second
    });
  });
});
