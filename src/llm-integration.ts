// Enhanced LLM integration for conversational agents
import { AnthropicAdapter } from './adapters/anthropic.js';
import { OpenAIAdapter } from './adapters/openai.js';
import type { LLMAdapter, AgentContext } from './core/types.js';
import { getPromptManager } from './prompts/prompt-manager.js';

export class LLMIntegration {
  private anthropicAdapter: AnthropicAdapter | null = null;
  private openaiAdapter: OpenAIAdapter | null = null;
  
  constructor() {
    // Initialize adapters if environment variables are available
    const anthropicKey = process.env.ANTHROPIC_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;
    
    if (anthropicKey) {
      this.anthropicAdapter = new AnthropicAdapter(anthropicKey);
    }
    
    if (openaiKey) {
      this.openaiAdapter = new OpenAIAdapter(openaiKey);
    }
  }
  
  /**
   * Get the appropriate LLM adapter based on configuration
   */
  getAdapter(): LLMAdapter | null {
    // For now, prefer Anthropic if available
    return this.anthropicAdapter || this.openaiAdapter || null;
  }
  
  /**
   * Complete a request using the configured LLM
   */
  async complete(context: AgentContext, schema?: any): Promise<any> {
    const adapter = this.getAdapter();
    if (!adapter) {
      throw new Error('No LLM adapter configured');
    }
    
    return await adapter.complete(context, schema);
  }
  
  /**
   * Process natural language with LLM for more sophisticated reasoning
   */
  async processWithLLM(input: string, context: AgentContext): Promise<string> {
    const adapter = this.getAdapter();
    if (!adapter) {
      // Fallback to simple processing
      return `Processed: ${input}`;
    }

    // Build system prompt from template
    let systemPrompt: string;
    try {
      const manager = await getPromptManager();
      const result = manager.render('system/llm-integration-processing', {
        user_input: input,
      });
      systemPrompt = result.rendered;
    } catch (error) {
      // Fallback to hardcoded prompt if template not found
      console.warn('Failed to load prompt template, using fallback:', error);
      systemPrompt = `You are a helpful assistant that understands natural language and converts it into structured tasks.
Analyze the user's input and provide a response that:
1. Understands the intent of the user
2. Extracts key information like priority, category, and deadline
3. Provides a clear response to the user

User input: ${input}`;
    }

    // Create a more detailed context for LLM processing
    const detailedContext = {
      ...context,
      user_input: input,
      system_prompt: systemPrompt
    };

    // Use LLM for more sophisticated processing
    try {
      const result = await adapter.complete(detailedContext, {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          priority: { type: 'number' },
          category: { type: 'string' },
          response: { type: 'string' }
        }
      });

      return result.response || `Processed: ${input}`;
    } catch (error) {
      console.error('LLM processing error:', error);
      return `Processed: ${input}`;
    }
  }
}