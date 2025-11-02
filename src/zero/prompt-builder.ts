/**
 * Prompt Builder for Zero Operations
 *
 * Builds prompts from bounded context for LLM execution
 */

import type { Operation, BoundedContext, CodeChunk } from './mesh-semantic-field.js';

/**
 * Build prompt for operation execution
 */
export function buildPrompt(operation: Operation, context: BoundedContext): string {
  const { type, target, context: description } = operation;

  // System prompt with context
  const systemPrompt = buildSystemPrompt(type, context);

  // User prompt with specific request
  const userPrompt = buildUserPrompt(type, target, description, context);

  return `${systemPrompt}\n\n${userPrompt}`;
}

/**
 * Build system prompt with context and constraints
 */
function buildSystemPrompt(operationType: string, context: BoundedContext): string {
  let prompt = `You are Zero, an autonomous coding assistant with access to a semantic codebase.

Current Operation: ${operationType}
Context Window: ${context.focus.length} focus chunks, ${context.peripheral.length} peripheral chunks

`;

  // Add constraints if any
  if (context.constraints.length > 0) {
    prompt += `Constraints:\n`;
    context.constraints.forEach(constraint => {
      prompt += `- ${constraint.type}: ${constraint.description}\n`;
    });
    prompt += `\n`;
  }

  prompt += `Your task is to ${getOperationDescription(operationType)}.

Provide your response in the following format:
\`\`\`json
{
  "explanation": "Brief explanation of what you're doing",
  "modifications": [
    {
      "file": "path/to/file.ts",
      "action": "edit" | "create" | "delete",
      "content": "The new or modified content"
    }
  ]
}
\`\`\`
`;

  return prompt;
}

/**
 * Build user prompt with specific request and code context
 */
function buildUserPrompt(
  operationType: string,
  target: string,
  description: string,
  context: BoundedContext
): string {
  let prompt = `Request: ${description}\nTarget: ${target}\n\n`;

  // Add focus chunks (most relevant code)
  if (context.focus.length > 0) {
    prompt += `## Relevant Code (Focus)\n\n`;
    context.focus.forEach(chunk => {
      prompt += formatChunk(chunk);
    });
  }

  // Add peripheral chunks (supporting context) - limit to avoid token overflow
  if (context.peripheral.length > 0) {
    const peripheralLimit = Math.min(context.peripheral.length, 5);
    prompt += `\n## Supporting Context\n\n`;
    context.peripheral.slice(0, peripheralLimit).forEach(chunk => {
      prompt += formatChunk(chunk, true); // Brief format
    });
  }

  prompt += `\nPlease ${getOperationInstructions(operationType)}.`;

  return prompt;
}

/**
 * Format code chunk for prompt
 */
function formatChunk(chunk: CodeChunk, brief: boolean = false): string {
  let formatted = `### ${chunk.path}\n`;

  if (chunk.range) {
    formatted += `Lines ${chunk.range.start}-${chunk.range.end}\n`;
  }

  formatted += `\`\`\`${getLanguageFromPath(chunk.path)}\n`;

  if (brief && chunk.content.length > 500) {
    formatted += chunk.content.substring(0, 500) + '\n// ... (truncated)\n';
  } else {
    formatted += chunk.content + '\n';
  }

  formatted += `\`\`\`\n\n`;

  return formatted;
}

/**
 * Get operation description
 */
function getOperationDescription(type: string): string {
  const descriptions: Record<string, string> = {
    read: 'analyze and explain the code',
    write: 'create new code or files',
    edit: 'modify existing code',
    delete: 'remove code or files',
    refactor: 'improve code structure without changing behavior',
    analyze: 'analyze the code and provide insights',
    search: 'search for specific patterns or issues',
    navigate: 'explore the codebase structure'
  };

  return descriptions[type] || 'perform the requested operation';
}

/**
 * Get specific instructions for operation type
 */
function getOperationInstructions(type: string): string {
  const instructions: Record<string, string> = {
    read: 'explain what this code does, how it works, and any important details',
    write: 'create the requested code following best practices and the existing code style',
    edit: 'make the requested changes while preserving existing functionality',
    delete: 'identify what should be removed and provide the updated code',
    refactor: 'improve the code structure, readability, and maintainability',
    analyze: 'provide a detailed analysis including potential issues, improvements, and insights',
    search: 'search for the requested patterns and explain what you find',
    navigate: 'explain the structure and relationships in this part of the codebase'
  };

  return instructions[type] || 'complete the requested operation';
}

/**
 * Get programming language from file path
 */
function getLanguageFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';

  const languageMap: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    py: 'python',
    rb: 'ruby',
    go: 'go',
    rs: 'rust',
    java: 'java',
    c: 'c',
    cpp: 'cpp',
    h: 'c',
    hpp: 'cpp',
    cs: 'csharp',
    php: 'php',
    swift: 'swift',
    kt: 'kotlin',
    scala: 'scala',
    md: 'markdown',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    toml: 'toml',
    xml: 'xml',
    html: 'html',
    css: 'css',
    scss: 'scss',
    sql: 'sql',
    sh: 'bash',
    bash: 'bash'
  };

  return languageMap[ext] || ext;
}

/**
 * Parse LLM response into structured effects
 */
export function parseResponse(response: string): {
  explanation: string;
  modifications: Array<{
    file: string;
    action: 'edit' | 'create' | 'delete';
    content: string;
  }>;
} {
  // Try to extract JSON from response
  const jsonMatch = response.match(/```json\n([\s\S]*?)\n```/);

  if (jsonMatch) {
    try {
      return JSON.parse(jsonMatch[1]);
    } catch (error) {
      // Fallback parsing
    }
  }

  // Fallback: try to parse the whole response as JSON
  try {
    return JSON.parse(response);
  } catch (error) {
    // Last resort: return raw response as explanation
    return {
      explanation: response,
      modifications: []
    };
  }
}
