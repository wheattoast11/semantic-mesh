// Production-ready retry logic with exponential backoff and jitter
// Implements reliable error recovery for distributed systems

/**
 * Configuration for retry behavior
 */
export interface RetryPolicy {
  /** Maximum number of retry attempts */
  maxRetries: number;
  /** Initial backoff duration in milliseconds */
  initialBackoffMs: number;
  /** Maximum backoff duration in milliseconds (cap for exponential growth) */
  maxBackoffMs: number;
  /** Predicate to determine if an error should trigger a retry */
  retryableErrors?: (error: Error) => boolean;
  /** Multiplier for exponential backoff (default: 2) */
  backoffMultiplier?: number;
  /** Amount of jitter to add (0-1, default: 0.1 for 10%) */
  jitterFactor?: number;
  /** Optional callback for retry events */
  onRetry?: (error: Error, attempt: number, delayMs: number) => void;
}

/**
 * Default retry policy for general operations
 */
export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 3,
  initialBackoffMs: 100,
  maxBackoffMs: 10000,
  backoffMultiplier: 2,
  jitterFactor: 0.1,
  retryableErrors: isRetryableError,
};

/**
 * Aggressive retry policy for critical operations
 */
export const AGGRESSIVE_RETRY_POLICY: RetryPolicy = {
  maxRetries: 5,
  initialBackoffMs: 50,
  maxBackoffMs: 5000,
  backoffMultiplier: 1.5,
  jitterFactor: 0.2,
  retryableErrors: isRetryableError,
};

/**
 * Conservative retry policy for expensive operations
 */
export const CONSERVATIVE_RETRY_POLICY: RetryPolicy = {
  maxRetries: 2,
  initialBackoffMs: 500,
  maxBackoffMs: 30000,
  backoffMultiplier: 3,
  jitterFactor: 0.1,
  retryableErrors: isRetryableError,
};

/**
 * Determines if an error should trigger a retry
 * By default, retries on network errors, timeouts, and transient failures
 */
export function isRetryableError(error: Error): boolean {
  const message = error.message.toLowerCase();
  const name = error.name.toLowerCase();

  // Network errors
  if (
    message.includes('fetch failed') ||
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('econnreset') ||
    message.includes('econnrefused') ||
    message.includes('socket hang up')
  ) {
    return true;
  }

  // Transient API errors
  if (
    message.includes('rate limit') ||
    message.includes('too many requests') ||
    message.includes('503') ||
    message.includes('502') ||
    message.includes('504') ||
    message.includes('temporarily unavailable')
  ) {
    return true;
  }

  // Database transient errors
  if (
    message.includes('deadlock') ||
    message.includes('lock timeout') ||
    message.includes('connection') ||
    name.includes('databaseerror')
  ) {
    return true;
  }

  // Circuit breaker open state is retryable after timeout
  if (message.includes('circuit breaker open')) {
    return true;
  }

  return false;
}

/**
 * Executes a function with exponential backoff retry logic
 *
 * @param fn - Async function to execute
 * @param policy - Retry policy configuration
 * @returns Promise resolving to function result
 * @throws Last error if all retries exhausted
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  policy: RetryPolicy = DEFAULT_RETRY_POLICY
): Promise<T> {
  const {
    maxRetries,
    initialBackoffMs,
    maxBackoffMs,
    backoffMultiplier = 2,
    jitterFactor = 0.1,
    retryableErrors = isRetryableError,
    onRetry,
  } = policy;

  let lastError: Error;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      // Don't retry if this is the last attempt
      if (attempt === maxRetries) {
        break;
      }

      // Check if error is retryable
      if (!retryableErrors(lastError)) {
        throw lastError;
      }

      // Calculate backoff with exponential growth
      const exponentialDelay = Math.min(
        initialBackoffMs * Math.pow(backoffMultiplier, attempt),
        maxBackoffMs
      );

      // Add jitter to prevent thundering herd
      const jitter = exponentialDelay * jitterFactor * (Math.random() - 0.5) * 2;
      const delayMs = Math.max(0, exponentialDelay + jitter);

      // Log retry attempt
      if (onRetry) {
        onRetry(lastError, attempt + 1, delayMs);
      } else {
        console.warn(
          `Retry attempt ${attempt + 1}/${maxRetries} after ${Math.round(delayMs)}ms due to: ${lastError.message}`
        );
      }

      // Wait before retrying
      await sleep(delayMs);
    }
  }

  // All retries exhausted
  throw new RetryError(
    `Operation failed after ${maxRetries + 1} attempts: ${lastError!.message}`,
    lastError!,
    maxRetries + 1
  );
}

/**
 * Creates a retryable version of an async function
 *
 * @param fn - Function to wrap
 * @param policy - Retry policy
 * @returns Wrapped function with retry logic
 */
export function retryable<TArgs extends any[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  policy: RetryPolicy = DEFAULT_RETRY_POLICY
): (...args: TArgs) => Promise<TResult> {
  return (...args: TArgs) => withRetry(() => fn(...args), policy);
}

/**
 * Error thrown when all retry attempts are exhausted
 */
export class RetryError extends Error {
  constructor(
    message: string,
    public readonly cause: Error,
    public readonly attempts: number
  ) {
    super(message);
    this.name = 'RetryError';
  }
}

/**
 * Sleep utility for backoff delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Retry decorator for class methods (TypeScript decorator support)
 */
export function Retry(policy: RetryPolicy = DEFAULT_RETRY_POLICY) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      return withRetry(() => originalMethod.apply(this, args), policy);
    };

    return descriptor;
  };
}

/**
 * Utility to check if error indicates a need for immediate retry
 */
export function shouldRetryImmediately(error: Error): boolean {
  const message = error.message.toLowerCase();
  return (
    message.includes('deadlock') ||
    message.includes('lock timeout') ||
    message.includes('task already claimed')
  );
}

/**
 * Utility to check if error indicates a need for longer backoff
 */
export function shouldBackoffLonger(error: Error): boolean {
  const message = error.message.toLowerCase();
  return (
    message.includes('rate limit') ||
    message.includes('too many requests') ||
    message.includes('quota exceeded')
  );
}
