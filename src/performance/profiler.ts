// Performance profiler for Zero
import { performance } from 'perf_hooks';

export interface ProfileResult {
  name: string;
  duration: number;
  timestamp: number;
  metadata?: Record<string, any>;
}

export class PerformanceProfiler {
  private measurements: Map<string, number> = new Map();
  private results: ProfileResult[] = [];
  private maxResults: number = 1000;

  // Start timing a section
  start(name: string): void {
    this.measurements.set(name, performance.now());
  }

  // End timing and record result
  end(name: string, metadata?: Record<string, any>): ProfileResult | null {
    const startTime = this.measurements.get(name);
    if (!startTime) {
      console.warn(`No start time found for: ${name}`);
      return null;
    }

    const duration = performance.now() - startTime;
    const result: ProfileResult = {
      name,
      duration,
      timestamp: Date.now(),
      metadata,
    };

    this.results.push(result);
    this.measurements.delete(name);

    // Trim results if too many
    if (this.results.length > this.maxResults) {
      this.results = this.results.slice(-this.maxResults);
    }

    return result;
  }

  // Get all results
  getResults(): ProfileResult[] {
    return [...this.results];
  }

  // Get results by name
  getResultsByName(name: string): ProfileResult[] {
    return this.results.filter((r) => r.name === name);
  }

  // Get statistics
  getStats(name: string): {
    count: number;
    min: number;
    max: number;
    avg: number;
    p50: number;
    p95: number;
    p99: number;
  } | null {
    const results = this.getResultsByName(name);
    if (results.length === 0) return null;

    const durations = results.map((r) => r.duration).sort((a, b) => a - b);

    return {
      count: durations.length,
      min: durations[0],
      max: durations[durations.length - 1],
      avg: durations.reduce((a, b) => a + b, 0) / durations.length,
      p50: durations[Math.floor(durations.length * 0.5)],
      p95: durations[Math.floor(durations.length * 0.95)],
      p99: durations[Math.floor(durations.length * 0.99)],
    };
  }

  // Generate report
  generateReport(): string {
    const sections = new Set(this.results.map((r) => r.name));
    let report = '# Performance Report\n\n';

    for (const section of sections) {
      const stats = this.getStats(section);
      if (!stats) continue;

      report += `## ${section}\n`;
      report += `- Count: ${stats.count}\n`;
      report += `- Min: ${stats.min.toFixed(2)}ms\n`;
      report += `- Max: ${stats.max.toFixed(2)}ms\n`;
      report += `- Avg: ${stats.avg.toFixed(2)}ms\n`;
      report += `- P50: ${stats.p50.toFixed(2)}ms\n`;
      report += `- P95: ${stats.p95.toFixed(2)}ms\n`;
      report += `- P99: ${stats.p99.toFixed(2)}ms\n\n`;
    }

    return report;
  }

  // Clear results
  clear(): void {
    this.results = [];
    this.measurements.clear();
  }
}

// Singleton instance
export const profiler = new PerformanceProfiler();

// Helper function for timing async operations
export async function profile<T>(
  name: string,
  fn: () => Promise<T>,
  metadata?: Record<string, any>
): Promise<T> {
  profiler.start(name);
  try {
    return await fn();
  } finally {
    profiler.end(name, metadata);
  }
}
