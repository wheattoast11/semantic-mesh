# Zero Linux Installation Guide

Complete guide for installing Zero on Linux using AppImage.

## Quick Install (Recommended)

One-line installer that downloads, installs, and configures Zero:

```bash
curl -fsSL https://terminals.tech/install.sh | sh
```

This will:
- Detect your architecture (x64/arm64)
- Download the latest Zero AppImage
- Install to `~/.local/bin/Zero.AppImage`
- Create desktop entry for application menu
- Set up auto-update
- Add `zero` command to PATH

## Manual Installation

### 1. Download AppImage

Download the appropriate AppImage for your architecture:

**x64 (Intel/AMD):**
```bash
wget https://github.com/terminals-tech/semantic-mesh/releases/latest/download/Zero-0.1.0-x64.AppImage
```

**ARM64:**
```bash
wget https://github.com/terminals-tech/semantic-mesh/releases/latest/download/Zero-0.1.0-arm64.AppImage
```

### 2. Make Executable

```bash
chmod +x Zero-*.AppImage
```

### 3. Run

```bash
./Zero-*.AppImage
```

### 4. Install System-Wide (Optional)

Use the setup script for full integration:

```bash
bash scripts/linux-setup.sh Zero-*.AppImage
```

Or manually:

```bash
# Create directories
mkdir -p ~/.local/bin
mkdir -p ~/.local/share/applications
mkdir -p ~/.local/share/icons/hicolor/256x256/apps

# Install AppImage
mv Zero-*.AppImage ~/.local/bin/Zero.AppImage

# Create desktop entry
cat > ~/.local/share/applications/Zero.desktop << 'EOF'
[Desktop Entry]
Version=1.0
Type=Application
Name=Zero
Comment=AI Agent Terminal
Exec=$HOME/.local/bin/Zero.AppImage %U
Icon=zero
Terminal=false
Categories=Development;Utility;
EOF

# Create command-line alias
ln -s ~/.local/bin/Zero.AppImage ~/.local/bin/zero

# Add to PATH if needed
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

## Distribution-Specific Instructions

### Ubuntu / Debian

```bash
# Install dependencies (if needed)
sudo apt update
sudo apt install -y libfuse2 curl

# One-line install
curl -fsSL https://terminals.tech/install.sh | sh
```

### Fedora / RHEL

```bash
# Install dependencies (if needed)
sudo dnf install -y fuse curl

# One-line install
curl -fsSL https://terminals.tech/install.sh | sh
```

### Arch Linux

```bash
# Install dependencies (if needed)
sudo pacman -S fuse2 curl

# One-line install
curl -fsSL https://terminals.tech/install.sh | sh
```

### openSUSE

```bash
# Install dependencies (if needed)
sudo zypper install -y fuse curl

# One-line install
curl -fsSL https://terminals.tech/install.sh | sh
```

## AppImage Launcher Integration

For better desktop integration, install AppImage Launcher:

**Ubuntu/Debian:**
```bash
sudo add-apt-repository ppa:appimagelauncher-team/stable
sudo apt update
sudo apt install appimagelauncher
```

**Fedora:**
```bash
sudo dnf install appimagelauncher
```

**Arch:**
```bash
yay -S appimagelauncher
```

AppImage Launcher will:
- Automatically integrate AppImages into your system
- Move AppImages to a standard location
- Create desktop entries
- Handle updates

## Features

### Desktop Integration

After installation, Zero appears in:
- Application menu (search for "Zero")
- Desktop shortcuts (if created)
- Command line (`zero` command)

### Auto-Update

Zero checks for updates on startup and can automatically download and install them.

**Check for updates manually:**
```bash
bash scripts/check-appimage-update.sh
```

**Configure auto-update:**

Edit `~/.config/zero/appimage.json`:
```json
{
  "autoUpdate": true,
  "checkInterval": 86400,
  "updateChannel": "stable"
}
```

### Command-Line Usage

```bash
# Launch Zero
zero

# Create new task
zero --new-task

# Check system status
zero --status

# Show version
zero --version

# Show help
zero --help
```

## Troubleshooting

### AppImage Won't Run

**Error: "cannot execute binary file"**
```bash
# Make sure it's executable
chmod +x Zero-*.AppImage

# Check architecture
file Zero-*.AppImage
```

**Error: "FUSE not found"**
```bash
# Ubuntu/Debian
sudo apt install libfuse2

# Fedora
sudo dnf install fuse

# Arch
sudo pacman -S fuse2
```

**Extract and run without FUSE:**
```bash
./Zero-*.AppImage --appimage-extract
./squashfs-root/AppRun
```

### Desktop Entry Not Showing

```bash
# Update desktop database
update-desktop-database ~/.local/share/applications

# Refresh icon cache
gtk-update-icon-cache ~/.local/share/icons/hicolor

# Log out and back in
```

### Command Not Found

```bash
# Check if ~/.local/bin is in PATH
echo $PATH | grep ".local/bin"

# If not, add to shell config
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

### Permission Denied

```bash
# Make AppImage executable
chmod +x ~/.local/bin/Zero.AppImage

# Fix ownership
sudo chown $USER:$USER ~/.local/bin/Zero.AppImage
```

### AppImage Crashes on Startup

```bash
# Run with debug output
./Zero-*.AppImage --verbose --enable-logging

# Check logs
tail -f ~/.config/Zero/logs/main.log
```

## Advanced Configuration

### Custom Installation Location

```bash
# Install to /opt (system-wide)
sudo mkdir -p /opt/Zero
sudo mv Zero-*.AppImage /opt/Zero/Zero.AppImage
sudo chmod +x /opt/Zero/Zero.AppImage
sudo ln -s /opt/Zero/Zero.AppImage /usr/local/bin/zero

# Create desktop entry
sudo cat > /usr/share/applications/Zero.desktop << 'EOF'
[Desktop Entry]
Name=Zero
Exec=/opt/Zero/Zero.AppImage
Icon=zero
Type=Application
Categories=Development;Utility;
EOF
```

### Sandboxing with Firejail

```bash
# Install Firejail
sudo apt install firejail  # Ubuntu/Debian
sudo dnf install firejail  # Fedora

# Run Zero sandboxed
firejail ./Zero-*.AppImage
```

### Run as Different User

```bash
# Create dedicated user
sudo useradd -m -s /bin/bash zero-agent

# Install for that user
sudo -u zero-agent bash -c 'curl -fsSL https://terminals.tech/install.sh | sh'
```

## Uninstallation

### Complete Removal

```bash
# Remove AppImage
rm -f ~/.local/bin/Zero.AppImage
rm -f ~/.local/bin/zero

# Remove desktop entry
rm -f ~/.local/share/applications/Zero.desktop

# Remove icon
rm -f ~/.local/share/icons/hicolor/*/apps/zero.png

# Remove configuration
rm -rf ~/.config/zero

# Remove data
rm -rf ~/.local/share/Zero
```

### Keep Configuration

```bash
# Remove only the application
rm -f ~/.local/bin/Zero.AppImage
rm -f ~/.local/bin/zero
rm -f ~/.local/share/applications/Zero.desktop
```

## Building from Source

See [BUILD.md](BUILD.md) for instructions on building the AppImage yourself.

## System Requirements

**Minimum:**
- Linux kernel 3.10+ (most distributions after 2013)
- 2 GB RAM
- 500 MB disk space
- x64 or ARM64 CPU

**Recommended:**
- Linux kernel 5.0+
- 4 GB RAM
- 1 GB disk space
- GPU for local AI models (optional)

**Tested Distributions:**
- Ubuntu 20.04, 22.04, 24.04
- Debian 10, 11, 12
- Fedora 35, 36, 37, 38
- Arch Linux (rolling)
- openSUSE Leap 15.3+
- Pop!_OS 22.04
- Linux Mint 21

## Support

- Documentation: https://terminals.tech/docs
- Issues: https://github.com/terminals-tech/semantic-mesh/issues
- Discord: https://discord.gg/terminals-tech

## License

MIT License - See [LICENSE](../LICENSE) file for details.
