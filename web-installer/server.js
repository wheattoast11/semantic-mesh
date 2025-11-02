#!/usr/bin/env node

import express from 'express';
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Configuration
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || join(__dirname, 'data', 'installer.db');
const GITHUB_REPO = process.env.GITHUB_REPO || 'terminals-tech/semantic-mesh';
const GITHUB_RELEASE_TAG = process.env.GITHUB_RELEASE_TAG || 'latest';

// Initialize PGlite database
let db;

async function initializeDatabase() {
  console.log('Initializing database...');

  // Ensure data directory exists
  const dataDir = dirname(DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  db = new PGlite(DB_PATH);

  // Create tables
  await db.exec(`
    CREATE TABLE IF NOT EXISTS downloads (
      id SERIAL PRIMARY KEY,
      platform TEXT NOT NULL,
      user_agent TEXT,
      ip_address TEXT,
      timestamp TIMESTAMP DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_downloads_timestamp ON downloads(timestamp);
    CREATE INDEX IF NOT EXISTS idx_downloads_platform ON downloads(platform);

    CREATE TABLE IF NOT EXISTS active_users (
      id TEXT PRIMARY KEY,
      last_seen TIMESTAMP DEFAULT NOW(),
      platform TEXT,
      version TEXT
    );

    CREATE TABLE IF NOT EXISTS system_stats (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );

    -- Initialize system stats
    INSERT INTO system_stats (key, value, updated_at)
    VALUES
      ('start_time', NOW()::TEXT, NOW()),
      ('latest_version', 'v1.0.0', NOW())
    ON CONFLICT (key) DO NOTHING;
  `);

  console.log('Database initialized successfully');
}

// Create Express app
const app = express();

// Middleware
app.use(express.json());
app.use(express.static(__dirname));

// Enable CORS
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  next();
});

// Routes

// Serve installer page
app.get('/', (req, res) => {
  res.sendFile(join(__dirname, 'index.html'));
});

app.get('/install', (req, res) => {
  res.sendFile(join(__dirname, 'index.html'));
});

// Download endpoint
app.get('/download', async (req, res) => {
  const platform = req.query.platform || 'unknown';

  console.log(`Download requested for platform: ${platform}`);

  // Track download
  try {
    const userAgent = req.headers['user-agent'] || '';
    const ipAddress = req.ip || req.headers['x-forwarded-for'] || '';

    await db.query(
      'INSERT INTO downloads (platform, user_agent, ip_address) VALUES ($1, $2, $3)',
      [platform, userAgent, ipAddress]
    );
  } catch (error) {
    console.error('Failed to track download:', error);
  }

  // Get download URL from GitHub releases
  const downloadUrl = getDownloadUrl(platform);

  if (downloadUrl) {
    res.redirect(downloadUrl);
  } else {
    res.status(404).json({ error: 'Platform not supported or download not available' });
  }
});

// Shell script installer for curl
app.get('/install.sh', async (req, res) => {
  const installScript = generateInstallScript();
  res.type('text/plain');
  res.send(installScript);
});

// PowerShell installer for Windows
app.get('/install.ps1', async (req, res) => {
  const installScript = generatePowerShellScript();
  res.type('text/plain');
  res.send(installScript);
});

// Stats API
app.get('/api/stats', async (req, res) => {
  try {
    // Get total downloads
    const downloadsResult = await db.query('SELECT COUNT(*) as count FROM downloads');
    const totalDownloads = parseInt(downloadsResult.rows[0].count);

    // Get active users in last 24 hours
    const activeResult = await db.query(`
      SELECT COUNT(*) as count
      FROM active_users
      WHERE last_seen > NOW() - INTERVAL '24 hours'
    `);
    const activeUsers24h = parseInt(activeResult.rows[0].count);

    // Get latest version
    const versionResult = await db.query(`
      SELECT value FROM system_stats WHERE key = 'latest_version'
    `);
    const latestVersion = versionResult.rows[0]?.value || 'v1.0.0';

    // Calculate uptime
    const startTimeResult = await db.query(`
      SELECT value FROM system_stats WHERE key = 'start_time'
    `);
    const startTime = new Date(startTimeResult.rows[0]?.value || Date.now());
    const uptimeSeconds = Math.floor((Date.now() - startTime.getTime()) / 1000);

    // Get platform breakdown
    const platformResult = await db.query(`
      SELECT platform, COUNT(*) as count
      FROM downloads
      GROUP BY platform
      ORDER BY count DESC
    `);
    const platformBreakdown = platformResult.rows;

    res.json({
      totalDownloads,
      activeUsers24h,
      latestVersion,
      uptimeSeconds,
      platformBreakdown
    });
  } catch (error) {
    console.error('Failed to get stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Track download API (for AJAX tracking)
app.post('/api/track-download', async (req, res) => {
  try {
    const { platform, userAgent, timestamp } = req.body;
    const ipAddress = req.ip || req.headers['x-forwarded-for'] || '';

    await db.query(
      'INSERT INTO downloads (platform, user_agent, ip_address, timestamp) VALUES ($1, $2, $3, $4)',
      [platform, userAgent, ipAddress, timestamp]
    );

    res.json({ success: true });
  } catch (error) {
    console.error('Failed to track download:', error);
    res.status(500).json({ error: 'Failed to track download' });
  }
});

// Track active user (heartbeat)
app.post('/api/heartbeat', async (req, res) => {
  try {
    const { userId, platform, version } = req.body;

    await db.query(`
      INSERT INTO active_users (id, platform, version, last_seen)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (id)
      DO UPDATE SET last_seen = NOW(), platform = $2, version = $3
    `, [userId, platform, version]);

    res.json({ success: true });
  } catch (error) {
    console.error('Failed to update heartbeat:', error);
    res.status(500).json({ error: 'Failed to update heartbeat' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

// Helper functions

function getDownloadUrl(platform) {
  const baseUrl = `https://github.com/${GITHUB_REPO}/releases/${GITHUB_RELEASE_TAG}/download`;

  const platformMap = {
    'macos-arm64': `${baseUrl}/zero-macos-arm64.tar.gz`,
    'macos-x64': `${baseUrl}/zero-macos-x64.tar.gz`,
    'windows-x64': `${baseUrl}/zero-windows-x64.zip`,
    'windows-arm64': `${baseUrl}/zero-windows-arm64.zip`,
    'linux-x64': `${baseUrl}/zero-linux-x64.tar.gz`,
    'linux-arm64': `${baseUrl}/zero-linux-arm64.tar.gz`,
    'bsd-x64': `${baseUrl}/zero-bsd-x64.tar.gz`
  };

  return platformMap[platform] || null;
}

function generateInstallScript() {
  return `#!/bin/bash
set -e

# Zero Installer Script
# This script detects your platform and installs Zero

echo "🚀 Installing Zero..."

# Detect platform
OS="$(uname -s)"
ARCH="$(uname -m)"

case "$OS" in
  Darwin*)
    PLATFORM="macos"
    if [ "$ARCH" = "arm64" ]; then
      DOWNLOAD_URL="https://terminals.tech/download?platform=macos-arm64"
    else
      DOWNLOAD_URL="https://terminals.tech/download?platform=macos-x64"
    fi
    ;;
  Linux*)
    PLATFORM="linux"
    if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
      DOWNLOAD_URL="https://terminals.tech/download?platform=linux-arm64"
    else
      DOWNLOAD_URL="https://terminals.tech/download?platform=linux-x64"
    fi
    ;;
  FreeBSD*|OpenBSD*)
    PLATFORM="bsd"
    DOWNLOAD_URL="https://terminals.tech/download?platform=bsd-x64"
    ;;
  *)
    echo "❌ Unsupported operating system: $OS"
    exit 1
    ;;
esac

echo "✓ Detected platform: $PLATFORM ($ARCH)"

# Create temporary directory
TMP_DIR="$(mktemp -d)"
cd "$TMP_DIR"

echo "⬇️  Downloading Zero..."
curl -fsSL -o zero.tar.gz "$DOWNLOAD_URL"

echo "📦 Extracting..."
tar -xzf zero.tar.gz

echo "📥 Installing..."
if [ "$PLATFORM" = "macos" ]; then
  # Install to /Applications on macOS
  sudo cp -R Zero.app /Applications/
  sudo xattr -cr /Applications/Zero.app
  echo "✓ Installed to /Applications/Zero.app"

  # Add to PATH
  echo 'export PATH="/Applications/Zero.app/Contents/MacOS:$PATH"' >> ~/.zshrc
elif [ "$PLATFORM" = "linux" ] || [ "$PLATFORM" = "bsd" ]; then
  # Install to /usr/local/bin
  sudo install -m 755 zero /usr/local/bin/zero
  echo "✓ Installed to /usr/local/bin/zero"
fi

# Clean up
cd -
rm -rf "$TMP_DIR"

echo ""
echo "🎉 Zero is ready! Run 'zero' to get started."
echo ""
echo "Quick start:"
echo "  zero init           # Initialize a new mesh"
echo "  zero status         # Check system health"
echo "  zero emit           # Emit a task to the mesh"
echo ""
echo "Documentation: https://terminals.tech/docs"
`;
}

function generatePowerShellScript() {
  return `# Zero Installer Script for Windows
$ErrorActionPreference = "Stop"

Write-Host "🚀 Installing Zero..." -ForegroundColor Cyan

# Detect architecture
$Arch = [System.Environment]::Is64BitOperatingSystem
if ($Arch) {
    $Platform = "windows-x64"
} else {
    Write-Host "❌ 32-bit Windows is not supported" -ForegroundColor Red
    exit 1
}

Write-Host "✓ Detected platform: $Platform" -ForegroundColor Green

# Download URL
$DownloadUrl = "https://terminals.tech/download?platform=$Platform"

# Create temporary directory
$TmpDir = Join-Path $env:TEMP "zero-install-$(Get-Random)"
New-Item -ItemType Directory -Path $TmpDir | Out-Null

try {
    # Download
    Write-Host "⬇️  Downloading Zero..." -ForegroundColor Cyan
    $ZipPath = Join-Path $TmpDir "zero.zip"
    Invoke-WebRequest -Uri $DownloadUrl -OutFile $ZipPath

    # Extract
    Write-Host "📦 Extracting..." -ForegroundColor Cyan
    Expand-Archive -Path $ZipPath -DestinationPath $TmpDir

    # Install to Program Files
    Write-Host "📥 Installing..." -ForegroundColor Cyan
    $InstallPath = "C:\\Program Files\\Zero"

    if (Test-Path $InstallPath) {
        Remove-Item -Path $InstallPath -Recurse -Force
    }

    New-Item -ItemType Directory -Path $InstallPath | Out-Null
    Copy-Item -Path "$TmpDir\\*" -Destination $InstallPath -Recurse

    # Add to PATH
    $UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if ($UserPath -notlike "*$InstallPath*") {
        [Environment]::SetEnvironmentVariable("Path", "$UserPath;$InstallPath", "User")
        Write-Host "✓ Added to PATH" -ForegroundColor Green
    }

    Write-Host "✓ Installed to $InstallPath" -ForegroundColor Green
}
finally {
    # Clean up
    Remove-Item -Path $TmpDir -Recurse -Force
}

Write-Host ""
Write-Host "🎉 Zero is ready! Run 'zero' to get started." -ForegroundColor Green
Write-Host ""
Write-Host "Quick start:" -ForegroundColor Yellow
Write-Host "  zero init           # Initialize a new mesh"
Write-Host "  zero status         # Check system health"
Write-Host "  zero emit           # Emit a task to the mesh"
Write-Host ""
Write-Host "Documentation: https://terminals.tech/docs" -ForegroundColor Cyan
`;
}

// Start server
async function startServer() {
  try {
    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(`✓ Server running on http://localhost:${PORT}`);
      console.log(`✓ Install page: http://localhost:${PORT}/install`);
      console.log(`✓ Stats API: http://localhost:${PORT}/api/stats`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down gracefully...');
  if (db) {
    await db.close();
  }
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\nShutting down gracefully...');
  if (db) {
    await db.close();
  }
  process.exit(0);
});

// Start the server
startServer();
