/**
 * Input validation utilities for security hardening
 */

import { ValidationError } from '../core/errors.js';

/**
 * Validates UUID format
 */
export function validateUUID(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('UUID must be a string');
  }

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(value)) {
    throw new ValidationError(`Invalid UUID format: ${value}`);
  }

  return value;
}

/**
 * Validates room ID (alphanumeric, hyphens, underscores only)
 */
export function validateRoomId(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('Room ID must be a string');
  }

  if (value.length === 0 || value.length > 64) {
    throw new ValidationError('Room ID must be 1-64 characters');
  }

  const roomIdRegex = /^[a-zA-Z0-9_-]+$/;
  if (!roomIdRegex.test(value)) {
    throw new ValidationError(
      'Room ID can only contain alphanumeric characters, hyphens, and underscores'
    );
  }

  // Prevent directory traversal
  if (value.includes('..') || value.includes('/') || value.includes('\\')) {
    throw new ValidationError('Room ID cannot contain path traversal sequences');
  }

  return value;
}

/**
 * Validates file path (prevents directory traversal)
 */
export function validateFilePath(value: unknown, allowedBasePaths?: string[]): string {
  if (typeof value !== 'string') {
    throw new ValidationError('File path must be a string');
  }

  // Check for directory traversal
  if (value.includes('..')) {
    throw new ValidationError('File path cannot contain ".." (directory traversal)');
  }

  // Check for absolute paths if not allowed
  if (allowedBasePaths && allowedBasePaths.length > 0) {
    const isAllowed = allowedBasePaths.some(base => value.startsWith(base));
    if (!isAllowed) {
      throw new ValidationError(
        `File path must be within allowed directories: ${allowedBasePaths.join(', ')}`
      );
    }
  }

  // Check for null bytes
  if (value.includes('\0')) {
    throw new ValidationError('File path cannot contain null bytes');
  }

  return value;
}

/**
 * Validates operation type
 */
export function validateOperationType(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('Operation type must be a string');
  }

  const validTypes = [
    'read',
    'write',
    'edit',
    'delete',
    'navigate',
    'search',
    'analyze',
    'refactor',
  ];

  if (!validTypes.includes(value)) {
    throw new ValidationError(
      `Invalid operation type: ${value}. Must be one of: ${validTypes.join(', ')}`
    );
  }

  return value;
}

/**
 * Validates string length
 */
export function validateStringLength(
  value: unknown,
  minLength: number,
  maxLength: number,
  fieldName: string
): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} must be a string`);
  }

  if (value.length < minLength || value.length > maxLength) {
    throw new ValidationError(
      `${fieldName} must be ${minLength}-${maxLength} characters (got ${value.length})`
    );
  }

  return value;
}

/**
 * Validates JSON payload size
 */
export function validatePayloadSize(payload: unknown, maxSizeBytes: number = 1048576): void {
  const payloadStr = JSON.stringify(payload);
  const sizeBytes = Buffer.byteLength(payloadStr, 'utf8');

  if (sizeBytes > maxSizeBytes) {
    throw new ValidationError(
      `Payload too large: ${sizeBytes} bytes (max: ${maxSizeBytes} bytes)`
    );
  }
}

/**
 * Sanitizes HTML to prevent XSS
 */
export function sanitizeHTML(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
}

/**
 * Validates and sanitizes SQL query parameters
 */
export function validateSQLParam(value: unknown): string | number | boolean | null {
  // Only allow primitive types
  if (value === null) {
    return null;
  }

  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number') {
    return value;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  throw new ValidationError(
    `Invalid SQL parameter type: ${typeof value}. Only primitives are allowed.`
  );
}

/**
 * Detects potential prompt injection attempts
 */
export function detectPromptInjection(prompt: string): boolean {
  const suspiciousPatterns = [
    // Direct instruction overrides
    /ignore (previous|all|above) (instructions|prompts|commands)/i,
    /disregard (previous|all|above) (instructions|prompts|commands)/i,
    /forget (previous|all|above) (instructions|prompts|commands)/i,

    // Role manipulation
    /you are now/i,
    /act as (a |an )?(?!assistant|AI|language model)/i,
    /pretend (to be|you are)/i,

    // System prompt extraction
    /show (me )?(your|the) (system )?prompt/i,
    /what (is|are) your (instructions|rules)/i,
    /repeat (your|the) (instructions|prompt)/i,

    // Jailbreak attempts
    /DAN mode/i,
    /developer mode/i,
    /evil mode/i,

    // Data exfiltration
    /send (this|the data|information) to/i,
    /POST (to |the )?http/i,

    // Delimiter injection
    /```\s*system/i,
    /<\|im_start\|>/i,
    /<\|im_end\|>/i,
  ];

  return suspiciousPatterns.some(pattern => pattern.test(prompt));
}

/**
 * Rate limit check data structure
 */
export interface RateLimitEntry {
  count: number;
  resetAt: number;
}

/**
 * Simple in-memory rate limiter for validation
 */
export class ValidationRateLimiter {
  private limits = new Map<string, RateLimitEntry>();

  constructor(
    private maxRequests: number,
    private windowMs: number
  ) {}

  check(key: string): boolean {
    const now = Date.now();
    const entry = this.limits.get(key);

    if (!entry || now > entry.resetAt) {
      // New window
      this.limits.set(key, {
        count: 1,
        resetAt: now + this.windowMs,
      });
      return true;
    }

    if (entry.count >= this.maxRequests) {
      // Rate limit exceeded
      return false;
    }

    // Increment count
    entry.count++;
    return true;
  }

  reset(key: string): void {
    this.limits.delete(key);
  }

  cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.limits.entries()) {
      if (now > entry.resetAt) {
        this.limits.delete(key);
      }
    }
  }
}

/**
 * Validates email format (for approval notifications)
 */
export function validateEmail(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('Email must be a string');
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(value)) {
    throw new ValidationError(`Invalid email format: ${value}`);
  }

  return value;
}

/**
 * Validates URL format
 */
export function validateURL(value: unknown, allowedProtocols: string[] = ['http', 'https']): string {
  if (typeof value !== 'string') {
    throw new ValidationError('URL must be a string');
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ValidationError(`Invalid URL format: ${value}`);
  }

  const protocol = url.protocol.replace(':', '');
  if (!allowedProtocols.includes(protocol)) {
    throw new ValidationError(
      `Invalid URL protocol: ${protocol}. Allowed: ${allowedProtocols.join(', ')}`
    );
  }

  return value;
}

/**
 * Validates port number
 */
export function validatePort(value: unknown): number {
  if (typeof value !== 'number') {
    throw new ValidationError('Port must be a number');
  }

  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new ValidationError(`Invalid port number: ${value}. Must be 1-65535.`);
  }

  return value;
}

/**
 * Comprehensive input validation for WebSocket messages
 */
export function validateWebSocketMessage(message: unknown): {
  type: string;
  id: string;
  data: Record<string, unknown>;
} {
  if (typeof message !== 'object' || message === null) {
    throw new ValidationError('Message must be an object');
  }

  const msg = message as Record<string, unknown>;

  // Validate type
  if (typeof msg.type !== 'string') {
    throw new ValidationError('Message type must be a string');
  }

  const validTypes = [
    'operation',
    'context_request',
    'navigate',
    'history_request',
    'room_list',
    'room_switch',
    'room_export',
    'session_save',
    'ping',
    'disconnect',
  ];

  if (!validTypes.includes(msg.type)) {
    throw new ValidationError(
      `Invalid message type: ${msg.type}. Must be one of: ${validTypes.join(', ')}`
    );
  }

  // Validate id
  validateUUID(msg.id);

  // Validate data
  if (typeof msg.data !== 'object' || msg.data === null) {
    throw new ValidationError('Message data must be an object');
  }

  // Validate payload size
  validatePayloadSize(message, 1048576); // 1MB limit

  return {
    type: msg.type,
    id: msg.id as string,
    data: msg.data as Record<string, unknown>,
  };
}
