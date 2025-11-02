import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { MeshBuilder } from '../src/core/builder.js';
import { Agent } from '../src/core/agent.js';
import { Mesh } from '../src/core/mesh.js';
import { getGlobalMetrics, resetGlobalMetrics } from '../src/observability/metrics.js';

describe('Prometheus Metrics', () => {
  let mesh: Mesh;
  let agent: Agent;

  beforeEach(() => {
    resetGlobalMetrics();
  });

  afterEach(async () => {
    if (agent) {
      await agent.destroy();
    }
    if (mesh) {
      await mesh.close();
    }
  });

  it('should track event emissions', async () => {
    mesh = await new MeshBuilder().storage('memory').embeddings('local').build();
    const metrics = mesh.getMetrics();

    await mesh.emit({
      type: 'task_pending',
      payload: { description: 'Test task', priority: 1 },
    });

    const metricsText = await metrics.getMetrics();
    expect(metricsText).toContain('semantic_mesh_events_total');
    expect(metricsText).toContain('semantic_mesh_tasks_emitted_total');
  });

  it('should track task claims and completions', async () => {
    mesh = await MeshBuilder.create('memory://test-metrics-tasks');
    agent = new Agent(mesh, ['test']);
    await agent.register();

    const metrics = mesh.getMetrics();

    // Emit task
    const taskId = await mesh.emit({
      type: 'task_pending',
      payload: { description: 'Test task' },
    });

    // Claim and complete
    const task = await agent.claim(taskId);
    await agent.complete(taskId, { result: 'success' });

    const metricsText = await metrics.getMetrics();
    expect(metricsText).toContain('semantic_mesh_tasks_claimed_total');
    expect(metricsText).toContain('semantic_mesh_tasks_completed_total');
    expect(metricsText).toContain('semantic_mesh_task_duration_seconds');
  });

  it('should track task failures', async () => {
    mesh = await MeshBuilder.create('memory://test-metrics-failures');
    agent = new Agent(mesh, ['test']);
    await agent.register();

    const taskId = await mesh.emit({
      type: 'task_pending',
      payload: { description: 'Test task' },
    });

    await agent.claim(taskId);
    await agent.fail(taskId, new Error('Test error'));

    const metrics = mesh.getMetrics();
    const metricsText = await metrics.getMetrics();

    expect(metricsText).toContain('semantic_mesh_tasks_failed_total');
  });

  it('should update system state gauges', async () => {
    mesh = await MeshBuilder.create('memory://test-metrics-gauges');
    agent = new Agent(mesh, ['test']);
    await agent.register();

    await mesh.emit({
      type: 'task_pending',
      payload: { description: 'Test task' },
    });

    await mesh.getSystemState();

    const metrics = mesh.getMetrics();
    const metricsText = await metrics.getMetrics();

    expect(metricsText).toContain('semantic_mesh_active_agents');
    expect(metricsText).toContain('semantic_mesh_unclaimed_tasks');
  });

  it('should export metrics in Prometheus format', async () => {
    mesh = await MeshBuilder.create('memory://test-metrics-format');
    const metrics = mesh.getMetrics();

    const metricsText = await metrics.getMetrics();

    // Verify Prometheus format
    expect(metricsText).toContain('# HELP');
    expect(metricsText).toContain('# TYPE');
    expect(typeof metricsText).toBe('string');
  });

  it('should support JSON format', async () => {
    mesh = await MeshBuilder.create('memory://test-metrics-json');
    const metrics = mesh.getMetrics();

    const metricsJSON = await metrics.getMetricsJSON();

    expect(Array.isArray(metricsJSON)).toBe(true);
    expect(metricsJSON.length).toBeGreaterThan(0);
  });

  it('should track query duration', async () => {
    mesh = await MeshBuilder.create('memory://test-metrics-query');

    await mesh.query('SELECT 1');

    const metrics = mesh.getMetrics();
    const metricsText = await metrics.getMetrics();

    expect(metricsText).toContain('semantic_mesh_query_duration_seconds');
  });

  it('should track agent registration', async () => {
    mesh = await MeshBuilder.create('memory://test-metrics-agent-reg');
    agent = new Agent(mesh, ['test']);

    await agent.register();

    const metrics = mesh.getMetrics();
    const metricsText = await metrics.getMetrics();

    expect(metricsText).toContain('semantic_mesh_agents_registered_total');
  });

  it('should track task completion time summary', async () => {
    mesh = await MeshBuilder.create('memory://test-metrics-summary');
    agent = new Agent(mesh, ['test']);
    await agent.register();

    const taskId = await mesh.emit({
      type: 'task_pending',
      payload: { description: 'Test task' },
    });

    await agent.claim(taskId);
    await agent.complete(taskId, { result: 'success' });

    const metrics = mesh.getMetrics();
    const metricsText = await metrics.getMetrics();

    expect(metricsText).toContain('semantic_mesh_task_completion_time_seconds');
  });

  it('should isolate metrics by room_id', async () => {
    const mesh1 = await MeshBuilder.create('memory://test-metrics-room1');
    const mesh2 = new MeshBuilder()
      .storage('memory')
      .embeddings('local')
      .config({ roomId: 'room2' })
      .build();

    await (await mesh2).emit({
      type: 'task_pending',
      payload: { description: 'Task in room2' },
    });

    const metrics = mesh1.getMetrics();
    const metricsText = await metrics.getMetrics();

    // Should have room_id labels
    expect(metricsText).toContain('room_id');

    await (await mesh2).close();
    await mesh1.close();
  });
});
