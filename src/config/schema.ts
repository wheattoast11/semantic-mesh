/**
 * Configuration schema for Zero agent
 * Stored in ~/.zero/config.json
 */

export interface ZeroConfig {
  // Hardware optimization
  hardware?: {
    autoDetect?: boolean; // Default: true
    optimizer?: {
      enabled?: boolean; // Apply kernel optimizations (default: false - requires sudo)
      targetVRAM?: number; // GB to allocate (default: auto-calculated)
      cpuGovernor?: 'performance' | 'powersave' | 'schedutil'; // Default: performance
      enableHugePages?: boolean; // Default: true
    };
  };

  // Model discovery
  discovery?: {
    enabled?: boolean; // Default: true
    autoDiscover?: boolean; // Auto-discover local endpoints (default: true)
    scanInterval?: number; // Re-scan interval in ms (default: 60000)
    endpoints?: Array<{
      url: string;
      name?: string;
      priority?: number; // 0-100, higher = preferred
      apiKey?: string; // For authenticated endpoints
    }>;
  };

  // Model routing
  routing?: {
    minCompatibilityScore?: number; // 0-100 (default: 50)
    complexityThresholds?: {
      simple?: number;  // Default: 0.3
      medium?: number;  // Default: 0.7
      complex?: number; // Default: 1.0
    };
  };

  // Server configuration
  server?: {
    port?: number; // Default: 7331
    dataDir?: string; // Default: ~/.zero/data
    logLevel?: 'error' | 'warn' | 'info' | 'debug'; // Default: info
  };

  // Semantic mesh configuration
  mesh?: {
    aperture?: number; // Semantic field aperture (default: 0.3)
    depth?: number; // Search depth (default: 3)
    embeddingModel?: 'local' | 'openai'; // Default: local
  };
}

/**
 * Default configuration
 */
export const DEFAULT_CONFIG: Required<ZeroConfig> = {
  hardware: {
    autoDetect: true,
    optimizer: {
      enabled: false, // Requires sudo, user must opt-in
      targetVRAM: 0, // Auto-calculated
      cpuGovernor: 'performance',
      enableHugePages: true,
    },
  },
  discovery: {
    enabled: true,
    autoDiscover: true,
    scanInterval: 60000, // 1 minute
    endpoints: [],
  },
  routing: {
    minCompatibilityScore: 50,
    complexityThresholds: {
      simple: 0.3,
      medium: 0.7,
      complex: 1.0,
    },
  },
  server: {
    port: 7331,
    dataDir: '~/.zero/data',
    logLevel: 'info',
  },
  mesh: {
    aperture: 0.3,
    depth: 3,
    embeddingModel: 'local',
  },
};

/**
 * Merge user config with defaults
 */
export function mergeConfig(userConfig: Partial<ZeroConfig> = {}): ZeroConfig {
  return {
    hardware: {
      ...DEFAULT_CONFIG.hardware,
      ...userConfig.hardware,
      optimizer: {
        ...DEFAULT_CONFIG.hardware.optimizer,
        ...userConfig.hardware?.optimizer,
      },
    },
    discovery: {
      ...DEFAULT_CONFIG.discovery,
      ...userConfig.discovery,
      endpoints: userConfig.discovery?.endpoints || DEFAULT_CONFIG.discovery.endpoints,
    },
    routing: {
      ...DEFAULT_CONFIG.routing,
      ...userConfig.routing,
      complexityThresholds: {
        ...DEFAULT_CONFIG.routing.complexityThresholds,
        ...userConfig.routing?.complexityThresholds,
      },
    },
    server: {
      ...DEFAULT_CONFIG.server,
      ...userConfig.server,
    },
    mesh: {
      ...DEFAULT_CONFIG.mesh,
      ...userConfig.mesh,
    },
  };
}

/**
 * Validate configuration
 */
export function validateConfig(config: Partial<ZeroConfig>): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  // Validate hardware optimizer
  if (config.hardware?.optimizer?.targetVRAM !== undefined) {
    const vram = config.hardware.optimizer.targetVRAM;
    if (vram < 0 || vram > 512) {
      errors.push('hardware.optimizer.targetVRAM must be between 0-512 GB');
    }
  }

  // Validate discovery scan interval
  if (config.discovery?.scanInterval !== undefined) {
    const interval = config.discovery.scanInterval;
    if (interval < 10000 || interval > 600000) {
      errors.push('discovery.scanInterval must be between 10000-600000 ms (10s-10m)');
    }
  }

  // Validate endpoints
  if (config.discovery?.endpoints) {
    config.discovery.endpoints.forEach((endpoint, index) => {
      try {
        new URL(endpoint.url);
      } catch {
        errors.push(`discovery.endpoints[${index}].url is not a valid URL: ${endpoint.url}`);
      }

      if (endpoint.priority !== undefined && (endpoint.priority < 0 || endpoint.priority > 100)) {
        errors.push(`discovery.endpoints[${index}].priority must be between 0-100`);
      }
    });
  }

  // Validate routing thresholds
  if (config.routing?.minCompatibilityScore !== undefined) {
    const score = config.routing.minCompatibilityScore;
    if (score < 0 || score > 100) {
      errors.push('routing.minCompatibilityScore must be between 0-100');
    }
  }

  if (config.routing?.complexityThresholds) {
    const thresholds = config.routing.complexityThresholds;
    if (thresholds.simple !== undefined && (thresholds.simple < 0 || thresholds.simple > 1)) {
      errors.push('routing.complexityThresholds.simple must be between 0-1');
    }
    if (thresholds.medium !== undefined && (thresholds.medium < 0 || thresholds.medium > 1)) {
      errors.push('routing.complexityThresholds.medium must be between 0-1');
    }
    if (thresholds.complex !== undefined && (thresholds.complex < 0 || thresholds.complex > 1)) {
      errors.push('routing.complexityThresholds.complex must be between 0-1');
    }
  }

  // Validate server port
  if (config.server?.port !== undefined) {
    const port = config.server.port;
    if (port < 1 || port > 65535) {
      errors.push('server.port must be between 1-65535');
    }
  }

  // Validate mesh aperture and depth
  if (config.mesh?.aperture !== undefined) {
    const aperture = config.mesh.aperture;
    if (aperture < 0 || aperture > 1) {
      errors.push('mesh.aperture must be between 0-1');
    }
  }

  if (config.mesh?.depth !== undefined) {
    const depth = config.mesh.depth;
    if (depth < 1 || depth > 10) {
      errors.push('mesh.depth must be between 1-10');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Example configuration for common use cases
 */
export const EXAMPLE_CONFIGS = {
  // AMD Strix Halo with 128GB RAM
  strixHalo: {
    hardware: {
      autoDetect: true,
      optimizer: {
        enabled: true,
        targetVRAM: 96, // 96GB for models
        cpuGovernor: 'performance',
        enableHugePages: true,
      },
    },
    discovery: {
      enabled: true,
      autoDiscover: true,
      scanInterval: 60000,
      endpoints: [
        { url: 'http://localhost:1234', name: 'LMStudio', priority: 90 },
      ],
    },
    routing: {
      minCompatibilityScore: 70, // Higher threshold for production
    },
  },

  // Apple Silicon (M3 Ultra)
  appleSilicon: {
    hardware: {
      autoDetect: true,
      optimizer: {
        enabled: false, // macOS handles optimization
      },
    },
    discovery: {
      enabled: true,
      autoDiscover: true,
      scanInterval: 60000,
      endpoints: [
        { url: 'http://localhost:1234', name: 'LMStudio', priority: 90 },
        { url: 'http://localhost:11434', name: 'Ollama', priority: 80 },
      ],
    },
    routing: {
      minCompatibilityScore: 50,
    },
  },

  // NVIDIA GPU workstation
  nvidia: {
    hardware: {
      autoDetect: true,
      optimizer: {
        enabled: false, // CUDA handles optimization
      },
    },
    discovery: {
      enabled: true,
      autoDiscover: true,
      scanInterval: 60000,
      endpoints: [
        { url: 'http://localhost:8000', name: 'vLLM', priority: 90 },
        { url: 'http://localhost:1234', name: 'LMStudio', priority: 80 },
      ],
    },
    routing: {
      minCompatibilityScore: 60,
    },
  },

  // Development/testing (minimal discovery)
  development: {
    hardware: {
      autoDetect: true,
      optimizer: {
        enabled: false,
      },
    },
    discovery: {
      enabled: true,
      autoDiscover: false, // Manual endpoint configuration only
      scanInterval: 300000, // 5 minutes (less frequent)
      endpoints: [
        { url: 'http://localhost:1234', name: 'LMStudio', priority: 100 },
      ],
    },
    routing: {
      minCompatibilityScore: 30, // Lower threshold for development
    },
    server: {
      logLevel: 'debug',
    },
  },
} as const;
