// Example usage of the conversational agent with semantic mesh
import { Mesh, ConversationalAgent } from './index.js';

async function main() {
  // Initialize mesh
  console.log('Initializing semantic mesh...');
  const mesh = new Mesh({
    dataDir: 'idb://conversational-mesh',
    semanticThreshold: 0.15,
    enableMonitoring: true,
  });

  await mesh.initialize();
  console.log('Mesh initialized\n');

  // Create a conversational agent with specific capabilities
  const agent = new ConversationalAgent(mesh, ['typescript', 'javascript', 'node.js', 'debugging']);
  
  // Initialize the agent
  await agent.initialize();
  
  // Create a conversation session
  const sessionId = agent.createSession('user123');
  console.log(`Session created: ${sessionId}\n`);

  // Process natural language input
  console.log('Processing user input...');
  const result1 = await agent.processInput('Create a TypeScript function to parse CSV files');
  console.log('Result:', result1);
  
  // Process another input
  const result2 = await agent.processInput('Analyze sales data and generate visualization');
  console.log('Result:', result2);
  
  // Get session information
  const sessionInfo = agent.getSessionInfo();
  console.log('\nSession info:', sessionInfo);
  
  // Simulate agent processing tasks
  console.log('\nStarting task subscription...');
  const subscription = await agent.subscribeToTasks({
    semantic: { threshold: 0.85 },
  });
  
  // Process tasks in the background
  (async () => {
    for await (const task of subscription) {
      try {
        console.log(`Agent claiming task: ${task.payload.description}`);
        const claimed = await agent.claimTask(task.id);
        
        // Simulate work
        await new Promise((resolve) => setTimeout(resolve, 1000));
        
        // Complete task
        await agent.completeTask(task.id, {
          solution: 'Task completed successfully',
          result: 'Processed task: ' + task.payload.description,
        });
        
        console.log(`Agent completed task: ${task.payload.description}\n`);
      } catch (error: any) {
        console.error('Agent error:', error.message);
      }
    }
  })();
  
  // Monitor system state
  setInterval(async () => {
    const state = await mesh.getSystemState();
    console.log('\n=== System State ===');
    console.log(`Unclaimed: ${state.unclaimed_tasks}`);
    console.log(`In Progress: ${state.in_progress_tasks}`);
    console.log(`Completed: ${state.completed_tasks}`);
    console.log(`Active Agents: ${state.active_agents}`);
    console.log('===================\n');
  }, 5000);
  
  // Keep running for demonstration
  console.log('\nConversation agent is now running. Press Ctrl+C to stop.');
}

main().catch(console.error);