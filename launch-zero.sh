#!/bin/bash
# Zero - One-Click Launcher
# Double-click or run: ./launch-zero.sh

cd "$(dirname "$0")"

echo "🚀 Starting Zero..."
echo ""

# Check if built
if [ ! -d "dist" ]; then
  echo "Building backend..."
  npm run build
fi

if [ ! -d "ui/dist" ]; then
  echo "Building UI..."
  cd ui && npm run build && cd ..
fi

# Launch unified server
echo "✅ Launching unified server on port 7331"
echo ""
echo "Available endpoints:"
echo "  • OpenAI API: http://localhost:7331/v1/*"
echo "  • WebSocket:  ws://localhost:7331"
echo "  • Health:     http://localhost:7331/health"
echo ""
echo "Press Ctrl+C to stop"
echo ""

node bin/zero-server
