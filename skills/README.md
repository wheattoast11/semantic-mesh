# Semantic Mesh Skills

Skills are reusable capabilities that agents can acquire to perform specialized tasks. They encapsulate prompts, tools, configuration, and domain knowledge into composable units.

## Directory Structure

```
skills/
├── README.md              # This file
├── registry.json          # Skill registry for discovery
├── examples/              # Example skills demonstrating patterns
│   ├── code-reviewer.skill.yaml
│   ├── documentation-writer.skill.json
│   └── data-analyst.skill.yaml
└── community/             # Community-contributed skills
    └── lmstudio-orchestrator.skill.yaml
```

## Skill Format

Skills are defined in YAML or JSON with the following structure:

```yaml
id: skill-identifier
name: Human Readable Name
version: 1.0.0
author: Author Name
description: |
  Multi-line description of what this skill does
  and when to use it.

capabilities:
  - capability_1
  - capability_2

prompts:
  - id: prompt_identifier
    template: |
      Prompt template with {{variables}}
    variables:
      - var1
      - var2

tools:
  - name: tool_name
    type: mcp|api|custom
    endpoint: optional_endpoint

config:
  key: value

examples:
  - name: Example Name
    input: {...}
    description: What this example demonstrates

metadata:
  tags: [tag1, tag2]
  dependencies: [...]
```

## Skill Registry

The `registry.json` file provides a searchable index of all skills:

```json
{
  "skills": [
    {
      "id": "skill-id",
      "name": "Skill Name",
      "version": "1.0.0",
      "path": "community/skill-name.skill.yaml",
      "capabilities": ["cap1", "cap2"],
      "tags": ["tag1", "tag2"]
    }
  ],
  "updated_at": "2025-11-01T09:30:00Z"
}
```

## Using Skills

### In Agent Capabilities

```typescript
import { Agent } from '@terminals-tech/semantic-mesh';

const agent = new Agent(mesh, {
  id: 'skilled-agent',
  capabilities: 'code-review, security-audit',
  skills: ['code-review-expert'] // Reference skill by ID
});

await agent.register();
```

### Loading Skills Dynamically

```typescript
import { SkillLoader } from '@terminals-tech/semantic-mesh/skills';

const loader = new SkillLoader('./skills');
const skill = await loader.load('lmstudio-orchestrator');

// Use skill prompts
const prompt = skill.renderPrompt('discover_and_compose', {
  task: 'Analyze quantum computing approaches',
  max_agents: 5
});

// Access skill config
const roles = skill.config.agent_roles;
```

## Example Skills

### Code Review Expert

Expert code reviewer with security and performance focus. Demonstrates:
- Multiple prompts for different review types
- Integration with MCP tools (TreeSitter)
- Configurable severity levels
- Language-specific patterns

**Path**: `examples/code-reviewer.skill.yaml`

### LMStudio Orchestrator

Multi-agent orchestration for local LLMs. Demonstrates:
- Complex constraint-based composition
- Multiple execution strategies
- Resource optimization
- Semantic navigation
- Comprehensive prompt templates

**Path**: `community/lmstudio-orchestrator.skill.yaml`

**Key Features**:
- **Discovery-First**: Always introspects available models before composition
- **Constraint Validation**: Invalid configurations are prevented, not detected
- **Multiple Strategies**: Parallel, sequential, consensus, hierarchical, semantic, thermodynamic
- **Agent Roles**: Researcher, analyst, critic, synthesizer, architect, coder
- **Resource-Aware**: Optimizes VRAM and parallelism

**Use Cases**:
1. **Research Tasks**: Multi-perspective exploration with consensus
2. **Code Architecture**: Hierarchical design with specialist review
3. **Solution Discovery**: Semantic navigation through problem space
4. **Resource Optimization**: Balanced allocation across model sizes

**Example**:
```typescript
import { SkillLoader } from '@terminals-tech/semantic-mesh/skills';

const loader = new SkillLoader('./skills');
const orchestrator = await loader.load('lmstudio-orchestrator');

// Generate discovery and composition prompt
const prompt = orchestrator.renderPrompt('discover_and_compose', {
  task: 'Design distributed cache with Redis',
  max_agents: 5,
  strategy: 'hierarchical',
  endpoint: 'http://localhost:1234/v1'
});

// Use with agent
const result = await agent.execute(prompt);
```

## Creating Skills

### 1. Start with Template

```yaml
id: my-skill
name: My Skill
version: 1.0.0
author: Your Name
description: What this skill does

capabilities:
  - what_it_can_do

prompts:
  - id: main_prompt
    template: |
      Your prompt template here
    variables: []

config: {}

examples: []

metadata:
  tags: []
```

### 2. Define Capabilities

List what the skill enables agents to do:

```yaml
capabilities:
  - code_review
  - security_audit
  - performance_analysis
```

### 3. Create Prompts

Use Handlebars syntax for templating:

```yaml
prompts:
  - id: review_code
    template: |
      Review this {{language}} code:

      ```{{language}}
      {{code}}
      ```

      {{#if focus}}
      Focus on: {{focus}}
      {{/if}}

      {{#each checks}}
      - Check for {{this}}
      {{/each}}
    variables:
      - language
      - code
      - focus
      - checks
```

### 4. Add Configuration

Provide defaults and constraints:

```yaml
config:
  max_code_length: 50000
  supported_languages:
    - typescript
    - python
    - rust
  severity_levels:
    - critical
    - high
    - medium
    - low
```

### 5. Include Examples

Show how to use the skill:

```yaml
examples:
  - name: Security Audit
    input:
      language: typescript
      code: "const query = `SELECT * FROM users WHERE id = ${userId}`"
      focus: security
    description: |
      Identifies SQL injection vulnerability in string interpolation
```

### 6. Register Skill

Add to `registry.json`:

```json
{
  "skills": [
    {
      "id": "my-skill",
      "name": "My Skill",
      "version": "1.0.0",
      "path": "community/my-skill.skill.yaml",
      "capabilities": ["what_it_can_do"],
      "tags": ["relevant", "tags"]
    }
  ]
}
```

## Best Practices

### Prompt Design

1. **Clear Context**: Provide role, task, and expectations
2. **Structured Output**: Use format specifications (JSON, markdown)
3. **Examples**: Include few-shot examples when helpful
4. **Constraints**: Specify limits and validation rules

### Configuration

1. **Sensible Defaults**: Work out-of-box for common cases
2. **Override Points**: Allow customization where needed
3. **Validation**: Document constraints and requirements
4. **Documentation**: Explain what each config option does

### Tools Integration

1. **MCP First**: Prefer Model Context Protocol tools when available
2. **API Endpoints**: Document authentication and rate limits
3. **Error Handling**: Specify expected errors and fallbacks
4. **Examples**: Show complete tool usage patterns

### Metadata

1. **Tags**: Use consistent, searchable tags
2. **Dependencies**: Document external requirements
3. **Version**: Follow semantic versioning
4. **Source**: Link to reference implementations

## Skill Composition

Skills can reference other skills for composition:

```yaml
id: full-stack-reviewer
name: Full Stack Code Reviewer
version: 1.0.0

dependencies:
  skills:
    - code-review-expert
    - security-audit-expert
    - performance-analyzer

prompts:
  - id: comprehensive_review
    template: |
      Perform comprehensive review combining:
      1. Code quality review (code-review-expert)
      2. Security audit (security-audit-expert)
      3. Performance analysis (performance-analyzer)

      {{code}}
```

## Contributing Skills

To contribute a skill:

1. Create skill file in `community/`
2. Add entry to `registry.json`
3. Include examples and documentation
4. Test with semantic-mesh agents
5. Submit PR with skill description

## Skill Discovery

Skills are discoverable via:

1. **Registry Search**: Query `registry.json` by capabilities/tags
2. **File System**: Glob patterns on skill files
3. **Agent Introspection**: Agents report their loaded skills

```typescript
// Find skills by capability
const skills = registry.findByCapability('code_review');

// Find skills by tag
const mlSkills = registry.findByTag('machine-learning');

// List all skills
const all = registry.listAll();
```

## Integration with Semantic Mesh

Skills enhance the semantic mesh by:

1. **Semantic Addressing**: Skills add to agent capability embeddings
2. **Task Matching**: Tasks find agents with required skill capabilities
3. **Context Building**: Skill prompts provide relevant historical context
4. **Knowledge Reuse**: Skills encapsulate learned patterns

```typescript
// Agent with skills gets enhanced embedding
const agent = new Agent(mesh, {
  capabilities: 'code review with security focus',
  skills: ['code-review-expert'] // Embedding includes skill capabilities
});

// Task matches to skilled agents
await mesh.emit({
  type: 'task_pending',
  payload: {
    task: 'Review authentication code for vulnerabilities',
    required_capabilities: ['security_audit'] // Matches skilled agents
  }
});
```

## Future Enhancements

- [ ] Skill versioning and dependency resolution
- [ ] Skill marketplace and discovery service
- [ ] Automatic skill generation from examples
- [ ] Skill composition and inheritance
- [ ] Performance metrics and A/B testing
- [ ] Community ratings and reviews
