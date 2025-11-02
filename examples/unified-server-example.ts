/**
 * Test OpenAI-Compatible Endpoints
 *
 * This script starts a simple HTTP server with OpenAI endpoints
 * and tests them with actual requests.
 */

import { createServer } from 'http';
import { MeshBuilder } from '../dist/core/builder.js';
import { createHTTPRoutes } from '../dist/zero/api/http-routes.js';
import { MeshSemanticField } from '../dist/zero/mesh-semantic-field.js';
import { ModelRouter } from '../dist/llm/model-router.js';

const PORT = 7331;

async function main() {
  console.log('Building semantic mesh...');

  // Build mesh
  const mesh = await new MeshBuilder()
    .storage('memory')
    .embeddings('local')
    .build();

  console.log('Creating semantic field...');
  const field = new MeshSemanticField(mesh, await mesh.getEmbeddings(), {
    aperture: 0.3,
    depth: 3,
  });

  console.log('Initializing model router...');
  const router = new ModelRouter({
    lmstudioURL: 'http://192.168.86.44:1234',
  });

  // Try to initialize router (may fail if LMStudio not running)
  try {
    await router.initialize();
    console.log('✅ Model router initialized with LMStudio');
    const stats = router.getStats();
    console.log(`📊 Available models: ${stats.availableModels.length}`);
    stats.availableModels.forEach(m => {
      console.log(`   - ${m.id} (${m.name}) [${m.complexity}]`);
    });
  } catch (error) {
    console.warn('⚠️  LMStudio not available, router will use defaults:', error.message);
  }

  // Create server with OpenAI endpoints
  const zeroServer = {
    mesh,
    field,
    rooms: new Map(),
    startTime: new Date(),
  };

  const httpHandler = createHTTPRoutes(zeroServer, router);
  const server = createServer(httpHandler);

  // Start server
  await new Promise<void>((resolve) => {
    server.listen(PORT, () => {
      console.log(`\nServer started on http://localhost:${PORT}`);
      console.log('\nTest the endpoints with:');
      console.log(`\n1. List models:`);
      console.log(`   curl http://localhost:${PORT}/v1/models`);
      console.log(`\n2. Chat completion:`);
      console.log(`   curl http://localhost:${PORT}/v1/chat/completions \\`);
      console.log(`     -H "Content-Type: application/json" \\`);
      console.log(`     -d '{"model": "zero-default", "messages": [{"role": "user", "content": "Hello!"}]}'`);
      console.log(`\n3. Embeddings:`);
      console.log(`   curl http://localhost:${PORT}/v1/embeddings \\`);
      console.log(`     -H "Content-Type: application/json" \\`);
      console.log(`     -d '{"input": "Hello world"}'`);
      console.log(`\n4. Health check:`);
      console.log(`   curl http://localhost:${PORT}/api/health`);
      console.log(`\n5. Server status:`);
      console.log(`   curl http://localhost:${PORT}/api/status`);
      console.log(`\nPress Ctrl+C to stop the server\n`);
      resolve();
    });
  });

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\nShutting down...');
    server.close();
    await mesh.close();
    console.log('Goodbye!');
    process.exit(0);
  });
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
