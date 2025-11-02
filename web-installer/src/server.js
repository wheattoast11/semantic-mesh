// Web installer server for terminals.tech/install
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Stats tracking (in-memory for now, could use PGlite)
const stats = {
  totalDownloads: 0,
  dailyDownloads: 0,
  activeUsers24h: new Set(),
  downloadsByPlatform: {
    'macos-arm64': 0,
    'macos-x64': 0,
    'windows-x64': 0,
    'linux-x64': 0,
    'linux-arm64': 0,
  },
  startTime: Date.now(),
};

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Platform detection helper
function detectPlatform(userAgent) {
  const ua = userAgent.toLowerCase();

  if (ua.includes('mac')) {
    return ua.includes('arm') || ua.includes('aarch64') ? 'macos-arm64' : 'macos-x64';
  } else if (ua.includes('win')) {
    return 'windows-x64';
  } else if (ua.includes('linux')) {
    return ua.includes('arm') || ua.includes('aarch64') ? 'linux-arm64' : 'linux-x64';
  }

  return 'unknown';
}

// Get latest version from package.json
async function getLatestVersion() {
  try {
    const packageJson = await fs.readFile(
      path.join(__dirname, '../../package.json'),
      'utf-8'
    );
    return JSON.parse(packageJson).version;
  } catch (error) {
    return '1.0.0';
  }
}

// Download endpoint
app.get('/download', async (req, res) => {
  const platform = req.query.platform || detectPlatform(req.headers['user-agent']);
  const version = await getLatestVersion();

  // Track download
  stats.totalDownloads++;
  stats.dailyDownloads++;
  if (stats.downloadsByPlatform[platform] !== undefined) {
    stats.downloadsByPlatform[platform]++;
  }

  // Generate download URL based on platform
  const downloadUrls = {
    'macos-arm64': `https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-${version}-arm64.dmg`,
    'macos-x64': `https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-${version}-x64.dmg`,
    'windows-x64': `https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-Setup-${version}.exe`,
    'linux-x64': `https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-${version}-x64.AppImage`,
    'linux-arm64': `https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-${version}-arm64.AppImage`,
  };

  const url = downloadUrls[platform];

  if (!url) {
    return res.status(400).json({ error: 'Unsupported platform', platform });
  }

  // Redirect to download
  res.redirect(url);
});

// Install script endpoint (for curl | sh)
app.get('/install.sh', async (req, res) => {
  const version = await getLatestVersion();

  const script = `#!/bin/bash
set -e

echo "🚀 Installing Zero v${version}..."

# Detect platform
OS="$(uname -s)"
ARCH="$(uname -m)"

case "$OS" in
  Darwin)
    PLATFORM="macos"
    if [ "$ARCH" = "arm64" ]; then
      DOWNLOAD_URL="https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-${version}-arm64.dmg"
      echo "📦 Detected: macOS Apple Silicon"
    else
      DOWNLOAD_URL="https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-${version}-x64.dmg"
      echo "📦 Detected: macOS Intel"
    fi

    echo "❌ Automatic installation not supported for macOS"
    echo "📥 Please download and install manually:"
    echo "   $DOWNLOAD_URL"
    exit 1
    ;;

  Linux)
    PLATFORM="linux"
    if [ "$ARCH" = "x86_64" ]; then
      DOWNLOAD_URL="https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-${version}-x64.AppImage"
      echo "📦 Detected: Linux x64"
    elif [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
      DOWNLOAD_URL="https://github.com/terminals-tech/zero/releases/download/v${version}/Zero-${version}-arm64.AppImage"
      echo "📦 Detected: Linux ARM64"
    else
      echo "❌ Unsupported architecture: $ARCH"
      exit 1
    fi

    INSTALL_DIR="$HOME/.local/bin"
    mkdir -p "$INSTALL_DIR"

    echo "📥 Downloading Zero..."
    curl -fsSL "$DOWNLOAD_URL" -o "$INSTALL_DIR/zero"
    chmod +x "$INSTALL_DIR/zero"

    echo "✅ Zero installed to $INSTALL_DIR/zero"
    echo ""
    echo "🎉 Installation complete!"
    echo ""
    echo "To start Zero, run:"
    echo "  $INSTALL_DIR/zero"
    echo ""

    # Add to PATH if not already
    if ! echo "$PATH" | grep -q "$INSTALL_DIR"; then
      echo "💡 Add to PATH by running:"
      echo "  echo 'export PATH=\"$INSTALL_DIR:\\$PATH\"' >> ~/.bashrc"
      echo "  source ~/.bashrc"
    fi
    ;;

  *)
    echo "❌ Unsupported OS: $OS"
    exit 1
    ;;
esac
`;

  res.setHeader('Content-Type', 'application/x-sh');
  res.send(script);
});

// Stats API
app.get('/api/stats', async (req, res) => {
  const version = await getLatestVersion();
  const uptime = Date.now() - stats.startTime;

  res.json({
    version,
    totalDownloads: stats.totalDownloads,
    dailyDownloads: stats.dailyDownloads,
    activeUsers24h: stats.activeUsers24h.size,
    uptime: Math.floor(uptime / 1000), // seconds
    downloadsByPlatform: stats.downloadsByPlatform,
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: Date.now() - stats.startTime });
});

// Serve index.html for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(PORT, () => {
  console.log(`🌐 Web installer running on http://localhost:${PORT}`);
  console.log(`📊 Stats: http://localhost:${PORT}/api/stats`);
  console.log(`📥 Install: curl -fsSL http://localhost:${PORT}/install.sh | sh`);
});

// Reset daily stats every 24 hours
setInterval(() => {
  stats.dailyDownloads = 0;
  stats.activeUsers24h.clear();
}, 24 * 60 * 60 * 1000);
