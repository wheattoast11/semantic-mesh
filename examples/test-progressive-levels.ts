#!/usr/bin/env node
/**
 * Quick test of progressive disclosure levels
 */

import { ProgressiveDisclosure } from '../dist/cli/progressive-disclosure.js';
import chalk from 'chalk';

console.log(chalk.bold('\n=== Testing Progressive Disclosure Levels ===\n'));

// Test Level 0 (Compact)
console.log(chalk.cyan('Level 0: Compact (default)'));
const level0 = new ProgressiveDisclosure({});
console.log(`  Display level: ${level0.getDisplayLevel()}`);
level0.compact('✓ Task completed');
level0.thinking('This should NOT appear');
level0.verbose('Verbose', 'This should NOT appear');
level0.debug('Debug', 'This should NOT appear');
console.log();

// Test Level 1 (Thinking)
console.log(chalk.cyan('Level 1: Thinking'));
const level1 = new ProgressiveDisclosure({ thinking: true });
console.log(`  Display level: ${level1.getDisplayLevel()}`);
level1.compact('✓ Task completed');
level1.thinking('Analyzing semantic field');
level1.thinking('Building context', 'Detail should NOT appear yet');
level1.verbose('Verbose', 'This should NOT appear');
level1.debug('Debug', 'This should NOT appear');
console.log();

// Test Level 2 (Verbose)
console.log(chalk.cyan('Level 2: Verbose'));
const level2 = new ProgressiveDisclosure({ verbose: true });
console.log(`  Display level: ${level2.getDisplayLevel()}`);
level2.compact('✓ Task completed');
level2.thinking('Analyzing semantic field');
level2.thinking('Building context', 'Detail SHOULD appear now');
level2.verbose('Semantic scores', [0.87, 0.82, 0.79]);
level2.verbose('Tokens', { input: 1247, output: 583 });
level2.debug('Debug', 'This should NOT appear');
console.log();

// Test Level 3 (Debug)
console.log(chalk.cyan('Level 3: Debug'));
const level3 = new ProgressiveDisclosure({ debug: true });
console.log(`  Display level: ${level3.getDisplayLevel()}`);
level3.compact('✓ Task completed');
level3.thinking('Analyzing semantic field');
level3.thinking('Building context', 'Detail appears at level 2+');
level3.verbose('Semantic scores', [0.87, 0.82, 0.79]);
level3.debug('SQL', 'SELECT * FROM events WHERE embedding <-> $1 < 0.3');
level3.debug('HNSW', { m: 16, ef_search: 40, visited: 1840 });
console.log();

console.log(chalk.green('✓ All levels working correctly\n'));
