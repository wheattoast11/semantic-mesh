/**
 * First-run experience for Zero agent
 * Handles initial setup, hardware detection, and onboarding
 */

import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { HardwareDetector } from '../hardware/detector.js';
import type { HardwareCapability } from '../hardware/types.js';

export interface FirstRunConfig {
  hasRun: boolean;
  firstRunDate?: string;
  hardwareDetected?: boolean;
  onboardingComplete?: boolean;
  autoStart?: boolean;
  hardwareProfile?: HardwareCapability;
}

export class FirstRunManager {
  private configPath: string;
  private config: FirstRunConfig;

  constructor() {
    const userDataPath = app.getPath('userData');
    this.configPath = path.join(userDataPath, 'first-run.json');
    this.config = this.loadConfig();
  }

  private loadConfig(): FirstRunConfig {
    try {
      if (fs.existsSync(this.configPath)) {
        const data = fs.readFileSync(this.configPath, 'utf-8');
        return JSON.parse(data);
      }
    } catch (error) {
      console.error('Failed to load first-run config:', error);
    }

    return {
      hasRun: false,
    };
  }

  private saveConfig(): void {
    try {
      const dir = path.dirname(this.configPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2));
    } catch (error) {
      console.error('Failed to save first-run config:', error);
    }
  }

  public isFirstRun(): boolean {
    return !this.config.hasRun;
  }

  public markAsRun(): void {
    this.config.hasRun = true;
    this.config.firstRunDate = new Date().toISOString();
    this.saveConfig();
  }

  public async detectHardware(): Promise<HardwareCapability> {
    console.log('Detecting hardware capabilities...');
    const detector = new HardwareDetector();
    const capability = await detector.detect();

    this.config.hardwareDetected = true;
    this.config.hardwareProfile = capability;
    this.saveConfig();

    return capability;
  }

  public markOnboardingComplete(): void {
    this.config.onboardingComplete = true;
    this.saveConfig();
  }

  public setAutoStart(enabled: boolean): void {
    this.config.autoStart = enabled;
    this.saveConfig();

    // Configure system to launch at startup (macOS)
    if (process.platform === 'darwin') {
      try {
        app.setLoginItemSettings({
          openAtLogin: enabled,
          openAsHidden: false,
        });
      } catch (error) {
        console.error('Failed to set login item:', error);
      }
    }
  }

  public getConfig(): FirstRunConfig {
    return { ...this.config };
  }

  public getHardwareProfile(): HardwareCapability | undefined {
    return this.config.hardwareProfile;
  }

  public async runFirstTimeSetup(): Promise<{
    hardware: HardwareCapability;
    shouldShowOnboarding: boolean;
  }> {
    const hardware = await this.detectHardware();

    // Mark first run complete
    this.markAsRun();

    return {
      hardware,
      shouldShowOnboarding: !this.config.onboardingComplete,
    };
  }

  /**
   * Get recommended models based on detected hardware
   */
  public getRecommendedModels(): string[] {
    const hardware = this.config.hardwareProfile;
    if (!hardware) {
      return ['Use cloud APIs (hardware not detected)'];
    }

    const recommendations: string[] = [];

    // GPU-based recommendations
    if (hardware.gpu && hardware.gpu.vram > 0) {
      const vram = hardware.gpu.vram;

      if (vram >= 32) {
        recommendations.push('llama-70b (INT4)', 'mistral-7b-instruct', 'codellama-34b');
      } else if (vram >= 16) {
        recommendations.push('llama-13b (INT8)', 'mistral-7b-instruct', 'codellama-13b');
      } else if (vram >= 8) {
        recommendations.push('llama-7b', 'mistral-7b-instruct', 'phi-2');
      } else if (vram >= 4) {
        recommendations.push('phi-2', 'tinyllama-1.1b');
      }
    }

    // Fallback to cloud for low-end hardware
    if (recommendations.length === 0) {
      recommendations.push(
        'Cloud APIs recommended (limited local hardware)',
        'Consider: Claude, GPT-4, or other cloud models'
      );
    }

    return recommendations;
  }

  /**
   * Get optimal configuration based on hardware
   */
  public getOptimalConfig(): {
    strategy: 'local' | 'hybrid' | 'cloud';
    batchSize: number;
    quantization: string;
    recommendations: string[];
  } {
    const hardware = this.config.hardwareProfile;

    if (!hardware) {
      return {
        strategy: 'cloud',
        batchSize: 1,
        quantization: 'none',
        recommendations: ['Hardware detection pending'],
      };
    }

    const vram = hardware.gpu?.vram || 0;
    const totalRAM = hardware.memory.total;

    let strategy: 'local' | 'hybrid' | 'cloud' = 'cloud';
    let batchSize = 1;
    let quantization = 'fp16';

    if (vram >= 16 || (hardware.memory.isUnified && totalRAM >= 32)) {
      strategy = 'local';
      batchSize = 8;
      quantization = 'int8';
    } else if (vram >= 8 || (hardware.memory.isUnified && totalRAM >= 16)) {
      strategy = 'hybrid';
      batchSize = 4;
      quantization = 'int8';
    } else if (vram >= 4) {
      strategy = 'hybrid';
      batchSize = 2;
      quantization = 'int4';
    }

    const recommendations = this.getRecommendedModels();

    return {
      strategy,
      batchSize,
      quantization,
      recommendations,
    };
  }

  /**
   * Check if auto-discover should run
   */
  public shouldAutoDiscover(): boolean {
    return this.isFirstRun() || !this.config.hardwareDetected;
  }

  /**
   * Reset first-run state (for testing)
   */
  public reset(): void {
    this.config = {
      hasRun: false,
    };
    this.saveConfig();
  }
}

export default FirstRunManager;
