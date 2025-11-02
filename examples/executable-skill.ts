/**
 * Example: Using executable skills
 *
 * Demonstrates:
 * - Installing executable skills
 * - Validating TypeScript syntax
 * - Executing skills with sandboxing
 * - Permission management
 * - Error handling
 */

import { SkillLoader } from '../src/skills/loader.js';
import { SkillRuntime } from '../src/skills/runtime.js';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  console.log('=== Executable Skill Example ===\n');

  // Initialize skill loader
  const loader = new SkillLoader({
    skillsDir: path.join(__dirname, '.skills-test'),
    autoActivate: true,
  });

  await loader.initialize();
  console.log('Skill loader initialized');

  // Install the code analyzer skill
  console.log('\n1. Installing code-analyzer skill...');
  const skillPath = path.join(__dirname, '..', 'skills', 'examples', 'code-analyzer');

  const installResult = await loader.install({
    type: 'local',
    path: skillPath,
  });

  if (!installResult.success) {
    console.error('Installation failed:', installResult.error);
    return;
  }

  console.log('✓ Skill installed successfully');
  if (installResult.warnings && installResult.warnings.length > 0) {
    console.log('Warnings:', installResult.warnings.join(', '));
  }

  // Get the installed skill
  const skill = loader.get('code-analyzer');
  if (!skill) {
    console.error('Skill not found after installation');
    return;
  }

  console.log('\n2. Skill Information:');
  console.log(`   ID: ${skill.manifest.id}`);
  console.log(`   Name: ${skill.manifest.name}`);
  console.log(`   Version: ${skill.manifest.version}`);
  console.log(`   Type: ${skill.manifest.type}`);
  console.log(`   Sandbox: ${skill.manifest.sandbox}`);
  console.log(`   Permissions:`, skill.manifest.permissions);
  console.log(`   Capabilities:`, skill.manifest.capabilities);

  // Get runtime
  const runtime = loader.getRuntime();

  // Execute skill on a sample file
  console.log('\n3. Executing skill...');

  // Create a sample TypeScript file to analyze
  const sampleFilePath = path.join(__dirname, 'basic-usage.ts');

  try {
    const result = await runtime.execute(skill, {
      skillId: 'code-analyzer',
      input: {
        filePath: sampleFilePath,
        options: {
          includeMetrics: true,
          includePatterns: true,
          includeIssues: true,
        },
      },
      timeout: 10000,
    });

    if (result.success) {
      console.log('✓ Execution successful');
      console.log(`\n4. Analysis Results:`);
      console.log(`   File: ${result.output.file}`);
      console.log(`   Lines: ${result.output.lines}`);
      console.log(`   Size: ${result.output.size} bytes`);

      if (result.output.metrics) {
        console.log(`\n   Metrics:`);
        console.log(`     Complexity: ${result.output.metrics.complexity}`);
        console.log(`     Maintainability: ${result.output.metrics.maintainability}/100`);
        console.log(`     Functions: ${result.output.metrics.functions}`);
        console.log(`     Classes: ${result.output.metrics.classes}`);
      }

      if (result.output.patterns && result.output.patterns.length > 0) {
        console.log(`\n   Patterns Detected:`);
        result.output.patterns.forEach(pattern => {
          console.log(`     - ${pattern}`);
        });
      }

      if (result.output.issues && result.output.issues.length > 0) {
        console.log(`\n   Issues Found (${result.output.issues.length}):`);
        result.output.issues.slice(0, 5).forEach(issue => {
          const icon =
            issue.severity === 'error' ? '✗' : issue.severity === 'warning' ? '⚠' : 'ℹ';
          console.log(`     ${icon} Line ${issue.line}: ${issue.message}`);
        });
        if (result.output.issues.length > 5) {
          console.log(`     ... and ${result.output.issues.length - 5} more`);
        }
      }

      console.log(`\n   Duration: ${result.duration}ms`);
    } else {
      console.error('✗ Execution failed:', result.error);
    }

    // Show execution logs
    if (result.logs.length > 0) {
      console.log(`\n5. Execution Logs:`);
      result.logs.forEach(log => console.log(`   ${log}`));
    }
  } catch (error: any) {
    console.error('Error executing skill:', error.message);
  }

  // Demonstrate error handling - try to analyze non-existent file
  console.log('\n6. Testing error handling...');
  try {
    const errorResult = await runtime.execute(skill, {
      skillId: 'code-analyzer',
      input: {
        filePath: '/nonexistent/file.ts',
      },
      timeout: 5000,
    });

    if (!errorResult.success) {
      console.log('✓ Error handled correctly:', errorResult.error);
    }
  } catch (error: any) {
    console.error('Unexpected error:', error.message);
  }

  // List all installed skills
  console.log('\n7. Installed Skills:');
  const allSkills = loader.listInstalled();
  allSkills.forEach(s => {
    const status = s.active ? '✓' : '✗';
    console.log(`   ${status} ${s.manifest.id} v${s.manifest.version} (${s.manifest.type})`);
  });

  // Cleanup
  console.log('\n8. Cleanup...');
  await loader.uninstall('code-analyzer');
  console.log('✓ Skill uninstalled');

  console.log('\n=== Example Complete ===');
}

main().catch(console.error);
