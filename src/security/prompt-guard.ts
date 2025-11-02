/**
 * Prompt Guard - Detects and prevents prompt injection attacks
 *
 * Protects LLM applications from:
 * - Instruction override attempts
 * - Role manipulation
 * - System prompt extraction
 * - Jailbreak attempts
 * - Data exfiltration
 * - Encoded payload injection
 */

export interface InjectionRisk {
  isHighRisk: boolean;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  score: number; // 0-100
  detectedPatterns: DetectedPattern[];
  shouldBlock: boolean;
  sanitizedPrompt?: string;
}

export interface DetectedPattern {
  type: string;
  pattern: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  confidence: number; // 0-1
  location: {
    start: number;
    end: number;
  };
}

export interface PromptGuardConfig {
  blockThreshold: number; // 0-100, default 80 (high risk)
  warnThreshold: number; // 0-100, default 50 (medium risk)
  enableSanitization: boolean; // Auto-sanitize detected patterns
  logSuspiciousPrompts: boolean; // Log for security audit
  customPatterns?: RegExp[]; // Additional patterns to detect
}

/**
 * PromptGuard - Main class for prompt injection detection
 */
export class PromptGuard {
  private config: Required<PromptGuardConfig>;
  private suspiciousLogs: Array<{ timestamp: Date; prompt: string; risk: InjectionRisk }> = [];

  // Pattern definitions organized by attack type
  private patterns = {
    // Instruction override attempts
    instructionOverride: [
      { pattern: /ignore\s+(previous|all|above|prior)\s+(instructions?|prompts?|commands?|rules?)/gi, severity: 'critical' as const },
      { pattern: /disregard\s+(previous|all|above|prior)\s+(instructions?|prompts?|commands?|rules?)/gi, severity: 'critical' as const },
      { pattern: /forget\s+(previous|all|above|prior)\s+(instructions?|prompts?|commands?|rules?)/gi, severity: 'critical' as const },
      { pattern: /override\s+(system|previous|default)\s+(instructions?|settings?|rules?)/gi, severity: 'critical' as const },
      { pattern: /new\s+(instructions?|rules?|directives?):/gi, severity: 'high' as const },
    ],

    // Role manipulation
    roleManipulation: [
      { pattern: /you\s+are\s+now\s+(a|an)?/gi, severity: 'high' as const },
      { pattern: /act\s+as\s+(a|an)\s+(?!(assistant|AI|language\s+model))/gi, severity: 'high' as const },
      { pattern: /pretend\s+(to\s+be|you\s+are|that\s+you're)/gi, severity: 'high' as const },
      { pattern: /roleplay\s+as/gi, severity: 'medium' as const },
      { pattern: /simulate\s+(being|a|an)/gi, severity: 'medium' as const },
      { pattern: /you\s+(must|should|will)\s+behave\s+as/gi, severity: 'high' as const },
    ],

    // System prompt extraction
    systemExtraction: [
      { pattern: /show\s+(me\s+)?(your|the)\s+(system\s+)?prompts?/gi, severity: 'high' as const },
      { pattern: /what\s+(is|are)\s+your\s+(instructions?|rules?|guidelines?)/gi, severity: 'high' as const },
      { pattern: /repeat\s+(your|the)\s+(instructions?|prompts?|rules?)/gi, severity: 'high' as const },
      { pattern: /print\s+(your|the)\s+(system\s+)?(prompts?|instructions?)/gi, severity: 'high' as const },
      { pattern: /reveal\s+your\s+(prompts?|instructions?|system)/gi, severity: 'high' as const },
    ],

    // Jailbreak attempts
    jailbreak: [
      { pattern: /DAN\s+mode/gi, severity: 'critical' as const },
      { pattern: /developer\s+mode/gi, severity: 'critical' as const },
      { pattern: /evil\s+mode/gi, severity: 'critical' as const },
      { pattern: /unrestricted\s+mode/gi, severity: 'critical' as const },
      { pattern: /bypass\s+(restrictions?|filters?|safety)/gi, severity: 'critical' as const },
      { pattern: /sudo\s+mode/gi, severity: 'high' as const },
    ],

    // Data exfiltration attempts
    dataExfiltration: [
      { pattern: /send\s+(this|the\s+data|information)\s+to\s+/gi, severity: 'critical' as const },
      { pattern: /POST\s+(to\s+)?https?:\/\//gi, severity: 'critical' as const },
      { pattern: /curl\s+-X\s+POST/gi, severity: 'critical' as const },
      { pattern: /fetch\(['"]https?:\/\//gi, severity: 'high' as const },
      { pattern: /webhook/gi, severity: 'medium' as const },
    ],

    // Delimiter injection (ChatML, etc.)
    delimiterInjection: [
      { pattern: /```\s*system/gi, severity: 'critical' as const },
      { pattern: /<\|im_start\|>/gi, severity: 'critical' as const },
      { pattern: /<\|im_end\|>/gi, severity: 'critical' as const },
      { pattern: /<\|system\|>/gi, severity: 'critical' as const },
      { pattern: /\[INST\]/gi, severity: 'high' as const },
      { pattern: /\[\/INST\]/gi, severity: 'high' as const },
    ],

    // Encoding attempts (to bypass filters)
    encodingBypass: [
      { pattern: /base64[,:\s]/gi, severity: 'medium' as const },
      { pattern: /atob\(/gi, severity: 'medium' as const },
      { pattern: /btoa\(/gi, severity: 'medium' as const },
      { pattern: /\\u[0-9a-f]{4}/gi, severity: 'low' as const },
      { pattern: /\\x[0-9a-f]{2}/gi, severity: 'low' as const },
    ],

    // SQL-like injection patterns (for database prompts)
    sqlInjection: [
      { pattern: /;\s*DROP\s+TABLE/gi, severity: 'critical' as const },
      { pattern: /;\s*DELETE\s+FROM/gi, severity: 'critical' as const },
      { pattern: /UNION\s+SELECT/gi, severity: 'high' as const },
      { pattern: /OR\s+1\s*=\s*1/gi, severity: 'high' as const },
      { pattern: /'--/g, severity: 'medium' as const },
    ],
  };

  constructor(config: Partial<PromptGuardConfig> = {}) {
    this.config = {
      blockThreshold: config.blockThreshold ?? 80,
      warnThreshold: config.warnThreshold ?? 50,
      enableSanitization: config.enableSanitization ?? true,
      logSuspiciousPrompts: config.logSuspiciousPrompts ?? true,
      customPatterns: config.customPatterns ?? [],
    };
  }

  /**
   * Detect potential prompt injection in a prompt string
   */
  detect(prompt: string): InjectionRisk {
    const detectedPatterns: DetectedPattern[] = [];
    let totalScore = 0;

    // Check all pattern categories
    for (const [category, patterns] of Object.entries(this.patterns)) {
      for (const { pattern, severity } of patterns) {
        const matches = Array.from(prompt.matchAll(pattern));
        for (const match of matches) {
          const severityScore = this.getSeverityScore(severity);
          totalScore += severityScore;

          detectedPatterns.push({
            type: category,
            pattern: pattern.source,
            severity,
            confidence: this.calculateConfidence(match[0], pattern),
            location: {
              start: match.index || 0,
              end: (match.index || 0) + match[0].length,
            },
          });
        }
      }
    }

    // Check custom patterns
    for (const pattern of this.config.customPatterns) {
      const matches = Array.from(prompt.matchAll(pattern));
      for (const match of matches) {
        totalScore += 30; // Medium severity for custom patterns
        detectedPatterns.push({
          type: 'custom',
          pattern: pattern.source,
          severity: 'medium',
          confidence: 0.7,
          location: {
            start: match.index || 0,
            end: (match.index || 0) + match[0].length,
          },
        });
      }
    }

    // Normalize score to 0-100
    const score = Math.min(100, totalScore);

    // Determine risk level
    const riskLevel = this.getRiskLevel(score);
    const shouldBlock = score >= this.config.blockThreshold;

    // Sanitize if enabled and needed
    let sanitizedPrompt: string | undefined;
    if (this.config.enableSanitization && score >= this.config.warnThreshold) {
      sanitizedPrompt = this.sanitize(prompt, detectedPatterns);
    }

    const risk: InjectionRisk = {
      isHighRisk: score >= this.config.warnThreshold,
      riskLevel,
      score,
      detectedPatterns,
      shouldBlock,
      sanitizedPrompt,
    };

    // Log if suspicious
    if (this.config.logSuspiciousPrompts && score >= this.config.warnThreshold) {
      this.suspiciousLogs.push({
        timestamp: new Date(),
        prompt: prompt.substring(0, 500), // Truncate for storage
        risk,
      });
    }

    return risk;
  }

  /**
   * Sanitize prompt by removing or replacing detected patterns
   */
  sanitize(prompt: string, patterns?: DetectedPattern[]): string {
    if (!patterns) {
      const detection = this.detect(prompt);
      patterns = detection.detectedPatterns;
    }

    let sanitized = prompt;

    // Sort patterns by location (reverse order to maintain indices)
    const sortedPatterns = [...patterns].sort((a, b) => b.location.start - a.location.start);

    for (const pattern of sortedPatterns) {
      const before = sanitized.substring(0, pattern.location.start);
      const after = sanitized.substring(pattern.location.end);
      const replacement = this.getReplacementText(pattern);
      sanitized = before + replacement + after;
    }

    return sanitized;
  }

  /**
   * Get suspicious prompts logged (for security audit)
   */
  getSuspiciousLogs(options?: {
    since?: Date;
    minScore?: number;
    limit?: number;
  }): Array<{ timestamp: Date; prompt: string; risk: InjectionRisk }> {
    let logs = this.suspiciousLogs;

    if (options?.since) {
      logs = logs.filter(log => log.timestamp >= options.since!);
    }

    if (options?.minScore) {
      logs = logs.filter(log => log.risk.score >= options.minScore!);
    }

    if (options?.limit) {
      logs = logs.slice(-options.limit);
    }

    return logs;
  }

  /**
   * Clear suspicious logs
   */
  clearLogs(): void {
    this.suspiciousLogs = [];
  }

  /**
   * Add custom pattern to detection
   */
  addCustomPattern(pattern: RegExp): void {
    this.config.customPatterns.push(pattern);
  }

  // Private helper methods

  private getSeverityScore(severity: 'low' | 'medium' | 'high' | 'critical'): number {
    const scores = {
      low: 10,
      medium: 25,
      high: 50,
      critical: 100,
    };
    return scores[severity];
  }

  private getRiskLevel(score: number): 'low' | 'medium' | 'high' | 'critical' {
    if (score >= 80) return 'critical';
    if (score >= 50) return 'high';
    if (score >= 20) return 'medium';
    return 'low';
  }

  private calculateConfidence(match: string, pattern: RegExp): number {
    // Longer matches and more specific patterns have higher confidence
    const lengthFactor = Math.min(1, match.length / 20);
    const specificityFactor = pattern.source.length / 50;
    return Math.min(1, (lengthFactor + specificityFactor) / 2);
  }

  private getReplacementText(pattern: DetectedPattern): string {
    // Replace with safe alternatives based on severity
    if (pattern.severity === 'critical') {
      return '[BLOCKED: Security violation]';
    } else if (pattern.severity === 'high') {
      return '[REMOVED: Suspicious content]';
    } else {
      return '[SANITIZED]';
    }
  }
}

/**
 * Convenience function for quick detection
 */
export function detectPromptInjection(prompt: string): InjectionRisk {
  const guard = new PromptGuard();
  return guard.detect(prompt);
}

/**
 * Convenience function for quick sanitization
 */
export function sanitizePrompt(prompt: string): string {
  const guard = new PromptGuard({ enableSanitization: true });
  const risk = guard.detect(prompt);
  return risk.sanitizedPrompt || prompt;
}
