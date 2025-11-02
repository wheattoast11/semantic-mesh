/**
 * Memory Management Demo
 *
 * Demonstrates the complete memory management system:
 * - Semantic GC with relevance-based eviction
 * - VRAM pressure monitoring and response
 * - Memory pool management across tiers
 * - Integrated lifecycle management
 */

import { Mesh } from '../src/core/mesh.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';
import {
  MemoryEnhancedLifecycleManager,
  type MemoryEnhancedConfig,
  SemanticGarbageCollector,
  VRAMPressureHandler,
  MemoryPoolManager,
} from '../src/runtime/index.js';

async function main() {
  console.log('=== Memory Management System Demo ===\n');

  // Initialize storage and embeddings
  const storage = new MemoryStorage();
  await storage.initialize();

  const embeddings = new LocalEmbeddings();
  await embeddings.initialize();

  // Initialize mesh
  const mesh = new Mesh(storage, embeddings);
  await mesh.initialize();

  console.log('✓ Mesh initialized\n');

  // Demo 1: Standalone Semantic GC
  await demoSemanticGC(mesh, storage, embeddings);

  // Demo 2: VRAM Pressure Handling
  await demoVRAMPressure();

  // Demo 3: Memory Pool Management
  await demoMemoryPools();

  // Demo 4: Integrated Lifecycle Manager
  await demoIntegratedLifecycle(mesh, storage, embeddings);

  // Cleanup
  await mesh.close();
  console.log('\n✓ Demo complete');
}

/**
 * Demo 1: Semantic Garbage Collector
 */
async function demoSemanticGC(
  mesh: Mesh,
  storage: MemoryStorage,
  embeddings: LocalEmbeddings
) {
  console.log('--- Demo 1: Semantic Garbage Collector ---\n');

  const gc = new SemanticGarbageCollector(mesh, storage, {
    memoryThreshold: 0.8,
    emergencyThreshold: 0.9,
    evictionTarget: 0.2,
    autoGCInterval: 5000,
    enableAutoGC: false, // Manual for demo
  });

  // Register semantic chunks
  console.log('Registering semantic chunks...');

  const chunks = [
    { id: 'chunk-1', content: 'machine learning algorithms', type: 'code' as const },
    { id: 'chunk-2', content: 'neural network architecture', type: 'code' as const },
    { id: 'chunk-3', content: 'data preprocessing pipeline', type: 'code' as const },
    { id: 'chunk-4', content: 'system constitution principles', type: 'constitution' as const },
    { id: 'chunk-5', content: 'api endpoint handlers', type: 'code' as const },
  ];

  for (const chunk of chunks) {
    const embedding = await embeddings.embed(chunk.content);
    await gc.register({
      id: chunk.id,
      embedding,
      content: chunk.content,
      type: chunk.type,
      size_bytes: chunk.content.length * 2,
      protected: chunk.type === 'constitution',
    });
    console.log(`  ✓ Registered ${chunk.id} (${chunk.type})`);
  }

  // Simulate access patterns (LRU)
  console.log('\nSimulating access patterns...');
  gc.access('chunk-1'); // Frequent access
  gc.access('chunk-1');
  gc.access('chunk-1');
  gc.access('chunk-2'); // Moderate access
  gc.access('chunk-2');
  // chunk-3 never accessed (will be evicted first)

  // Set active task context
  const taskEmbedding = await embeddings.embed('build machine learning model');
  gc.setActiveTaskContext([taskEmbedding]);
  console.log('  ✓ Set active task context: "build machine learning model"');

  // Calculate relevance scores
  console.log('\nRelevance scores:');
  const chunks_map = (gc as any).chunks;
  for (const [id, chunk] of chunks_map.entries()) {
    if (chunk.protected) continue;
    const score = gc.calculateRelevance(chunk);
    console.log(`  ${id}: ${score.toFixed(3)} (access_count: ${chunk.access_count})`);
  }

  // Get initial stats
  let stats = gc.getStats();
  console.log('\nInitial GC Stats:');
  console.log(`  Total chunks: ${stats.total_chunks}`);
  console.log(`  Protected: ${stats.protected_chunks}`);
  console.log(`  Evictable: ${stats.evictable_chunks}`);
  console.log(`  Total memory: ${(stats.total_bytes / 1024).toFixed(2)} KB`);

  // Force GC to demonstrate eviction
  console.log('\nForcing garbage collection...');
  const result = await gc.forceCollect();
  console.log(`  ✓ GC complete: freed ${result.freed_mb.toFixed(2)}MB, removed ${result.chunks_removed} chunks`);

  stats = gc.getStats();
  console.log('\nPost-GC Stats:');
  console.log(`  Total chunks: ${stats.total_chunks}`);
  console.log(`  GC cycles: ${stats.gc_count}`);
  console.log(`  Total freed: ${(stats.freed_bytes / 1024).toFixed(2)} KB`);

  await gc.shutdown();
  console.log('\n✓ Semantic GC demo complete\n');
}

/**
 * Demo 2: VRAM Pressure Handler
 */
async function demoVRAMPressure() {
  console.log('--- Demo 2: VRAM Pressure Handler ---\n');

  const vramHandler = new VRAMPressureHandler({
    monitorInterval: 1000,
    lowThreshold: 0.5,
    mediumThreshold: 0.7,
    highThreshold: 0.9,
    enableAutoResponse: false, // Manual for demo
    enableNotifications: true,
  });

  // Setup event listeners
  vramHandler.on('pressure', (status) => {
    console.log(`  VRAM Status: ${status.pressure} (${status.percentage.toFixed(1)}%)`);
  });

  vramHandler.on('quantization_changed', (level) => {
    console.log(`  → Quantization switched to ${level}`);
  });

  vramHandler.on('action', (action) => {
    console.log(`  → Action: ${action.action} - ${action.description}`);
  });

  console.log('Monitoring VRAM...');
  const status = await vramHandler.monitor();

  console.log('\nVRAM Status:');
  console.log(`  Total: ${status.total.toFixed(2)} GB`);
  console.log(`  Used: ${status.used.toFixed(2)} GB`);
  console.log(`  Available: ${status.available.toFixed(2)} GB`);
  console.log(`  Pressure: ${status.pressure}`);

  // Simulate pressure responses
  if (status.pressure === 'low') {
    console.log('\nSimulating high pressure response...');
    await (vramHandler as any).handleHighPressure();
  }

  const stats = vramHandler.getStats();
  console.log('\nVRAM Handler Stats:');
  console.log(`  Pressure events: ${stats.pressure_events}`);
  console.log(`  Critical events: ${stats.critical_events}`);
  console.log(`  Actions taken: ${stats.actions_taken}`);
  console.log(`  Peak usage: ${stats.peak_usage.toFixed(1)}%`);

  // Show action history
  const actions = vramHandler.getActionHistory(5);
  if (actions.length > 0) {
    console.log('\nRecent Actions:');
    actions.forEach((action) => {
      console.log(`  [${new Date(action.timestamp).toLocaleTimeString()}] ${action.action}`);
      console.log(`    ${action.description}`);
    });
  }

  await vramHandler.shutdown();
  console.log('\n✓ VRAM pressure demo complete\n');
}

/**
 * Demo 3: Memory Pool Management
 */
async function demoMemoryPools() {
  console.log('--- Demo 3: Memory Pool Management ---\n');

  const memoryPool = new MemoryPoolManager({
    totalBudget: 100 * 1024 * 1024, // 100MB for demo
    agentStateAllocation: 0.2,
    modelContextAllocation: 0.4,
    semanticMemoryAllocation: 0.3,
    skillCodeAllocation: 0.1,
    enableMonitoring: false, // Manual for demo
  });

  console.log('Memory pool allocations:');
  let stats = memoryPool.getStats();
  console.log(`  Semantic: ${(stats.semantic.total / (1024 * 1024)).toFixed(2)} MB (${(stats.semantic.total / stats.total.budget * 100).toFixed(0)}%)`);
  console.log(`  Agent State: ${(stats.agent_state.total / (1024 * 1024)).toFixed(2)} MB (${(stats.agent_state.total / stats.total.budget * 100).toFixed(0)}%)`);
  console.log(`  Model Context: ${(stats.model_context.total / (1024 * 1024)).toFixed(2)} MB (${(stats.model_context.total / stats.total.budget * 100).toFixed(0)}%)`);
  console.log(`  Skill Code: ${(stats.skill_code.total / (1024 * 1024)).toFixed(2)} MB (${(stats.skill_code.total / stats.total.budget * 100).toFixed(0)}%)`);

  // Allocate memory from different pools
  console.log('\nAllocating memory...');

  await memoryPool.allocate('semantic', 10 * 1024 * 1024, 'semantic-1', { tier: 'disk' });
  console.log('  ✓ Allocated 10MB to semantic pool');

  await memoryPool.allocate('agent_state', 5 * 1024 * 1024, 'agent-1', { tier: 'hot', protected: true });
  console.log('  ✓ Allocated 5MB to agent_state pool (protected)');

  await memoryPool.allocate('model_context', 20 * 1024 * 1024, 'context-1', { tier: 'warm' });
  console.log('  ✓ Allocated 20MB to model_context pool');

  // Track access
  memoryPool.access('semantic-1');
  memoryPool.access('semantic-1');
  memoryPool.access('semantic-1');
  console.log('  ✓ Tracked 3 accesses to semantic-1');

  // Show current usage
  stats = memoryPool.getStats();
  console.log('\nCurrent usage:');
  console.log(`  Total: ${stats.total.percentage.toFixed(1)}% (${(stats.total.used / (1024 * 1024)).toFixed(2)}MB)`);
  console.log(`  Semantic: ${stats.semantic.percentage.toFixed(1)}%`);
  console.log(`  Agent State: ${stats.agent_state.percentage.toFixed(1)}%`);
  console.log(`  Model Context: ${stats.model_context.percentage.toFixed(1)}%`);

  // Demonstrate tier management
  console.log('\nManaging memory tiers...');
  await memoryPool.promoteToHot('semantic-1');
  console.log('  ✓ Promoted semantic-1 to hot tier');

  await memoryPool.demoteToCold('context-1');
  console.log('  ✓ Demoted context-1 to cold tier');

  // Free memory
  console.log('\nFreeing memory...');
  await memoryPool.free('semantic-1');
  await memoryPool.free('context-1');
  console.log('  ✓ Freed 2 memory entries');

  stats = memoryPool.getStats();
  console.log(`  Total usage after free: ${stats.total.percentage.toFixed(1)}%`);

  await memoryPool.shutdown();
  console.log('\n✓ Memory pool demo complete\n');
}

/**
 * Demo 4: Integrated Lifecycle Manager
 */
async function demoIntegratedLifecycle(
  mesh: Mesh,
  storage: MemoryStorage,
  embeddings: LocalEmbeddings
) {
  console.log('--- Demo 4: Integrated Lifecycle Manager ---\n');

  const config: MemoryEnhancedConfig = {
    autoRegister: true,
    enableHeartbeat: false, // Disable for demo
    notifyOnCriticalFailure: true,

    gcConfig: {
      memoryThreshold: 0.8,
      autoGCInterval: 10000,
      enableAutoGC: false, // Manual for demo
    },

    vramConfig: {
      monitorInterval: 5000,
      enableAutoResponse: false, // Manual for demo
      enableNotifications: false,
    },

    memoryPoolConfig: {
      totalBudget: 100 * 1024 * 1024,
      enableMonitoring: false, // Manual for demo
    },
  };

  const manager = new MemoryEnhancedLifecycleManager(mesh, storage, config);
  await manager.initialize();

  console.log('✓ Memory-enhanced lifecycle manager initialized');

  // Spawn test agent
  console.log('\nSpawning task agent...');
  const { ref, agent } = await manager.spawnTaskAgent({
    name: 'memory-test-agent',
    capabilities: ['memory-testing', 'demo-capability'],
  });
  console.log(`  ✓ Agent spawned: ${ref.id}`);

  // Get integrated memory stats
  console.log('\nIntegrated Memory Statistics:');
  const memStats = manager.getMemoryStats();

  console.log('\n  GC Stats:');
  console.log(`    Total chunks: ${memStats.gc.total_chunks}`);
  console.log(`    GC cycles: ${memStats.gc.gc_count}`);

  console.log('\n  VRAM Status:');
  console.log(`    Pressure: ${memStats.vram.pressure}`);
  console.log(`    Usage: ${memStats.vram.percentage.toFixed(1)}%`);

  console.log('\n  Memory Pools:');
  console.log(`    Total usage: ${memStats.pools.total.percentage.toFixed(1)}%`);
  console.log(`    Semantic: ${memStats.pools.semantic.percentage.toFixed(1)}%`);
  console.log(`    Agent State: ${memStats.pools.agent_state.percentage.toFixed(1)}%`);
  console.log(`    Model Context: ${memStats.pools.model_context.percentage.toFixed(1)}%`);

  // Force manual GC through manager
  console.log('\nForcing manual GC through lifecycle manager...');
  const gcResult = await manager.forceGC();
  console.log(`  ✓ GC Result: freed ${gcResult.freed_mb.toFixed(2)}MB, removed ${gcResult.chunks_removed} chunks`);

  // Access individual components
  const gc = manager.getGC();
  const vramHandler = manager.getVRAMHandler();
  const memoryPool = manager.getMemoryPool();

  console.log('\n✓ Component access verified:');
  console.log(`  GC: ${gc.constructor.name}`);
  console.log(`  VRAM Handler: ${vramHandler.constructor.name}`);
  console.log(`  Memory Pool: ${memoryPool.constructor.name}`);

  // Cleanup
  await manager.terminateAgent(ref.id);
  console.log('\n  ✓ Agent terminated');

  await manager.shutdown();
  console.log('  ✓ Lifecycle manager shutdown complete');
  console.log('\n✓ Integrated lifecycle demo complete\n');
}

// Run demo
main().catch((error) => {
  console.error('Demo failed:', error);
  process.exit(1);
});
