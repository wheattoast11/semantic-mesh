// Conversational API that wraps the core semantic mesh system
import { Mesh } from './core/mesh.js';
import { Agent } from './core/agent.js';
import { ConversationManager } from './conversation.js';
import type { Task, AgentContext } from './core/types.js';

export class ConversationalAPI {
  private mesh: Mesh;
  private conversationManager: ConversationManager;
  
  constructor(mesh: Mesh) {
    this.mesh = mesh;
    this.conversationManager = new ConversationManager(mesh);
  }
  
  /**
   * Create a new conversation session
   */
  createSession(userId: string): string {
    return this.conversationManager.createSession(userId);
  }
  
  /**
   * Process user input and generate a response
   */
  async processInput(sessionId: string, userInput: string): Promise<{
    task?: Task;
    response?: string;
    error?: string;
  }> {
    return await this.conversationManager.processInput(sessionId, userInput);
  }
  
  /**
   * Get conversation context for an agent
   */
  async getAgentContext(sessionId: string, agentId: string): Promise<AgentContext> {
    return await this.conversationManager.getAgentContext(sessionId, agentId);
  }
  
  /**
   * Submit a task directly (bypassing natural language parsing)
   */
  async submitTask(sessionId: string, task: Task): Promise<void> {
    const session = this.conversationManager.getSession(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }
    
    // Store in conversation history
    session.context.conversationHistory.push({
      id: `event_${Date.now()}`,
      created_at: new Date(),
      type: 'task_pending',
      room_id: this.mesh.getRoomId(),
      payload: task.payload,
    });
    
    // Update session with the new task
    this.conversationManager.updateSessionTask(sessionId, task);
    
    // Emit the task to the mesh
    await this.mesh.emit(task);
  }
  
  /**
   * Get current session information
   */
  getSession(sessionId: string): any {
    const session = this.conversationManager.getSession(sessionId);
    if (!session) {
      return null;
    }
    
    return {
      id: session.id,
      userId: session.userId,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      conversationHistoryCount: session.context.conversationHistory.length,
      currentTask: session.context.currentTask ? {
        id: session.context.currentTask.id,
        description: session.context.currentTask.payload.description,
        priority: session.context.currentTask.payload.priority
      } : null
    };
  }
  
  /**
   * End a conversation session
   */
  endSession(sessionId: string): void {
    this.conversationManager.endSession(sessionId);
  }
}