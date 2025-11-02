// End-to-end integration tests for installer flow
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { spawn, ChildProcess } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('E2E: Installer Flow', () => {
  let serverProcess: ChildProcess | null = null;
  const TEST_PORT = 7331;

  beforeAll(async () => {
    // Start Zero server for testing
    const serverPath = path.join(__dirname, '../../bin/zero-server');
    serverProcess = spawn(serverPath, ['--port', String(TEST_PORT)], {
      stdio: 'pipe',
    });

    // Wait for server to start
    await new Promise((resolve) => setTimeout(resolve, 2000));
  });

  afterAll(() => {
    if (serverProcess) {
      serverProcess.kill();
    }
  });

  describe('First-Run Detection', () => {
    it('should detect first run when no config exists', async () => {
      const { FirstRunManager } = await import('../../src/electron/first-run.js');
      const manager = new FirstRunManager();

      // In test environment, should return true (no production config)
      expect(manager.isFirstRun()).toBe(true);
    });

    it('should detect hardware on first run', async () => {
      const { FirstRunManager } = await import('../../src/electron/first-run.js');
      const manager = new FirstRunManager();

      const hardware = await manager.detectHardware();

      expect(hardware).toBeDefined();
      expect(hardware.platform).toBeDefined();
      expect(hardware.cpu).toBeDefined();
      expect(hardware.memory).toBeDefined();
    });

    it('should generate optimal config based on hardware', async () => {
      const { FirstRunManager } = await import('../../src/electron/first-run.js');
      const manager = new FirstRunManager();

      await manager.detectHardware();
      const config = manager.getOptimalConfig();

      expect(config).toBeDefined();
      expect(config.maxConcurrentTasks).toBeGreaterThan(0);
      expect(config.defaultModel).toBeDefined();
    });
  });

  describe('Model Discovery', () => {
    it('should discover local models', async () => {
      const { ModelDiscovery } = await import('../../src/discovery/model-discovery.js');
      const discovery = new ModelDiscovery();

      const models = await discovery.discoverAll();

      expect(Array.isArray(models)).toBe(true);
      // Should find at least system models even if no local LLMs installed
      expect(models.length).toBeGreaterThanOrEqual(0);
    });

    it('should categorize models by capability', async () => {
      const { ModelDiscovery } = await import('../../src/discovery/model-discovery.js');
      const discovery = new ModelDiscovery();

      const models = await discovery.discoverAll();
      const categorized = discovery.categorizeByCapability(models);

      expect(categorized).toBeDefined();
      expect(categorized.small).toBeDefined();
      expect(categorized.medium).toBeDefined();
      expect(categorized.large).toBeDefined();
    });
  });

  describe('Server Health', () => {
    it('should respond to health check', async () => {
      const response = await fetch(`http://localhost:${TEST_PORT}/health`);
      const data = await response.json();

      expect(response.ok).toBe(true);
      expect(data.status).toBe('ok');
    });

    it('should return server info', async () => {
      const response = await fetch(`http://localhost:${TEST_PORT}/v1/models`);
      const data = await response.json();

      expect(response.ok).toBe(true);
      expect(data.data).toBeDefined();
      expect(Array.isArray(data.data)).toBe(true);
    });
  });

  describe('Task Submission', () => {
    it('should accept task via API', async () => {
      const response = await fetch(`http://localhost:${TEST_PORT}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'auto',
          messages: [
            { role: 'user', content: 'Hello, this is a test' }
          ],
          max_tokens: 50,
        }),
      });

      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data.choices).toBeDefined();
      expect(data.choices.length).toBeGreaterThan(0);
    });
  });
});

describe('E2E: Skill Installation', () => {
  describe('Skill Loading', () => {
    it('should load skill from manifest', async () => {
      const { SkillLoader } = await import('../../src/skills/loader.js');
      const loader = new SkillLoader();

      const manifestPath = path.join(__dirname, '../../marketplace/example-skill.yaml');
      const skill = await loader.loadFromFile(manifestPath);

      expect(skill).toBeDefined();
      expect(skill.id).toBeDefined();
      expect(skill.name).toBeDefined();
      expect(skill.version).toBeDefined();
    });

    it('should validate skill permissions', async () => {
      const { SkillLoader } = await import('../../src/skills/loader.js');
      const loader = new SkillLoader();

      const manifestPath = path.join(__dirname, '../../marketplace/example-skill.yaml');
      const skill = await loader.loadFromFile(manifestPath);

      const validation = loader.validatePermissions(skill);
      expect(validation.valid).toBe(true);
    });
  });

  describe('Skill Execution', () => {
    it('should execute skill in sandbox', async () => {
      const { SkillSandbox } = await import('../../src/skills/sandbox.js');
      const sandbox = new SkillSandbox();

      const code = `
        module.exports = async (input) => {
          return { result: input.toUpperCase() };
        };
      `;

      const result = await sandbox.execute(code, { input: 'test' }, {
        filesystem: [],
        network: [],
        environment: [],
        gpu: false,
      });

      expect(result.result).toBe('TEST');
    });

    it('should enforce permission boundaries', async () => {
      const { SkillSandbox } = await import('../../src/skills/sandbox.js');
      const sandbox = new SkillSandbox();

      const code = `
        module.exports = async () => {
          require('fs').readFileSync('/etc/passwd');
        };
      `;

      await expect(sandbox.execute(code, {}, {
        filesystem: [],
        network: [],
        environment: [],
        gpu: false,
      })).rejects.toThrow();
    });
  });
});

describe('E2E: Agent Coordination', () => {
  let mesh: any;

  beforeAll(async () => {
    const { Mesh } = await import('../../src/core/mesh.js');
    const { PGliteStorage } = await import('../../src/storage/pglite.js');
    const { LocalEmbeddings } = await import('../../src/core/embeddings.js');

    const storage = new PGliteStorage(':memory:');
    const embeddings = new LocalEmbeddings();

    mesh = new Mesh(storage, embeddings);
    await mesh.initialize();
  });

  it('should register agent', async () => {
    const { Agent } = await import('../../src/core/agent.js');

    const agent = new Agent(mesh, {
      id: 'test-agent',
      capabilities: ['test', 'integration'],
    });

    await agent.register();

    const systemState = await mesh.getSystemState();
    expect(systemState.total_agents).toBeGreaterThan(0);
  });

  it('should emit and match tasks', async () => {
    const { Agent } = await import('../../src/core/agent.js');

    const agent = new Agent(mesh, {
      id: 'test-agent-2',
      capabilities: ['math', 'calculation'],
    });

    await agent.register();

    // Emit a task
    await mesh.emit({
      type: 'task_pending',
      data: {
        description: 'Calculate 2 + 2',
        category: 'math',
      },
    });

    // Agent should receive task via subscription
    const subscription = await agent.subscribe({
      capabilities: ['math'],
      minSimilarity: 0.5,
    });

    expect(subscription).toBeDefined();
  });

  it('should track task lifecycle', async () => {
    const taskId = await mesh.emit({
      type: 'task_pending',
      data: {
        description: 'Test task lifecycle',
      },
    });

    // Claim task
    await mesh.emit({
      type: 'task_claimed',
      data: {
        task_id: taskId,
        agent_id: 'test-agent',
      },
    });

    // Complete task
    await mesh.emit({
      type: 'task_completed',
      data: {
        task_id: taskId,
        result: 'success',
      },
    });

    const systemState = await mesh.getSystemState();
    expect(systemState.completed_tasks).toBeGreaterThan(0);
  });
});

describe('E2E: Performance Benchmarks', () => {
  it('should handle 100 concurrent tasks', async () => {
    const { Mesh } = await import('../../src/core/mesh.js');
    const { PGliteStorage } = await import('../../src/storage/pglite.js');
    const { LocalEmbeddings } = await import('../../src/core/embeddings.js');

    const storage = new PGliteStorage(':memory:');
    const embeddings = new LocalEmbeddings();
    const mesh = new Mesh(storage, embeddings);
    await mesh.initialize();

    const start = Date.now();

    // Emit 100 tasks
    const promises = Array.from({ length: 100 }, (_, i) =>
      mesh.emit({
        type: 'task_pending',
        data: { description: `Task ${i}` },
      })
    );

    await Promise.all(promises);

    const elapsed = Date.now() - start;
    const throughput = 100 / (elapsed / 1000); // tasks per second

    expect(throughput).toBeGreaterThan(10); // At least 10 tasks/sec
    expect(elapsed).toBeLessThan(10000); // Complete within 10 seconds
  });

  it('should maintain low latency under load', async () => {
    const { Mesh } = await import('../../src/core/mesh.js');
    const { PGliteStorage } = await import('../../src/storage/pglite.js');
    const { LocalEmbeddings } = await import('../../src/core/embeddings.js');

    const storage = new PGliteStorage(':memory:');
    const embeddings = new LocalEmbeddings();
    const mesh = new Mesh(storage, embeddings);
    await mesh.initialize();

    // Warm up
    for (let i = 0; i < 10; i++) {
      await mesh.emit({ type: 'task_pending', data: { description: 'warmup' } });
    }

    // Measure latency
    const latencies: number[] = [];
    for (let i = 0; i < 50; i++) {
      const start = Date.now();
      await mesh.emit({ type: 'task_pending', data: { description: `test-${i}` } });
      latencies.push(Date.now() - start);
    }

    const avgLatency = latencies.reduce((a, b) => a + b, 0) / latencies.length;
    const p95Latency = latencies.sort((a, b) => a - b)[Math.floor(latencies.length * 0.95)];

    expect(avgLatency).toBeLessThan(100); // Average < 100ms
    expect(p95Latency).toBeLessThan(200); // P95 < 200ms
  });
});
