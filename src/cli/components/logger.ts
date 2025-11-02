import chalk from 'chalk';
import boxen from 'boxen';
import gradientString from 'gradient-string';

export type LogLevel = 'debug' | 'info' | 'success' | 'warn' | 'error';

export interface LoggerOptions {
  verbose?: boolean;
  quiet?: boolean;
  json?: boolean;
  noColor?: boolean;
}

export class Logger {
  private options: LoggerOptions;

  constructor(options: LoggerOptions = {}) {
    this.options = options;
  }

  private shouldLog(level: LogLevel): boolean {
    if (this.options.quiet && level !== 'error') {
      return false;
    }
    if (!this.options.verbose && level === 'debug') {
      return false;
    }
    return true;
  }

  private format(message: string, level: LogLevel): string {
    if (this.options.noColor) {
      return message;
    }

    switch (level) {
      case 'success':
        return chalk.green(message);
      case 'error':
        return chalk.red(message);
      case 'warn':
        return chalk.yellow(message);
      case 'info':
        return chalk.blue(message);
      case 'debug':
        return chalk.gray(message);
      default:
        return message;
    }
  }

  private getIcon(level: LogLevel): string {
    if (this.options.noColor) {
      return '';
    }

    switch (level) {
      case 'success':
        return chalk.green('✔');
      case 'error':
        return chalk.red('✖');
      case 'warn':
        return chalk.yellow('⚠');
      case 'info':
        return chalk.blue('ℹ');
      case 'debug':
        return chalk.gray('●');
      default:
        return '';
    }
  }

  debug(message: string, data?: any): void {
    if (!this.shouldLog('debug')) return;

    if (this.options.json) {
      console.log(JSON.stringify({ level: 'debug', message, data, timestamp: new Date().toISOString() }));
    } else {
      console.log(`${this.getIcon('debug')} ${this.format(message, 'debug')}`);
      if (data) {
        console.log(chalk.gray(JSON.stringify(data, null, 2)));
      }
    }
  }

  info(message: string, data?: any): void {
    if (!this.shouldLog('info')) return;

    if (this.options.json) {
      console.log(JSON.stringify({ level: 'info', message, data, timestamp: new Date().toISOString() }));
    } else {
      console.log(`${this.getIcon('info')} ${this.format(message, 'info')}`);
      if (data) {
        console.log(chalk.blue(JSON.stringify(data, null, 2)));
      }
    }
  }

  success(message: string, data?: any): void {
    if (!this.shouldLog('success')) return;

    if (this.options.json) {
      console.log(JSON.stringify({ level: 'success', message, data, timestamp: new Date().toISOString() }));
    } else {
      console.log(`${this.getIcon('success')} ${this.format(message, 'success')}`);
      if (data) {
        console.log(chalk.green(JSON.stringify(data, null, 2)));
      }
    }
  }

  warn(message: string, data?: any): void {
    if (!this.shouldLog('warn')) return;

    if (this.options.json) {
      console.log(JSON.stringify({ level: 'warn', message, data, timestamp: new Date().toISOString() }));
    } else {
      console.log(`${this.getIcon('warn')} ${this.format(message, 'warn')}`);
      if (data) {
        console.log(chalk.yellow(JSON.stringify(data, null, 2)));
      }
    }
  }

  error(message: string, error?: Error | any): void {
    if (!this.shouldLog('error')) return;

    if (this.options.json) {
      console.error(JSON.stringify({
        level: 'error',
        message,
        error: error instanceof Error ? {
          name: error.name,
          message: error.message,
          stack: this.options.verbose ? error.stack : undefined
        } : error,
        timestamp: new Date().toISOString()
      }));
    } else {
      console.error(`${this.getIcon('error')} ${this.format(message, 'error')}`);
      if (error) {
        if (error instanceof Error) {
          console.error(chalk.red(error.message));
          if (this.options.verbose && error.stack) {
            console.error(chalk.gray(error.stack));
          }
        } else {
          console.error(chalk.red(JSON.stringify(error, null, 2)));
        }
      }
    }
  }

  box(message: string, options?: { title?: string; type?: 'success' | 'error' | 'warn' | 'info' }): void {
    if (this.options.json || this.options.quiet) return;

    const borderColor = options?.type === 'success' ? 'green' :
                       options?.type === 'error' ? 'red' :
                       options?.type === 'warn' ? 'yellow' :
                       options?.type === 'info' ? 'blue' : 'white';

    console.log(boxen(message, {
      padding: 1,
      margin: 1,
      borderStyle: 'round',
      borderColor,
      title: options?.title,
      titleAlignment: 'center'
    }));
  }

  gradient(message: string): void {
    if (this.options.json || this.options.quiet || this.options.noColor) {
      console.log(message);
    } else {
      console.log(gradientString.pastel.multiline(message));
    }
  }

  table(data: Array<Record<string, any>>, columns?: string[]): void {
    if (this.options.json) {
      console.log(JSON.stringify(data, null, 2));
      return;
    }

    if (data.length === 0) {
      this.info('No data to display');
      return;
    }

    const cols = columns || Object.keys(data[0]);
    const colWidths = cols.map(col => {
      const maxWidth = Math.max(
        col.length,
        ...data.map(row => String(row[col] || '').length)
      );
      return Math.min(maxWidth, 50);
    });

    const header = cols.map((col, i) => col.padEnd(colWidths[i])).join(' | ');
    const separator = colWidths.map(w => '-'.repeat(w)).join('-+-');

    console.log(chalk.bold(header));
    console.log(separator);

    for (const row of data) {
      const line = cols.map((col, i) => {
        const value = String(row[col] || '');
        return value.length > colWidths[i]
          ? value.substring(0, colWidths[i] - 3) + '...'
          : value.padEnd(colWidths[i]);
      }).join(' | ');
      console.log(line);
    }
  }

  newline(): void {
    if (!this.options.json && !this.options.quiet) {
      console.log();
    }
  }
}

export function createLogger(options: LoggerOptions = {}): Logger {
  return new Logger(options);
}
