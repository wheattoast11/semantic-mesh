/**
 * ML Kernel Optimizer for Zero agent
 * Applies kernel-level optimizations for unified memory architectures
 *
 * Based on AMD Strix Halo and Apple Silicon unified memory optimization patterns
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import { HardwareCapability, Platform, ComputeRuntime } from './types.js';

const execAsync = promisify(exec);

export interface KernelVersion {
  major: number;
  minor: number;
  patch: number;
  full: string;
}

export interface OptimizationConfig {
  targetVRAM: number; // GB to allocate for GPU
  enableIOMMU?: boolean; // Default: false (disabled for lower latency)
  cpuGovernor?: 'performance' | 'powersave' | 'schedutil'; // Default: performance
  swappiness?: number; // Default: 133 when VRAM swap > 2x disk speed
  enableHugePages?: boolean; // Default: true
}

export interface OptimizationResult {
  success: boolean;
  applied: string[];
  skipped: string[];
  errors: string[];
  backupPath?: string;
  needsReboot: boolean;
}

export interface TTMParameters {
  pages_limit: number;
  page_pool_size: number;
  method: 'modern' | 'legacy'; // modern = amdttm.*, legacy = ttm.*
}

export class MLKernelOptimizer {
  private platform: Platform;
  private hardware: HardwareCapability;
  private kernelVersion: KernelVersion | null = null;

  constructor(hardware: HardwareCapability) {
    this.hardware = hardware;
    this.platform = hardware.platform;
  }

  /**
   * Detect kernel version (Linux only)
   */
  async detectKernelVersion(): Promise<KernelVersion | null> {
    if (this.platform !== 'linux') {
      return null;
    }

    try {
      const { stdout } = await execAsync('uname -r');
      const versionStr = stdout.trim();
      const parts = versionStr.split('.').map((p) => parseInt(p.replace(/\D/g, ''), 10));

      this.kernelVersion = {
        major: parts[0] || 0,
        minor: parts[1] || 0,
        patch: parts[2] || 0,
        full: versionStr,
      };

      return this.kernelVersion;
    } catch (error) {
      return null;
    }
  }

  /**
   * Calculate TTM parameters for desired VRAM allocation
   * Formula: GB × 1024 × 1024 ÷ 4.096
   */
  calculateTTMParameters(targetVRAMGB: number): TTMParameters {
    const pages = Math.floor((targetVRAMGB * 1024 * 1024) / 4.096);

    // Use modern amdttm.* parameters for kernel 6.1+
    const useModern = this.kernelVersion &&
                      (this.kernelVersion.major > 6 ||
                       (this.kernelVersion.major === 6 && this.kernelVersion.minor >= 1));

    return {
      pages_limit: pages,
      page_pool_size: pages,
      method: useModern ? 'modern' : 'legacy',
    };
  }

  /**
   * Generate GRUB kernel parameters for AMD Strix Halo
   */
  generateAMDKernelParams(config: OptimizationConfig): string[] {
    const ttm = this.calculateTTMParameters(config.targetVRAM);
    const params: string[] = [];

    // TTM parameters (modern or legacy)
    if (ttm.method === 'modern') {
      params.push(`amdttm.pages_limit=${ttm.pages_limit}`);
      params.push(`amdttm.page_pool_size=${ttm.page_pool_size}`);
    } else {
      // Legacy support for kernel < 6.1
      params.push(`ttm.pages_limit=${ttm.pages_limit}`);
      params.push(`amdgpu.gttsize=${Math.floor(config.targetVRAM * 1024)}`);
    }

    // IOMMU configuration
    if (config.enableIOMMU === false) {
      params.push('amd_iommu=off');
    }

    // Additional optimizations
    params.push('amdgpu.ppfeaturemask=0xffffffff'); // Enable all power features
    params.push('amdgpu.gpu_recovery=1'); // Enable GPU recovery
    params.push('amdgpu.dpm=1'); // Enable dynamic power management

    return params;
  }

  /**
   * Apply CPU governor setting (requires root)
   */
  async applyCPUGovernor(governor: string = 'performance'): Promise<boolean> {
    if (this.platform !== 'linux') {
      return false;
    }

    try {
      // Check if cpupower is available
      await execAsync('which cpupower');
      await execAsync(`sudo cpupower frequency-set -g ${governor}`);
      return true;
    } catch {
      // Fallback to direct sysfs write
      try {
        const cpuCount = this.hardware.cpu.cores;
        for (let i = 0; i < cpuCount; i++) {
          const governorPath = `/sys/devices/system/cpu/cpu${i}/cpufreq/scaling_governor`;
          await execAsync(`echo ${governor} | sudo tee ${governorPath}`);
        }
        return true;
      } catch {
        return false;
      }
    }
  }

  /**
   * Configure VM swappiness (requires root)
   */
  async configureSwappiness(swappiness: number): Promise<boolean> {
    if (this.platform !== 'linux') {
      return false;
    }

    try {
      await execAsync(`sudo sysctl -w vm.swappiness=${swappiness}`);

      // Make persistent
      const sysctlConf = '/etc/sysctl.d/99-vram-swappiness.conf';
      const content = `vm.swappiness=${swappiness}\n`;
      await execAsync(`echo "${content}" | sudo tee ${sysctlConf}`);

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Enable transparent huge pages (requires root)
   */
  async enableHugePages(): Promise<boolean> {
    if (this.platform !== 'linux') {
      return false;
    }

    try {
      await execAsync('echo always | sudo tee /sys/kernel/mm/transparent_hugepage/enabled');
      await execAsync('echo always | sudo tee /sys/kernel/mm/transparent_hugepage/defrag');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Backup current GRUB configuration
   */
  async backupGRUBConfig(): Promise<string | null> {
    if (this.platform !== 'linux') {
      return null;
    }

    try {
      const grubDefault = '/etc/default/grub';
      const timestamp = new Date().toISOString().replace(/:/g, '-');
      const backupPath = `/etc/default/grub.backup-${timestamp}`;

      await execAsync(`sudo cp ${grubDefault} ${backupPath}`);
      return backupPath;
    } catch {
      return null;
    }
  }

  /**
   * Update GRUB configuration with kernel parameters
   */
  async updateGRUBConfig(params: string[]): Promise<boolean> {
    if (this.platform !== 'linux') {
      return false;
    }

    try {
      const grubDefault = '/etc/default/grub';

      // Read current config
      const { stdout } = await execAsync(`sudo cat ${grubDefault}`);
      const lines = stdout.split('\n');

      // Find GRUB_CMDLINE_LINUX_DEFAULT line
      let updated = false;
      const newLines = lines.map((line) => {
        if (line.startsWith('GRUB_CMDLINE_LINUX_DEFAULT=')) {
          // Extract existing params
          const match = line.match(/GRUB_CMDLINE_LINUX_DEFAULT="(.*)"/);
          const existing = match ? match[1] : '';

          // Remove old amdgpu/ttm params to avoid conflicts
          const filtered = existing
            .split(' ')
            .filter((p) => !p.startsWith('amdgpu.') && !p.startsWith('ttm.') && !p.startsWith('amdttm.') && !p.startsWith('amd_iommu'));

          // Add new params
          const combined = [...filtered, ...params].join(' ');
          updated = true;
          return `GRUB_CMDLINE_LINUX_DEFAULT="${combined}"`;
        }
        return line;
      });

      if (!updated) {
        // Add line if it doesn't exist
        newLines.push(`GRUB_CMDLINE_LINUX_DEFAULT="${params.join(' ')}"`);
      }

      // Write updated config
      const newContent = newLines.join('\n');
      await execAsync(`echo "${newContent.replace(/"/g, '\\"')}" | sudo tee ${grubDefault}`);

      // Update GRUB
      await execAsync('sudo update-grub || sudo grub2-mkconfig -o /boot/grub2/grub.cfg');

      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Verify VRAM allocation (AMD only)
   */
  async verifyVRAMAllocation(): Promise<number | null> {
    if (this.platform !== 'linux' || this.hardware.gpu?.vendor !== 'amd') {
      return null;
    }

    try {
      const { stdout } = await execAsync('cat /sys/class/drm/card*/device/mem_info_vram_total 2>/dev/null || echo "0"');
      const bytes = parseInt(stdout.trim(), 10);
      return bytes / (1024 ** 3); // Convert to GB
    } catch {
      return null;
    }
  }

  /**
   * Check ROCm installation and version
   */
  async checkROCm(): Promise<{ installed: boolean; version?: string }> {
    if (this.platform !== 'linux') {
      return { installed: false };
    }

    try {
      const { stdout } = await execAsync('rocm-smi --version 2>/dev/null');
      const match = stdout.match(/ROCm version:\s*(\S+)/i) || stdout.match(/(\d+\.\d+\.\d+)/);
      return {
        installed: true,
        version: match ? match[1] : undefined,
      };
    } catch {
      return { installed: false };
    }
  }

  /**
   * Apply optimizations based on hardware capability
   */
  async optimize(config: OptimizationConfig): Promise<OptimizationResult> {
    const result: OptimizationResult = {
      success: false,
      applied: [],
      skipped: [],
      errors: [],
      needsReboot: false,
    };

    // Detect kernel version first
    const kernelVersion = await this.detectKernelVersion();
    if (!kernelVersion && this.platform === 'linux') {
      result.errors.push('Failed to detect kernel version');
      return result;
    }

    // AMD Strix Halo optimization
    if (this.hardware.gpu?.vendor === 'amd' && this.platform === 'linux') {
      // Backup GRUB config
      const backupPath = await this.backupGRUBConfig();
      if (backupPath) {
        result.backupPath = backupPath;
        result.applied.push(`Backed up GRUB config to ${backupPath}`);
      }

      // Generate and apply kernel params
      const params = this.generateAMDKernelParams(config);
      const grubUpdated = await this.updateGRUBConfig(params);

      if (grubUpdated) {
        result.applied.push(`Applied kernel parameters: ${params.join(' ')}`);
        result.needsReboot = true;
      } else {
        result.errors.push('Failed to update GRUB configuration');
      }

      // Check ROCm
      const rocm = await this.checkROCm();
      if (rocm.installed) {
        result.applied.push(`ROCm ${rocm.version || 'unknown version'} detected`);
      } else {
        result.skipped.push('ROCm not installed - install ROCm 6.4.1+ for optimal performance');
      }
    }

    // Apple Silicon optimization
    if (this.hardware.cpu.vendor === 'apple' && this.platform === 'darwin') {
      result.applied.push('Apple Silicon detected - unified memory automatically managed');
      result.applied.push('Use MLX framework for optimal performance');
      result.skipped.push('Kernel parameters not applicable on macOS');
    }

    // NVIDIA optimization
    if (this.hardware.gpu?.vendor === 'nvidia') {
      result.applied.push('NVIDIA GPU detected - CUDA provides automatic memory management');
      result.skipped.push('Kernel TTM parameters not applicable for NVIDIA GPUs');
    }

    // CPU governor (all Linux platforms)
    if (this.platform === 'linux' && config.cpuGovernor) {
      const governorSet = await this.applyCPUGovernor(config.cpuGovernor);
      if (governorSet) {
        result.applied.push(`CPU governor set to ${config.cpuGovernor}`);
      } else {
        result.errors.push('Failed to set CPU governor (may require sudo)');
      }
    }

    // Swappiness (Linux only)
    if (this.platform === 'linux' && config.swappiness !== undefined) {
      const swappinessSet = await this.configureSwappiness(config.swappiness);
      if (swappinessSet) {
        result.applied.push(`VM swappiness set to ${config.swappiness}`);
      } else {
        result.errors.push('Failed to configure swappiness (may require sudo)');
      }
    }

    // Huge pages (Linux only)
    if (this.platform === 'linux' && config.enableHugePages !== false) {
      const hugePagesEnabled = await this.enableHugePages();
      if (hugePagesEnabled) {
        result.applied.push('Transparent huge pages enabled');
      } else {
        result.errors.push('Failed to enable huge pages (may require sudo)');
      }
    }

    result.success = result.applied.length > 0 && result.errors.length === 0;
    return result;
  }

  /**
   * Rollback to previous GRUB configuration
   */
  async rollback(backupPath: string): Promise<boolean> {
    if (this.platform !== 'linux') {
      return false;
    }

    try {
      await execAsync(`sudo cp ${backupPath} /etc/default/grub`);
      await execAsync('sudo update-grub || sudo grub2-mkconfig -o /boot/grub2/grub.cfg');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get optimization recommendations based on hardware
   */
  getRecommendations(): OptimizationConfig {
    const totalRAM = this.hardware.memory.total;

    // AMD Strix Halo
    if (this.hardware.gpu?.vendor === 'amd' && this.hardware.memory.isUnified) {
      let targetVRAM: number;

      if (totalRAM >= 128) {
        targetVRAM = 96; // 128GB system -> 96GB VRAM
      } else if (totalRAM >= 64) {
        targetVRAM = 48; // 64GB system -> 48GB VRAM
      } else {
        targetVRAM = Math.floor(totalRAM * 0.6); // 60% allocation
      }

      return {
        targetVRAM,
        enableIOMMU: false, // Disabled for lower latency
        cpuGovernor: 'performance',
        swappiness: 133, // High swappiness for fast VRAM swap
        enableHugePages: true,
      };
    }

    // Apple Silicon
    if (this.hardware.cpu.vendor === 'apple') {
      return {
        targetVRAM: Math.floor(totalRAM * 0.8), // 80% for ML workloads
        enableIOMMU: undefined, // Not applicable
        cpuGovernor: undefined, // macOS handles this
        swappiness: undefined, // Not applicable
        enableHugePages: undefined, // Not applicable
      };
    }

    // Generic / NVIDIA
    return {
      targetVRAM: this.hardware.gpu?.vram || Math.floor(totalRAM * 0.4),
      enableIOMMU: undefined,
      cpuGovernor: 'performance',
      swappiness: 60, // Default Linux value
      enableHugePages: true,
    };
  }
}
