/**
 * LLM Security Wrapper - Applies security controls to LLM adapters
 *
 * Provides:
 * - Prompt injection detection
 * - API key redaction in logs/errors
 * - Rate limiting
 * - Audit logging
 */

import { PromptGuard, type InjectionRisk } from './prompt-guard.js';
import { SecretManager } from './secret-manager.js';
import { SecurityAuditLogger, type SecurityEvent } from './access-control.js';

export interface LLMSecurityConfig {
  enablePromptGuard?: boolean;
  promptGuardBlockThreshold?: number; // 0-100, default 80
  promptGuardWarnThreshold?: number; // 0-100, default 50
  enableApiKeyRedaction?: boolean;
  enableAuditLogging?: boolean;
  maxPromptLength?: number; // Max prompt length in characters
  rateLimit?: {
    maxRequestsPerMinute: number;
    maxRequestsPerHour: number;
  };
}

export interface SecurityCheckResult {
  allowed: boolean;
  risk?: InjectionRisk;
  reason?: string;
  sanitizedPrompt?: string;
}

/**
 * LLMSecurityWrapper - Wraps LLM calls with security controls
 */
export class LLMSecurityWrapper {
  private promptGuard?: PromptGuard;
  private auditLogger?: SecurityAuditLogger;
  private config: Required<LLMSecurityConfig>;
  private requestCounts = new Map<string, { perMinute: number[]; perHour: number[] }>();

  constructor(config: LLMSecurityConfig = {}) {
    this.config = {
      enablePromptGuard: config.enablePromptGuard ?? true,
      promptGuardBlockThreshold: config.promptGuardBlockThreshold ?? 80,
      promptGuardWarnThreshold: config.promptGuardWarnThreshold ?? 50,
      enableApiKeyRedaction: config.enableApiKeyRedaction ?? true,
      enableAuditLogging: config.enableAuditLogging ?? true,
      maxPromptLength: config.maxPromptLength ?? 100000, // 100KB
      rateLimit: config.rateLimit ?? {
        maxRequestsPerMinute: 60,
        maxRequestsPerHour: 1000,
      },
    };

    if (this.config.enablePromptGuard) {
      this.promptGuard = new PromptGuard({
        blockThreshold: this.config.promptGuardBlockThreshold,
        warnThreshold: this.config.promptGuardWarnThreshold,
        logSuspiciousPrompts: true,
      });
    }

    if (this.config.enableAuditLogging) {
      this.auditLogger = new SecurityAuditLogger();
    }
  }

  /**
   * Check if a prompt is safe to send to LLM
   */
  checkPrompt(prompt: string, userId?: string): SecurityCheckResult {
    // Check prompt length
    if (prompt.length > this.config.maxPromptLength) {
      this.logSecurityEvent({
        type: 'prompt_too_long',
        severity: 'medium',
        userId,
        details: `Prompt length ${prompt.length} exceeds maximum ${this.config.maxPromptLength}`,
      });
      return {
        allowed: false,
        reason: `Prompt too long (${prompt.length} characters, max ${this.config.maxPromptLength})`,
      };
    }

    // Check rate limits
    if (userId) {
      const rateLimitCheck = this.checkRateLimit(userId);
      if (!rateLimitCheck.allowed) {
        this.logSecurityEvent({
          type: 'rate_limit_exceeded',
          severity: 'medium',
          userId,
          details: rateLimitCheck.reason!,
        });
        return rateLimitCheck;
      }
    }

    // Check for prompt injection
    if (this.promptGuard) {
      const risk = this.promptGuard.detect(prompt);

      if (risk.shouldBlock) {
        this.logSecurityEvent({
          type: 'prompt_injection_blocked',
          severity: 'critical',
          userId,
          details: `Blocked prompt injection (score: ${risk.score}, patterns: ${risk.detectedPatterns.map(p => p.type).join(', ')})`,
          metadata: { risk },
        });
        return {
          allowed: false,
          risk,
          reason: 'Prompt injection detected and blocked',
        };
      }

      if (risk.isHighRisk) {
        this.logSecurityEvent({
          type: 'prompt_injection_detected',
          severity: risk.riskLevel === 'high' ? 'high' : 'medium',
          userId,
          details: `Suspicious prompt detected (score: ${risk.score}, level: ${risk.riskLevel})`,
          metadata: { risk },
        });
      }

      return {
        allowed: true,
        risk,
        sanitizedPrompt: risk.sanitizedPrompt,
      };
    }

    return { allowed: true };
  }

  /**
   * Check rate limit for a user
   */
  checkRateLimit(userId: string): SecurityCheckResult {
    const now = Date.now();
    const counts = this.requestCounts.get(userId) || { perMinute: [], perHour: [] };

    // Clean old entries
    const oneMinuteAgo = now - 60 * 1000;
    const oneHourAgo = now - 60 * 60 * 1000;
    counts.perMinute = counts.perMinute.filter(ts => ts > oneMinuteAgo);
    counts.perHour = counts.perHour.filter(ts => ts > oneHourAgo);

    // Check limits
    if (counts.perMinute.length >= this.config.rateLimit.maxRequestsPerMinute) {
      return {
        allowed: false,
        reason: `Rate limit exceeded: ${counts.perMinute.length} requests in last minute (max ${this.config.rateLimit.maxRequestsPerMinute})`,
      };
    }

    if (counts.perHour.length >= this.config.rateLimit.maxRequestsPerHour) {
      return {
        allowed: false,
        reason: `Rate limit exceeded: ${counts.perHour.length} requests in last hour (max ${this.config.rateLimit.maxRequestsPerHour})`,
      };
    }

    // Record this request
    counts.perMinute.push(now);
    counts.perHour.push(now);
    this.requestCounts.set(userId, counts);

    return { allowed: true };
  }

  /**
   * Redact API keys from text (for logging)
   */
  redactApiKeys(text: string): string {
    if (!this.config.enableApiKeyRedaction) {
      return text;
    }

    let redacted = text;

    // OpenAI keys
    redacted = redacted.replace(/sk-[a-zA-Z0-9]{32,}/g, match =>
      SecretManager.redact(match)
    );

    // Anthropic keys
    redacted = redacted.replace(/sk-ant-[a-zA-Z0-9-_]{95,}/g, match =>
      SecretManager.redact(match)
    );

    // Generic API key patterns
    redacted = redacted.replace(/[a-zA-Z0-9]{32,64}(?=["'\s,}])/g, match => {
      if (SecretManager.looksLikeSecret(match)) {
        return SecretManager.redact(match);
      }
      return match;
    });

    return redacted;
  }

  /**
   * Sanitize error for safe logging (redact API keys)
   */
  sanitizeError(error: any): any {
    if (!error) return error;

    const sanitized = { ...error };

    if (sanitized.message && typeof sanitized.message === 'string') {
      sanitized.message = this.redactApiKeys(sanitized.message);
    }

    if (sanitized.stack && typeof sanitized.stack === 'string') {
      sanitized.stack = this.redactApiKeys(sanitized.stack);
    }

    return sanitized;
  }

  /**
   * Get security audit logs
   */
  getAuditLogs(options?: {
    severity?: 'low' | 'medium' | 'high' | 'critical';
    type?: string;
    since?: Date;
    limit?: number;
  }): SecurityEvent[] {
    if (!this.auditLogger) {
      return [];
    }
    return this.auditLogger.getLogs(options);
  }

  /**
   * Get suspicious prompts logged by PromptGuard
   */
  getSuspiciousPrompts(options?: { since?: Date; minScore?: number; limit?: number }) {
    if (!this.promptGuard) {
      return [];
    }
    return this.promptGuard.getSuspiciousLogs(options);
  }

  /**
   * Clear all logs
   */
  clearLogs(): void {
    if (this.auditLogger) {
      this.auditLogger.clear();
    }
    if (this.promptGuard) {
      this.promptGuard.clearLogs();
    }
  }

  /**
   * Reset rate limits for a user
   */
  resetRateLimit(userId: string): void {
    this.requestCounts.delete(userId);
  }

  // Private methods

  private logSecurityEvent(event: Omit<SecurityEvent, 'timestamp'>): void {
    if (!this.auditLogger) return;

    this.auditLogger.log({
      ...event,
      timestamp: new Date(),
    } as SecurityEvent);
  }
}

/**
 * Global security wrapper instance (singleton)
 */
let globalWrapper: LLMSecurityWrapper | null = null;

export function getLLMSecurityWrapper(config?: LLMSecurityConfig): LLMSecurityWrapper {
  if (!globalWrapper) {
    globalWrapper = new LLMSecurityWrapper(config);
  }
  return globalWrapper;
}

export function resetLLMSecurityWrapper(): void {
  globalWrapper = null;
}
