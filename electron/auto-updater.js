// Auto-updater for AppImage using AppImageUpdate protocol
const { app, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

class AppImageAutoUpdater {
  constructor() {
    this.config = this.loadConfig();
    this.updateAvailable = false;
    this.updateDownloaded = false;

    // Configure electron-updater
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    // Set update channel
    autoUpdater.channel = this.config.updateChannel || 'stable';

    this.setupEventHandlers();
  }

  loadConfig() {
    const configPath = path.join(app.getPath('userData'), 'appimage.json');

    try {
      if (fs.existsSync(configPath)) {
        return JSON.parse(fs.readFileSync(configPath, 'utf8'));
      }
    } catch (error) {
      console.error('Failed to load auto-update config:', error);
    }

    // Default configuration
    return {
      autoUpdate: true,
      checkInterval: 86400000, // 24 hours
      updateChannel: 'stable'
    };
  }

  saveConfig() {
    const configPath = path.join(app.getPath('userData'), 'appimage.json');

    try {
      fs.writeFileSync(configPath, JSON.stringify(this.config, null, 2));
    } catch (error) {
      console.error('Failed to save auto-update config:', error);
    }
  }

  setupEventHandlers() {
    autoUpdater.on('checking-for-update', () => {
      console.log('Checking for updates...');
    });

    autoUpdater.on('update-available', (info) => {
      console.log('Update available:', info.version);
      this.updateAvailable = true;

      // Show notification
      this.showUpdateNotification(info);
    });

    autoUpdater.on('update-not-available', (info) => {
      console.log('Update not available');
      this.updateAvailable = false;
    });

    autoUpdater.on('error', (error) => {
      console.error('Auto-updater error:', error);

      // Only show error dialog if manually checking
      if (this.manualCheck) {
        dialog.showMessageBox({
          type: 'error',
          title: 'Update Error',
          message: 'Failed to check for updates',
          detail: error.message,
          buttons: ['OK']
        });
      }
    });

    autoUpdater.on('download-progress', (progressObj) => {
      const message = `Download speed: ${progressObj.bytesPerSecond} - Downloaded ${progressObj.percent}% (${progressObj.transferred}/${progressObj.total})`;
      console.log(message);
    });

    autoUpdater.on('update-downloaded', (info) => {
      console.log('Update downloaded:', info.version);
      this.updateDownloaded = true;

      // Show install prompt
      this.showInstallPrompt(info);
    });
  }

  async showUpdateNotification(info) {
    const response = await dialog.showMessageBox({
      type: 'info',
      title: 'Update Available',
      message: `Zero ${info.version} is available`,
      detail: `Current version: ${app.getVersion()}\nNew version: ${info.version}\n\nWould you like to download it now?`,
      buttons: ['Download', 'Later'],
      defaultId: 0,
      cancelId: 1
    });

    if (response.response === 0) {
      // Download update
      autoUpdater.downloadUpdate();
    }
  }

  async showInstallPrompt(info) {
    const response = await dialog.showMessageBox({
      type: 'info',
      title: 'Update Ready',
      message: `Zero ${info.version} has been downloaded`,
      detail: 'The update will be installed when you restart the application.',
      buttons: ['Restart Now', 'Later'],
      defaultId: 0,
      cancelId: 1
    });

    if (response.response === 0) {
      // Quit and install
      autoUpdater.quitAndInstall(false, true);
    }
  }

  async checkForUpdates(manual = false) {
    this.manualCheck = manual;

    try {
      // Only check if auto-update is enabled or manual check
      if (this.config.autoUpdate || manual) {
        const result = await autoUpdater.checkForUpdates();
        return result;
      }
    } catch (error) {
      console.error('Check for updates failed:', error);
      throw error;
    }
  }

  startAutoUpdateSchedule() {
    if (!this.config.autoUpdate) {
      console.log('Auto-update disabled');
      return;
    }

    // Check on startup (after 5 seconds)
    setTimeout(() => {
      this.checkForUpdates(false);
    }, 5000);

    // Schedule periodic checks
    setInterval(() => {
      this.checkForUpdates(false);
    }, this.config.checkInterval);

    console.log(`Auto-update scheduled every ${this.config.checkInterval / 1000 / 60} minutes`);
  }

  setAutoUpdate(enabled) {
    this.config.autoUpdate = enabled;
    this.saveConfig();
  }

  setUpdateChannel(channel) {
    this.config.updateChannel = channel;
    autoUpdater.channel = channel;
    this.saveConfig();
  }

  getConfig() {
    return { ...this.config };
  }

  isUpdateAvailable() {
    return this.updateAvailable;
  }

  isUpdateDownloaded() {
    return this.updateDownloaded;
  }
}

// Singleton instance
let updaterInstance = null;

function getAutoUpdater() {
  if (!updaterInstance) {
    updaterInstance = new AppImageAutoUpdater();
  }
  return updaterInstance;
}

module.exports = {
  getAutoUpdater,
  AppImageAutoUpdater
};
