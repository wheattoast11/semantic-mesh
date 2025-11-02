/**
 * Prompt Helper for LLM Adapters
 *
 * Provides template-based prompt building for adapters using the PromptEngine.
 */

import { PromptEngine } from '../prompts/index.js';
import type { AgentContext } from '../core/types.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Shared prompt helper for building system and user prompts
 */
export class PromptHelper {
  private static engine: PromptEngine | null = null;
  private static initPromise: Promise<void> | null = null;

  /**
   * Initialize the prompt engine (singleton)
   */
  private static async initialize(): Promise<void> {
    if (this.engine) {
      return;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      const templateDir = join(__dirname, '../../templates');
      this.engine = new PromptEngine(templateDir);
      await this.engine.loadTemplates();
    })();

    return this.initPromise;
  }

  /**
   * Build system prompt for agent
   */
  static async buildSystemPrompt(context: AgentContext): Promise<string> {
    await this.initialize();

    if (!this.engine) {
      throw new Error('PromptEngine not initialized');
    }

    return this.engine.render('system/agent-identity', {
      agent_id: context.agent_id,
      timestamp: context.timestamp.toISOString(),
      capabilities_description: context.capabilities_description,
      system_state: context.system_state,
    });
  }

  /**
   * Build user prompt with task and history
   */
  static async buildUserPrompt(context: AgentContext): Promise<string> {
    await this.initialize();

    if (!this.engine) {
      throw new Error('PromptEngine not initialized');
    }

    return this.engine.render('system/task-context', {
      task: JSON.stringify(context.task.payload, null, 2),
      relevant_history: context.relevant_history.map((e) => ({
        payload: JSON.stringify(e.payload),
      })),
    });
  }

  /**
   * Get the prompt engine instance (for advanced usage)
   */
  static async getEngine(): Promise<PromptEngine> {
    await this.initialize();
    if (!this.engine) {
      throw new Error('PromptEngine not initialized');
    }
    return this.engine;
  }

  /**
   * Reload templates (useful for development)
   */
  static async reload(): Promise<void> {
    if (this.engine) {
      await this.engine.reload();
    }
  }
}
