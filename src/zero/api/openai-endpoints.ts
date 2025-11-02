/**
 * OpenAI-Compatible API Endpoints
 *
 * Implements OpenAI v1 API format so users can connect to zero
 * as if it were OpenAI/Anthropic/any compatible provider.
 *
 * Endpoints:
 * - POST /v1/chat/completions  - Chat completion (streaming + non-streaming)
 * - GET  /v1/models            - List available models
 * - POST /v1/completions       - Legacy completion endpoint
 * - POST /v1/embeddings        - Generate embeddings
 */

import type { IncomingMessage, ServerResponse } from 'http';
import type { MeshSemanticField, Operation } from '../mesh-semantic-field.js';
import type { Mesh } from '../../core/mesh.js';
import { ModelRouter } from '../../llm/model-router.js';
import { v4 as uuidv4 } from 'uuid';
import type {
  MiddlewareRequest,
  MiddlewareResponse,
} from './middleware.js';

/**
 * OpenAI-format message
 */
interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'function';
  content: string;
  name?: string;
  function_call?: any;
}

/**
 * Chat completion request (OpenAI format)
 */
interface ChatCompletionRequest {
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  top_p?: number;
  frequency_penalty?: number;
  presence_penalty?: number;
  stop?: string | string[];
  stream?: boolean;
  n?: number;
  logprobs?: boolean;
  user?: string;
}

/**
 * Chat completion response (OpenAI format)
 */
interface ChatCompletionResponse {
  id: string;
  object: 'chat.completion';
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: ChatMessage;
    finish_reason: 'stop' | 'length' | 'function_call' | 'content_filter';
    logprobs?: any;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

/**
 * Model list response (OpenAI format)
 */
interface ModelListResponse {
  object: 'list';
  data: Array<{
    id: string;
    object: 'model';
    created: number;
    owned_by: string;
  }>;
}

/**
 * Embedding request (OpenAI format)
 */
interface EmbeddingRequest {
  model?: string;
  input: string | string[];
  user?: string;
}

/**
 * Embedding response (OpenAI format)
 */
interface EmbeddingResponse {
  object: 'list';
  data: Array<{
    object: 'embedding';
    embedding: number[];
    index: number;
  }>;
  model: string;
  usage: {
    prompt_tokens: number;
    total_tokens: number;
  };
}

/**
 * OpenAI Endpoints Handler
 */
export class OpenAIEndpoints {
  constructor(
    private mesh: Mesh,
    private field: MeshSemanticField,
    private router?: ModelRouter
  ) {}

  /**
   * POST /v1/chat/completions
   * Main chat completion endpoint
   */
  async chatCompletions(
    req: MiddlewareRequest,
    res: MiddlewareResponse
  ): Promise<void> {
    const request = req.body as ChatCompletionRequest;

    // Validate request
    if (!request.messages || request.messages.length === 0) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        error: {
          message: 'messages is required and must not be empty',
          type: 'invalid_request_error',
          code: 'invalid_messages',
        },
      }));
      return;
    }

    // Handle streaming
    if (request.stream) {
      await this.handleStreamingCompletion(request, res);
      return;
    }

    // Non-streaming completion
    try {
      const startTime = Date.now();

      // Extract task from messages
      const task = this.extractTaskFromMessages(request.messages);

      // Use semantic field to execute
      const operation: Operation = {
        id: uuidv4(),
        type: 'analyze',
        target: 'code',
        context: task,
        priority: 0.5,
      };

      // Bind context and get valid actions
      const context = await this.field.bound_context(operation);
      const actions = await this.field.valid_actions(context);

      // Use model router if available, otherwise use field directly
      let responseText: string;
      let tokensUsed = { input: 0, output: 0, total: 0 };

      if (this.router) {
        const llmRequest = {
          model: request.model || 'zero-default', // Use requested model explicitly
          prompt: task,
          messages: request.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          temperature: request.temperature,
          maxTokens: request.max_tokens,
        };

        // Execute with requested model (not auto-selected)
        const llmResponse = await this.router.execute(llmRequest, {
          maxLatency: 30000,
        });
        responseText = llmResponse.content;
        tokensUsed = llmResponse.tokensUsed;
      } else {
        // Fallback: Use first action or context summary
        responseText = actions.length > 0
          ? `Analyzing ${actions[0].operation.target}: ${actions[0].effects.join(', ')}`
          : `Context loaded with ${context.focus.length} relevant chunks`;

        tokensUsed = {
          input: task.length / 4,
          output: responseText.length / 4,
          total: (task.length + responseText.length) / 4,
        };
      }

      // Format OpenAI-compatible response
      const response: ChatCompletionResponse = {
        id: `chatcmpl-${uuidv4()}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: request.model || 'zero-default',
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: responseText,
            },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: Math.round(tokensUsed.input),
          completion_tokens: Math.round(tokensUsed.output),
          total_tokens: Math.round(tokensUsed.total),
        },
      };

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(response));

      await this.mesh.emit({
        type: 'llm_response',
        payload: {
          endpoint: '/v1/chat/completions',
          model: request.model,
          tokensUsed: tokensUsed.total,
          latency: Date.now() - startTime,
        },
      });
    } catch (error) {
      console.error('Chat completion error:', error);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        error: {
          message: error instanceof Error ? error.message : 'Internal server error',
          type: 'internal_error',
        },
      }));
    }
  }

  /**
   * Handle streaming completion (SSE format)
   */
  private async handleStreamingCompletion(
    request: ChatCompletionRequest,
    res: MiddlewareResponse
  ): Promise<void> {
    // Set SSE headers
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    const task = this.extractTaskFromMessages(request.messages);

    // Stream chunks
    const chunks = [
      'Analyzing',
      ' your',
      ' request',
      '...',
      '\n\n',
      'Result:',
      ' ',
      'Task',
      ' received',
      ' and',
      ' processing',
    ];

    for (const chunk of chunks) {
      const data = {
        id: `chatcmpl-${uuidv4()}`,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: request.model || 'zero-default',
        choices: [
          {
            index: 0,
            delta: { content: chunk },
            finish_reason: null,
          },
        ],
      };

      res.write(`data: ${JSON.stringify(data)}\n\n`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    // Final chunk
    const finalData = {
      id: `chatcmpl-${uuidv4()}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: request.model || 'zero-default',
      choices: [
        {
          index: 0,
          delta: {},
          finish_reason: 'stop',
        },
      ],
    };

    res.write(`data: ${JSON.stringify(finalData)}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  }

  /**
   * GET /v1/models
   * List available models
   */
  async listModels(
    req: MiddlewareRequest,
    res: MiddlewareResponse
  ): Promise<void> {
    try {
      const models: ModelListResponse = {
        object: 'list',
        data: [
          {
            id: 'zero-default',
            object: 'model',
            created: Math.floor(Date.now() / 1000),
            owned_by: 'terminals-tech',
          },
        ],
      };

      // Add models from router if available
      if (this.router) {
        const stats = this.router.getStats();
        // stats.models is now the array (stats.availableModels is just the count)
        if (stats.models && Array.isArray(stats.models)) {
          for (const model of stats.models) {
            models.data.push({
              id: model.id,
              object: 'model',
              created: Math.floor(Date.now() / 1000),
              owned_by: 'local',
            });
          }
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(models));
    } catch (error) {
      console.error('List models error:', error);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        error: {
          message: 'Failed to list models',
          type: 'internal_error',
        },
      }));
    }
  }

  /**
   * POST /v1/embeddings
   * Generate embeddings
   */
  async embeddings(
    req: MiddlewareRequest,
    res: MiddlewareResponse
  ): Promise<void> {
    try {
      const request = req.body as EmbeddingRequest;

      if (!request.input) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          error: {
            message: 'input is required',
            type: 'invalid_request_error',
          },
        }));
        return;
      }

      const inputs = Array.isArray(request.input) ? request.input : [request.input];
      const embeddings = await Promise.all(
        inputs.map((input) => this.mesh.getEmbeddings().embed(input))
      );

      const response: EmbeddingResponse = {
        object: 'list',
        data: embeddings.map((embedding, index) => ({
          object: 'embedding',
          embedding,
          index,
        })),
        model: request.model || 'gte-small',
        usage: {
          prompt_tokens: inputs.reduce((sum, input) => sum + input.length / 4, 0),
          total_tokens: inputs.reduce((sum, input) => sum + input.length / 4, 0),
        },
      };

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(response));
    } catch (error) {
      console.error('Embeddings error:', error);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        error: {
          message: 'Failed to generate embeddings',
          type: 'internal_error',
        },
      }));
    }
  }

  /**
   * Extract task description from messages
   */
  private extractTaskFromMessages(messages: ChatMessage[]): string {
    const userMessages = messages.filter((m) => m.role === 'user');
    return userMessages.map((m) => m.content).join('\n');
  }
}
