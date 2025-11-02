import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { homedir } from 'os';

export interface MeshConfig {
  dataDir: string;
  port?: number;
  host?: string;
  logLevel?: 'debug' | 'info' | 'warn' | 'error';
  embeddings?: {
    model?: string;
    dimensions?: number;
    fallbackToHash?: boolean;
  };
  agents?: {
    heartbeatInterval?: number;
    defaultTimeout?: number;
  };
}

export const DEFAULT_CONFIG: MeshConfig = {
  dataDir: join(process.cwd(), '.mesh'),
  port: 3000,
  host: 'localhost',
  logLevel: 'info',
  embeddings: {
    model: 'gte-small',
    dimensions: 384,
    fallbackToHash: true
  },
  agents: {
    heartbeatInterval: 5000,
    defaultTimeout: 30000
  }
};

export class ConfigManager {
  private configPath: string;
  private config: MeshConfig | null = null;

  constructor(configPath?: string) {
    this.configPath = configPath || join(process.cwd(), '.mesh', 'config.json');
  }

  async load(): Promise<MeshConfig> {
    if (this.config) {
      return this.config;
    }

    try {
      if (existsSync(this.configPath)) {
        const content = await readFile(this.configPath, 'utf-8');
        const loaded = JSON.parse(content);
        this.config = { ...DEFAULT_CONFIG, ...loaded };
      } else {
        this.config = { ...DEFAULT_CONFIG };
      }
    } catch (error) {
      this.config = { ...DEFAULT_CONFIG };
    }

    return this.config!; // Non-null assertion: config is always set in try or catch
  }

  async save(config: Partial<MeshConfig>): Promise<void> {
    this.config = { ...DEFAULT_CONFIG, ...this.config, ...config };

    const dir = dirname(this.configPath);
    if (!existsSync(dir)) {
      await mkdir(dir, { recursive: true });
    }

    await writeFile(this.configPath, JSON.stringify(this.config, null, 2), 'utf-8');
  }

  get(): MeshConfig {
    return this.config || DEFAULT_CONFIG;
  }

  async update(updates: Partial<MeshConfig>): Promise<void> {
    const current = await this.load();
    await this.save({ ...current, ...updates });
  }

  static getGlobalConfigPath(): string {
    return join(homedir(), '.config', 'semantic-mesh', 'config.json');
  }

  static getLocalConfigPath(cwd?: string): string {
    return join(cwd || process.cwd(), '.mesh', 'config.json');
  }
}

export async function loadConfig(configPath?: string): Promise<MeshConfig> {
  const manager = new ConfigManager(configPath);
  return await manager.load();
}

export async function saveConfig(config: Partial<MeshConfig>, configPath?: string): Promise<void> {
  const manager = new ConfigManager(configPath);
  await manager.save(config);
}
