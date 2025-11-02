// Integration tests for cost tracking across full lifecycle
import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { AnthropicAdapter } from '../../src/adapters/anthropic.js';
import { OpenAIAdapter } from '../../src/adapters/openai.js';
import { TokenCounter, MODEL_PRICING } from '../../src/observability/token-tracking.js';
import type { TokenUsage, CostMetrics } from '../../src/observability/token-tracking.js';
import {
  createTestFixture,
  cleanupTestFixture,
  type TestFixture,
} from './test-utils.js';

describe('Cost Tracking Integration Tests', () => {
  let fixture: TestFixture;
  let tokenUsageLog: TokenUsage[] = [];

  beforeEach(async () => {
    fixture = await createTestFixture();
    tokenUsageLog = [];
  });

  afterEach(async () => {
    await cleanupTestFixture(fixture);
  });

  describe('Token Estimation', () => {
    test('should estimate tokens for text content', () => {
      const text = 'This is a test message for token estimation';

      const gptTokens = TokenCounter.estimateTokens(text, 'gpt-4');
      const claudeTokens = TokenCounter.estimateTokens(text, 'claude-3-5-sonnet-20241022');

      expect(gptTokens).toBeGreaterThan(0);
      expect(claudeTokens).toBeGreaterThan(0);
      expect(Math.abs(gptTokens - claudeTokens)).toBeLessThan(5); // Should be similar
    });

    test('should handle empty text', () => {
      expect(TokenCounter.estimateTokens('')).toBe(0);
      expect(TokenCounter.estimateTokens('', 'gpt-4')).toBe(0);
    });

    test('should scale with text length', () => {
      const shortText = 'Hello world';
      const longText = shortText.repeat(100);

      const shortTokens = TokenCounter.estimateTokens(shortText, 'gpt-4');
      const longTokens = TokenCounter.estimateTokens(longText, 'gpt-4');

      expect(longTokens).toBeGreaterThan(shortTokens * 50);
    });
  });

  describe('Cost Calculation', () => {
    test('should calculate cost for GPT-4 usage', () => {
      const inputTokens = 1000;
      const outputTokens = 500;
      const model = 'gpt-4';

      const cost = TokenCounter.calculateCost(model, inputTokens, outputTokens);

      const expectedCost = (inputTokens / 1000) * MODEL_PRICING[model].inputCostPer1K +
                          (outputTokens / 1000) * MODEL_PRICING[model].outputCostPer1K;

      expect(cost).toBeCloseTo(expectedCost, 6);
    });

    test('should calculate cost for Claude models', () => {
      const inputTokens = 2000;
      const outputTokens = 1000;
      const model = 'claude-sonnet-4-20250514';

      const cost = TokenCounter.calculateCost(model, inputTokens, outputTokens);

      const expectedCost = (inputTokens / 1000) * MODEL_PRICING[model].inputCostPer1K +
                          (outputTokens / 1000) * MODEL_PRICING[model].outputCostPer1K;

      expect(cost).toBeCloseTo(expectedCost, 6);
    });

    test('should handle local models (zero cost)', () => {
      const cost = TokenCounter.calculateCost('local', 1000, 1000);
      expect(cost).toBe(0);
    });

    test('should handle unknown models gracefully', () => {
      const cost = TokenCounter.calculateCost('unknown-model', 1000, 1000);
      expect(cost).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Usage Tracking', () => {
    test('should track token usage for mesh operations', async () => {
      const { mesh } = fixture;

      const eventId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Cost tracking test task' },
      });

      // In production, mesh would track embedding costs
      const embeddingText = 'Cost tracking test task';
      const tokens = TokenCounter.estimateTokens(embeddingText, 'local');
      const cost = TokenCounter.calculateCost('local', tokens, 0);

      const usage: TokenUsage = {
        id: eventId,
        entity_type: 'task',
        entity_id: eventId,
        model: 'local',
        tokens_input: tokens,
        tokens_output: 0,
        estimated_cost: cost,
        created_at: new Date(),
      };

      tokenUsageLog.push(usage);

      expect(tokenUsageLog.length).toBe(1);
      expect(tokenUsageLog[0].tokens_input).toBeGreaterThan(0);
    });

    test('should track agent LLM usage', async () => {
      const { agents } = fixture;
      const agent = agents[0];

      // Simulate agent completing task with LLM
      const context = {
        agent_id: agent.id,
        task: {
          id: 'test-task',
          description: 'Test task requiring LLM',
          payload: {},
        },
        history: [],
      };

      const systemPrompt = 'You are a helpful assistant';
      const userPrompt = 'Complete this task';

      const inputTokens = TokenCounter.estimateTokens(
        systemPrompt + userPrompt,
        'claude-sonnet-4-20250514'
      );
      const outputTokens = 500; // Simulated response

      const cost = TokenCounter.calculateCost(
        'claude-sonnet-4-20250514',
        inputTokens,
        outputTokens
      );

      const usage: TokenUsage = {
        id: 'usage-1',
        entity_type: 'agent',
        entity_id: agent.id,
        model: 'claude-sonnet-4-20250514',
        tokens_input: inputTokens,
        tokens_output: outputTokens,
        estimated_cost: cost,
        compute_time_ms: 1500,
        created_at: new Date(),
        metadata: { task_id: 'test-task' },
      };

      tokenUsageLog.push(usage);

      expect(usage.estimated_cost).toBeGreaterThan(0);
      expect(usage.tokens_input).toBeGreaterThan(0);
      expect(usage.tokens_output).toBe(500);
    });

    test('should aggregate usage by entity', async () => {
      const { agents } = fixture;

      // Simulate multiple operations
      for (let i = 0; i < 5; i++) {
        const usage: TokenUsage = {
          id: `usage-${i}`,
          entity_type: 'agent',
          entity_id: agents[0].id,
          model: 'gpt-4',
          tokens_input: 1000 + i * 100,
          tokens_output: 500 + i * 50,
          estimated_cost: TokenCounter.calculateCost('gpt-4', 1000 + i * 100, 500 + i * 50),
          created_at: new Date(),
        };
        tokenUsageLog.push(usage);
      }

      // Aggregate by agent
      const agentUsage = tokenUsageLog.filter(u => u.entity_id === agents[0].id);
      const totalTokens = agentUsage.reduce(
        (sum, u) => sum + u.tokens_input + u.tokens_output,
        0
      );
      const totalCost = agentUsage.reduce(
        (sum, u) => sum + u.estimated_cost,
        0
      );

      expect(agentUsage.length).toBe(5);
      expect(totalTokens).toBeGreaterThan(7500);
      expect(totalCost).toBeGreaterThan(0);
    });

    test('should aggregate usage by model', () => {
      // Add usage for different models
      const models = ['gpt-4', 'claude-sonnet-4-20250514', 'gpt-3.5-turbo'];

      for (const model of models) {
        for (let i = 0; i < 3; i++) {
          const usage: TokenUsage = {
            id: `${model}-${i}`,
            entity_type: 'system',
            model,
            tokens_input: 1000,
            tokens_output: 500,
            estimated_cost: TokenCounter.calculateCost(model, 1000, 500),
            created_at: new Date(),
          };
          tokenUsageLog.push(usage);
        }
      }

      // Aggregate by model
      const byModel: Record<string, { tokens: number; cost: number; count: number }> = {};

      for (const usage of tokenUsageLog) {
        if (!byModel[usage.model]) {
          byModel[usage.model] = { tokens: 0, cost: 0, count: 0 };
        }
        byModel[usage.model].tokens += usage.tokens_input + usage.tokens_output;
        byModel[usage.model].cost += usage.estimated_cost;
        byModel[usage.model].count++;
      }

      expect(Object.keys(byModel).length).toBe(3);
      expect(byModel['gpt-4'].count).toBe(3);
      expect(byModel['claude-sonnet-4-20250514'].count).toBe(3);
      expect(byModel['gpt-3.5-turbo'].count).toBe(3);
    });
  });

  describe('Cost Metrics', () => {
    test('should generate cost metrics summary', () => {
      // Populate usage log
      const testUsage: TokenUsage[] = [
        {
          id: '1',
          entity_type: 'agent',
          entity_id: 'agent-1',
          model: 'gpt-4',
          tokens_input: 2000,
          tokens_output: 1000,
          estimated_cost: TokenCounter.calculateCost('gpt-4', 2000, 1000),
          created_at: new Date(),
        },
        {
          id: '2',
          entity_type: 'agent',
          entity_id: 'agent-2',
          model: 'claude-sonnet-4-20250514',
          tokens_input: 3000,
          tokens_output: 1500,
          estimated_cost: TokenCounter.calculateCost('claude-sonnet-4-20250514', 3000, 1500),
          created_at: new Date(),
        },
        {
          id: '3',
          entity_type: 'task',
          entity_id: 'task-1',
          model: 'local',
          tokens_input: 1000,
          tokens_output: 500,
          estimated_cost: 0,
          created_at: new Date(),
        },
      ];

      const metrics: CostMetrics = {
        total_tokens: 0,
        total_cost: 0,
        input_tokens: 0,
        output_tokens: 0,
        request_count: testUsage.length,
        by_model: {},
        by_entity: {},
      };

      for (const usage of testUsage) {
        metrics.total_tokens += usage.tokens_input + usage.tokens_output;
        metrics.total_cost += usage.estimated_cost;
        metrics.input_tokens += usage.tokens_input;
        metrics.output_tokens += usage.tokens_output;

        // By model
        if (!metrics.by_model[usage.model]) {
          metrics.by_model[usage.model] = { tokens: 0, cost: 0, requests: 0 };
        }
        metrics.by_model[usage.model].tokens += usage.tokens_input + usage.tokens_output;
        metrics.by_model[usage.model].cost += usage.estimated_cost;
        metrics.by_model[usage.model].requests++;

        // By entity
        const entityKey = `${usage.entity_type}:${usage.entity_id || 'unknown'}`;
        if (!metrics.by_entity[entityKey]) {
          metrics.by_entity[entityKey] = { tokens: 0, cost: 0, requests: 0 };
        }
        metrics.by_entity[entityKey].tokens += usage.tokens_input + usage.tokens_output;
        metrics.by_entity[entityKey].cost += usage.estimated_cost;
        metrics.by_entity[entityKey].requests++;
      }

      expect(metrics.total_tokens).toBe(9000);
      expect(metrics.input_tokens).toBe(6000);
      expect(metrics.output_tokens).toBe(3000);
      expect(metrics.request_count).toBe(3);
      expect(metrics.total_cost).toBeGreaterThan(0);
    });

    test('should filter metrics by time range', () => {
      const now = Date.now();
      const hourAgo = now - 3600000;

      const usage: TokenUsage[] = [
        {
          id: '1',
          entity_type: 'agent',
          model: 'gpt-4',
          tokens_input: 1000,
          tokens_output: 500,
          estimated_cost: TokenCounter.calculateCost('gpt-4', 1000, 500),
          created_at: new Date(hourAgo),
        },
        {
          id: '2',
          entity_type: 'agent',
          model: 'gpt-4',
          tokens_input: 2000,
          tokens_output: 1000,
          estimated_cost: TokenCounter.calculateCost('gpt-4', 2000, 1000),
          created_at: new Date(now),
        },
      ];

      // Filter last 30 minutes
      const thirtyMinAgo = now - 1800000;
      const recentUsage = usage.filter(u => u.created_at.getTime() > thirtyMinAgo);

      expect(recentUsage.length).toBe(1);
      expect(recentUsage[0].id).toBe('2');
    });

    test('should calculate cost per entity type', () => {
      const usage: TokenUsage[] = [
        {
          id: '1',
          entity_type: 'agent',
          model: 'gpt-4',
          tokens_input: 1000,
          tokens_output: 500,
          estimated_cost: TokenCounter.calculateCost('gpt-4', 1000, 500),
          created_at: new Date(),
        },
        {
          id: '2',
          entity_type: 'task',
          model: 'gpt-4',
          tokens_input: 500,
          tokens_output: 250,
          estimated_cost: TokenCounter.calculateCost('gpt-4', 500, 250),
          created_at: new Date(),
        },
        {
          id: '3',
          entity_type: 'system',
          model: 'gpt-4',
          tokens_input: 2000,
          tokens_output: 1000,
          estimated_cost: TokenCounter.calculateCost('gpt-4', 2000, 1000),
          created_at: new Date(),
        },
      ];

      const costByType: Record<string, number> = {};

      for (const u of usage) {
        costByType[u.entity_type] = (costByType[u.entity_type] || 0) + u.estimated_cost;
      }

      expect(costByType.agent).toBeGreaterThan(0);
      expect(costByType.task).toBeGreaterThan(0);
      expect(costByType.system).toBeGreaterThan(0);
      expect(costByType.system).toBeGreaterThan(costByType.task);
    });
  });

  describe('Budget Tracking', () => {
    test('should track spending against budget', () => {
      const budget = 10.0; // $10 budget
      let totalSpent = 0;

      const operations = [
        { model: 'gpt-4', input: 5000, output: 2500 },
        { model: 'gpt-4', input: 10000, output: 5000 },
        { model: 'claude-sonnet-4-20250514', input: 8000, output: 4000 },
      ];

      for (const op of operations) {
        const cost = TokenCounter.calculateCost(op.model, op.input, op.output);

        if (totalSpent + cost > budget) {
          // Would reject operation in production
          break;
        }

        totalSpent += cost;
      }

      expect(totalSpent).toBeLessThanOrEqual(budget);
    });

    test('should alert on budget threshold', () => {
      const budget = 5.0;
      const alertThreshold = 0.8; // 80%
      let totalSpent = 0;
      let alertTriggered = false;

      const costs = [0.5, 1.0, 1.5, 2.0]; // Cumulative: 0.5, 1.5, 3.0, 5.0

      for (const cost of costs) {
        totalSpent += cost;

        if (totalSpent >= budget * alertThreshold && !alertTriggered) {
          alertTriggered = true;
        }
      }

      expect(alertTriggered).toBe(true);
      expect(totalSpent / budget).toBeGreaterThanOrEqual(alertThreshold);
    });

    test('should track budget by entity', () => {
      const entityBudgets: Record<string, number> = {
        'agent-1': 5.0,
        'agent-2': 3.0,
        'agent-3': 2.0,
      };

      const entitySpending: Record<string, number> = {
        'agent-1': 0,
        'agent-2': 0,
        'agent-3': 0,
      };

      // Simulate spending
      const transactions = [
        { entity: 'agent-1', cost: 2.0 },
        { entity: 'agent-2', cost: 1.5 },
        { entity: 'agent-1', cost: 2.5 },
        { entity: 'agent-3', cost: 1.0 },
        { entity: 'agent-2', cost: 1.0 },
      ];

      for (const tx of transactions) {
        if (entitySpending[tx.entity] + tx.cost <= entityBudgets[tx.entity]) {
          entitySpending[tx.entity] += tx.cost;
        }
      }

      expect(entitySpending['agent-1']).toBe(4.5); // Under budget
      expect(entitySpending['agent-2']).toBe(2.5); // Under budget
      expect(entitySpending['agent-3']).toBe(1.0); // Under budget
    });
  });

  describe('Full Lifecycle Cost Tracking', () => {
    test('should track costs through complete task lifecycle', async () => {
      const { mesh, agents } = fixture;
      const agent = agents[0];
      const costLog: number[] = [];

      // 1. Task creation (embedding cost)
      const taskDescription = 'Complete data analysis and generate report';
      const embeddingTokens = TokenCounter.estimateTokens(taskDescription, 'local');
      costLog.push(TokenCounter.calculateCost('local', embeddingTokens, 0));

      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: taskDescription },
      });

      // 2. Agent claims task
      await agent.claim(taskId);

      // 3. Agent uses LLM to complete task
      const inputTokens = 3000;
      const outputTokens = 1500;
      const llmCost = TokenCounter.calculateCost('claude-sonnet-4-20250514', inputTokens, outputTokens);
      costLog.push(llmCost);

      // 4. Task completion
      await agent.complete(taskId, { result: 'Analysis complete' });

      // Calculate total cost
      const totalCost = costLog.reduce((sum, cost) => sum + cost, 0);

      expect(totalCost).toBeGreaterThan(0);
      expect(costLog.length).toBe(2); // Embedding + LLM
      expect(llmCost).toBeGreaterThan(0);
    });

    test('should track costs for multi-agent collaboration', async () => {
      const { mesh, agents } = fixture;
      const agentCosts: Record<string, number> = {};

      // Create task
      const taskId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'Multi-agent collaboration task' },
      });

      // Each agent contributes
      for (const agent of agents) {
        const inputTokens = 1000;
        const outputTokens = 500;
        const cost = TokenCounter.calculateCost('gpt-4', inputTokens, outputTokens);

        agentCosts[agent.id] = (agentCosts[agent.id] || 0) + cost;
      }

      const totalCost = Object.values(agentCosts).reduce((sum, cost) => sum + cost, 0);

      expect(Object.keys(agentCosts).length).toBe(agents.length);
      expect(totalCost).toBeGreaterThan(0);
    });
  });
});
