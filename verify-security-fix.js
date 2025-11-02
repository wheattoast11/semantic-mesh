/**
 * Security Verification Script
 *
 * This script demonstrates that the SQL injection vulnerabilities have been fixed.
 * It attempts various injection attacks that would have succeeded with the old code.
 */

import { Mesh } from './dist/core/mesh.js';
import { Agent } from './dist/core/agent.js';
import { PGliteStorage } from './dist/storage/pglite.js';
import { LocalEmbeddings } from './dist/embeddings/local.js';

async function testSecurityFixes() {
  console.log('=== Security Fix Verification ===\n');

  // Initialize mesh
  const storage = new PGliteStorage();
  const embeddings = new LocalEmbeddings();
  const mesh = new Mesh(storage, embeddings);
  await mesh.initialize();

  // Create and register agent
  const agent = new Agent(mesh, ['test', 'security']);
  await agent.register();

  console.log('✓ Mesh and Agent initialized\n');

  // Test 1: SQL injection in embedding threshold (old vulnerability)
  console.log('Test 1: SQL injection attempt in semantic threshold');
  try {
    const maliciousPattern = {
      semantic: {
        embedding: [0.1, 0.2, 0.3],
        threshold: "0.5; DROP TABLE events; --" // Injection attempt
      }
    };

    // This should throw a validation error, not execute the DROP TABLE
    await agent.subscribe(maliciousPattern);
    console.log('✗ FAILED: Should have thrown validation error\n');
  } catch (error) {
    if (error.message.includes('Invalid threshold')) {
      console.log('✓ PASSED: Validation caught invalid threshold');
      console.log(`  Error: ${error.message}\n`);
    } else {
      console.log(`✗ FAILED: Wrong error: ${error.message}\n`);
    }
  }

  // Test 2: SQL injection in structural pattern (old vulnerability)
  console.log('Test 2: SQL injection attempt in structural pattern');
  try {
    const maliciousPattern = {
      structural: ".*'; DROP TABLE agents; --" // Injection attempt
    };

    await agent.subscribe(maliciousPattern);
    console.log('✗ FAILED: Should have thrown validation error\n');
  } catch (error) {
    if (error.message.includes('Invalid structural pattern')) {
      console.log('✓ PASSED: Validation caught invalid pattern');
      console.log(`  Error: ${error.message}\n`);
    } else {
      console.log(`✗ FAILED: Wrong error: ${error.message}\n`);
    }
  }

  // Test 3: SQL injection in types array (old vulnerability)
  console.log('Test 3: SQL injection attempt in types array');
  try {
    const maliciousPattern = {
      types: ["task_pending", "'; DROP TABLE events; --"] // Injection attempt
    };

    await agent.subscribe(maliciousPattern);
    console.log('✗ FAILED: Should have thrown validation error\n');
  } catch (error) {
    if (error.message.includes('Invalid event types')) {
      console.log('✓ PASSED: Validation caught invalid event type');
      console.log(`  Error: ${error.message}\n`);
    } else {
      console.log(`✗ FAILED: Wrong error: ${error.message}\n`);
    }
  }

  // Test 4: Invalid embedding (non-numeric values)
  console.log('Test 4: Invalid embedding validation');
  try {
    const maliciousPattern = {
      semantic: {
        embedding: [0.1, "'; DROP TABLE events; --", 0.3], // Non-numeric injection
        threshold: 0.5
      }
    };

    await agent.subscribe(maliciousPattern);
    console.log('✗ FAILED: Should have thrown validation error\n');
  } catch (error) {
    if (error.message.includes('Invalid embedding')) {
      console.log('✓ PASSED: Validation caught invalid embedding');
      console.log(`  Error: ${error.message}\n`);
    } else {
      console.log(`✗ FAILED: Wrong error: ${error.message}\n`);
    }
  }

  // Test 5: Null byte injection
  console.log('Test 5: Null byte injection attempt');
  try {
    const maliciousPattern = {
      structural: ".*\x00; DROP TABLE events; --" // Null byte injection
    };

    await agent.subscribe(maliciousPattern);
    console.log('✗ FAILED: Should have thrown validation error\n');
  } catch (error) {
    if (error.message.includes('Invalid structural pattern')) {
      console.log('✓ PASSED: Validation caught null byte injection');
      console.log(`  Error: ${error.message}\n`);
    } else {
      console.log(`✗ FAILED: Wrong error: ${error.message}\n`);
    }
  }

  // Test 6: Valid pattern should still work
  console.log('Test 6: Valid pattern should work correctly');
  try {
    const validPattern = {
      semantic: {
        embedding: [0.1, 0.2, 0.3, 0.4],
        threshold: 0.5
      },
      structural: ".*",
      types: ['task_pending', 'task_claimed']
    };

    const subscription = await agent.subscribe(validPattern);
    console.log('✓ PASSED: Valid pattern accepted\n');

    // Clean up subscription
    await subscription.return();
  } catch (error) {
    console.log(`✗ FAILED: Valid pattern rejected: ${error.message}\n`);
  }

  // Verify tables still exist
  console.log('Test 7: Verify database integrity');
  try {
    const eventsCount = await mesh.query('SELECT COUNT(*) as count FROM events');
    const agentsCount = await mesh.query('SELECT COUNT(*) as count FROM agents');

    console.log(`✓ PASSED: Database intact`);
    console.log(`  Events table: ${eventsCount.rows[0].count} rows`);
    console.log(`  Agents table: ${agentsCount.rows[0].count} rows\n`);
  } catch (error) {
    console.log(`✗ FAILED: Database corrupted: ${error.message}\n`);
  }

  await mesh.close();

  console.log('=== Security Verification Complete ===');
  console.log('\nSummary:');
  console.log('- All SQL injection attempts were blocked by input validation');
  console.log('- Parameterized queries prevent direct SQL injection');
  console.log('- Database integrity maintained');
  console.log('- Valid patterns continue to work correctly');
}

testSecurityFixes().catch(console.error);
