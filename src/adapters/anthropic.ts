// Anthropic Claude adapter with structured outputs and token tracking
import type { LLMAdapter, AgentContext } from '../core/types.js';
import { TokenCounter, type TokenUsage } from '../observability/token-tracking.js';
import { getPromptManager } from '../prompts/prompt-manager.js';

export interface CompletionOptions {
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  schema?: any;
}

export interface StreamChunk {
  content: string;
  done: boolean;
}

export class AnthropicAdapter implements LLMAdapter {
  private client: any;
  private model: string;
  private apiKey: string;
  private initialized: boolean = false;
  private onTokenUsage?: (usage: Omit<TokenUsage, 'id' | 'created_at' | 'estimated_cost'>) => void;

  constructor(apiKey: string, model?: string) {
    this.apiKey = apiKey;
    // No default model - must be provided by caller or discovered via ModelFactory
    if (!model) {
      throw new Error('Model must be specified. Use ModelFactory to discover available models.');
    }
    this.model = model;
  }

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      const Anthropic = await import('@anthropic-ai/sdk' as any);
      this.client = new Anthropic.default({ apiKey: this.apiKey });
      this.initialized = true;
    } catch (error) {
      throw new Error(
        'Anthropic SDK not installed. Install with: npm install @anthropic-ai/sdk'
      );
    }
  }

  async complete(context: AgentContext, options?: CompletionOptions): Promise<any> {
    if (!this.initialized) {
      await this.init();
    }
    if (!this.client) {
      throw new Error('Anthropic client not initialized');
    }

    const systemPrompt = await this.buildSystemPrompt(context);
    const userPrompt = await this.buildUserPrompt(context);
    const startTime = Date.now();

    // Estimate input tokens
    const inputTokens = TokenCounter.estimateTokens(systemPrompt + userPrompt, this.model);

    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: options?.maxTokens || 4096,
        temperature: options?.temperature,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: userPrompt,
          },
        ],
      });

      const content = response.content[0].text;
      const computeTime = Date.now() - startTime;

      // Track token usage using API response if available, otherwise estimate
      const outputTokens = response.usage?.output_tokens || TokenCounter.estimateTokens(content, this.model);
      const actualInputTokens = response.usage?.input_tokens || inputTokens;

      if (this.onTokenUsage) {
        this.onTokenUsage({
          entity_type: 'agent',
          entity_id: context.agent_id,
          model: this.model,
          tokens_input: actualInputTokens,
          tokens_output: outputTokens,
          compute_time_ms: computeTime,
          metadata: {
            task_id: context.task.id,
          },
        });
      }

      // If schema provided, parse as JSON
      if (options?.schema) {
        try {
          return JSON.parse(content);
        } catch (error) {
          console.error('Failed to parse response as JSON:', content);
          throw new Error('LLM response was not valid JSON');
        }
      }

      return content;
    } catch (error: any) {
      console.error('Anthropic API error:', error);
      throw error;
    }
  }

  async *stream(context: AgentContext, options?: CompletionOptions): AsyncIterableIterator<StreamChunk> {
    if (!this.initialized) {
      await this.init();
    }

    const systemPrompt = await this.buildSystemPrompt(context);
    const userPrompt = await this.buildUserPrompt(context);

    try {
      const stream = await this.client.messages.create({
        model: this.model,
        max_tokens: options?.maxTokens || 4096,
        temperature: options?.temperature,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: userPrompt,
          },
        ],
        stream: true,
      });

      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          yield {
            content: event.delta.text,
            done: false,
          };
        } else if (event.type === 'message_stop') {
          yield {
            content: '',
            done: true,
          };
        }
      }
    } catch (error: any) {
      console.error('Anthropic streaming error:', error);
      throw error;
    }
  }

  getModelName(): string {
    return this.model;
  }

  supportsStructuredOutput(): boolean {
    return true; // Claude supports JSON via prompting
  }

  supportsStreaming(): boolean {
    return true;
  }

  estimateTokens(text: string): number {
    // Rough estimate: ~4 characters per token
    return Math.ceil(text.length / 4);
  }

  async dispose(): Promise<void> {
    this.client = null;
    this.initialized = false;
  }

  /**
   * Set callback for token usage tracking
   */
  setTokenUsageCallback(callback: (usage: Omit<TokenUsage, 'id' | 'created_at' | 'estimated_cost'>) => void): void {
    this.onTokenUsage = callback;
  }

  private async buildSystemPrompt(context: AgentContext): Promise<string> {
    try {
      const manager = await getPromptManager();
      const result = manager.render('agents/anthropic-system', {
        agent_id: context.agent_id,
        timestamp: context.timestamp.toISOString(),
        capabilities_description: context.capabilities_description,
        system_state: context.system_state,
      });
      return result.rendered;
    } catch (error) {
      // Fallback to hardcoded prompt if template not found
      console.warn('Failed to load anthropic-system prompt template, using fallback:', error);
      return `You are agent ${context.agent_id} in a semantic coordination mesh.
Current time: ${context.timestamp.toISOString()}
Your capabilities: ${context.capabilities_description}

System state:
- Unclaimed tasks: ${context.system_state.unclaimed_tasks}
- In progress: ${context.system_state.in_progress_tasks}
- Completed: ${context.system_state.completed_tasks}
- Active agents: ${context.system_state.active_agents}

You are part of a multi-agent system. Your responses should be structured, actionable, and contribute to overall system convergence.`;
    }
  }

  private async buildUserPrompt(context: AgentContext): Promise<string> {
    try {
      const manager = await getPromptManager();
      const result = manager.render('agents/anthropic-user', {
        task: context.task,
        relevant_history: context.relevant_history,
      });
      return result.rendered;
    } catch (error) {
      // Fallback to hardcoded prompt if template not found
      console.warn('Failed to load anthropic-user prompt template, using fallback:', error);
      return `Task: ${JSON.stringify(context.task.payload, null, 2)}

Relevant history (similar past completions):
${context.relevant_history.map((e) => `- ${JSON.stringify(e.payload)}`).join('\n')}

Provide a complete solution to this task.`;
    }
  }
}
