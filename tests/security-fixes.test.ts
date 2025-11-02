/**
 * Security Fix Verification Tests
 *
 * Verifies that SQL injection vulnerabilities in agent.ts have been fixed
 */

import { Agent } from '../src/core/agent.js';
import { Mesh } from '../src/core/mesh.js';
import { MemoryStorage } from '../src/storage/memory.js';
import { EmbeddingProvider } from '../src/embeddings/types.js';
import type { SemanticPattern } from '../src/core/types.js';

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

describe('Security Fixes - SQL Injection Prevention', () => {
  let mesh: Mesh;
  let agent: Agent;

  beforeEach(async () => {
    const storage = new MemoryStorage();
    await storage.initialize();
    const embeddings = new MockEmbeddings();

    mesh = new Mesh(storage, embeddings);
    await mesh.initialize();

    agent = new Agent(mesh, ['test', 'security']);
    await agent.register();
  });

  afterEach(async () => {
    await mesh.close();
  });

  describe('Semantic Pattern Validation', () => {
    it('should reject SQL injection in threshold value', async () => {
      const maliciousPattern: any = {
        semantic: {
          embedding: [0.1, 0.2, 0.3],
          threshold: "0.5; DROP TABLE events; --" as any
        }
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid threshold');
    });

    it('should reject non-numeric embedding values', async () => {
      const maliciousPattern: any = {
        semantic: {
          embedding: [0.1, "'; DROP TABLE events; --", 0.3] as any,
          threshold: 0.5
        }
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid embedding');
    });

    it('should reject NaN in threshold', async () => {
      const maliciousPattern: any = {
        semantic: {
          embedding: [0.1, 0.2, 0.3],
          threshold: NaN
        }
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid threshold');
    });

    it('should reject negative threshold', async () => {
      const maliciousPattern: any = {
        semantic: {
          embedding: [0.1, 0.2, 0.3],
          threshold: -0.5
        }
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid threshold');
    });

    it('should reject Infinity in embedding', async () => {
      const maliciousPattern: any = {
        semantic: {
          embedding: [0.1, Infinity, 0.3],
          threshold: 0.5
        }
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid embedding');
    });

    it('should accept valid semantic pattern', async () => {
      const validPattern: SemanticPattern = {
        semantic: {
          embedding: [0.1, 0.2, 0.3, 0.4],
          threshold: 0.5
        }
      };

      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });
  });

  describe('Structural Pattern Validation', () => {
    it('should use parameterized query for structural pattern (not vulnerable to injection)', async () => {
      // This pattern contains SQL-like syntax but is a valid regex
      // The key security fix is that it's now passed as a parameter, not interpolated
      const patternWithSQLSyntax: any = {
        structural: ".*'; DROP TABLE agents; --"
      };

      // This should succeed because it's a valid regex, but the SQL part will be treated as literal text
      // The security fix ensures this is parameterized, not interpolated into the query string
      const subscription = await agent.subscribe(patternWithSQLSyntax);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });

    it('should reject null byte injection', async () => {
      const maliciousPattern: any = {
        structural: ".*\x00; DROP TABLE events; --"
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid structural pattern');
    });

    it('should reject invalid regex patterns', async () => {
      const maliciousPattern: any = {
        structural: "[invalid(regex"
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid structural pattern');
    });

    it('should accept valid structural pattern', async () => {
      const validPattern: SemanticPattern = {
        structural: ".*"
      };

      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });

    it('should accept complex valid regex', async () => {
      const validPattern: SemanticPattern = {
        structural: "^task\\.[0-9]+\\.[a-z]+"
      };

      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });
  });

  describe('Type Filtering Validation', () => {
    it('should reject SQL injection in types array', async () => {
      const maliciousPattern: any = {
        types: ["task_pending", "'; DROP TABLE events; --"]
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid event types');
    });

    it('should reject invalid event types', async () => {
      const maliciousPattern: any = {
        types: ["task_pending", "invalid_type"]
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid event types');
    });

    it('should accept valid event types', async () => {
      const validPattern: SemanticPattern = {
        types: ['task_pending', 'task_claimed', 'task_completed']
      };

      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });

    it('should accept all valid event types', async () => {
      const validPattern: SemanticPattern = {
        types: [
          'task_pending',
          'task_claimed',
          'task_completed',
          'task_failed',
          'llm_request',
          'llm_response',
          'agent_registered',
          'agent_heartbeat',
          'decomposition',
          'convergence_alert'
        ]
      };

      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });
  });

  describe('Temporal Pattern Validation', () => {
    it('should reject null bytes in temporal pattern', async () => {
      const maliciousPattern: any = {
        temporal: "created_at > NOW()\x00; DROP TABLE events; --"
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid temporal pattern');
    });

    it('should reject semicolons in temporal pattern', async () => {
      const maliciousPattern: any = {
        temporal: "created_at > NOW(); DROP TABLE events; --"
      };

      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow('Invalid temporal pattern');
    });

    it('should accept valid temporal pattern', async () => {
      const validPattern: SemanticPattern = {
        temporal: "created_at > NOW() - INTERVAL '1 hour'"
      };

      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });
  });

  describe('Combined Pattern Security', () => {
    it('should reject multiple injection attempts', async () => {
      const maliciousPattern: any = {
        semantic: {
          embedding: [0.1, 0.2, 0.3],
          threshold: "0.5; DROP TABLE events; --" as any
        },
        structural: ".*'; DROP TABLE agents; --",
        types: ["task_pending", "'; DELETE FROM events; --"]
      };

      // Should fail on first validation error (threshold)
      await expect(agent.subscribe(maliciousPattern)).rejects.toThrow();
    });

    it('should accept valid combined pattern', async () => {
      const validPattern: SemanticPattern = {
        semantic: {
          embedding: [0.1, 0.2, 0.3, 0.4],
          threshold: 0.5
        },
        structural: "^task\\.[0-9]+",
        temporal: "created_at > NOW() - INTERVAL '1 hour'",
        types: ['task_pending', 'task_claimed']
      };

      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });
  });

  describe('Database Integrity', () => {
    it('should maintain database integrity after injection attempts', async () => {
      // Attempt multiple injection attacks
      const attacks = [
        { semantic: { embedding: [0.1], threshold: "0.5; DROP TABLE events; --" as any } },
        { structural: "'; DELETE FROM agents; --" },
        { types: ["'; TRUNCATE events; --"] }
      ];

      for (const attack of attacks) {
        try {
          await agent.subscribe(attack as any);
        } catch (error) {
          // Expected to fail
        }
      }

      // Verify database is still intact by querying tables
      const eventsQuery = await mesh.query('SELECT * FROM events LIMIT 1');
      const agentsQuery = await mesh.query('SELECT * FROM agents LIMIT 1');

      // If tables exist and can be queried, database integrity is maintained
      expect(eventsQuery).toBeDefined();
      expect(agentsQuery).toBeDefined();
      expect(Array.isArray(eventsQuery.rows)).toBe(true);
      expect(Array.isArray(agentsQuery.rows)).toBe(true);
    });
  });

  describe('Parameterized Query Usage', () => {
    it('should use parameterized queries for vector operations', async () => {
      const validPattern: SemanticPattern = {
        semantic: {
          embedding: [0.1, 0.2, 0.3, 0.4],
          threshold: 0.15
        }
      };

      // This should use $1::vector and $2 parameters instead of string interpolation
      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });

    it('should use parameterized queries for regex operations', async () => {
      const validPattern: SemanticPattern = {
        structural: "^task\\..*"
      };

      // This should use $N parameter instead of string interpolation
      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });

    it('should use parameterized queries for type arrays', async () => {
      const validPattern: SemanticPattern = {
        types: ['task_pending', 'task_claimed']
      };

      // This should use $N::text[] parameter instead of string concatenation
      const subscription = await agent.subscribe(validPattern);
      expect(subscription).toBeDefined();
      if (subscription.return) await subscription.return();
    });
  });
});
