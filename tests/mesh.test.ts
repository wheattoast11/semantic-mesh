import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { Mesh } from '../src/core/mesh.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { EmbeddingProvider } from '../src/embeddings/types.js';

// Simple mock embedding provider for testing
class MockEmbeddings implements EmbeddingProvider {
  readonly dimensions = 384;

  async embed(text: string): Promise<number[]> {
    return new Array(this.dimensions).fill(0).map((_, i) =>
      Math.sin(text.charCodeAt(0) + i)
    );
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(t => this.embed(t)));
  }
}

describe('Mesh', () => {
  let mesh: Mesh;

  beforeEach(async () => {
    const storage = new MemoryStorage();
    await storage.initialize();
    const embeddings = new MockEmbeddings();

    mesh = new Mesh(storage, embeddings);
    await mesh.initialize();
  });

  afterEach(async () => {
    await mesh.close();
  });

  test('should initialize successfully', async () => {
    expect(mesh).toBeDefined();
  });

  test('should emit events', async () => {
    const eventId = await mesh.emit({
      type: 'task_pending',
      payload: { description: 'Test task' },
    });

    expect(eventId).toBeDefined();
  });

  test('should query events', async () => {
    await mesh.emit({
      type: 'task_pending',
      payload: { description: 'Test task' },
    });

    const result = await mesh.query('SELECT * FROM events');
    expect(result.rows.length).toBeGreaterThan(0);
  });
});
