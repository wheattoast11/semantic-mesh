#!/bin/bash
# Zero - One-Click Install Script

echo "🚀 Installing Zero..."

# Install electron
echo "📦 Installing Electron..."
npm install electron electron-builder --save-dev

# Build UI
echo "🎨 Building OLED UI..."
cd ui
npm install
npm run build
cd ..

# Build TypeScript
echo "⚙️  Building backend..."
npm run build

# Build app for current platform
echo "📱 Building app..."
if [[ "$OSTYPE" == "darwin"* ]]; then
  npm run electron:build:mac
  echo "✅ Zero.dmg created in dist-electron/"
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
  npm run electron:build:linux
  echo "✅ Zero.AppImage created in dist-electron/"
elif [[ "$OSTYPE" == "msys" || "$OSTYPE" == "win32" ]]; then
  npm run electron:build:win
  echo "✅ Zero Setup.exe created in dist-electron/"
fi

echo ""
echo "🎉 Done! Install the app from dist-electron/"
