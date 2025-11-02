/**
 * Template Engine Tests
 *
 * Comprehensive tests for prompt template engine with validation, conditionals, and loops.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { TemplateEngine } from '../src/prompts/engine.js';
import { TemplateRegistry } from '../src/prompts/registry.js';
import { PromptEngine } from '../src/prompts/index.js';
import { Template, TemplateError } from '../src/prompts/types.js';
import { mkdir, writeFile, rm } from 'fs/promises';
import { join } from 'path';

describe('TemplateEngine', () => {
  describe('Variable interpolation', () => {
    it('should replace simple variables', () => {
      const template = 'Hello {{name}}!';
      const context = { name: 'World' };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Hello World!');
    });

    it('should replace multiple variables', () => {
      const template = '{{greeting}} {{name}}! You are {{age}} years old.';
      const context = { greeting: 'Hello', name: 'Alice', age: 30 };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Hello Alice! You are 30 years old.');
    });

    it('should handle nested object properties', () => {
      const template = 'Agent {{agent.id}} has {{agent.tasks}} tasks';
      const context = { agent: { id: 'agent-123', tasks: 5 } };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Agent agent-123 has 5 tasks');
    });

    it('should handle deep nesting', () => {
      const template = '{{user.profile.contact.email}}';
      const context = {
        user: {
          profile: {
            contact: {
              email: 'test@example.com',
            },
          },
        },
      };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('test@example.com');
    });

    it('should stringify objects', () => {
      const template = 'Config: {{config}}';
      const context = { config: { foo: 'bar', num: 42 } };
      const result = TemplateEngine.render(template, context);
      expect(result).toContain('"foo": "bar"');
      expect(result).toContain('"num": 42');
    });

    it('should return empty string for missing variables by default', () => {
      const template = 'Value: {{missing}}';
      const context = {};
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Value: ');
    });

    it('should throw on missing variables when throwOnMissing enabled', () => {
      const template = 'Value: {{missing}}';
      const context = {};
      expect(() => {
        TemplateEngine.render(template, context, { throwOnMissing: true });
      }).toThrow('Missing variable: missing');
    });
  });

  describe('Conditionals', () => {
    it('should render if block when condition is true', () => {
      const template = '{{#if active}}Active{{/if}}';
      const context = { active: true };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Active');
    });

    it('should not render if block when condition is false', () => {
      const template = '{{#if active}}Active{{/if}}';
      const context = { active: false };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('');
    });

    it('should render else block when condition is false', () => {
      const template = '{{#if active}}Active{{#else}}Inactive{{/if}}';
      const context = { active: false };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Inactive');
    });

    it('should treat empty string as falsy', () => {
      const template = '{{#if value}}Has value{{#else}}No value{{/if}}';
      const context = { value: '' };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('No value');
    });

    it('should treat empty array as falsy', () => {
      const template = '{{#if items}}Has items{{#else}}No items{{/if}}';
      const context = { items: [] };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('No items');
    });

    it('should treat non-empty array as truthy', () => {
      const template = '{{#if items}}Has items{{/if}}';
      const context = { items: [1, 2, 3] };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Has items');
    });

    it('should handle nested conditionals', () => {
      const template = '{{#if user}}{{#if user.active}}Active User{{/if}}{{/if}}';
      const context = { user: { active: true } };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Active User');
    });
  });

  describe('Unless conditionals', () => {
    it('should render unless block when condition is false', () => {
      const template = '{{#unless active}}Inactive{{/unless}}';
      const context = { active: false };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Inactive');
    });

    it('should not render unless block when condition is true', () => {
      const template = '{{#unless active}}Inactive{{/unless}}';
      const context = { active: true };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('');
    });
  });

  describe('Each loops', () => {
    it('should iterate over array', () => {
      const template = '{{#each items}}{{this}} {{/each}}';
      const context = { items: ['a', 'b', 'c'] };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('a b c ');
    });

    it('should access array item properties', () => {
      const template = '{{#each users}}{{this.name}} {{/each}}';
      const context = { users: [{ name: 'Alice' }, { name: 'Bob' }] };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Alice Bob ');
    });

    it('should provide @index', () => {
      const template = '{{#each items}}{{@index}}: {{this}} {{/each}}';
      const context = { items: ['a', 'b', 'c'] };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('0: a 1: b 2: c ');
    });

    it('should provide @first and @last', () => {
      const template = '{{#each items}}{{#if @first}}First: {{/if}}{{this}}{{#if @last}} (Last){{/if}} {{/each}}';
      const context = { items: ['a', 'b', 'c'] };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('First: a b c (Last) ');
    });

    it('should handle empty array', () => {
      const template = '{{#each items}}{{this}}{{/each}}Empty';
      const context = { items: [] };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Empty');
    });

    it('should handle nested loops', () => {
      const template = '{{#each groups}}{{#each this.items}}{{this}} {{/each}}{{/each}}';
      const context = {
        groups: [{ items: ['a', 'b'] }, { items: ['c', 'd'] }],
      };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('a b c d ');
    });
  });

  describe('Complex templates', () => {
    it('should handle combination of conditionals and loops', () => {
      const template = `{{#if users}}
Users:
{{#each users}}
- {{this.name}}{{#if this.admin}} (Admin){{/if}}
{{/each}}
{{#else}}
No users
{{/if}}`;
      const context = {
        users: [
          { name: 'Alice', admin: true },
          { name: 'Bob', admin: false },
        ],
      };
      const result = TemplateEngine.render(template, context);
      expect(result).toContain('Alice (Admin)');
      expect(result).toContain('Bob');
      expect(result).not.toContain('Bob (Admin)');
    });

    it('should handle real-world agent template', () => {
      const template = `You are agent {{agent_id}} in a semantic coordination mesh.
Current time: {{timestamp}}
Your capabilities: {{capabilities_description}}

System state:
- Unclaimed tasks: {{system_state.unclaimed_tasks}}
- In progress: {{system_state.in_progress_tasks}}
- Completed: {{system_state.completed_tasks}}
- Active agents: {{system_state.active_agents}}`;

      const context = {
        agent_id: 'agent-123',
        timestamp: '2025-01-15T10:00:00Z',
        capabilities_description: 'code_review, refactoring',
        system_state: {
          unclaimed_tasks: 5,
          in_progress_tasks: 3,
          completed_tasks: 42,
          active_agents: 7,
        },
      };

      const result = TemplateEngine.render(template, context);
      expect(result).toContain('agent-123');
      expect(result).toContain('2025-01-15T10:00:00Z');
      expect(result).toContain('Unclaimed tasks: 5');
      expect(result).toContain('Active agents: 7');
    });
  });

  describe('Variable extraction', () => {
    it('should extract simple variables', () => {
      const template = 'Hello {{name}}!';
      const vars = TemplateEngine.extractVariables(template);
      expect(vars).toContain('name');
    });

    it('should extract nested variables', () => {
      const template = '{{user.name}} - {{user.email}}';
      const vars = TemplateEngine.extractVariables(template);
      expect(vars).toContain('user');
    });

    it('should extract variables from conditionals', () => {
      const template = '{{#if active}}Active{{/if}}';
      const vars = TemplateEngine.extractVariables(template);
      expect(vars).toContain('active');
    });

    it('should extract variables from loops', () => {
      const template = '{{#each items}}{{this}}{{/each}}';
      const vars = TemplateEngine.extractVariables(template);
      expect(vars).toContain('items');
    });

    it('should not include special variables', () => {
      const template = '{{#each items}}{{@index}}: {{this}}{{/each}}';
      const vars = TemplateEngine.extractVariables(template);
      expect(vars).not.toContain('@index');
      expect(vars).not.toContain('this');
    });
  });

  describe('HTML escaping', () => {
    it('should escape HTML when enabled', () => {
      const template = 'Value: {{html}}';
      const context = { html: '<script>alert("xss")</script>' };
      const result = TemplateEngine.render(template, context, {
        escapeHtml: true,
      });
      expect(result).toContain('&lt;script&gt;');
      expect(result).not.toContain('<script>');
    });

    it('should not escape HTML by default', () => {
      const template = 'Value: {{html}}';
      const context = { html: '<b>bold</b>' };
      const result = TemplateEngine.render(template, context);
      expect(result).toBe('Value: <b>bold</b>');
    });
  });
});

describe('Template class', () => {
  describe('Validation', () => {
    it('should validate required variables', () => {
      const template = new Template(
        'test',
        'Hello {{name}}',
        {
          name: 'test',
          path: '/test',
          schema: {
            name: { type: 'string', required: true },
          },
        }
      );

      const result = template.validate({ name: 'World' });
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should fail validation when required variable missing', () => {
      const template = new Template(
        'test',
        'Hello {{name}}',
        {
          name: 'test',
          path: '/test',
          schema: {
            name: { type: 'string', required: true },
          },
        }
      );

      const result = template.validate({});
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Missing required variable: name');
    });

    it('should validate types', () => {
      const template = new Template(
        'test',
        'Count: {{count}}',
        {
          name: 'test',
          path: '/test',
          schema: {
            count: { type: 'number', required: true },
          },
        }
      );

      const result = template.validate({ count: 'not a number' });
      expect(result.valid).toBe(false);
      expect(result.errors[0]).toContain('Type mismatch');
    });

    it('should warn about unknown variables', () => {
      const template = new Template(
        'test',
        'Hello {{name}}',
        {
          name: 'test',
          path: '/test',
          schema: {
            name: { type: 'string', required: true },
          },
        }
      );

      const result = template.validate({ name: 'World', extra: 'value' });
      expect(result.valid).toBe(true);
      expect(result.warnings).toContain('Unknown variable: extra');
    });
  });

  describe('Variable introspection', () => {
    it('should return required variables', () => {
      const template = new Template(
        'test',
        'Template',
        {
          name: 'test',
          path: '/test',
          schema: {
            required1: { type: 'string', required: true },
            required2: { type: 'number', required: true },
            optional: { type: 'string', required: false },
          },
        }
      );

      const required = template.getRequiredVariables();
      expect(required).toContain('required1');
      expect(required).toContain('required2');
      expect(required).not.toContain('optional');
    });

    it('should return all variables', () => {
      const template = new Template(
        'test',
        'Template',
        {
          name: 'test',
          path: '/test',
          schema: {
            var1: { type: 'string' },
            var2: { type: 'number' },
          },
        }
      );

      const all = template.getAllVariables();
      expect(all).toContain('var1');
      expect(all).toContain('var2');
    });
  });
});

describe('TemplateRegistry', () => {
  const testDir = '/tmp/claude/test-templates';

  beforeAll(async () => {
    // Create test template directory
    await mkdir(testDir, { recursive: true });
    await mkdir(join(testDir, 'system'), { recursive: true });

    // Create test templates
    await writeFile(
      join(testDir, 'simple.txt'),
      'Hello {{name}}!'
    );

    await writeFile(
      join(testDir, 'system', 'agent.txt'),
      'Agent {{id}} - {{status}}'
    );

    // Template with frontmatter
    const withFrontmatter = `---
description: Test template with metadata
schema:
  name:
    type: string
    required: true
---
Hello {{name}}!`;
    await writeFile(join(testDir, 'with-meta.txt'), withFrontmatter);
  });

  afterAll(async () => {
    // Clean up
    await rm(testDir, { recursive: true, force: true });
  });

  it('should load templates from directory', async () => {
    const registry = new TemplateRegistry({ templateDir: testDir });
    await registry.loadTemplates();

    expect(registry.has('simple')).toBe(true);
    expect(registry.has('system/agent')).toBe(true);
  });

  it('should render loaded template', async () => {
    const registry = new TemplateRegistry({ templateDir: testDir });
    await registry.loadTemplates();

    const result = registry.render('simple', { name: 'World' });
    expect(result).toBe('Hello World!');
  });

  it('should load nested templates', async () => {
    const registry = new TemplateRegistry({ templateDir: testDir });
    await registry.loadTemplates();

    const result = registry.render('system/agent', {
      id: 'agent-123',
      status: 'active',
    });
    expect(result).toBe('Agent agent-123 - active');
  });

  it('should parse frontmatter metadata', async () => {
    const registry = new TemplateRegistry({ templateDir: testDir });
    await registry.loadTemplates();

    const metadata = registry.getMetadata('with-meta');
    expect(metadata?.description).toBe('Test template with metadata');
    expect(metadata?.schema?.name?.type).toBe('string');
    expect(metadata?.schema?.name?.required).toBe(true);
  });

  it('should throw on missing template', async () => {
    const registry = new TemplateRegistry({ templateDir: testDir });
    await registry.loadTemplates();

    expect(() => {
      registry.render('nonexistent', {});
    }).toThrow(TemplateError);
  });

  it('should list all templates', async () => {
    const registry = new TemplateRegistry({ templateDir: testDir });
    await registry.loadTemplates();

    const templates = registry.listTemplates();
    expect(templates).toContain('simple');
    expect(templates).toContain('system/agent');
    expect(templates).toContain('with-meta');
  });

  it('should reload templates', async () => {
    const registry = new TemplateRegistry({ templateDir: testDir });
    await registry.loadTemplates();

    // Add new template
    await writeFile(join(testDir, 'new.txt'), 'New template');

    await registry.reload();

    expect(registry.has('new')).toBe(true);
  });
});

describe('PromptEngine', () => {
  const testDir = '/tmp/claude/test-prompts';

  beforeAll(async () => {
    await mkdir(testDir, { recursive: true });
    await writeFile(
      join(testDir, 'greeting.txt'),
      'Hello {{name}}!'
    );
  });

  afterAll(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it('should provide high-level API', async () => {
    const engine = new PromptEngine(testDir);
    await engine.loadTemplates();

    expect(engine.hasTemplate('greeting')).toBe(true);
  });

  it('should render templates', async () => {
    const engine = new PromptEngine(testDir);
    await engine.loadTemplates();

    const result = engine.render('greeting', { name: 'World' });
    expect(result).toBe('Hello World!');
  });

  it('should list templates', async () => {
    const engine = new PromptEngine(testDir);
    await engine.loadTemplates();

    const templates = engine.listTemplates();
    expect(templates).toContain('greeting');
  });

  it('should get metadata', async () => {
    const engine = new PromptEngine(testDir);
    await engine.loadTemplates();

    const metadata = engine.getMetadata('greeting');
    expect(metadata).toBeDefined();
    expect(metadata?.name).toBe('greeting');
  });
});
