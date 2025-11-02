# Zero - Install as Standalone App

## Quick Install (Mac/Linux/Windows)

### 1. Install dependencies
```bash
cd "/Users/terminals/Downloads/semantic-mesh 4"
npm install electron electron-builder --save-dev
cd ui && npm install && npm run build && cd ..
```

### 2. Build standalone app
```bash
# Mac (.dmg)
npm run electron:build:mac

# Windows (.exe)
npm run electron:build:win

# Linux (.AppImage)
npm run electron:build:linux
```

### 3. Install app
- **Mac**: Open `dist/Zero-0.1.0.dmg` → drag to Applications
- **Windows**: Run `dist/Zero Setup 0.1.0.exe`
- **Linux**: Run `dist/Zero-0.1.0.AppImage`

## Dev Mode (Test before building)
```bash
npm run electron:dev
```

## What You Get

**OLED-Optimized UI**:
- Pure black (#000000) backgrounds
- Neon accents (green, pink, purple, blue)
- 3D semantic mesh visualization
- Real-time agent activity
- Glass morphism effects
- 60 FPS animations

**Features**:
- Auto-starts server on launch
- Connects to LM Studio (11 models)
- System tray icon
- Runs in background
- No terminal needed

## After Install

### Option 1: Standalone App
1. **Launch Zero app** (double-click Zero.app from Applications)
2. Server starts automatically
3. UI loads at 3D observatory
4. Connect to http://localhost:7331

### Option 2: Quick Launch Script
```bash
./launch-zero.sh
```

Done! 🚀
