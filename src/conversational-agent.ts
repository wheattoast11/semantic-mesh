// Conversational agent that can be interacted with through natural language
import { Mesh } from './core/mesh.js';
import { Agent } from './core/agent.js';
import { ConversationManager } from './conversation.js';
import { ConversationalAPI } from './conversational-api.js';
import type { Task, AgentContext } from './core/types.js';

export class ConversationalAgent {
  private mesh: Mesh;
  private agent: Agent;
  private conversationManager: ConversationManager;
  private conversationalAPI: ConversationalAPI;
  private sessionId: string | null = null;
  private capabilities: string[];
  
  constructor(mesh: Mesh, capabilities: string[], agentId?: string) {
    this.mesh = mesh;
    this.capabilities = capabilities;
    this.agent = new Agent(mesh, capabilities, agentId);
    this.conversationManager = new ConversationManager(mesh);
    this.conversationalAPI = new ConversationalAPI(mesh);
  }
  
  /**
   * Initialize the conversational agent
   */
  async initialize(): Promise<void> {
    // Register the agent with the mesh
    await this.agent.register();
    
    // Start heartbeat for agent liveness
    this.agent.startHeartbeat(30000);
    
    console.log(`Conversational agent ${this.agent.id} initialized with capabilities: ${this.capabilities.join(', ')}`);
  }
  
  /**
   * Create a new conversation session
   */
  createSession(userId: string): string {
    this.sessionId = this.conversationalAPI.createSession(userId);
    console.log(`Created conversation session: ${this.sessionId}`);
    return this.sessionId;
  }
  
  /**
   * Process natural language input from user
   */
  async processInput(userInput: string): Promise<{ 
    task?: Task; 
    response?: string; 
    error?: string;
  }> {
    if (!this.sessionId) {
      return { error: 'No active session. Create a session first.' };
    }
    
    try {
      // Process input through the conversational API
      const result = await this.conversationalAPI.processInput(this.sessionId, userInput);
      
      // If a task was created, submit it to the mesh
      if (result.task) {
        // Emit the task to the mesh for coordination
        await this.mesh.emit(result.task);
        
        // Update session with the new task
        this.conversationManager.updateSessionTask(this.sessionId, result.task);
      }
      
      return result;
    } catch (error) {
      console.error('Error processing input:', error);
      return { error: 'Failed to process input' };
    }
  }
  
  /**
   * Get conversation context for the agent
   */
  async getAgentContext(): Promise<AgentContext> {
    if (!this.sessionId) {
      throw new Error('No active session. Create a session first.');
    }
    
    return await this.conversationalAPI.getAgentContext(this.sessionId, this.agent.id);
  }
  
  /**
   * Get current session information
   */
  getSessionInfo(): any {
    if (!this.sessionId) {
      return null;
    }
    
    return this.conversationalAPI.getSession(this.sessionId);
  }
  
  /**
   * End the current conversation session
   */
  endSession(): void {
    if (this.sessionId) {
      this.conversationalAPI.endSession(this.sessionId);
      this.sessionId = null;
      console.log('Conversation session ended');
    }
  }
  
  /**
   * Get the agent's ID
   */
  getAgentId(): string {
    return this.agent.id;
  }
  
  /**
   * Get the agent's capabilities
   */
  getCapabilities(): string[] {
    // Use the public method to access agent capabilities
    return this.agent.getCapabilities();
  }
  
  /**
   * Update agent capabilities
   */
  async updateCapabilities(newCapabilities: string[]): Promise<void> {
    await this.agent.updateCapabilities(newCapabilities);
    console.log(`Agent capabilities updated to: ${newCapabilities.join(', ')}`);
  }
  
  /**
   * Subscribe to tasks matching the agent's capabilities
   */
  async subscribeToTasks(pattern: any): Promise<AsyncIterableIterator<Task>> {
    if (!this.sessionId) {
      throw new Error('No active session. Create a session first.');
    }
    
    return await this.agent.subscribe(pattern);
  }
  
  /**
   * Claim a task
   */
  async claimTask(taskId: string): Promise<Task> {
    return await this.agent.claim(taskId);
  }
  
  /**
   * Complete a task
   */
  async completeTask(taskId: string, result: any): Promise<void> {
    await this.agent.complete(taskId, result);
  }
  
  /**
   * Fail a task
   */
  async failTask(taskId: string, error: any): Promise<void> {
    await this.agent.fail(taskId, error);
  }
  
  /**
   * Get the mesh instance for direct access
   */
  getMesh(): Mesh {
    return this.mesh;
  }
  
  /**
   * Get the underlying agent instance for direct access
   */
  getAgent(): Agent {
    return this.agent;
  }
}