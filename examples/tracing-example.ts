/**
 * Tracing Example - Demonstrates OpenTelemetry tracing in semantic-mesh
 *
 * This example shows:
 * - How to initialize tracing
 * - Automatic instrumentation of mesh and agent operations
 * - Custom span creation
 * - Trace context propagation across events
 * - Viewing traces in Jaeger
 *
 * Prerequisites:
 * - Run Jaeger: docker run -d -p 16686:16686 -p 4318:4318 -e COLLECTOR_OTLP_ENABLED=true jaegertracing/all-in-one:latest
 * - View traces at http://localhost:16686
 */

import {
  MeshBuilder,
  Agent,
  initializeTracing,
  shutdownTracing,
  withSpan,
  getTraceContext,
  SPAN_NAMES,
  SEMANTIC_ATTRIBUTES,
  SpanKind,
  DEVELOPMENT_TRACING_CONFIG,
} from '../dist/index.js';

async function main() {
  console.log('=== OpenTelemetry Tracing Example ===\n');

  // 1. Initialize tracing with development config (100% sampling + console output)
  console.log('1. Initializing tracing...');
  initializeTracing({
    ...DEVELOPMENT_TRACING_CONFIG,
    serviceName: 'tracing-example',
    serviceVersion: '1.0.0',
  });
  console.log('   ✓ Tracing initialized with Jaeger exporter at http://localhost:4318\n');

  // 2. Create mesh (operations are automatically traced)
  console.log('2. Initializing mesh...');
  const mesh = await new MeshBuilder()
    .withLocalEmbeddings()
    .withMemoryStorage()
    .build();
  console.log('   ✓ Mesh initialized (spans created for initialization)\n');

  // 3. Register agent (automatically traced)
  console.log('3. Registering agent...');
  const agent = new Agent(mesh, ['image-processing', 'object-detection']);
  await agent.register();
  console.log(`   ✓ Agent registered: ${agent.id}\n`);

  // 4. Emit task with automatic tracing
  console.log('4. Emitting task (with automatic trace context propagation)...');
  const taskId = await mesh.emit({
    type: 'task_pending',
    payload: {
      description: 'Detect objects in image',
      image_url: 'https://example.com/image.jpg',
    },
  });
  console.log(`   ✓ Task emitted: ${taskId}`);

  // Get trace context from current span
  const traceContext = getTraceContext();
  if (traceContext) {
    console.log(`   ✓ Trace ID: ${traceContext.traceId}`);
    console.log(`   ✓ Span ID: ${traceContext.spanId}\n`);
  }

  // 5. Custom span for business logic
  console.log('5. Custom span for image processing...');
  await withSpan(
    'process-image',
    async (span) => {
      // Add custom attributes
      span.setAttributes({
        'image.url': 'https://example.com/image.jpg',
        'image.format': 'jpeg',
        'processing.algorithm': 'yolo-v8',
      });

      // Simulate processing
      console.log('   Processing image...');
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Add result attributes
      span.setAttribute('objects.detected', 3);
      span.setAttribute('processing.duration_ms', 100);

      console.log('   ✓ Image processed (custom span recorded)\n');
    },
    { kind: SpanKind.INTERNAL }
  );

  // 6. Claim task (automatically traced)
  console.log('6. Claiming task...');
  const task = await agent.claim(taskId);
  console.log(`   ✓ Task claimed: ${task.id}\n`);

  // 7. Build context (automatically traced with history retrieval)
  console.log('7. Building agent context...');
  const context = await agent.buildContext(task);
  console.log(`   ✓ Context built with ${context.relevant_history.length} relevant events\n`);

  // 8. Complete task (automatically traced)
  console.log('8. Completing task...');
  await agent.complete(taskId, {
    objects: [
      { type: 'car', confidence: 0.95 },
      { type: 'person', confidence: 0.89 },
      { type: 'bicycle', confidence: 0.76 },
    ],
    processing_time_ms: 100,
  });
  console.log(`   ✓ Task completed\n`);

  // 9. Emit child task with parent trace context
  console.log('9. Emitting child task (inherits trace context)...');
  const childTaskId = await mesh.emit({
    type: 'task_pending',
    parent_id: taskId,
    payload: {
      description: 'Generate thumbnail for detected objects',
      parent_task_id: taskId,
    },
  });
  console.log(`   ✓ Child task emitted: ${childTaskId}\n`);

  // 10. Query with tracing
  console.log('10. Querying system state...');
  const systemState = await mesh.getSystemState();
  console.log(`   ✓ System state: ${systemState.completed_tasks} completed, ${systemState.active_agents} agents\n`);

  // 11. Demonstrate trace context in database
  console.log('11. Querying events with trace context...');
  const eventsInTrace = await mesh.query(
    `SELECT id, type, trace_id, span_id FROM events WHERE trace_id IS NOT NULL ORDER BY created_at DESC LIMIT 5`
  );
  console.log(`   ✓ Found ${eventsInTrace.rows.length} events with trace context:`);
  eventsInTrace.rows.forEach((row: any) => {
    console.log(`      - ${row.type}: trace=${row.trace_id?.substring(0, 8)}... span=${row.span_id?.substring(0, 8)}...`);
  });
  console.log();

  // 12. Demonstrate error tracing
  console.log('12. Demonstrating error tracing...');
  try {
    await withSpan(
      'simulate-error',
      async (span) => {
        span.setAttribute('operation.type', 'test-error');
        throw new Error('Simulated error for tracing demo');
      }
    );
  } catch (error) {
    console.log(`   ✓ Error traced: ${(error as Error).message}\n`);
  }

  // 13. Cleanup
  console.log('13. Cleaning up...');
  await agent.destroy();
  await mesh.close();
  console.log('   ✓ Mesh closed\n');

  // 14. Shutdown tracing (flush pending spans)
  console.log('14. Shutting down tracing...');
  await shutdownTracing();
  console.log('   ✓ Tracing shutdown complete\n');

  console.log('=== Example Complete ===\n');
  console.log('Next steps:');
  console.log('1. Open Jaeger UI at http://localhost:16686');
  console.log('2. Select service: "tracing-example"');
  console.log('3. Click "Find Traces"');
  console.log('4. Explore the trace timeline and span details\n');
  console.log('Key things to look for:');
  console.log('- Parent-child relationships between spans');
  console.log('- Custom attributes on spans (image.url, objects.detected, etc.)');
  console.log('- Trace context propagation across events');
  console.log('- Error spans with exception details');
  console.log('- Query timing and result counts\n');
}

// Run example
main().catch((error) => {
  console.error('Example failed:', error);
  process.exit(1);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await shutdownTracing();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\nShutting down...');
  await shutdownTracing();
  process.exit(0);
});
