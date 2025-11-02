/**
 * Endpoint Manager for Zero agent
 * Manages multiple OpenAI v1 compatible endpoints with health monitoring
 *
 * Features:
 * - Automatic health checking
 * - Failover to backup endpoints
 * - Load balancing (round-robin)
 * - Request retry logic
 */

import { ModelInfo, EndpointInfo } from './model-scanner.js';

export interface EndpointConfig {
  url: string;
  name?: string;
  priority?: number; // 0-100, higher = preferred (default: 50)
  healthCheckInterval?: number; // ms (default: 30000)
  timeout?: number; // ms (default: 5000)
  maxRetries?: number; // default: 2
  apiKey?: string; // Optional API key for authenticated endpoints
}

export interface EndpointStatus {
  url: string;
  name: string;
  healthy: boolean;
  lastCheck: Date;
  lastSuccess?: Date;
  lastError?: string;
  responseTime?: number; // Average response time in ms
  consecutiveFailures: number;
  priority: number;
}

export interface RequestOptions {
  timeout?: number;
  retries?: number;
  preferredEndpoint?: string; // URL of preferred endpoint
  requireModel?: string; // Require specific model to be available
}

export class EndpointManager {
  private endpoints: Map<string, EndpointConfig> = new Map();
  private status: Map<string, EndpointStatus> = new Map();
  private healthCheckTimers: Map<string, NodeJS.Timeout> = new Map();
  private lastUsedIndex: number = 0;

  /**
   * Add an endpoint
   */
  addEndpoint(config: EndpointConfig): void {
    const url = config.url;

    if (this.endpoints.has(url)) {
      // Update existing
      const existing = this.endpoints.get(url)!;
      this.endpoints.set(url, { ...existing, ...config });
    } else {
      // Add new
      this.endpoints.set(url, {
        priority: 50,
        healthCheckInterval: 30000,
        timeout: 5000,
        maxRetries: 2,
        ...config,
      });

      // Initialize status
      this.status.set(url, {
        url,
        name: config.name || url,
        healthy: false,
        lastCheck: new Date(),
        consecutiveFailures: 0,
        priority: config.priority || 50,
      });

      // Start health check
      this.startHealthCheck(url);
    }
  }

  /**
   * Add multiple endpoints
   */
  addEndpoints(configs: EndpointConfig[]): void {
    configs.forEach((config) => this.addEndpoint(config));
  }

  /**
   * Remove an endpoint
   */
  removeEndpoint(url: string): void {
    this.stopHealthCheck(url);
    this.endpoints.delete(url);
    this.status.delete(url);
  }

  /**
   * Start health check for an endpoint
   */
  private startHealthCheck(url: string): void {
    const config = this.endpoints.get(url);
    if (!config) return;

    // Initial health check
    this.checkHealth(url);

    // Periodic health checks
    const interval = config.healthCheckInterval || 30000;
    const timer = setInterval(() => this.checkHealth(url), interval);
    this.healthCheckTimers.set(url, timer);
  }

  /**
   * Stop health check for an endpoint
   */
  private stopHealthCheck(url: string): void {
    const timer = this.healthCheckTimers.get(url);
    if (timer) {
      clearInterval(timer);
      this.healthCheckTimers.delete(url);
    }
  }

  /**
   * Check health of an endpoint
   */
  private async checkHealth(url: string): Promise<void> {
    const config = this.endpoints.get(url);
    const status = this.status.get(url);

    if (!config || !status) return;

    const startTime = Date.now();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), config.timeout || 5000);

      const headers: Record<string, string> = {
        'Accept': 'application/json',
      };

      if (config.apiKey) {
        headers['Authorization'] = `Bearer ${config.apiKey}`;
      }

      const modelsURL = this.normalizeURL(url, '/v1/models');
      const response = await fetch(modelsURL, {
        signal: controller.signal,
        headers,
      });

      clearTimeout(timeoutId);

      const responseTime = Date.now() - startTime;

      if (response.ok) {
        // Health check passed
        const avgResponseTime = status.responseTime
          ? (status.responseTime * 0.7 + responseTime * 0.3) // EMA
          : responseTime;

        this.status.set(url, {
          ...status,
          healthy: true,
          lastCheck: new Date(),
          lastSuccess: new Date(),
          responseTime: avgResponseTime,
          consecutiveFailures: 0,
          lastError: undefined,
        });
      } else {
        // HTTP error
        this.recordFailure(url, `HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      // Network or timeout error
      this.recordFailure(url, (error as Error).message || 'Unknown error');
    }
  }

  /**
   * Record endpoint failure
   */
  private recordFailure(url: string, error: string): void {
    const status = this.status.get(url);
    if (!status) return;

    const consecutiveFailures = status.consecutiveFailures + 1;

    this.status.set(url, {
      ...status,
      healthy: consecutiveFailures < 3, // Mark unhealthy after 3 consecutive failures
      lastCheck: new Date(),
      lastError: error,
      consecutiveFailures,
    });
  }

  /**
   * Get healthy endpoints sorted by priority and response time
   */
  getHealthyEndpoints(): EndpointStatus[] {
    return Array.from(this.status.values())
      .filter((status) => status.healthy)
      .sort((a, b) => {
        // Primary sort: priority (higher first)
        if (b.priority !== a.priority) {
          return b.priority - a.priority;
        }

        // Secondary sort: response time (lower first)
        const aTime = a.responseTime || 9999;
        const bTime = b.responseTime || 9999;
        return aTime - bTime;
      });
  }

  /**
   * Get next endpoint for load balancing (round-robin among healthy endpoints)
   */
  getNextEndpoint(): string | null {
    const healthy = this.getHealthyEndpoints();

    if (healthy.length === 0) {
      return null;
    }

    // Round-robin
    this.lastUsedIndex = (this.lastUsedIndex + 1) % healthy.length;
    return healthy[this.lastUsedIndex].url;
  }

  /**
   * Get best endpoint based on criteria
   */
  getBestEndpoint(options?: RequestOptions): string | null {
    // Preferred endpoint if specified and healthy
    if (options?.preferredEndpoint) {
      const status = this.status.get(options.preferredEndpoint);
      if (status?.healthy) {
        return options.preferredEndpoint;
      }
    }

    // Otherwise, use highest priority healthy endpoint
    const healthy = this.getHealthyEndpoints();
    return healthy.length > 0 ? healthy[0].url : null;
  }

  /**
   * Make a request with automatic retry and failover
   */
  async request<T>(
    path: string,
    init: RequestInit = {},
    options: RequestOptions = {}
  ): Promise<{ data: T; endpoint: string }> {
    const maxRetries = options.retries ?? 2;
    const timeout = options.timeout || 5000;

    // Get endpoints to try
    const endpoints = options.preferredEndpoint
      ? [options.preferredEndpoint, ...this.getHealthyEndpoints().map((s) => s.url)]
      : this.getHealthyEndpoints().map((s) => s.url);

    const uniqueEndpoints = [...new Set(endpoints)];

    if (uniqueEndpoints.length === 0) {
      throw new Error('No healthy endpoints available');
    }

    let lastError: Error | null = null;

    // Try each endpoint
    for (const endpointURL of uniqueEndpoints) {
      const config = this.endpoints.get(endpointURL);
      if (!config) continue;

      // Try with retries
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), timeout);

          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            ...(init.headers as Record<string, string> || {}),
          };

          if (config.apiKey) {
            headers['Authorization'] = `Bearer ${config.apiKey}`;
          }

          const url = this.normalizeURL(endpointURL, path);
          const response = await fetch(url, {
            ...init,
            signal: controller.signal,
            headers,
          });

          clearTimeout(timeoutId);

          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }

          const data = await response.json() as T;

          // Success - update status
          const status = this.status.get(endpointURL);
          if (status) {
            this.status.set(endpointURL, {
              ...status,
              healthy: true,
              lastSuccess: new Date(),
              consecutiveFailures: 0,
            });
          }

          return { data, endpoint: endpointURL };
        } catch (error) {
          lastError = error as Error;

          // Don't retry on abort
          if (lastError.name === 'AbortError') {
            break;
          }

          // Wait before retry
          if (attempt < maxRetries) {
            await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
          }
        }
      }

      // All retries failed for this endpoint, record failure
      this.recordFailure(endpointURL, lastError?.message || 'Unknown error');
    }

    // All endpoints failed
    throw new Error(`All endpoints failed. Last error: ${lastError?.message}`);
  }

  /**
   * Get models from /v1/models endpoint
   */
  async getModels(options?: RequestOptions): Promise<{ models: any[]; endpoint: string }> {
    const result = await this.request<{ data: any[] }>('/v1/models', {}, options);
    return {
      models: result.data.data || [],
      endpoint: result.endpoint,
    };
  }

  /**
   * Make a chat completion request
   */
  async chatCompletion(
    body: any,
    options?: RequestOptions
  ): Promise<{ response: any; endpoint: string }> {
    const result = await this.request<any>(
      '/v1/chat/completions',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
      options
    );

    return {
      response: result.data,
      endpoint: result.endpoint,
    };
  }

  /**
   * Get endpoint status
   */
  getStatus(url: string): EndpointStatus | undefined {
    return this.status.get(url);
  }

  /**
   * Get all endpoint statuses
   */
  getAllStatuses(): EndpointStatus[] {
    return Array.from(this.status.values());
  }

  /**
   * Normalize URL to include path
   */
  private normalizeURL(baseURL: string, path: string): string {
    const base = baseURL.endsWith('/') ? baseURL.slice(0, -1) : baseURL;
    const p = path.startsWith('/') ? path : `/${path}`;
    return `${base}${p}`;
  }

  /**
   * Stop all health checks
   */
  destroy(): void {
    for (const url of this.healthCheckTimers.keys()) {
      this.stopHealthCheck(url);
    }
  }
}
