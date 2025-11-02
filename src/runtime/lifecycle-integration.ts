/**
 * Lifecycle Integration with Magic Moments
 *
 * Integrates MagicManager with AgentLifecycleManager for automatic notifications
 */

import { AgentLifecycleManager, LifecycleManagerConfig } from './lifecycle-manager.js';
import { MagicManager } from '../magic/manager.js';
import { Mesh } from '../core/mesh.js';

export interface MagicLifecycleConfig extends LifecycleManagerConfig {
  enableMagicMoments?: boolean;
  magicManager?: MagicManager;
}

/**
 * Enhanced lifecycle manager with magic moments
 */
export class MagicLifecycleManager extends AgentLifecycleManager {
  private magic: MagicManager;
  private enableMagic: boolean;

  constructor(mesh: Mesh, config: MagicLifecycleConfig = {}) {
    // Override notification handler to use magic manager
    const enhancedConfig: LifecycleManagerConfig = {
      ...config,
      notificationHandler: (message, level) => {
        if (this.enableMagic && this.magic) {
          // Convert to magic notification
          this.magic.handleGenericNotification({
            message,
            level: level as 'info' | 'warning' | 'error',
          });
        } else if (config.notificationHandler) {
          config.notificationHandler(message, level);
        }
      },
    };

    super(mesh, enhancedConfig);

    this.enableMagic = config.enableMagicMoments ?? true;
    this.magic = config.magicManager || new MagicManager();
  }

  /**
   * Initialize with magic moments
   */
  async initialize(): Promise<void> {
    await super.initialize();

    if (this.enableMagic) {
      this.magic.initialize();
      console.log('[MagicLifecycleManager] Magic moments enabled');
    }
  }

  /**
   * Shutdown with magic cleanup
   */
  async shutdown(): Promise<void> {
    if (this.enableMagic) {
      this.magic.shutdown();
    }
    await super.shutdown();
  }

  /**
   * Get magic manager instance
   */
  getMagicManager(): MagicManager {
    return this.magic;
  }

  /**
   * Enable/disable magic moments at runtime
   */
  setMagicEnabled(enabled: boolean) {
    this.enableMagic = enabled;
    if (enabled) {
      this.magic.initialize();
    } else {
      this.magic.shutdown();
    }
  }
}

// Helper to extend MagicManager with generic notifications
declare module '../magic/manager.js' {
  interface MagicManager {
    handleGenericNotification(notification: {
      message: string;
      level: 'info' | 'warning' | 'error';
    }): void;
  }
}

// Implement the extension
MagicManager.prototype.handleGenericNotification = function (notification) {
  const type =
    notification.level === 'error' ? 'error' : notification.level === 'warning' ? 'warning' : 'info';

  this.recovery.genericError({
    message: notification.message,
    severity: notification.level === 'error' ? 'high' : 'medium',
  });
};
