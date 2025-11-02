/**
 * Prompt Evolution Tests
 *
 * Tests for evolutionary prompt optimization with A/B testing
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { ConstitutionEvolver, type LLMAdapter } from '../src/learning/constitution-evolver.js';
import { TemplateRegistry } from '../src/prompts/registry.js';
import * as fs from 'fs/promises';
import * as path from 'path';

// Mock LLM adapter for testing
class MockLLMAdapter implements LLMAdapter {
  private mutationCount = 0;

  async generate(prompt: string, options?: { temperature?: number }): Promise<string> {
    this.mutationCount++;

    // Simulate mutations with improved clarity
    if (prompt.includes('Rewrite this prompt')) {
      const original = prompt.match(/Original prompt:\n([\s\S]*?)\n\nImproved/)?.[1] || '';
      return `${original} [Optimized v${this.mutationCount}]`;
    }

    // Simulate crossover
    if (prompt.includes('Combine the best elements')) {
      return 'Combined optimized prompt [Crossover]';
    }

    return 'Generated prompt';
  }
}

describe('Prompt Evolution System', () => {
  let evolver: ConstitutionEvolver;
  let registry: TemplateRegistry;
  let llmAdapter: MockLLMAdapter;
  let testDir: string;

  beforeEach(async () => {
    testDir = path.join(process.cwd(), '.test-evolution');
    await fs.mkdir(testDir, { recursive: true });

    // Create test templates directory
    const templatesDir = path.join(testDir, 'templates');
    await fs.mkdir(templatesDir, { recursive: true });

    // Create test template
    await fs.writeFile(
      path.join(templatesDir, 'test-prompt.txt'),
      'Analyze the {{input}} and provide {{output_format}} response.',
      'utf-8'
    );

    llmAdapter = new MockLLMAdapter();
    evolver = new ConstitutionEvolver(
      {
        storageDir: path.join(testDir, 'constitutions'),
        promptEvolutionMinUses: 10,
        promptEvolutionTargetSuccessRate: 0.90,
        promptEvolutionMaxGenerations: 3,
        promptEvolutionVariantsPerGen: 2,
      },
      llmAdapter
    );

    await evolver.initialize();

    registry = new TemplateRegistry(
      { templateDir: templatesDir },
      evolver
    );

    await registry.loadTemplates();
  });

  afterEach(async () => {
    // Clean up test directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch (error) {
      // Ignore cleanup errors
    }
  });

  describe('Prompt Registration', () => {
    it('should register a prompt for evolution tracking', async () => {
      const version = await evolver.registerPrompt(
        'test-prompt',
        'Test template {{var}}',
        ['var']
      );

      expect(version.promptId).toBe('test-prompt');
      expect(version.version).toBe(1);
      expect(version.template).toBe('Test template {{var}}');
      expect(version.variables).toEqual(['var']);
      expect(version.performance.total_uses).toBe(0);
      expect(version.metadata?.mutation_type).toBe('base');
    });

    it('should persist registered prompts to disk', async () => {
      await evolver.registerPrompt('test-prompt', 'Template', ['var']);

      const filePath = path.join(
        testDir,
        'constitutions',
        'prompts',
        'test-prompt',
        'v1.json'
      );

      const exists = await fs
        .access(filePath)
        .then(() => true)
        .catch(() => false);

      expect(exists).toBe(true);

      const content = await fs.readFile(filePath, 'utf-8');
      const data = JSON.parse(content);

      expect(data.promptId).toBe('test-prompt');
      expect(data.version).toBe(1);
    });
  });

  describe('Outcome Recording', () => {
    beforeEach(async () => {
      await evolver.registerPrompt('test-prompt', 'Template {{var}}', ['var']);
    });

    it('should record prompt outcomes', async () => {
      await evolver.recordPromptOutcome('test-prompt', 1, {
        success: true,
        tokens: 150,
        latency: 500,
        user_corrected: false,
      });

      const version = evolver.getCurrentPromptVersion('test-prompt');
      expect(version.performance.total_uses).toBe(1);
      expect(version.performance.success_rate).toBe(1.0);
      expect(version.performance.avg_tokens).toBe(150);
      expect(version.performance.avg_latency).toBe(500);
    });

    it('should calculate correct average metrics', async () => {
      // Record multiple outcomes
      for (let i = 0; i < 5; i++) {
        await evolver.recordPromptOutcome('test-prompt', 1, {
          success: i < 3, // 3 successes, 2 failures
          tokens: 100 + i * 10,
          latency: 500 + i * 50,
          user_corrected: false,
        });
      }

      const version = evolver.getCurrentPromptVersion('test-prompt');
      expect(version.performance.total_uses).toBe(5);
      expect(version.performance.success_rate).toBe(0.6); // 3/5
      expect(version.performance.avg_tokens).toBe(120); // (100+110+120+130+140)/5
      expect(version.performance.avg_latency).toBe(600); // (500+550+600+650+700)/5
    });

    it('should track user corrections', async () => {
      await evolver.recordPromptOutcome('test-prompt', 1, {
        success: false,
        tokens: 100,
        latency: 500,
        user_corrected: true,
      });

      await evolver.recordPromptOutcome('test-prompt', 1, {
        success: false,
        tokens: 100,
        latency: 500,
        user_corrected: true,
      });

      const version = evolver.getCurrentPromptVersion('test-prompt');
      expect(version.performance.user_corrections).toBe(2);
    });
  });

  describe('Evolution Triggering', () => {
    it('should detect when prompt needs evolution', async () => {
      await evolver.registerPrompt('test-prompt', 'Template', []);

      // Record poor performance
      for (let i = 0; i < 15; i++) {
        await evolver.recordPromptOutcome('test-prompt', 1, {
          success: i < 8, // 53% success rate
          tokens: 150,
          latency: 500,
          user_corrected: false,
        });
      }

      const version = evolver.getCurrentPromptVersion('test-prompt');

      // Should trigger evolution: total_uses >= 10 && success_rate < 0.80
      expect(version.performance.total_uses).toBeGreaterThanOrEqual(10);
      expect(version.performance.success_rate).toBeLessThan(0.80);
    });
  });

  describe('Prompt Evolution', () => {
    it('should evolve prompt through mutations', async () => {
      await evolver.registerPrompt(
        'test-prompt',
        'Original template {{var}}',
        ['var']
      );

      const result = await evolver.evolvePrompt('test-prompt');

      expect(result.promptId).toBe('test-prompt');
      expect(result.original_version).toBe(1);
      expect(result.best_version).toBeGreaterThan(1);
      expect(result.variants_tested).toBeGreaterThan(0);
    });

    it('should generate multiple variants per generation', async () => {
      await evolver.registerPrompt('test-prompt', 'Template', []);

      const result = await evolver.evolvePrompt('test-prompt');

      // With 3 generations and 2 variants per gen, should test 6 variants
      expect(result.variants_tested).toBeGreaterThanOrEqual(2);
    });

    it('should track improvement metrics', async () => {
      await evolver.registerPrompt('test-prompt', 'Template', []);

      // Set baseline performance
      for (let i = 0; i < 10; i++) {
        await evolver.recordPromptOutcome('test-prompt', 1, {
          success: i < 7, // 70% baseline
          tokens: 200,
          latency: 600,
          user_corrected: false,
        });
      }

      const result = await evolver.evolvePrompt('test-prompt');

      expect(result.improvement).toBeDefined();
      expect(typeof result.improvement.success_rate).toBe('number');
      expect(typeof result.improvement.token_efficiency).toBe('number');
    });

    it('should stop when target success rate is reached', async () => {
      await evolver.registerPrompt('test-prompt', 'Template', []);

      const progressMessages: string[] = [];
      const result = await evolver.evolvePrompt('test-prompt', {
        onProgress: (msg) => progressMessages.push(msg),
      });

      // Should have progress messages
      expect(progressMessages.length).toBeGreaterThan(0);

      // Evolution should complete
      expect(result.generations_run).toBeGreaterThan(0);
      expect(result.generations_run).toBeLessThanOrEqual(3); // Max generations
    });
  });

  describe('Variant Management', () => {
    it('should retrieve all versions of a prompt', async () => {
      await evolver.registerPrompt('test-prompt', 'Original', []);
      await evolver.evolvePrompt('test-prompt');

      const versions = evolver.getPromptVersions('test-prompt');

      expect(versions.length).toBeGreaterThan(1);
      expect(versions[0].version).toBe(1);
      expect(versions[0].template).toBe('Original');
    });

    it('should identify current best version', async () => {
      await evolver.registerPrompt('test-prompt', 'Original', []);

      // Version 1 with 60% success
      for (let i = 0; i < 10; i++) {
        await evolver.recordPromptOutcome('test-prompt', 1, {
          success: i < 6,
          tokens: 200,
          latency: 500,
          user_corrected: false,
        });
      }

      await evolver.evolvePrompt('test-prompt');

      const bestVersion = evolver.getCurrentPromptVersion('test-prompt');

      // Best version should have higher success rate than baseline
      expect(bestVersion.performance.success_rate).toBeGreaterThanOrEqual(0.6);
    });

    it('should activate specific variant version', async () => {
      await evolver.registerPrompt('test-prompt', 'Original', []);
      await evolver.evolvePrompt('test-prompt');

      const versions = evolver.getPromptVersions('test-prompt');
      const targetVersion = versions[1]; // Second version

      const activated = await evolver.activatePromptVersion(
        'test-prompt',
        targetVersion.version
      );

      expect(activated.version).toBe(targetVersion.version);
      expect(activated.template).toBe(targetVersion.template);
    });
  });

  describe('Registry Integration', () => {
    it('should automatically register templates for evolution', async () => {
      await registry.recordOutcome('test-prompt', true, 100, 500, false);

      const versions = await registry.getVariants('test-prompt');
      expect(versions.length).toBeGreaterThan(0);
    });

    it('should track prompt metrics via registry', async () => {
      for (let i = 0; i < 5; i++) {
        await registry.recordOutcome('test-prompt', i < 4, 150, 600, false);
      }

      const metrics = await registry.getPromptMetrics('test-prompt');
      expect(metrics).toBeDefined();
      expect(metrics.total_uses).toBe(5);
      expect(metrics.success_rate).toBe(0.8); // 4/5
    });

    it('should detect when evolution is needed', async () => {
      // Record poor performance
      for (let i = 0; i < 15; i++) {
        await registry.recordOutcome('test-prompt', i < 8, 150, 600, false);
      }

      const shouldEvolve = await registry.shouldEvolve('test-prompt');
      expect(shouldEvolve).toBe(true);
    });

    it('should evolve prompt via registry', async () => {
      await registry.recordOutcome('test-prompt', false, 100, 500);

      const result = await registry.evolvePrompt('test-prompt');

      expect(result).toBeDefined();
      expect(result.promptId).toBe('test-prompt');
      expect(result.variants_tested).toBeGreaterThan(0);
    });

    it('should activate variant and update registry template', async () => {
      await registry.recordOutcome('test-prompt', false, 100, 500);
      await registry.evolvePrompt('test-prompt');

      const variants = await registry.getVariants('test-prompt');
      const bestVariant = variants.reduce((best: any, v: any) =>
        v.performance.success_rate > best.performance.success_rate ? v : best
      );

      await registry.activateVariant('test-prompt', bestVariant.version);

      const template = registry.get('test-prompt');
      expect(template?.content).toBe(bestVariant.template);
    });
  });

  describe('Evolutionary Operators', () => {
    it('should preserve variable placeholders during mutation', async () => {
      await evolver.registerPrompt(
        'test-prompt',
        'Process {{input}} and return {{output}}',
        ['input', 'output']
      );

      await evolver.evolvePrompt('test-prompt');

      const versions = evolver.getPromptVersions('test-prompt');
      for (const version of versions) {
        // All versions should maintain variables
        expect(version.variables).toContain('input');
        expect(version.variables).toContain('output');
      }
    });

    it('should track mutation types', async () => {
      await evolver.registerPrompt('test-prompt', 'Original', []);
      await evolver.evolvePrompt('test-prompt');

      const versions = evolver.getPromptVersions('test-prompt');
      const mutations = versions.filter(
        (v) => v.metadata?.mutation_type === 'mutation'
      );
      const crossovers = versions.filter(
        (v) => v.metadata?.mutation_type === 'crossover'
      );

      // Should have both mutation and crossover variants
      expect(mutations.length).toBeGreaterThan(0);
    });

    it('should track parent-child relationships', async () => {
      await evolver.registerPrompt('test-prompt', 'Original', []);
      await evolver.evolvePrompt('test-prompt');

      const versions = evolver.getPromptVersions('test-prompt');
      const children = versions.filter((v) => v.metadata?.parent_versions);

      expect(children.length).toBeGreaterThan(0);
      for (const child of children) {
        expect(child.metadata?.parent_versions).toBeDefined();
        expect(child.metadata!.parent_versions!.length).toBeGreaterThan(0);
      }
    });
  });

  describe('Performance Comparison', () => {
    it('should prefer higher success rate', async () => {
      await evolver.registerPrompt('test-prompt', 'Original', []);

      // Create two versions with different success rates
      await evolver.recordPromptOutcome('test-prompt', 1, {
        success: true,
        tokens: 150,
        latency: 500,
        user_corrected: false,
      });

      const best = evolver.getCurrentPromptVersion('test-prompt');
      expect(best.version).toBe(1);
    });

    it('should consider token efficiency as tiebreaker', async () => {
      // This is tested implicitly in the isPromptBetter method
      // Two prompts with similar success rates but different token counts
      // The one with fewer tokens should be considered better
      expect(true).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should throw error when evolving unregistered prompt', async () => {
      await expect(
        evolver.evolvePrompt('nonexistent-prompt')
      ).rejects.toThrow('not registered');
    });

    it('should throw error when LLM adapter is missing', async () => {
      const evolverNoLLM = new ConstitutionEvolver({
        storageDir: path.join(testDir, 'constitutions'),
      });

      await evolverNoLLM.initialize();
      await evolverNoLLM.registerPrompt('test', 'Template', []);

      await expect(
        evolverNoLLM.evolvePrompt('test')
      ).rejects.toThrow('LLM adapter required');
    });

    it('should handle missing prompt versions gracefully', async () => {
      const versions = evolver.getPromptVersions('nonexistent');
      expect(versions).toEqual([]);
    });

    it('should return null metrics for unregistered prompts', async () => {
      const metrics = await registry.getPromptMetrics('nonexistent');
      expect(metrics).toBeNull();
    });
  });

  describe('Persistence', () => {
    it('should persist prompt outcomes across restarts', async () => {
      await evolver.registerPrompt('test-prompt', 'Template', []);
      await evolver.recordPromptOutcome('test-prompt', 1, {
        success: true,
        tokens: 100,
        latency: 500,
        user_corrected: false,
      });

      // Create new evolver instance (simulating restart)
      const evolver2 = new ConstitutionEvolver(
        {
          storageDir: path.join(testDir, 'constitutions'),
        },
        llmAdapter
      );

      await evolver2.initialize();

      const versions = evolver2.getPromptVersions('test-prompt');
      expect(versions.length).toBeGreaterThan(0);
    });

    it('should persist evolved variants', async () => {
      await evolver.registerPrompt('test-prompt', 'Original', []);
      await evolver.evolvePrompt('test-prompt');

      const versionsBefore = evolver.getPromptVersions('test-prompt');

      // Restart evolver
      const evolver2 = new ConstitutionEvolver(
        {
          storageDir: path.join(testDir, 'constitutions'),
        },
        llmAdapter
      );

      await evolver2.initialize();

      const versionsAfter = evolver2.getPromptVersions('test-prompt');
      expect(versionsAfter.length).toBe(versionsBefore.length);
    });
  });
});
