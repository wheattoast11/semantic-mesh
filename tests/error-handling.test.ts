import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { Mesh, Agent, MeshBuilder } from '../src/index.js';
import {
  ValidationError,
  AgentError,
  TaskClaimError,
  isValidUUID,
  withTimeout,
  TimeoutError,
} from '../src/core/errors.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';

describe('Error Handling', () => {
  let mesh: Mesh;

  beforeAll(async () => {
    mesh = await new MeshBuilder()
      .storage('memory')
      .embeddings('local')
      .build();
  });

  afterAll(async () => {
    await mesh.close();
  });

  describe('UUID Validation', () => {
    it('should validate correct UUIDs', () => {
      expect(isValidUUID('123e4567-e89b-42d3-a456-426614174000')).toBe(true);
    });

    it('should reject invalid UUIDs', () => {
      expect(isValidUUID('invalid-uuid')).toBe(false);
      expect(isValidUUID('123')).toBe(false);
      expect(isValidUUID('')).toBe(false);
    });
  });

  describe('Timeout Helper', () => {
    it('should resolve if promise completes in time', async () => {
      const result = await withTimeout(
        Promise.resolve('success'),
        1000,
        'test operation'
      );
      expect(result).toBe('success');
    });

    it('should throw TimeoutError if promise takes too long', async () => {
      const slowPromise = new Promise((resolve) => setTimeout(resolve, 200));

      await expect(
        withTimeout(slowPromise, 50, 'slow operation')
      ).rejects.toThrow(TimeoutError);
    });

    it('should include operation name in timeout error', async () => {
      const slowPromise = new Promise((resolve) => setTimeout(resolve, 200));

      try {
        await withTimeout(slowPromise, 50, 'my-test-operation');
        fail('Should have thrown TimeoutError');
      } catch (error) {
        expect(error).toBeInstanceOf(TimeoutError);
        expect((error as TimeoutError).message).toContain('my-test-operation');
      }
    });
  });

  describe('Agent Validation', () => {
    it('should throw ValidationError for empty capabilities', () => {
      expect(() => {
        new Agent(mesh, []);
      }).toThrow(ValidationError);
    });

    it('should throw ValidationError for invalid agent ID', () => {
      expect(() => {
        new Agent(mesh, ['test'], 'invalid-uuid');
      }).toThrow(ValidationError);
    });

    it('should accept valid agent ID', () => {
      const agent = new Agent(mesh, ['test'], '123e4567-e89b-42d3-a456-426614174000');
      expect(agent.id).toBe('123e4567-e89b-42d3-a456-426614174000');
    });
  });

  describe('Task Claim Validation', () => {
    it('should throw ValidationError for invalid task ID', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      await expect(
        agent.claim('invalid-uuid')
      ).rejects.toThrow(ValidationError);
    });

    it('should throw TaskClaimError for non-existent task', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      await expect(
        agent.claim('123e4567-e89b-42d3-a456-426614174000')
      ).rejects.toThrow(TaskClaimError);
    });
  });

  describe('Task Completion Validation', () => {
    it('should throw ValidationError for invalid taskId in complete()', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      await expect(
        agent.complete('invalid-uuid', {})
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError for invalid taskId in fail()', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      await expect(
        agent.fail('invalid-uuid', new Error('test'))
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('Agent Registration', () => {
    it('should throw AgentError when subscribing before registration', async () => {
      const agent = new Agent(mesh, ['test']);

      await expect(
        agent.subscribe({ semantic: { threshold: 0.15 } })
      ).rejects.toThrow(AgentError);
    });

    it('should successfully register agent', async () => {
      const agent = new Agent(mesh, ['typescript', 'testing']);
      await expect(agent.register()).resolves.not.toThrow();
    });
  });

  describe('Mesh Query Validation', () => {
    it('should throw ValidationError for empty SQL', async () => {
      await expect(
        mesh.query('')
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError for non-string SQL', async () => {
      await expect(
        mesh.query(null as any)
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('Event Emission Validation', () => {
    it('should throw ValidationError for missing event type', async () => {
      await expect(
        mesh.emit({ type: null as any, payload: {} })
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError for missing payload', async () => {
      await expect(
        mesh.emit({ type: 'task_pending', payload: null as any })
      ).rejects.toThrow(ValidationError);
    });

    it('should successfully emit valid event', async () => {
      const eventId = await mesh.emit({
        type: 'task_pending',
        payload: { description: 'test task' },
      });

      // Event ID should be a string (UUID format from database)
      expect(typeof eventId).toBe('string');
      expect(eventId.length).toBeGreaterThan(0);
    });
  });

  describe('Heartbeat Validation', () => {
    it('should throw ValidationError for invalid interval', () => {
      const agent = new Agent(mesh, ['test']);

      expect(() => {
        agent.startHeartbeat(500); // Too short
      }).toThrow(ValidationError);

      expect(() => {
        agent.startHeartbeat(400000); // Too long
      }).toThrow(ValidationError);
    });

    it('should accept valid heartbeat interval', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      expect(() => {
        agent.startHeartbeat(30000);
      }).not.toThrow();

      agent.stopHeartbeat();
    });
  });

  describe('Capability Update Validation', () => {
    it('should throw ValidationError for empty capabilities', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      await expect(
        agent.updateCapabilities([])
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError for non-array capabilities', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      await expect(
        agent.updateCapabilities(null as any)
      ).rejects.toThrow(ValidationError);
    });

    it('should successfully update valid capabilities', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      await expect(
        agent.updateCapabilities(['new', 'capabilities'])
      ).resolves.not.toThrow();

      expect(agent.getCapabilities()).toEqual(['new', 'capabilities']);
    });
  });

  describe('BuildContext Validation', () => {
    it('should throw ValidationError for invalid task', async () => {
      const agent = new Agent(mesh, ['test']);
      await agent.register();

      await expect(
        agent.buildContext(null as any)
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('MeshBuilder Validation', () => {
    it('should throw error when building without storage', async () => {
      const builder = new MeshBuilder();

      await expect(
        builder.embeddings('local').build()
      ).rejects.toThrow('Storage backend not configured');
    });

    it('should throw error when building without embeddings', async () => {
      const builder = new MeshBuilder();

      await expect(
        builder.storage('memory').build()
      ).rejects.toThrow('Embedding provider not configured');
    });
  });
});
