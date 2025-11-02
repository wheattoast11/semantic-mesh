/**
 * UI Server Demo
 *
 * Starts the HTTP API + WebSocket server with some demo agents
 * Then open http://localhost:5173 to view the 3D visualization
 */

import { startMeshServer, agent, watch, task, mesh } from '../src/index.js';

// Start the server
console.log('🚀 Starting Semantic Mesh UI Server...\n');

const server = await startMeshServer({
  httpPort: 3000,
  wsPort: 3001,
  dataDir: '.mesh-ui-demo',
  broadcastInterval: 500, // Update UI every 500ms
});

console.log('\n✅ Server is running!');
console.log('   📡 Open the UI: cd ui && npm run dev');
console.log('   🌐 Then visit: http://localhost:5173\n');

// Register some demo agents
console.log('🤖 Registering demo agents...\n');

@agent({ capabilities: ['code-review', 'security'], name: 'SecurityBot' })
async function securityReviewer() {
  console.log('🔒 Security reviewer ready!');

  for await (const t of watch('review', 'security', 'audit', 'vulnerability')) {
    console.log(`\n🔍 Security review: "${t.payload.description}"`);

    await new Promise(resolve => setTimeout(resolve, 1000));

    // Spawn some fix tasks
    await t.spawn('Fix SQL injection vulnerability');
    await t.spawn('Update authentication middleware');

    await t.complete({ issues_found: 2 });
    console.log('✅ Security review complete');
  }
}

@agent({ capabilities: ['bug-fixing', 'refactoring'], name: 'BugFixer' })
async function bugFixer() {
  console.log('🔧 Bug fixer ready!');

  for await (const t of watch('fix', 'bug', 'issue', 'vulnerability')) {
    console.log(`\n🛠️  Fixing: "${t.payload.description}"`);

    await new Promise(resolve => setTimeout(resolve, 800));

    await t.complete({ fixed: true });
    console.log('✅ Bug fixed');
  }
}

@agent({ capabilities: ['testing', 'qa'], name: 'TestRunner' })
async function testRunner() {
  console.log('🧪 Test runner ready!');

  for await (const t of watch('test', 'qa', 'verify')) {
    console.log(`\n🧪 Running tests: "${t.payload.description}"`);

    await new Promise(resolve => setTimeout(resolve, 600));

    await t.complete({
      tests_run: 42,
      passed: 40,
      failed: 2
    });
    console.log('✅ Tests complete');
  }
}

// Start agents
securityReviewer();
bugFixer();
testRunner();

// Wait a bit for agents to register
await new Promise(resolve => setTimeout(resolve, 500));

// Emit some demo tasks
console.log('\n📤 Emitting demo tasks...\n');

await mesh.emit(task`Security audit the authentication module`);
await mesh.emit(task`Run comprehensive test suite`);
await mesh.emit(task`Refactor the database layer`);

console.log('✅ Demo tasks emitted!');
console.log('\n💡 Watch the 3D visualization update in real-time!');
console.log('   Agents will claim and complete tasks automatically.');
console.log('\n⌨️  Press Ctrl+C to stop the server\n');

// Keep running
process.on('SIGINT', async () => {
  console.log('\n\n👋 Shutting down...');
  await server.close();
  process.exit(0);
});
