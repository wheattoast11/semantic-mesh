#!/bin/bash
set -e

# One-line installer for Zero AppImage
# Usage: curl -fsSL https://terminals.tech/install.sh | sh

# Color output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
BOLD='\033[1m'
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

banner() {
    echo -e "${BOLD}"
    echo "========================================="
    echo "  Zero Installer"
    echo "  AI Agent Terminal"
    echo "========================================="
    echo -e "${NC}"
}

# Display banner
banner

# Check if running on Linux
if [ "$(uname -s)" != "Linux" ]; then
    log_error "This installer is for Linux only"
    log_info "For other platforms:"
    echo "  - macOS: Download from https://terminals.tech/downloads/mac"
    echo "  - Windows: Download from https://terminals.tech/downloads/windows"
    exit 1
fi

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
        log_info "Supported: x86_64, aarch64"
        exit 1
        ;;
esac

log_info "Detected architecture: $ARCH ($DOWNLOAD_ARCH)"

# Configuration
GITHUB_REPO="terminals-tech/semantic-mesh"
INSTALL_DIR="$HOME/.local/bin"
DESKTOP_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/256x256/apps"
CONFIG_DIR="$HOME/.config/zero"

# Create directories
mkdir -p "$INSTALL_DIR"
mkdir -p "$DESKTOP_DIR"
mkdir -p "$ICON_DIR"
mkdir -p "$CONFIG_DIR"

# Check for required tools
if ! command -v curl &> /dev/null; then
    log_error "curl is required but not installed"
    exit 1
fi

# Get latest release version
log_info "Fetching latest release information..."
LATEST_RELEASE=$(curl -fsSL "https://api.github.com/repos/$GITHUB_REPO/releases/latest")
VERSION=$(echo "$LATEST_RELEASE" | grep '"tag_name":' | sed -E 's/.*"v?([^"]+)".*/\1/')

if [ -z "$VERSION" ]; then
    log_error "Failed to get latest version"
    exit 1
fi

log_info "Latest version: $VERSION"

# Construct download URL
APPIMAGE_NAME="Zero-${VERSION}-${DOWNLOAD_ARCH}.AppImage"
DOWNLOAD_URL=$(echo "$LATEST_RELEASE" | grep "browser_download_url.*${APPIMAGE_NAME}" | cut -d '"' -f 4)

if [ -z "$DOWNLOAD_URL" ]; then
    log_error "Download URL not found for $APPIMAGE_NAME"
    log_info "Available assets:"
    echo "$LATEST_RELEASE" | grep "browser_download_url" | cut -d '"' -f 4
    exit 1
fi

log_info "Download URL: $DOWNLOAD_URL"

# Download AppImage
TEMP_FILE=$(mktemp)
APPIMAGE_PATH="$INSTALL_DIR/Zero.AppImage"

log_info "Downloading Zero $VERSION..."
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

FILE_SIZE=$(du -h "$TEMP_FILE" | cut -f1)
log_info "Downloaded $FILE_SIZE"

# Make executable
chmod +x "$TEMP_FILE"

# Move to installation directory
if [ -f "$APPIMAGE_PATH" ]; then
    log_warning "Existing installation found"
    BACKUP_PATH="${APPIMAGE_PATH}.backup"
    mv "$APPIMAGE_PATH" "$BACKUP_PATH"
    log_info "Backed up to $BACKUP_PATH"
fi

mv "$TEMP_FILE" "$APPIMAGE_PATH"
log_success "Installed to $APPIMAGE_PATH"

# Extract icon from AppImage
log_info "Extracting icon..."
TEMP_DIR=$(mktemp -d)
cd "$TEMP_DIR"

# Try to extract icon
if "$APPIMAGE_PATH" --appimage-extract "*.png" 2>/dev/null; then
    ICON_FILE=$(find . -name "*.png" -type f -printf '%s %p\n' | sort -rn | head -1 | cut -d' ' -f2-)
    if [ -n "$ICON_FILE" ]; then
        cp "$ICON_FILE" "$ICON_DIR/zero.png"
        log_success "Icon installed"
    fi
fi

cd - > /dev/null
rm -rf "$TEMP_DIR"

# Create desktop entry
log_info "Creating desktop integration..."
cat > "$DESKTOP_DIR/Zero.desktop" << EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Zero
Comment=AI Agent Terminal - Semantic Mesh for Multi-Agent Coordination
GenericName=AI Agent Platform
Exec=$APPIMAGE_PATH %U
Icon=zero
Terminal=false
Categories=Development;Utility;
Keywords=ai;agent;llm;terminal;coordination;semantic;
StartupNotify=true
MimeType=x-scheme-handler/zero;
Actions=NewTask;Status;

[Desktop Action NewTask]
Name=Create New Task
Exec=$APPIMAGE_PATH --new-task

[Desktop Action Status]
Name=System Status
Exec=$APPIMAGE_PATH --status
EOF

chmod +x "$DESKTOP_DIR/Zero.desktop"
log_success "Desktop entry created"

# Create symlink
SYMLINK_PATH="$INSTALL_DIR/zero"
if [ -L "$SYMLINK_PATH" ] || [ -f "$SYMLINK_PATH" ]; then
    rm -f "$SYMLINK_PATH"
fi
ln -s "$APPIMAGE_PATH" "$SYMLINK_PATH"
log_success "Created command: zero"

# Update desktop database
if command -v update-desktop-database &> /dev/null; then
    update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true
fi

# Create auto-update configuration
cat > "$CONFIG_DIR/appimage.json" << EOF
{
  "appImagePath": "$APPIMAGE_PATH",
  "autoUpdate": true,
  "checkInterval": 86400,
  "updateChannel": "stable",
  "installedVersion": "$VERSION",
  "installedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF

# Check PATH
if [[ ":$PATH:" != *":$INSTALL_DIR:"* ]]; then
    log_warning "$INSTALL_DIR is not in your PATH"
    echo ""
    log_info "Add this to your shell configuration (~/.bashrc or ~/.zshrc):"
    echo -e "${BOLD}  export PATH=\"\$HOME/.local/bin:\$PATH\"${NC}"
    echo ""
fi

echo ""
echo "========================================="
log_success "Installation complete!"
echo "========================================="
echo ""
log_info "Version: $VERSION"
log_info "Installed: $APPIMAGE_PATH"
echo ""
log_info "To launch Zero:"
echo "  - From application menu: Search for 'Zero'"
echo "  - From terminal: zero (if in PATH)"
echo "  - Direct: $APPIMAGE_PATH"
echo ""
log_info "Documentation: https://terminals.tech/docs"
log_info "Support: https://terminals.tech/support"
echo ""

# Offer to launch
if command -v "$SYMLINK_PATH" &> /dev/null || [ -x "$APPIMAGE_PATH" ]; then
    echo -n "Launch Zero now? [y/N] "
    read -r response
    if [[ "$response" =~ ^[Yy]$ ]]; then
        log_info "Launching Zero..."
        "$APPIMAGE_PATH" &
        log_success "Zero is running!"
    fi
fi
