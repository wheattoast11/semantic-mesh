/**
 * Tests for LMStudio Orchestrator skill
 */

import { describe, it, expect, beforeAll } from '@jest/globals';
import { SkillLoader, SkillParser, SkillValidator } from '../../src/skills/index.js';
import { readFile } from 'fs/promises';
import { join } from 'path';
import * as yaml from 'yaml';

describe('LMStudio Orchestrator Skill', () => {
  const skillPath = join(process.cwd(), 'skills/community/lmstudio-orchestrator.skill.yaml');
  let skillContent: string;
  let skillManifest: any;

  beforeAll(async () => {
    skillContent = await readFile(skillPath, 'utf-8');
    skillManifest = yaml.parse(skillContent);
  });

  describe('Skill Format Validation', () => {
    it('should have required fields', () => {
      expect(skillManifest).toHaveProperty('id');
      expect(skillManifest).toHaveProperty('name');
      expect(skillManifest).toHaveProperty('version');
      expect(skillManifest).toHaveProperty('description');
      expect(skillManifest).toHaveProperty('capabilities');
      expect(skillManifest).toHaveProperty('prompts');
    });

    it('should have valid id', () => {
      expect(skillManifest.id).toBe('lmstudio-orchestrator');
      expect(skillManifest.id).toMatch(/^[a-z0-9-]+$/);
    });

    it('should have valid version (semver)', () => {
      expect(skillManifest.version).toMatch(/^\d+\.\d+\.\d+/);
    });

    it('should have non-empty capabilities array', () => {
      expect(Array.isArray(skillManifest.capabilities)).toBe(true);
      expect(skillManifest.capabilities.length).toBeGreaterThan(0);
    });

    it('should have non-empty prompts array', () => {
      expect(Array.isArray(skillManifest.prompts)).toBe(true);
      expect(skillManifest.prompts.length).toBeGreaterThan(0);
    });

    it('should have valid prompts structure', () => {
      for (const prompt of skillManifest.prompts) {
        expect(prompt).toHaveProperty('id');
        expect(prompt).toHaveProperty('template');
        expect(typeof prompt.id).toBe('string');
        expect(typeof prompt.template).toBe('string');
        expect(prompt.template.length).toBeGreaterThan(0);
      }
    });

    it('should pass SkillValidator validation', () => {
      const validator = new SkillValidator();
      const result = validator.validate(skillManifest);

      if (!result.valid) {
        console.error('Validation errors:', result.errors);
      }

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('Skill Capabilities', () => {
    it('should include multi-agent orchestration capability', () => {
      expect(skillManifest.capabilities).toContain('multi_agent_orchestration');
    });

    it('should include constraint validation capability', () => {
      expect(skillManifest.capabilities).toContain('constraint_validation');
    });

    it('should include semantic navigation capability', () => {
      expect(skillManifest.capabilities).toContain('semantic_navigation');
    });

    it('should include resource optimization capability', () => {
      expect(skillManifest.capabilities).toContain('resource_optimization');
    });
  });

  describe('Skill Prompts', () => {
    it('should have discover_and_compose prompt', () => {
      const prompt = skillManifest.prompts.find((p: any) => p.id === 'discover_and_compose');
      expect(prompt).toBeDefined();
      expect(prompt.template).toContain('Phase 1: Discovery');
      expect(prompt.template).toContain('Phase 2: Constraint-Based Composition');
      expect(prompt.template).toContain('Phase 3: Execution Strategy Selection');
    });

    it('should have agent_role_prompt', () => {
      const prompt = skillManifest.prompts.find((p: any) => p.id === 'agent_role_prompt');
      expect(prompt).toBeDefined();
      expect(prompt.variables).toContain('role');
      expect(prompt.variables).toContain('task');
    });

    it('should have consensus_synthesis prompt', () => {
      const prompt = skillManifest.prompts.find((p: any) => p.id === 'consensus_synthesis');
      expect(prompt).toBeDefined();
      expect(prompt.variables).toContain('agent_responses');
      expect(prompt.variables).toContain('threshold');
    });

    it('should have resource_optimization prompt', () => {
      const prompt = skillManifest.prompts.find((p: any) => p.id === 'resource_optimization');
      expect(prompt).toBeDefined();
      expect(prompt.variables).toContain('available_models');
      expect(prompt.variables).toContain('tasks');
    });

    it('should have semantic_navigation prompt', () => {
      const prompt = skillManifest.prompts.find((p: any) => p.id === 'semantic_navigation');
      expect(prompt).toBeDefined();
      expect(prompt.variables).toContain('start_concept');
      expect(prompt.variables).toContain('target_outcome');
    });
  });

  describe('Skill Configuration', () => {
    it('should have agent roles configuration', () => {
      expect(skillManifest.config).toHaveProperty('agent_roles');
      const roles = skillManifest.config.agent_roles;

      expect(roles).toHaveProperty('researcher');
      expect(roles).toHaveProperty('analyst');
      expect(roles).toHaveProperty('critic');
      expect(roles).toHaveProperty('synthesizer');
      expect(roles).toHaveProperty('architect');
      expect(roles).toHaveProperty('coder');
    });

    it('should have valid temperature ranges for roles', () => {
      const roles = skillManifest.config.agent_roles;

      for (const [roleName, roleConfig] of Object.entries(roles) as [string, any][]) {
        expect(roleConfig).toHaveProperty('temperature');
        expect(Array.isArray(roleConfig.temperature)).toBe(true);
        expect(roleConfig.temperature.length).toBe(2);

        const [min, max] = roleConfig.temperature;
        expect(min).toBeGreaterThanOrEqual(0.0);
        expect(min).toBeLessThanOrEqual(1.0);
        expect(max).toBeGreaterThanOrEqual(min);
        expect(max).toBeLessThanOrEqual(1.0);
      }
    });

    it('should have execution strategies configuration', () => {
      expect(skillManifest.config).toHaveProperty('strategies');
      const strategies = skillManifest.config.strategies;

      expect(strategies).toHaveProperty('parallel');
      expect(strategies).toHaveProperty('sequential');
      expect(strategies).toHaveProperty('consensus');
      expect(strategies).toHaveProperty('hierarchical');
      expect(strategies).toHaveProperty('semantic');
      expect(strategies).toHaveProperty('thermodynamic');
      expect(strategies).toHaveProperty('combinatorial');
    });

    it('should have valid agent count constraints for strategies', () => {
      const strategies = skillManifest.config.strategies;

      for (const [strategyName, strategyConfig] of Object.entries(strategies) as [string, any][]) {
        expect(strategyConfig).toHaveProperty('min_agents');
        expect(strategyConfig).toHaveProperty('max_agents');
        expect(strategyConfig).toHaveProperty('timeout');

        expect(strategyConfig.min_agents).toBeGreaterThan(0);
        expect(strategyConfig.max_agents).toBeGreaterThanOrEqual(strategyConfig.min_agents);
        expect(strategyConfig.timeout).toBeGreaterThan(0);
      }
    });

    it('should have global constraints', () => {
      expect(skillManifest.config).toHaveProperty('constraints');
      const constraints = skillManifest.config.constraints;

      expect(constraints).toHaveProperty('temperature');
      expect(constraints.temperature.min).toBe(0.0);
      expect(constraints.temperature.max).toBe(1.0);

      expect(constraints).toHaveProperty('agents');
      expect(constraints.agents.min).toBeGreaterThan(0);
      expect(constraints.agents.max).toBeGreaterThan(constraints.agents.min);
    });
  });

  describe('Skill Metadata', () => {
    it('should have metadata tags', () => {
      expect(skillManifest.metadata).toHaveProperty('tags');
      expect(Array.isArray(skillManifest.metadata.tags)).toBe(true);
      expect(skillManifest.metadata.tags).toContain('multi-agent');
      expect(skillManifest.metadata.tags).toContain('orchestration');
      expect(skillManifest.metadata.tags).toContain('lmstudio');
    });

    it('should have source files listed', () => {
      expect(skillManifest.metadata).toHaveProperty('source_files');
      expect(Array.isArray(skillManifest.metadata.source_files)).toBe(true);
      expect(skillManifest.metadata.source_files.length).toBeGreaterThan(0);
    });

    it('should have dependencies documented', () => {
      expect(skillManifest.metadata).toHaveProperty('dependencies');
      expect(Array.isArray(skillManifest.metadata.dependencies)).toBe(true);
    });

    it('should have best practices', () => {
      expect(skillManifest.metadata).toHaveProperty('best_practices');
      expect(Array.isArray(skillManifest.metadata.best_practices)).toBe(true);
    });

    it('should have troubleshooting guide', () => {
      expect(skillManifest.metadata).toHaveProperty('troubleshooting');
      expect(typeof skillManifest.metadata.troubleshooting).toBe('object');
    });
  });

  describe('Skill Examples', () => {
    it('should have examples', () => {
      expect(skillManifest).toHaveProperty('examples');
      expect(Array.isArray(skillManifest.examples)).toBe(true);
      expect(skillManifest.examples.length).toBeGreaterThan(0);
    });

    it('should have valid example structure', () => {
      for (const example of skillManifest.examples) {
        expect(example).toHaveProperty('name');
        expect(example).toHaveProperty('input');
        expect(example).toHaveProperty('description');
        expect(typeof example.name).toBe('string');
        expect(typeof example.input).toBe('object');
        expect(typeof example.description).toBe('string');
      }
    });

    it('should have research task example', () => {
      const example = skillManifest.examples.find((e: any) =>
        e.name.includes('Research') || e.name.includes('Consensus')
      );
      expect(example).toBeDefined();
      expect(example.input).toHaveProperty('task');
      expect(example.input).toHaveProperty('strategy');
    });

    it('should have code architecture example', () => {
      const example = skillManifest.examples.find((e: any) =>
        e.name.includes('Code') || e.name.includes('Architecture')
      );
      expect(example).toBeDefined();
      expect(example.input.strategy).toBe('hierarchical');
    });
  });

  describe('Skill API Configuration', () => {
    it('should have api_endpoints in config', () => {
      expect(skillManifest.config).toHaveProperty('api_endpoints');
      expect(skillManifest.config.api_endpoints).toBeDefined();
    });

    it('should have discovery endpoint', () => {
      const endpoints = skillManifest.config.api_endpoints;
      expect(endpoints.discovery).toBeDefined();
      expect(endpoints.discovery).toContain('localhost:1234');
      expect(endpoints.discovery).toContain('models');
    });

    it('should have chat endpoint', () => {
      const endpoints = skillManifest.config.api_endpoints;
      expect(endpoints.chat).toBeDefined();
      expect(endpoints.chat).toContain('chat/completions');
    });

    it('should have default_endpoint configured', () => {
      expect(skillManifest.config.default_endpoint).toBeDefined();
      expect(skillManifest.config.default_endpoint).toBe('http://localhost:1234/v1');
    });
  });

  describe('Skill Loading', () => {
    it('should be loadable by SkillParser', async () => {
      const parser = new SkillParser();
      const parsed = await parser.parseFile(skillPath, { format: 'yaml' });

      expect(parsed).toBeDefined();
      expect(parsed.id).toBe('lmstudio-orchestrator');
      expect(parsed.name).toBe('LMStudio Orchestrator');
      expect(parsed.capabilities).toContain('multi_agent_orchestration');
    });
  });
});
