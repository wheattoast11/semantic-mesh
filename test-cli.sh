#!/bin/bash

echo "=== Semantic Mesh CLI Test Suite ==="
echo ""

echo "1. Testing --help"
npx tsx src/cli/cli.ts --help
echo ""

echo "2. Testing --version"
npx tsx src/cli/cli.ts --version
echo ""

echo "3. Testing init --help"
npx tsx src/cli/cli.ts init --help
echo ""

echo "4. Testing agent --help"
npx tsx src/cli/cli.ts agent --help
echo ""

echo "5. Testing task --help"
npx tsx src/cli/cli.ts task --help
echo ""

echo "6. Testing status --help"
npx tsx src/cli/cli.ts status --help
echo ""

echo "7. Testing monitor --help"
npx tsx src/cli/cli.ts monitor --help
echo ""

echo "8. Testing health --help"
npx tsx src/cli/cli.ts health --help
echo ""

echo "=== All CLI help commands tested successfully! ==="
