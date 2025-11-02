#!/bin/bash
set -euo pipefail

# Windows .exe Build Script for Zero Agent
# Cross-compiles from macOS/Linux using electron-builder

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

echo "🏗️  Building Zero for Windows (x64)"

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

# Build .exe
echo "📦 Building .exe installer..."
npx electron-builder --win --x64 --publish never

echo ""
echo "✅ Build complete!"
ls -lh dist-electron/*.exe 2>/dev/null || echo "No .exe found"
