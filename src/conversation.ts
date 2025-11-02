// Conversation manager for handling natural language input and converting to semantic tasks
import { Mesh } from './core/mesh.js';
import { Agent } from './core/agent.js';
import { NLPParser } from './nlp-parser.js';
import { LLMIntegration } from './llm-integration.js';
import { SessionManager } from './session-manager.js';
import type { Task, Event, AgentContext } from './core/types.js';

export interface ConversationSession {
  id: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  context: {
    conversationHistory: Event[];
    currentTask?: Task;
    agentId?: string;
  };
}

export class ConversationManager {
  private mesh: Mesh;
  private sessions: Map<string, ConversationSession> = new Map();
  private sessionManager: SessionManager;
  private llmIntegration: LLMIntegration;
  
  constructor(mesh: Mesh) {
    this.mesh = mesh;
    this.sessionManager = new SessionManager(mesh);
    this.llmIntegration = new LLMIntegration();
  }

  /**
   * Create a new conversation session
   */
  createSession(userId: string): string {
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const session: ConversationSession = {
      id: sessionId,
      userId,
      createdAt: new Date(),
      updatedAt: new Date(),
      context: {
        conversationHistory: [],
      }
    };
    
    this.sessions.set(sessionId, session);
    return sessionId;
  }

  /**
   * Process natural language input from user
   */
  async processInput(sessionId: string, userInput: string): Promise<{ 
    task?: Task; 
    response?: string; 
    error?: string;
  }> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return { error: 'Session not found' };
    }

    try {
      // First, parse with NLP
      const task = await this.parseToTask(userInput);
      
      // Then, enhance with LLM if available
      let response = `I've created a task: ${task.payload.description}`;
      try {
        const llmResponse = await this.llmIntegration.processWithLLM(userInput, {
          agent_id: '',
          timestamp: new Date(),
          capabilities: [],
          task: task,
          relevant_history: session.context.conversationHistory.slice(-5),
          system_state: await this.mesh.getSystemState(),
        });
        response = llmResponse;
      } catch (error) {
        console.warn('LLM processing failed, using basic response:', error);
      }
      
      // Store in conversation history
      session.context.conversationHistory.push({
        id: `event_${Date.now()}`,
        created_at: new Date(),
        type: 'llm_request',
        room_id: this.mesh.getRoomId(),
        payload: { input: userInput, parsed_task: task },
      });
      
      // Update session timestamp
      session.updatedAt = new Date();
      
      return { task, response };
    } catch (error) {
      console.error('Error processing input:', error);
      return { error: 'Failed to process input' };
    }
  }

  /**
   * Parse natural language into a semantic task
   */
  private async parseToTask(input: string): Promise<Task> {
    // Use NLP parser to extract structured information
    const parsed = NLPParser.parse(input);
    
    // Convert to semantic task structure
    return NLPParser.toTask(parsed);
  }

  /**
   * Get conversation context for an agent
   */
  async getAgentContext(sessionId: string, agentId: string): Promise<AgentContext> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    // Get recent conversation history
    const relevantHistory = session.context.conversationHistory.slice(-5); // Last 5 events
    
    // Get system state
    const systemState = await this.mesh.getSystemState();
    
    // For now, return a basic context
    return {
      agent_id: agentId,
      timestamp: new Date(),
      capabilities: [], // Will be filled by agent
      task: session.context.currentTask || {
        id: 'dummy_task',
        created_at: new Date(),
        type: 'task_pending',
        room_id: this.mesh.getRoomId(),
        payload: { description: 'Dummy task' },
      },
      relevant_history: relevantHistory,
      system_state: systemState,
    };
  }

  /**
   * Get session information
   */
  getSession(sessionId: string): ConversationSession | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Update session with new task
   */
  updateSessionTask(sessionId: string, task: Task): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.context.currentTask = task;
      session.updatedAt = new Date();
    }
  }

  /**
   * Complete a conversation session
   */
  endSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}