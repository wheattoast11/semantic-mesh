#!/bin/bash
# Local testing script for web installer

set -e

echo "🧪 Testing Zero Web Installer locally..."
echo ""

# Check if dependencies are installed
echo "📦 Checking dependencies..."

if ! command -v node &> /dev/null; then
    echo "❌ Node.js not found. Please install Node.js 18+ first."
    exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo "❌ Node.js version must be 18 or higher (found: $(node -v))"
    exit 1
fi

echo "✓ Node.js $(node -v)"

# Install npm dependencies
if [ ! -d "node_modules" ]; then
    echo ""
    echo "📥 Installing dependencies..."
    npm install
else
    echo "✓ Dependencies already installed"
fi

# Create data directory
mkdir -p data
echo "✓ Data directory created"

echo ""
echo "🚀 Starting server..."
echo ""
echo "Visit: http://localhost:3000/install"
echo ""
echo "Press Ctrl+C to stop"
echo ""

# Start server with environment variables
PORT=3000 \
NODE_ENV=development \
DB_PATH=./data/installer.db \
GITHUB_REPO=terminals-tech/semantic-mesh \
GITHUB_RELEASE_TAG=latest \
node server.js
