/**
 * Code Formatter Skill Handler
 *
 * This is an executable skill that runs in a sandboxed environment.
 * It has access to filesystem read/write and the NODE_ENV variable.
 */

interface FormatInput {
  code: string;
  language: string;
  options?: {
    indentSize?: number;
    useTabs?: boolean;
    lineWidth?: number;
  };
}

interface FormatOutput {
  formatted: string;
  changed: boolean;
  lines: number;
  errors?: string[];
}

/**
 * Main execution function - required export for all executable skills
 */
async function execute(input: FormatInput, api: any): Promise<FormatOutput> {
  // Log execution start
  api.console.log(`Formatting ${input.language} code (${input.code.length} chars)`);

  // Validate input
  if (!input.code || typeof input.code !== 'string') {
    throw new Error('Invalid input: code must be a non-empty string');
  }

  // Get configuration
  const indentSize = input.options?.indentSize ?? 2;
  const useTabs = input.options?.useTabs ?? false;
  const lineWidth = input.options?.lineWidth ?? 80;

  const errors: string[] = [];

  try {
    // Format based on language
    let formatted: string;

    switch (input.language.toLowerCase()) {
      case 'typescript':
      case 'javascript':
        formatted = formatJavaScript(input.code, { indentSize, useTabs, lineWidth });
        break;

      case 'json':
        formatted = formatJSON(input.code, indentSize, useTabs);
        break;

      case 'yaml':
      case 'yml':
        formatted = formatYAML(input.code, indentSize);
        break;

      default:
        // For unsupported languages, just normalize whitespace
        api.console.warn(`Unsupported language: ${input.language}, using basic formatting`);
        formatted = normalizeWhitespace(input.code);
        errors.push(`Language ${input.language} not fully supported`);
    }

    // Count lines
    const lines = formatted.split('\n').length;

    // Check if changed
    const changed = formatted !== input.code;

    api.console.log(`Formatting complete: ${lines} lines, changed=${changed}`);

    return {
      formatted,
      changed,
      lines,
      errors: errors.length > 0 ? errors : undefined,
    };

  } catch (error: any) {
    api.console.error(`Formatting failed: ${error.message}`);
    errors.push(error.message);

    return {
      formatted: input.code,
      changed: false,
      lines: input.code.split('\n').length,
      errors,
    };
  }
}

/**
 * Format JavaScript/TypeScript code
 */
function formatJavaScript(
  code: string,
  options: { indentSize: number; useTabs: boolean; lineWidth: number }
): string {
  const indent = options.useTabs ? '\t' : ' '.repeat(options.indentSize);
  let formatted = code;

  // Basic formatting (this is simplified - production would use prettier/eslint)
  // 1. Normalize line endings
  formatted = formatted.replace(/\r\n/g, '\n');

  // 2. Remove trailing whitespace
  formatted = formatted.split('\n').map(line => line.trimEnd()).join('\n');

  // 3. Ensure semicolons (simplified)
  formatted = formatted.replace(/([^;{}\s])\s*\n/g, '$1;\n');

  // 4. Format braces
  formatted = formatted.replace(/\{[\s\n]+/g, ' {\n');
  formatted = formatted.replace(/[\s\n]+\}/g, '\n}');

  // 5. Basic indentation (very simplified)
  const lines = formatted.split('\n');
  let indentLevel = 0;
  const indented = lines.map(line => {
    const trimmed = line.trim();

    // Decrease indent for closing braces
    if (trimmed.startsWith('}')) {
      indentLevel = Math.max(0, indentLevel - 1);
    }

    const indentedLine = trimmed ? indent.repeat(indentLevel) + trimmed : '';

    // Increase indent for opening braces
    if (trimmed.endsWith('{')) {
      indentLevel++;
    }

    return indentedLine;
  });

  return indented.join('\n');
}

/**
 * Format JSON
 */
function formatJSON(code: string, indentSize: number, useTabs: boolean): string {
  const parsed = JSON.parse(code);
  const indent = useTabs ? '\t' : indentSize;
  return JSON.stringify(parsed, null, indent);
}

/**
 * Format YAML (basic)
 */
function formatYAML(code: string, indentSize: number): string {
  const indent = ' '.repeat(indentSize);

  // Very basic YAML formatting
  const lines = code.split('\n');
  let indentLevel = 0;

  return lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return trimmed;
    }

    // Adjust indent based on nesting
    if (trimmed.endsWith(':')) {
      const result = indent.repeat(indentLevel) + trimmed;
      indentLevel++;
      return result;
    }

    if (trimmed.startsWith('-')) {
      return indent.repeat(Math.max(0, indentLevel - 1)) + trimmed;
    }

    return indent.repeat(indentLevel) + trimmed;
  }).join('\n');
}

/**
 * Normalize whitespace for unsupported languages
 */
function normalizeWhitespace(code: string): string {
  return code
    .replace(/\r\n/g, '\n')  // Normalize line endings
    .split('\n')
    .map(line => line.trimEnd())  // Remove trailing whitespace
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');  // Max 2 consecutive newlines
}
