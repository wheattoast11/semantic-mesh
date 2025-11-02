#!/bin/bash
set -e

# Test script for Linux AppImage build configuration
# Validates electron-builder config, desktop files, and scripts

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

TESTS_PASSED=0
TESTS_FAILED=0

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[PASS]${NC} $1"
    ((TESTS_PASSED++))
}

log_error() {
    echo -e "${RED}[FAIL]${NC} $1"
    ((TESTS_FAILED++))
}

log_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

echo "========================================="
echo "Linux AppImage Build Configuration Test"
echo "========================================="
echo ""

# Test 1: Check electron-builder.json exists
log_info "Checking electron-builder.json..."
if [ -f "electron-builder.json" ]; then
    log_success "electron-builder.json exists"
else
    log_error "electron-builder.json not found"
fi

# Test 2: Validate JSON syntax
log_info "Validating JSON syntax..."
if node -e "JSON.parse(require('fs').readFileSync('electron-builder.json', 'utf8'))" 2>/dev/null; then
    log_success "electron-builder.json is valid JSON"
else
    log_error "electron-builder.json has invalid JSON syntax"
fi

# Test 3: Check Linux configuration
log_info "Checking Linux configuration..."
LINUX_CONFIG=$(node -e "const config = JSON.parse(require('fs').readFileSync('electron-builder.json', 'utf8')); console.log(JSON.stringify(config.linux || {}))")

if [ "$LINUX_CONFIG" != "{}" ]; then
    log_success "Linux configuration present in electron-builder.json"
else
    log_error "Linux configuration missing from electron-builder.json"
fi

# Test 4: Check AppImage target
log_info "Checking AppImage target..."
HAS_APPIMAGE=$(node -e "
const config = JSON.parse(require('fs').readFileSync('electron-builder.json', 'utf8'));
const targets = config.linux?.target || [];
const hasAppImage = targets.some(t =>
  (typeof t === 'string' && t === 'AppImage') ||
  (typeof t === 'object' && t.target === 'AppImage')
);
console.log(hasAppImage);
")

if [ "$HAS_APPIMAGE" = "true" ]; then
    log_success "AppImage target configured"
else
    log_error "AppImage target not configured"
fi

# Test 5: Check desktop file
log_info "Checking desktop file..."
if [ -f "build/Zero.desktop" ]; then
    log_success "Desktop file exists"

    # Validate desktop file format
    if grep -q "^\[Desktop Entry\]" build/Zero.desktop; then
        log_success "Desktop file has valid format"
    else
        log_error "Desktop file missing [Desktop Entry] section"
    fi

    # Check required fields
    for field in "Name" "Exec" "Type" "Icon"; do
        if grep -q "^$field=" build/Zero.desktop; then
            log_success "Desktop file has $field field"
        else
            log_error "Desktop file missing $field field"
        fi
    done
else
    log_error "Desktop file not found at build/Zero.desktop"
fi

# Test 6: Check build script
log_info "Checking build script..."
if [ -f "scripts/build-linux-appimage.sh" ]; then
    log_success "Build script exists"

    if [ -x "scripts/build-linux-appimage.sh" ]; then
        log_success "Build script is executable"
    else
        log_error "Build script is not executable (run: chmod +x scripts/build-linux-appimage.sh)"
    fi
else
    log_error "Build script not found at scripts/build-linux-appimage.sh"
fi

# Test 7: Check setup script
log_info "Checking setup script..."
if [ -f "scripts/linux-setup.sh" ]; then
    log_success "Setup script exists"

    if [ -x "scripts/linux-setup.sh" ]; then
        log_success "Setup script is executable"
    else
        log_error "Setup script is not executable (run: chmod +x scripts/linux-setup.sh)"
    fi
else
    log_error "Setup script not found at scripts/linux-setup.sh"
fi

# Test 8: Check install script
log_info "Checking install script..."
if [ -f "scripts/install.sh" ]; then
    log_success "Install script exists"

    if [ -x "scripts/install.sh" ]; then
        log_success "Install script is executable"
    else
        log_error "Install script is not executable (run: chmod +x scripts/install.sh)"
    fi
else
    log_error "Install script not found at scripts/install.sh"
fi

# Test 9: Check auto-updater
log_info "Checking auto-updater..."
if [ -f "electron/auto-updater.js" ]; then
    log_success "Auto-updater module exists"
else
    log_error "Auto-updater module not found at electron/auto-updater.js"
fi

# Test 10: Check main.js integration
log_info "Checking main.js integration..."
if grep -q "getAutoUpdater" electron/main.js; then
    log_success "main.js imports auto-updater"
else
    log_warning "main.js may not import auto-updater"
fi

# Test 11: Check package.json scripts
log_info "Checking package.json scripts..."
HAS_LINUX_SCRIPT=$(node -e "
const pkg = JSON.parse(require('fs').readFileSync('package.json', 'utf8'));
console.log(pkg.scripts['build:linux'] !== undefined);
")

if [ "$HAS_LINUX_SCRIPT" = "true" ]; then
    log_success "package.json has build:linux script"
else
    log_error "package.json missing build:linux script"
fi

# Test 12: Check electron-updater dependency
log_info "Checking electron-updater dependency..."
HAS_UPDATER=$(node -e "
const pkg = JSON.parse(require('fs').readFileSync('package.json', 'utf8'));
const hasUpdater =
  pkg.dependencies?.['electron-updater'] ||
  pkg.devDependencies?.['electron-updater'];
console.log(hasUpdater !== undefined);
")

if [ "$HAS_UPDATER" = "true" ]; then
    log_success "electron-updater is in dependencies"
else
    log_error "electron-updater not found in dependencies"
fi

# Test 13: Check icons directory
log_info "Checking icons..."
if [ -d "electron/icons" ]; then
    log_success "Icons directory exists"

    ICON_COUNT=$(find electron/icons -name "*.png" | wc -l)
    if [ "$ICON_COUNT" -gt 0 ]; then
        log_success "Found $ICON_COUNT PNG icons"
    else
        log_error "No PNG icons found in electron/icons"
    fi
else
    log_error "Icons directory not found at electron/icons"
fi

# Test 14: Check publish configuration
log_info "Checking publish configuration..."
HAS_PUBLISH=$(node -e "
const config = JSON.parse(require('fs').readFileSync('electron-builder.json', 'utf8'));
console.log(config.publish !== undefined);
")

if [ "$HAS_PUBLISH" = "true" ]; then
    log_success "Publish configuration present"
else
    log_warning "No publish configuration (auto-update won't work without GitHub releases)"
fi

# Test 15: Validate script syntax
log_info "Validating bash script syntax..."
for script in "scripts/build-linux-appimage.sh" "scripts/linux-setup.sh" "scripts/install.sh"; do
    if [ -f "$script" ]; then
        if bash -n "$script" 2>/dev/null; then
            log_success "$script has valid bash syntax"
        else
            log_error "$script has syntax errors"
        fi
    fi
done

# Summary
echo ""
echo "========================================="
echo "Test Summary"
echo "========================================="
echo -e "${GREEN}Passed: $TESTS_PASSED${NC}"
echo -e "${RED}Failed: $TESTS_FAILED${NC}"
echo ""

if [ $TESTS_FAILED -eq 0 ]; then
    echo -e "${GREEN}✓ All tests passed!${NC}"
    echo ""
    log_info "Ready to build Linux AppImage:"
    echo "  npm run build:linux"
    echo ""
    exit 0
else
    echo -e "${RED}✗ Some tests failed${NC}"
    echo ""
    log_info "Fix the errors above and run again"
    echo ""
    exit 1
fi
