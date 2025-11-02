#!/bin/bash
set -euo pipefail

# Linux AppImage Build Script for Zero Agent

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

ARCH="${1:-x64}"

echo "🏗️  Building Zero for Linux ($ARCH)"

# Build TypeScript
echo "📦 Compiling TypeScript..."
npm run build

# Build UI if exists
if [ -d "ui" ]; then
  echo "🎨 Building UI..."
  cd ui && npm run build && cd "$PROJECT_ROOT"
fi

# Generate icons
echo "🎨 Generating icons..."
npm run electron:icons || true

# Build AppImage
echo "📦 Building AppImage..."
if [ "$ARCH" = "arm64" ]; then
  npx electron-builder --linux AppImage --arm64 --publish never
else
  npx electron-builder --linux AppImage --x64 --publish never
fi

# Make executable
chmod +x dist-electron/*.AppImage 2>/dev/null || true

echo ""
echo "✅ Build complete!"
ls -lh dist-electron/*.AppImage 2>/dev/null || echo "No AppImage found"
