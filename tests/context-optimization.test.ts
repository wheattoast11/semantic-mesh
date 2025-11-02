/**
 * Context Optimization Tests
 *
 * Test suite for context-aware variable injection and token optimization
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import {
  ContextAnalyzer,
  ContextType,
  DEFAULT_ANALYSIS_CONFIG,
} from '../src/prompts/context-analyzer.js';
import {
  TokenBudgetManager,
  ContextLevel,
  CONTEXT_LEVEL_BUDGETS,
} from '../src/prompts/token-budget.js';
import {
  ContextMetricsTracker,
  getContextMetricsTracker,
  resetContextMetricsTracker,
} from '../src/observability/context-metrics.js';
import type { EmbeddingProvider } from '../src/embeddings/types.js';

// Mock embedding provider
class MockEmbeddingProvider implements EmbeddingProvider {
  readonly dimensions = 384;

  async embed(text: string): Promise<number[]> {
    // Generate deterministic mock embedding based on text hash
    const hash = this.simpleHash(text);
    const embedding: number[] = [];

    for (let i = 0; i < this.dimensions; i++) {
      const seed = hash + i;
      embedding.push(Math.sin(seed) * 0.5);
    }

    return this.normalize(embedding);
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(t => this.embed(t)));
  }

  private simpleHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash = hash & hash;
    }
    return Math.abs(hash);
  }

  private normalize(vec: number[]): number[] {
    const norm = Math.sqrt(vec.reduce((sum, val) => sum + val * val, 0));
    return vec.map(val => val / norm);
  }
}

describe('ContextAnalyzer', () => {
  let analyzer: ContextAnalyzer;
  let embeddings: MockEmbeddingProvider;

  beforeEach(() => {
    embeddings = new MockEmbeddingProvider();
    analyzer = new ContextAnalyzer(embeddings);
  });

  it('should analyze relevance of single item', async () => {
    const task = 'optimize GPU performance';
    const item = { description: 'GPU optimization guide with CUDA settings' };
    const taskEmbedding = await embeddings.embed(task);

    const result = await analyzer.analyzeRelevance(item, task, taskEmbedding);

    expect(result).toHaveProperty('item');
    expect(result).toHaveProperty('relevanceScore');
    expect(result).toHaveProperty('reason');
    expect(result).toHaveProperty('tokenCost');
    expect(result.relevanceScore).toBeGreaterThanOrEqual(-1); // Cosine similarity range
    expect(result.relevanceScore).toBeLessThanOrEqual(1);
    expect(result.tokenCost).toBeGreaterThan(0);
  });

  it('should detect high relevance for keyword matches', async () => {
    const task = 'optimize GPU memory usage';
    const item = { content: 'GPU memory optimization with VRAM settings' };
    const taskEmbedding = await embeddings.embed(task);

    const result = await analyzer.analyzeRelevance(item, task, taskEmbedding);

    // Should have high relevance due to keyword matches (GPU, memory, optimize)
    expect(result.relevanceScore).toBeGreaterThan(0.5);
    expect(result.reason).toContain('keyword');
  });

  it('should detect low relevance for unrelated items', async () => {
    const task = 'fix authentication bug';
    const item = { content: 'Database schema design patterns' };
    const taskEmbedding = await embeddings.embed(task);

    const result = await analyzer.analyzeRelevance(item, task, taskEmbedding);

    // Should have low relevance
    expect(result.relevanceScore).toBeLessThan(0.6);
  });

  it('should analyze batch of items', async () => {
    const task = 'implement user authentication';
    const items = [
      { content: 'JWT authentication implementation guide' },
      { content: 'Database connection pooling' },
      { content: 'Password hashing best practices' },
    ];
    const taskEmbedding = await embeddings.embed(task);

    const results = await analyzer.analyzeRelevanceBatch(items, task, taskEmbedding);

    expect(results).toHaveLength(3);
    expect(results[0].relevanceScore).toBeGreaterThan(results[1].relevanceScore); // Auth guide most relevant
    expect(results[2].relevanceScore).toBeGreaterThan(results[1].relevanceScore); // Password hashing relevant
  });

  it('should filter by relevance threshold', async () => {
    const items = [
      { item: 'a', relevanceScore: 0.9, reason: 'test', tokenCost: 100 },
      { item: 'b', relevanceScore: 0.7, reason: 'test', tokenCost: 100 },
      { item: 'c', relevanceScore: 0.5, reason: 'test', tokenCost: 100 },
      { item: 'd', relevanceScore: 0.3, reason: 'test', tokenCost: 100 },
    ];

    const filtered = analyzer.filterByRelevance(items, 0.6);

    expect(filtered).toHaveLength(2);
    expect(filtered[0].item).toBe('a');
    expect(filtered[1].item).toBe('b');
  });

  it('should sort by relevance', async () => {
    const items = [
      { item: 'c', relevanceScore: 0.5, reason: 'test', tokenCost: 100 },
      { item: 'a', relevanceScore: 0.9, reason: 'test', tokenCost: 100 },
      { item: 'b', relevanceScore: 0.7, reason: 'test', tokenCost: 100 },
    ];

    const sorted = analyzer.sortByRelevance(items);

    expect(sorted[0].item).toBe('a');
    expect(sorted[1].item).toBe('b');
    expect(sorted[2].item).toBe('c');
  });

  it('should apply token budget constraints', async () => {
    const items = [
      { item: 'a', relevanceScore: 0.9, reason: 'test', tokenCost: 200 },
      { item: 'b', relevanceScore: 0.8, reason: 'test', tokenCost: 300 },
      { item: 'c', relevanceScore: 0.7, reason: 'test', tokenCost: 400 },
      { item: 'd', relevanceScore: 0.6, reason: 'test', tokenCost: 150 },
    ];

    const withinBudget = analyzer.applyTokenBudget(items, 500);

    // Should select highest relevance items that fit in budget
    expect(withinBudget.length).toBeGreaterThan(0);
    const totalTokens = withinBudget.reduce((sum, item) => sum + item.tokenCost, 0);
    expect(totalTokens).toBeLessThanOrEqual(500);
    expect(withinBudget[0].item).toBe('a'); // Highest relevance
  });

  it('should extract text from various item formats', async () => {
    const task = 'test task';
    const taskEmbedding = await embeddings.embed(task);

    // String item
    const stringItem = 'plain text content';
    const result1 = await analyzer.analyzeRelevance(stringItem, task, taskEmbedding);
    expect(result1.tokenCost).toBeGreaterThan(0);

    // Object with content field
    const objItem = { content: 'object content' };
    const result2 = await analyzer.analyzeRelevance(objItem, task, taskEmbedding);
    expect(result2.tokenCost).toBeGreaterThan(0);

    // Object with description field
    const descItem = { description: 'description content' };
    const result3 = await analyzer.analyzeRelevance(descItem, task, taskEmbedding);
    expect(result3.tokenCost).toBeGreaterThan(0);
  });
});

describe('TokenBudgetManager', () => {
  it('should initialize with context level preset', () => {
    const manager = new TokenBudgetManager(ContextLevel.STANDARD);
    const config = manager.getConfig();

    expect(config.totalBudget).toBe(2500);
    expect(config.allowReallocation).toBe(true);
  });

  it('should allocate items within budget', () => {
    const manager = new TokenBudgetManager(ContextLevel.MINIMAL);

    const itemsByType = new Map([
      [ContextType.ESSENTIAL, [
        { item: { taskId: '123' }, relevanceScore: 1.0, reason: 'essential', tokenCost: 50 },
      ]],
      [ContextType.HISTORY, [
        { item: { event: 'a' }, relevanceScore: 0.9, reason: 'relevant', tokenCost: 200 },
        { item: { event: 'b' }, relevanceScore: 0.7, reason: 'relevant', tokenCost: 300 },
      ]],
    ]);

    const stats = manager.allocate(itemsByType);

    expect(stats.totalBudget).toBe(1000);
    expect(stats.totalUsed).toBeGreaterThan(0);
    expect(stats.totalUsed).toBeLessThanOrEqual(1000);
    expect(stats.allocations.length).toBeGreaterThan(0);
  });

  it('should respect type-specific budgets', () => {
    const manager = new TokenBudgetManager({
      totalBudget: 1000,
      budgets: {
        [ContextType.HARDWARE]: 50,  // Small budget
        [ContextType.HISTORY]: 500,
        [ContextType.SEMANTIC]: 0,
        [ContextType.MODEL]: 0,
        [ContextType.ESSENTIAL]: 450,
      },
      allowReallocation: false,  // Disable reallocation to test strict budgets
      priorityOrder: [ContextType.ESSENTIAL, ContextType.HARDWARE, ContextType.HISTORY, ContextType.SEMANTIC, ContextType.MODEL],
    });

    const itemsByType = new Map([
      [ContextType.HARDWARE, [
        { item: { gpu: 'RTX 4090' }, relevanceScore: 0.8, reason: 'hw', tokenCost: 200 },
      ]],
    ]);

    const stats = manager.allocate(itemsByType);
    const hwAllocation = stats.allocations.find(a => a.type === ContextType.HARDWARE);

    expect(hwAllocation).toBeDefined();
    // Hardware budget is 50 tokens, so 200-token item should be excluded
    expect(hwAllocation!.used).toBe(0);
  });

  it('should reallocate unused budget', () => {
    const manager = new TokenBudgetManager({
      totalBudget: 1000,
      budgets: {
        [ContextType.HARDWARE]: 100,
        [ContextType.HISTORY]: 500,
        [ContextType.SEMANTIC]: 0,
        [ContextType.MODEL]: 0,
        [ContextType.ESSENTIAL]: 400,
      },
      allowReallocation: true,
      priorityOrder: [ContextType.ESSENTIAL, ContextType.HARDWARE, ContextType.HISTORY, ContextType.SEMANTIC, ContextType.MODEL],
    });

    const itemsByType = new Map([
      [ContextType.ESSENTIAL, [
        { item: { id: '1' }, relevanceScore: 1.0, reason: 'essential', tokenCost: 50 },
      ]],
      [ContextType.HISTORY, [
        { item: { event: 'a' }, relevanceScore: 0.9, reason: 'relevant', tokenCost: 200 },
        { item: { event: 'b' }, relevanceScore: 0.8, reason: 'relevant', tokenCost: 200 },
        { item: { event: 'c' }, relevanceScore: 0.7, reason: 'relevant', tokenCost: 200 },
      ]],
    ]);

    const stats = manager.allocate(itemsByType);

    // Should use more than base history budget due to reallocation
    expect(stats.totalUsed).toBeGreaterThan(250);
  });

  it('should recommend context level based on task', () => {
    // Simple task (≤10 words)
    const level1 = TokenBudgetManager.recommendContextLevel('fix typo');
    expect(level1).toBe(ContextLevel.MINIMAL);

    // Complex performance task with keywords (>10 words + keywords)
    const level2 = TokenBudgetManager.recommendContextLevel('We need to optimize the GPU memory usage for efficient model inference with CUDA kernels');
    expect(level2).toBe(ContextLevel.EXTENDED);

    // Multi-step implementation (needs >20 words + keywords to be EXTENDED)
    const level3 = TokenBudgetManager.recommendContextLevel('implement comprehensive user authentication system with JWT tokens, refresh tokens, password hashing, rate limiting, and proper session management with error handling');
    expect(level3).toBe(ContextLevel.EXTENDED);

    // Standard task (>10 words, no special keywords)
    const level4 = TokenBudgetManager.recommendContextLevel('update the API endpoint handler function to return better JSON responses');
    expect(level4).toBe(ContextLevel.STANDARD);
  });

  it('should calculate savings correctly', () => {
    const stats = {
      totalBudget: 2500,
      totalUsed: 1500,
      totalRemaining: 1000,
      utilizationRate: 0.6,
      allocations: [],
    };

    const savings = TokenBudgetManager.calculateSavings(stats);

    expect(savings.absoluteSavings).toBeGreaterThan(0);
    expect(savings.percentageSavings).toBeGreaterThan(0);
    expect(savings.percentageSavings).toBeLessThanOrEqual(100);
  });

  it('should switch context levels', () => {
    const manager = new TokenBudgetManager(ContextLevel.MINIMAL);
    expect(manager.getCurrentLevel()).toBe(ContextLevel.MINIMAL);

    manager.setContextLevel(ContextLevel.COMPREHENSIVE);
    expect(manager.getCurrentLevel()).toBe(ContextLevel.COMPREHENSIVE);

    const config = manager.getConfig();
    expect(config.totalBudget).toBe(8000);
  });
});

describe('ContextMetricsTracker', () => {
  let tracker: ContextMetricsTracker;

  beforeEach(() => {
    tracker = new ContextMetricsTracker();
  });

  afterEach(() => {
    resetContextMetricsTracker();
  });

  it('should record optimization events', () => {
    const event = {
      promptId: 'test-prompt',
      timestamp: new Date(),
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 2500,
      tokensSaved: 2500,
      percentageSaved: 50,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [],
      },
    };

    tracker.recordEvent(event);

    const metrics = tracker.getMetrics();
    expect(metrics.totalEvents).toBe(1);
    expect(metrics.totalTokensSaved).toBe(2500);
  });

  it('should calculate aggregated metrics', () => {
    // Record multiple events
    for (let i = 0; i < 10; i++) {
      tracker.recordEvent({
        promptId: `prompt-${i}`,
        timestamp: new Date(),
        contextLevel: ContextLevel.STANDARD,
        tokensBefore: 5000,
        tokensAfter: 2000 + (i * 100),
        tokensSaved: 3000 - (i * 100),
        percentageSaved: 60 - (i * 2),
        budgetStats: {
          totalBudget: 2500,
          totalUsed: 2000 + (i * 100),
          totalRemaining: 500 - (i * 100),
          utilizationRate: (2000 + (i * 100)) / 2500,
          allocations: [],
        },
      });
    }

    const metrics = tracker.getMetrics();

    expect(metrics.totalEvents).toBe(10);
    expect(metrics.avgTokensSaved).toBeGreaterThan(0);
    expect(metrics.avgPercentageSaved).toBeGreaterThan(0);
    expect(metrics.avgBudgetUtilization).toBeGreaterThan(0);
  });

  it('should track success rate', () => {
    tracker.recordEvent({
      promptId: 'p1',
      timestamp: new Date(),
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 2500,
      tokensSaved: 2500,
      percentageSaved: 50,
      success: true,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [],
      },
    });

    tracker.recordEvent({
      promptId: 'p2',
      timestamp: new Date(),
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 2500,
      tokensSaved: 2500,
      percentageSaved: 50,
      success: false,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [],
      },
    });

    const metrics = tracker.getMetrics();
    expect(metrics.successRate).toBe(0.5);
  });

  it('should filter events by prompt ID', () => {
    tracker.recordEvent({
      promptId: 'p1',
      timestamp: new Date(),
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 2500,
      tokensSaved: 2500,
      percentageSaved: 50,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [],
      },
    });

    tracker.recordEvent({
      promptId: 'p2',
      timestamp: new Date(),
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 2500,
      tokensSaved: 2500,
      percentageSaved: 50,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [],
      },
    });

    const p1Events = tracker.getEventsByPrompt('p1');
    expect(p1Events).toHaveLength(1);
    expect(p1Events[0].promptId).toBe('p1');
  });

  it('should calculate savings in time window', () => {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);

    tracker.recordEvent({
      promptId: 'p1',
      timestamp: twoHoursAgo,
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 2500,
      tokensSaved: 2500,
      percentageSaved: 50,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [],
      },
    });

    tracker.recordEvent({
      promptId: 'p2',
      timestamp: now,
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 3000,
      tokensSaved: 2000,
      percentageSaved: 40,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [],
      },
    });

    const savings = tracker.getSavingsInTimeWindow(oneHourAgo, new Date(now.getTime() + 1000));
    expect(savings.eventCount).toBe(1);
    expect(savings.tokensSaved).toBe(2000);
  });

  it('should generate summary report', () => {
    tracker.recordEvent({
      promptId: 'p1',
      timestamp: new Date(),
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 2500,
      tokensSaved: 2500,
      percentageSaved: 50,
      success: true,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [
          {
            type: ContextType.ESSENTIAL,
            allocated: 1000,
            used: 500,
            remaining: 500,
            items: [],
          },
          {
            type: ContextType.HISTORY,
            allocated: 500,
            used: 500,
            remaining: 0,
            items: [],
          },
        ],
      },
    });

    const report = tracker.generateReport();

    expect(report).toContain('Context Optimization Report');
    expect(report).toContain('Total Events: 1');
    expect(report).toContain('Total Tokens Saved');
    expect(report).toContain('By Context Level');
    expect(report).toContain('By Context Type');
  });

  it('should limit stored events', () => {
    const smallTracker = new ContextMetricsTracker(5);

    // Record 10 events
    for (let i = 0; i < 10; i++) {
      smallTracker.recordEvent({
        promptId: `p${i}`,
        timestamp: new Date(),
        contextLevel: ContextLevel.STANDARD,
        tokensBefore: 5000,
        tokensAfter: 2500,
        tokensSaved: 2500,
        percentageSaved: 50,
        budgetStats: {
          totalBudget: 2500,
          totalUsed: 2500,
          totalRemaining: 0,
          utilizationRate: 1.0,
          allocations: [],
        },
      });
    }

    const allEvents = smallTracker.getAllEvents();
    expect(allEvents.length).toBeLessThanOrEqual(5);
  });

  it('should use global singleton', () => {
    const tracker1 = getContextMetricsTracker();
    const tracker2 = getContextMetricsTracker();

    expect(tracker1).toBe(tracker2);

    tracker1.recordEvent({
      promptId: 'test',
      timestamp: new Date(),
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 5000,
      tokensAfter: 2500,
      tokensSaved: 2500,
      percentageSaved: 50,
      budgetStats: {
        totalBudget: 2500,
        totalUsed: 2500,
        totalRemaining: 0,
        utilizationRate: 1.0,
        allocations: [],
      },
    });

    const metrics = tracker2.getMetrics();
    expect(metrics.totalEvents).toBe(1);
  });
});

describe('Integration Tests', () => {
  let embeddings: MockEmbeddingProvider;
  let analyzer: ContextAnalyzer;
  let budgetManager: TokenBudgetManager;
  let metricsTracker: ContextMetricsTracker;

  beforeEach(() => {
    embeddings = new MockEmbeddingProvider();
    analyzer = new ContextAnalyzer(embeddings);
    budgetManager = new TokenBudgetManager(ContextLevel.STANDARD);
    metricsTracker = new ContextMetricsTracker();
  });

  it('should optimize context end-to-end', async () => {
    const task = 'optimize GPU memory for model inference';
    const taskEmbedding = await embeddings.embed(task);

    // Simulate context with various items
    const historyItems = [
      { event: 'Previous GPU optimization attempt' },
      { event: 'Database migration completed' },
      { event: 'API endpoint performance tuning' },
    ];

    const semanticItems = [
      { content: 'GPU memory management best practices' },
      { content: 'CUDA memory allocation strategies' },
      { content: 'React component lifecycle methods' },
      { content: 'PyTorch memory optimization guide' },
    ];

    // Analyze relevance
    const historyAnalysis = await analyzer.analyzeRelevanceBatch(historyItems, task, taskEmbedding);
    const semanticAnalysis = await analyzer.analyzeRelevanceBatch(semanticItems, task, taskEmbedding);

    // Apply budget
    const itemsByType = new Map([
      [ContextType.HISTORY, historyAnalysis],
      [ContextType.SEMANTIC, semanticAnalysis],
    ]);

    const budgetStats = budgetManager.allocate(itemsByType);

    // Verify optimization
    expect(budgetStats.totalUsed).toBeLessThan(budgetStats.totalBudget);
    expect(budgetStats.allocations.length).toBeGreaterThan(0);

    // Record metrics
    metricsTracker.recordEvent({
      promptId: 'integration-test',
      timestamp: new Date(),
      contextLevel: ContextLevel.STANDARD,
      tokensBefore: 8000,
      tokensAfter: budgetStats.totalUsed,
      tokensSaved: 8000 - budgetStats.totalUsed,
      percentageSaved: ((8000 - budgetStats.totalUsed) / 8000) * 100,
      success: true,
      budgetStats,
    });

    const metrics = metricsTracker.getMetrics();
    expect(metrics.avgPercentageSaved).toBeGreaterThan(0);
  });
});
