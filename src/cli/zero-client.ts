/**
 * Zero WebSocket Client
 *
 * Connects CLI commands to running ZeroServer instance
 */

import WebSocket from 'ws';
import { EventEmitter } from 'events';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import type {
  Event,
} from '../core/types.js';
import type {
  Operation,
  BoundedContext,
} from '../zero/mesh-semantic-field.js';
import type {
  OperationMessage,
  ContextUpdateMessage,
  ErrorMessage,
  HistoryResponseMessage,
  RoomListMessage,
  SessionSavedMessage,
} from '../zero/api/ws-protocol.js';

export interface ZeroClientConfig {
  serverUrl: string;
  reconnectAttempts?: number;
  reconnectDelay?: number;
  timeout?: number;
}

export interface QueryOptions {
  sql: string;
  params?: any[];
}

export interface QueryResult {
  rows: any[];
  rowCount: number;
}

/**
 * WebSocket client for connecting to ZeroServer
 */
export class ZeroClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private config: ZeroClientConfig;
  private reconnectCount = 0;
  private messageHandlers = new Map<string, (data: any) => void>();
  private requestId = 0;
  private connected = false;
  private connecting = false;

  constructor(config?: Partial<ZeroClientConfig>) {
    super();

    // Load config from file or use defaults
    const savedConfig = this.loadConfig();
    this.config = {
      serverUrl: config?.serverUrl || savedConfig?.serverUrl || 'ws://localhost:7331',
      reconnectAttempts: config?.reconnectAttempts ?? 3,
      reconnectDelay: config?.reconnectDelay ?? 1000,
      timeout: config?.timeout ?? 30000,
    };
  }

  /**
   * Connect to ZeroServer
   */
  async connect(): Promise<void> {
    if (this.connected) {
      return;
    }

    if (this.connecting) {
      // Wait for existing connection attempt
      return new Promise((resolve, reject) => {
        this.once('connected', resolve);
        this.once('error', reject);
      });
    }

    this.connecting = true;

    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.config.serverUrl);

        this.ws.on('open', () => {
          this.connected = true;
          this.connecting = false;
          this.reconnectCount = 0;
          this.emit('connected');
          resolve();
        });

        this.ws.on('message', (data: Buffer) => {
          this.handleMessage(data);
        });

        this.ws.on('close', () => {
          this.connected = false;
          this.emit('disconnected');
          this.handleDisconnect();
        });

        this.ws.on('error', (error: Error) => {
          this.connecting = false;
          this.emit('error', error);

          if (!this.connected) {
            reject(error);
          }
        });

        // Timeout
        setTimeout(() => {
          if (!this.connected) {
            this.connecting = false;
            reject(new Error('Connection timeout'));
          }
        }, this.config.timeout!);

      } catch (error) {
        this.connecting = false;
        reject(error);
      }
    });
  }

  /**
   * Disconnect from server
   */
  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
      this.connected = false;
    }
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connected && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  /**
   * Execute an operation
   */
  async executeOperation(operation: Operation): Promise<BoundedContext> {
    const id = this.nextId();

    return this.sendRequest<OperationMessage, ContextUpdateMessage>(
      {
        type: 'operation',
        id,
        data: { operation },
      },
      'context_update'
    );
  }

  /**
   * Get bounded context for operation
   */
  async getBoundedContext(operation: Operation): Promise<BoundedContext> {
    const id = this.nextId();

    return this.sendRequest<any, ContextUpdateMessage>(
      {
        type: 'context_request',
        id,
        data: { operation },
      },
      'context_update'
    );
  }

  /**
   * Run SQL query (requires extension to WebSocket protocol)
   */
  async query(options: QueryOptions): Promise<QueryResult> {
    const id = this.nextId();

    return this.sendRequest<any, any>(
      {
        type: 'query',
        id,
        data: options,
      },
      'query_result'
    );
  }

  /**
   * Emit event to Mesh
   */
  async emitEvent(event: Partial<Event> & { type: Event['type']; payload: any }): Promise<string> {
    const id = this.nextId();

    const response = await this.sendRequest<any, any>(
      {
        type: 'emit',
        id,
        data: { event },
      },
      'emit_result'
    );

    return response.eventId;
  }

  /**
   * Navigate semantic space
   */
  async navigate(from: any, to: any): Promise<any[]> {
    const id = this.nextId();

    const response = await this.sendRequest<any, any>(
      {
        type: 'navigate',
        id,
        data: { from, to },
      },
      'navigate_result'
    );

    return response.path;
  }

  /**
   * Get operation history
   */
  async getHistory(limit?: number): Promise<any[]> {
    const id = this.nextId();

    const response = await this.sendRequest<any, HistoryResponseMessage>(
      {
        type: 'history_request',
        id,
        data: { limit },
      },
      'history_response'
    );

    return response.data.history;
  }

  /**
   * List available rooms
   */
  async listRooms(): Promise<any[]> {
    const id = this.nextId();

    const response = await this.sendRequest<any, RoomListMessage>(
      {
        type: 'room_list',
        id,
        data: {},
      },
      'room_list_response'
    );

    return response.data.rooms;
  }

  /**
   * Switch to different room
   */
  async switchRoom(roomId: string): Promise<void> {
    const id = this.nextId();

    await this.sendRequest<any, any>(
      {
        type: 'room_switch',
        id,
        data: { roomId },
      },
      'room_switched'
    );
  }

  /**
   * Save current session
   */
  async saveSession(name?: string): Promise<string> {
    const id = this.nextId();

    const response = await this.sendRequest<any, SessionSavedMessage>(
      {
        type: 'session_save',
        id,
        data: { name },
      },
      'session_saved'
    );

    return response.data.sessionId;
  }

  /**
   * Get server status
   */
  async getStatus(): Promise<any> {
    const id = this.nextId();

    return this.sendRequest<any, any>(
      {
        type: 'status',
        id,
        data: {},
      },
      'status_response'
    );
  }

  /**
   * Ping server
   */
  async ping(): Promise<number> {
    const start = Date.now();
    const id = this.nextId();

    await this.sendRequest<any, any>(
      {
        type: 'ping',
        id,
        data: {},
      },
      'pong'
    );

    return Date.now() - start;
  }

  /**
   * Send request and wait for response
   */
  private async sendRequest<TReq, TRes>(
    message: any,
    expectedResponseType: string
  ): Promise<any> {
    if (!this.isConnected()) {
      await this.connect();
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.messageHandlers.delete(message.id);
        reject(new Error(`Request timeout (${this.config.timeout}ms)`));
      }, this.config.timeout!);

      this.messageHandlers.set(message.id, (data: any) => {
        clearTimeout(timeout);

        if (data.type === 'error') {
          reject(new Error(data.error || 'Unknown error'));
        } else if (data.type === expectedResponseType) {
          resolve(data.data || data);
        } else {
          reject(new Error(`Unexpected response type: ${data.type}`));
        }
      });

      this.send(message);
    });
  }

  /**
   * Send message to server
   */
  private send(message: any): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected to server');
    }

    this.ws.send(JSON.stringify(message));
  }

  /**
   * Handle incoming message
   */
  private handleMessage(data: Buffer): void {
    try {
      const message = JSON.parse(data.toString());

      // Handle response to pending request
      if (message.id && this.messageHandlers.has(message.id)) {
        const handler = this.messageHandlers.get(message.id)!;
        this.messageHandlers.delete(message.id);
        handler(message);
        return;
      }

      // Handle server-initiated messages
      switch (message.type) {
        case 'context_update':
          this.emit('context_update', message.data);
          break;
        case 'operation_complete':
          this.emit('operation_complete', message.data);
          break;
        case 'error':
          this.emit('server_error', message.data);
          break;
        default:
          this.emit('message', message);
      }
    } catch (error) {
      this.emit('error', error);
    }
  }

  /**
   * Handle disconnection with reconnect logic
   */
  private async handleDisconnect(): Promise<void> {
    if (this.reconnectCount >= this.config.reconnectAttempts!) {
      this.emit('reconnect_failed');
      return;
    }

    this.reconnectCount++;
    const delay = this.config.reconnectDelay! * Math.pow(2, this.reconnectCount - 1);

    this.emit('reconnecting', { attempt: this.reconnectCount, delay });

    await new Promise(resolve => setTimeout(resolve, delay));

    try {
      await this.connect();
      this.emit('reconnected');
    } catch (error) {
      // handleDisconnect will be called again via 'close' event
    }
  }

  /**
   * Generate next request ID
   */
  private nextId(): string {
    return `req-${++this.requestId}-${Date.now()}`;
  }

  /**
   * Load config from ~/.zero/config.json
   */
  private loadConfig(): ZeroClientConfig | null {
    const configPath = join(homedir(), '.zero', 'config.json');

    if (!existsSync(configPath)) {
      return null;
    }

    try {
      const content = readFileSync(configPath, 'utf8');
      return JSON.parse(content);
    } catch (error) {
      return null;
    }
  }

  /**
   * Save config to ~/.zero/config.json
   */
  saveConfig(): void {
    const configDir = join(homedir(), '.zero');
    const configPath = join(configDir, 'config.json');

    if (!existsSync(configDir)) {
      mkdirSync(configDir, { recursive: true });
    }

    writeFileSync(
      configPath,
      JSON.stringify(this.config, null, 2),
      'utf8'
    );
  }

  /**
   * Test connection to server
   */
  async testConnection(): Promise<boolean> {
    try {
      await this.connect();
      await this.ping();
      return true;
    } catch (error) {
      return false;
    }
  }
}

/**
 * Create ZeroClient from saved config or defaults
 */
export function createZeroClient(config?: Partial<ZeroClientConfig>): ZeroClient {
  return new ZeroClient(config);
}
