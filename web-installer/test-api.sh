#!/bin/bash
# API testing script for web installer

set -e

BASE_URL="${1:-http://localhost:3000}"

echo "🧪 Testing Zero Web Installer API"
echo "Base URL: $BASE_URL"
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Test counter
TESTS_PASSED=0
TESTS_FAILED=0

# Helper function for tests
test_endpoint() {
    local name="$1"
    local url="$2"
    local expected_code="${3:-200}"

    echo -n "Testing $name... "

    response=$(curl -s -o /dev/null -w "%{http_code}" "$url")

    if [ "$response" = "$expected_code" ]; then
        echo -e "${GREEN}✓ PASS${NC} (HTTP $response)"
        TESTS_PASSED=$((TESTS_PASSED + 1))
    else
        echo -e "${RED}✗ FAIL${NC} (Expected HTTP $expected_code, got $response)"
        TESTS_FAILED=$((TESTS_FAILED + 1))
    fi
}

test_json_endpoint() {
    local name="$1"
    local url="$2"
    local field="$3"

    echo -n "Testing $name... "

    response=$(curl -s "$url")

    if echo "$response" | jq -e ".$field" > /dev/null 2>&1; then
        value=$(echo "$response" | jq -r ".$field")
        echo -e "${GREEN}✓ PASS${NC} ($field: $value)"
        TESTS_PASSED=$((TESTS_PASSED + 1))
    else
        echo -e "${RED}✗ FAIL${NC} (Field $field not found)"
        echo "Response: $response"
        TESTS_FAILED=$((TESTS_FAILED + 1))
    fi
}

# Test 1: Health check
test_endpoint "Health check" "$BASE_URL/health" 200

# Test 2: Main install page
test_endpoint "Install page" "$BASE_URL/install" 200

# Test 3: Stats API
test_json_endpoint "Stats API - total downloads" "$BASE_URL/api/stats" "totalDownloads"
test_json_endpoint "Stats API - active users" "$BASE_URL/api/stats" "activeUsers24h"
test_json_endpoint "Stats API - latest version" "$BASE_URL/api/stats" "latestVersion"
test_json_endpoint "Stats API - uptime" "$BASE_URL/api/stats" "uptimeSeconds"

# Test 4: Install scripts
test_endpoint "Shell install script" "$BASE_URL/install.sh" 200
test_endpoint "PowerShell install script" "$BASE_URL/install.ps1" 200

# Test 5: Download endpoints
echo ""
echo "Testing download redirects (should redirect to GitHub)..."
test_endpoint "Download macOS ARM64" "$BASE_URL/download?platform=macos-arm64" 302
test_endpoint "Download macOS x64" "$BASE_URL/download?platform=macos-x64" 302
test_endpoint "Download Windows x64" "$BASE_URL/download?platform=windows-x64" 302
test_endpoint "Download Linux x64" "$BASE_URL/download?platform=linux-x64" 302

# Test 6: Static files
echo ""
echo "Testing static files..."
test_endpoint "detect.js" "$BASE_URL/detect.js" 200
test_endpoint "terminal-animation.js" "$BASE_URL/terminal-animation.js" 200
test_endpoint "app.js" "$BASE_URL/app.js" 200

# Test 7: Track download (POST)
echo ""
echo -n "Testing download tracking... "
response=$(curl -s -X POST -H "Content-Type: application/json" \
    -d '{"platform":"test-platform","userAgent":"test-agent","timestamp":"2025-11-01T12:00:00Z"}' \
    "$BASE_URL/api/track-download")

if echo "$response" | jq -e '.success' > /dev/null 2>&1; then
    echo -e "${GREEN}✓ PASS${NC}"
    TESTS_PASSED=$((TESTS_PASSED + 1))
else
    echo -e "${RED}✗ FAIL${NC}"
    echo "Response: $response"
    TESTS_FAILED=$((TESTS_FAILED + 1))
fi

# Test 8: Heartbeat (POST)
echo -n "Testing heartbeat... "
response=$(curl -s -X POST -H "Content-Type: application/json" \
    -d '{"userId":"test-user-123","platform":"test-platform","version":"v1.0.0"}' \
    "$BASE_URL/api/heartbeat")

if echo "$response" | jq -e '.success' > /dev/null 2>&1; then
    echo -e "${GREEN}✓ PASS${NC}"
    TESTS_PASSED=$((TESTS_PASSED + 1))
else
    echo -e "${RED}✗ FAIL${NC}"
    echo "Response: $response"
    TESTS_FAILED=$((TESTS_FAILED + 1))
fi

# Test 9: Invalid platform
echo -n "Testing invalid platform... "
response=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/download?platform=invalid")
if [ "$response" = "404" ] || [ "$response" = "302" ]; then
    echo -e "${GREEN}✓ PASS${NC} (HTTP $response)"
    TESTS_PASSED=$((TESTS_PASSED + 1))
else
    echo -e "${YELLOW}⚠ WARN${NC} (Expected 404 or 302, got $response)"
    TESTS_FAILED=$((TESTS_FAILED + 1))
fi

# Summary
echo ""
echo "======================================"
echo "Test Summary"
echo "======================================"
echo -e "Passed: ${GREEN}$TESTS_PASSED${NC}"
echo -e "Failed: ${RED}$TESTS_FAILED${NC}"
echo "Total:  $((TESTS_PASSED + TESTS_FAILED))"
echo "======================================"

if [ $TESTS_FAILED -eq 0 ]; then
    echo -e "${GREEN}✓ All tests passed!${NC}"
    exit 0
else
    echo -e "${RED}✗ Some tests failed${NC}"
    exit 1
fi
