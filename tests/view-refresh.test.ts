import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { MeshBuilder } from '../src/core/builder.js';
import { Mesh } from '../src/core/mesh.js';

describe('Background View Refresh', () => {
  let mesh: Mesh;

  afterEach(async () => {
    if (mesh) {
      await mesh.close();
    }
  });

  it('should start background refresh on initialization', async () => {
    mesh = await new MeshBuilder().storage('memory').embeddings('local').build();

    // Verify mesh has refresh interval running
    const meshInternal = mesh as any;
    expect(meshInternal.viewRefreshInterval).not.toBeNull();
  });

  it('should disable refresh when configured', async () => {
    const builder = new MeshBuilder()
      .storage('memory')
      .embeddings('local')
      .config({
        viewRefresh: { enabled: false },
      });

    mesh = await builder.build();

    const meshInternal = mesh as any;
    expect(meshInternal.viewRefreshInterval).toBeNull();
  });

  it('should stop refresh on close', async () => {
    mesh = await new MeshBuilder().storage('memory').embeddings('local').build();

    const meshInternal = mesh as any;
    expect(meshInternal.viewRefreshInterval).not.toBeNull();

    await mesh.close();
    expect(meshInternal.viewRefreshInterval).toBeNull();
  });

  it('should query system state without blocking', async () => {
    mesh = await new MeshBuilder().storage('memory').embeddings('local').build();

    const start = Date.now();
    const state = await mesh.getSystemState();
    const duration = Date.now() - start;

    // Should be fast (< 100ms) since no blocking refresh
    expect(duration).toBeLessThan(100);
    expect(state).toBeDefined();
  });

  it('should handle refresh errors gracefully', async () => {
    const errorHandler = jest.fn();

    const builder = new MeshBuilder()
      .storage('memory')
      .embeddings('local')
      .config({
        viewRefresh: {
          enabled: true,
          intervalMs: 100, // Fast for testing
          onError: errorHandler,
        },
      });

    mesh = await builder.build();

    // Wait for a refresh cycle
    await new Promise(resolve => setTimeout(resolve, 150));

    // Should not crash if refresh fails
    expect(mesh).toBeDefined();
  });

  it('should use custom refresh interval', async () => {
    const customInterval = 2000;

    const builder = new MeshBuilder()
      .storage('memory')
      .embeddings('local')
      .config({
        viewRefresh: {
          enabled: true,
          intervalMs: customInterval,
        },
      });

    mesh = await builder.build();

    const meshInternal = mesh as any;
    expect(meshInternal.viewRefreshConfig.intervalMs).toBe(customInterval);
  });

  it('should refresh specified views only', async () => {
    const customViews = ['system_state', 'system_potential'];

    const builder = new MeshBuilder()
      .storage('memory')
      .embeddings('local')
      .config({
        viewRefresh: {
          enabled: true,
          views: customViews,
        },
      });

    mesh = await builder.build();

    const meshInternal = mesh as any;
    expect(meshInternal.viewRefreshConfig.views).toEqual(customViews);
  });

  it('should query system potential without blocking', async () => {
    mesh = await MeshBuilder.create('memory://test-potential-perf');

    const start = Date.now();
    const potential = await mesh.getSystemPotential();
    const duration = Date.now() - start;

    // Should be fast (< 100ms) since no blocking refresh
    expect(duration).toBeLessThan(100);
    expect(potential).toBeDefined();
  });
});
