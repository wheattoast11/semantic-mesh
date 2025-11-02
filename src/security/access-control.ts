/**
 * Access control and authorization for multi-tenant rooms
 */

import { ValidationError } from '../core/errors.js';
import type { WebSocket } from 'ws';

/**
 * Session data attached to WebSocket
 */
export interface Session {
  id: string;
  roomId: string;
  userId?: string;
  createdAt: Date;
  lastActivity: Date;
  permissions: Set<Permission>;
}

/**
 * Permission types
 */
export enum Permission {
  READ = 'read',
  WRITE = 'write',
  DELETE = 'delete',
  ADMIN = 'admin',
}

/**
 * WebSocket with session
 */
export interface AuthenticatedWebSocket extends WebSocket {
  session?: Session;
}

/**
 * Access control manager
 */
export class AccessControl {
  private sessions = new Map<string, Session>();
  private roomOwners = new Map<string, string>(); // roomId -> userId

  /**
   * Create a new session for a WebSocket connection
   */
  createSession(ws: AuthenticatedWebSocket, roomId: string, userId?: string): Session {
    const session: Session = {
      id: this.generateSessionId(),
      roomId,
      userId,
      createdAt: new Date(),
      lastActivity: new Date(),
      permissions: new Set([Permission.READ, Permission.WRITE]),
    };

    // Check if user is room owner
    if (userId) {
      const owner = this.roomOwners.get(roomId);
      if (!owner) {
        // First user in room becomes owner
        this.roomOwners.set(roomId, userId);
        session.permissions.add(Permission.ADMIN);
        session.permissions.add(Permission.DELETE);
      } else if (owner === userId) {
        // Existing owner
        session.permissions.add(Permission.ADMIN);
        session.permissions.add(Permission.DELETE);
      }
    }

    this.sessions.set(session.id, session);
    ws.session = session;

    return session;
  }

  /**
   * Get session from WebSocket
   */
  getSession(ws: AuthenticatedWebSocket): Session | undefined {
    return ws.session;
  }

  /**
   * Validate session exists
   */
  requireSession(ws: AuthenticatedWebSocket): Session {
    const session = ws.session;
    if (!session) {
      throw new ValidationError('No session found. Authentication required.');
    }

    // Update last activity
    session.lastActivity = new Date();

    return session;
  }

  /**
   * Check if session has permission
   */
  hasPermission(session: Session, permission: Permission): boolean {
    return session.permissions.has(permission) || session.permissions.has(Permission.ADMIN);
  }

  /**
   * Require permission or throw error
   */
  requirePermission(session: Session, permission: Permission, action: string): void {
    if (!this.hasPermission(session, permission)) {
      throw new ValidationError(
        `Permission denied: ${action} requires ${permission} permission`
      );
    }
  }

  /**
   * Check if session can access room
   */
  canAccessRoom(session: Session, roomId: string): boolean {
    return session.roomId === roomId;
  }

  /**
   * Require room access or throw error
   */
  requireRoomAccess(session: Session, roomId: string): void {
    if (!this.canAccessRoom(session, roomId)) {
      throw new ValidationError(
        `Access denied: Cannot access room ${roomId} from session in room ${session.roomId}`
      );
    }
  }

  /**
   * Switch session to different room (if permitted)
   */
  switchRoom(session: Session, newRoomId: string): void {
    // Update session
    session.roomId = newRoomId;
    session.lastActivity = new Date();

    // Reset permissions (will need to re-check ownership)
    session.permissions = new Set([Permission.READ, Permission.WRITE]);

    if (session.userId) {
      const owner = this.roomOwners.get(newRoomId);
      if (!owner) {
        this.roomOwners.set(newRoomId, session.userId);
        session.permissions.add(Permission.ADMIN);
        session.permissions.add(Permission.DELETE);
      } else if (owner === session.userId) {
        session.permissions.add(Permission.ADMIN);
        session.permissions.add(Permission.DELETE);
      }
    }
  }

  /**
   * Destroy session
   */
  destroySession(ws: AuthenticatedWebSocket): void {
    const session = ws.session;
    if (session) {
      this.sessions.delete(session.id);
      delete ws.session;
    }
  }

  /**
   * Clean up expired sessions
   */
  cleanupExpiredSessions(maxIdleMs: number = 3600000): void {
    const now = Date.now();
    for (const [id, session] of this.sessions.entries()) {
      const idleTime = now - session.lastActivity.getTime();
      if (idleTime > maxIdleMs) {
        this.sessions.delete(id);
      }
    }
  }

  /**
   * Get active sessions for a room
   */
  getRoomSessions(roomId: string): Session[] {
    return Array.from(this.sessions.values()).filter(s => s.roomId === roomId);
  }

  /**
   * Get session count
   */
  getSessionCount(): number {
    return this.sessions.size;
  }

  private generateSessionId(): string {
    return `session-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }
}

/**
 * Rate limiting for operations
 */
export class OperationRateLimiter {
  private operations = new Map<string, number[]>(); // sessionId -> timestamps

  constructor(
    private maxOperations: number,
    private windowMs: number
  ) {}

  /**
   * Check if operation is allowed
   */
  checkLimit(sessionId: string): boolean {
    const now = Date.now();
    const timestamps = this.operations.get(sessionId) || [];

    // Remove old timestamps
    const recent = timestamps.filter(ts => now - ts < this.windowMs);

    if (recent.length >= this.maxOperations) {
      return false;
    }

    // Add new timestamp
    recent.push(now);
    this.operations.set(sessionId, recent);

    return true;
  }

  /**
   * Get remaining operations
   */
  getRemaining(sessionId: string): number {
    const now = Date.now();
    const timestamps = this.operations.get(sessionId) || [];
    const recent = timestamps.filter(ts => now - ts < this.windowMs);
    return Math.max(0, this.maxOperations - recent.length);
  }

  /**
   * Reset limit for session
   */
  reset(sessionId: string): void {
    this.operations.delete(sessionId);
  }

  /**
   * Cleanup old entries
   */
  cleanup(): void {
    const now = Date.now();
    for (const [sessionId, timestamps] of this.operations.entries()) {
      const recent = timestamps.filter(ts => now - ts < this.windowMs);
      if (recent.length === 0) {
        this.operations.delete(sessionId);
      } else {
        this.operations.set(sessionId, recent);
      }
    }
  }
}

/**
 * Audit logger for security events
 */
export class SecurityAuditLogger {
  private logs: SecurityEvent[] = [];

  log(event: SecurityEvent): void {
    this.logs.push({
      ...event,
      timestamp: new Date(),
    });

    // Also log to console in production
    if (event.severity === 'critical' || event.severity === 'high') {
      console.error('[SECURITY]', event);
    } else if (event.severity === 'medium') {
      console.warn('[SECURITY]', event);
    }
  }

  getLogs(options?: {
    severity?: SecurityEventSeverity;
    type?: string;
    since?: Date;
    limit?: number;
  }): SecurityEvent[] {
    let filtered = this.logs;

    if (options?.severity) {
      filtered = filtered.filter(e => e.severity === options.severity);
    }

    if (options?.type) {
      filtered = filtered.filter(e => e.type === options.type);
    }

    if (options?.since) {
      filtered = filtered.filter(e => e.timestamp >= options.since!);
    }

    if (options?.limit) {
      filtered = filtered.slice(-options.limit);
    }

    return filtered;
  }

  clear(): void {
    this.logs = [];
  }
}

export type SecurityEventSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface SecurityEvent {
  type: string;
  severity: SecurityEventSeverity;
  sessionId?: string;
  userId?: string;
  roomId?: string;
  details: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}
