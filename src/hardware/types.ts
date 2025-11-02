/**
 * Hardware capability detection types for Zero agent
 */

export type Platform = 'linux' | 'darwin' | 'win32';
export type CPUVendor = 'amd' | 'intel' | 'apple' | 'unknown';
export type GPUVendor = 'amd' | 'nvidia' | 'apple' | 'unknown';
export type ComputeRuntime = 'rocm' | 'cuda' | 'metal' | 'none';

export interface CPUInfo {
  vendor: CPUVendor;
  model: string;
  cores: number;
  isAI: boolean; // AMD Ryzen AI Max, etc.
}

export interface GPUInfo {
  vendor: GPUVendor;
  model: string;
  vram: number; // GB
  compute: ComputeRuntime;
  version?: string; // ROCm 6.4.1, CUDA 12.4, etc.
  architecture?: string; // gfx1151, sm_89, etc.
}

export interface MemoryInfo {
  total: number; // GB
  available: number; // GB
  isUnified: boolean; // Apple Silicon, AMD APU
}

export interface OptimizationInfo {
  kernelVersion?: string;
  supportsOptimization: boolean;
  optimizationApplied: boolean;
}

export interface HardwareCapability {
  platform: Platform;
  cpu: CPUInfo;
  gpu?: GPUInfo;
  memory: MemoryInfo;
  optimization: OptimizationInfo;
}

export interface DetectionError {
  component: string;
  error: string;
  fallback: boolean;
}
