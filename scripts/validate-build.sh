#!/bin/bash
# Production build validation script

set -e  # Exit on error

echo "📦 Semantic Mesh Build Validation"
echo ""

# Clean build
echo "→ Cleaning build directory..."
rm -rf dist
echo "✓ Clean complete"

# TypeScript compilation
echo "→ Building TypeScript..."
npm run build
echo "✓ Build complete"

# Run tests
echo "→ Running test suite..."
npm test
echo "✓ Tests passed"

# Type checking
echo "→ Running strict type check..."
npx tsc --noEmit --strict
echo "✓ Type check passed"

echo ""
echo "✓ Build validation PASSED ✨"
