/**
 * Middleware - Request processing chain for ZeroServer
 *
 * Provides:
 * - Error handling with proper status codes
 * - Request/response logging
 * - CORS headers for browser clients
 * - Authentication placeholder for room access tokens
 */

import type { IncomingMessage, ServerResponse } from 'http';

export interface MiddlewareRequest extends IncomingMessage {
  params?: Record<string, string>;
  body?: any;
  query?: Record<string, string>;
}

export interface MiddlewareResponse extends ServerResponse {
  json?: (data: any, status?: number) => void;
  error?: (message: string, status?: number, code?: string) => void;
}

export type MiddlewareHandler = (
  req: MiddlewareRequest,
  res: MiddlewareResponse,
  next: () => void
) => void;

/**
 * Error handler middleware - catches and formats errors
 */
export function errorHandler(
  err: Error,
  req: MiddlewareRequest,
  res: MiddlewareResponse,
  next: () => void
): void {
  console.error('[ERROR]', {
    message: err.message,
    stack: err.stack,
    url: req.url,
    method: req.method,
    timestamp: new Date().toISOString()
  });

  const status = (err as any).statusCode || 500;
  const code = (err as any).code || 'INTERNAL_ERROR';

  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    error: {
      message: err.message,
      code,
      status
    }
  }));
}

/**
 * Request logger middleware - logs all incoming requests
 */
export function logger(
  req: MiddlewareRequest,
  res: MiddlewareResponse,
  next: () => void
): void {
  const start = Date.now();

  // Capture response finish
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log('[HTTP]', {
      method: req.method,
      url: req.url,
      status: res.statusCode,
      duration: `${duration}ms`,
      timestamp: new Date().toISOString()
    });
  });

  next();
}

/**
 * CORS middleware - adds Cross-Origin Resource Sharing headers
 */
export function cors(
  req: MiddlewareRequest,
  res: MiddlewareResponse,
  next: () => void
): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400'); // 24 hours

  // Handle preflight OPTIONS request
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  next();
}

/**
 * JSON body parser middleware
 */
export function jsonParser(
  req: MiddlewareRequest,
  res: MiddlewareResponse,
  next: () => void
): void {
  if (req.method === 'POST' || req.method === 'PUT') {
    let body = '';

    req.on('data', (chunk) => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        req.body = body ? JSON.parse(body) : {};
        next();
      } catch (err) {
        const error = new Error('Invalid JSON body') as any;
        error.statusCode = 400;
        error.code = 'INVALID_JSON';
        errorHandler(error, req, res, next);
      }
    });
  } else {
    next();
  }
}

/**
 * Query string parser middleware
 */
export function queryParser(
  req: MiddlewareRequest,
  res: MiddlewareResponse,
  next: () => void
): void {
  if (req.url) {
    const [, queryString] = req.url.split('?');
    if (queryString) {
      req.query = {};
      const pairs = queryString.split('&');
      for (const pair of pairs) {
        const [key, value] = pair.split('=');
        req.query[decodeURIComponent(key)] = decodeURIComponent(value || '');
      }
    }
  }
  next();
}

/**
 * Authentication middleware - validates room access tokens
 *
 * Currently a placeholder - implement token validation when needed
 */
export function authenticate(
  req: MiddlewareRequest,
  res: MiddlewareResponse,
  next: () => void
): void {
  const authHeader = req.headers.authorization;

  // Placeholder: Allow all requests for now
  // TODO: Implement JWT or session-based authentication
  if (!authHeader) {
    // No auth required for now
    next();
    return;
  }

  try {
    // Parse Bearer token
    const token = authHeader.replace('Bearer ', '');

    // Validate token (placeholder)
    if (token) {
      // Token validation logic goes here
      next();
    } else {
      const error = new Error('Invalid authorization token') as any;
      error.statusCode = 401;
      error.code = 'UNAUTHORIZED';
      errorHandler(error, req, res, next);
    }
  } catch (err) {
    const error = new Error('Authentication failed') as any;
    error.statusCode = 401;
    error.code = 'AUTH_FAILED';
    errorHandler(error, req, res, next);
  }
}

/**
 * Response helper methods
 */
export function enhanceResponse(res: MiddlewareResponse): void {
  // Add json() helper
  res.json = function(data: any, status = 200) {
    this.writeHead(status, { 'Content-Type': 'application/json' });
    this.end(JSON.stringify(data));
  };

  // Add error() helper
  res.error = function(message: string, status = 500, code = 'ERROR') {
    this.writeHead(status, { 'Content-Type': 'application/json' });
    this.end(JSON.stringify({
      error: {
        message,
        code,
        status
      }
    }));
  };
}

/**
 * Middleware chain runner
 */
export function runMiddleware(
  middlewares: MiddlewareHandler[],
  req: MiddlewareRequest,
  res: MiddlewareResponse
): Promise<void> {
  return new Promise((resolve, reject) => {
    let index = 0;

    const next = () => {
      if (index >= middlewares.length) {
        resolve();
        return;
      }

      const middleware = middlewares[index++];
      try {
        middleware(req, res, next);
      } catch (err) {
        reject(err);
      }
    };

    next();
  });
}
