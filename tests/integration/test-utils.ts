// Integration test utilities for production-ready testing
import { Mesh } from '../../src/core/mesh.js';
import { Agent } from '../../src/core/agent.js';
import { MemoryStorage } from '../../src/storage/memory.js';
import { EmbeddingProvider } from '../../src/embeddings/types.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Deterministic embedding provider for consistent testing
 */
export class DeterministicEmbeddings implements EmbeddingProvider {
  readonly dimensions = 384;

  async embed(text: string): Promise<number[]> {
    // Generate deterministic embeddings based on text content
    const hash = this.simpleHash(text);
    return new Array(this.dimensions).fill(0).map((_, i) => {
      const seed = hash + i;
      return Math.sin(seed) * 0.5 + Math.cos(seed * 0.7) * 0.3;
    });
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(t => this.embed(t)));
  }

  private simpleHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash;
  }
}

/**
 * Test fixture for mesh and agents
 */
export interface TestFixture {
  mesh: Mesh;
  agents: Agent[];
  storage: MemoryStorage;
  embeddings: DeterministicEmbeddings;
}

/**
 * Create test fixture with initialized mesh and agents
 */
export async function createTestFixture(
  agentCapabilities: string[][] = []
): Promise<TestFixture> {
  const storage = new MemoryStorage();
  await storage.initialize();

  const embeddings = new DeterministicEmbeddings();
  const mesh = new Mesh(storage, embeddings);
  await mesh.initialize();

  const agents: Agent[] = [];
  for (const capabilities of agentCapabilities) {
    const agent = new Agent(mesh, capabilities);
    await agent.register();
    agents.push(agent);
  }

  return { mesh, agents, storage, embeddings };
}

/**
 * Cleanup test fixture
 */
export async function cleanupTestFixture(fixture: TestFixture): Promise<void> {
  // Stop all agent heartbeats
  for (const agent of fixture.agents) {
    await agent.unregister();
  }

  // Close mesh
  await fixture.mesh.close();
}

/**
 * Wait for async condition with timeout
 */
export async function waitForCondition(
  condition: () => Promise<boolean>,
  timeoutMs: number = 5000,
  pollMs: number = 100
): Promise<void> {
  const startTime = Date.now();
  while (Date.now() - startTime < timeoutMs) {
    if (await condition()) {
      return;
    }
    await sleep(pollMs);
  }
  throw new Error(`Timeout waiting for condition after ${timeoutMs}ms`);
}

/**
 * Sleep utility
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Create test task
 */
export async function createTestTask(
  mesh: Mesh,
  description: string,
  metadata: Record<string, any> = {}
): Promise<string> {
  return mesh.emit({
    type: 'task_pending',
    payload: {
      description,
      ...metadata,
    },
  });
}

/**
 * Wait for task to reach specific state
 */
export async function waitForTaskState(
  mesh: Mesh,
  taskId: string,
  expectedType: string,
  timeoutMs: number = 5000
): Promise<void> {
  await waitForCondition(async () => {
    const result = await mesh.query(
      'SELECT type FROM events WHERE id = $1',
      [taskId]
    );
    return result.rows.length > 0 && (result.rows[0] as any).type === expectedType;
  }, timeoutMs);
}

/**
 * Get event by ID
 */
export async function getEvent(mesh: Mesh, eventId: string): Promise<any> {
  const result = await mesh.query(
    'SELECT * FROM events WHERE id = $1',
    [eventId]
  );
  return result.rows[0];
}

/**
 * Get all events of a specific type
 */
export async function getEventsByType(
  mesh: Mesh,
  type: string
): Promise<any[]> {
  const result = await mesh.query(
    'SELECT * FROM events WHERE type = $1 ORDER BY created_at',
    [type]
  );
  return result.rows;
}

/**
 * Count events matching condition
 */
export async function countEvents(
  mesh: Mesh,
  whereClause: string,
  params: any[] = []
): Promise<number> {
  const result = await mesh.query(
    `SELECT COUNT(*) as count FROM events WHERE ${whereClause}`,
    params
  );
  return parseInt((result.rows[0] as any).count, 10);
}

/**
 * Performance timing helper
 */
export class Timer {
  private startTime: number = 0;

  start(): void {
    this.startTime = Date.now();
  }

  elapsed(): number {
    return Date.now() - this.startTime;
  }

  assertElapsedLessThan(maxMs: number, message?: string): void {
    const elapsed = this.elapsed();
    if (elapsed > maxMs) {
      throw new Error(
        message || `Expected elapsed time < ${maxMs}ms, got ${elapsed}ms`
      );
    }
  }
}

/**
 * Mock webhook server for testing notifications
 */
export class MockWebhookServer {
  private requests: Array<{ url: string; body: any; headers: Record<string, string> }> = [];

  async send(url: string, body: any, headers: Record<string, string> = {}): Promise<void> {
    this.requests.push({ url, body, headers });
  }

  getRequests(): Array<{ url: string; body: any; headers: Record<string, string> }> {
    return [...this.requests];
  }

  clear(): void {
    this.requests = [];
  }

  getLastRequest(): { url: string; body: any; headers: Record<string, string> } | undefined {
    return this.requests[this.requests.length - 1];
  }
}

/**
 * Assert error type and message
 */
export function assertError(
  error: unknown,
  expectedType: new (...args: any[]) => Error,
  expectedMessagePattern?: RegExp
): void {
  if (!(error instanceof expectedType)) {
    throw new Error(
      `Expected error of type ${expectedType.name}, got ${error?.constructor.name}`
    );
  }
  if (expectedMessagePattern && !expectedMessagePattern.test((error as Error).message)) {
    throw new Error(
      `Expected error message to match ${expectedMessagePattern}, got: ${(error as Error).message}`
    );
  }
}

/**
 * Generate deterministic test data
 */
export function generateTestData(seed: string, count: number): string[] {
  const data: string[] = [];
  for (let i = 0; i < count; i++) {
    data.push(`${seed}_${i}`);
  }
  return data;
}

/**
 * Measure operation throughput
 */
export async function measureThroughput<T>(
  operation: () => Promise<T>,
  iterations: number
): Promise<{ throughput: number; avgLatency: number; results: T[] }> {
  const results: T[] = [];
  const startTime = Date.now();

  for (let i = 0; i < iterations; i++) {
    results.push(await operation());
  }

  const elapsed = Date.now() - startTime;
  return {
    throughput: iterations / (elapsed / 1000),
    avgLatency: elapsed / iterations,
    results,
  };
}

/**
 * Run concurrent operations and measure completion
 */
export async function runConcurrent<T>(
  operations: Array<() => Promise<T>>
): Promise<{ results: T[]; duration: number; errors: Error[] }> {
  const startTime = Date.now();
  const promises = operations.map(op =>
    op().catch(err => ({ error: err }))
  );

  const rawResults = await Promise.all(promises);
  const duration = Date.now() - startTime;

  const results: T[] = [];
  const errors: Error[] = [];

  for (const result of rawResults) {
    if (result && typeof result === 'object' && 'error' in result) {
      errors.push((result as any).error);
    } else {
      results.push(result as T);
    }
  }

  return { results, duration, errors };
}
