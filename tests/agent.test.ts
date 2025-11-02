import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { Mesh } from '../src/core/mesh.js';
import { Agent } from '../src/core/agent.js';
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

describe('Agent', () => {
  let mesh: Mesh;
  let agent: Agent;

  beforeEach(async () => {
    const storage = new MemoryStorage();
    await storage.initialize();
    const embeddings = new MockEmbeddings();

    mesh = new Mesh(storage, embeddings);
    await mesh.initialize();

    agent = new Agent(mesh, ['typescript', 'testing']);
  });

  afterEach(async () => {
    await mesh.close();
  });

  test('should register agent', async () => {
    await agent.register();

    const result = await mesh.query('SELECT * FROM agents WHERE id = $1', [agent.id]);
    expect(result.rows.length).toBe(1);
  });

  test('should have capabilities', async () => {
    await agent.register();
    expect(agent['capabilities']).toEqual(['typescript', 'testing']);
  });
});
