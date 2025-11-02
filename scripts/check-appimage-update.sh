#!/bin/bash
set -e

# Check for Zero AppImage updates
# Can be run manually or via cron

CONFIG_FILE="$HOME/.config/zero/appimage.json"
GITHUB_REPO="terminals-tech/semantic-mesh"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

# Check if config exists
if [ ! -f "$CONFIG_FILE" ]; then
    log_error "Configuration not found: $CONFIG_FILE"
    log_info "Run the installer first: curl -fsSL https://terminals.tech/install.sh | sh"
    exit 1
fi

# Read configuration
APPIMAGE_PATH=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$CONFIG_FILE', 'utf8')).appImagePath)" 2>/dev/null)
CURRENT_VERSION=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$CONFIG_FILE', 'utf8')).installedVersion)" 2>/dev/null)

if [ -z "$APPIMAGE_PATH" ]; then
    log_error "AppImage path not found in config"
    exit 1
fi

if [ ! -f "$APPIMAGE_PATH" ]; then
    log_error "AppImage not found: $APPIMAGE_PATH"
    exit 1
fi

log_info "Current version: $CURRENT_VERSION"
log_info "Checking for updates..."

# Get latest release
LATEST_RELEASE=$(curl -fsSL "https://api.github.com/repos/$GITHUB_REPO/releases/latest")
LATEST_VERSION=$(echo "$LATEST_RELEASE" | grep '"tag_name":' | sed -E 's/.*"v?([^"]+)".*/\1/')

if [ -z "$LATEST_VERSION" ]; then
    log_error "Failed to fetch latest version"
    exit 1
fi

log_info "Latest version: $LATEST_VERSION"

# Compare versions
if [ "$CURRENT_VERSION" = "$LATEST_VERSION" ]; then
    log_success "Zero is up to date"
    exit 0
fi

log_warning "Update available: $CURRENT_VERSION → $LATEST_VERSION"
echo ""

# Detect architecture
ARCH=$(uname -m)
case $ARCH in
    x86_64)
        DOWNLOAD_ARCH="x64"
        ;;
    aarch64|arm64)
        DOWNLOAD_ARCH="arm64"
        ;;
    *)
        log_error "Unsupported architecture: $ARCH"
        exit 1
        ;;
esac

# Construct download URL
APPIMAGE_NAME="Zero-${LATEST_VERSION}-${DOWNLOAD_ARCH}.AppImage"
DOWNLOAD_URL=$(echo "$LATEST_RELEASE" | grep "browser_download_url.*${APPIMAGE_NAME}" | cut -d '"' -f 4)

if [ -z "$DOWNLOAD_URL" ]; then
    log_error "Download URL not found for $APPIMAGE_NAME"
    exit 1
fi

# Ask to update
read -p "Download and install update? [y/N] " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    log_info "Update cancelled"
    exit 0
fi

# Download update
TEMP_FILE=$(mktemp)
log_info "Downloading $LATEST_VERSION..."

if curl -fsSL --progress-bar -o "$TEMP_FILE" "$DOWNLOAD_URL"; then
    log_success "Download complete"
else
    log_error "Download failed"
    rm -f "$TEMP_FILE"
    exit 1
fi

# Verify download
if [ ! -f "$TEMP_FILE" ] || [ ! -s "$TEMP_FILE" ]; then
    log_error "Downloaded file is invalid"
    rm -f "$TEMP_FILE"
    exit 1
fi

# Make executable
chmod +x "$TEMP_FILE"

# Backup current version
BACKUP_PATH="${APPIMAGE_PATH}.backup"
log_info "Backing up current version..."
cp "$APPIMAGE_PATH" "$BACKUP_PATH"

# Replace AppImage
log_info "Installing update..."
mv "$TEMP_FILE" "$APPIMAGE_PATH"

# Update config
node -e "
const fs = require('fs');
const config = JSON.parse(fs.readFileSync('$CONFIG_FILE', 'utf8'));
config.installedVersion = '$LATEST_VERSION';
config.updatedAt = new Date().toISOString();
fs.writeFileSync('$CONFIG_FILE', JSON.stringify(config, null, 2));
" 2>/dev/null

log_success "Update installed!"
log_info "Previous version backed up to: $BACKUP_PATH"
echo ""
log_info "Launch Zero to use the new version"

# Offer to launch
read -p "Launch Zero now? [y/N] " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    "$APPIMAGE_PATH" &
    log_success "Zero is running!"
fi
