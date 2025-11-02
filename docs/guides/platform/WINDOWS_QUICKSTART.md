# Zero Windows Installer - Quick Start

Fast reference for building and testing the Windows installer.

## Build Commands

```bash
# Standard build (x64 + ia32)
npm run electron:build:win

# x64 only (64-bit Windows)
npm run electron:build:win:x64

# ia32 only (32-bit Windows - legacy)
npm run electron:build:win:ia32
```

## Output Location

```
dist-electron/Zero-Setup-0.1.0.exe
```

## Testing on Windows

### Interactive Install
```cmd
Zero-Setup-0.1.0.exe
```

### Silent Install
```cmd
Zero-Setup-0.1.0.exe /S
```

### Custom Directory
```cmd
Zero-Setup-0.1.0.exe /D=C:\Custom\Path
```

### Automated Test Suite
```powershell
powershell -ExecutionPolicy Bypass -File scripts/test-windows-installer.ps1
```

## Verification Checklist

After installation, verify:

```cmd
# 1. Files installed
dir "C:\Program Files\Zero"

# 2. Desktop shortcut
dir "%USERPROFILE%\Desktop\Zero.lnk"

# 3. Firewall rule (requires admin)
netsh advfirewall firewall show rule name="Zero Agent Server"

# 4. Registry entries
reg query "HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall" /s /f "Zero"

# 5. Protocol handler
start zero://test

# 6. Server running
netstat -ano | findstr :7331

# 7. HTTP endpoint
curl http://localhost:7331
```

## Uninstall

```cmd
# From Control Panel
Control Panel > Programs > Uninstall a program > Zero

# Or directly
"C:\Program Files\Zero\Uninstall.exe"

# Silent uninstall
"C:\Program Files\Zero\Uninstall.exe" /S
```

## Installer Features

- Custom installation directory
- Desktop + Start Menu shortcuts
- Firewall rule for port 7331 (requires admin)
- Auto-start on login (optional)
- Launch after install (optional)
- URL protocol handler (`zero://`)
- First-run onboarding
- Auto-update support

## User Data Location

```
%APPDATA%\Zero\
  ├── config.json
  ├── models/
  └── logs/
```

## Auto-Update Server

```
https://terminals.tech/updates/latest.yml
https://terminals.tech/updates/Zero-Setup-{version}.exe
```

## Common Issues

### "Windows protected your PC" warning
- Click "More info" → "Run anyway"
- Or: Code sign the installer

### Firewall rule not created
- Run installer as administrator
- Or manually add: `netsh advfirewall firewall add rule name="Zero Agent Server" dir=in action=allow protocol=TCP localport=7331`

### Auto-start not working
- Check registry: `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v Zero`

### Port 7331 in use
- Check: `netstat -ano | findstr :7331`
- Kill: `taskkill /PID <pid> /F`

## Documentation

- Comprehensive guide: [WINDOWS-INSTALLER.md](WINDOWS-INSTALLER.md)
- Build guide: [BUILD.md](BUILD.md)
- Implementation summary: [WINDOWS-BUILD-SUMMARY.md](WINDOWS-BUILD-SUMMARY.md)

## Next Steps

1. Test installer on Windows 10/11 VM
2. Verify all features work
3. (Optional) Code sign installer
4. Upload to distribution server
5. Test auto-update mechanism

---

**Build**: `npm run electron:build:win`
**Output**: `dist-electron/Zero-Setup-0.1.0.exe`
**Test**: `powershell scripts/test-windows-installer.ps1`
