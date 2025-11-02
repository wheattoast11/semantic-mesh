/**
 * Create Command - Beautiful project scaffolding wizard 🪄
 *
 * Creates a new semantic-mesh project with templates and examples
 */

import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import inquirer from 'inquirer';
import gradient from 'gradient-string';
import boxen from 'boxen';
import chalk from 'chalk';
import { Logger } from '../components/logger.js';
import { createSpinner } from '../components/spinner.js';

export interface CreateOptions {
  template?: string;
  name?: string;
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
}

const TEMPLATES = {
  basic: {
    name: '🎯 Basic',
    description: 'Single agent with simple task handling',
    files: ['agent.ts', 'index.ts']
  },
  'code-review': {
    name: '💻 Code Review Swarm',
    description: 'Security reviewer + bug fixer agents',
    files: ['reviewer.ts', 'fixer.ts', 'index.ts']
  },
  'research-team': {
    name: '🔬 Research Team',
    description: 'Researcher + analyzer + writer pipeline',
    files: ['researcher.ts', 'analyzer.ts', 'writer.ts', 'index.ts']
  },
  custom: {
    name: '⚡ Custom',
    description: 'Empty project with just package.json',
    files: ['index.ts']
  }
};

export async function createCommand(options: CreateOptions, logger: Logger): Promise<void> {
  // Show beautiful logo
  const logo = gradient.pastel.multiline(`
╔═══════════════════════════════════════════╗
║   🪄 Create Semantic Mesh Project        ║
║   From zero to agent swarm in 60s        ║
╚═══════════════════════════════════════════╝
  `);

  console.log(logo);

  // Gather project details
  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'projectName',
      message: '📦 Project name:',
      default: options.name || 'my-mesh-project',
      validate: (input: string) => {
        if (!input || input.trim() === '') return 'Project name is required';
        if (!/^[a-z0-9-_]+$/.test(input)) return 'Use lowercase letters, numbers, hyphens and underscores';
        return true;
      }
    },
    {
      type: 'list',
      name: 'template',
      message: '🎨 Choose a template:',
      choices: Object.entries(TEMPLATES).map(([key, template]) => ({
        name: `${template.name} - ${chalk.gray(template.description)}`,
        value: key
      })),
      default: options.template || 'basic'
    },
    {
      type: 'checkbox',
      name: 'features',
      message: '✨ Additional features:',
      choices: [
        { name: '📊 Prometheus metrics', value: 'metrics', checked: true },
        { name: '🔍 Health check endpoints', value: 'health', checked: true },
        { name: '📝 TypeScript examples', value: 'examples', checked: true },
        { name: '🧪 Jest testing setup', value: 'tests', checked: false },
      ]
    },
    {
      type: 'list',
      name: 'packageManager',
      message: '📦 Package manager:',
      choices: [
        { name: 'npm', value: 'npm' },
        { name: 'pnpm', value: 'pnpm' },
        { name: 'yarn', value: 'yarn' },
        { name: 'bun', value: 'bun' },
      ],
      default: 'npm'
    },
    {
      type: 'confirm',
      name: 'install',
      message: '⚡ Install dependencies now?',
      default: true
    }
  ]);

  const projectPath = join(process.cwd(), answers.projectName);

  // Create project
  const spinner = createSpinner({ text: 'Creating project structure' }).start();

  try {
    await mkdir(projectPath, { recursive: true });
    await mkdir(join(projectPath, 'src'), { recursive: true });

    spinner.succeed('Project structure created');
  } catch (error: any) {
    spinner.fail('Failed to create directories');
    throw error;
  }

  // Generate package.json
  const pkgSpinner = createSpinner({ text: 'Generating package.json' }).start();

  const packageJson = {
    name: answers.projectName,
    version: '0.1.0',
    type: 'module',
    scripts: {
      dev: 'tsx watch src/index.ts',
      build: 'tsc',
      start: 'node dist/index.js',
      ...(answers.features.includes('tests') && {
        test: 'jest'
      })
    },
    dependencies: {
      '@terminals-tech/semantic-mesh': 'latest'
    },
    devDependencies: {
      '@types/node': '^20.0.0',
      'tsx': '^4.7.0',
      'typescript': '^5.3.0',
      ...(answers.features.includes('tests') && {
        '@types/jest': '^29.5.0',
        'jest': '^29.7.0',
        'ts-jest': '^29.1.0'
      })
    }
  };

  await writeFile(
    join(projectPath, 'package.json'),
    JSON.stringify(packageJson, null, 2)
  );

  pkgSpinner.succeed('package.json generated');

  // Generate tsconfig.json
  const tsconfigSpinner = createSpinner({ text: 'Generating tsconfig.json' }).start();

  const tsconfig = {
    compilerOptions: {
      target: 'ES2022',
      module: 'ES2022',
      lib: ['ES2022'],
      moduleResolution: 'bundler',
      outDir: './dist',
      rootDir: './src',
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
      resolveJsonModule: true
    },
    include: ['src/**/*'],
    exclude: ['node_modules', 'dist']
  };

  await writeFile(
    join(projectPath, 'tsconfig.json'),
    JSON.stringify(tsconfig, null, 2)
  );

  tsconfigSpinner.succeed('tsconfig.json generated');

  // Generate template files
  const templateSpinner = createSpinner({ text: `Generating ${answers.template} template` }).start();

  await generateTemplate(projectPath, answers.template, answers.features);

  templateSpinner.succeed('Template files generated');

  // Generate README
  const readmeSpinner = createSpinner({ text: 'Generating README' }).start();

  const readme = generateREADME(answers);
  await writeFile(join(projectPath, 'README.md'), readme);

  readmeSpinner.succeed('README generated');

  // Install dependencies
  if (answers.install) {
    const installSpinner = createSpinner({ text: `Installing dependencies with ${answers.packageManager}` }).start();

    try {
      const { exec } = await import('child_process');
      const { promisify } = await import('util');
      const execAsync = promisify(exec);

      await execAsync(`cd ${projectPath} && ${answers.packageManager} install`);
      installSpinner.succeed('Dependencies installed');
    } catch (error: any) {
      installSpinner.fail('Failed to install dependencies');
      console.log(chalk.yellow(`\nRun manually: cd ${answers.projectName} && ${answers.packageManager} install`));
    }
  }

  // Success message
  console.log('\n' + boxen(
    chalk.green.bold('✨ Project created successfully!\n\n') +
    chalk.white('Location: ') + chalk.cyan(projectPath) + '\n' +
    chalk.white('Template: ') + chalk.cyan(TEMPLATES[answers.template as keyof typeof TEMPLATES].name) + '\n\n' +
    chalk.white.bold('Next steps:\n') +
    chalk.gray(`  cd ${answers.projectName}\n`) +
    chalk.gray(`  ${answers.packageManager} run dev\n\n`) +
    chalk.white('Your agents will start automatically! 🚀'),
    {
      padding: 1,
      borderColor: 'green',
      borderStyle: 'round'
    }
  ));
}

async function generateTemplate(projectPath: string, template: string, features: string[]) {
  const templates: Record<string, () => Promise<void>> = {
    basic: async () => {
      await writeFile(join(projectPath, 'src', 'index.ts'), BASIC_TEMPLATE);
    },
    'code-review': async () => {
      await writeFile(join(projectPath, 'src', 'index.ts'), CODE_REVIEW_TEMPLATE);
    },
    'research-team': async () => {
      await writeFile(join(projectPath, 'src', 'index.ts'), RESEARCH_TEMPLATE);
    },
    custom: async () => {
      await writeFile(join(projectPath, 'src', 'index.ts'), CUSTOM_TEMPLATE);
    }
  };

  await templates[template]();

  // Generate examples if requested
  if (features.includes('examples')) {
    await mkdir(join(projectPath, 'examples'), { recursive: true });
    await writeFile(join(projectPath, 'examples', 'hello.ts'), HELLO_EXAMPLE);
  }
}

function generateREADME(answers: any): string {
  return `# ${answers.projectName}

Created with [Semantic Mesh](https://github.com/terminals-tech/semantic-mesh) 🪄

## Quick Start

\`\`\`bash
${answers.packageManager} run dev
\`\`\`

Your agents will start automatically and coordinate through semantic similarity!

## Project Structure

\`\`\`
${answers.projectName}/
├── src/
│   └── index.ts       # Your agent definitions
├── package.json
├── tsconfig.json
└── README.md
\`\`\`

## How It Works

This project uses the **Magic API** for dead-simple agent coordination:

\`\`\`typescript
import { agent, watch, task, mesh } from '@terminals-tech/semantic-mesh';

@agent({ capabilities: ['coding'] })
async function coder() {
  for await (const task of watch('code', 'implement', 'build')) {
    // Task is automatically routed here via semantic similarity!
    await task.complete({ done: true });
  }
}

await mesh.emit(task\`Implement the user login feature\`);
\`\`\`

## Learn More

- [Magic API Docs](https://github.com/terminals-tech/semantic-mesh/blob/main/MAGIC_README.md)
- [Full Documentation](https://github.com/terminals-tech/semantic-mesh)
- [Discord Community](https://discord.gg/terminals)

---

Made with 🌊 by [terminals.tech](https://terminals.tech)
`;
}

// ============================================================================
// Templates
// ============================================================================

const BASIC_TEMPLATE = `/**
 * Basic Semantic Mesh Agent
 */

import { agent, watch, task, mesh } from '@terminals-tech/semantic-mesh';

@agent({ capabilities: ['general-purpose', 'tasks'] })
async function myAgent() {
  console.log('🤖 Agent ready!');

  for await (const t of watch('help', 'task', 'work')) {
    console.log(\`📋 Received: \${t.payload.description}\`);

    // Do your work here
    await new Promise(resolve => setTimeout(resolve, 500));

    await t.complete({ status: 'done' });
    console.log('✅ Task completed!');
  }
}

async function main() {
  console.log('🚀 Starting semantic mesh...\\n');

  // Start agent
  myAgent();

  // Wait for registration
  await new Promise(resolve => setTimeout(resolve, 500));

  // Emit a task
  console.log('📤 Emitting task...\\n');
  await mesh.emit(task\`Help me with something\`);

  // Keep running
  await new Promise(() => {});
}

main().catch(console.error);
`;

const CODE_REVIEW_TEMPLATE = `/**
 * Code Review Swarm - Security + Bug Fixing
 */

import { agent, watch, task, mesh } from '@terminals-tech/semantic-mesh';

@agent({ capabilities: ['security', 'code-review', 'audit'] })
async function securityReviewer() {
  console.log('🔒 Security reviewer ready!');

  for await (const t of watch('review', 'security', 'audit', 'vulnerability')) {
    console.log(\`\\n🔍 Reviewing: \${t.payload.description}\`);

    // Simulate code analysis
    await new Promise(resolve => setTimeout(resolve, 800));

    const issues = [
      { type: 'SQL Injection', severity: 'high', line: 42 },
      { type: 'XSS Vulnerability', severity: 'medium', line: 108 }
    ];

    console.log(\`⚠️  Found \${issues.length} issues\`);

    // Spawn fix tasks
    for (const issue of issues) {
      await t.spawn(\`Fix \${issue.type} on line \${issue.line}\`, { issue });
    }

    await t.complete({ issues: issues.length });
  }
}

@agent({ capabilities: ['bug-fixing', 'refactoring'] })
async function bugFixer() {
  console.log('🔧 Bug fixer ready!');

  for await (const t of watch('fix', 'bug', 'issue', 'vulnerability')) {
    console.log(\`\\n🛠️  Fixing: \${t.payload.description}\`);

    await new Promise(resolve => setTimeout(resolve, 600));

    console.log('✅ Fixed!');
    await t.complete({ fixed: true });
  }
}

async function main() {
  console.log(\`
╔═══════════════════════════════════════════╗
║   🔒 Code Review Swarm                    ║
║   Security + Bug Fixing                   ║
╚═══════════════════════════════════════════╝
  \`);

  // Start agents
  securityReviewer();
  bugFixer();

  await new Promise(resolve => setTimeout(resolve, 500));

  // Emit review task
  console.log('📤 Submitting security audit...\\n');
  await mesh.emit(task\`Security audit the authentication module\`);

  // Keep running
  await new Promise(() => {});
}

main().catch(console.error);
`;

const RESEARCH_TEMPLATE = `/**
 * Research Team - Multi-agent pipeline
 */

import { agent, watch, task, mesh } from '@terminals-tech/semantic-mesh';

@agent({ capabilities: ['research', 'information-gathering'] })
async function researcher() {
  console.log('🔎 Researcher ready!');

  for await (const t of watch('research', 'find', 'investigate')) {
    console.log(\`\\n🔍 Researching: \${t.payload.description}\`);

    await new Promise(resolve => setTimeout(resolve, 800));

    const findings = { sources: 12, confidence: 0.92 };
    await t.spawn('Analyze the findings', { findings });
    await t.complete(findings);
  }
}

@agent({ capabilities: ['analysis', 'critical-thinking'] })
async function analyzer() {
  console.log('🧠 Analyzer ready!');

  for await (const t of watch('analyze', 'evaluate', 'process')) {
    console.log(\`\\n📊 Analyzing: \${t.payload.description}\`);

    await new Promise(resolve => setTimeout(resolve, 600));

    const analysis = { insights: 3, recommendations: 2 };
    await t.spawn('Write a summary', { analysis });
    await t.complete(analysis);
  }
}

@agent({ capabilities: ['writing', 'summarization'] })
async function writer() {
  console.log('✍️  Writer ready!');

  for await (const t of watch('write', 'summarize', 'document')) {
    console.log(\`\\n📝 Writing: \${t.payload.description}\`);

    await new Promise(resolve => setTimeout(resolve, 700));

    console.log('📄 Summary created!');
    await t.complete({ summary: 'Research complete!' });
  }
}

async function main() {
  console.log(\`
╔═══════════════════════════════════════════╗
║   🔬 Research Team                        ║
║   Multi-agent Pipeline                    ║
╚═══════════════════════════════════════════╝
  \`);

  // Start all agents
  researcher();
  analyzer();
  writer();

  await new Promise(resolve => setTimeout(resolve, 500));

  console.log('📤 Submitting research task...\\n');
  await mesh.emit(task\`Research semantic mesh architectures\`);

  await new Promise(() => {});
}

main().catch(console.error);
`;

const CUSTOM_TEMPLATE = `/**
 * Custom Semantic Mesh Project
 */

import { agent, watch, task, mesh } from '@terminals-tech/semantic-mesh';

// Define your agents here!

async function main() {
  console.log('🚀 Starting your semantic mesh...\\n');

  // Your code here

  await new Promise(() => {});
}

main().catch(console.error);
`;

const HELLO_EXAMPLE = `import { agent, watch, task, mesh } from '@terminals-tech/semantic-mesh';

@agent({ capabilities: ['greetings'] })
async function greeter() {
  for await (const t of watch('hello', 'hi')) {
    await t.complete({ message: 'Hello!' });
  }
}

greeter();
await mesh.emit(task\`Say hello\`);
`;
