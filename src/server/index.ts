/**
 * Combined Server - HTTP API + WebSocket
 *
 * Main entry point for the Semantic Mesh server
 */

import { Mesh } from '../core/mesh.js';
import { PGliteStorage } from '../storage/pglite.js';
import { LocalEmbeddings } from '../embeddings/local.js';
import { MeshApiServer } from './api.js';
import { MeshWebSocketServer } from './websocket.js';

export interface ServerOptions {
  httpPort?: number;
  wsPort?: number;
  dataDir?: string;
  broadcastInterval?: number;
}

export class MeshServer {
  private mesh: Mesh;
  private httpServer: MeshApiServer;
  private wsServer: MeshWebSocketServer;

  constructor(
    mesh: Mesh,
    options: ServerOptions = {}
  ) {
    this.mesh = mesh;

    const httpPort = options.httpPort || 3000;
    const wsPort = options.wsPort || 3001;

    this.httpServer = new MeshApiServer(mesh, { port: httpPort });
    this.wsServer = new MeshWebSocketServer(mesh, { port: wsPort });
  }

  async start(options: ServerOptions = {}) {
    // Start HTTP API server
    await this.httpServer.listen(options.httpPort || 3000);

    // Start WebSocket broadcasting
    this.wsServer.startBroadcasting(options.broadcastInterval || 1000);

    // Subscribe to live events
    // Note: This runs in the background
    this.wsServer.subscribeToEvents().catch((err) => {
      console.error('Failed to subscribe to events:', err);
    });

    console.log('🚀 Semantic Mesh server started');
    console.log(`   HTTP API: http://localhost:${options.httpPort || 3000}`);
    console.log(`   WebSocket: ws://localhost:${options.wsPort || 3001}`);
  }

  async close() {
    await this.httpServer.close();
    this.wsServer.close();
    await this.mesh.close();
    console.log('Server closed');
  }
}

/**
 * Start a mesh server with default configuration
 */
export async function startMeshServer(options: ServerOptions = {}) {
  // Initialize storage
  const storage = new PGliteStorage(options.dataDir || '.mesh');
  await storage.initialize();

  // Initialize embeddings
  const embeddings = new LocalEmbeddings();

  // Create mesh
  const mesh = new Mesh(storage, embeddings);
  await mesh.initialize();

  // Create and start server
  const server = new MeshServer(mesh, options);
  await server.start(options);

  return server;
}
