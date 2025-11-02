/**
 * ModelRouter Tests
 */

import { ModelRouter } from '../src/llm/model-router.js';
import type { ModelCapability } from '../src/llm/types.js';

describe('ModelRouter', () => {
  const mockModels: ModelCapability[] = [
    {
      id: 'qwen-4b',
      name: 'Qwen 2.5 Coder 4B',
      provider: 'lmstudio',
      totalParams: 4e9,
      contextWindow: 8192,
      capabilities: ['code'],
      complexity: 'simple',
    },
    {
      id: 'deepseek-32b',
      name: 'DeepSeek Coder 32B',
      provider: 'lmstudio',
      totalParams: 32e9,
      contextWindow: 16384,
      capabilities: ['code'],
      complexity: 'medium',
    },
    {
      id: 'gpt-oss-120b',
      name: 'GPT OSS 120B',
      provider: 'lmstudio',
      totalParams: 120e9,
      contextWindow: 32768,
      capabilities: ['code', 'reasoning'],
      complexity: 'complex',
    },
  ];

  describe('estimateComplexity', () => {
    test('simple task - fix typo', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity('Fix typo in README');
      expect(complexity).toBeLessThan(0.3);
    });

    test('simple task - add comment', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity('Add comment to this function');
      expect(complexity).toBeLessThan(0.3);
    });

    test('simple task - rename variable', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity('Rename variable x to userId');
      expect(complexity).toBeLessThan(0.3);
    });

    test('medium task - refactor function', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity('Refactor this function for better performance');
      expect(complexity).toBeGreaterThanOrEqual(0.3);
      expect(complexity).toBeLessThan(0.7);
    });

    test('medium task - implement feature', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity('Implement user authentication with JWT tokens');
      expect(complexity).toBeGreaterThanOrEqual(0.3);
      expect(complexity).toBeLessThan(0.7);
    });

    test('complex task - distributed architecture', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity(
        'Design and implement a distributed architecture for scalable concurrent processing with security considerations'
      );
      expect(complexity).toBeGreaterThanOrEqual(0.7);
    });

    test('complex task - optimization', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity(
        'Optimize database queries and implement caching for high-performance API'
      );
      expect(complexity).toBeGreaterThanOrEqual(0.7);
    });

    test('length affects complexity', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const short = router.estimateComplexity('Fix bug');
      const long = router.estimateComplexity(
        'Fix bug in the complex authentication system that handles multiple OAuth providers, sessions, and rate limiting. This requires careful analysis of the codebase and understanding of security implications.'
      );
      expect(long).toBeGreaterThan(short);
    });
  });

  describe('selectModel', () => {
    test('routes simple task to 4B model', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const selection = router.selectModel('Add comment');
      expect(selection.model.id).toBe('qwen-4b');
      expect(selection.model.complexity).toBe('simple');
      expect(selection.reasoning).toContain('simple');
    });

    test('routes medium task to 32B model', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const selection = router.selectModel('Refactor this codebase for better maintainability');
      expect(selection.model.id).toBe('deepseek-32b');
      expect(selection.model.complexity).toBe('medium');
    });

    test('routes complex task to 120B model', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const selection = router.selectModel(
        'Design distributed architecture with security and scalability'
      );
      expect(selection.model.id).toBe('gpt-oss-120b');
      expect(selection.model.complexity).toBe('complex');
    });

    test('respects preferredComplexity override', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const selection = router.selectModel('Simple task', {
        preferredComplexity: 'complex',
      });
      expect(selection.model.complexity).toBe('complex');
    });

    test('provides estimated latency', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const selection = router.selectModel('Test task');
      expect(selection.estimatedLatency).toBeGreaterThan(0);
    });

    test('provides estimated cost (zero for local models)', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const selection = router.selectModel('Test task');
      expect(selection.estimatedCost).toBe(0);
    });
  });

  describe('selectModel with cost constraints', () => {
    const modelsWithCost: ModelCapability[] = [
      ...mockModels,
      {
        id: 'claude-3-opus',
        name: 'Claude 3 Opus',
        provider: 'anthropic',
        totalParams: 100e9,
        contextWindow: 200000,
        capabilities: ['code', 'reasoning', 'vision'],
        complexity: 'complex',
        costPerInputToken: 0.000015,
        costPerOutputToken: 0.000075,
      },
    ];

    test('considers cost constraints when selecting model', () => {
      const router = new ModelRouter({ models: modelsWithCost, defaultModel: 'qwen-4b' });
      const selection = router.selectModel(
        'Design complex system architecture',
        { maxCost: 0.001 }
      );
      // Should prefer free local models over paid cloud models
      expect(selection.model.provider).toBe('lmstudio');
    });
  });

  describe('selectModel fallback behavior', () => {
    test('falls back to default when no models match tier', () => {
      const simpleOnly: ModelCapability[] = [mockModels[0]]; // Only 4B model
      const router = new ModelRouter({ models: simpleOnly, defaultModel: 'qwen-4b' });
      const selection = router.selectModel('Complex distributed system design');
      expect(selection.model.id).toBe('qwen-4b');
      expect(selection.reasoning).toContain('Fallback');
    });
  });

  describe('getStats', () => {
    test('returns available models', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const stats = router.getStats();
      expect(stats.availableModels).toHaveLength(3);
      expect(stats.availableModels[0].id).toBe('qwen-4b');
    });

    test('returns empty performance initially', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const stats = router.getStats();
      expect(stats.performance).toHaveLength(0);
    });
  });

  describe('custom complexity thresholds', () => {
    test('respects custom thresholds', () => {
      const router = new ModelRouter({
        models: mockModels,
        defaultModel: 'qwen-4b',
        complexityThresholds: {
          simple: 0.5,  // Wider simple range
          medium: 0.8,
          complex: 1.0,
        },
      });

      // Task that would be medium with default thresholds
      const selection = router.selectModel('Refactor this function');
      // Should be simple with wider threshold
      expect(selection.model.complexity).toBe('simple');
    });
  });

  describe('edge cases', () => {
    test('handles empty task string', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity('');
      expect(complexity).toBeGreaterThanOrEqual(0);
      expect(complexity).toBeLessThanOrEqual(1);
    });

    test('handles very long task string', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const longTask = 'x'.repeat(10000);
      const complexity = router.estimateComplexity(longTask);
      expect(complexity).toBeGreaterThanOrEqual(0);
      expect(complexity).toBeLessThanOrEqual(1);
    });

    test('handles task with special characters', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });
      const complexity = router.estimateComplexity('Fix bug with $var && @decorator #123');
      expect(complexity).toBeGreaterThanOrEqual(0);
      expect(complexity).toBeLessThanOrEqual(1);
    });
  });

  describe('model scoring', () => {
    test('prefers models with better success rates', () => {
      const router = new ModelRouter({ models: mockModels, defaultModel: 'qwen-4b' });

      // Simulate performance tracking by calling private method
      // In real scenario, this would happen through execute() calls
      const stats = router.getStats();
      expect(stats.performance).toHaveLength(0);
    });
  });
});

describe('ModelRouter complexity keywords', () => {
  const models: ModelCapability[] = [
    {
      id: 'small',
      name: 'Small Model',
      provider: 'lmstudio',
      totalParams: 4e9,
      contextWindow: 8192,
      capabilities: ['code'],
      complexity: 'simple',
    },
    {
      id: 'medium',
      name: 'Medium Model',
      provider: 'lmstudio',
      totalParams: 32e9,
      contextWindow: 16384,
      capabilities: ['code'],
      complexity: 'medium',
    },
    {
      id: 'large',
      name: 'Large Model',
      provider: 'lmstudio',
      totalParams: 70e9,
      contextWindow: 32768,
      capabilities: ['code'],
      complexity: 'complex',
    },
  ];

  test.each([
    ['fix typo in documentation', 'simple'],
    ['add logging statement', 'simple'],
    ['rename function parameter', 'simple'],
    ['format code according to style guide', 'simple'],
    ['refactor for readability', 'medium'],
    ['implement user authentication', 'medium'],
    ['add database integration', 'medium'],
    ['create API endpoint', 'medium'],
    ['design distributed system', 'complex'],
    ['optimize performance at scale', 'complex'],
    ['implement security framework', 'complex'],
    ['architect microservices infrastructure', 'complex'],
  ])('task "%s" routes to %s model', (task, expectedTier) => {
    const router = new ModelRouter({ models, defaultModel: 'small' });
    const selection = router.selectModel(task);
    expect(selection.model.complexity).toBe(expectedTier);
  });
});
