// OpenAI adapter with structured outputs and token tracking
import type { LLMAdapter, AgentContext } from '../core/types.js';
import { TokenCounter, type TokenUsage } from '../observability/token-tracking.js';
import { getPromptManager } from '../prompts/prompt-manager.js';

export interface CompletionOptions {
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  schema?: any;
  topP?: number;
  stop?: string | string[];
}

export interface StreamChunk {
  content: string;
  done: boolean;
}

export class OpenAIAdapter implements LLMAdapter {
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
      const OpenAI = await import('openai' as any);
      this.client = new OpenAI.default({ apiKey: this.apiKey });
      this.initialized = true;
    } catch (error) {
      throw new Error('OpenAI SDK not installed. Install with: npm install openai');
    }
  }

  async complete(context: AgentContext, options?: CompletionOptions): Promise<any> {
    if (!this.initialized) {
      await this.init();
    }
    if (!this.client) {
      throw new Error('OpenAI client not initialized');
    }

    const systemPrompt = await this.buildSystemPrompt(context);
    const userPrompt = await this.buildUserPrompt(context);
    const startTime = Date.now();

    try {
      const params: any = {
        model: this.model,
        max_tokens: options?.maxTokens,
        temperature: options?.temperature,
        top_p: options?.topP,
        stop: options?.stop,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      };

      // Use structured outputs if schema provided
      if (options?.schema) {
        params.response_format = { type: 'json_object' };
      }

      const response = await this.client.chat.completions.create(params);

      const content = response.choices[0].message.content;
      const computeTime = Date.now() - startTime;

      // Track token usage from OpenAI response
      if (this.onTokenUsage && response.usage) {
        this.onTokenUsage({
          entity_type: 'agent',
          entity_id: context.agent_id,
          model: this.model,
          tokens_input: response.usage.prompt_tokens,
          tokens_output: response.usage.completion_tokens,
          compute_time_ms: computeTime,
          metadata: {
            task_id: context.task.id,
          },
        });
      }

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
      console.error('OpenAI API error:', error);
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
      const params: any = {
        model: this.model,
        max_tokens: options?.maxTokens,
        temperature: options?.temperature,
        top_p: options?.topP,
        stop: options?.stop,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        stream: true,
      };

      const stream = await this.client.chat.completions.create(params);

      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content;
        if (delta) {
          yield {
            content: delta,
            done: false,
          };
        }
      }

      yield {
        content: '',
        done: true,
      };
    } catch (error: any) {
      console.error('OpenAI streaming error:', error);
      throw error;
    }
  }

  getModelName(): string {
    return this.model;
  }

  supportsStructuredOutput(): boolean {
    return true; // GPT-4 and newer support JSON mode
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
      const result = manager.render('agents/openai-system', {
        agent_id: context.agent_id,
        timestamp: context.timestamp.toISOString(),
        capabilities_description: context.capabilities_description,
        system_state: context.system_state,
      });
      return result.rendered;
    } catch (error) {
      // Fallback to hardcoded prompt if template not found
      console.warn('Failed to load prompt template, using fallback:', error);
      return `You are agent ${context.agent_id} in a semantic coordination mesh.
Current time: ${context.timestamp.toISOString()}
Your capabilities: ${context.capabilities_description}

System state:
- Unclaimed tasks: ${context.system_state.unclaimed_tasks}
- In progress: ${context.system_state.in_progress_tasks}
- Completed: ${context.system_state.completed_tasks}
- Active agents: ${context.system_state.active_agents}

You are part of a multi-agent system. Provide structured, actionable responses that contribute to system convergence.`;
    }
  }

  private async buildUserPrompt(context: AgentContext): Promise<string> {
    try {
      const manager = await getPromptManager();
      const result = manager.render('agents/openai-user', {
        task_payload: JSON.stringify(context.task.payload, null, 2),
        relevant_history: context.relevant_history,
      });
      return result.rendered;
    } catch (error) {
      // Fallback to hardcoded prompt if template not found
      console.warn('Failed to load prompt template, using fallback:', error);
      return `Task: ${JSON.stringify(context.task.payload, null, 2)}

Relevant history (similar past completions):
${context.relevant_history.map((e) => `- ${JSON.stringify(e.payload)}`).join('\n')}

Provide a complete solution to this task.`;
    }
  }
}
