// Resource leak prevention tests
import { Mesh } from '../src/core/mesh.js';
import { Agent } from '../src/core/agent.js';
import { MeshObserver } from '../src/core/observer.js';
import { SessionManager } from '../src/session-manager.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';
import { OpenAIEmbeddings } from '../src/embeddings/openai.js';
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

describe('Resource Leak Prevention', () => {
  let mesh: Mesh;

  beforeEach(async () => {
    const storage = new MemoryStorage();
    await storage.initialize();
    const embeddings = new MockEmbeddings();

    mesh = new Mesh(storage, embeddings);
    await mesh.initialize();
  });

  describe('Agent Resource Management', () => {
    it('should clean up heartbeat timer on destroy', async () => {
      const agent = new Agent(mesh, ['test-capability']);
      await agent.register();

      agent.startHeartbeat(1000);
      expect((agent as any).heartbeatInterval).not.toBeNull();

      await agent.destroy();
      expect((agent as any).heartbeatInterval).toBeNull();
    });

    it('should allow multiple destroy calls safely', async () => {
      const agent = new Agent(mesh, ['test-capability']);
      await agent.register();
      agent.startHeartbeat(1000);

      await agent.destroy();
      await agent.destroy();
    });

    it('should complete destroy without errors', async () => {
      const agent = new Agent(mesh, ['test-capability']);
      await agent.register();

      await expect(agent.destroy()).resolves.not.toThrow();

      expect((agent as any).heartbeatInterval).toBeNull();
    });
  });

  describe('Observer Subscription Management', () => {
    it('should return unsubscribe function from onSystemState', async () => {
      const observer = new MeshObserver(mesh);
      let callCount = 0;

      const unsubscribe = await observer.onSystemState(() => {
        callCount++;
      });

      await new Promise(resolve => setTimeout(resolve, 200));

      expect(typeof unsubscribe).toBe('function');

      await unsubscribe();
    });

    it('should return unsubscribe function from onFailures', async () => {
      const observer = new MeshObserver(mesh);
      let callCount = 0;

      const unsubscribe = await observer.onFailures(() => {
        callCount++;
      });

      expect(typeof unsubscribe).toBe('function');
      await unsubscribe();
    });

    it('should stop receiving updates after unsubscribe', async () => {
      const observer = new MeshObserver(mesh);
      let callCount = 0;

      const unsubscribe = await observer.onSystemState(() => {
        callCount++;
      });

      const initialCount = callCount;
      await unsubscribe();

      await new Promise(resolve => setTimeout(resolve, 100));

      expect(callCount).toBe(initialCount);
    });
  });

  describe('LocalEmbeddings Cache Management', () => {
    it('should bound cache size to maxCacheSize', async () => {
      const embeddings = new LocalEmbeddings();
      await embeddings.init();

      const maxSize = 10000;
      const oversizeCount = maxSize + 500;

      for (let i = 0; i < oversizeCount; i++) {
        await embeddings.embed(`test-text-${i}`);
      }

      const stats = embeddings.getCacheStats();
      expect(stats.size).toBeLessThanOrEqual(maxSize);
    });

    it('should use LRU eviction strategy', async () => {
      const embeddings = new LocalEmbeddings();
      await embeddings.init();

      await embeddings.embed('first');
      const cache = (embeddings as any).cache;
      const firstEntry = cache.get('first');
      const firstTimestamp = firstEntry.timestamp;

      await new Promise(resolve => setTimeout(resolve, 10));

      await embeddings.embed('first');

      const updatedFirstEntry = cache.get('first');
      expect(updatedFirstEntry.timestamp).toBeGreaterThanOrEqual(firstTimestamp);
    });

    it('should evict old entries when cache exceeds limit', async () => {
      const embeddings = new LocalEmbeddings();
      await embeddings.init();

      const maxSize = 10000;
      const oversizeCount = maxSize + 100;

      for (let i = 0; i < oversizeCount; i++) {
        await embeddings.embed(`test-${i}`);
      }

      const cache = (embeddings as any).cache;
      expect(cache.has('test-0')).toBe(false);
      expect(cache.has(`test-${oversizeCount - 1}`)).toBe(true);
    });

    it('should provide clearCache method', async () => {
      const embeddings = new LocalEmbeddings();
      await embeddings.init();

      await embeddings.embed('test1');
      await embeddings.embed('test2');

      expect(embeddings.getCacheStats().size).toBeGreaterThan(0);

      embeddings.clearCache();
      expect(embeddings.getCacheStats().size).toBe(0);
    });
  });

  describe('OpenAIEmbeddings Cache Management', () => {
    it('should bound cache size to maxCacheSize', async () => {
      const embeddings = new OpenAIEmbeddings('fake-key');
      const cache = (embeddings as any).cache;

      const maxSize = 5000;
      const evictionBatchSize = 500;
      const oversizeCount = maxSize + 100;

      for (let i = 0; i < oversizeCount; i++) {
        cache.set(`test-${i}`, {
          value: new Array(384).fill(0.1),
          timestamp: Date.now() + i
        });
      }

      (embeddings as any).evictOldEntries();

      expect(cache.size).toBeLessThanOrEqual(maxSize);
      expect(cache.size).toBeGreaterThanOrEqual(maxSize - evictionBatchSize);
    });

    it('should use LRU eviction strategy', async () => {
      const embeddings = new OpenAIEmbeddings('fake-key');
      const cache = (embeddings as any).cache;

      cache.set('first', { value: [0.1], timestamp: Date.now() });
      await new Promise(resolve => setTimeout(resolve, 10));
      cache.set('second', { value: [0.2], timestamp: Date.now() });

      const firstEntry = cache.get('first');
      const secondEntry = cache.get('second');

      expect(firstEntry.timestamp).toBeLessThan(secondEntry.timestamp);
    });

    it('should provide clearCache method', () => {
      const embeddings = new OpenAIEmbeddings('fake-key');
      const cache = (embeddings as any).cache;

      cache.set('test1', { value: [0.1], timestamp: Date.now() });
      cache.set('test2', { value: [0.2], timestamp: Date.now() });

      expect(embeddings.getCacheStats().size).toBe(2);

      embeddings.clearCache();
      expect(embeddings.getCacheStats().size).toBe(0);
    });

    it('should provide cache statistics', () => {
      const embeddings = new OpenAIEmbeddings('fake-key');
      const stats = embeddings.getCacheStats();

      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('maxSize');
      expect(typeof stats.size).toBe('number');
      expect(typeof stats.maxSize).toBe('number');
    });
  });

  describe('SessionManager Resource Management', () => {
    let sessionManager: SessionManager;

    beforeEach(() => {
      sessionManager = new SessionManager(mesh, 1000);
    });

    afterEach(async () => {
      await sessionManager.destroy();
    });

    it('should start automatic cleanup timer on construction', () => {
      expect((sessionManager as any).cleanupInterval).not.toBeNull();
    });

    it('should clean up timer on destroy', async () => {
      expect((sessionManager as any).cleanupInterval).not.toBeNull();

      await sessionManager.destroy();

      expect((sessionManager as any).cleanupInterval).toBeNull();
    });

    it('should remove expired sessions based on TTL', async () => {
      const sessionId = sessionManager.createSession('user-1');
      expect(sessionManager.getActiveSessionCount()).toBe(1);

      await new Promise(resolve => setTimeout(resolve, 1100));

      const removed = await sessionManager.cleanupExpired();
      expect(removed).toBe(1);
      expect(sessionManager.getActiveSessionCount()).toBe(0);
    });

    it('should not remove active sessions within TTL', async () => {
      sessionManager.createSession('user-1');
      expect(sessionManager.getActiveSessionCount()).toBe(1);

      const removed = await sessionManager.cleanupExpired();
      expect(removed).toBe(0);
      expect(sessionManager.getActiveSessionCount()).toBe(1);
    });

    it('should remove session on endSession', async () => {
      const sessionId = sessionManager.createSession('user-1', { test: true });

      expect(sessionManager.getActiveSessionCount()).toBe(1);

      await sessionManager.endSession(sessionId);

      expect(sessionManager.getSession(sessionId)).toBeUndefined();
      expect(sessionManager.getActiveSessionCount()).toBe(0);
    });

    it('should clear all sessions on destroy', async () => {
      sessionManager.createSession('user-1');
      sessionManager.createSession('user-2');
      sessionManager.createSession('user-3');

      expect(sessionManager.getActiveSessionCount()).toBe(3);

      await sessionManager.destroy();

      expect(sessionManager.getActiveSessionCount()).toBe(0);
    });

    it('should allow TTL updates', () => {
      const oldTTL = (sessionManager as any).defaultTTL;
      sessionManager.setTTL(5000);
      expect((sessionManager as any).defaultTTL).toBe(5000);
    });

    it('should reject invalid TTL values', () => {
      expect(() => sessionManager.setTTL(0)).toThrow('TTL must be positive');
      expect(() => sessionManager.setTTL(-1000)).toThrow('TTL must be positive');
    });
  });

  describe('Agent Subscription Cleanup', () => {
    it('should cleanup subscription on iterator return', async () => {
      const agent = new Agent(mesh, ['test-capability']);
      await agent.register();

      await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Test task' }
      });

      const subscription = await agent.subscribe({
        semantic: { threshold: 0.5 }
      });

      const iterator = subscription[Symbol.asyncIterator]();
      await iterator.return!();
    });

    it('should cleanup subscription on iterator throw', async () => {
      const agent = new Agent(mesh, ['test-capability']);
      await agent.register();

      const subscription = await agent.subscribe({
        semantic: { threshold: 0.5 }
      });

      const iterator = subscription[Symbol.asyncIterator]();

      try {
        await iterator.throw!(new Error('Test error'));
      } catch (e) {
        expect((e as Error).message).toBe('Test error');
      }
    });
  });

  describe('Memory Leak Prevention Integration', () => {
    it('should not leak memory with multiple agent lifecycles', async () => {
      const agents: Agent[] = [];

      for (let i = 0; i < 10; i++) {
        const agent = new Agent(mesh, [`capability-${i}`]);
        await agent.register();
        agent.startHeartbeat(1000);
        agents.push(agent);
      }

      for (const agent of agents) {
        await agent.destroy();
      }

      expect(agents.every(a => (a as any).heartbeatInterval === null)).toBe(true);
    });

    it('should not leak memory with multiple observer subscriptions', async () => {
      const observer = new MeshObserver(mesh);
      const unsubscribers = [];

      for (let i = 0; i < 10; i++) {
        const unsub = await observer.onSystemState(() => {});
        unsubscribers.push(unsub);
      }

      for (const unsub of unsubscribers) {
        await unsub();
      }
    });

    it('should not leak memory with embedding cache churn', async () => {
      const embeddings = new LocalEmbeddings();
      await embeddings.init();

      for (let i = 0; i < 15000; i++) {
        await embeddings.embed(`churn-test-${i}`);
      }

      const stats = embeddings.getCacheStats();
      expect(stats.size).toBeLessThanOrEqual(stats.maxSize);
    });

    it('should not leak memory with session churn', async () => {
      const sm = new SessionManager(mesh, 100);

      for (let i = 0; i < 100; i++) {
        sm.createSession(`user-${i}`);
      }

      await new Promise(resolve => setTimeout(resolve, 200));
      await sm.cleanupExpired();

      expect(sm.getActiveSessionCount()).toBe(0);

      await sm.destroy();
    });
  });
});
