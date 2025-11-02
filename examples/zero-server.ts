/**
 * Example: ZeroServer - Unified WebSocket + OpenAI API Server
 *
 * Demonstrates:
 * - Starting unified ZeroServer with WebSocket + HTTP on port 7331
 * - ModelRouter with LM Studio integration (11 models)
 * - OpenAI-compatible endpoints (/v1/chat/completions, /v1/models, /v1/embeddings)
 * - Multi-room isolation
 * - Health monitoring
 * - Graceful shutdown
 */

import { ZeroServer } from '../src/zero/server.js';
import { MeshBuilder } from '../src/core/builder.js';
import { MeshSemanticField } from '../src/zero/mesh-semantic-field.js';
import { ModelRouter } from '../src/llm/model-router.js';
import { PGliteStorage } from '../src/storage/pglite.js';

async function main() {
  console.log('Starting Unified ZeroServer example...\n');

  // Build mesh with semantic field
  console.log('Building semantic mesh...');
  const mesh = await new MeshBuilder()
    .storage('memory')
    .embeddings('local')
    .build();

  const embeddings = await mesh.getEmbeddings();

  console.log('Creating semantic field...');
  const field = new MeshSemanticField(mesh, embeddings, {
    aperture: 0.3,
    depth: 3,
  });

  // Initialize model router
  console.log('Initializing model router with LM Studio...');
  const router = new ModelRouter({
    lmstudioURL: process.env.LMSTUDIO_URL || 'http://192.168.86.44:1234',
  });

  try {
    await router.initialize();
    console.log('✅ Model router initialized');
    const stats = router.getStats();
    console.log(`📊 Available models: ${stats.availableModels.length}`);
    stats.availableModels.forEach(m => {
      console.log(`   - ${m.id} (${m.name}) [${m.complexity}]`);
    });
  } catch (error) {
    console.warn('⚠️  LMStudio not available, router will use defaults:', error.message);
  }

  // Storage factory (creates isolated PGlite instances per room)
  const storageFactory = (roomId: string) => {
    return new PGliteStorage({
      dataDir: `idb://zero-${roomId}`,
    });
  };

  // Create unified server with ModelRouter
  const server = new ZeroServer(mesh, field, embeddings, storageFactory, {
    port: 7331,
    host: '0.0.0.0',
    heartbeatInterval: 30000,
    enableLogging: true,
  }, router);

  // Start server
  try {
    await server.start();
    console.log('\n✅ Unified ZeroServer is running!\n');
    console.log('OpenAI-Compatible Endpoints:');
    console.log('  Models:  curl http://localhost:7331/v1/models');
    console.log('  Chat:    curl http://localhost:7331/v1/chat/completions \\');
    console.log('             -H "Content-Type: application/json" \\');
    console.log('             -d \'{"model": "zero-default", "messages": [{"role": "user", "content": "Hello!"}]}\'');
    console.log('  Embed:   curl http://localhost:7331/v1/embeddings \\');
    console.log('             -H "Content-Type: application/json" \\');
    console.log('             -d \'{"input": "Hello world"}\'');
    console.log('\nZero Protocol:');
    console.log('  Health:  curl http://localhost:7331/health');
    console.log('  Status:  curl http://localhost:7331/status');
    console.log('  Metrics: curl http://localhost:7331/metrics');
    console.log('\nWebSocket: ws://localhost:7331');
    console.log('\nPress Ctrl+C to shutdown\n');
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }

  // Example: Check status after 2 seconds
  setTimeout(() => {
    const status = server.getStatus();
    console.log('Server status:', status);
  }, 2000);

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\nShutting down...');
    await server.close();
    await mesh.close();
    console.log('Goodbye!');
    process.exit(0);
  });
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error('Example failed:', error);
    process.exit(1);
  });
}
