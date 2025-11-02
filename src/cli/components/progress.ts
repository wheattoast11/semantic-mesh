import * as cliProgress from 'cli-progress';
import chalk from 'chalk';

export interface ProgressBarOptions {
  total: number;
  format?: string;
  barCompleteChar?: string;
  barIncompleteChar?: string;
  hideCursor?: boolean;
  clearOnComplete?: boolean;
  silent?: boolean;
}

export class ProgressBar {
  private bar: cliProgress.SingleBar | null = null;
  private silent: boolean;

  constructor(options: ProgressBarOptions) {
    this.silent = options.silent || false;

    if (!this.silent) {
      const format = options.format ||
        `{bar} | {percentage}% | {value}/{total} | ETA: {eta}s | {status}`;

      this.bar = new cliProgress.SingleBar({
        format: chalk.cyan(format),
        barCompleteChar: options.barCompleteChar || '\u2588',
        barIncompleteChar: options.barIncompleteChar || '\u2591',
        hideCursor: options.hideCursor !== false,
        clearOnComplete: options.clearOnComplete || false,
        stopOnComplete: true
      }, cliProgress.Presets.shades_classic);
    }
  }

  start(total?: number, startValue: number = 0, payload?: any): void {
    if (this.bar) {
      this.bar.start(total || 100, startValue, payload);
    }
  }

  update(value: number, payload?: any): void {
    if (this.bar) {
      this.bar.update(value, payload);
    }
  }

  increment(delta: number = 1, payload?: any): void {
    if (this.bar) {
      this.bar.increment(delta, payload);
    }
  }

  stop(): void {
    if (this.bar) {
      this.bar.stop();
    }
  }

  setTotal(total: number): void {
    if (this.bar) {
      this.bar.setTotal(total);
    }
  }
}

export function createProgressBar(options: ProgressBarOptions): ProgressBar {
  return new ProgressBar(options);
}

export class MultiProgressBar {
  private container: cliProgress.MultiBar | null = null;
  private bars: Map<string, cliProgress.SingleBar> = new Map();
  private silent: boolean;

  constructor(silent?: boolean) {
    this.silent = silent || false;

    if (!this.silent) {
      this.container = new cliProgress.MultiBar({
        clearOnComplete: false,
        hideCursor: true,
        format: chalk.cyan('{bar} | {name} | {percentage}% | {value}/{total}')
      }, cliProgress.Presets.shades_classic);
    }
  }

  create(name: string, total: number): cliProgress.SingleBar | null {
    if (!this.container) return null;

    const bar = this.container.create(total, 0, { name });
    this.bars.set(name, bar);
    return bar;
  }

  update(name: string, value: number, payload?: any): void {
    const bar = this.bars.get(name);
    if (bar) {
      bar.update(value, payload);
    }
  }

  increment(name: string, delta: number = 1): void {
    const bar = this.bars.get(name);
    if (bar) {
      bar.increment(delta);
    }
  }

  stop(): void {
    if (this.container) {
      this.container.stop();
    }
  }

  remove(name: string): void {
    const bar = this.bars.get(name);
    if (bar && this.container) {
      this.container.remove(bar);
      this.bars.delete(name);
    }
  }
}

export function createMultiProgressBar(silent?: boolean): MultiProgressBar {
  return new MultiProgressBar(silent);
}
