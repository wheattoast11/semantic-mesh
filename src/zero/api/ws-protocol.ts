/**
 * WebSocket Protocol - Real-time message handlers for ZeroServer
 *
 * Client → Server messages:
 * - operation: Execute operation on semantic field
 * - get_context: Retrieve bounded context for operation
 * - navigate: Move to new semantic coordinate
 *
 * Server → Client messages:
 * - context_update: Send bounded context
 * - effects: Operation effects/results
 * - error: Error notification
 */

import type { WebSocket } from 'ws';
import type {
  MeshSemanticField,
  Operation,
  BoundedContext,
  Effects,
  SemanticCoordinate
} from '../mesh-semantic-field.js';

/**
 * Message types from client to server
 */
export interface ClientMessage {
  id?: string;  // Optional request ID for correlation
  type: 'operation' | 'get_context' | 'navigate' | 'subscribe' | 'unsubscribe' | 'query' | 'status' | 'emit' | 'ping' | 'context_request' | 'history_request' | 'room_list' | 'room_switch' | 'room_export' | 'session_save' | 'disconnect';
  data: any;
}

export interface OperationMessage extends ClientMessage {
  type: 'operation';
  data: {
    operation: Operation;
  };
}

export interface GetContextMessage extends ClientMessage {
  type: 'get_context';
  data: {
    operation: Operation;
  };
}

export interface NavigateMessage extends ClientMessage {
  type: 'navigate';
  data: {
    target: SemanticCoordinate;
  };
}

export interface SubscribeMessage extends ClientMessage {
  type: 'subscribe';
  data: {
    pattern: string;  // Event type pattern
  };
}

export interface UnsubscribeMessage extends ClientMessage {
  type: 'unsubscribe';
  data: {
    pattern: string;
  };
}

export interface QueryMessage extends ClientMessage {
  type: 'query';
  data: {
    sql: string;
    params?: any[];
  };
}

export interface StatusMessage extends ClientMessage {
  type: 'status';
  data: {};
}

export interface EmitMessage extends ClientMessage {
  type: 'emit';
  data: {
    event: any;
  };
}

export interface PingMessage extends ClientMessage {
  type: 'ping';
  data: {};
}

export interface HistoryRequestMessage extends ClientMessage {
  type: 'history_request';
  data: {
    limit?: number;
  };
}

export interface RoomListMessage extends ClientMessage {
  type: 'room_list';
  data: {};
}

export interface RoomSwitchMessage extends ClientMessage {
  type: 'room_switch';
  data: {
    roomId: string;
  };
}

export interface SessionSaveMessage extends ClientMessage {
  type: 'session_save';
  data: {
    name?: string;
  };
}

/**
 * Message types from server to client
 */
export interface ServerMessage {
  id?: string;  // Request ID if responding to client message
  type: 'context_update' | 'effects' | 'error' | 'event' | 'subscribed' | 'unsubscribed' | 'query_result' | 'status_response' | 'emit_result' | 'pong' | 'history_response' | 'room_list_response' | 'room_switched' | 'session_saved' | 'navigate_result' | 'operation_complete';
  data: any;
  timestamp: string;
}

export interface ContextUpdateMessage extends ServerMessage {
  type: 'context_update';
  data: {
    context: BoundedContext;
  };
}

export interface EffectsMessage extends ServerMessage {
  type: 'effects';
  data: {
    effects: Effects;
  };
}

export interface ErrorMessage extends ServerMessage {
  type: 'error';
  data: {
    message: string;
    code: string;
  };
}

export interface EventMessage extends ServerMessage {
  type: 'event';
  data: {
    eventType: string;
    payload: any;
  };
}

export interface QueryResultMessage extends ServerMessage {
  type: 'query_result';
  data: {
    rows: any[];
    rowCount: number;
  };
}

export interface StatusResponseMessage extends ServerMessage {
  type: 'status_response';
  data: {
    uptime: number;
    rooms: { active: number; total: number };
    operations: { total: number; completed: number; failed: number };
    memory: { heapUsed: number; heapTotal: number };
  };
}

export interface EmitResultMessage extends ServerMessage {
  type: 'emit_result';
  data: {
    eventId: string;
  };
}

export interface HistoryResponseMessage extends ServerMessage {
  type: 'history_response';
  data: {
    history: any[];
  };
}

export interface RoomListResponseMessage extends ServerMessage {
  type: 'room_list_response';
  data: {
    rooms: any[];
  };
}

export interface SessionSavedMessage extends ServerMessage {
  type: 'session_saved';
  data: {
    sessionId: string;
  };
}

/**
 * WebSocket connection state
 */
interface ConnectionState {
  id: string;
  roomId: string;
  subscriptions: Set<string>;
  lastActivity: Date;
}

/**
 * WebSocketProtocol - Handles WebSocket message routing and responses
 */
export class WebSocketProtocol {
  private field: MeshSemanticField;
  private connections: Map<WebSocket, ConnectionState> = new Map();
  private messageHandlers: Map<string, (ws: WebSocket, message: any) => Promise<void>>;

  constructor(field: MeshSemanticField) {
    this.field = field;

    // Register message handlers
    this.messageHandlers = new Map<string, (ws: WebSocket, message: any) => Promise<void>>([
      ['operation', this.handleOperation.bind(this)],
      ['get_context', this.handleGetContext.bind(this)],
      ['context_request', this.handleGetContext.bind(this)],
      ['navigate', this.handleNavigate.bind(this)],
      ['subscribe', this.handleSubscribe.bind(this)],
      ['unsubscribe', this.handleUnsubscribe.bind(this)],
      ['query', this.handleQuery.bind(this)],
      ['status', this.handleStatus.bind(this)],
      ['emit', this.handleEmit.bind(this)],
      ['ping', this.handlePing.bind(this)],
      ['history_request', this.handleHistoryRequest.bind(this)],
      ['room_list', this.handleRoomList.bind(this)],
      ['room_switch', this.handleRoomSwitch.bind(this)],
      ['session_save', this.handleSessionSave.bind(this)]
    ]);
  }

  /**
   * Register new WebSocket connection
   */
  registerConnection(ws: WebSocket, roomId: string): void {
    const connectionId = this.generateConnectionId();

    this.connections.set(ws, {
      id: connectionId,
      roomId,
      subscriptions: new Set(),
      lastActivity: new Date()
    });

    console.log('[WS] Connection registered:', {
      connectionId,
      roomId,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Unregister WebSocket connection
   */
  unregisterConnection(ws: WebSocket): void {
    const state = this.connections.get(ws);
    if (state) {
      console.log('[WS] Connection closed:', {
        connectionId: state.id,
        roomId: state.roomId,
        timestamp: new Date().toISOString()
      });
      this.connections.delete(ws);
    }
  }

  /**
   * Handle incoming WebSocket message
   */
  async handleMessage(ws: WebSocket, rawMessage: string): Promise<void> {
    const state = this.connections.get(ws);
    if (!state) {
      this.sendError(ws, 'Connection not registered', 'NOT_REGISTERED');
      return;
    }

    // Update activity timestamp
    state.lastActivity = new Date();

    try {
      // Parse message
      const message: ClientMessage = JSON.parse(rawMessage);

      console.log('[WS] Message received:', {
        connectionId: state.id,
        type: message.type,
        id: message.id,
        timestamp: new Date().toISOString()
      });

      // Validate message structure
      if (!message.type || !message.data) {
        this.sendError(ws, 'Invalid message format', 'INVALID_FORMAT', message.id);
        return;
      }

      // Route to handler
      const handler = this.messageHandlers.get(message.type);
      if (!handler) {
        this.sendError(ws, `Unknown message type: ${message.type}`, 'UNKNOWN_TYPE', message.id);
        return;
      }

      await handler(ws, message);

    } catch (err) {
      const error = err as Error;
      console.error('[WS] Message handling error:', {
        connectionId: state.id,
        error: error.message,
        stack: error.stack
      });

      this.sendError(ws, error.message, 'HANDLER_ERROR');
    }
  }

  /**
   * Handle 'operation' message - execute operation on semantic field
   */
  private async handleOperation(ws: WebSocket, message: OperationMessage): Promise<void> {
    const { operation } = message.data;

    try {
      // Get context for operation
      const context = await this.field.bound_context(operation);

      // Validate actions
      const actions = await this.field.valid_actions(context);

      if (actions.length === 0) {
        this.sendError(ws, 'No valid actions available', 'NO_ACTIONS', message.id);
        return;
      }

      // Execute first action (highest priority)
      const action = actions[0];
      const effects = await this.field.propagate(action);

      // Send effects back to client
      this.sendEffects(ws, effects, message.id);

    } catch (err) {
      const error = err as Error;
      this.sendError(ws, `Operation failed: ${error.message}`, 'OPERATION_FAILED', message.id);
    }
  }

  /**
   * Handle 'get_context' message - retrieve bounded context
   */
  private async handleGetContext(ws: WebSocket, message: GetContextMessage): Promise<void> {
    const { operation } = message.data;

    try {
      const context = await this.field.bound_context(operation);
      this.sendContext(ws, context, message.id);
    } catch (err) {
      const error = err as Error;
      this.sendError(ws, `Context retrieval failed: ${error.message}`, 'CONTEXT_FAILED', message.id);
    }
  }

  /**
   * Handle 'navigate' message - move to new semantic coordinate
   */
  private async handleNavigate(ws: WebSocket, message: NavigateMessage): Promise<void> {
    const { target } = message.data;

    try {
      // Get current position from field
      const currentPosition = (this.field as any).position;

      // Navigate through semantic space
      const path = this.field.navigate(currentPosition, target);

      // Update field position
      (this.field as any).position = path[path.length - 1];

      // Send updated position context
      this.send(ws, {
        type: 'context_update',
        data: {
          coordinate: path[path.length - 1],
          path: path,
          density: this.field.density(target),
          curvature: this.field.curvature(target)
        },
        timestamp: new Date().toISOString()
      }, message.id);

    } catch (err) {
      const error = err as Error;
      this.sendError(ws, `Navigation failed: ${error.message}`, 'NAVIGATION_FAILED', message.id);
    }
  }

  /**
   * Handle 'subscribe' message - subscribe to event pattern
   */
  private async handleSubscribe(ws: WebSocket, message: SubscribeMessage): Promise<void> {
    const { pattern } = message.data;
    const state = this.connections.get(ws);

    if (!state) {
      this.sendError(ws, 'Connection not found', 'NO_CONNECTION', message.id);
      return;
    }

    // Add subscription
    state.subscriptions.add(pattern);

    this.send(ws, {
      type: 'subscribed',
      data: { pattern },
      timestamp: new Date().toISOString()
    }, message.id);

    console.log('[WS] Subscription added:', {
      connectionId: state.id,
      pattern,
      totalSubscriptions: state.subscriptions.size
    });
  }

  /**
   * Handle 'unsubscribe' message - unsubscribe from event pattern
   */
  private async handleUnsubscribe(ws: WebSocket, message: UnsubscribeMessage): Promise<void> {
    const { pattern } = message.data;
    const state = this.connections.get(ws);

    if (!state) {
      this.sendError(ws, 'Connection not found', 'NO_CONNECTION', message.id);
      return;
    }

    // Remove subscription
    state.subscriptions.delete(pattern);

    this.send(ws, {
      type: 'unsubscribed',
      data: { pattern },
      timestamp: new Date().toISOString()
    }, message.id);

    console.log('[WS] Subscription removed:', {
      connectionId: state.id,
      pattern,
      totalSubscriptions: state.subscriptions.size
    });
  }

  /**
   * Handle 'query' message - execute SQL query on Mesh
   */
  private async handleQuery(ws: WebSocket, message: QueryMessage): Promise<void> {
    const { sql, params = [] } = message.data;

    try {
      const result = await this.field.mesh.query(sql, params);

      this.send(ws, {
        type: 'query_result',
        data: {
          rows: result.rows,
          rowCount: result.rows.length
        },
        timestamp: new Date().toISOString()
      }, message.id);
    } catch (err) {
      const error = err as Error;
      this.sendError(ws, `Query failed: ${error.message}`, 'QUERY_FAILED', message.id);
    }
  }

  /**
   * Handle 'status' message - get server status
   */
  private async handleStatus(ws: WebSocket, message: StatusMessage): Promise<void> {
    try {
      const systemState = await this.field.mesh.getSystemState();

      this.send(ws, {
        type: 'status_response',
        data: {
          uptime: process.uptime(),
          rooms: {
            active: 1, // TODO: Get from RoomManager
            total: 1
          },
          operations: {
            total: systemState.completed_tasks + systemState.failed_tasks,
            completed: systemState.completed_tasks,
            failed: systemState.failed_tasks
          },
          memory: process.memoryUsage()
        },
        timestamp: new Date().toISOString()
      }, message.id);
    } catch (err) {
      const error = err as Error;
      this.sendError(ws, `Status check failed: ${error.message}`, 'STATUS_FAILED', message.id);
    }
  }

  /**
   * Handle 'emit' message - emit event to Mesh
   */
  private async handleEmit(ws: WebSocket, message: EmitMessage): Promise<void> {
    const { event } = message.data;

    try {
      const eventId = await this.field.mesh.emit(event);

      this.send(ws, {
        type: 'emit_result',
        data: { eventId },
        timestamp: new Date().toISOString()
      }, message.id);
    } catch (err) {
      const error = err as Error;
      this.sendError(ws, `Emit failed: ${error.message}`, 'EMIT_FAILED', message.id);
    }
  }

  /**
   * Handle 'ping' message - respond with pong
   */
  private async handlePing(ws: WebSocket, message: PingMessage): Promise<void> {
    this.send(ws, {
      type: 'pong',
      data: {},
      timestamp: new Date().toISOString()
    }, message.id);
  }

  /**
   * Handle 'history_request' message - get operation history
   */
  private async handleHistoryRequest(ws: WebSocket, message: HistoryRequestMessage): Promise<void> {
    const { limit = 100 } = message.data;

    try {
      const result = await this.field.mesh.query(
        `SELECT * FROM events WHERE type IN ('llm_request', 'llm_response') ORDER BY created_at DESC LIMIT $1`,
        [limit]
      );

      this.send(ws, {
        type: 'history_response',
        data: { history: result.rows },
        timestamp: new Date().toISOString()
      }, message.id);
    } catch (err) {
      const error = err as Error;
      this.sendError(ws, `History request failed: ${error.message}`, 'HISTORY_FAILED', message.id);
    }
  }

  /**
   * Handle 'room_list' message - list available rooms
   */
  private async handleRoomList(ws: WebSocket, message: RoomListMessage): Promise<void> {
    // TODO: Integrate with RoomManager when available
    this.send(ws, {
      type: 'room_list_response',
      data: {
        rooms: [
          {
            id: 'default',
            name: 'Default Room',
            active: true,
            created_at: new Date().toISOString()
          }
        ]
      },
      timestamp: new Date().toISOString()
    }, message.id);
  }

  /**
   * Handle 'room_switch' message - switch to different room
   */
  private async handleRoomSwitch(ws: WebSocket, message: RoomSwitchMessage): Promise<void> {
    const { roomId } = message.data;
    const state = this.connections.get(ws);

    if (!state) {
      this.sendError(ws, 'Connection not found', 'NO_CONNECTION', message.id);
      return;
    }

    // Update room
    state.roomId = roomId;

    this.send(ws, {
      type: 'room_switched',
      data: { roomId },
      timestamp: new Date().toISOString()
    }, message.id);
  }

  /**
   * Handle 'session_save' message - save current session
   */
  private async handleSessionSave(ws: WebSocket, message: SessionSaveMessage): Promise<void> {
    const { name } = message.data;

    // TODO: Implement session persistence
    const sessionId = `session-${Date.now()}`;

    this.send(ws, {
      type: 'session_saved',
      data: { sessionId },
      timestamp: new Date().toISOString()
    }, message.id);
  }

  /**
   * Broadcast event to all subscribed clients
   */
  broadcastEvent(eventType: string, payload: any): void {
    for (const [ws, state] of this.connections.entries()) {
      // Check if client is subscribed to this event type
      if (state.subscriptions.has(eventType) || state.subscriptions.has('*')) {
        this.send(ws, {
          type: 'event',
          data: {
            eventType,
            payload
          },
          timestamp: new Date().toISOString()
        });
      }
    }
  }

  /**
   * Send context update to client
   */
  sendContext(ws: WebSocket, context: BoundedContext, requestId?: string): void {
    this.send(ws, {
      type: 'context_update',
      data: { context },
      timestamp: new Date().toISOString()
    }, requestId);
  }

  /**
   * Send effects to client
   */
  sendEffects(ws: WebSocket, effects: Effects, requestId?: string): void {
    // Convert Map to object for JSON serialization
    const effectsData = {
      ...effects,
      propagated: Object.fromEntries(effects.propagated)
    };

    this.send(ws, {
      type: 'effects',
      data: { effects: effectsData },
      timestamp: new Date().toISOString()
    }, requestId);
  }

  /**
   * Send error to client
   */
  sendError(ws: WebSocket, message: string, code: string, requestId?: string): void {
    this.send(ws, {
      type: 'error',
      data: { message, code },
      timestamp: new Date().toISOString()
    }, requestId);
  }

  /**
   * Send generic message to client
   */
  private send(ws: WebSocket, message: Partial<ServerMessage>, requestId?: string): void {
    if (requestId) {
      (message as any).id = requestId;
    }

    try {
      ws.send(JSON.stringify(message));
    } catch (err) {
      console.error('[WS] Send error:', {
        error: (err as Error).message,
        messageType: message.type
      });
    }
  }

  /**
   * Generate unique connection ID
   */
  private generateConnectionId(): string {
    return Math.random().toString(36).substring(2, 12);
  }

  /**
   * Get connection statistics
   */
  getStats() {
    return {
      totalConnections: this.connections.size,
      connections: Array.from(this.connections.values()).map(state => ({
        id: state.id,
        roomId: state.roomId,
        subscriptions: Array.from(state.subscriptions),
        lastActivity: state.lastActivity
      }))
    };
  }
}
