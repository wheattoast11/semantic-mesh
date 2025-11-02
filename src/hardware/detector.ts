/**
 * Hardware capability detector for Zero agent
 * Dynamically detects local hardware for hardware-aware model routing
 */

import * as si from 'systeminformation';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as os from 'os';
import {
  HardwareCapability,
  Platform,
  CPUVendor,
  GPUVendor,
  ComputeRuntime,
  DetectionError,
  CPUInfo,
  GPUInfo,
  MemoryInfo,
  OptimizationInfo,
} from './types.js';

const execAsync = promisify(exec);

export class HardwareDetector {
  private capability: HardwareCapability | null = null;
  private detectionErrors: DetectionError[] = [];

  /**
   * Detect all hardware capabilities
   */
  async detect(): Promise<HardwareCapability> {
    this.detectionErrors = [];

    const [cpu, graphics, mem, osInfo] = await Promise.all([
      si.cpu().catch((e) => this.recordError('CPU', e)),
      si.graphics().catch((e) => this.recordError('Graphics', e)),
      si.mem().catch((e) => this.recordError('Memory', e)),
      si.osInfo().catch((e) => this.recordError('OS', e)),
    ]);

    const platform = this.detectPlatform(osInfo);
    const cpuInfo = await this.detectCPU(cpu);
    const gpuInfo = await this.detectGPU(graphics, platform);
    const memoryInfo = this.detectMemory(mem, cpuInfo, gpuInfo);
    const optimizationInfo = await this.detectOptimization(platform, cpuInfo, gpuInfo);

    this.capability = {
      platform,
      cpu: cpuInfo,
      gpu: gpuInfo,
      memory: memoryInfo,
      optimization: optimizationInfo,
    };

    return this.capability;
  }

  /**
   * Check if hardware is AMD Strix Halo
   */
  isStrixHalo(): boolean {
    if (!this.capability) return false;

    const cpu = this.capability.cpu;
    const gpu = this.capability.gpu;

    // AMD Ryzen AI Max with large unified memory
    const isRyzenAIMax = cpu.vendor === 'amd' && cpu.model.toLowerCase().includes('ryzen ai max');
    const hasStrixGPU = gpu?.model.toLowerCase().includes('radeon 806') || gpu?.architecture === 'gfx1151';
    const hasLargeUnifiedMemory = this.capability.memory.isUnified && this.capability.memory.total >= 64;

    return isRyzenAIMax && (hasStrixGPU || hasLargeUnifiedMemory);
  }

  /**
   * Check if hardware is Apple Silicon
   */
  isAppleSilicon(): boolean {
    if (!this.capability) return false;

    // Check architecture (arm64) for Apple Silicon
    return (
      this.capability.platform === 'darwin' &&
      (this.capability.cpu.vendor === 'apple' || os.arch() === 'arm64') &&
      this.capability.memory.isUnified
    );
  }

  /**
   * Get optimal VRAM allocation based on hardware
   */
  getOptimalVRAM(): number {
    if (!this.capability) return 0;

    const totalRAM = this.capability.memory.total;

    // AMD Strix Halo - large unified memory, can allocate up to 75%
    if (this.isStrixHalo()) {
      if (totalRAM >= 128) return 96; // 128GB system
      if (totalRAM >= 64) return 48; // 64GB system
      return Math.floor(totalRAM * 0.6);
    }

    // Apple Silicon - unified memory, dynamically managed
    if (this.isAppleSilicon()) {
      return Math.floor(totalRAM * 0.8);
    }

    // Discrete GPU - use reported VRAM
    if (this.capability.gpu?.vram) {
      return this.capability.gpu.vram;
    }

    // Fallback to conservative RAM allocation
    return Math.floor(totalRAM * 0.4);
  }

  /**
   * Get detection errors
   */
  getErrors(): DetectionError[] {
    return this.detectionErrors;
  }

  /**
   * Get current capability (must call detect first)
   */
  getCapability(): HardwareCapability | null {
    return this.capability;
  }

  private detectPlatform(osInfo: any): Platform {
    const platform = os.platform();
    if (platform === 'linux') return 'linux';
    if (platform === 'darwin') return 'darwin';
    if (platform === 'win32') return 'win32';
    return 'linux'; // default fallback
  }

  private async detectCPU(cpuData: any): Promise<CPUInfo> {
    if (!cpuData) {
      return {
        vendor: 'unknown',
        model: 'Unknown CPU',
        cores: os.cpus().length,
        isAI: false,
      };
    }

    const vendor = this.normalizeCPUVendor(cpuData.manufacturer);
    const model = cpuData.brand || 'Unknown CPU';
    const cores = cpuData.cores || os.cpus().length;

    // Detect AI-enhanced CPUs
    const isAI = model.toLowerCase().includes('ryzen ai') ||
                 model.toLowerCase().includes('core ultra') ||
                 model.toLowerCase().includes('neural');

    return { vendor, model, cores, isAI };
  }

  private async detectGPU(graphicsData: any, platform: Platform): Promise<GPUInfo | undefined> {
    if (!graphicsData?.controllers?.length) {
      return undefined;
    }

    const controller = graphicsData.controllers[0];
    const vendor = this.normalizeGPUVendor(controller.vendor);
    const model = controller.model || 'Unknown GPU';
    const vramMB = controller.vram || 0;
    const vram = vramMB / 1024; // Convert MB to GB

    // Detect compute runtime
    const compute = await this.detectComputeRuntime(vendor, platform);
    const version = await this.detectComputeVersion(compute);
    const architecture = await this.detectGPUArchitecture(vendor, model, compute);

    return {
      vendor,
      model,
      vram,
      compute,
      version,
      architecture,
    };
  }

  private detectMemory(memData: any, cpu: CPUInfo, gpu?: GPUInfo): MemoryInfo {
    const totalBytes = memData?.total || os.totalmem();
    const availableBytes = memData?.available || os.freemem();

    const total = Math.round((totalBytes / (1024 ** 3)) * 10) / 10; // GB, 1 decimal
    const available = Math.round((availableBytes / (1024 ** 3)) * 10) / 10;

    // Detect unified memory (Apple Silicon or AMD APU)
    const isUnified = cpu.vendor === 'apple' ||
                      (cpu.vendor === 'amd' && (!gpu || gpu.vendor === 'amd')) ||
                      (os.platform() === 'darwin' && os.arch() === 'arm64'); // Apple Silicon fallback

    return { total, available, isUnified };
  }

  private async detectOptimization(
    platform: Platform,
    cpu: CPUInfo,
    gpu?: GPUInfo
  ): Promise<OptimizationInfo> {
    let kernelVersion: string | undefined;
    let supportsOptimization = false;
    let optimizationApplied = false;

    // Detect kernel version on Linux
    if (platform === 'linux') {
      try {
        const { stdout } = await execAsync('uname -r');
        kernelVersion = stdout.trim();

        // Check if custom kernel optimizations are available
        const majorMinor = kernelVersion.split('.').slice(0, 2).join('.');
        const versionNum = parseFloat(majorMinor);
        supportsOptimization = versionNum >= 6.4; // ROCm 6.4+ requires kernel 6.4+
      } catch (e) {
        this.recordError('Kernel', e);
      }
    }

    // Check if optimizations are actually applied
    if (gpu?.compute === 'rocm' && gpu?.version) {
      optimizationApplied = true;
    } else if (gpu?.compute === 'cuda' && gpu?.version) {
      optimizationApplied = true;
    } else if (gpu?.compute === 'metal') {
      optimizationApplied = true;
    }

    return {
      kernelVersion,
      supportsOptimization,
      optimizationApplied,
    };
  }

  private async detectComputeRuntime(vendor: GPUVendor, platform: Platform): Promise<ComputeRuntime> {
    // Apple Metal
    if (vendor === 'apple' || (platform === 'darwin' && vendor === 'amd')) {
      return 'metal';
    }

    // NVIDIA CUDA
    if (vendor === 'nvidia') {
      try {
        await execAsync('nvidia-smi --version');
        return 'cuda';
      } catch {
        return 'none';
      }
    }

    // AMD ROCm
    if (vendor === 'amd') {
      try {
        await execAsync('rocm-smi --version');
        return 'rocm';
      } catch {
        return 'none';
      }
    }

    return 'none';
  }

  private async detectComputeVersion(compute: ComputeRuntime): Promise<string | undefined> {
    try {
      switch (compute) {
        case 'rocm': {
          const { stdout } = await execAsync('rocm-smi --version');
          const match = stdout.match(/ROCm version:\s*(\S+)/i) || stdout.match(/(\d+\.\d+\.\d+)/);
          return match ? match[1] : undefined;
        }
        case 'cuda': {
          const { stdout } = await execAsync('nvidia-smi --query-gpu=driver_version --format=csv,noheader');
          return stdout.trim();
        }
        case 'metal': {
          // Metal version tied to macOS version
          const { stdout } = await execAsync('sw_vers -productVersion');
          return `macOS ${stdout.trim()}`;
        }
        default:
          return undefined;
      }
    } catch (e) {
      this.recordError(`${compute} version`, e);
      return undefined;
    }
  }

  private async detectGPUArchitecture(
    vendor: GPUVendor,
    model: string,
    compute: ComputeRuntime
  ): Promise<string | undefined> {
    try {
      if (vendor === 'amd' && compute === 'rocm') {
        const { stdout } = await execAsync('rocm-smi --showproductname');

        // Check for gfx1151 (Strix Halo)
        if (model.toLowerCase().includes('806') || stdout.includes('gfx1151')) {
          return 'gfx1151';
        }

        // Try to extract gfx version
        const gfxMatch = stdout.match(/gfx(\d+)/i);
        return gfxMatch ? gfxMatch[0] : undefined;
      }

      if (vendor === 'nvidia' && compute === 'cuda') {
        // NVIDIA compute capability (sm_XX)
        const { stdout } = await execAsync('nvidia-smi --query-gpu=compute_cap --format=csv,noheader');
        const cap = stdout.trim().replace('.', '');
        return `sm_${cap}`;
      }

      if (vendor === 'apple') {
        // Apple GPU architecture from model
        if (model.includes('M1')) return 'apple-m1';
        if (model.includes('M2')) return 'apple-m2';
        if (model.includes('M3')) return 'apple-m3';
        if (model.includes('M4')) return 'apple-m4';
      }
    } catch (e) {
      this.recordError('GPU architecture', e);
    }

    return undefined;
  }

  private normalizeCPUVendor(vendor: string | undefined): CPUVendor {
    if (!vendor) {
      // On macOS, vendor might be empty - check platform
      if (os.platform() === 'darwin') {
        // Check if arm64 (Apple Silicon)
        if (os.arch() === 'arm64') return 'apple';
      }
      return 'unknown';
    }
    const v = vendor.toLowerCase();
    if (v.includes('amd')) return 'amd';
    if (v.includes('intel')) return 'intel';
    if (v.includes('apple')) return 'apple';
    return 'unknown';
  }

  private normalizeGPUVendor(vendor: string | undefined): GPUVendor {
    if (!vendor) return 'unknown';
    const v = vendor.toLowerCase();
    if (v.includes('amd') || v.includes('ati')) return 'amd';
    if (v.includes('nvidia')) return 'nvidia';
    if (v.includes('apple')) return 'apple';
    return 'unknown';
  }

  private recordError(component: string, error: any): undefined {
    this.detectionErrors.push({
      component,
      error: error?.message || String(error),
      fallback: true,
    });
    return undefined;
  }
}
