// Custom error classes for semantic-mesh

export class SemanticMeshError extends Error {
  readonly code: string;
  readonly details?: any;

  constructor(message: string, code: string, details?: any) {
    super(message);
    this.name = 'SemanticMeshError';
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class InitializationError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'INITIALIZATION_ERROR', details);
    this.name = 'InitializationError';
  }
}

export class StorageError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'STORAGE_ERROR', details);
    this.name = 'StorageError';
  }
}

export class EmbeddingError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'EMBEDDING_ERROR', details);
    this.name = 'EmbeddingError';
  }
}

export class AgentError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'AGENT_ERROR', details);
    this.name = 'AgentError';
  }
}

export class TaskClaimError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'TASK_CLAIM_ERROR', details);
    this.name = 'TaskClaimError';
  }
}

export class ValidationError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'VALIDATION_ERROR', details);
    this.name = 'ValidationError';
  }
}

export class TimeoutError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'TIMEOUT_ERROR', details);
    this.name = 'TimeoutError';
  }
}

export class ConvergenceError extends SemanticMeshError {
  constructor(message: string, details?: any) {
    super(message, 'CONVERGENCE_ERROR', details);
    this.name = 'ConvergenceError';
  }
}

/**
 * Validates if a string is a valid UUID v4
 */
export function isValidUUID(uuid: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

/**
 * Wraps a promise with a timeout
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  operationName: string
): Promise<T> {
  let timeoutHandle: NodeJS.Timeout;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(new TimeoutError(
        `Operation '${operationName}' timed out after ${timeoutMs}ms`,
        { timeoutMs, operationName }
      ));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([promise, timeoutPromise]);
    clearTimeout(timeoutHandle!);
    return result;
  } catch (error) {
    clearTimeout(timeoutHandle!);
    throw error;
  }
}

/**
 * Type for error classes that accept (message, details?)
 */
type ErrorConstructor = new (message: string, details?: any) => SemanticMeshError;

/**
 * Wraps a function call with error context
 */
export async function withErrorContext<T>(
  fn: () => Promise<T>,
  context: string,
  ErrorClass: ErrorConstructor = class extends SemanticMeshError {
    constructor(message: string, details?: any) {
      super(message, 'UNKNOWN_ERROR', details);
    }
  }
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof SemanticMeshError) {
      throw error;
    }

    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;

    const details = {
      originalError: error,
      stack: stack || 'No stack trace available'
    };

    throw new ErrorClass(
      `${context}: ${message}`,
      details
    );
  }
}
