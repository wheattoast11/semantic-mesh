# Zero Windows Installer Test Script
# PowerShell script to test Zero installer on Windows
# Run with: powershell -ExecutionPolicy Bypass -File test-windows-installer.ps1

param(
    [string]$InstallerPath = ".\dist-electron\Zero-Setup-0.1.0.exe",
    [switch]$SkipUninstall = $false,
    [switch]$Verbose = $false
)

# Color functions
function Write-Success {
    param([string]$Message)
    Write-Host "[PASS] $Message" -ForegroundColor Green
}

function Write-Failure {
    param([string]$Message)
    Write-Host "[FAIL] $Message" -ForegroundColor Red
}

function Write-Info {
    param([string]$Message)
    Write-Host "[INFO] $Message" -ForegroundColor Cyan
}

function Write-TestHeader {
    param([string]$Message)
    Write-Host "`n========================================" -ForegroundColor Yellow
    Write-Host $Message -ForegroundColor Yellow
    Write-Host "========================================`n" -ForegroundColor Yellow
}

# Test counters
$script:PassCount = 0
$script:FailCount = 0

function Test-Condition {
    param(
        [bool]$Condition,
        [string]$TestName,
        [string]$SuccessMessage = "",
        [string]$FailureMessage = ""
    )

    if ($Condition) {
        $script:PassCount++
        $msg = if ($SuccessMessage) { $SuccessMessage } else { $TestName }
        Write-Success $msg
        return $true
    } else {
        $script:FailCount++
        $msg = if ($FailureMessage) { $FailureMessage } else { $TestName }
        Write-Failure $msg
        return $false
    }
}

# Main test script
Write-TestHeader "Zero Windows Installer Test Suite"

# Check if running as Administrator
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Warning "Not running as Administrator. Some tests (firewall) may fail."
    Write-Info "Rerun with: Start-Process powershell -Verb RunAs -ArgumentList '-ExecutionPolicy Bypass -File test-windows-installer.ps1'"
}

# Check installer exists
Write-TestHeader "Pre-Installation Checks"

Test-Condition `
    -Condition (Test-Path $InstallerPath) `
    -TestName "Installer exists" `
    -SuccessMessage "Installer found: $InstallerPath" `
    -FailureMessage "Installer not found: $InstallerPath"

if (-not (Test-Path $InstallerPath)) {
    Write-Info "Please build the installer first: npm run electron:build:win"
    exit 1
}

# Get installer size
$installerSize = (Get-Item $InstallerPath).Length / 1MB
Write-Info "Installer size: $([math]::Round($installerSize, 2)) MB"

# Run installer
Write-TestHeader "Installation"

Write-Info "Running installer silently..."
$installProcess = Start-Process -FilePath $InstallerPath -ArgumentList "/S" -PassThru -Wait

Test-Condition `
    -Condition ($installProcess.ExitCode -eq 0) `
    -TestName "Installer exit code" `
    -SuccessMessage "Installer completed successfully (exit code: 0)" `
    -FailureMessage "Installer failed (exit code: $($installProcess.ExitCode))"

# Wait for installation to complete
Start-Sleep -Seconds 5

# Test installation
Write-TestHeader "Post-Installation Tests"

# Check executable exists
$exePath = "C:\Program Files\Zero\Zero.exe"
Test-Condition `
    -Condition (Test-Path $exePath) `
    -TestName "Executable exists" `
    -SuccessMessage "Zero.exe found at: $exePath"

# Check uninstaller exists
$uninstallPath = "C:\Program Files\Zero\Uninstall.exe"
Test-Condition `
    -Condition (Test-Path $uninstallPath) `
    -TestName "Uninstaller exists" `
    -SuccessMessage "Uninstall.exe found"

# Check desktop shortcut
$desktopShortcut = "$env:USERPROFILE\Desktop\Zero.lnk"
Test-Condition `
    -Condition (Test-Path $desktopShortcut) `
    -TestName "Desktop shortcut" `
    -SuccessMessage "Desktop shortcut created"

# Check Start Menu shortcut
$startMenuShortcut = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Zero.lnk"
Test-Condition `
    -Condition (Test-Path $startMenuShortcut) `
    -TestName "Start Menu shortcut" `
    -SuccessMessage "Start Menu shortcut created"

# Check registry entries
Write-TestHeader "Registry Tests"

# Check uninstall registry
$uninstallReg = Get-ItemProperty -Path "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" | Where-Object { $_.DisplayName -eq "Zero" }
Test-Condition `
    -Condition ($null -ne $uninstallReg) `
    -TestName "Uninstall registry entry" `
    -SuccessMessage "Uninstall info registered"

if ($Verbose -and $uninstallReg) {
    Write-Info "  DisplayName: $($uninstallReg.DisplayName)"
    Write-Info "  DisplayVersion: $($uninstallReg.DisplayVersion)"
    Write-Info "  Publisher: $($uninstallReg.Publisher)"
    Write-Info "  InstallLocation: $($uninstallReg.InstallLocation)"
}

# Check URL protocol handler
$protocolReg = Get-ItemProperty -Path "HKCR:\zero" -ErrorAction SilentlyContinue
Test-Condition `
    -Condition ($null -ne $protocolReg) `
    -TestName "URL protocol handler (zero://)" `
    -SuccessMessage "Protocol handler registered"

# Check firewall rule (requires admin)
Write-TestHeader "Firewall Tests"

if ($isAdmin) {
    $firewallRule = Get-NetFirewallRule -DisplayName "Zero Agent Server" -ErrorAction SilentlyContinue
    Test-Condition `
        -Condition ($null -ne $firewallRule) `
        -TestName "Firewall rule exists" `
        -SuccessMessage "Firewall rule 'Zero Agent Server' created"

    if ($Verbose -and $firewallRule) {
        Write-Info "  Direction: $($firewallRule.Direction)"
        Write-Info "  Action: $($firewallRule.Action)"
        Write-Info "  Enabled: $($firewallRule.Enabled)"
    }

    # Get firewall port filter
    $portFilter = Get-NetFirewallPortFilter -AssociatedNetFirewallRule $firewallRule -ErrorAction SilentlyContinue
    if ($portFilter) {
        Test-Condition `
            -Condition ($portFilter.LocalPort -contains "7331") `
            -TestName "Firewall port 7331" `
            -SuccessMessage "Port 7331 allowed in firewall"
    }
} else {
    Write-Warning "Skipping firewall tests (requires admin)"
}

# Check AppData directory
Write-TestHeader "AppData Tests"

$appDataDir = "$env:APPDATA\Zero"
Test-Condition `
    -Condition (Test-Path $appDataDir) `
    -TestName "AppData directory" `
    -SuccessMessage "AppData directory created: $appDataDir"

# Check config file
$configPath = "$appDataDir\config.json"
Start-Sleep -Seconds 2  # Give app time to create config

# Launch application
Write-TestHeader "Application Launch Tests"

Write-Info "Launching Zero..."
$appProcess = Start-Process -FilePath $exePath -PassThru

# Wait for app to start
Start-Sleep -Seconds 10

# Check process
$zeroProcess = Get-Process -Name "Zero" -ErrorAction SilentlyContinue
Test-Condition `
    -Condition ($null -ne $zeroProcess) `
    -TestName "Process running" `
    -SuccessMessage "Zero process running (PID: $($zeroProcess.Id))"

# Wait for config to be created
Start-Sleep -Seconds 3

# Check config file after launch
Test-Condition `
    -Condition (Test-Path $configPath) `
    -TestName "Config file created" `
    -SuccessMessage "config.json created on first run"

if ((Test-Path $configPath) -and $Verbose) {
    $config = Get-Content $configPath | ConvertFrom-Json
    Write-Info "  Config: port=$($config.port), autoDiscoverModels=$($config.autoDiscoverModels)"
}

# Check port listening
Start-Sleep -Seconds 3
$portConnection = Get-NetTCPConnection -LocalPort 7331 -ErrorAction SilentlyContinue
Test-Condition `
    -Condition ($null -ne $portConnection) `
    -TestName "Server listening on port 7331" `
    -SuccessMessage "Server running on http://localhost:7331"

# Test HTTP endpoint
Write-TestHeader "HTTP Endpoint Tests"

try {
    $response = Invoke-WebRequest -Uri "http://localhost:7331" -Method GET -TimeoutSec 5 -ErrorAction Stop
    Test-Condition `
        -Condition ($response.StatusCode -eq 200) `
        -TestName "HTTP endpoint responds" `
        -SuccessMessage "Server responding (HTTP $($response.StatusCode))"
} catch {
    Test-Condition `
        -Condition $false `
        -TestName "HTTP endpoint responds" `
        -FailureMessage "Server not responding: $($_.Exception.Message)"
}

# Stop application
Write-TestHeader "Cleanup"

if ($zeroProcess) {
    Write-Info "Stopping Zero process..."
    Stop-Process -Name "Zero" -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}

# Verify process stopped
$processStill = Get-Process -Name "Zero" -ErrorAction SilentlyContinue
Test-Condition `
    -Condition ($null -eq $processStill) `
    -TestName "Process stopped" `
    -SuccessMessage "Zero process stopped cleanly"

# Uninstall
if (-not $SkipUninstall) {
    Write-TestHeader "Uninstallation"

    Write-Info "Running uninstaller..."
    $uninstallProcess = Start-Process -FilePath $uninstallPath -ArgumentList "/S" -PassThru -Wait

    Test-Condition `
        -Condition ($uninstallProcess.ExitCode -eq 0) `
        -TestName "Uninstaller exit code" `
        -SuccessMessage "Uninstaller completed successfully"

    # Wait for uninstall
    Start-Sleep -Seconds 5

    # Verify removal
    Test-Condition `
        -Condition (-not (Test-Path $exePath)) `
        -TestName "Executable removed" `
        -SuccessMessage "Zero.exe removed"

    Test-Condition `
        -Condition (-not (Test-Path $desktopShortcut)) `
        -TestName "Desktop shortcut removed" `
        -SuccessMessage "Desktop shortcut removed"

    # Check firewall rule removed (requires admin)
    if ($isAdmin) {
        $firewallAfter = Get-NetFirewallRule -DisplayName "Zero Agent Server" -ErrorAction SilentlyContinue
        Test-Condition `
            -Condition ($null -eq $firewallAfter) `
            -TestName "Firewall rule removed" `
            -SuccessMessage "Firewall rule removed"
    }

    # Note: AppData is optionally removed by user choice
    if (Test-Path $appDataDir) {
        Write-Warning "AppData directory still exists (user chose to keep data)"
    }
} else {
    Write-Info "Skipping uninstall (--SkipUninstall flag set)"
}

# Summary
Write-TestHeader "Test Summary"

$totalTests = $script:PassCount + $script:FailCount
$passRate = if ($totalTests -gt 0) { [math]::Round(($script:PassCount / $totalTests) * 100, 1) } else { 0 }

Write-Host "Total Tests: $totalTests" -ForegroundColor White
Write-Host "Passed: $($script:PassCount)" -ForegroundColor Green
Write-Host "Failed: $($script:FailCount)" -ForegroundColor Red
Write-Host "Pass Rate: $passRate%" -ForegroundColor $(if ($passRate -eq 100) { "Green" } elseif ($passRate -ge 80) { "Yellow" } else { "Red" })

if ($script:FailCount -eq 0) {
    Write-Host "`nALL TESTS PASSED!" -ForegroundColor Green
    exit 0
} else {
    Write-Host "`nSOME TESTS FAILED" -ForegroundColor Red
    exit 1
}
