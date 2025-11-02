#!/bin/bash
set -e

# Linux first-run setup script for Zero AppImage
# Handles desktop integration, permissions, and PATH setup

APPIMAGE_PATH="$1"

# Color output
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

echo "========================================="
echo "Zero AppImage Setup"
echo "========================================="
echo ""

# Check if AppImage path provided
if [ -z "$APPIMAGE_PATH" ]; then
    # Try to find AppImage in current directory
    APPIMAGE_PATH=$(find . -maxdepth 1 -name "Zero-*.AppImage" -type f | head -n 1)

    if [ -z "$APPIMAGE_PATH" ]; then
        log_error "No AppImage path provided and none found in current directory"
        echo "Usage: $0 <path-to-zero.AppImage>"
        exit 1
    fi

    log_info "Found AppImage: $APPIMAGE_PATH"
fi

# Verify AppImage exists
if [ ! -f "$APPIMAGE_PATH" ]; then
    log_error "AppImage not found: $APPIMAGE_PATH"
    exit 1
fi

# Get absolute path
APPIMAGE_PATH=$(realpath "$APPIMAGE_PATH")
log_info "AppImage: $APPIMAGE_PATH"

# Step 1: Make executable
log_info "Making AppImage executable..."
chmod +x "$APPIMAGE_PATH"
log_success "AppImage is now executable"

# Step 2: Create installation directory
INSTALL_DIR="$HOME/.local/bin"
DESKTOP_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor"

mkdir -p "$INSTALL_DIR"
mkdir -p "$DESKTOP_DIR"
mkdir -p "$ICON_DIR/256x256/apps"

# Step 3: Copy/link AppImage to installation directory
INSTALLED_PATH="$INSTALL_DIR/Zero.AppImage"

if [ -f "$INSTALLED_PATH" ]; then
    log_warning "AppImage already exists at $INSTALLED_PATH"
    read -p "Replace existing installation? [y/N] " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        rm -f "$INSTALLED_PATH"
    else
        log_info "Keeping existing installation"
        INSTALLED_PATH="$APPIMAGE_PATH"
    fi
fi

if [ "$INSTALLED_PATH" != "$APPIMAGE_PATH" ]; then
    log_info "Installing to $INSTALL_DIR..."
    cp "$APPIMAGE_PATH" "$INSTALLED_PATH"
    log_success "AppImage installed"
fi

# Step 4: Extract icon from AppImage
log_info "Extracting icon..."
if "$INSTALLED_PATH" --appimage-extract-and-run --help &>/dev/null; then
    # Try to extract icon
    TEMP_DIR=$(mktemp -d)
    cd "$TEMP_DIR"
    "$INSTALLED_PATH" --appimage-extract "*.png" 2>/dev/null || true

    # Find the largest icon
    ICON_FILE=$(find . -name "*.png" -type f -printf '%s %p\n' | sort -rn | head -1 | cut -d' ' -f2-)

    if [ -n "$ICON_FILE" ]; then
        cp "$ICON_FILE" "$ICON_DIR/256x256/apps/zero.png"
        log_success "Icon extracted"
    else
        log_warning "Could not extract icon from AppImage"
    fi

    cd - > /dev/null
    rm -rf "$TEMP_DIR"
fi

# Step 5: Create desktop entry
log_info "Creating desktop entry..."
cat > "$DESKTOP_DIR/Zero.desktop" << EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Zero
Comment=AI Agent Terminal - Semantic Mesh for Multi-Agent Coordination
GenericName=AI Agent Platform
Exec=$INSTALLED_PATH %U
Icon=zero
Terminal=false
Categories=Development;Utility;
Keywords=ai;agent;llm;terminal;coordination;semantic;
StartupNotify=true
MimeType=x-scheme-handler/zero;
Actions=NewTask;Status;

[Desktop Action NewTask]
Name=Create New Task
Exec=$INSTALLED_PATH --new-task

[Desktop Action Status]
Name=System Status
Exec=$INSTALLED_PATH --status
EOF

chmod +x "$DESKTOP_DIR/Zero.desktop"
log_success "Desktop entry created"

# Step 6: Create symlink in PATH
SYMLINK_PATH="$INSTALL_DIR/zero"

if [ -L "$SYMLINK_PATH" ] || [ -f "$SYMLINK_PATH" ]; then
    rm -f "$SYMLINK_PATH"
fi

ln -s "$INSTALLED_PATH" "$SYMLINK_PATH"
log_success "Created symlink: zero -> $INSTALLED_PATH"

# Step 7: Update desktop database
if command -v update-desktop-database &> /dev/null; then
    log_info "Updating desktop database..."
    update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true
fi

# Step 8: Check if ~/.local/bin is in PATH
if [[ ":$PATH:" != *":$INSTALL_DIR:"* ]]; then
    log_warning "$INSTALL_DIR is not in PATH"
    echo ""
    log_info "To add it, add this line to your ~/.bashrc or ~/.zshrc:"
    echo "  export PATH=\"\$HOME/.local/bin:\$PATH\""
    echo ""
    read -p "Add to PATH now? [y/N] " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        # Detect shell
        if [ -n "$ZSH_VERSION" ]; then
            SHELL_RC="$HOME/.zshrc"
        elif [ -n "$BASH_VERSION" ]; then
            SHELL_RC="$HOME/.bashrc"
        else
            SHELL_RC="$HOME/.profile"
        fi

        echo "" >> "$SHELL_RC"
        echo "# Added by Zero AppImage installer" >> "$SHELL_RC"
        echo "export PATH=\"\$HOME/.local/bin:\$PATH\"" >> "$SHELL_RC"

        log_success "Added to $SHELL_RC"
        log_info "Run 'source $SHELL_RC' or restart your terminal"
    fi
fi

# Step 9: Set up auto-update configuration
CONFIG_DIR="$HOME/.config/zero"
mkdir -p "$CONFIG_DIR"

cat > "$CONFIG_DIR/appimage.json" << EOF
{
  "appImagePath": "$INSTALLED_PATH",
  "autoUpdate": true,
  "checkInterval": 86400,
  "updateChannel": "stable"
}
EOF

log_success "Auto-update configuration created"

echo ""
echo "========================================="
log_success "Setup complete!"
echo "========================================="
echo ""
log_info "Zero is now installed at: $INSTALLED_PATH"
log_info "Desktop entry: $DESKTOP_DIR/Zero.desktop"
log_info "Command: zero"
echo ""
log_info "To launch Zero:"
echo "  - From application menu: Search for 'Zero'"
echo "  - From terminal: zero"
echo "  - Direct: $INSTALLED_PATH"
echo ""
log_info "To uninstall:"
echo "  rm -f $INSTALLED_PATH"
echo "  rm -f $DESKTOP_DIR/Zero.desktop"
echo "  rm -f $SYMLINK_PATH"
echo ""

# Step 10: Offer to launch
read -p "Launch Zero now? [y/N] " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    log_info "Launching Zero..."
    "$INSTALLED_PATH" &
    log_success "Zero is running!"
fi
