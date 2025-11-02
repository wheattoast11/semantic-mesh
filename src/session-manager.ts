// Enhanced session management for conversation tracking
import { Mesh } from './core/mesh.js';
import type { Event, Task } from './core/types.js';

export interface SessionState {
  id: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  conversationHistory: Event[];
  currentTask?: Task;
  agentId?: string;
  // Additional session metadata
  metadata: Record<string, any>;
}

export class SessionManager {
  private mesh: Mesh;
  private sessions: Map<string, SessionState> = new Map();
  private cleanupInterval: NodeJS.Timeout | null = null;
  private readonly defaultTTL: number = 3600000;
  private readonly cleanupIntervalMs: number = 300000;

  constructor(mesh: Mesh, ttl?: number) {
    this.mesh = mesh;
    if (ttl !== undefined) {
      this.defaultTTL = ttl;
    }
    this.startAutomaticCleanup();
  }
  
  /**
   * Create a new session
   */
  createSession(userId: string, metadata: Record<string, any> = {}): string {
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const session: SessionState = {
      id: sessionId,
      userId,
      createdAt: new Date(),
      updatedAt: new Date(),
      conversationHistory: [],
      metadata
    };
    
    this.sessions.set(sessionId, session);
    return sessionId;
  }
  
  /**
   * Get session by ID
   */
  getSession(sessionId: string): SessionState | undefined {
    return this.sessions.get(sessionId);
  }
  
  /**
   * Update session with new conversation history
   */
  updateConversationHistory(sessionId: string, event: Event): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.conversationHistory.push(event);
      session.updatedAt = new Date();
    }
  }
  
  /**
   * Update current task in session
   */
  updateCurrentTask(sessionId: string, task: Task): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.currentTask = task;
      session.updatedAt = new Date();
    }
  }
  
  /**
   * Update session metadata
   */
  updateMetadata(sessionId: string, metadata: Record<string, any>): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      Object.assign(session.metadata, metadata);
      session.updatedAt = new Date();
    }
  }
  
  /**
   * Get session summary
   */
  getSessionSummary(sessionId: string): any {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return null;
    }
    
    return {
      id: session.id,
      userId: session.userId,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      conversationHistoryCount: session.conversationHistory.length,
      currentTaskId: session.currentTask?.id,
      metadata: session.metadata
    };
  }
  
  /**
   * End a session and clean up its resources
   */
  async endSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) {
      await this.mesh.emit({
        type: 'session_ended',
        payload: {
          sessionId,
          userId: session.userId,
          duration: Date.now() - session.createdAt.getTime(),
          conversationCount: session.conversationHistory.length,
        },
      });
    }
    this.sessions.delete(sessionId);
  }
  
  /**
   * Get all active sessions
   */
  getActiveSessions(): SessionState[] {
    return Array.from(this.sessions.values());
  }
  
  /**
   * Save session to mesh (for persistence)
   */
  async saveSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return;
    }
    
    // In a real implementation, this would save to the mesh database
    // For now, we'll just log it
    console.log(`Session ${sessionId} saved to mesh`);
  }
  
  /**
   * Load session from mesh (for persistence)
   */
  async loadSession(sessionId: string): Promise<SessionState | null> {
    // In a real implementation, this would load from the mesh database
    // For now, we'll just return null to indicate not loaded
    console.log(`Session ${sessionId} loaded from mesh`);
    return null;
  }

  /**
   * Start automatic cleanup of expired sessions
   */
  private startAutomaticCleanup(): void {
    this.cleanupInterval = setInterval(() => {
      this.cleanupExpiredSessions();
    }, this.cleanupIntervalMs);
  }

  /**
   * Stop automatic cleanup
   */
  private stopAutomaticCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /**
   * Clean up sessions that have exceeded TTL
   */
  private async cleanupExpiredSessions(): Promise<void> {
    const now = Date.now();
    const expiredSessions: string[] = [];

    for (const [sessionId, session] of this.sessions.entries()) {
      const age = now - session.updatedAt.getTime();
      if (age > this.defaultTTL) {
        expiredSessions.push(sessionId);
      }
    }

    for (const sessionId of expiredSessions) {
      await this.endSession(sessionId);
      console.log(`Session ${sessionId} expired and removed (TTL: ${this.defaultTTL}ms)`);
    }
  }

  /**
   * Manually trigger cleanup of expired sessions
   */
  async cleanupExpired(): Promise<number> {
    const sizeBefore = this.sessions.size;
    await this.cleanupExpiredSessions();
    return sizeBefore - this.sessions.size;
  }

  /**
   * Get count of active sessions
   */
  getActiveSessionCount(): number {
    return this.sessions.size;
  }

  /**
   * Set TTL for session expiration
   */
  setTTL(ttl: number): void {
    if (ttl <= 0) {
      throw new Error('TTL must be positive');
    }
    const oldTTL = this.defaultTTL;
    Object.defineProperty(this, 'defaultTTL', { value: ttl, writable: true });
    console.log(`Session TTL updated from ${oldTTL}ms to ${ttl}ms`);
  }

  /**
   * Destroy session manager and clean up all resources
   */
  async destroy(): Promise<void> {
    this.stopAutomaticCleanup();

    const sessionIds = Array.from(this.sessions.keys());
    for (const sessionId of sessionIds) {
      await this.endSession(sessionId);
    }

    this.sessions.clear();
    console.log('SessionManager destroyed and all sessions cleaned up');
  }
}