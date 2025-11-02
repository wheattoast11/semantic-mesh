#!/bin/bash
# Deployment script for Zero web installer

set -e

echo "🚀 Deploying Zero Web Installer..."

# Configuration
REMOTE_HOST="${REMOTE_HOST:-terminals.tech}"
REMOTE_USER="${REMOTE_USER:-deploy}"
REMOTE_PATH="${REMOTE_PATH:-/opt/web-installer}"
DOCKER_REGISTRY="${DOCKER_REGISTRY:-ghcr.io/terminals-tech}"

# Parse arguments
DEPLOY_ENV="${1:-production}"

echo "Environment: $DEPLOY_ENV"

# Build Docker image
echo "📦 Building Docker image..."
docker build -t zero-installer:latest .

# Tag for registry
IMAGE_TAG="$DOCKER_REGISTRY/zero-installer:latest"
docker tag zero-installer:latest "$IMAGE_TAG"

# Push to registry
echo "⬆️  Pushing to registry..."
docker push "$IMAGE_TAG"

# Deploy to remote server
echo "🌐 Deploying to $REMOTE_HOST..."
ssh "$REMOTE_USER@$REMOTE_HOST" << EOF
  set -e

  # Navigate to deployment directory
  cd $REMOTE_PATH

  # Pull latest image
  docker pull $IMAGE_TAG

  # Stop existing container
  docker-compose down || true

  # Start new container
  docker-compose up -d

  # Wait for health check
  echo "⏳ Waiting for health check..."
  for i in {1..30}; do
    if curl -sf http://localhost:3000/health > /dev/null; then
      echo "✅ Service is healthy!"
      break
    fi
    if [ \$i -eq 30 ]; then
      echo "❌ Health check failed"
      docker-compose logs
      exit 1
    fi
    sleep 2
  done

  # Show status
  docker-compose ps
EOF

echo ""
echo "✅ Deployment complete!"
echo "🌐 Visit https://$REMOTE_HOST/install"
echo ""

# Verify deployment
echo "🔍 Verifying deployment..."
sleep 2

RESPONSE=$(curl -sf "https://$REMOTE_HOST/health" || echo "failed")
if [ "$RESPONSE" != "failed" ]; then
  echo "✅ Health check passed"
  echo "$RESPONSE" | jq '.' || echo "$RESPONSE"
else
  echo "⚠️  Warning: Health check failed. Check logs on remote server."
fi

echo ""
echo "📊 Current stats:"
curl -sf "https://$REMOTE_HOST/api/stats" | jq '.' || echo "Stats unavailable"
