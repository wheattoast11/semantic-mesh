/**
 * Hardware capability assessment helpers
 */

import { HardwareCapability, ComputeRuntime } from './types.js';

/**
 * Check if hardware can run a model of given size
 * @param hardware Hardware capability
 * @param modelSizeGB Model size in GB
 * @param overheadFactor Overhead multiplier (default 1.2 for 20% overhead)
 */
export function canRunModel(
  hardware: HardwareCapability,
  modelSizeGB: number,
  overheadFactor: number = 1.2
): boolean {
  const requiredMemory = modelSizeGB * overheadFactor;

  // Use GPU VRAM if available
  if (hardware.gpu?.vram && hardware.gpu.vram > 0) {
    return hardware.gpu.vram >= requiredMemory;
  }

  // Fall back to system RAM
  return hardware.memory.available >= requiredMemory;
}

/**
 * Estimate inference performance in tokens/second
 * @param hardware Hardware capability
 * @param modelSizeGB Model size in GB
 */
export function estimatePerformance(
  hardware: HardwareCapability,
  modelSizeGB: number
): number {
  const compute = hardware.gpu?.compute || 'none';
  const vram = hardware.gpu?.vram || 0;
  const isUnified = hardware.memory.isUnified;
  const cores = hardware.cpu.cores;

  // Base performance factors
  let tokensPerSecond = 0;

  switch (compute) {
    case 'cuda': {
      // NVIDIA GPU - typically fastest
      // RTX 4090: ~100 tokens/s for 7B, ~40 tokens/s for 13B
      const basePerformance = 100;
      const scaleFactor = Math.max(0.1, 1 - (modelSizeGB / 20));
      tokensPerSecond = basePerformance * scaleFactor * (vram / 24);
      break;
    }

    case 'rocm': {
      // AMD GPU with ROCm
      // Slightly slower than CUDA but improving
      const basePerformance = 80;
      const scaleFactor = Math.max(0.1, 1 - (modelSizeGB / 20));
      tokensPerSecond = basePerformance * scaleFactor * (vram / 24);
      break;
    }

    case 'metal': {
      // Apple Metal - efficient but memory bandwidth limited
      const basePerformance = 60;
      const scaleFactor = Math.max(0.1, 1 - (modelSizeGB / 20));
      const memoryFactor = isUnified ? 1.2 : 1.0;
      tokensPerSecond = basePerformance * scaleFactor * memoryFactor;
      break;
    }

    case 'none': {
      // CPU-only inference - much slower
      const basePerformance = 10;
      const scaleFactor = Math.max(0.05, 1 - (modelSizeGB / 10));
      const coreFactor = Math.min(2.0, cores / 8);
      tokensPerSecond = basePerformance * scaleFactor * coreFactor;
      break;
    }
  }

  return Math.max(1, Math.round(tokensPerSecond));
}

/**
 * Get recommended model sizes for this hardware
 * @param hardware Hardware capability
 */
export function getRecommendedModelSizes(hardware: HardwareCapability): {
  min: number;
  recommended: number;
  max: number;
} {
  const availableMemory = hardware.gpu?.vram || hardware.memory.available;

  // Conservative estimates with overhead
  const maxSize = Math.floor(availableMemory / 1.3);
  const recommendedSize = Math.floor(availableMemory / 2.0);
  const minSize = Math.min(3, recommendedSize); // Minimum 3B models

  return {
    min: minSize,
    recommended: recommendedSize,
    max: maxSize,
  };
}

/**
 * Get compute runtime priority for model loading
 * Higher score = better runtime
 */
export function getComputePriority(compute: ComputeRuntime): number {
  switch (compute) {
    case 'cuda': return 100;
    case 'rocm': return 90;
    case 'metal': return 80;
    case 'none': return 10;
    default: return 0;
  }
}

/**
 * Check if hardware supports quantization
 */
export function supportsQuantization(hardware: HardwareCapability): {
  int8: boolean;
  int4: boolean;
  fp16: boolean;
} {
  const compute = hardware.gpu?.compute || 'none';

  // Most modern GPUs support various quantization levels
  const hasGPU = compute !== 'none';

  return {
    fp16: hasGPU, // Half-precision
    int8: hasGPU, // 8-bit quantization
    int4: hasGPU && (compute === 'cuda' || compute === 'rocm'), // 4-bit (GPTQ, AWQ)
  };
}

/**
 * Get optimal batch size for inference
 */
export function getOptimalBatchSize(
  hardware: HardwareCapability,
  modelSizeGB: number
): number {
  const availableMemory = hardware.gpu?.vram || hardware.memory.available;
  const memoryAfterModel = availableMemory - (modelSizeGB * 1.2);

  if (memoryAfterModel <= 2) return 1;
  if (memoryAfterModel <= 4) return 2;
  if (memoryAfterModel <= 8) return 4;
  if (memoryAfterModel <= 16) return 8;
  return 16;
}

/**
 * Format hardware capability as human-readable string
 */
export function formatCapability(hardware: HardwareCapability): string {
  const lines: string[] = [];

  lines.push(`Platform: ${hardware.platform}`);
  lines.push(`CPU: ${hardware.cpu.model} (${hardware.cpu.cores} cores)`);

  if (hardware.gpu) {
    lines.push(`GPU: ${hardware.gpu.model} (${hardware.gpu.vram.toFixed(1)}GB VRAM)`);
    if (hardware.gpu.compute !== 'none') {
      lines.push(`Compute: ${hardware.gpu.compute.toUpperCase()} ${hardware.gpu.version || ''}`);
    }
    if (hardware.gpu.architecture) {
      lines.push(`Architecture: ${hardware.gpu.architecture}`);
    }
  }

  lines.push(
    `Memory: ${hardware.memory.total.toFixed(1)}GB total, ` +
    `${hardware.memory.available.toFixed(1)}GB available` +
    (hardware.memory.isUnified ? ' (unified)' : '')
  );

  if (hardware.optimization.optimizationApplied) {
    lines.push('Optimization: Applied');
  }

  return lines.join('\n');
}

/**
 * Get hardware tier classification
 */
export function getHardwareTier(hardware: HardwareCapability): 'high' | 'medium' | 'low' {
  const compute = hardware.gpu?.compute || 'none';
  const vram = hardware.gpu?.vram || 0;
  const hasGPU = compute !== 'none';

  // High-end: Dedicated GPU with 16GB+ VRAM or high-end unified memory
  if ((hasGPU && vram >= 16) || (hardware.memory.isUnified && hardware.memory.total >= 64)) {
    return 'high';
  }

  // Medium: GPU with 8-16GB VRAM or good unified memory
  if ((hasGPU && vram >= 8) || (hardware.memory.isUnified && hardware.memory.total >= 32)) {
    return 'medium';
  }

  // Low: CPU-only or small GPU
  return 'low';
}
