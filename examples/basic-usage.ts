// Basic usage example
import { MeshBuilder, Agent, SemanticCache, MeshObserver } from '../src/index.js';

async function main() {
  // Initialize mesh using builder pattern
  console.log('Initializing semantic mesh...');
  const mesh = await new MeshBuilder()
    .storage('pglite', { dataDir: 'idb://example-mesh' })
    .embeddings('local')
    .config({
      semanticThreshold: 0.15,
      enableMonitoring: true,
    })
    .build();

  console.log('Mesh initialized\n');

  // Initialize semantic cache
  const cache = new SemanticCache(mesh);

  // Create agents with different capabilities
  const coderAgent = new Agent(mesh, ['typescript', 'javascript', 'node.js', 'debugging']);
  const dataAgent = new Agent(mesh, ['data analysis', 'pandas', 'numpy', 'visualization']);

  await coderAgent.register();
  await dataAgent.register();

  coderAgent.startHeartbeat(30000);
  dataAgent.startHeartbeat(30000);

  console.log('Agents registered\n');

  // Submit some tasks
  console.log('Submitting tasks...');

  await mesh.emit({
    type: 'task_pending',
    path: '1',
    payload: {
      description: 'Create a TypeScript function to parse CSV files',
      priority: 2,
    },
  });

  await mesh.emit({
    type: 'task_pending',
    path: '2',
    payload: {
      description: 'Analyze sales data and generate visualization',
      priority: 1,
    },
  });

  console.log('Tasks submitted\n');

  // Coder agent subscribes to coding tasks
  console.log('Coder agent starting subscription...');
  const coderSub = await coderAgent.subscribe({
    semantic: { threshold: 0.85 },
  });

  // Data agent subscribes to data tasks
  console.log('Data agent starting subscription...');
  const dataSub = await dataAgent.subscribe({
    semantic: { threshold: 0.85 },
  });

  // Process tasks
  console.log('\nProcessing tasks...\n');

  // Simulate coder agent processing
  (async () => {
    for await (const task of coderSub) {
      try {
        console.log(`Coder agent claiming task: ${task.payload.description}`);
        const claimed = await coderAgent.claim(task.id);

        // Simulate work
        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Complete task
        await coderAgent.complete(task.id, {
          solution: 'CSV parser function created successfully',
          code: 'function parseCSV(data) { /* implementation */ }',
        });

        console.log(`Coder agent completed task: ${task.payload.description}\n`);
      } catch (error: any) {
        console.error('Coder agent error:', error.message);
      }
    }
  })();

  // Simulate data agent processing
  (async () => {
    for await (const task of dataSub) {
      try {
        console.log(`Data agent claiming task: ${task.payload.description}`);
        const claimed = await dataAgent.claim(task.id);

        // Simulate work
        await new Promise((resolve) => setTimeout(resolve, 1500));

        // Complete task
        await dataAgent.complete(task.id, {
          solution: 'Analysis complete with visualization',
          insights: ['Sales increased 20% Q4', 'Top product: Widget A'],
        });

        console.log(`Data agent completed task: ${task.payload.description}\n`);
      } catch (error: any) {
        console.error('Data agent error:', error.message);
      }
    }
  })();

  // Monitor system state using observer
  const observer = new MeshObserver(mesh);

  await observer.onSystemState((state) => {
    console.log('\n=== System State ===');
    console.log(`Unclaimed: ${state.unclaimed_tasks}`);
    console.log(`In Progress: ${state.in_progress_tasks}`);
    console.log(`Completed: ${state.completed_tasks}`);
    console.log(`Active Agents: ${state.active_agents}`);
    console.log('===================\n');
  });

  // Monitor failures
  await observer.onFailures((failure) => {
    console.log('Task failed:', failure.payload);
  });

  // Keep running
  await new Promise(() => {});
}

main().catch(console.error);
