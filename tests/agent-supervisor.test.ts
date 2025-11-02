/**
 * Agent Supervisor Tests
 *
 * Comprehensive test suite for Erlang-style supervision tree
 */

import { AgentSupervisor } from '../src/runtime/agent-supervisor.js';
import { DEFAULT_STRATEGIES } from '../src/runtime/types.js';
import type { SpawnOptions } from '../src/runtime/types.js';

describe('AgentSupervisor', () => {
  let supervisor: AgentSupervisor;

  beforeEach(() => {
    supervisor = new AgentSupervisor();
  });

  afterEach(async () => {
    await supervisor.shutdown();
  });

  describe('Basic Agent Spawning', () => {
    it('should spawn a simple agent', async () => {
      const mockAgent = { id: 'test-1', status: 'idle' };

      const ref = await supervisor.spawn({
        name: 'test-agent',
        type: 'TestAgent',
        factory: () => mockAgent,
        strategy: {
          restart: 'permanent',
          maxRestarts: 3,
          withinSeconds: 60,
        },
      });

      expect(ref).toBeDefined();
      expect(ref.name).toBe('test-agent');
      expect(ref.type).toBe('TestAgent');
      expect(ref.instance).toBe(mockAgent);

      const stats = supervisor.getStats();
      expect(stats.totalAgents).toBe(1);
      expect(stats.runningAgents).toBe(1);
    });

    it('should spawn multiple agents', async () => {
      const agent1 = { id: 'agent-1' };
      const agent2 = { id: 'agent-2' };

      await supervisor.spawn({
        name: 'agent-1',
        type: 'TestAgent',
        factory: () => agent1,
        strategy: DEFAULT_STRATEGIES.ModelRouter,
      });

      await supervisor.spawn({
        name: 'agent-2',
        type: 'TestAgent',
        factory: () => agent2,
        strategy: DEFAULT_STRATEGIES.SkillLoader,
      });

      const stats = supervisor.getStats();
      expect(stats.totalAgents).toBe(2);
      expect(stats.runningAgents).toBe(2);
    });

    it('should call onInit hook after spawning', async () => {
      const mockAgent = { initialized: false };
      let hookCalled = false;

      await supervisor.spawn({
        name: 'init-test',
        type: 'TestAgent',
        factory: () => mockAgent,
        strategy: DEFAULT_STRATEGIES.TaskAgent,
        onInit: async (instance) => {
          hookCalled = true;
          instance.initialized = true;
        },
      });

      expect(hookCalled).toBe(true);
      expect(mockAgent.initialized).toBe(true);
    });

    it('should reject invalid spawn options', async () => {
      await expect(
        supervisor.spawn({
          name: '',
          type: 'Test',
          factory: () => ({}),
          strategy: DEFAULT_STRATEGIES.TaskAgent,
        })
      ).rejects.toThrow('Agent name is required');

      await expect(
        supervisor.spawn({
          name: 'test',
          type: '',
          factory: () => ({}),
          strategy: DEFAULT_STRATEGIES.TaskAgent,
        })
      ).rejects.toThrow('Agent type is required');

      await expect(
        supervisor.spawn({
          name: 'test',
          type: 'Test',
          factory: null as any,
          strategy: DEFAULT_STRATEGIES.TaskAgent,
        })
      ).rejects.toThrow('Agent factory must be a function');
    });
  });

  describe('Agent Monitoring', () => {
    it('should monitor agent state', async () => {
      const ref = await supervisor.spawn({
        name: 'monitored-agent',
        type: 'TestAgent',
        factory: () => ({ status: 'running' }),
        strategy: DEFAULT_STRATEGIES.ModelRouter,
      });

      const state = supervisor.monitor(ref.id);
      expect(state).toBeDefined();
      expect(state?.name).toBe('monitored-agent');
      expect(state?.status).toBe('running');
      expect(state?.restartCount).toBe(0);
    });

    it('should return null for non-existent agent', () => {
      const state = supervisor.monitor('non-existent-id');
      expect(state).toBeNull();
    });
  });

  describe('Crash Detection and Restart', () => {
    it('should detect crash via health check failure', async () => {
      let shouldFail = false;
      const mockAgent = {
        status: 'running',
        isHealthy: () => !shouldFail,
      };

      const ref = await supervisor.spawn({
        name: 'crash-test',
        type: 'TestAgent',
        factory: () => ({ ...mockAgent }),
        strategy: {
          restart: 'permanent',
          maxRestarts: 5,
          withinSeconds: 60,
          heartbeatInterval: 100, // Fast heartbeat for testing
        },
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Wait for initial heartbeat
      await new Promise((resolve) => setTimeout(resolve, 150));

      const initialState = supervisor.monitor(ref.id);
      expect(initialState?.status).toBe('running');

      // Trigger crash
      shouldFail = true;

      // Wait for heartbeat to detect failure and restart
      await new Promise((resolve) => setTimeout(resolve, 500));

      const crashedState = supervisor.monitor(ref.id);
      expect(crashedState?.restartCount).toBeGreaterThan(0);
    }, 10000);

    it('should restart permanent agents after crash', async () => {
      let createCount = 0;

      const ref = await supervisor.spawn({
        name: 'permanent-agent',
        type: 'TestAgent',
        factory: () => {
          createCount++;
          if (createCount === 1) {
            // First instance will fail health check
            return { isHealthy: () => false };
          }
          // Subsequent instances are healthy
          return { isHealthy: () => true };
        },
        strategy: {
          restart: 'permanent',
          maxRestarts: 3,
          withinSeconds: 60,
          heartbeatInterval: 100,
          restartDelayMs: 100,
        },
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Wait for crash detection and restart
      await new Promise((resolve) => setTimeout(resolve, 1000));

      expect(createCount).toBeGreaterThan(1);
      const state = supervisor.monitor(ref.id);
      expect(state?.restartCount).toBeGreaterThan(0);
    }, 10000);

    it('should not restart temporary agents', async () => {
      let createCount = 0;

      const ref = await supervisor.spawn({
        name: 'temporary-agent',
        type: 'TestAgent',
        factory: () => {
          createCount++;
          return { isHealthy: () => createCount === 1 }; // Fail on second call
        },
        strategy: {
          restart: 'temporary',
          maxRestarts: 0,
          withinSeconds: 60,
          heartbeatInterval: 100,
        },
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Wait for crash detection
      await new Promise((resolve) => setTimeout(resolve, 500));

      expect(createCount).toBe(1); // Should not restart
      const state = supervisor.monitor(ref.id);
      expect(state?.status).toBe('stopped');
    }, 10000);

    it('should restart transient agents only on abnormal crashes', async () => {
      let createCount = 0;

      const ref = await supervisor.spawn({
        name: 'transient-agent',
        type: 'TestAgent',
        factory: () => {
          createCount++;
          if (createCount === 1) {
            // Simulate abnormal crash
            return {
              isHealthy: () => {
                throw new Error('Unexpected crash');
              },
            };
          }
          return { isHealthy: () => true };
        },
        strategy: {
          restart: 'transient',
          maxRestarts: 3,
          withinSeconds: 60,
          heartbeatInterval: 100,
          restartDelayMs: 100,
        },
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Wait for crash and restart
      await new Promise((resolve) => setTimeout(resolve, 500));

      expect(createCount).toBeGreaterThan(1);
    }, 10000);
  });

  describe('Exponential Backoff', () => {
    it('should apply exponential backoff on restarts', async () => {
      const restartTimes: number[] = [];
      let createCount = 0;

      await supervisor.spawn({
        name: 'backoff-test',
        type: 'TestAgent',
        factory: () => {
          createCount++;
          restartTimes.push(Date.now());
          return { isHealthy: () => createCount > 3 }; // Fail first 3 times
        },
        strategy: {
          restart: 'permanent',
          maxRestarts: 5,
          withinSeconds: 60,
          heartbeatInterval: 100,
          restartDelayMs: 100, // Start at 100ms
          maxRestartDelayMs: 1000,
        },
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Wait for multiple restarts
      await new Promise((resolve) => setTimeout(resolve, 2000));

      expect(createCount).toBeGreaterThan(3);

      // Check that delays increase exponentially
      if (restartTimes.length >= 3) {
        const delay1 = restartTimes[1] - restartTimes[0];
        const delay2 = restartTimes[2] - restartTimes[1];
        expect(delay2).toBeGreaterThan(delay1); // Exponential growth
      }
    }, 10000);
  });

  describe('Circuit Breaker', () => {
    it('should open circuit breaker after max restarts', async () => {
      let createCount = 0;

      const ref = await supervisor.spawn({
        name: 'circuit-breaker-test',
        type: 'TestAgent',
        factory: () => {
          createCount++;
          return { isHealthy: () => false }; // Always fail
        },
        strategy: {
          restart: 'permanent',
          maxRestarts: 3,
          withinSeconds: 60,
          heartbeatInterval: 100,
          restartDelayMs: 50,
        },
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Wait for circuit breaker to open
      await new Promise((resolve) => setTimeout(resolve, 2000));

      const state = supervisor.monitor(ref.id);
      expect(state?.status).toBe('failed');
      expect(createCount).toBeLessThanOrEqual(4); // Initial + 3 restarts
    }, 10000);

    it('should prevent cascade failures', async () => {
      const agents: any[] = [];

      // Spawn multiple agents that will all fail
      for (let i = 0; i < 3; i++) {
        const ref = await supervisor.spawn({
          name: `cascade-test-${i}`,
          type: 'TestAgent',
          factory: () => ({ isHealthy: () => false }),
          strategy: {
            restart: 'permanent',
            maxRestarts: 2,
            withinSeconds: 60,
            heartbeatInterval: 100,
            restartDelayMs: 50,
          },
          healthCheck: (instance: any) => instance.isHealthy(),
        });
        agents.push(ref);
      }

      // Wait for circuit breakers to open
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const stats = supervisor.getStats();
      expect(stats.failedAgents).toBe(3);
      expect(stats.runningAgents).toBe(0);
    }, 10000);
  });

  describe('Manual Restart', () => {
    it('should manually restart an agent', async () => {
      let createCount = 0;

      const ref = await supervisor.spawn({
        name: 'manual-restart',
        type: 'TestAgent',
        factory: () => {
          createCount++;
          return { count: createCount };
        },
        strategy: DEFAULT_STRATEGIES.ModelRouter,
      });

      expect(createCount).toBe(1);

      // Manual restart
      await supervisor.restart(ref.id);

      expect(createCount).toBe(2);

      const state = supervisor.monitor(ref.id);
      expect(state?.restartCount).toBe(1);
    });
  });

  describe('Agent Termination', () => {
    it('should terminate agent gracefully', async () => {
      let cleanupCalled = false;
      const mockAgent = {
        destroy: async () => {
          cleanupCalled = true;
        },
      };

      const ref = await supervisor.spawn({
        name: 'terminate-test',
        type: 'TestAgent',
        factory: () => mockAgent,
        strategy: DEFAULT_STRATEGIES.TaskAgent,
      });

      await supervisor.terminate(ref.id, true);

      expect(cleanupCalled).toBe(true);

      const stats = supervisor.getStats();
      expect(stats.totalAgents).toBe(0);
    });

    it('should call cleanup lifecycle methods', async () => {
      const cleanupMethods: string[] = [];
      const mockAgent = {
        destroy: async () => cleanupMethods.push('destroy'),
        close: async () => cleanupMethods.push('close'),
        shutdown: async () => cleanupMethods.push('shutdown'),
      };

      // Test with destroy method
      const ref1 = await supervisor.spawn({
        name: 'cleanup-destroy',
        type: 'TestAgent',
        factory: () => ({ destroy: mockAgent.destroy }),
        strategy: DEFAULT_STRATEGIES.TaskAgent,
      });

      await supervisor.terminate(ref1.id);
      expect(cleanupMethods).toContain('destroy');

      // Test with close method
      cleanupMethods.length = 0;
      const ref2 = await supervisor.spawn({
        name: 'cleanup-close',
        type: 'TestAgent',
        factory: () => ({ close: mockAgent.close }),
        strategy: DEFAULT_STRATEGIES.TaskAgent,
      });

      await supervisor.terminate(ref2.id);
      expect(cleanupMethods).toContain('close');
    });
  });

  describe('Supervision Statistics', () => {
    it('should track supervision statistics', async () => {
      // Spawn running agent
      await supervisor.spawn({
        name: 'stats-1',
        type: 'TestAgent',
        factory: () => ({ isHealthy: () => true }),
        strategy: DEFAULT_STRATEGIES.ModelRouter,
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Spawn failing agent
      await supervisor.spawn({
        name: 'stats-2',
        type: 'TestAgent',
        factory: () => ({ isHealthy: () => false }),
        strategy: {
          restart: 'permanent',
          maxRestarts: 2,
          withinSeconds: 60,
          heartbeatInterval: 100,
          restartDelayMs: 50,
        },
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Wait for failures
      await new Promise((resolve) => setTimeout(resolve, 1000));

      const stats = supervisor.getStats();
      expect(stats.totalAgents).toBe(2);
      expect(stats.totalRestarts).toBeGreaterThan(0);
    }, 10000);

    it('should track crash history', async () => {
      let createCount = 0;

      const ref = await supervisor.spawn({
        name: 'crash-history',
        type: 'TestAgent',
        factory: () => {
          createCount++;
          return { isHealthy: () => createCount > 2 }; // Fail twice
        },
        strategy: {
          restart: 'permanent',
          maxRestarts: 5,
          withinSeconds: 60,
          heartbeatInterval: 100,
          restartDelayMs: 50,
        },
        healthCheck: (instance: any) => instance.isHealthy(),
      });

      // Wait for crashes and recovery
      await new Promise((resolve) => setTimeout(resolve, 1000));

      const state = supervisor.monitor(ref.id);
      expect(state?.crashHistory.length).toBeGreaterThan(0);
      expect(state?.crashHistory[0].timestamp).toBeDefined();
      expect(state?.crashHistory[0].error).toBeDefined();
    }, 10000);
  });

  describe('Supervisor Shutdown', () => {
    it('should shutdown all agents gracefully', async () => {
      const agents: any[] = [];

      for (let i = 0; i < 3; i++) {
        await supervisor.spawn({
          name: `shutdown-${i}`,
          type: 'TestAgent',
          factory: () => ({ id: i }),
          strategy: DEFAULT_STRATEGIES.TaskAgent,
        });
      }

      const statsBefore = supervisor.getStats();
      expect(statsBefore.totalAgents).toBe(3);

      await supervisor.shutdown();

      const statsAfter = supervisor.getStats();
      expect(statsAfter.totalAgents).toBe(0);
    });

    it('should prevent spawning during shutdown', async () => {
      await supervisor.shutdown();

      await expect(
        supervisor.spawn({
          name: 'post-shutdown',
          type: 'TestAgent',
          factory: () => ({}),
          strategy: DEFAULT_STRATEGIES.TaskAgent,
        })
      ).rejects.toThrow('supervisor is shutting down');
    });
  });

  describe('Default Strategies', () => {
    it('should have correct default strategy for ModelRouter', () => {
      expect(DEFAULT_STRATEGIES.ModelRouter.restart).toBe('permanent');
      expect(DEFAULT_STRATEGIES.ModelRouter.maxRestarts).toBe(5);
    });

    it('should have correct default strategy for SkillLoader', () => {
      expect(DEFAULT_STRATEGIES.SkillLoader.restart).toBe('permanent');
    });

    it('should have correct default strategy for TaskAgent', () => {
      expect(DEFAULT_STRATEGIES.TaskAgent.restart).toBe('temporary');
      expect(DEFAULT_STRATEGIES.TaskAgent.maxRestarts).toBe(0);
    });
  });
});
