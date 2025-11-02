/**
 * 🤖 Auto-Coder - Autonomous Code Review Agent
 *
 * This example shows how agents can automatically claim and complete
 * tasks based on semantic similarity. The code reviewer watches for
 * code-related tasks and spawns subtasks when it finds issues.
 *
 * Run: npx tsx examples/magic/02-auto-coder.ts
 */

import { agent, task, watch, mesh } from '../../src/magic/index.js';
import { readFile } from 'fs/promises';
import { join } from 'path';

// ============================================================================
// Code Review Agent
// ============================================================================

@agent({
  capabilities: ['code-review', 'security', 'typescript'],
  style: 'thorough'
})
async function codeReviewer() {
  console.log('🔍 Code reviewer standing by...');

  for await (const t of watch('review', 'code', 'analyze', 'audit')) {
    console.log(`\n📝 Reviewing: ${t.payload.description}`);

    // Simulate code analysis
    const file = t.payload.file || 'src/core/mesh.ts';
    const issues = await analyzeCode(file);

    if (issues.length > 0) {
      console.log(`⚠️  Found ${issues.length} issues:`);

      // Spawn subtasks for each issue
      for (const issue of issues) {
        console.log(`   • ${issue.type}: ${issue.description}`);
        await t.spawn(`Fix ${issue.type}: ${issue.description}`, {
          file,
          issue
        });
      }
    } else {
      console.log('✅ No issues found!');
    }

    await t.complete({
      issues: issues.length,
      file,
      status: issues.length === 0 ? 'clean' : 'needs_fixes'
    });
  }
}

// ============================================================================
// Bug Fixer Agent
// ============================================================================

@agent({
  capabilities: ['bug-fixing', 'typescript', 'refactoring']
})
async function bugFixer() {
  console.log('🔧 Bug fixer standing by...');

  for await (const t of watch('fix', 'bug', 'issue', 'refactor')) {
    console.log(`\n🛠️  Fixing: ${t.payload.description}`);

    // Simulate applying fix
    await delay(500);

    const fix = {
      file: t.payload.file,
      issue: t.payload.issue,
      status: 'fixed',
      diff: '+ // TODO: Implement proper fix here'
    };

    console.log(`✅ Fixed: ${t.payload.issue?.type || 'issue'}`);

    await t.complete(fix);
  }
}

// ============================================================================
// Code Analysis (Mock)
// ============================================================================

async function analyzeCode(file: string): Promise<any[]> {
  // In a real implementation, this would use AST parsing,
  // linting, security scanning, etc.

  await delay(300); // Simulate analysis time

  // Mock issues for demo
  return [
    {
      type: 'security',
      description: 'Potential SQL injection in query builder',
      severity: 'high',
      line: 42
    },
    {
      type: 'performance',
      description: 'Inefficient loop could be optimized',
      severity: 'medium',
      line: 108
    },
    {
      type: 'style',
      description: 'Missing JSDoc comment on public method',
      severity: 'low',
      line: 156
    }
  ];
}

// ============================================================================
// Main Execution
// ============================================================================

async function main() {
  console.log(`
╔═══════════════════════════════════════════╗
║   🤖 Auto-Coder                           ║
║   Autonomous code review & fixing         ║
╚═══════════════════════════════════════════╝
  `);

  // Start both agents
  codeReviewer();
  bugFixer();

  // Wait for registration
  await delay(500);

  console.log('\n🚀 Agents registered! Submitting code review task...\n');

  // Emit a code review task
  await mesh.emit(task`Review the mesh.ts file for security issues`);

  // Wait for the magic to happen
  await delay(3000);

  // Show final status
  const state = await mesh.health();
  console.log('\n📊 Final Status:');
  console.log(`  • Active agents: ${state.active_agents}`);
  console.log(`  • Tasks completed: ${state.completed_tasks}`);
  console.log(`  • Success rate: ${(state.completed_tasks / (state.completed_tasks + state.failed_tasks) * 100).toFixed(0)}%`);

  console.log('\n🎉 Code review complete! Check the logs above.\n');

  // Cleanup
  await mesh.close();
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

main().catch(console.error);
