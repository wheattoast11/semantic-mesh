# Linux AppImage Quick Reference

## Installation

### One-Line Install
```bash
curl -fsSL https://terminals.tech/install.sh | sh
```

### Manual Install
```bash
wget https://github.com/terminals-tech/semantic-mesh/releases/latest/download/Zero-0.1.0-x64.AppImage
chmod +x Zero-*.AppImage
./Zero-*.AppImage
```

### Setup Script
```bash
bash scripts/linux-setup.sh Zero-*.AppImage
```

## Building

### Build AppImage
```bash
npm run build:linux
```

### Build for Specific Architecture
```bash
BUILD_ARCH=x64 bash scripts/build-linux-appimage.sh
BUILD_ARCH=arm64 bash scripts/build-linux-appimage.sh
```

### Test Configuration
```bash
bash scripts/test-linux-build.sh
```

## Commands

### Launch Zero
```bash
zero                          # If in PATH
~/.local/bin/zero            # Direct path
~/.local/bin/Zero.AppImage   # Full AppImage path
```

### Check for Updates
```bash
bash scripts/check-appimage-update.sh
```

### Command-Line Options
```bash
zero --new-task              # Create new task
zero --status                # System status
zero --version               # Show version
zero --help                  # Show help
```

## File Locations

### AppImage
```
~/.local/bin/Zero.AppImage
```

### Desktop Entry
```
~/.local/share/applications/Zero.desktop
```

### Icon
```
~/.local/share/icons/hicolor/256x256/apps/zero.png
```

### Configuration
```
~/.config/zero/appimage.json
~/.config/Zero/config.json
```

### Data
```
~/.local/share/Zero/
```

### Logs
```
~/.config/Zero/logs/
```

## Auto-Update Configuration

Edit `~/.config/zero/appimage.json`:

```json
{
  "appImagePath": "~/.local/bin/Zero.AppImage",
  "autoUpdate": true,
  "checkInterval": 86400,
  "updateChannel": "stable"
}
```

**Options:**
- `autoUpdate`: Enable/disable auto-update (true/false)
- `checkInterval`: Check interval in seconds (86400 = 24 hours)
- `updateChannel`: Update channel (stable/beta/alpha)

## Desktop Integration

### Create Desktop Entry
```bash
cat > ~/.local/share/applications/Zero.desktop << 'EOF'
[Desktop Entry]
Name=Zero
Exec=$HOME/.local/bin/Zero.AppImage %U
Icon=zero
Type=Application
Categories=Development;Utility;
EOF
```

### Update Desktop Database
```bash
update-desktop-database ~/.local/share/applications
```

### Refresh Icon Cache
```bash
gtk-update-icon-cache ~/.local/share/icons/hicolor
```

## Troubleshooting

### AppImage Won't Run
```bash
# Make executable
chmod +x Zero-*.AppImage

# Extract without FUSE
./Zero-*.AppImage --appimage-extract
./squashfs-root/AppRun
```

### Install FUSE
```bash
# Ubuntu/Debian
sudo apt install libfuse2

# Fedora
sudo dnf install fuse

# Arch
sudo pacman -S fuse2
```

### Add to PATH
```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

### View Logs
```bash
tail -f ~/.config/Zero/logs/main.log
```

### Run with Debug
```bash
./Zero-*.AppImage --verbose --enable-logging
```

## Uninstall

### Complete Removal
```bash
rm -f ~/.local/bin/Zero.AppImage
rm -f ~/.local/bin/zero
rm -f ~/.local/share/applications/Zero.desktop
rm -f ~/.local/share/icons/hicolor/*/apps/zero.png
rm -rf ~/.config/zero
rm -rf ~/.local/share/Zero
```

### Keep Configuration
```bash
rm -f ~/.local/bin/Zero.AppImage
rm -f ~/.local/bin/zero
rm -f ~/.local/share/applications/Zero.desktop
```

## Build Configuration

### electron-builder.json
```json
{
  "linux": {
    "category": "Development;Utility;",
    "icon": "electron/icons",
    "target": [
      {
        "target": "AppImage",
        "arch": ["x64", "arm64"]
      }
    ],
    "artifactName": "${productName}-${version}-${arch}.${ext}"
  },
  "appImage": {
    "license": "LICENSE",
    "systemIntegration": "ask"
  }
}
```

### package.json Scripts
```json
{
  "scripts": {
    "build:linux": "npm run electron:build:linux:appimage",
    "electron:build:linux": "electron-builder --linux",
    "electron:build:linux:appimage": "bash scripts/build-linux-appimage.sh"
  }
}
```

## Architecture Detection

```bash
# Detect architecture
ARCH=$(uname -m)
case $ARCH in
    x86_64)
        DOWNLOAD_ARCH="x64"
        ;;
    aarch64|arm64)
        DOWNLOAD_ARCH="arm64"
        ;;
esac
```

## System Integration

### AppImage Launcher
```bash
# Ubuntu/Debian
sudo add-apt-repository ppa:appimagelauncher-team/stable
sudo apt install appimagelauncher

# Fedora
sudo dnf install appimagelauncher

# Arch
yay -S appimagelauncher
```

### Custom Installation Location
```bash
# System-wide installation
sudo mkdir -p /opt/Zero
sudo mv Zero-*.AppImage /opt/Zero/Zero.AppImage
sudo ln -s /opt/Zero/Zero.AppImage /usr/local/bin/zero
```

## Update Channels

### Stable (default)
```bash
# Latest stable release
curl -fsSL https://terminals.tech/install.sh | sh
```

### Beta
```bash
# Edit config after install
nano ~/.config/zero/appimage.json
# Change "updateChannel" to "beta"
```

### Alpha
```bash
# Edit config after install
nano ~/.config/zero/appimage.json
# Change "updateChannel" to "alpha"
```

## Build Requirements

### Dependencies
- Node.js 18+
- npm 9+
- electron-builder
- electron-updater

### Build Tools
```bash
# Ubuntu/Debian
sudo apt install build-essential libarchive-tools

# Fedora
sudo dnf install make gcc libarchive-devel

# Arch
sudo pacman -S base-devel libarchive
```

## Testing

### Validate Configuration
```bash
bash scripts/test-linux-build.sh
```

### Build Test
```bash
npm run build:linux
```

### Install Test
```bash
bash scripts/linux-setup.sh dist-electron/Zero-*.AppImage
```

## Distribution Support

**Tested:**
- Ubuntu 20.04, 22.04, 24.04
- Debian 10, 11, 12
- Fedora 35+
- Arch Linux
- openSUSE Leap 15+

**Minimum Requirements:**
- Linux kernel 3.10+
- glibc 2.17+
- FUSE 2.x (for direct execution)

## Resources

- [AppImage Documentation](https://docs.appimage.org/)
- [electron-builder Linux Guide](https://www.electron.build/configuration/linux)
- [Build Guide](BUILD.md)
- [Installation Guide](LINUX_INSTALL.md)

## License

MIT License - See [LICENSE](../LICENSE) file for details.
