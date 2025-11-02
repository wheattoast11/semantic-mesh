#!/bin/bash
# HNSW Upgrade Verification Script
# Verifies that all HNSW components are correctly installed

set -e

echo "========================================="
echo "HNSW Upgrade Verification"
echo "========================================="
echo ""

# Check schema.sql
echo "1. Checking schema.sql..."
if grep -q "USING hnsw" src/db/schema.sql; then
  echo "   ✓ HNSW indexes present in schema"
else
  echo "   ✗ HNSW indexes missing from schema"
  exit 1
fi

if grep -q "SET hnsw.iterative_scan" src/db/schema.sql; then
  echo "   ✓ HNSW configuration present"
else
  echo "   ✗ HNSW configuration missing"
  exit 1
fi

if grep -q "m = 16" src/db/schema.sql; then
  echo "   ✓ HNSW parameters configured"
else
  echo "   ✗ HNSW parameters missing"
  exit 1
fi

# Check migration script
echo ""
echo "2. Checking migration script..."
if [ -f "src/db/migrations/001-hnsw-upgrade.sql" ]; then
  echo "   ✓ Migration script exists"
else
  echo "   ✗ Migration script missing"
  exit 1
fi

# Check types
echo ""
echo "3. Checking TypeScript types..."
if grep -q "interface HNSWConfig" src/core/types.ts; then
  echo "   ✓ HNSWConfig interface present"
else
  echo "   ✗ HNSWConfig interface missing"
  exit 1
fi

if grep -q "hnsw?: HNSWConfig" src/core/types.ts; then
  echo "   ✓ MeshConfig includes HNSW"
else
  echo "   ✗ MeshConfig missing HNSW"
  exit 1
fi

if grep -q "interface IndexStats" src/core/types.ts; then
  echo "   ✓ IndexStats interface present"
else
  echo "   ✗ IndexStats interface missing"
  exit 1
fi

# Check mesh.ts
echo ""
echo "4. Checking Mesh configuration..."
if grep -q "SET hnsw.ef_search" src/core/mesh.ts; then
  echo "   ✓ HNSW runtime configuration applied"
else
  echo "   ✗ HNSW runtime configuration missing"
  exit 1
fi

if grep -q "efSearch" src/core/mesh.ts; then
  echo "   ✓ HNSW config parsing present"
else
  echo "   ✗ HNSW config parsing missing"
  exit 1
fi

# Check observer.ts
echo ""
echo "5. Checking MeshObserver monitoring..."
if grep -q "getIndexStats" src/core/observer.ts; then
  echo "   ✓ getIndexStats method present"
else
  echo "   ✗ getIndexStats method missing"
  exit 1
fi

if grep -q "getIndexHealth" src/core/observer.ts; then
  echo "   ✓ getIndexHealth method present"
else
  echo "   ✗ getIndexHealth method missing"
  exit 1
fi

if grep -q "explainVectorQuery" src/core/observer.ts; then
  echo "   ✓ explainVectorQuery method present"
else
  echo "   ✗ explainVectorQuery method missing"
  exit 1
fi

# Check benchmark
echo ""
echo "6. Checking benchmark script..."
if [ -f "examples/benchmark-hnsw.ts" ]; then
  echo "   ✓ Benchmark script exists"
else
  echo "   ✗ Benchmark script missing"
  exit 1
fi

# Check documentation
echo ""
echo "7. Checking documentation..."
if [ -f "HNSW_UPGRADE.md" ]; then
  echo "   ✓ HNSW_UPGRADE.md exists"
else
  echo "   ✗ HNSW_UPGRADE.md missing"
  exit 1
fi

if [ -f "PGVECTOR_REQUIREMENTS.md" ]; then
  echo "   ✓ PGVECTOR_REQUIREMENTS.md exists"
else
  echo "   ✗ PGVECTOR_REQUIREMENTS.md missing"
  exit 1
fi

if grep -q "HNSW" CLAUDE.md; then
  echo "   ✓ CLAUDE.md updated with HNSW info"
else
  echo "   ✗ CLAUDE.md missing HNSW documentation"
  exit 1
fi

# Check for IVFFlat removal
echo ""
echo "8. Checking for IVFFlat removal..."
if grep -q "ivfflat" src/db/schema.sql; then
  echo "   ✗ IVFFlat indexes still present in schema!"
  exit 1
else
  echo "   ✓ IVFFlat indexes removed from schema"
fi

# Summary
echo ""
echo "========================================="
echo "✓ All HNSW components verified!"
echo "========================================="
echo ""
echo "Next steps:"
echo "1. Run: npm run build"
echo "2. Test: node examples/benchmark-hnsw.js"
echo "3. Review: HNSW_UPGRADE.md for migration guide"
echo ""
