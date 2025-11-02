#!/bin/bash

#
# macOS .dmg Build Script for Zero Agent
#
# Builds production-ready .dmg installers for both arm64 and x64 architectures
# Supports optional notarization with Apple credentials
#
# Usage:
#   ./scripts/build-macos-dmg.sh [OPTIONS]
#
# Options:
#   --arch ARCH       Build for specific architecture (arm64, x64, or universal)
#   --no-notarize     Skip notarization (default: notarize if credentials available)
#   --skip-build      Skip TypeScript/UI build (use existing dist/)
#   --clean           Clean dist directories before building
#   --help            Show this help message
#
# Environment Variables:
#   APPLE_ID          Apple ID for notarization
#   APPLE_PASSWORD    App-specific password for notarization
#   APPLE_TEAM_ID     Apple Developer Team ID
#

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Default options
ARCH=""
NOTARIZE=true
SKIP_BUILD=false
CLEAN=false

# Parse arguments
while [[ $# -gt 0 ]]; do
  case $1 in
    --arch)
      ARCH="$2"
      shift 2
      ;;
    --no-notarize)
      NOTARIZE=false
      shift
      ;;
    --skip-build)
      SKIP_BUILD=true
      shift
      ;;
    --clean)
      CLEAN=true
      shift
      ;;
    --help)
      head -n 25 "$0" | tail -n 23
      exit 0
      ;;
    *)
      echo -e "${RED}Unknown option: $1${NC}"
      exit 1
      ;;
  esac
done

# Detect architecture if not specified
if [[ -z "$ARCH" ]]; then
  DETECTED_ARCH=$(uname -m)
  if [[ "$DETECTED_ARCH" == "arm64" ]]; then
    ARCH="arm64"
  else
    ARCH="x64"
  fi
  echo -e "${BLUE}Detected architecture: $ARCH${NC}"
fi

# Validate architecture
if [[ ! "$ARCH" =~ ^(arm64|x64|universal)$ ]]; then
  echo -e "${RED}Invalid architecture: $ARCH${NC}"
  echo "Supported: arm64, x64, universal"
  exit 1
fi

# Get project root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

echo -e "${GREEN}=== Zero Agent - macOS DMG Build ===${NC}"
echo -e "${BLUE}Architecture: $ARCH${NC}"
echo -e "${BLUE}Notarization: $NOTARIZE${NC}"
echo ""

# Clean if requested
if [[ "$CLEAN" == true ]]; then
  echo -e "${YELLOW}Cleaning build directories...${NC}"
  rm -rf dist dist-electron
  echo -e "${GREEN}Clean complete${NC}"
fi

# Build TypeScript and UI
if [[ "$SKIP_BUILD" == false ]]; then
  echo -e "${YELLOW}Building TypeScript...${NC}"
  npm run build

  if [[ -d "ui" ]]; then
    echo -e "${YELLOW}Building UI...${NC}"
    cd ui
    npm run build
    cd "$PROJECT_ROOT"
  fi

  echo -e "${GREEN}TypeScript and UI build complete${NC}"
else
  echo -e "${YELLOW}Skipping TypeScript/UI build${NC}"
fi

# Generate icons if needed
if [[ ! -f "electron/icons/icon.png" ]]; then
  echo -e "${YELLOW}Generating icons...${NC}"
  npm run electron:icons || echo -e "${YELLOW}Warning: Icon generation failed, using existing icons${NC}"
fi

# Check for notarization credentials
CAN_NOTARIZE=false
if [[ "$NOTARIZE" == true ]]; then
  if [[ -n "${APPLE_ID:-}" && -n "${APPLE_PASSWORD:-}" && -n "${APPLE_TEAM_ID:-}" ]]; then
    CAN_NOTARIZE=true
    echo -e "${GREEN}Notarization credentials found${NC}"
  else
    echo -e "${YELLOW}Warning: Notarization credentials not found${NC}"
    echo -e "${YELLOW}Set APPLE_ID, APPLE_PASSWORD, and APPLE_TEAM_ID to enable notarization${NC}"
    CAN_NOTARIZE=false
  fi
fi

# Set architecture flags for electron-builder
ARCH_FLAGS=""
if [[ "$ARCH" == "arm64" ]]; then
  ARCH_FLAGS="--arm64"
elif [[ "$ARCH" == "x64" ]]; then
  ARCH_FLAGS="--x64"
elif [[ "$ARCH" == "universal" ]]; then
  ARCH_FLAGS="--universal"
fi

# Build .dmg
echo -e "${YELLOW}Building .dmg for $ARCH...${NC}"

if [[ "$CAN_NOTARIZE" == true ]]; then
  export CSC_IDENTITY_AUTO_DISCOVERY=true
  npx electron-builder --mac $ARCH_FLAGS --publish never
else
  # Skip code signing and notarization
  export CSC_IDENTITY_AUTO_DISCOVERY=false
  npx electron-builder --mac $ARCH_FLAGS --publish never
fi

# Check build result
if [[ -d "dist-electron" ]]; then
  echo ""
  echo -e "${GREEN}=== Build Complete ===${NC}"
  echo ""
  echo -e "${BLUE}Output files:${NC}"
  ls -lh dist-electron/*.dmg 2>/dev/null || echo -e "${YELLOW}No .dmg files found${NC}"

  # Get package version
  VERSION=$(node -p "require('./package.json').version")

  echo ""
  echo -e "${GREEN}Build artifacts:${NC}"
  if [[ "$ARCH" == "universal" ]]; then
    echo -e "  ${BLUE}dist-electron/Zero-${VERSION}-universal.dmg${NC}"
  else
    echo -e "  ${BLUE}dist-electron/Zero-${VERSION}-${ARCH}.dmg${NC}"
  fi

  if [[ "$CAN_NOTARIZE" == true ]]; then
    echo ""
    echo -e "${GREEN}Notarization complete${NC}"
  else
    echo ""
    echo -e "${YELLOW}Note: .dmg is NOT notarized${NC}"
    echo -e "${YELLOW}Users will need to bypass Gatekeeper to install${NC}"
    echo -e "${YELLOW}Right-click > Open, or: xattr -d com.apple.quarantine Zero.dmg${NC}"
  fi

  echo ""
  echo -e "${GREEN}Success!${NC}"
  exit 0
else
  echo -e "${RED}Build failed - dist-electron directory not found${NC}"
  exit 1
fi
