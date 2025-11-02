/**
 * Health Check System for Production Deployment
 *
 * Provides endpoints for Kubernetes/ECS health probes and monitoring
 */

import type { Mesh } from '../core/mesh.js';

export interface HealthCheck {
  status: 'healthy' | 'unhealthy';
  latency_ms?: number;
  error?: string;
  details?: any;
}

export interface ViewRefreshHealth {
  enabled: boolean;
  interval_ms: number;
  last_refresh?: Date;
  views: string[];
}

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  uptime_seconds: number;
  timestamp: string;
  checks: {
    database: HealthCheck;
    embeddings: HealthCheck;
    memory: HealthCheck;
  };
  viewRefresh?: ViewRefreshHealth;
}

/**
 * Quick liveness check (< 100ms)
 * Use for Kubernetes livenessProbe
 */
export async function liveness(mesh: Mesh): Promise<{ alive: boolean }> {
  try {
    // Just check if mesh is initialized
    return { alive: mesh !== null && mesh !== undefined };
  } catch {
    return { alive: false };
  }
}

/**
 * Deep readiness check (< 500ms)
 * Use for Kubernetes readinessProbe
 */
export async function readiness(mesh: Mesh): Promise<HealthStatus> {
  const startTime = Date.now();

  const checks = {
    database: await checkDatabase(mesh),
    embeddings: await checkEmbeddings(mesh),
    memory: checkMemory(),
  };

  const viewRefresh = checkViewRefresh(mesh);

  // Determine overall status
  let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';

  if (checks.database.status === 'unhealthy' || checks.embeddings.status === 'unhealthy') {
    status = 'unhealthy';
  } else if (checks.memory.status === 'unhealthy') {
    status = 'degraded';
  }

  // If check took too long, mark as degraded
  const duration = Date.now() - startTime;
  if (duration > 500 && status === 'healthy') {
    status = 'degraded';
  }

  return {
    status,
    version: process.env.npm_package_version || '0.1.0',
    uptime_seconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    checks,
    viewRefresh,
  };
}

/**
 * Database health check
 */
async function checkDatabase(mesh: Mesh): Promise<HealthCheck> {
  const start = Date.now();

  try {
    // Simple query to verify database connectivity
    await mesh.query('SELECT 1');

    const latency = Date.now() - start;

    if (latency > 200) {
      return {
        status: 'unhealthy',
        latency_ms: latency,
        error: 'Database latency exceeds 200ms threshold',
      };
    }

    return {
      status: 'healthy',
      latency_ms: latency,
    };
  } catch (error: any) {
    return {
      status: 'unhealthy',
      latency_ms: Date.now() - start,
      error: error.message,
    };
  }
}

/**
 * Embeddings service health check
 */
async function checkEmbeddings(mesh: Mesh): Promise<HealthCheck> {
  const start = Date.now();

  try {
    const embeddings = mesh.getEmbeddings();

    // Try to embed a test string
    const testEmbedding = await embeddings.embed('health check test');

    const latency = Date.now() - start;

    // Verify embedding is valid
    if (!Array.isArray(testEmbedding) || testEmbedding.length === 0) {
      return {
        status: 'unhealthy',
        latency_ms: latency,
        error: 'Invalid embedding returned',
      };
    }

    if (latency > 1000) {
      return {
        status: 'unhealthy',
        latency_ms: latency,
        error: 'Embedding latency exceeds 1s threshold',
      };
    }

    return {
      status: 'healthy',
      latency_ms: latency,
      details: {
        dimensions: testEmbedding.length,
      },
    };
  } catch (error: any) {
    return {
      status: 'unhealthy',
      latency_ms: Date.now() - start,
      error: error.message,
    };
  }
}

/**
 * Memory health check
 */
function checkMemory(): HealthCheck {
  const usage = process.memoryUsage();
  const heapUsedMB = Math.round(usage.heapUsed / 1024 / 1024);
  const heapTotalMB = Math.round(usage.heapTotal / 1024 / 1024);
  const usagePercent = (usage.heapUsed / usage.heapTotal) * 100;

  // Alert if > 90% memory usage
  if (usagePercent > 90) {
    return {
      status: 'unhealthy',
      error: `Memory usage at ${usagePercent.toFixed(1)}% (${heapUsedMB}MB / ${heapTotalMB}MB)`,
      details: {
        heapUsedMB,
        heapTotalMB,
        usagePercent: usagePercent.toFixed(1),
      },
    };
  }

  return {
    status: 'healthy',
    details: {
      heapUsedMB,
      heapTotalMB,
      usagePercent: usagePercent.toFixed(1),
    },
  };
}

/**
 * View refresh health check
 */
function checkViewRefresh(mesh: Mesh): ViewRefreshHealth {
  // Access internal config via type assertion (safe - we control Mesh)
  const meshInternal = mesh as any;

  return {
    enabled: meshInternal.viewRefreshConfig?.enabled ?? false,
    interval_ms: meshInternal.viewRefreshConfig?.intervalMs ?? 0,
    views: meshInternal.viewRefreshConfig?.views ?? [],
  };
}
