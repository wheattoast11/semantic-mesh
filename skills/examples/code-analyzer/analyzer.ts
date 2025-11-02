/**
 * Code Analyzer Skill - Example executable skill
 *
 * This skill demonstrates:
 * - TypeScript execution in sandbox
 * - Filesystem read permissions
 * - Structured output
 * - Error handling
 * - Async operations
 */

interface AnalysisInput {
  filePath: string;
  options?: {
    includeMetrics?: boolean;
    includePatterns?: boolean;
    includeIssues?: boolean;
  };
}

interface AnalysisOutput {
  file: string;
  lines: number;
  size: number;
  metrics?: {
    complexity: number;
    maintainability: number;
    functions: number;
    classes: number;
  };
  patterns?: string[];
  issues?: Array<{
    line: number;
    severity: 'error' | 'warning' | 'info';
    message: string;
  }>;
}

/**
 * Main execution function - required export
 */
async function execute(input: AnalysisInput, api: any): Promise<AnalysisOutput> {
  api.console.log('Starting code analysis...');
  api.console.info(`File: ${input.filePath}`);

  // Validate input
  if (!input.filePath) {
    throw new Error('filePath is required');
  }

  // Read file using sandboxed filesystem API
  let code: string;
  try {
    code = await api.fs.readFile(input.filePath);
  } catch (error: any) {
    throw new Error(`Failed to read file: ${error.message}`);
  }

  // Calculate basic metrics
  const lines = code.split('\n').length;
  const size = code.length;

  api.console.debug(`Lines: ${lines}, Size: ${size} bytes`);

  const result: AnalysisOutput = {
    file: input.filePath,
    lines,
    size,
  };

  // Calculate complexity metrics if requested
  if (input.options?.includeMetrics !== false) {
    api.console.log('Calculating metrics...');
    result.metrics = calculateMetrics(code);
  }

  // Detect patterns if requested
  if (input.options?.includePatterns !== false) {
    api.console.log('Detecting patterns...');
    result.patterns = detectPatterns(code);
  }

  // Find issues if requested
  if (input.options?.includeIssues !== false) {
    api.console.log('Analyzing for issues...');
    result.issues = findIssues(code);
  }

  api.console.log('Analysis complete');
  return result;
}

/**
 * Calculate code complexity metrics
 */
function calculateMetrics(code: string) {
  const lines = code.split('\n');

  // Count functions (simple regex)
  const functionMatches = code.match(/function\s+\w+|=>\s*{|async\s+function/g) || [];
  const functions = functionMatches.length;

  // Count classes
  const classMatches = code.match(/class\s+\w+/g) || [];
  const classes = classMatches.length;

  // Simple cyclomatic complexity estimate
  const complexityKeywords = ['if', 'else', 'for', 'while', 'case', 'catch', '&&', '||'];
  let complexity = 1; // Base complexity

  for (const keyword of complexityKeywords) {
    const regex = new RegExp(`\\b${keyword}\\b`, 'g');
    const matches = code.match(regex);
    if (matches) {
      complexity += matches.length;
    }
  }

  // Simple maintainability score (0-100)
  const avgLineLength = code.length / lines.length;
  const commentRatio = (code.match(/\/\//g)?.length || 0) / lines.length;
  const maintainability = Math.max(
    0,
    Math.min(100, 100 - (complexity * 2) - (avgLineLength / 2) + (commentRatio * 50))
  );

  return {
    complexity,
    maintainability: Math.round(maintainability),
    functions,
    classes,
  };
}

/**
 * Detect common code patterns
 */
function detectPatterns(code: string): string[] {
  const patterns: string[] = [];

  // Design patterns
  if (/class\s+\w+Factory/i.test(code)) {
    patterns.push('Factory Pattern');
  }

  if (/class\s+\w+Singleton/i.test(code)) {
    patterns.push('Singleton Pattern');
  }

  if (/class\s+\w+Observer/i.test(code)) {
    patterns.push('Observer Pattern');
  }

  // Async patterns
  if (/async\s+function|await\s+/.test(code)) {
    patterns.push('Async/Await');
  }

  if (/\.then\(|\.catch\(/.test(code)) {
    patterns.push('Promise Chains');
  }

  // Error handling
  if (/try\s*{[\s\S]*catch\s*\(/m.test(code)) {
    patterns.push('Try-Catch Error Handling');
  }

  // Functional programming
  if (/\.map\(|\.filter\(|\.reduce\(/.test(code)) {
    patterns.push('Functional Array Methods');
  }

  // Event handling
  if (/addEventListener|on\w+\s*=|\.on\(/.test(code)) {
    patterns.push('Event Handling');
  }

  return patterns;
}

/**
 * Find potential issues in code
 */
function findIssues(code: string): Array<{
  line: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
}> {
  const issues: Array<{
    line: number;
    severity: 'error' | 'warning' | 'info';
    message: string;
  }> = [];

  const lines = code.split('\n');

  lines.forEach((line, index) => {
    const lineNum = index + 1;

    // Check for console.log (should use proper logging)
    if (/console\.log/.test(line)) {
      issues.push({
        line: lineNum,
        severity: 'info',
        message: 'Consider using proper logging instead of console.log',
      });
    }

    // Check for TODO comments
    if (/\/\/\s*TODO/i.test(line)) {
      issues.push({
        line: lineNum,
        severity: 'info',
        message: 'TODO comment found',
      });
    }

    // Check for long lines
    if (line.length > 120) {
      issues.push({
        line: lineNum,
        severity: 'warning',
        message: `Line too long (${line.length} characters)`,
      });
    }

    // Check for var usage (should use let/const)
    if (/\bvar\s+/.test(line)) {
      issues.push({
        line: lineNum,
        severity: 'warning',
        message: 'Use let or const instead of var',
      });
    }

    // Check for == instead of ===
    if (/[^=!]==[^=]/.test(line)) {
      issues.push({
        line: lineNum,
        severity: 'warning',
        message: 'Use === instead of == for comparison',
      });
    }

    // Check for empty catch blocks
    if (/catch\s*\([^)]*\)\s*{\s*}/.test(line)) {
      issues.push({
        line: lineNum,
        severity: 'error',
        message: 'Empty catch block - handle errors properly',
      });
    }
  });

  return issues;
}

// Export the execute function (required)
