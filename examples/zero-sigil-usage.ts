/**
 * Zero Sigil Usage Examples
 *
 * Demonstrates various ways to use the Zero Sigil visual motif
 * in different contexts: CLI, UI, web, and programmatic.
 */

import { renderTerminalSigil, getSigilBanner } from '../src/ui/terminal-sigil.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================================================
// Example 1: CLI Banner
// ============================================================================

export function showCLIBanner() {
  console.log('\n' + '='.repeat(60));
  console.log(getSigilBanner('Zero Agent System'));
  console.log('='.repeat(60) + '\n');
  console.log('Multi-Agent Coordination with Semantic Mesh\n');
}

// ============================================================================
// Example 2: Progress Indicator
// ============================================================================

export function showProgressWithSigil(message: string) {
  const sigil = renderTerminalSigil({ size: 'small', color: true });
  console.log(`${sigil} ${message}`);
}

// Example usage:
// showProgressWithSigil('Initializing mesh...');
// showProgressWithSigil('Registering agents...');
// showProgressWithSigil('Complete!');

// ============================================================================
// Example 3: Status Display
// ============================================================================

export function showSystemStatus(
  status: 'idle' | 'active' | 'error' | 'success'
) {
  const sigil = renderTerminalSigil({ size: 'small', color: true });

  const statusColors = {
    idle: '\x1b[37m',      // white
    active: '\x1b[96m',    // bright cyan
    error: '\x1b[91m',     // bright red
    success: '\x1b[92m',   // bright green
  };

  const statusText = {
    idle: 'System Idle',
    active: 'Processing Tasks',
    error: 'Error Detected',
    success: 'Task Complete',
  };

  const color = statusColors[status];
  const text = statusText[status];

  console.log(`${color}${sigil}\x1b[0m ${text}`);
}

// ============================================================================
// Example 4: Header with System Info
// ============================================================================

export function showSystemHeader(meshInfo: {
  agents: number;
  tasks: number;
  convergence: number;
}) {
  console.clear();
  console.log(getSigilBanner('Zero Mesh'));
  console.log();
  console.log(`  Agents:      ${meshInfo.agents}`);
  console.log(`  Tasks:       ${meshInfo.tasks}`);
  console.log(`  Convergence: ${(meshInfo.convergence * 100).toFixed(1)}%`);
  console.log();
}

// ============================================================================
// Example 5: Inline Icon in Logs
// ============================================================================

export function log(level: 'info' | 'warn' | 'error', message: string) {
  const sigil = renderTerminalSigil({ size: 'small', color: true });
  const timestamp = new Date().toISOString();

  const levelColors = {
    info: '\x1b[36m',     // cyan
    warn: '\x1b[33m',     // yellow
    error: '\x1b[31m',    // red
  };

  const color = levelColors[level];
  const levelText = level.toUpperCase().padEnd(5);

  console.log(`${sigil} ${timestamp} ${color}${levelText}\x1b[0m ${message}`);
}

// ============================================================================
// Example 6: Agent List with Sigils
// ============================================================================

export function showAgentList(agents: Array<{ id: string; status: string }>) {
  console.log(renderTerminalSigil({ size: 'medium', gradient: true }));
  console.log('\nRegistered Agents:\n');

  agents.forEach((agent, i) => {
    const sigil = renderTerminalSigil({ size: 'small', color: true });
    console.log(`  ${sigil} ${agent.id} - ${agent.status}`);
  });
}

// ============================================================================
// Example 7: Loading Animation (requires terminal control)
// ============================================================================

export async function showLoadingAnimation(duration: number = 3000) {
  const frames = [
    renderTerminalSigil({ size: 'medium', gradient: false }),
    renderTerminalSigil({ size: 'medium', gradient: true }),
  ];

  const interval = 500;
  const iterations = Math.floor(duration / interval);

  // Save cursor position
  process.stdout.write('\x1b[s');

  for (let i = 0; i < iterations; i++) {
    // Restore cursor position
    process.stdout.write('\x1b[u');

    // Clear from cursor down
    process.stdout.write('\x1b[J');

    // Render current frame
    const frame = frames[i % frames.length];
    process.stdout.write(frame);

    await new Promise(resolve => setTimeout(resolve, interval));
  }

  // Final frame
  process.stdout.write('\x1b[u');
  process.stdout.write('\x1b[J');
  process.stdout.write(renderTerminalSigil({ size: 'medium', gradient: true }));
  process.stdout.write('\n');
}

// ============================================================================
// Example 8: HTML Email Signature
// ============================================================================

export function generateEmailSignature(name: string, title: string): string {
  // Read SVG file
  const iconPath = path.join(__dirname, '../electron/icon-64.svg');
  const svgContent = fs.readFileSync(iconPath, 'utf-8');

  // Inline SVG as data URI
  const svgDataUri = `data:image/svg+xml;base64,${Buffer.from(svgContent).toString('base64')}`;

  return `
<table cellpadding="0" cellspacing="0" style="font-family: Arial, sans-serif;">
  <tr>
    <td style="padding-right: 15px;">
      <img src="${svgDataUri}" alt="Zero" width="48" height="48" />
    </td>
    <td>
      <div style="font-size: 16px; font-weight: bold; color: #00d4ff;">${name}</div>
      <div style="font-size: 14px; color: #666;">${title}</div>
      <div style="font-size: 12px; color: #999;">Zero Agent System</div>
    </td>
  </tr>
</table>
  `.trim();
}

// ============================================================================
// Example 9: Markdown Documentation Header
// ============================================================================

export function generateMarkdownHeader(title: string): string {
  const asciiPath = path.join(__dirname, '../electron/ascii/sigil-medium.txt');
  const ascii = fs.readFileSync(asciiPath, 'utf-8');

  return `
\`\`\`
${ascii}
\`\`\`

# ${title}

> Multi-Agent Coordination with Semantic Mesh

  `.trim();
}

// ============================================================================
// Example 10: SVG Badge for README
// ============================================================================

export function generateSVGBadge(label: string, value: string): string {
  return `
<svg width="200" height="40" xmlns="http://www.w3.org/2000/svg">
  <rect width="200" height="40" fill="#0a0a0a" rx="5"/>
  <circle cx="20" cy="20" r="8" fill="none" stroke="#00d4ff" stroke-width="2"/>
  <circle cx="20" cy="20" r="3" fill="#00d4ff"/>
  <text x="35" y="20" fill="#00d4ff" font-family="Arial" font-size="12">${label}</text>
  <text x="35" y="32" fill="#ffffff" font-family="Arial" font-size="11">${value}</text>
</svg>
  `.trim();
}

// ============================================================================
// Main Demo
// ============================================================================

async function main() {
  console.log('\n╔══════════════════════════════════════════════════════════╗');
  console.log('║  Zero Sigil Usage Examples                              ║');
  console.log('╚══════════════════════════════════════════════════════════╝\n');

  // Example 1: CLI Banner
  console.log('Example 1: CLI Banner');
  console.log('─────────────────────────');
  showCLIBanner();

  await new Promise(resolve => setTimeout(resolve, 1000));

  // Example 2: Progress Indicator
  console.log('\nExample 2: Progress Indicator');
  console.log('─────────────────────────────');
  showProgressWithSigil('Initializing mesh...');
  await new Promise(resolve => setTimeout(resolve, 500));
  showProgressWithSigil('Registering agents...');
  await new Promise(resolve => setTimeout(resolve, 500));
  showProgressWithSigil('Complete!');

  await new Promise(resolve => setTimeout(resolve, 1000));

  // Example 3: Status Display
  console.log('\n\nExample 3: Status Display');
  console.log('─────────────────────────');
  showSystemStatus('idle');
  await new Promise(resolve => setTimeout(resolve, 500));
  showSystemStatus('active');
  await new Promise(resolve => setTimeout(resolve, 500));
  showSystemStatus('success');

  await new Promise(resolve => setTimeout(resolve, 1000));

  // Example 4: System Header
  console.log('\n\nExample 4: System Header');
  console.log('────────────────────────');
  showSystemHeader({
    agents: 12,
    tasks: 45,
    convergence: 0.87,
  });

  await new Promise(resolve => setTimeout(resolve, 1000));

  // Example 5: Logs
  console.log('\nExample 5: Log Messages');
  console.log('───────────────────────');
  log('info', 'System initialized successfully');
  log('warn', 'High memory usage detected');
  log('error', 'Failed to connect to agent #42');

  await new Promise(resolve => setTimeout(resolve, 1000));

  // Example 6: Agent List
  console.log('\n\nExample 6: Agent List');
  console.log('─────────────────────');
  showAgentList([
    { id: 'agent-001', status: 'idle' },
    { id: 'agent-002', status: 'processing' },
    { id: 'agent-003', status: 'complete' },
  ]);

  await new Promise(resolve => setTimeout(resolve, 1000));

  // Example 7: Loading Animation
  console.log('\n\nExample 7: Loading Animation');
  console.log('────────────────────────────');
  await showLoadingAnimation(2000);

  console.log('\n\nExample 8: Email Signature (HTML)');
  console.log('──────────────────────────────────');
  const emailSig = generateEmailSignature('John Doe', 'Senior Engineer');
  console.log('(HTML output - view in browser)');
  console.log(emailSig.slice(0, 100) + '...');

  console.log('\n\nExample 9: Markdown Header');
  console.log('───────────────────────────');
  const mdHeader = generateMarkdownHeader('API Documentation');
  console.log(mdHeader);

  console.log('\n\nExample 10: SVG Badge');
  console.log('─────────────────────');
  const badge = generateSVGBadge('Convergence', '87%');
  console.log('(SVG output - view in browser)');
  console.log(badge.slice(0, 100) + '...');

  console.log('\n\n✨ All examples complete!\n');
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}
