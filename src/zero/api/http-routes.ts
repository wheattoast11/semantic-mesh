/**
 * HTTP Routes - RESTful API endpoints for ZeroServer
 *
 * Endpoints:
 * - POST   /api/rooms              - Create/join room
 * - GET    /api/rooms/:id/status   - Room status
 * - POST   /api/rooms/:id/export   - Export room data
 * - GET    /api/health             - Health check
 * - GET    /api/status             - Server status
 */

import type { IncomingMessage, ServerResponse } from 'http';
import type { MeshSemanticField } from '../mesh-semantic-field.js';
import type { Mesh } from '../../core/mesh.js';
import {
  type MiddlewareRequest,
  type MiddlewareResponse,
  enhanceResponse,
  cors,
  logger,
  jsonParser,
  queryParser,
  errorHandler,
  runMiddleware
} from './middleware.js';
import { OpenAIEndpoints } from './openai-endpoints.js';
import { ModelRouter } from '../../llm/model-router.js';

export interface ZeroServer {
  mesh: Mesh;
  field: MeshSemanticField;
  rooms: Map<string, RoomState>;
  startTime: Date;
}

export interface RoomState {
  id: string;
  created: Date;
  clients: Set<string>;
  operations: number;
  lastActivity: Date;
}

/**
 * Route handler function type
 */
type RouteHandler = (
  req: MiddlewareRequest,
  res: MiddlewareResponse,
  params: Record<string, string>
) => Promise<void>;

/**
 * Router - matches URLs to handlers
 */
class Router {
  private routes: Map<string, Map<string, RouteHandler>> = new Map();

  register(method: string, pattern: string, handler: RouteHandler): void {
    if (!this.routes.has(method)) {
      this.routes.set(method, new Map());
    }
    this.routes.get(method)!.set(pattern, handler);
  }

  async match(
    method: string,
    url: string,
    req: MiddlewareRequest,
    res: MiddlewareResponse
  ): Promise<boolean> {
    const methodRoutes = this.routes.get(method);
    if (!methodRoutes) {
      return false;
    }

    // Strip query string
    const [pathname] = url.split('?');

    // Try exact match first
    if (methodRoutes.has(pathname)) {
      const handler = methodRoutes.get(pathname)!;
      await handler(req, res, {});
      return true;
    }

    // Try pattern matching for routes with :params
    for (const [pattern, handler] of methodRoutes.entries()) {
      const params = this.matchPattern(pattern, pathname);
      if (params) {
        req.params = params;
        await handler(req, res, params);
        return true;
      }
    }

    return false;
  }

  private matchPattern(pattern: string, pathname: string): Record<string, string> | null {
    const patternParts = pattern.split('/');
    const pathParts = pathname.split('/');

    if (patternParts.length !== pathParts.length) {
      return null;
    }

    const params: Record<string, string> = {};

    for (let i = 0; i < patternParts.length; i++) {
      const patternPart = patternParts[i];
      const pathPart = pathParts[i];

      if (patternPart.startsWith(':')) {
        const paramName = patternPart.substring(1);
        params[paramName] = pathPart;
      } else if (patternPart !== pathPart) {
        return null;
      }
    }

    return params;
  }
}

/**
 * Create HTTP routes handler for ZeroServer
 */
export function createHTTPRoutes(server: ZeroServer, router?: ModelRouter) {
  const routerInstance = new Router();

  // Initialize OpenAI endpoints
  const openai = new OpenAIEndpoints(server.mesh, server.field, router);

  // Register OpenAI-compatible endpoints (PRIMARY INTERFACE)
  routerInstance.register('POST', '/v1/chat/completions', async (req, res) => {
    await openai.chatCompletions(req, res);
  });
  routerInstance.register('GET', '/v1/models', async (req, res) => {
    await openai.listModels(req, res);
  });
  routerInstance.register('POST', '/v1/embeddings', async (req, res) => {
    await openai.embeddings(req, res);
  });

  // Register standard API routes
  routerInstance.register('POST', '/api/rooms', createRoomHandler(server));
  routerInstance.register('GET', '/api/rooms/:id/status', getRoomStatusHandler(server));
  routerInstance.register('POST', '/api/rooms/:id/export', exportRoomHandler(server));
  routerInstance.register('GET', '/api/health', healthCheckHandler(server));
  routerInstance.register('GET', '/api/status', serverStatusHandler(server));

  // Return request handler
  return async (req: IncomingMessage, res: ServerResponse) => {
    const mReq = req as MiddlewareRequest;
    const mRes = res as MiddlewareResponse;

    // Enhance response with helper methods
    enhanceResponse(mRes);

    try {
      // Run middleware chain
      await runMiddleware([cors, logger, queryParser, jsonParser], mReq, mRes);

      // Route request
      const matched = await routerInstance.match(
        req.method || 'GET',
        req.url || '/',
        mReq,
        mRes
      );

      if (!matched) {
        mRes.error?.('Route not found', 404, 'NOT_FOUND');
      }
    } catch (err) {
      errorHandler(err as Error, mReq, mRes, () => {});
    }
  };
}

/**
 * POST /api/rooms - Create or join a room
 */
function createRoomHandler(server: ZeroServer): RouteHandler {
  return async (req, res) => {
    const { roomId, options } = req.body || {};

    // Generate room ID if not provided
    const id = roomId || generateRoomId();

    // Create room state if new
    if (!server.rooms.has(id)) {
      server.rooms.set(id, {
        id,
        created: new Date(),
        clients: new Set(),
        operations: 0,
        lastActivity: new Date()
      });

      // Initialize semantic field for room (if needed)
      // TODO: Support multiple rooms with separate field instances
    }

    const room = server.rooms.get(id)!;

    res.json?.({
      roomId: id,
      created: room.created,
      clients: room.clients.size,
      operations: room.operations,
      wsUrl: `/ws?room=${id}`
    }, 201);
  };
}

/**
 * GET /api/rooms/:id/status - Get room status
 */
function getRoomStatusHandler(server: ZeroServer): RouteHandler {
  return async (req, res, params) => {
    const roomId = params.id;

    if (!server.rooms.has(roomId)) {
      res.error?.('Room not found', 404, 'ROOM_NOT_FOUND');
      return;
    }

    const room = server.rooms.get(roomId)!;

    // Get mesh statistics for room
    const systemState = await server.mesh.getSystemState();

    res.json?.({
      roomId: room.id,
      created: room.created,
      clients: room.clients.size,
      operations: room.operations,
      lastActivity: room.lastActivity,
      mesh: {
        agents: systemState.active_agents,
        tasks: {
          unclaimed: systemState.unclaimed_tasks,
          inProgress: systemState.in_progress_tasks,
          completed: systemState.completed_tasks,
          failed: systemState.failed_tasks
        }
      }
    });
  };
}

/**
 * POST /api/rooms/:id/export - Export room data
 */
function exportRoomHandler(server: ZeroServer): RouteHandler {
  return async (req, res, params) => {
    const roomId = params.id;
    const { format = 'json', includeEmbeddings = false } = req.body || {};

    if (!server.rooms.has(roomId)) {
      res.error?.('Room not found', 404, 'ROOM_NOT_FOUND');
      return;
    }

    try {
      // Export all events from room
      // Use separate queries to avoid SQL injection warnings from dynamic field selection
      const result = includeEmbeddings
        ? await server.mesh.query(
            'SELECT id, type, payload, timestamp, parent_id, agent_id, embedding FROM events WHERE room_id = $1 ORDER BY timestamp ASC',
            [roomId]
          )
        : await server.mesh.query(
            'SELECT id, type, payload, timestamp, parent_id, agent_id FROM events WHERE room_id = $1 ORDER BY timestamp ASC',
            [roomId]
          );

      if (format === 'json') {
        res.json?.({
          roomId,
          exportedAt: new Date().toISOString(),
          eventCount: result.rows.length,
          events: result.rows
        });
      } else {
        res.error?.('Unsupported export format', 400, 'INVALID_FORMAT');
      }
    } catch (err) {
      res.error?.('Export failed', 500, 'EXPORT_ERROR');
    }
  };
}

/**
 * GET /api/health - Health check endpoint
 */
function healthCheckHandler(server: ZeroServer): RouteHandler {
  return async (req, res) => {
    try {
      // Check database connectivity
      await server.mesh.query('SELECT 1', []);

      res.json?.({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: Date.now() - server.startTime.getTime()
      });
    } catch (err) {
      res.error?.('Database unavailable', 503, 'UNHEALTHY');
    }
  };
}

/**
 * GET /api/status - Server status with metrics
 */
function serverStatusHandler(server: ZeroServer): RouteHandler {
  return async (req, res) => {
    const uptime = Date.now() - server.startTime.getTime();
    const systemState = await server.mesh.getSystemState();

    // Calculate room statistics
    const roomStats = Array.from(server.rooms.values()).map(room => ({
      id: room.id,
      clients: room.clients.size,
      operations: room.operations,
      age: Date.now() - room.created.getTime()
    }));

    res.json?.({
      server: {
        startTime: server.startTime,
        uptime: {
          ms: uptime,
          human: formatUptime(uptime)
        }
      },
      rooms: {
        count: server.rooms.size,
        rooms: roomStats
      },
      mesh: {
        agents: systemState.active_agents,
        tasks: {
          unclaimed: systemState.unclaimed_tasks,
          inProgress: systemState.in_progress_tasks,
          completed: systemState.completed_tasks,
          failed: systemState.failed_tasks
        },
        avgCompletionTime: systemState.avg_completion_time
      },
      memory: process.memoryUsage()
    });
  };
}

/**
 * Helper: Generate random room ID
 */
function generateRoomId(): string {
  return Math.random().toString(36).substring(2, 10);
}

/**
 * Helper: Format uptime as human-readable string
 */
function formatUptime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) {
    return `${days}d ${hours % 24}h ${minutes % 60}m`;
  } else if (hours > 0) {
    return `${hours}h ${minutes % 60}m`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  } else {
    return `${seconds}s`;
  }
}
