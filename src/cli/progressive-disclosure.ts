/**
 * Progressive Disclosure UI with Thinking Toggle
 *
 * Levels:
 * 0 (default): Compact - just results
 * 1 (Ctrl+O):  Thinking - show reasoning process
 * 2 (--verbose): Full details with metrics
 * 3 (--debug): System internals, SQL, vectors
 */

import * as readline from 'readline';
import chalk from 'chalk';
import ora, { Ora } from 'ora';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CLIOptions {
  verbose?: boolean;
  debug?: boolean;
  thinking?: boolean;
  port?: number;
  server?: string;
}

export type DisplayLevel = 0 | 1 | 2 | 3;

export class ProgressiveDisclosure {
  private thinkingMode = false;
  private verboseMode = false;
  private debugMode = false;
  private keyPressSetup = false;

  constructor(private options: CLIOptions = {}) {
    this.thinkingMode = options.thinking || false;
    this.verboseMode = options.verbose || false;
    this.debugMode = options.debug || false;
  }

  /**
   * Setup keyboard handlers for Ctrl+O toggle
   */
  setupKeyboardHandlers(): void {
    if (this.keyPressSetup || !process.stdin.isTTY) {
      return;
    }

    this.keyPressSetup = true;

    try {
      readline.emitKeypressEvents(process.stdin);

      if (process.stdin.setRawMode) {
        process.stdin.setRawMode(true);
      }

      process.stdin.on('keypress', (str, key) => {
        // Ctrl+O toggles thinking mode
        if (key && key.ctrl && key.name === 'o') {
          this.thinkingMode = !this.thinkingMode;
          this.displayModeChange();
        }

        // Ctrl+C for graceful exit
        if (key && key.ctrl && key.name === 'c') {
          console.log(chalk.yellow('\n\nExiting...'));
          process.exit(0);
        }
      });
    } catch (error) {
      // Keyboard handling not available in this environment
    }
  }

  /**
   * Cleanup keyboard handlers
   */
  cleanup(): void {
    if (process.stdin.setRawMode) {
      try {
        process.stdin.setRawMode(false);
      } catch {
        // Ignore errors during cleanup
      }
    }
  }

  private displayModeChange(): void {
    const mode = this.thinkingMode ? chalk.green('ON') : chalk.gray('OFF');
    console.log(chalk.cyan(`\n🧠 Thinking mode: ${mode}\n`));
  }

  /**
   * Get current display level
   */
  getDisplayLevel(): DisplayLevel {
    if (this.debugMode) return 3;
    if (this.verboseMode) return 2;
    if (this.thinkingMode) return 1;
    return 0;
  }

  /**
   * Set thinking mode (can be toggled programmatically)
   */
  setThinkingMode(enabled: boolean): void {
    this.thinkingMode = enabled;
  }

  /**
   * Level 0: Compact output - just results
   */
  compact(message: string): void {
    console.log(message);
  }

  /**
   * Level 1: Thinking - show reasoning process
   */
  thinking(step: string, detail?: string): void {
    if (this.getDisplayLevel() >= 1) {
      console.log(chalk.gray(`  🧠 ${step}`));
      if (detail && this.getDisplayLevel() >= 2) {
        console.log(chalk.dim(`     ${detail}`));
      }
    }
  }

  /**
   * Level 2: Verbose - full details with metrics
   */
  verbose(label: string, value: any): void {
    if (this.getDisplayLevel() >= 2) {
      const formattedValue = typeof value === 'object'
        ? JSON.stringify(value, null, 2).split('\n').map((line, i) =>
            i === 0 ? line : `     ${line}`
          ).join('\n')
        : value;
      console.log(chalk.blue(`  ${label}:`), formattedValue);
    }
  }

  /**
   * Level 3: Debug - system internals, SQL, vectors
   */
  debug(category: string, data: any): void {
    if (this.getDisplayLevel() >= 3) {
      const formattedData = typeof data === 'object'
        ? JSON.stringify(data, null, 2).split('\n').map((line, i) =>
            i === 0 ? line : `       ${line}`
          ).join('\n')
        : data;
      console.log(chalk.magenta(`  [${category}]`), formattedData);
    }
  }

  /**
   * Create a spinner with appropriate styling
   */
  spinner(text: string, level: DisplayLevel = 0): Ora {
    // Only show spinner at level 0 and 1 (compact/thinking)
    // At verbose/debug, prefer detailed output
    const showSpinner = this.getDisplayLevel() <= 1;

    return ora({
      text,
      spinner: 'dots',
      color: 'cyan',
      isEnabled: showSpinner
    });
  }

  /**
   * Success message at appropriate level
   */
  success(message: string, details?: any): void {
    const level = this.getDisplayLevel();

    if (level === 0) {
      console.log(chalk.green(`✓ ${message}`));
    } else if (level === 1) {
      console.log(chalk.green(`✓ ${message}`));
      if (details) {
        console.log(chalk.dim(`  ${details}`));
      }
    } else {
      console.log(chalk.green(`✓ ${message}`));
      if (details) {
        this.verbose('Details', details);
      }
    }
  }

  /**
   * Error message at appropriate level
   */
  error(message: string, error?: Error): void {
    const level = this.getDisplayLevel();

    console.log(chalk.red(`✗ ${message}`));

    if (error) {
      if (level >= 2) {
        console.log(chalk.red(`  ${error.message}`));
      }
      if (level >= 3 && error.stack) {
        console.log(chalk.dim(error.stack));
      }
    }
  }

  /**
   * Warning message
   */
  warn(message: string): void {
    console.log(chalk.yellow(`⚠ ${message}`));
  }

  /**
   * Info message (only shown at thinking+ levels)
   */
  info(message: string): void {
    if (this.getDisplayLevel() >= 1) {
      console.log(chalk.cyan(`ℹ ${message}`));
    }
  }

  /**
   * Show timing information at appropriate level
   */
  timing(label: string, ms: number): void {
    const level = this.getDisplayLevel();

    if (level === 0) {
      // Don't show timing at compact level
      return;
    } else if (level === 1) {
      console.log(chalk.dim(`  ⏱ ${label}: ${ms}ms`));
    } else {
      this.verbose(`Timing: ${label}`, `${ms}ms`);
    }
  }
}

/**
 * Render terminal sigil ASCII art
 */
export function renderSigil(size: 'small' | 'medium' | 'large' = 'small'): string {
  const sigilPath = path.join(__dirname, `../../electron/ascii/sigil-${size}.txt`);
  try {
    return fs.readFileSync(sigilPath, 'utf-8');
  } catch {
    return '⦿'; // Fallback
  }
}

/**
 * Display header with sigil
 */
export function displayHeader(disclosure: ProgressiveDisclosure, title: string): void {
  const level = disclosure.getDisplayLevel();

  if (level === 0) {
    // Compact: just sigil
    console.log(chalk.cyan(renderSigil('small')) + ' ' + chalk.white(title));
  } else if (level === 1) {
    // Thinking: small sigil + hint
    console.log(chalk.cyan(renderSigil('small')) + ' ' + chalk.white(title));
    console.log(chalk.dim('Press Ctrl+O to toggle thinking mode'));
  } else {
    // Verbose/Debug: full header
    console.log(chalk.cyan(renderSigil('medium')));
    console.log(chalk.white.bold(title));
    console.log(chalk.dim('Display level: ' + level + ' | Ctrl+O toggles thinking'));
    console.log();
  }
}
