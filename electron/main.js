const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let mainWindow;
let serverProcess;
let firstRunManager;

// Import first-run manager (needs to be loaded after app ready)
async function loadFirstRunManager() {
  try {
    const { FirstRunManager } = await import('./dist/electron/first-run.js');
    return new FirstRunManager();
  } catch (error) {
    console.error('Failed to load FirstRunManager:', error);
    return null;
  }
}

async function createWindow() {
  // Initialize first-run manager
  firstRunManager = await loadFirstRunManager();

  // Check if this is first run
  const isFirstRun = firstRunManager?.isFirstRun() ?? false;

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    backgroundColor: '#000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    titleBarStyle: 'hiddenInset',
    frame: false,
    transparent: false,
    vibrancy: 'ultra-dark'
  });

  // Start server
  startServer();

  // Handle first-run setup
  if (isFirstRun && firstRunManager) {
    console.log('First run detected - initiating setup...');
    
    try {
      const { hardware, shouldShowOnboarding } = await firstRunManager.runFirstTimeSetup();
      
      console.log('Hardware detected:', {
        platform: hardware.platform,
        gpu: hardware.gpu?.vendor,
        vram: hardware.gpu?.vram,
        memory: hardware.memory.total,
      });

      const config = firstRunManager.getOptimalConfig();
      console.log('Recommended configuration:', config);

      // Send first-run data to renderer when it's ready
      mainWindow.webContents.once('did-finish-load', () => {
        mainWindow.webContents.send('first-run', {
          hardware,
          config,
          shouldShowOnboarding,
        });
      });
    } catch (error) {
      console.error('First-run setup failed:', error);
    }
  }

  // Load UI
  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../ui/dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function startServer() {
  const serverPath = path.join(__dirname, '../bin/zero-server');
  serverProcess = spawn(serverPath, ['--port', '7331'], {
    stdio: 'pipe'
  });

  serverProcess.stdout.on('data', (data) => {
    console.log(`Server: ${data}`);
  });

  serverProcess.on('close', (code) => {
    console.log(`Server exited with code ${code}`);
  });
}

function stopServer() {
  if (serverProcess) {
    serverProcess.kill();
  }
}

// IPC handlers for first-run
ipcMain.handle('get-first-run-status', async () => {
  if (!firstRunManager) {
    firstRunManager = await loadFirstRunManager();
  }
  return {
    isFirstRun: firstRunManager?.isFirstRun() ?? false,
    config: firstRunManager?.getConfig() ?? {},
    hardwareProfile: firstRunManager?.getHardwareProfile(),
  };
});

ipcMain.handle('complete-onboarding', async (event, options) => {
  if (firstRunManager) {
    firstRunManager.markOnboardingComplete();
    
    if (options?.autoStart !== undefined) {
      firstRunManager.setAutoStart(options.autoStart);
    }
  }
  return { success: true };
});

ipcMain.handle('detect-hardware', async () => {
  if (!firstRunManager) {
    firstRunManager = await loadFirstRunManager();
  }
  
  if (firstRunManager) {
    const hardware = await firstRunManager.detectHardware();
    const config = firstRunManager.getOptimalConfig();
    return { hardware, config };
  }
  
  return null;
});

app.on('ready', createWindow);

app.on('window-all-closed', () => {
  stopServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});

app.on('before-quit', () => {
  stopServer();
});
