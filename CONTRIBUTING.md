# Contributing to Semantic Mesh

Thank you for your interest in contributing to Semantic Mesh! This document provides guidelines for contributing to the project.

## Code of Conduct

This project adheres to a Code of Conduct that all contributors are expected to follow. Please read [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before contributing.

## Getting Started

### Prerequisites

- Node.js >= 18.0.0
- npm or yarn
- Git

### Development Setup

1. **Fork and clone the repository**

```bash
git clone https://github.com/YOUR_USERNAME/semantic-mesh.git
cd semantic-mesh
```

2. **Install dependencies**

```bash
npm install
```

3. **Build the project**

```bash
npm run build
```

4. **Run tests**

```bash
npm test
```

## Development Workflow

### Branch Strategy

- `main` - Production-ready code
- `develop` - Development branch
- `feature/*` - Feature branches
- `fix/*` - Bug fix branches
- `docs/*` - Documentation updates

### Making Changes

1. **Create a branch from `develop`**

```bash
git checkout develop
git pull origin develop
git checkout -b feature/your-feature-name
```

2. **Make your changes**

- Write clean, readable code
- Follow existing code style and conventions
- Add tests for new functionality
- Update documentation as needed

3. **Run the test suite**

```bash
npm test
npm run build
```

4. **Commit your changes**

Follow conventional commit format:

```
feat: add new feature
fix: resolve bug in agent registration
docs: update README with new examples
test: add tests for embeddings
refactor: improve query performance
```

5. **Push and create a pull request**

```bash
git push origin feature/your-feature-name
```

Then create a PR on GitHub targeting the `develop` branch.

## Code Style

### TypeScript

- Use TypeScript for all source code
- Enable strict mode
- Provide type annotations for public APIs
- Use JSDoc comments for documentation

### Formatting

- 2 spaces for indentation
- Semicolons required
- Single quotes for strings
- Trailing commas in multiline objects/arrays

### Naming Conventions

- **Classes**: PascalCase (e.g., `Mesh`, `Agent`)
- **Functions/Methods**: camelCase (e.g., `emit`, `buildContext`)
- **Constants**: UPPER_SNAKE_CASE (e.g., `DEFAULT_CONFIG`)
- **Interfaces/Types**: PascalCase (e.g., `MeshConfig`, `TaskEvent`)

## Testing

### Writing Tests

- Place tests in `tests/` directory
- Use descriptive test names
- Follow AAA pattern (Arrange, Act, Assert)
- Mock external dependencies

Example:

```typescript
describe('Agent', () => {
  it('should register with embedded capabilities', async () => {
    // Arrange
    const mesh = await createTestMesh();
    const agent = new Agent(mesh);

    // Act
    await agent.register({
      capabilities: 'data analysis, visualization',
      model: 'test-model'
    });

    // Assert
    expect(agent.id).toBeDefined();
  });
});
```

### Running Tests

```bash
# Run all tests
npm test

# Run specific test file
npm test -- tests/agent.test.ts

# Run with coverage
npm test -- --coverage
```

## Documentation

### Code Documentation

- Add JSDoc comments to all public APIs
- Include parameter descriptions and return types
- Provide usage examples for complex functions

Example:

```typescript
/**
 * Emit a task event into the semantic mesh
 *
 * @param type - Event type (e.g., 'task_pending')
 * @param data - Event payload
 * @param metadata - Optional metadata (tags, priority, etc.)
 * @returns Promise<string> - Event ID
 *
 * @example
 * ```typescript
 * const taskId = await mesh.emit('task_pending', {
 *   description: 'Analyze sales data',
 *   requirements: ['data_analysis', 'visualization']
 * });
 * ```
 */
```

### README Updates

- Update README.md if adding new features
- Add examples for new functionality
- Keep the table of contents up to date

## Pull Request Process

### PR Checklist

Before submitting a PR, ensure:

- [ ] Code builds without errors (`npm run build`)
- [ ] All tests pass (`npm test`)
- [ ] New features have tests
- [ ] Documentation is updated
- [ ] Commit messages follow conventional format
- [ ] Branch is up to date with `develop`
- [ ] No merge conflicts

### PR Description

Provide a clear description including:

1. **What** - Summary of changes
2. **Why** - Motivation and context
3. **How** - Implementation approach
4. **Testing** - How you tested the changes
5. **Screenshots** - If applicable (UI changes)

### Review Process

1. Automated CI checks must pass
2. At least one maintainer approval required
3. All review comments must be addressed
4. No unresolved conversations

## Reporting Issues

### Bug Reports

Include:

- Semantic Mesh version
- Node.js version
- Operating system
- Steps to reproduce
- Expected vs actual behavior
- Error messages/stack traces

### Feature Requests

Include:

- Use case description
- Proposed solution
- Alternatives considered
- Impact on existing functionality

## Community

### Getting Help

- GitHub Discussions - For questions and discussions
- GitHub Issues - For bugs and feature requests
- Documentation - Check docs/ folder

### Recognition

Contributors will be recognized in:

- CHANGELOG.md
- Contributors section (future)
- Release notes

## License

By contributing to Semantic Mesh, you agree that your contributions will be licensed under the MIT License.

## Questions?

If you have questions about contributing, feel free to:

- Open a GitHub Discussion
- Ask in pull request comments
- Contact the maintainers

Thank you for contributing to Semantic Mesh!
