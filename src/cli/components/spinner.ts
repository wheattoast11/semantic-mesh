import ora, { Ora } from 'ora';

export interface SpinnerOptions {
  text: string;
  prefixText?: string;
  color?: 'cyan' | 'green' | 'yellow' | 'red' | 'blue' | 'magenta';
  silent?: boolean;
}

export class Spinner {
  private spinner: Ora | null = null;
  private silent: boolean;

  constructor(options: SpinnerOptions) {
    this.silent = options.silent || false;

    if (!this.silent) {
      this.spinner = ora({
        text: options.text,
        prefixText: options.prefixText,
        color: options.color || 'cyan'
      });
    }
  }

  start(): this {
    if (this.spinner) {
      this.spinner.start();
    }
    return this;
  }

  succeed(text?: string): void {
    if (this.spinner) {
      if (text) {
        this.spinner.succeed(text);
      } else {
        this.spinner.succeed();
      }
    }
  }

  fail(text?: string): void {
    if (this.spinner) {
      if (text) {
        this.spinner.fail(text);
      } else {
        this.spinner.fail();
      }
    }
  }

  warn(text?: string): void {
    if (this.spinner) {
      if (text) {
        this.spinner.warn(text);
      } else {
        this.spinner.warn();
      }
    }
  }

  info(text?: string): void {
    if (this.spinner) {
      if (text) {
        this.spinner.info(text);
      } else {
        this.spinner.info();
      }
    }
  }

  stop(): void {
    if (this.spinner) {
      this.spinner.stop();
    }
  }

  clear(): void {
    if (this.spinner) {
      this.spinner.clear();
    }
  }

  updateText(text: string): void {
    if (this.spinner) {
      this.spinner.text = text;
    }
  }

  updateColor(color: 'cyan' | 'green' | 'yellow' | 'red' | 'blue' | 'magenta'): void {
    if (this.spinner) {
      this.spinner.color = color;
    }
  }
}

export function createSpinner(options: SpinnerOptions): Spinner {
  return new Spinner(options);
}

export async function withSpinner<T>(
  options: SpinnerOptions,
  fn: () => Promise<T>
): Promise<T> {
  const spinner = createSpinner(options).start();
  try {
    const result = await fn();
    spinner.succeed();
    return result;
  } catch (error) {
    spinner.fail();
    throw error;
  }
}
