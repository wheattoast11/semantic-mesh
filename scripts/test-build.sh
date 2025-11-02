#!/bin/bash

#
# Test Build Script for Zero Agent macOS Installer
#
# Validates the build configuration and first-run experience
# without performing a full electron-builder build
#

set -euo pipefail

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}=== Zero Agent - Build Validation ===${NC}"
echo ""

# Get project root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

ERRORS=0
WARNINGS=0

# Test 1: Check electron-builder.json
echo -e "${YELLOW}[1/10] Checking electron-builder.json...${NC}"
if [[ -f "electron-builder.json" ]]; then
  if node -e "JSON.parse(require('fs').readFileSync('electron-builder.json', 'utf8'))" 2>/dev/null; then
    echo -e "${GREEN}  ✓ electron-builder.json is valid JSON${NC}"

    # Check for required fields
    if grep -q '"appId".*"com.terminals.zero"' electron-builder.json; then
      echo -e "${GREEN}  ✓ appId configured${NC}"
    else
      echo -e "${RED}  ✗ appId not found${NC}"
      ((ERRORS++))
    fi

    if grep -q '"productName".*"Zero"' electron-builder.json; then
      echo -e "${GREEN}  ✓ productName configured${NC}"
    else
      echo -e "${RED}  ✗ productName not found${NC}"
      ((ERRORS++))
    fi
  else
    echo -e "${RED}  ✗ electron-builder.json is invalid JSON${NC}"
    ((ERRORS++))
  fi
else
  echo -e "${RED}  ✗ electron-builder.json not found${NC}"
  ((ERRORS++))
fi
echo ""

# Test 2: Check entitlements
echo -e "${YELLOW}[2/10] Checking entitlements file...${NC}"
if [[ -f "build/entitlements.mac.plist" ]]; then
  echo -e "${GREEN}  ✓ build/entitlements.mac.plist exists${NC}"

  if grep -q "com.apple.security.cs.allow-jit" build/entitlements.mac.plist; then
    echo -e "${GREEN}  ✓ JIT entitlement present${NC}"
  else
    echo -e "${YELLOW}  ⚠ JIT entitlement missing${NC}"
    ((WARNINGS++))
  fi

  if grep -q "com.apple.security.network.client" build/entitlements.mac.plist; then
    echo -e "${GREEN}  ✓ Network client entitlement present${NC}"
  else
    echo -e "${RED}  ✗ Network client entitlement missing${NC}"
    ((ERRORS++))
  fi
else
  echo -e "${RED}  ✗ build/entitlements.mac.plist not found${NC}"
  ((ERRORS++))
fi
echo ""

# Test 3: Check DMG background
echo -e "${YELLOW}[3/10] Checking DMG background image...${NC}"
if [[ -f "build/dmg-background.png" ]]; then
  echo -e "${GREEN}  ✓ build/dmg-background.png exists${NC}"
else
  echo -e "${YELLOW}  ⚠ build/dmg-background.png not found (will use default)${NC}"
  ((WARNINGS++))
fi
echo ""

# Test 4: Check icons
echo -e "${YELLOW}[4/10] Checking icons...${NC}"
if [[ -f "electron/icons/icon.png" ]]; then
  echo -e "${GREEN}  ✓ electron/icons/icon.png exists${NC}"
else
  echo -e "${RED}  ✗ electron/icons/icon.png not found${NC}"
  ((ERRORS++))
fi

if [[ -f "electron/icons/icon.ico" ]]; then
  echo -e "${GREEN}  ✓ electron/icons/icon.ico exists (Windows)${NC}"
else
  echo -e "${YELLOW}  ⚠ electron/icons/icon.ico not found (Windows builds will fail)${NC}"
  ((WARNINGS++))
fi
echo ""

# Test 5: Check first-run module source
echo -e "${YELLOW}[5/10] Checking first-run module...${NC}"
if [[ -f "src/electron/first-run.ts" ]]; then
  echo -e "${GREEN}  ✓ src/electron/first-run.ts exists${NC}"

  # Check for required exports
  if grep -q "export class FirstRunManager" src/electron/first-run.ts; then
    echo -e "${GREEN}  ✓ FirstRunManager class exported${NC}"
  else
    echo -e "${RED}  ✗ FirstRunManager class not exported${NC}"
    ((ERRORS++))
  fi
else
  echo -e "${RED}  ✗ src/electron/first-run.ts not found${NC}"
  ((ERRORS++))
fi
echo ""

# Test 6: Check first-run module compiled
echo -e "${YELLOW}[6/10] Checking compiled first-run module...${NC}"
if [[ -f "dist/electron/first-run.js" ]]; then
  echo -e "${GREEN}  ✓ dist/electron/first-run.js compiled${NC}"
else
  echo -e "${YELLOW}  ⚠ dist/electron/first-run.js not found (run 'npm run build')${NC}"
  ((WARNINGS++))
fi
echo ""

# Test 7: Check electron main.js
echo -e "${YELLOW}[7/10] Checking electron main.js...${NC}"
if [[ -f "electron/main.js" ]]; then
  echo -e "${GREEN}  ✓ electron/main.js exists${NC}"

  if grep -q "FirstRunManager" electron/main.js; then
    echo -e "${GREEN}  ✓ FirstRunManager integrated${NC}"
  else
    echo -e "${YELLOW}  ⚠ FirstRunManager not found in main.js${NC}"
    ((WARNINGS++))
  fi

  if grep -q "loadFirstRunManager" electron/main.js; then
    echo -e "${GREEN}  ✓ First-run loader present${NC}"
  else
    echo -e "${YELLOW}  ⚠ First-run loader not found${NC}"
    ((WARNINGS++))
  fi
else
  echo -e "${RED}  ✗ electron/main.js not found${NC}"
  ((ERRORS++))
fi
echo ""

# Test 8: Check build scripts
echo -e "${YELLOW}[8/10] Checking build scripts...${NC}"
if [[ -f "scripts/build-macos-dmg.sh" ]]; then
  if [[ -x "scripts/build-macos-dmg.sh" ]]; then
    echo -e "${GREEN}  ✓ scripts/build-macos-dmg.sh is executable${NC}"
  else
    echo -e "${RED}  ✗ scripts/build-macos-dmg.sh is not executable${NC}"
    echo -e "${YELLOW}    Run: chmod +x scripts/build-macos-dmg.sh${NC}"
    ((ERRORS++))
  fi
else
  echo -e "${RED}  ✗ scripts/build-macos-dmg.sh not found${NC}"
  ((ERRORS++))
fi

if [[ -f "scripts/notarize.js" ]]; then
  echo -e "${GREEN}  ✓ scripts/notarize.js exists${NC}"
else
  echo -e "${RED}  ✗ scripts/notarize.js not found${NC}"
  ((ERRORS++))
fi
echo ""

# Test 9: Check package.json scripts
echo -e "${YELLOW}[9/10] Checking package.json scripts...${NC}"
if grep -q '"build:mac"' package.json; then
  echo -e "${GREEN}  ✓ build:mac script configured${NC}"
else
  echo -e "${RED}  ✗ build:mac script not found${NC}"
  ((ERRORS++))
fi

if grep -q '"build:mac:arm64"' package.json; then
  echo -e "${GREEN}  ✓ build:mac:arm64 script configured${NC}"
else
  echo -e "${YELLOW}  ⚠ build:mac:arm64 script not found${NC}"
  ((WARNINGS++))
fi

if grep -q '"build:mac:x64"' package.json; then
  echo -e "${GREEN}  ✓ build:mac:x64 script configured${NC}"
else
  echo -e "${YELLOW}  ⚠ build:mac:x64 script not found${NC}"
  ((WARNINGS++))
fi
echo ""

# Test 10: Check dependencies
echo -e "${YELLOW}[10/10] Checking dependencies...${NC}"
if [[ -f "node_modules/electron/package.json" ]]; then
  echo -e "${GREEN}  ✓ electron installed${NC}"
else
  echo -e "${RED}  ✗ electron not installed (run 'npm install')${NC}"
  ((ERRORS++))
fi

if [[ -f "node_modules/electron-builder/package.json" ]]; then
  echo -e "${GREEN}  ✓ electron-builder installed${NC}"
else
  echo -e "${RED}  ✗ electron-builder not installed (run 'npm install')${NC}"
  ((ERRORS++))
fi

if [[ -d "node_modules/@electron/notarize" ]]; then
  echo -e "${GREEN}  ✓ @electron/notarize installed${NC}"
else
  echo -e "${YELLOW}  ⚠ @electron/notarize not installed (notarization will fail)${NC}"
  ((WARNINGS++))
fi
echo ""

# Summary
echo -e "${BLUE}=== Validation Summary ===${NC}"
echo ""

if [[ $ERRORS -eq 0 && $WARNINGS -eq 0 ]]; then
  echo -e "${GREEN}✓ All checks passed!${NC}"
  echo ""
  echo -e "${BLUE}Ready to build:${NC}"
  echo -e "  ${YELLOW}npm run build:mac${NC}              # Current architecture"
  echo -e "  ${YELLOW}npm run build:mac:arm64${NC}        # Apple Silicon"
  echo -e "  ${YELLOW}npm run build:mac:x64${NC}          # Intel Mac"
  echo -e "  ${YELLOW}npm run build:mac:universal${NC}    # Universal binary"
  echo ""
  exit 0
elif [[ $ERRORS -eq 0 ]]; then
  echo -e "${YELLOW}⚠ Validation passed with $WARNINGS warning(s)${NC}"
  echo ""
  echo -e "${BLUE}Build should work, but consider addressing warnings.${NC}"
  exit 0
else
  echo -e "${RED}✗ Validation failed with $ERRORS error(s) and $WARNINGS warning(s)${NC}"
  echo ""
  echo -e "${RED}Fix errors before building.${NC}"
  exit 1
fi
