# Zero Windows Installer - Deployment Guide

This guide covers building, testing, and deploying the Zero Windows installer.

## Overview

The Zero Windows installer uses **NSIS (Nullsoft Scriptable Install System)** via electron-builder to create a production-grade installer with:

- Custom installation directory selection
- Desktop and Start Menu shortcuts
- Firewall rule for port 7331
- Auto-start on login option
- Launch after installation option
- URL protocol handler (`zero://`)
- Automatic uninstaller
- First-run onboarding experience
- Auto-update support

## Quick Build

```bash
# Install dependencies
npm install

# Build Windows installer
npm run electron:build:win

# Build specific architecture
npm run electron:build:win:x64   # 64-bit only
npm run electron:build:win:ia32  # 32-bit only
```

## Installer Features Explained

### 1. Installation Directory

- **Default**: `C:\Program Files\Zero`
- **Customizable**: User can choose any directory during installation
- **Registry**: Installation path stored in `HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\{appId}`

### 2. Auto-Start on Login

During installation, user can check "Launch Zero on system startup":

- Creates registry entry: `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\Zero`
- Command: `"C:\Program Files\Zero\Zero.exe" --hidden`
- App launches minimized to system tray on login

**Testing:**
```cmd
# Check registry
reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v Zero

# Expected output:
# Zero    REG_SZ    "C:\Program Files\Zero\Zero.exe" --hidden
```

### 3. Firewall Rule

Installer automatically adds Windows Firewall exception:

- **Rule Name**: "Zero Agent Server"
- **Direction**: Inbound
- **Action**: Allow
- **Protocol**: TCP
- **Local Port**: 7331
- **Program**: `C:\Program Files\Zero\Zero.exe`

**Requires**: Admin privileges (installer requests UAC elevation)

**Testing:**
```cmd
# Check firewall rule
netsh advfirewall firewall show rule name="Zero Agent Server"

# Expected output:
# Rule Name:                            Zero Agent Server
# Enabled:                              Yes
# Direction:                            In
# Profiles:                             Domain,Private,Public
# Action:                               Allow
# Protocol:                             TCP
# LocalPort:                            7331
```

### 4. Desktop Shortcut

- Always created by default
- Located: `%USERPROFILE%\Desktop\Zero.lnk`
- Points to: `C:\Program Files\Zero\Zero.exe`
- Icon: Embedded app icon

### 5. Start Menu Shortcut

- Created during installation
- Location: `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Zero.lnk`
- Includes uninstaller link

### 6. URL Protocol Handler

Registers `zero://` protocol for deep linking:

**Registry Entries:**
```
HKCR\zero
  (Default) = "URL:Zero Protocol"
  URL Protocol = ""

HKCR\zero\DefaultIcon
  (Default) = "C:\Program Files\Zero\Zero.exe,0"

HKCR\zero\shell\open\command
  (Default) = "C:\Program Files\Zero\Zero.exe" "%1"
```

**Testing:**
```cmd
# Test protocol handler
start zero://open
```

### 7. Uninstaller

- Located: `C:\Program Files\Zero\Uninstall.exe`
- Removes:
  - Application files
  - Desktop shortcut
  - Start Menu entry
  - Firewall rule
  - Registry entries (protocol handler, uninstall info)
  - Auto-start registry entry

**Optional**: Remove user data (`%APPDATA%\Zero`)

User is prompted during uninstall:
> "Would you like to remove all Zero data and configuration files?"

### 8. First-Run Experience

On first launch after installation:

1. **Config Creation**: Creates `%APPDATA%\Zero\config.json`
2. **Directory Setup**:
   - `%APPDATA%\Zero\models` - Model cache
   - `%APPDATA%\Zero\logs` - Application logs
3. **Welcome Dialog**: Shows onboarding message
4. **Model Discovery**: Auto-detects available AI models

**Config Structure:**
```json
{
  "firstRun": true,
  "port": 7331,
  "autoDiscoverModels": true,
  "telemetry": true,
  "autoUpdate": true,
  "launchOnStartup": false,
  "installDate": "2025-11-01T00:00:00.000Z"
}
```

### 9. Auto-Update

Zero checks for updates on startup using `electron-updater`:

- **Update Server**: `https://terminals.tech/updates`
- **Update Check**: 3 seconds after launch
- **User Prompt**: Dialog shows when update available
- **Download**: User can choose "Download Now" or "Later"
- **Install**: Auto-installs on quit, or user can "Restart Now"

**Update Manifest** (`latest.yml`):
```yaml
version: 0.2.0
files:
  - url: Zero-Setup-0.2.0.exe
    sha512: <hash>
    size: 123456789
path: Zero-Setup-0.2.0.exe
sha512: <hash>
releaseDate: '2025-11-01T00:00:00.000Z'
```

## Building the Installer

### Prerequisites

1. **Node.js 18+**:
   ```cmd
   node --version
   npm --version
   ```

2. **Windows 10/11**: Required for native builds

3. **Admin Privileges**: For firewall rule testing

### Build Process

The build script (`scripts/build-windows-exe.sh`) performs:

1. **TypeScript Compilation**: `npm run build`
2. **UI Build**: `cd ui && npm run build`
3. **Icon Generation**: `npm run electron:icons`
4. **electron-builder**: Creates NSIS installer

**Output:**
```
dist-electron/
  ├── Zero-Setup-0.1.0.exe          # Main installer
  ├── Zero-Setup-0.1.0.exe.sha256   # Checksum
  ├── win-unpacked/                 # Unpacked for testing
  │   ├── Zero.exe
  │   ├── resources/
  │   └── ...
  └── builder-debug.yml             # Build metadata
```

### Cross-Compilation from macOS

electron-builder supports building Windows installers on macOS:

1. **Install Wine**:
   ```bash
   brew install --cask wine-stable
   ```

2. **Build**:
   ```bash
   npm run electron:build:win
   ```

electron-builder will download Windows build tools and use Wine to create the installer.

## Testing the Installer

### Local Testing (Windows VM/Machine)

1. **Transfer Installer**: Copy `Zero-Setup-0.1.0.exe` to Windows machine

2. **Run Installer**:
   ```cmd
   # Interactive install
   Zero-Setup-0.1.0.exe

   # Silent install
   Zero-Setup-0.1.0.exe /S

   # Custom directory
   Zero-Setup-0.1.0.exe /D=C:\Custom\Path
   ```

3. **Verify Installation**:
   ```cmd
   # Check files
   dir "C:\Program Files\Zero"

   # Check shortcuts
   dir "%USERPROFILE%\Desktop\Zero.lnk"
   dir "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Zero.lnk"

   # Check registry
   reg query "HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall" /s /f "Zero"
   ```

4. **Test Application**:
   - Launch from Start Menu
   - Check first-run welcome
   - Verify server starts on port 7331
   - Test `http://localhost:7331` in browser

5. **Test Auto-Start**:
   ```cmd
   # Log out and back in (if auto-start was enabled)
   # Zero should launch automatically

   # Or restart Windows
   shutdown /r /t 0
   ```

6. **Test Firewall Rule**:
   ```cmd
   netsh advfirewall firewall show rule name="Zero Agent Server"
   ```

7. **Test Protocol Handler**:
   ```cmd
   start zero://test
   ```

8. **Test Uninstaller**:
   ```cmd
   "C:\Program Files\Zero\Uninstall.exe"

   # Or from Control Panel > Programs and Features
   ```

### Automated Testing

Create test script (`test-installer.ps1`):

```powershell
# PowerShell test script for Zero installer

Write-Host "Testing Zero Installer..." -ForegroundColor Green

# Install silently
Start-Process "Zero-Setup-0.1.0.exe" -ArgumentList "/S" -Wait

# Wait for installation
Start-Sleep -Seconds 5

# Check installation
$installed = Test-Path "C:\Program Files\Zero\Zero.exe"
Write-Host "Installation: $(if ($installed) {'PASS'} else {'FAIL'})" -ForegroundColor $(if ($installed) {'Green'} else {'Red'})

# Check firewall rule
$firewallRule = Get-NetFirewallRule -DisplayName "Zero Agent Server" -ErrorAction SilentlyContinue
Write-Host "Firewall Rule: $(if ($firewallRule) {'PASS'} else {'FAIL'})" -ForegroundColor $(if ($firewallRule) {'Green'} else {'Red'})

# Check registry
$regKey = Get-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" | Where-Object { $_.DisplayName -eq "Zero" }
Write-Host "Registry: $(if ($regKey) {'PASS'} else {'FAIL'})" -ForegroundColor $(if ($regKey) {'Green'} else {'Red'})

# Launch app
Start-Process "C:\Program Files\Zero\Zero.exe"
Start-Sleep -Seconds 10

# Check process
$process = Get-Process -Name "Zero" -ErrorAction SilentlyContinue
Write-Host "Process Running: $(if ($process) {'PASS'} else {'FAIL'})" -ForegroundColor $(if ($process) {'Green'} else {'Red'})

# Check port
$port = Get-NetTCPConnection -LocalPort 7331 -ErrorAction SilentlyContinue
Write-Host "Port 7331: $(if ($port) {'PASS'} else {'FAIL'})" -ForegroundColor $(if ($port) {'Green'} else {'Red'})

# Stop app
if ($process) { Stop-Process -Name "Zero" -Force }

# Uninstall
Start-Process "C:\Program Files\Zero\Uninstall.exe" -ArgumentList "/S" -Wait
Start-Sleep -Seconds 5

# Verify removal
$removed = -not (Test-Path "C:\Program Files\Zero\Zero.exe")
Write-Host "Uninstallation: $(if ($removed) {'PASS'} else {'FAIL'})" -ForegroundColor $(if ($removed) {'Green'} else {'Red'})
```

Run test:
```powershell
powershell -ExecutionPolicy Bypass -File test-installer.ps1
```

## Deployment

### 1. Code Signing (Optional but Recommended)

Code signing prevents "Windows protected your PC" warnings:

**Acquire Certificate:**
- Purchase from DigiCert, Sectigo, or other trusted CA
- Cost: $100-400/year
- Format: `.pfx` or `.p12` file

**Configure Signing:**

```bash
# Set environment variables
export WIN_CSC_LINK=/path/to/certificate.pfx
export WIN_CSC_KEY_PASSWORD=your_password

# Build with signing
npm run electron:build:win
```

**Verify Signature:**
```cmd
# On Windows
signtool verify /pa /v "Zero-Setup-0.1.0.exe"
```

### 2. Publishing to Update Server

The installer includes auto-update support. To enable:

1. **Build Release**:
   ```bash
   npm run electron:build:win
   ```

2. **Upload Files**:
   ```
   https://terminals.tech/updates/
     ├── latest.yml
     └── Zero-Setup-0.1.0.exe
   ```

3. **Update Manifest** (`latest.yml`):
   ```yaml
   version: 0.1.0
   files:
     - url: Zero-Setup-0.1.0.exe
       sha512: <auto-generated>
       size: 123456789
   path: Zero-Setup-0.1.0.exe
   sha512: <auto-generated>
   releaseDate: '2025-11-01T00:00:00.000Z'
   ```

electron-builder auto-generates this file in `dist-electron/`.

4. **Test Update**:
   - Install version 0.1.0
   - Upload version 0.2.0 to server
   - Launch 0.1.0 - should detect update

### 3. GitHub Releases

Automate releases with GitHub Actions:

```yaml
# .github/workflows/release.yml
name: Release

on:
  push:
    tags:
      - 'v*'

jobs:
  release-windows:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: 18

      - name: Install dependencies
        run: npm install

      - name: Build installer
        run: npm run electron:build:win
        env:
          WIN_CSC_LINK: ${{ secrets.WIN_CERTIFICATE }}
          WIN_CSC_KEY_PASSWORD: ${{ secrets.WIN_CERT_PASSWORD }}

      - name: Upload to release
        uses: softprops/action-gh-release@v1
        with:
          files: |
            dist-electron/Zero-Setup-*.exe
            dist-electron/latest.yml
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

## Troubleshooting

### Installer Won't Run

**Issue**: "Windows protected your PC" warning

**Solution**:
- Click "More info" → "Run anyway"
- Or: Code sign the installer

### Firewall Rule Not Created

**Issue**: Firewall rule missing after installation

**Causes**:
1. Installer didn't run with admin privileges
2. Firewall service disabled
3. Enterprise policy blocking

**Solution**:
```cmd
# Run installer as admin
Right-click Zero-Setup-0.1.0.exe → "Run as administrator"

# Or manually add rule
netsh advfirewall firewall add rule name="Zero Agent Server" dir=in action=allow protocol=TCP localport=7331 program="C:\Program Files\Zero\Zero.exe" enable=yes
```

### Auto-Start Not Working

**Issue**: Zero doesn't launch on login

**Check Registry**:
```cmd
reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v Zero
```

**Add Manually**:
```cmd
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v Zero /t REG_SZ /d "\"C:\Program Files\Zero\Zero.exe\" --hidden" /f
```

### Port 7331 Already in Use

**Issue**: Server fails to start - port conflict

**Check Port**:
```cmd
netstat -ano | findstr :7331
```

**Kill Process**:
```cmd
# Get PID from netstat output
taskkill /PID <pid> /F
```

### Build Errors

**Error**: "Cannot find module 'electron-builder'"

**Solution**:
```bash
npm install --save-dev electron-builder electron-updater
```

**Error**: "NSIS error: Can't load plugin"

**Solution**:
```bash
# Clear electron-builder cache
rm -rf ~/Library/Caches/electron-builder  # macOS
del /s /q %LOCALAPPDATA%\electron-builder  # Windows

# Rebuild
npm run electron:build:win
```

## Advanced Configuration

### Custom NSIS Scripts

Edit `build/installer.nsh` to customize installer behavior:

```nsis
; Example: Add custom registry key
!macro customInstall
  WriteRegStr HKLM "Software\Zero" "InstallPath" "$INSTDIR"
  WriteRegDWORD HKLM "Software\Zero" "Version" 0x00010000
!macroend

; Example: Custom uninstall cleanup
!macro customUnInstall
  DeleteRegKey HKLM "Software\Zero"
  RMDir /r "$APPDATA\Zero\Cache"
!macroend
```

### Installer Branding

Customize installer appearance in `electron-builder.json`:

```json
{
  "nsis": {
    "installerHeader": "build/installer-header.bmp",
    "installerSidebar": "build/installer-sidebar.bmp",
    "installerHeaderIcon": "electron/icons/icon.ico",
    "warningsAsErrors": false
  }
}
```

## Resources

- [NSIS Documentation](https://nsis.sourceforge.io/Docs/)
- [electron-builder NSIS](https://www.electron.build/configuration/nsis)
- [Windows Installer Best Practices](https://docs.microsoft.com/en-us/windows/win32/msi/installer-best-practices)
- [Code Signing Guide](https://www.electron.build/code-signing)

## Support

For Windows installer issues:
- GitHub Issues: https://github.com/terminals-tech/semantic-mesh/issues
- Email: support@terminals.tech
