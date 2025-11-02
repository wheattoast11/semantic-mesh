/**
 * SessionManager - Room lifecycle management for ZeroServer
 *
 * Manages persistent work contexts (sessions) that survive disconnections.
 * Each session represents a long-lived coding context with automatic timeout,
 * archival, and snapshot capabilities.
 */

import type { RoomManager } from '../core/room-manager.js';
import type { RoomData, RoomMetadata } from '../core/room-manager.js';
import type { Mesh } from '../core/mesh.js';
import {
  ValidationError,
  StorageError,
  withErrorContext,
  withTimeout,
} from '../core/errors.js';

/**
 * Session status lifecycle states
 */
export type SessionStatus = 'active' | 'idle' | 'archived';

/**
 * Session metadata with lifecycle tracking
 */
export interface SessionMetadata {
  id: string;
  userId: string;
  projectPath: string;
  roomId: string;
  created_at: Date;
  last_accessed: Date;
  status: SessionStatus;
  metadata?: Record<string, any>;
}

/**
 * Full session snapshot for backup/restore
 */
export interface SessionSnapshot {
  session: SessionMetadata;
  room: RoomData;
  version: string; // Schema version for migration compatibility
  exported_at: Date;
}

/**
 * Configuration for session creation
 */
export interface SessionConfig {
  userId: string;
  projectPath: string;
  metadata?: Record<string, any>;
}

/**
 * Manager configuration
 */
export interface SessionManagerConfig {
  idleTimeout?: number; // Milliseconds, default: 24 hours
  cleanupInterval?: number; // Milliseconds, default: 1 hour
  autoCleanup?: boolean; // Default: true
}

/**
 * Registry entry stored in database
 */
interface SessionRegistryEntry {
  id: string;
  user_id: string;
  project_path: string;
  room_id: string;
  created_at: Date;
  last_accessed: Date;
  status: SessionStatus;
  metadata: Record<string, any>;
}

/**
 * SessionManager - Handles room lifecycle for ZeroServer
 *
 * Features:
 * - Create/resume sessions with automatic room management
 * - Idle timeout and auto-archival
 * - Full session export/import for backups
 * - Periodic cleanup of stale sessions
 * - Survives server restarts via persistent registry
 */
export class SessionManager {
  private roomManager: RoomManager;
  private config: Required<SessionManagerConfig>;
  private cleanupTimer: NodeJS.Timeout | null = null;
  private registryInitialized: boolean = false;

  // Schema version for backward compatibility
  private static readonly SNAPSHOT_VERSION = '1.0.0';

  constructor(roomManager: RoomManager, config: SessionManagerConfig = {}) {
    this.roomManager = roomManager;
    this.config = {
      idleTimeout: config.idleTimeout || 24 * 60 * 60 * 1000, // 24 hours
      cleanupInterval: config.cleanupInterval || 60 * 60 * 1000, // 1 hour
      autoCleanup: config.autoCleanup ?? true,
    };
  }

  /**
   * Initialize session manager and start cleanup timer
   */
  async initialize(): Promise<void> {
    return withErrorContext(async () => {
      await this.initializeRegistry();

      if (this.config.autoCleanup) {
        this.startCleanupTimer();
      }

      console.log('SessionManager initialized', {
        idleTimeout: this.config.idleTimeout,
        cleanupInterval: this.config.cleanupInterval,
      });
    }, 'SessionManager initialization', StorageError);
  }

  /**
   * Create new session with dedicated room
   */
  async createSession(config: SessionConfig): Promise<SessionMetadata> {
    return withErrorContext(async () => {
      const { userId, projectPath, metadata = {} } = config;

      // Validate inputs
      if (!userId || typeof userId !== 'string') {
        throw new ValidationError('userId must be a non-empty string', { userId });
      }
      if (!projectPath || typeof projectPath !== 'string') {
        throw new ValidationError('projectPath must be a non-empty string', { projectPath });
      }

      await this.initializeRegistry();

      // Generate session ID
      const sessionId = this.generateSessionId();
      const roomId = `session-${sessionId}`;

      // Create room via RoomManager
      const mesh = await this.roomManager.getOrCreateRoom({
        roomId,
        userId,
        projectPath,
        metadata: {
          sessionId,
          ...metadata,
        },
      });

      // Store session metadata in registry
      const session: SessionMetadata = {
        id: sessionId,
        userId,
        projectPath,
        roomId,
        created_at: new Date(),
        last_accessed: new Date(),
        status: 'active',
        metadata,
      };

      await this.storeSessionMetadata(session);

      console.log(`Session created: ${sessionId} for user ${userId}`);
      return session;
    }, 'Session creation', StorageError);
  }

  /**
   * Resume existing session
   */
  async resumeSession(sessionId: string): Promise<SessionMetadata> {
    return withErrorContext(async () => {
      if (!sessionId || typeof sessionId !== 'string') {
        throw new ValidationError('sessionId must be a non-empty string', { sessionId });
      }

      await this.initializeRegistry();

      // Get session metadata from registry
      const session = await this.getSessionMetadata(sessionId);
      if (!session) {
        throw new ValidationError('Session not found', { sessionId });
      }

      // Check if session is archived
      if (session.status === 'archived') {
        throw new ValidationError('Cannot resume archived session', { sessionId });
      }

      // Update last_accessed and status
      session.last_accessed = new Date();
      session.status = 'active';
      await this.storeSessionMetadata(session);

      // Ensure room is loaded
      await this.roomManager.getOrCreateRoom({
        roomId: session.roomId,
        userId: session.userId,
        projectPath: session.projectPath,
        metadata: session.metadata,
      });

      console.log(`Session resumed: ${sessionId}`);
      return session;
    }, 'Session resume', StorageError);
  }

  /**
   * Close session gracefully (persist state, mark idle)
   */
  async closeSession(sessionId: string): Promise<void> {
    return withErrorContext(async () => {
      if (!sessionId || typeof sessionId !== 'string') {
        throw new ValidationError('sessionId must be a non-empty string', { sessionId });
      }

      await this.initializeRegistry();

      const session = await this.getSessionMetadata(sessionId);
      if (!session) {
        throw new ValidationError('Session not found', { sessionId });
      }

      // Update status to idle
      session.status = 'idle';
      session.last_accessed = new Date();
      await this.storeSessionMetadata(session);

      // Close room (but keep data)
      await this.roomManager.closeRoom(session.roomId);

      console.log(`Session closed: ${sessionId}`);
    }, 'Session close', StorageError);
  }

  /**
   * Archive session (move to cold storage after timeout)
   */
  async archiveSession(sessionId: string): Promise<void> {
    return withErrorContext(async () => {
      if (!sessionId || typeof sessionId !== 'string') {
        throw new ValidationError('sessionId must be a non-empty string', { sessionId });
      }

      await this.initializeRegistry();

      const session = await this.getSessionMetadata(sessionId);
      if (!session) {
        throw new ValidationError('Session not found', { sessionId });
      }

      // Update status to archived
      session.status = 'archived';
      session.last_accessed = new Date();
      await this.storeSessionMetadata(session);

      // Close room
      await this.roomManager.closeRoom(session.roomId);

      console.log(`Session archived: ${sessionId}`);
    }, 'Session archive', StorageError);
  }

  /**
   * Delete session permanently (DESTRUCTIVE)
   */
  async deleteSession(sessionId: string): Promise<void> {
    return withErrorContext(async () => {
      if (!sessionId || typeof sessionId !== 'string') {
        throw new ValidationError('sessionId must be a non-empty string', { sessionId });
      }

      await this.initializeRegistry();

      const session = await this.getSessionMetadata(sessionId);
      if (!session) {
        throw new ValidationError('Session not found', { sessionId });
      }

      // Delete room and all data
      await this.roomManager.deleteRoom(session.roomId);

      // Remove from registry
      const registryDb = await this.getRegistryDatabase();
      await registryDb.query('DELETE FROM session_registry WHERE id = $1', [sessionId]);

      console.log(`Session deleted: ${sessionId}`);
    }, 'Session deletion', StorageError);
  }

  /**
   * Export session to snapshot for backup
   */
  async exportSession(sessionId: string): Promise<SessionSnapshot> {
    return withErrorContext(async () => {
      if (!sessionId || typeof sessionId !== 'string') {
        throw new ValidationError('sessionId must be a non-empty string', { sessionId });
      }

      await this.initializeRegistry();

      const session = await this.getSessionMetadata(sessionId);
      if (!session) {
        throw new ValidationError('Session not found', { sessionId });
      }

      // Export room data via RoomManager
      const room = await withTimeout(
        this.roomManager.exportRoom(session.roomId),
        120000, // 2 minutes
        'room export'
      );

      const snapshot: SessionSnapshot = {
        session,
        room,
        version: SessionManager.SNAPSHOT_VERSION,
        exported_at: new Date(),
      };

      console.log(`Session exported: ${sessionId}`);
      return snapshot;
    }, 'Session export', StorageError);
  }

  /**
   * Import session from snapshot
   */
  async importSession(snapshot: SessionSnapshot): Promise<string> {
    return withErrorContext(async () => {
      // Validate snapshot
      if (!snapshot.session || !snapshot.room) {
        throw new ValidationError('Invalid snapshot: missing session or room data', {});
      }

      // Check version compatibility
      if (snapshot.version !== SessionManager.SNAPSHOT_VERSION) {
        console.warn(
          `Snapshot version mismatch: ${snapshot.version} (expected ${SessionManager.SNAPSHOT_VERSION})`
        );
        // Could add migration logic here
      }

      await this.initializeRegistry();

      const { session, room } = snapshot;

      // Generate new session ID to avoid conflicts
      const newSessionId = this.generateSessionId();
      const newRoomId = `session-${newSessionId}`;

      // Import room data
      await withTimeout(
        this.roomManager.importRoom(room, false),
        120000, // 2 minutes
        'room import'
      );

      // Store session metadata with new ID
      const newSession: SessionMetadata = {
        ...session,
        id: newSessionId,
        roomId: newRoomId,
        created_at: new Date(),
        last_accessed: new Date(),
        status: 'active',
      };

      await this.storeSessionMetadata(newSession);

      console.log(`Session imported with new ID: ${newSessionId}`);
      return newSessionId;
    }, 'Session import', StorageError);
  }

  /**
   * List all sessions for a user
   */
  async listSessions(userId?: string): Promise<SessionMetadata[]> {
    return withErrorContext(async () => {
      await this.initializeRegistry();

      const registryDb = await this.getRegistryDatabase();
      const query = userId
        ? 'SELECT * FROM session_registry WHERE user_id = $1 ORDER BY last_accessed DESC'
        : 'SELECT * FROM session_registry ORDER BY last_accessed DESC';

      const params = userId ? [userId] : [];
      const result = await registryDb.query(query, params);

      return result.rows.map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        projectPath: row.project_path,
        roomId: row.room_id,
        created_at: row.created_at,
        last_accessed: row.last_accessed,
        status: row.status,
        metadata: row.metadata,
      }));
    }, 'List sessions', StorageError);
  }

  /**
   * Get session metadata by ID
   */
  async getSessionMetadata(sessionId: string): Promise<SessionMetadata | null> {
    const registryDb = await this.getRegistryDatabase();
    const result = await registryDb.query(
      'SELECT * FROM session_registry WHERE id = $1',
      [sessionId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const row: any = result.rows[0];
    return {
      id: row.id,
      userId: row.user_id,
      projectPath: row.project_path,
      roomId: row.room_id,
      created_at: row.created_at,
      last_accessed: row.last_accessed,
      status: row.status,
      metadata: row.metadata,
    };
  }

  /**
   * Stop cleanup timer
   */
  async shutdown(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    console.log('SessionManager shutdown');
  }

  // Private methods

  /**
   * Initialize session registry database
   */
  private async initializeRegistry(): Promise<void> {
    if (this.registryInitialized) {
      return;
    }

    const registryDb = await this.getRegistryDatabase();

    // Create session_registry table if not exists
    await registryDb.exec(`
      CREATE TABLE IF NOT EXISTS session_registry (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        project_path TEXT NOT NULL,
        room_id TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_accessed TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'idle', 'archived')),
        metadata JSONB DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS idx_session_user_id ON session_registry(user_id);
      CREATE INDEX IF NOT EXISTS idx_session_status ON session_registry(status);
      CREATE INDEX IF NOT EXISTS idx_session_last_accessed ON session_registry(last_accessed DESC);
    `);

    this.registryInitialized = true;
    console.log('Session registry initialized');
  }

  /**
   * Get registry database (piggyback on RoomManager's registry)
   */
  private async getRegistryDatabase(): Promise<Mesh> {
    // Use a special system room for session registry
    return this.roomManager.getOrCreateRoom({
      roomId: '__session_registry__',
      metadata: { system: true },
    });
  }

  /**
   * Store or update session metadata in registry
   */
  private async storeSessionMetadata(session: SessionMetadata): Promise<void> {
    const registryDb = await this.getRegistryDatabase();

    await registryDb.query(
      `
      INSERT INTO session_registry (id, user_id, project_path, room_id, created_at, last_accessed, status, metadata)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (id) DO UPDATE
      SET last_accessed = EXCLUDED.last_accessed,
          status = EXCLUDED.status,
          metadata = EXCLUDED.metadata
      `,
      [
        session.id,
        session.userId,
        session.projectPath,
        session.roomId,
        session.created_at,
        session.last_accessed,
        session.status,
        JSON.stringify(session.metadata || {}),
      ]
    );
  }

  /**
   * Start periodic cleanup timer
   */
  private startCleanupTimer(): void {
    if (this.cleanupTimer) {
      return; // Already running
    }

    this.cleanupTimer = setInterval(async () => {
      try {
        await this.runCleanup();
      } catch (error) {
        console.error('Session cleanup error:', error);
      }
    }, this.config.cleanupInterval);

    console.log(`Session cleanup timer started (interval: ${this.config.cleanupInterval}ms)`);
  }

  /**
   * Run cleanup: archive idle sessions past timeout
   */
  private async runCleanup(): Promise<void> {
    await this.initializeRegistry();

    const cutoffTime = new Date(Date.now() - this.config.idleTimeout);
    const registryDb = await this.getRegistryDatabase();

    // Find sessions that are idle and past timeout
    const result = await registryDb.query(
      `SELECT * FROM session_registry
       WHERE status = 'idle' AND last_accessed < $1`,
      [cutoffTime]
    );

    const expiredSessions: any[] = result.rows;

    if (expiredSessions.length === 0) {
      console.log('No sessions to archive');
      return;
    }

    console.log(`Archiving ${expiredSessions.length} expired sessions`);

    for (const session of expiredSessions) {
      try {
        await this.archiveSession(session.id);
      } catch (error) {
        console.error(`Failed to archive session ${session.id}:`, error);
      }
    }
  }

  /**
   * Generate unique session ID
   */
  private generateSessionId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 9);
    return `${timestamp}-${random}`;
  }
}
