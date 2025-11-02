import chalk from 'chalk';
import { Logger } from '../components/logger.js';

export class CLIError extends Error {
  constructor(
    message: string,
    public readonly exitCode: number = 1,
    public readonly suggestions?: string[]
  ) {
    super(message);
    this.name = 'CLIError';
  }
}

export class ValidationError extends CLIError {
  constructor(message: string, suggestions?: string[]) {
    super(message, 2, suggestions);
    this.name = 'ValidationError';
  }
}

export class InitializationError extends CLIError {
  constructor(message: string, suggestions?: string[]) {
    super(message, 1, suggestions);
    this.name = 'InitializationError';
  }
}

export class TaskError extends CLIError {
  constructor(message: string, suggestions?: string[]) {
    super(message, 1, suggestions);
    this.name = 'TaskError';
  }
}

export class AgentError extends CLIError {
  constructor(message: string, suggestions?: string[]) {
    super(message, 1, suggestions);
    this.name = 'AgentError';
  }
}

export function handleError(error: Error | CLIError, logger: Logger, verbose?: boolean): never {
  logger.newline();

  if (error instanceof CLIError) {
    logger.error(error.message);

    if (error.suggestions && error.suggestions.length > 0) {
      logger.newline();
      logger.info('Suggestions:');
      error.suggestions.forEach(suggestion => {
        logger.info(`  - ${suggestion}`);
      });
    }

    if (verbose && error.stack) {
      logger.newline();
      logger.debug('Stack trace:');
      logger.debug(error.stack);
    }

    process.exit(error.exitCode);
  } else {
    logger.error('Unexpected error occurred', error);

    if (verbose && error.stack) {
      logger.newline();
      logger.debug('Stack trace:');
      logger.debug(error.stack);
    }

    logger.newline();
    logger.info('If this error persists, please report it at:');
    logger.info('  https://github.com/terminals-tech/semantic-mesh/issues');

    process.exit(1);
  }
}

export function getCommonErrorSuggestions(error: Error): string[] {
  const suggestions: string[] = [];

  if (error.message.includes('ENOENT') || error.message.includes('not found')) {
    suggestions.push('Check that all required files exist');
    suggestions.push('Ensure you are in the correct directory');
    suggestions.push('Try running "mesh init" to initialize the mesh');
  }

  if (error.message.includes('EACCES') || error.message.includes('permission denied')) {
    suggestions.push('Check file permissions');
    suggestions.push('Try running with appropriate permissions');
  }

  if (error.message.includes('EADDRINUSE') || error.message.includes('port')) {
    suggestions.push('Check if another process is using the port');
    suggestions.push('Try using a different port with --port flag');
  }

  if (error.message.includes('database') || error.message.includes('SQL')) {
    suggestions.push('Check database connection settings');
    suggestions.push('Ensure PGlite is properly initialized');
    suggestions.push('Try reinitializing with "mesh init --force"');
  }

  if (error.message.includes('embedding') || error.message.includes('vector')) {
    suggestions.push('Ensure embedding service is available');
    suggestions.push('Check that @huggingface/transformers is installed');
    suggestions.push('Try using hash-based embeddings as fallback');
  }

  return suggestions;
}

export function wrapError(error: Error, context: string): CLIError {
  const suggestions = getCommonErrorSuggestions(error);

  if (error instanceof CLIError) {
    return error;
  }

  return new CLIError(
    `${context}: ${error.message}`,
    1,
    suggestions.length > 0 ? suggestions : [`Check the error details with --verbose flag`]
  );
}
