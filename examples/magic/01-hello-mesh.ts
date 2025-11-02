/**
 * 🪄 Hello Mesh - Your First Semantic Agent
 *
 * This example shows how ridiculously easy it is to create
 * a self-coordinating agent swarm with semantic-mesh.
 *
 * Run: npx tsx examples/magic/01-hello-mesh.ts
 */

import { agent, task, watch, mesh } from '../../src/magic/index.js';

// ============================================================================
// Define an agent that watches for greetings
// ============================================================================

@agent({ capabilities: ['greetings', 'introductions'] })
async function friendlyBot() {
  console.log('👋 Friendly bot is ready!');

  // Watch for tasks that match "hello", "hi", or "greet"
  for await (const t of watch('hello', 'hi', 'greet')) {
    console.log(`\n💬 Received: "${t.payload.description}"`);

    // Do the work
    const response = `Hello! I'm a semantic agent. Nice to meet you! 🤖`;

    // Complete the task
    await t.complete({ response });

    console.log(`✅ Responded: "${response}"`);
  }
}

// ============================================================================
// Main execution
// ============================================================================

async function main() {
  console.log(`
╔═══════════════════════════════════════════╗
║   🪄 Hello Mesh                           ║
║   Your first semantic agent               ║
╚═══════════════════════════════════════════╝
  `);

  // Start the agent (auto-registers with mesh)
  friendlyBot();

  // Wait a moment for registration
  await delay(500);

  // Emit a greeting task
  console.log('\n📤 Emitting task: "Say hello to the world"');
  await mesh.emit(task`Say hello to the world`);

  // Wait for completion
  await delay(1000);

  // Emit another task
  console.log('\n📤 Emitting task: "Greet the user warmly"');
  await mesh.emit(task`Greet the user warmly`);

  // Wait for completion
  await delay(1000);

  // Show system status
  const state = await mesh.health();
  console.log('\n📊 System Status:');
  console.log(`  • Active agents: ${state.active_agents}`);
  console.log(`  • Tasks completed: ${state.completed_tasks}`);

  console.log('\n🎉 Success! Your first semantic agent works!\n');

  // Cleanup
  await mesh.close();
}

// Helper
function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Run
main().catch(console.error);
