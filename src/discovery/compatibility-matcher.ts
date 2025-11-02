/**
 * Compatibility Matcher for Zero agent
 * Intelligently matches models to hardware capabilities
 *
 * Scoring algorithm considers:
 * - Memory fit (critical)
 * - Compute runtime compatibility
 * - Context length capabilities
 * - Performance characteristics
 */

import { HardwareCapability, ComputeRuntime } from '../hardware/types.js';
import { ModelInfo } from './model-scanner.js';

export interface MatchScore {
  overall: number; // 0-100, higher is better
  memory: number; // 0-100
  compute: number; // 0-100
  context: number; // 0-100
  performance: number; // 0-100
  fits: boolean; // Critical: can this model fit at all?
}

export interface MatchResult {
  model: ModelInfo;
  score: MatchScore;
  reasons: string[];
  warnings: string[];
  recommendation: 'excellent' | 'good' | 'acceptable' | 'poor' | 'incompatible';
}

export interface MatchCriteria {
  minContextLength?: number; // Minimum context window needed
  preferredContextLength?: number; // Preferred context window
  requireCapability?: string; // e.g., "chat", "embeddings"
  preferQuantization?: string[]; // e.g., ["Q4_0", "Q8_0"]
  maxMemoryUsage?: number; // Max memory in GB (override hardware detection)
}

export class CompatibilityMatcher {
  private hardware: HardwareCapability;

  constructor(hardware: HardwareCapability) {
    this.hardware = hardware;
  }

  /**
   * Calculate available VRAM/memory for models
   */
  getAvailableMemory(): number {
    if (this.hardware.memory.isUnified) {
      // Unified memory: allocate 75% for models (conservative)
      return this.hardware.memory.total * 0.75;
    }

    // Discrete GPU: use VRAM
    return this.hardware.gpu?.vram || 0;
  }

  /**
   * Estimate model memory requirements
   */
  estimateModelMemory(model: ModelInfo): number {
    if (!model.parameters) {
      // Unknown size - return high estimate to be safe
      return 100;
    }

    // Bytes per parameter based on quantization
    let bytesPerParam = 2; // Default: FP16

    if (model.quantization) {
      const quant = model.quantization.toLowerCase();
      if (quant.includes('q2')) bytesPerParam = 0.25;
      else if (quant.includes('q3')) bytesPerParam = 0.375;
      else if (quant.includes('q4')) bytesPerParam = 0.5;
      else if (quant.includes('q5')) bytesPerParam = 0.625;
      else if (quant.includes('q6')) bytesPerParam = 0.75;
      else if (quant.includes('q8')) bytesPerParam = 1.0;
      else if (quant.includes('fp8')) bytesPerParam = 1.0;
      else if (quant.includes('fp16')) bytesPerParam = 2.0;
      else if (quant.includes('fp32')) bytesPerParam = 4.0;
    }

    // Model weights + overhead (20% for KV cache, activations, etc.)
    const weightsGB = model.parameters * bytesPerParam;
    const totalGB = weightsGB * 1.2;

    return totalGB;
  }

  /**
   * Score memory compatibility
   */
  private scoreMemory(model: ModelInfo): { score: number; fits: boolean; reason: string } {
    const available = this.getAvailableMemory();
    const required = this.estimateModelMemory(model);

    if (required > available) {
      return {
        score: 0,
        fits: false,
        reason: `Requires ${required.toFixed(1)}GB but only ${available.toFixed(1)}GB available`,
      };
    }

    // Score based on utilization percentage
    const utilization = required / available;

    if (utilization < 0.5) {
      // Under 50% - excellent, plenty of headroom
      return {
        score: 100,
        fits: true,
        reason: `Uses ${(utilization * 100).toFixed(0)}% of available memory (${required.toFixed(1)}GB / ${available.toFixed(1)}GB)`,
      };
    } else if (utilization < 0.75) {
      // 50-75% - good, reasonable fit
      return {
        score: 85,
        fits: true,
        reason: `Uses ${(utilization * 100).toFixed(0)}% of available memory (${required.toFixed(1)}GB / ${available.toFixed(1)}GB)`,
      };
    } else if (utilization < 0.9) {
      // 75-90% - acceptable, tight fit
      return {
        score: 70,
        fits: true,
        reason: `Uses ${(utilization * 100).toFixed(0)}% of available memory (${required.toFixed(1)}GB / ${available.toFixed(1)}GB) - tight fit`,
      };
    } else {
      // 90-100% - poor, very tight
      return {
        score: 50,
        fits: true,
        reason: `Uses ${(utilization * 100).toFixed(0)}% of available memory (${required.toFixed(1)}GB / ${available.toFixed(1)}GB) - very tight, may cause swapping`,
      };
    }
  }

  /**
   * Score compute runtime compatibility
   */
  private scoreCompute(model: ModelInfo): { score: number; reason: string } {
    const runtime = this.hardware.gpu?.compute || 'none';

    // All models work on all runtimes via framework abstractions
    // Score based on optimization level

    if (runtime === 'none') {
      return {
        score: 60,
        reason: 'CPU-only inference (no GPU acceleration)',
      };
    }

    // Optimal cases
    if (runtime === 'metal' && this.hardware.cpu.vendor === 'apple') {
      return {
        score: 100,
        reason: 'Optimized for Apple Silicon with Metal + MLX',
      };
    }

    if (runtime === 'rocm' && this.hardware.gpu?.vendor === 'amd') {
      const version = this.hardware.gpu.version;
      if (version && parseFloat(version) >= 6.4) {
        return {
          score: 95,
          reason: `ROCm ${version} with full optimization`,
        };
      }
      return {
        score: 85,
        reason: 'ROCm available but may need updates for optimal performance',
      };
    }

    if (runtime === 'cuda' && this.hardware.gpu?.vendor === 'nvidia') {
      return {
        score: 100,
        reason: 'CUDA with mature ecosystem',
      };
    }

    // Runtime available but not optimal
    return {
      score: 75,
      reason: `${runtime} runtime available`,
    };
  }

  /**
   * Score context length compatibility
   */
  private scoreContext(model: ModelInfo, criteria?: MatchCriteria): { score: number; reason: string } {
    const modelContext = model.context_length || 4096; // Default to 4K
    const minRequired = criteria?.minContextLength || 2048;
    const preferred = criteria?.preferredContextLength || 8192;

    if (modelContext < minRequired) {
      return {
        score: 0,
        reason: `Context ${modelContext} below minimum ${minRequired}`,
      };
    }

    if (modelContext >= preferred) {
      return {
        score: 100,
        reason: `Context ${modelContext} meets or exceeds preference (${preferred})`,
      };
    }

    // Score proportionally between min and preferred
    const ratio = (modelContext - minRequired) / (preferred - minRequired);
    const score = 50 + ratio * 50; // 50-100 range

    return {
      score,
      reason: `Context ${modelContext} between minimum and preferred`,
    };
  }

  /**
   * Score performance characteristics
   */
  private scorePerformance(model: ModelInfo): { score: number; reason: string } {
    // Smaller, quantized models = better performance
    const params = model.parameters || 70; // Default to 70B if unknown
    const quant = model.quantization || 'FP16';

    let score = 100;
    const reasons: string[] = [];

    // Parameter count impact (smaller = faster)
    if (params <= 7) {
      reasons.push('Small model (fast inference)');
    } else if (params <= 13) {
      score -= 10;
      reasons.push('Medium model (good balance)');
    } else if (params <= 30) {
      score -= 20;
      reasons.push('Large model (slower inference)');
    } else if (params <= 70) {
      score -= 30;
      reasons.push('Very large model (slow inference)');
    } else {
      score -= 40;
      reasons.push('Massive model (very slow inference)');
    }

    // Quantization impact (more quantized = faster)
    if (quant.includes('Q2') || quant.includes('Q3')) {
      reasons.push('Aggressive quantization (fastest, lower quality)');
    } else if (quant.includes('Q4')) {
      score -= 5;
      reasons.push('Q4 quantization (good speed/quality balance)');
    } else if (quant.includes('Q5') || quant.includes('Q6')) {
      score -= 10;
      reasons.push('Q5/Q6 quantization (slower but better quality)');
    } else if (quant.includes('Q8')) {
      score -= 15;
      reasons.push('Q8 quantization (slow but high quality)');
    } else if (quant.includes('FP16')) {
      score -= 20;
      reasons.push('FP16 (slowest, best quality)');
    }

    return {
      score: Math.max(0, score),
      reason: reasons.join(', '),
    };
  }

  /**
   * Match a single model to hardware
   */
  match(model: ModelInfo, criteria?: MatchCriteria): MatchResult {
    const memory = this.scoreMemory(model);
    const compute = this.scoreCompute(model);
    const context = this.scoreContext(model, criteria);
    const performance = this.scorePerformance(model);

    // Overall score: weighted average
    // Memory is critical (40%), compute (25%), context (20%), performance (15%)
    const overall = memory.fits
      ? memory.score * 0.4 + compute.score * 0.25 + context.score * 0.2 + performance.score * 0.15
      : 0;

    const reasons: string[] = [memory.reason, compute.reason, context.reason, performance.reason];
    const warnings: string[] = [];

    // Add warnings
    if (!memory.fits) {
      warnings.push('Model too large for available memory');
    } else if (memory.score < 70) {
      warnings.push('Tight memory fit - may cause swapping or OOM');
    }

    if (context.score < 50) {
      warnings.push('Context length below requirements');
    }

    if (performance.score < 50) {
      warnings.push('Large model - expect slow inference');
    }

    // Check capability requirements
    if (criteria?.requireCapability) {
      const hasCapability = model.capabilities?.includes(criteria.requireCapability);
      if (!hasCapability) {
        warnings.push(`Missing required capability: ${criteria.requireCapability}`);
      }
    }

    // Determine recommendation
    let recommendation: MatchResult['recommendation'];
    if (!memory.fits) {
      recommendation = 'incompatible';
    } else if (overall >= 85) {
      recommendation = 'excellent';
    } else if (overall >= 70) {
      recommendation = 'good';
    } else if (overall >= 50) {
      recommendation = 'acceptable';
    } else {
      recommendation = 'poor';
    }

    return {
      model,
      score: {
        overall,
        memory: memory.score,
        compute: compute.score,
        context: context.score,
        performance: performance.score,
        fits: memory.fits,
      },
      reasons,
      warnings,
      recommendation,
    };
  }

  /**
   * Match multiple models and rank by compatibility
   */
  matchAll(models: ModelInfo[], criteria?: MatchCriteria): MatchResult[] {
    return models
      .map((model) => this.match(model, criteria))
      .sort((a, b) => b.score.overall - a.score.overall);
  }

  /**
   * Get best matching model
   */
  getBestMatch(models: ModelInfo[], criteria?: MatchCriteria): MatchResult | null {
    const results = this.matchAll(models, criteria);

    // Filter to compatible models only
    const compatible = results.filter((r) => r.score.fits);

    return compatible.length > 0 ? compatible[0] : null;
  }

  /**
   * Get top N matching models
   */
  getTopMatches(models: ModelInfo[], n: number, criteria?: MatchCriteria): MatchResult[] {
    const results = this.matchAll(models, criteria);
    const compatible = results.filter((r) => r.score.fits);

    return compatible.slice(0, n);
  }

  /**
   * Filter models by compatibility threshold
   */
  filterByScore(models: ModelInfo[], minScore: number, criteria?: MatchCriteria): MatchResult[] {
    const results = this.matchAll(models, criteria);

    return results.filter((r) => r.score.overall >= minScore && r.score.fits);
  }
}
