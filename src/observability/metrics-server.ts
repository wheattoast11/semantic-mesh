/**
 * Simple HTTP server for Prometheus metrics endpoint
 *
 * Usage:
 *   import { startMetricsServer } from '@terminals-tech/semantic-mesh';
 *
 *   const server = startMetricsServer(mesh, 9090);
 *   // GET http://localhost:9090/metrics
 *
 *   await server.close();
 */

import { createServer, IncomingMessage, ServerResponse, Server } from 'http';
import type { Mesh } from '../core/mesh.js';

export interface MetricsServerConfig {
  /** Port to listen on (default: 9090) */
  port?: number;
  /** Host to bind to (default: '0.0.0.0') */
  host?: string;
  /** Metrics endpoint path (default: '/metrics') */
  path?: string;
  /** Enable CORS (default: true) */
  cors?: boolean;
}

/**
 * Start HTTP server for Prometheus metrics
 *
 * @param mesh - Mesh instance to export metrics from
 * @param config - Server configuration
 * @returns HTTP server instance
 */
export function startMetricsServer(
  mesh: Mesh,
  config: MetricsServerConfig = {}
): Server {
  const port = config.port || 9090;
  const host = config.host || '0.0.0.0';
  const path = config.path || '/metrics';
  const cors = config.cors ?? true;

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    // CORS headers
    if (cors) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }

    // Handle OPTIONS preflight
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // Metrics endpoint
    if (req.url === path && req.method === 'GET') {
      try {
        const metrics = mesh.getMetrics();
        const metricsText = await metrics.getMetrics();

        res.writeHead(200, {
          'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
        });
        res.end(metricsText);
      } catch (error) {
        console.error('Error generating metrics:', error);
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error\n');
      }
      return;
    }

    // Health check endpoint
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'healthy' }));
      return;
    }

    // Not found
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found\n');
  });

  server.listen(port, host, () => {
    console.log(`Metrics server listening on http://${host}:${port}${path}`);
  });

  return server;
}

/**
 * Stop metrics server gracefully
 */
export function stopMetricsServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}
