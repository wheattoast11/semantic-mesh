/**
 * Executable Skill Demo
 *
 * Demonstrates installing and executing a sandboxed executable skill.
 */

import { SkillLoader } from '../src/skills/loader.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function main() {
  console.log('🚀 Executable Skill Demo\n');

  // Initialize skill loader
  const loader = new SkillLoader({
    skillsDir: join(__dirname, '..', '.tmp', 'demo-skills'),
    autoActivate: true,
  });

  await loader.initialize();
  console.log('✓ Skill loader initialized\n');

  // Install code formatter example skill
  const formatterPath = join(__dirname, '..', 'skills', 'examples', 'code-formatter');

  console.log('📦 Installing code-formatter skill...');
  const installResult = await loader.install({
    type: 'local',
    path: formatterPath,
  });

  if (!installResult.success) {
    console.error('✗ Installation failed:', installResult.error);
    process.exit(1);
  }

  console.log('✓ Installed:', installResult.skill!.manifest.name);
  console.log('  Version:', installResult.skill!.manifest.version);
  console.log('  Capabilities:', installResult.skill!.manifest.capabilities.join(', '));
  console.log('  Sandbox:', installResult.skill!.manifest.sandbox);
  console.log('  Permissions:');
  const perms = installResult.skill!.manifest.permissions;
  if (perms?.filesystem) {
    console.log('    - filesystem:', perms.filesystem.join(', '));
  }
  if (perms?.network) {
    console.log('    - network:', perms.network.join(', '));
  }
  if (perms?.envVars) {
    console.log('    - envVars:', perms.envVars.join(', '));
  }

  if (installResult.warnings) {
    console.log('  ⚠️  Warnings:');
    installResult.warnings.forEach(w => console.log(`    - ${w}`));
  }

  console.log();

  // Execute the skill
  const runtime = loader.getRuntime();
  const skill = loader.get('code-formatter');

  if (!skill) {
    console.error('✗ Skill not found');
    process.exit(1);
  }

  // Example 1: Format messy JavaScript
  console.log('📝 Example 1: Format JavaScript\n');

  const messyJS = `function hello(){console.log("world")}
function goodbye(  ){console.log(  "bye"  )}`;

  console.log('Input code:');
  console.log(messyJS);
  console.log();

  const result1 = await runtime.execute(skill, {
    skillId: 'code-formatter',
    input: {
      code: messyJS,
      language: 'javascript',
      options: {
        indentSize: 2,
        useTabs: false,
      },
    },
  });

  if (result1.success) {
    console.log('✓ Formatting succeeded!');
    console.log('  Duration:', result1.duration, 'ms');
    console.log('  Changed:', result1.output.changed);
    console.log('  Lines:', result1.output.lines);
    console.log();
    console.log('Formatted code:');
    console.log(result1.output.formatted);
    console.log();
    console.log('Logs:');
    result1.logs.forEach(log => console.log('  ' + log));
  } else {
    console.error('✗ Formatting failed:', result1.error);
  }

  console.log('\n---\n');

  // Example 2: Format JSON
  console.log('📝 Example 2: Format JSON\n');

  const messyJSON = '{"name":"test","values":[1,2,3],"nested":{"a":"b"}}';

  console.log('Input JSON:');
  console.log(messyJSON);
  console.log();

  const result2 = await runtime.execute(skill, {
    skillId: 'code-formatter',
    input: {
      code: messyJSON,
      language: 'json',
      options: {
        indentSize: 2,
      },
    },
  });

  if (result2.success) {
    console.log('✓ Formatting succeeded!');
    console.log('  Duration:', result2.duration, 'ms');
    console.log();
    console.log('Formatted JSON:');
    console.log(result2.output.formatted);
  } else {
    console.error('✗ Formatting failed:', result2.error);
  }

  console.log('\n---\n');

  // Example 3: Test sandbox isolation
  console.log('🔒 Example 3: Sandbox Isolation Test\n');

  // Create a skill that tries to access forbidden globals
  const sandboxTestPath = join(loader['skillsDir'], 'sandbox-test');
  const fs = await import('fs/promises');

  await fs.mkdir(sandboxTestPath, { recursive: true });
  await fs.writeFile(
    join(sandboxTestPath, 'manifest.yaml'),
    `id: sandbox-test
name: Sandbox Test
version: 1.0.0
capabilities: [testing]
type: executable
entry: handler.ts
sandbox: isolated
permissions: {}
`,
    'utf-8'
  );

  await fs.writeFile(
    join(sandboxTestPath, 'handler.ts'),
    `
async function execute(input: any, api: any) {
  // Try to access forbidden globals
  const tests = {
    hasProcess: typeof process !== 'undefined',
    hasRequire: typeof require !== 'undefined',
    hasFs: typeof fs !== 'undefined',
    hasConsole: typeof console !== 'undefined',
    hasAPI: typeof api !== 'undefined',
  };

  api.console.log('Sandbox isolation test results:');
  api.console.log('  process:', tests.hasProcess ? '❌ LEAKED' : '✓ blocked');
  api.console.log('  require:', tests.hasRequire ? '❌ LEAKED' : '✓ blocked');
  api.console.log('  fs:', tests.hasFs ? '❌ LEAKED' : '✓ blocked');
  api.console.log('  console:', tests.hasConsole ? '✓ available (safe console)' : '❌ missing');
  api.console.log('  api:', tests.hasAPI ? '✓ available' : '❌ missing');

  return tests;
}
`,
    'utf-8'
  );

  const sandboxInstall = await loader.install({
    type: 'local',
    path: sandboxTestPath,
  });

  if (sandboxInstall.success) {
    const sandboxSkill = loader.get('sandbox-test');
    const sandboxResult = await runtime.execute(sandboxSkill!, {
      skillId: 'sandbox-test',
      input: {},
    });

    if (sandboxResult.success) {
      console.log('Sandbox Test Results:');
      sandboxResult.logs.forEach(log => console.log(log));
      console.log();
      console.log('Raw results:', sandboxResult.output);
    }
  }

  console.log('\n---\n');

  // Summary
  console.log('📊 Summary\n');
  const allSkills = loader.listInstalled();
  console.log(`Total skills installed: ${allSkills.length}`);
  console.log('Skills:');
  allSkills.forEach(s => {
    console.log(`  - ${s.manifest.name} (${s.manifest.id}@${s.manifest.version})`);
    console.log(`    Type: ${s.manifest.type || 'declarative'}`);
    console.log(`    Active: ${s.active ? '✓' : '✗'}`);
  });

  console.log('\n✅ Demo complete!\n');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
