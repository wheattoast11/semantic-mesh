// Enhanced storage for conversation history and context
import { Mesh } from './core/mesh.js';
import type { Event, Task } from './core/types.js';

export interface ConversationStorage {
  /**
   * Store conversation event
   */
  storeEvent(sessionId: string, event: Event): Promise<void>;
  
  /**
   * Retrieve conversation history
   */
  getConversationHistory(sessionId: string, limit?: number): Promise<Event[]>;
  
  /**
   * Store current task
   */
  storeCurrentTask(sessionId: string, task: Task): Promise<void>;
  
  /**
   * Retrieve current task
   */
  getCurrentTask(sessionId: string): Promise<Task | null>;
  
  /**
   * Clear conversation history
   */
  clearHistory(sessionId: string): Promise<void>;
}

export class ConversationStorageImpl implements ConversationStorage {
  private mesh: Mesh;
  
  constructor(mesh: Mesh) {
    this.mesh = mesh;
  }
  
  /**
   * Store conversation event in the mesh database
   */
  async storeEvent(sessionId: string, event: Event): Promise<void> {
    // Store in the events table with additional metadata
    await this.mesh.emit({
      type: event.type,
      embedding: event.embedding,
      path: event.path,
      parent_id: event.parent_id,
      payload: {
        ...event.payload,
        session_id: sessionId,
        conversation_timestamp: new Date().toISOString()
      },
      metadata: {
        ...event.metadata,
        session_id: sessionId
      }
    });
  }
  
  /**
   * Retrieve conversation history from the mesh database
   */
  async getConversationHistory(sessionId: string, limit: number = 50): Promise<Event[]> {
    // Query events that belong to this session
    const result = await this.mesh.query(
      `
      SELECT * FROM events 
      WHERE metadata->>'session_id' = $1
      ORDER BY created_at DESC
      LIMIT $2
      `,
      [sessionId, limit]
    );
    
    return result.rows as Event[];
  }
  
  /**
   * Store current task in the mesh database
   */
  async storeCurrentTask(sessionId: string, task: Task): Promise<void> {
    // Store as a special event type for current task
    await this.mesh.emit({
      type: 'task_pending',
      payload: {
        ...task.payload,
        session_id: sessionId,
        task_id: task.id
      },
      metadata: {
        session_id: sessionId,
        task_id: task.id
      }
    });
  }
  
  /**
   * Retrieve current task from the mesh database
   */
  async getCurrentTask(sessionId: string): Promise<Task | null> {
    // Query for the most recent current_task event
    const result = await this.mesh.query(
      `
      SELECT * FROM events 
      WHERE type = 'current_task' AND metadata->>'session_id' = $1
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [sessionId]
    );
    
    if (result.rows.length === 0) {
      return null;
    }
    
    const row = result.rows[0];
    return {
      id: row.id,
      created_at: new Date(row.created_at),
      type: 'task_pending',
      payload: row.payload,
    } as Task;
  }
  
  /**
   * Clear conversation history for a session
   */
  async clearHistory(sessionId: string): Promise<void> {
    // Delete all events associated with this session
    await this.mesh.query(
      `
      DELETE FROM events 
      WHERE metadata->>'session_id' = $1
      `,
      [sessionId]
    );
  }
}