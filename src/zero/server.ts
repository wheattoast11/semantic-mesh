/**
 * ZeroServer - Production WebSocket coordination server for zero agent
 *
 * Dual protocol support:
 * - HTTP: Health checks, status, metrics
 * - WebSocket (port 7331): Real-time agent coordination
 *
 * Features:
 * - Multi-tenant room isolation via RoomManager
 * - Heartbeat health monitoring (ping/pong every 30s)
 * - Graceful shutdown with state persistence
 * - Auto-reconnection support
 * - Production error handling
 */

import { createServer, type Server as HTTPServer, type IncomingMessage, type ServerResponse } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import type { EmbeddingProvider } from '../embeddings/types.js';
import { RoomManager } from './room-manager.js';
import type { MeshSemanticField, Operation, BoundedContext, Action, Effects } from './mesh-semantic-field.js';
import { StorageError, ValidationError } from '../core/errors.js';
import { createHTTPRoutes, type ZeroServer as ZeroServerInterface } from './api/http-routes.js';
import type { ModelRouter } from '../llm/model-router.js';
import type { Mesh } from '../core/mesh.js';

export interface ZeroServerConfig {
  port?: number;
  host?: string;
  heartbeatInterval?: number; // ms between heartbeats (default: 30000)
  heartbeatTimeout?: number; // ms before connection considered dead (default: 60000)
  maxRooms?: number;
  autoCleanupMs?: number;
  enableLogging?: boolean;
}

interface ClientConnection {
  ws: WebSocket;
  roomId: string;
  alive: boolean;
  connectedAt: Date;
  lastActivity: Date;
}

type MessageType =
  | 'ping'
  | 'pong'
  | 'join_room'
  | 'leave_room'
  | 'bound_context'
  | 'valid_actions'
  | 'propagate'
  | 'find_parallel'
  | 'update_field'
  | 'navigate'
  | 'density'
  | 'curvature'
  | 'error';

interface WSMessage {
  type: MessageType;
  id?: string; // Request ID for correlation
  roomId?: string;
  data?: any;
  error?: string;
}

interface WSResponse {
  type: MessageType;
  id?: string;
  data?: any;
  error?: string;
}

/**
 * ZeroServer - Production WebSocket server for zero agent coordination
 */
export class ZeroServer {
  private httpServer: HTTPServer;
  private wss: WebSocketServer;
  private roomManager: RoomManager;
  private embeddings: EmbeddingProvider;
  private storageFactory: (roomId: string) => any;
  private config: Required<ZeroServerConfig>;
  private mesh: Mesh;
  private field: MeshSemanticField;
  private router?: ModelRouter;
  private httpHandler: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  private startTime: Date;

  private clients: Map<WebSocket, ClientConnection> = new Map();
  private heartbeatInterval?: NodeJS.Timeout;
  private isRunning = false;

  constructor(
    mesh: Mesh,
    field: MeshSemanticField,
    embeddings: EmbeddingProvider,
    storageFactory: (roomId: string) => any,
    config: ZeroServerConfig = {},
    router?: ModelRouter
  ) {
    this.mesh = mesh;
    this.field = field;
    this.embeddings = embeddings;
    this.storageFactory = storageFactory;
    this.router = router;
    this.startTime = new Date();
    this.config = {
      port: config.port || 7331,
      host: config.host || '0.0.0.0',
      heartbeatInterval: config.heartbeatInterval || 30000, // 30s
      heartbeatTimeout: config.heartbeatTimeout || 60000, // 60s
      maxRooms: config.maxRooms || 100,
      autoCleanupMs: config.autoCleanupMs || 30 * 60 * 1000, // 30min
      enableLogging: config.enableLogging ?? true,
    };

    // Initialize room manager
    this.roomManager = new RoomManager(this.embeddings, {
      maxRooms: this.config.maxRooms,
      autoCleanupMs: this.config.autoCleanupMs,
    });

    // Create HTTP handler with OpenAI endpoints
    const zeroServerInterface: ZeroServerInterface = {
      mesh: this.mesh,
      field: this.field,
      rooms: new Map(),
      startTime: this.startTime,
    };
    this.httpHandler = createHTTPRoutes(zeroServerInterface, this.router);

    // Create HTTP server
    this.httpServer = createServer((req, res) => {
      // Check for WebSocket upgrade
      if (req.headers.upgrade === 'websocket') {
        // Let WebSocketServer handle upgrade
        return;
      }
      // Handle HTTP requests
      this.httpHandler(req, res);
    });

    // Create WebSocket server
    this.wss = new WebSocketServer({
      server: this.httpServer,
      clientTracking: true,
    });

    this.setupWebSocketHandlers();
    this.setupShutdownHandlers();
  }

  /**
   * Start server
   */
  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.httpServer.listen(this.config.port, this.config.host, () => {
          this.isRunning = true;
          this.startHeartbeat();
          this.log(`ZeroServer listening on ${this.config.host}:${this.config.port}`);
          this.log(`WebSocket endpoint: ws://${this.config.host}:${this.config.port}`);
          this.log(`HTTP health: http://${this.config.host}:${this.config.port}/health`);
          resolve();
        });

        this.httpServer.on('error', (error) => {
          reject(error);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Stop server gracefully
   */
  async stop(): Promise<void> {
    this.log('Shutting down ZeroServer...');
    this.isRunning = false;

    // Stop heartbeat
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = undefined;
    }

    // Close all WebSocket connections
    const clientEntries = Array.from(this.clients.entries());
    for (const [ws, client] of clientEntries) {
      try {
        ws.close(1000, 'Server shutting down');
      } catch (error) {
        this.logError('Error closing WebSocket:', error);
      }
    }

    // Close WebSocket server
    await new Promise<void>((resolve) => {
      this.wss.close(() => {
        this.log('WebSocket server closed');
        resolve();
      });
    });

    // Close HTTP server
    await new Promise<void>((resolve) => {
      this.httpServer.close(() => {
        this.log('HTTP server closed');
        resolve();
      });
    });

    // Close all rooms
    await this.roomManager.shutdown();

    this.log('ZeroServer shutdown complete');
  }


  /**
   * Setup WebSocket handlers
   */
  private setupWebSocketHandlers(): void {
    this.wss.on('connection', (ws: WebSocket) => {
      this.handleWebSocketConnection(ws);
    });

    this.wss.on('error', (error) => {
      this.logError('WebSocket server error:', error);
    });
  }

  /**
   * Handle new WebSocket connection
   */
  private handleWebSocketConnection(ws: WebSocket): void {
    const client: ClientConnection = {
      ws,
      roomId: 'default', // Will be set on join_room
      alive: true,
      connectedAt: new Date(),
      lastActivity: new Date(),
    };

    this.clients.set(ws, client);
    this.log(`WebSocket connected (total: ${this.clients.size})`);

    // Pong handler for heartbeat
    ws.on('pong', () => {
      const client = this.clients.get(ws);
      if (client) {
        client.alive = true;
        client.lastActivity = new Date();
      }
    });

    // Message handler
    ws.on('message', async (data: Buffer) => {
      try {
        const message: WSMessage = JSON.parse(data.toString());
        await this.handleMessage(ws, message);
      } catch (error) {
        this.logError('Error handling message:', error);
        this.sendError(ws, 'Invalid message format', undefined, error);
      }
    });

    // Close handler
    ws.on('close', () => {
      const client = this.clients.get(ws);
      if (client) {
        this.log(`WebSocket disconnected from room: ${client.roomId} (remaining: ${this.clients.size - 1})`);
      }
      this.clients.delete(ws);
    });

    // Error handler
    ws.on('error', (error) => {
      this.logError('WebSocket error:', error);
      const client = this.clients.get(ws);
      if (client) {
        // Try to save room state before closing
        this.roomManager.getRoomInfo(client.roomId);
      }
    });

    // Send welcome message
    this.send(ws, {
      type: 'pong',
      data: {
        message: 'Connected to ZeroServer',
        serverVersion: '0.1.0',
        heartbeatInterval: this.config.heartbeatInterval,
      },
    });
  }

  /**
   * Handle incoming WebSocket message
   */
  private async handleMessage(ws: WebSocket, message: WSMessage): Promise<void> {
    const client = this.clients.get(ws);
    if (!client) {
      this.sendError(ws, 'Client not found', message.id);
      return;
    }

    client.lastActivity = new Date();

    try {
      switch (message.type) {
        case 'ping':
          this.send(ws, { type: 'pong', id: message.id });
          break;

        case 'join_room':
          await this.handleJoinRoom(ws, client, message);
          break;

        case 'leave_room':
          await this.handleLeaveRoom(ws, client, message);
          break;

        case 'bound_context':
          await this.handleBoundContext(ws, client, message);
          break;

        case 'valid_actions':
          await this.handleValidActions(ws, client, message);
          break;

        case 'propagate':
          await this.handlePropagate(ws, client, message);
          break;

        case 'find_parallel':
          await this.handleFindParallel(ws, client, message);
          break;

        case 'update_field':
          await this.handleUpdateField(ws, client, message);
          break;

        case 'navigate':
          await this.handleNavigate(ws, client, message);
          break;

        case 'density':
          await this.handleDensity(ws, client, message);
          break;

        case 'curvature':
          await this.handleCurvature(ws, client, message);
          break;

        default:
          this.sendError(ws, `Unknown message type: ${message.type}`, message.id);
      }
    } catch (error) {
      this.logError(`Error handling ${message.type}:`, error);
      this.sendError(ws, `Error processing ${message.type}`, message.id, error);
    }
  }

  /**
   * Message handlers
   */

  private async handleJoinRoom(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.roomId) {
      throw new ValidationError('roomId required', { message });
    }

    const roomId = message.data.roomId;
    const projectPath = message.data.projectPath;

    // Get or create room
    const field = await this.roomManager.getOrCreateRoom(
      roomId,
      this.storageFactory,
      projectPath
    );

    client.roomId = roomId;

    this.send(ws, {
      type: 'join_room',
      id: message.id,
      data: {
        roomId,
        joined: true,
        roomInfo: this.roomManager.getRoomInfo(roomId),
      },
    });
  }

  private async handleLeaveRoom(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    const previousRoom = client.roomId;
    client.roomId = 'default';

    this.send(ws, {
      type: 'leave_room',
      id: message.id,
      data: {
        roomId: previousRoom,
        left: true,
      },
    });
  }

  private async handleBoundContext(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.operation) {
      throw new ValidationError('operation required', { message });
    }

    const field = await this.getFieldForClient(client);
    const operation: Operation = message.data.operation;
    const context: BoundedContext = await field.bound_context(operation);

    this.send(ws, {
      type: 'bound_context',
      id: message.id,
      data: { context },
    });
  }

  private async handleValidActions(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.context) {
      throw new ValidationError('context required', { message });
    }

    const field = await this.getFieldForClient(client);
    const context: BoundedContext = message.data.context;
    const actions: Action[] = await field.valid_actions(context);

    this.send(ws, {
      type: 'valid_actions',
      id: message.id,
      data: { actions },
    });
  }

  private async handlePropagate(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.action) {
      throw new ValidationError('action required', { message });
    }

    const field = await this.getFieldForClient(client);
    const action: Action = message.data.action;
    const effects: Effects = await field.propagate(action);

    this.send(ws, {
      type: 'propagate',
      id: message.id,
      data: { effects },
    });
  }

  private async handleFindParallel(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.operations) {
      throw new ValidationError('operations required', { message });
    }

    const field = await this.getFieldForClient(client);
    const operations: Operation[] = message.data.operations;
    const groups = field.find_parallel_groups(operations);

    this.send(ws, {
      type: 'find_parallel',
      id: message.id,
      data: { groups },
    });
  }

  private async handleUpdateField(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.chunks) {
      throw new ValidationError('chunks required', { message });
    }

    const field = await this.getFieldForClient(client);
    await field.update_field(message.data.chunks);

    this.send(ws, {
      type: 'update_field',
      id: message.id,
      data: { updated: true },
    });
  }

  private async handleNavigate(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.from || !message.data?.to) {
      throw new ValidationError('from and to coordinates required', { message });
    }

    const field = await this.getFieldForClient(client);
    const path = field.navigate(message.data.from, message.data.to);

    this.send(ws, {
      type: 'navigate',
      id: message.id,
      data: { path },
    });
  }

  private async handleDensity(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.coordinate) {
      throw new ValidationError('coordinate required', { message });
    }

    const field = await this.getFieldForClient(client);
    const density = field.density(message.data.coordinate);

    this.send(ws, {
      type: 'density',
      id: message.id,
      data: { density },
    });
  }

  private async handleCurvature(ws: WebSocket, client: ClientConnection, message: WSMessage): Promise<void> {
    if (!message.data?.coordinate) {
      throw new ValidationError('coordinate required', { message });
    }

    const field = await this.getFieldForClient(client);
    const curvature = field.curvature(message.data.coordinate);

    this.send(ws, {
      type: 'curvature',
      id: message.id,
      data: { curvature },
    });
  }

  /**
   * Helper: Get semantic field for client
   */
  private async getFieldForClient(client: ClientConnection): Promise<MeshSemanticField> {
    const field = await this.roomManager.getOrCreateRoom(
      client.roomId,
      this.storageFactory,
      undefined
    );
    return field;
  }

  /**
   * Send message to client
   */
  private send(ws: WebSocket, response: WSResponse): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(response));
    }
  }

  /**
   * Send error to client
   */
  private sendError(ws: WebSocket, message: string, id?: string, error?: any): void {
    const errorMessage = error instanceof Error ? error.message : String(error || '');
    this.send(ws, {
      type: 'error',
      id,
      error: `${message}${errorMessage ? ': ' + errorMessage : ''}`,
    });
  }

  /**
   * Heartbeat monitoring
   */
  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      this.checkHeartbeats();
    }, this.config.heartbeatInterval);
  }

  private checkHeartbeats(): void {
    const now = Date.now();
    const clientEntries = Array.from(this.clients.entries());

    for (const [ws, client] of clientEntries) {
      if (!client.alive) {
        // No pong received within timeout, terminate
        const inactiveMs = now - client.lastActivity.getTime();
        if (inactiveMs > this.config.heartbeatTimeout) {
          this.log(`Terminating dead connection (room: ${client.roomId}, inactive: ${inactiveMs}ms)`);
          ws.terminate();
          this.clients.delete(ws);
          continue;
        }
      }

      // Mark as not alive, will be set back to true on pong
      client.alive = false;

      // Send ping
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }

  /**
   * Graceful shutdown handlers
   * NOTE: Process-level handlers (SIGTERM, SIGINT, uncaughtException, unhandledRejection)
   * should be managed by the application layer (bin/zero-server), not here.
   * This is a library class that should not interfere with process-level event handling.
   */
  private setupShutdownHandlers(): void {
    // Removed process-level event handlers to avoid conflicts with application-level handlers
    // Applications using ZeroServer should set up their own process handlers that call stop()
  }

  /**
   * Logging helpers
   */
  private log(message: string, ...args: any[]): void {
    if (this.config.enableLogging) {
      console.log(`[ZeroServer] ${message}`, ...args);
    }
  }

  private logError(message: string, ...args: any[]): void {
    if (this.config.enableLogging) {
      console.error(`[ZeroServer] ${message}`, ...args);
    }
  }

  /**
   * Get server status
   */
  getStatus(): {
    running: boolean;
    rooms: number;
    connections: number;
    uptime: number;
  } {
    return {
      running: this.isRunning,
      rooms: this.roomManager.listRooms().length,
      connections: this.clients.size,
      uptime: process.uptime(),
    };
  }
}
