# Zero Build Guide

Complete guide for building Zero across all platforms (macOS, Windows, Linux).

## Table of Contents

- [Prerequisites](#prerequisites)
- [Platform-Specific Builds](#platform-specific-builds)
  - [macOS](#macos)
  - [Windows](#windows)
  - [Linux](#linux)
- [Build Outputs](#build-outputs)
- [Distribution](#distribution)

---

## Prerequisites

All platforms require:

- **Node.js** 18+ (LTS recommended)
- **npm** 9+
- **Git**

Install dependencies:

```bash
npm install
cd ui && npm install && cd ..
```

---

## Platform-Specific Builds

### macOS

**Requirements:**
- macOS 10.15 (Catalina) or later
- Xcode Command Line Tools
- Apple Developer account (for code signing, optional)

**Build DMG installer:**

```bash
# Build for current architecture (Apple Silicon or Intel)
npm run electron:build:mac

# Build universal binary (both architectures)
npm run electron:build:mac -- --universal
```

**Output:**
- `dist-electron/Zero-{version}-universal.dmg` (Universal)
- `dist-electron/Zero-{version}-arm64.dmg` (Apple Silicon)
- `dist-electron/Zero-{version}-x64.dmg` (Intel)

**Code Signing:**

If you have an Apple Developer certificate:

```bash
export CSC_NAME="Developer ID Application: Your Name"
npm run electron:build:mac
```

**Testing:**

```bash
# Open DMG
open dist-electron/Zero-*.dmg

# Or install to Applications
cp -R dist-electron/mac*/Zero.app /Applications/
```

---

### Windows

**Requirements:**
- Windows 10 or later
- Node.js with Windows build tools
- NSIS (included with electron-builder)

**Build NSIS installer:**

```bash
# Build for x64 (most common)
npm run electron:build:win:x64

# Build for x86 (32-bit)
npm run electron:build:win:ia32

# Build both
npm run electron:build:win
```

**Output:**
- `dist-electron/Zero-Setup-{version}.exe` (NSIS installer)
- `dist-electron/Zero-{version}-x64.exe` (x64 portable)
- `dist-electron/Zero-{version}-ia32.exe` (x86 portable)

**Features:**
- Custom NSIS installer with branding
- Desktop shortcut creation
- Start menu integration
- Uninstaller
- Auto-update support

**Testing:**

```bash
# Run installer
./dist-electron/Zero-Setup-*.exe

# Or run portable
./dist-electron/Zero-*-x64.exe
```

**Code Signing:**

If you have a Windows code signing certificate:

```bash
export CSC_LINK="path/to/certificate.pfx"
export CSC_KEY_PASSWORD="certificate_password"
npm run electron:build:win
```

---

### Linux

**Requirements:**
- Linux distribution (Ubuntu 20.04+, Fedora 30+, Arch, etc.)
- Node.js 18+
- Basic build tools (`build-essential` on Debian/Ubuntu)

**Build AppImage:**

```bash
# Build for current architecture
npm run build:linux

# Or use the dedicated script
bash scripts/build-linux-appimage.sh

# Build for specific architecture
BUILD_ARCH=x64 bash scripts/build-linux-appimage.sh
BUILD_ARCH=arm64 bash scripts/build-linux-appimage.sh
```

**Output:**
- `dist-electron/Zero-{version}-x64.AppImage` (64-bit Intel/AMD)
- `dist-electron/Zero-{version}-arm64.AppImage` (64-bit ARM)

**Install:**

```bash
# Method 1: Use setup script (recommended)
bash scripts/linux-setup.sh dist-electron/Zero-*.AppImage

# Method 2: One-line installer
curl -fsSL https://terminals.tech/install.sh | sh

# Method 3: Manual
chmod +x dist-electron/Zero-*.AppImage
./dist-electron/Zero-*.AppImage
```

**Desktop Integration:**

The setup script (`linux-setup.sh`) automatically:
- Makes AppImage executable
- Installs to `~/.local/bin/Zero.AppImage`
- Creates desktop entry in `~/.local/share/applications/`
- Extracts and installs icon
- Creates `zero` symlink in PATH
- Sets up auto-update configuration

**Manual Desktop Integration:**

```bash
# Make executable
chmod +x Zero-*.AppImage

# Copy to user bin
mkdir -p ~/.local/bin
cp Zero-*.AppImage ~/.local/bin/Zero.AppImage

# Create desktop entry
cat > ~/.local/share/applications/Zero.desktop << EOF
[Desktop Entry]
Name=Zero
Exec=$HOME/.local/bin/Zero.AppImage %U
Icon=zero
Type=Application
Categories=Development;Utility;
EOF

# Create symlink
ln -s ~/.local/bin/Zero.AppImage ~/.local/bin/zero
```

**Distribution Support:**

AppImage runs on:
- Ubuntu 20.04+
- Debian 10+
- Fedora 30+
- Arch Linux
- openSUSE Leap 15+
- Most other modern distributions

---

## Build Outputs

### Directory Structure

```
dist-electron/
├── Zero-{version}-universal.dmg          # macOS universal
├── Zero-{version}-arm64.dmg              # macOS Apple Silicon
├── Zero-{version}-x64.dmg                # macOS Intel
├── Zero-Setup-{version}.exe              # Windows NSIS installer
├── Zero-{version}-x64.exe                # Windows x64 portable
├── Zero-{version}-ia32.exe               # Windows x86 portable
├── Zero-{version}-x64.AppImage           # Linux x64
├── Zero-{version}-arm64.AppImage         # Linux ARM64
├── mac/                                  # Unpacked macOS app
├── win-unpacked/                         # Unpacked Windows app
└── linux-unpacked/                       # Unpacked Linux app
```

### File Sizes (Approximate)

- **macOS DMG:** 150-200 MB (universal), 80-120 MB (single arch)
- **Windows NSIS:** 100-150 MB
- **Linux AppImage:** 120-180 MB

---

## Distribution

### GitHub Releases

Recommended workflow for automated builds:

```yaml
# .github/workflows/release.yml
name: Release

on:
  push:
    tags:
      - 'v*'

jobs:
  release:
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os: [macos-latest, ubuntu-latest, windows-latest]

    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: 18

      - run: npm install
      - run: cd ui && npm install && cd ..

      - name: Build macOS
        if: matrix.os == 'macos-latest'
        run: npm run electron:build:mac -- --universal

      - name: Build Windows
        if: matrix.os == 'windows-latest'
        run: npm run electron:build:win

      - name: Build Linux
        if: matrix.os == 'ubuntu-latest'
        run: npm run build:linux

      - name: Upload artifacts
        uses: actions/upload-artifact@v3
        with:
          name: installers-${{ matrix.os }}
          path: dist-electron/*.{dmg,exe,AppImage}
```

### Auto-Update

All builds support auto-update via electron-updater:

**Configuration** (`electron-builder.json`):

```json
{
  "publish": {
    "provider": "github",
    "owner": "terminals-tech",
    "repo": "semantic-mesh",
    "releaseType": "release"
  }
}
```

**Channels:**
- `stable` - Production releases
- `beta` - Beta testing
- `alpha` - Early access

**Update Process:**
1. App checks for updates on launch
2. Downloads in background
3. Prompts user to install
4. Installs on next launch

---

## Advanced Configuration

### Custom Build Options

**Environment Variables:**

```bash
# Code signing
export CSC_NAME="Your Certificate Name"
export CSC_LINK="path/to/certificate"
export CSC_KEY_PASSWORD="password"

# Notarization (macOS)
export APPLE_ID="your-apple-id@example.com"
export APPLE_ID_PASSWORD="app-specific-password"

# Debugging
export DEBUG=electron-builder
```

**electron-builder Configuration:**

Edit `electron-builder.json` to customize:
- App ID and name
- Icons and branding
- File associations
- URL scheme handlers
- Build targets
- Compression settings

### Optimizing Build Size

**Exclude unnecessary files:**

```json
{
  "files": [
    "!node_modules/@img/**",
    "!node_modules/sharp/**",
    "!**/*.md",
    "!**/*.map"
  ]
}
```

**Enable compression:**

```json
{
  "compression": "maximum",
  "asar": true
}
```

---

## Troubleshooting

### Common Issues

**"Module not found" errors:**
```bash
# Clean and reinstall
rm -rf node_modules package-lock.json
npm install
cd ui && rm -rf node_modules package-lock.json && npm install
```

**macOS code signing fails:**
```bash
# Check certificates
security find-identity -v -p codesigning

# Remove quarantine
xattr -cr dist-electron/mac*/Zero.app
```

**Windows build fails:**
```bash
# Install Windows build tools
npm install --global windows-build-tools

# Or use Visual Studio Build Tools
```

**Linux build fails:**
```bash
# Install dependencies (Ubuntu/Debian)
sudo apt-get install -y libarchive-tools

# Install dependencies (Fedora)
sudo dnf install -y libarchive-devel
```

### Build Performance

**Speed up builds:**

```bash
# Use parallel builds
npm run build -- --parallel

# Skip TypeScript check
npm run build -- --no-type-check

# Use build cache
npm run build -- --cache
```

---

## Testing Builds

### Automated Testing

```bash
# Run tests before building
npm test

# Validate build output
npm run validate
```

### Manual Testing

**macOS:**
1. Mount DMG
2. Drag to Applications
3. Launch and verify functionality
4. Test auto-update

**Windows:**
1. Run installer
2. Verify Start Menu entry
3. Test desktop shortcut
4. Check auto-update

**Linux:**
1. Make executable
2. Run AppImage
3. Test desktop integration
4. Verify auto-update

---

## Resources

- [electron-builder Documentation](https://www.electron.build/)
- [Electron Documentation](https://www.electronjs.org/docs)
- [Code Signing Guide](https://www.electron.build/code-signing)
- [AppImage Specification](https://appimage.org/)

---

## License

MIT License - See LICENSE file for details.
