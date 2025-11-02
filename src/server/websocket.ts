/**
 * WebSocket Server for Real-Time Mesh Updates
 *
 * Provides live updates to the UI for agents, tasks, and system state
 */

import { WebSocketServer, WebSocket } from 'ws';
import { Mesh } from '../core/mesh.js';
import type { Event } from '../core/types.js';

export interface WebSocketServerOptions {
  port: number;
  path?: string;
}

export class MeshWebSocketServer {
  private wss: WebSocketServer;
  private mesh: Mesh;
  private clients: Set<WebSocket>;
  private updateInterval: NodeJS.Timeout | null;

  constructor(mesh: Mesh, options: WebSocketServerOptions) {
    this.mesh = mesh;
    this.clients = new Set();
    this.updateInterval = null;

    this.wss = new WebSocketServer({
      port: options.port,
      path: options.path || '/ws',
    });

    this.setupHandlers();
  }

  private setupHandlers() {
    this.wss.on('connection', (ws: WebSocket) => {
      console.log('🔌 New WebSocket client connected');
      this.clients.add(ws);

      // Send initial data
      this.sendInitialData(ws);

      ws.on('close', () => {
        console.log('🔌 Client disconnected');
        this.clients.delete(ws);
      });

      ws.on('error', (error) => {
        console.error('❌ WebSocket error:', error);
        this.clients.delete(ws);
      });
    });
  }

  private async sendInitialData(ws: WebSocket) {
    try {
      // Send current agents
      const agents = await this.mesh.query(`
        SELECT * FROM agents
        WHERE last_heartbeat > NOW() - INTERVAL '30 seconds'
        ORDER BY created_at DESC
      `);

      this.send(ws, {
        type: 'agents',
        data: agents.rows,
      });

      // Send current tasks
      const tasks = await this.mesh.query(`
        SELECT * FROM events
        WHERE type IN ('task_pending', 'task_claimed')
        ORDER BY created_at DESC
        LIMIT 100
      `);

      this.send(ws, {
        type: 'tasks',
        data: tasks.rows,
      });

      // Send system state
      const systemState = await this.mesh.getSystemState();

      this.send(ws, {
        type: 'system_state',
        data: systemState,
      });
    } catch (error) {
      console.error('Failed to send initial data:', error);
    }
  }

  private send(ws: WebSocket, message: any) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  private broadcast(message: any) {
    const payload = JSON.stringify(message);
    this.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    });
  }

  /**
   * Start broadcasting updates at regular intervals
   */
  startBroadcasting(intervalMs: number = 1000) {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }

    this.updateInterval = setInterval(async () => {
      try {
        // Broadcast agent updates
        const agents = await this.mesh.query(`
          SELECT * FROM agents
          WHERE last_heartbeat > NOW() - INTERVAL '30 seconds'
          ORDER BY created_at DESC
        `);

        this.broadcast({
          type: 'agents',
          data: agents.rows,
        });

        // Broadcast task updates
        const tasks = await this.mesh.query(`
          SELECT * FROM events
          WHERE type IN ('task_pending', 'task_claimed')
          ORDER BY created_at DESC
          LIMIT 100
        `);

        this.broadcast({
          type: 'tasks',
          data: tasks.rows,
        });

        // Broadcast system state
        const systemState = await this.mesh.getSystemState();

        this.broadcast({
          type: 'system_state',
          data: systemState,
        });
      } catch (error) {
        console.error('Failed to broadcast updates:', error);
      }
    }, intervalMs);
  }

  /**
   * Subscribe to mesh events and broadcast them
   */
  async subscribeToEvents() {
    try {
      const subscription = await this.mesh.liveQuery<Event>(
        `SELECT * FROM events ORDER BY created_at DESC LIMIT 1`,
        []
      );

      for await (const results of subscription) {
        if (results.rows.length > 0) {
          const event = results.rows[0];
          this.broadcast({
            type: 'event',
            data: event,
          });
        }
      }
    } catch (error) {
      console.error('Failed to subscribe to events:', error);
    }
  }

  /**
   * Stop the WebSocket server
   */
  close() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }

    this.clients.forEach((client) => {
      client.close();
    });

    this.wss.close();
    console.log('WebSocket server closed');
  }
}
