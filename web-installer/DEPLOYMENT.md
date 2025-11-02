# Zero Web Installer - Deployment Guide

Complete guide for deploying the Zero web installer to terminals.tech.

## Prerequisites

- Domain name pointing to your server (terminals.tech)
- Server with Docker and docker-compose installed
- SSL certificate (Let's Encrypt recommended)
- Nginx for reverse proxy
- GitHub repository with releases

## Step 1: Server Setup

### Install Docker

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh

# Add user to docker group
sudo usermod -aG docker $USER

# Install docker-compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose
```

### Install Nginx

```bash
sudo apt install nginx -y
sudo systemctl enable nginx
sudo systemctl start nginx
```

### Install Certbot (for SSL)

```bash
sudo apt install certbot python3-certbot-nginx -y
```

## Step 2: Clone Repository

```bash
# Create deployment directory
sudo mkdir -p /opt/web-installer
sudo chown $USER:$USER /opt/web-installer

# Clone repository
cd /opt/web-installer
git clone https://github.com/terminals-tech/semantic-mesh.git .
cd web-installer
```

## Step 3: Configure Environment

```bash
# Create .env file
cat > .env << EOF
NODE_ENV=production
PORT=3000
DB_PATH=/app/data/installer.db
GITHUB_REPO=terminals-tech/semantic-mesh
GITHUB_RELEASE_TAG=latest
EOF
```

## Step 4: Configure Nginx

```bash
# Copy nginx configuration
sudo cp nginx.conf /etc/nginx/sites-available/installer

# Create symlink
sudo ln -s /etc/nginx/sites-available/installer /etc/nginx/sites-enabled/

# Test configuration
sudo nginx -t

# Reload nginx
sudo systemctl reload nginx
```

## Step 5: Obtain SSL Certificate

```bash
# Get certificate from Let's Encrypt
sudo certbot --nginx -d terminals.tech -d www.terminals.tech

# Certbot will automatically update nginx configuration
# and set up auto-renewal
```

## Step 6: Deploy with Docker

```bash
# Build and start containers
docker-compose up -d

# Check status
docker-compose ps

# View logs
docker-compose logs -f
```

## Step 7: Verify Deployment

```bash
# Check health
curl https://terminals.tech/health

# Get stats
curl https://terminals.tech/api/stats | jq

# Test download
curl -I https://terminals.tech/download?platform=macos-arm64
```

## Step 8: Set Up GitHub Webhook (Optional)

### Create Webhook Script

```bash
# Create webhook handler
sudo mkdir -p /opt/webhook
sudo nano /opt/webhook/deploy.sh
```

Paste:
```bash
#!/bin/bash
set -e

echo "$(date): Webhook received" >> /var/log/webhook-deploy.log

cd /opt/web-installer/web-installer

# Pull latest changes
git pull origin main

# Rebuild and restart
docker-compose down
docker-compose build --no-cache
docker-compose up -d

echo "$(date): Deploy complete" >> /var/log/webhook-deploy.log
```

Make executable:
```bash
sudo chmod +x /opt/webhook/deploy.sh
sudo touch /var/log/webhook-deploy.log
sudo chown $USER:$USER /var/log/webhook-deploy.log
```

### Install webhook service

```bash
# Install webhook package
sudo apt install webhook -y

# Create webhook configuration
sudo nano /etc/webhook.conf
```

Paste:
```json
[
  {
    "id": "deploy-installer",
    "execute-command": "/opt/webhook/deploy.sh",
    "command-working-directory": "/opt/web-installer",
    "pass-arguments-to-command": [],
    "response-message": "Deployment triggered",
    "trigger-rule": {
      "and": [
        {
          "match": {
            "type": "payload-hash-sha1",
            "secret": "YOUR_WEBHOOK_SECRET",
            "parameter": {
              "source": "header",
              "name": "X-Hub-Signature"
            }
          }
        },
        {
          "match": {
            "type": "value",
            "value": "published",
            "parameter": {
              "source": "payload",
              "name": "action"
            }
          }
        }
      ]
    }
  }
]
```

### Start webhook service

```bash
# Create systemd service
sudo nano /etc/systemd/system/webhook.service
```

Paste:
```ini
[Unit]
Description=Webhook Service
After=network.target

[Service]
Type=simple
User=deploy
ExecStart=/usr/bin/webhook -hooks /etc/webhook.conf -verbose -port 9000
Restart=always

[Install]
WantedBy=multi-user.target
```

Start service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable webhook
sudo systemctl start webhook
```

### Configure GitHub Webhook

1. Go to GitHub repository settings
2. Navigate to Webhooks → Add webhook
3. Set payload URL: `https://terminals.tech/webhook/deploy-installer`
4. Content type: `application/json`
5. Secret: Use the secret from webhook.conf
6. Select events: `Releases` (published)
7. Save webhook

### Update Nginx for webhook

Add to nginx.conf:
```nginx
location /webhook/ {
    proxy_pass http://localhost:9000/hooks/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Reload nginx:
```bash
sudo nginx -t
sudo systemctl reload nginx
```

## Monitoring

### View Logs

```bash
# Docker logs
docker-compose logs -f

# Nginx logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# Webhook logs
tail -f /var/log/webhook-deploy.log
```

### Health Checks

```bash
# Service health
curl https://terminals.tech/health

# Stats endpoint
curl https://terminals.tech/api/stats

# Docker status
docker-compose ps
```

### Database Backup

```bash
# Create backup script
cat > /opt/web-installer/backup.sh << 'EOF'
#!/bin/bash
BACKUP_DIR="/opt/backups/installer"
mkdir -p $BACKUP_DIR
DATE=$(date +%Y%m%d_%H%M%S)
cp /opt/web-installer/web-installer/data/installer.db "$BACKUP_DIR/installer_$DATE.db"
# Keep only last 7 days
find $BACKUP_DIR -name "installer_*.db" -mtime +7 -delete
EOF

chmod +x /opt/web-installer/backup.sh

# Add to crontab
(crontab -l 2>/dev/null; echo "0 2 * * * /opt/web-installer/backup.sh") | crontab -
```

## Updates

### Manual Update

```bash
cd /opt/web-installer/web-installer

# Pull latest code
git pull origin main

# Rebuild
docker-compose down
docker-compose build --no-cache
docker-compose up -d

# Verify
curl https://terminals.tech/health
```

### Rollback

```bash
# List images
docker images | grep zero-installer

# Rollback to previous image
docker tag zero-installer:previous zero-installer:latest
docker-compose up -d
```

## Security

### Firewall Configuration

```bash
# Allow HTTP/HTTPS
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# Allow SSH (if needed)
sudo ufw allow 22/tcp

# Enable firewall
sudo ufw enable
```

### Rate Limiting

Nginx is configured with rate limiting:
- API endpoints: 10 requests/second per IP
- Burst capacity: 20 requests

Adjust in nginx.conf if needed.

### SSL Best Practices

```bash
# Test SSL configuration
curl https://www.ssllabs.com/ssltest/analyze.html?d=terminals.tech

# Auto-renewal test
sudo certbot renew --dry-run
```

## Troubleshooting

### Service Won't Start

```bash
# Check Docker logs
docker-compose logs

# Check port conflicts
sudo netstat -tulpn | grep :3000

# Verify permissions
ls -la /opt/web-installer/web-installer/data
```

### Platform Detection Issues

Check browser console for JavaScript errors. Verify CDN resources are loading:
- Tailwind CSS
- Xterm.js

### Download Links Not Working

Verify GitHub release exists:
```bash
curl -I https://github.com/terminals-tech/semantic-mesh/releases/latest/download/zero-macos-arm64.tar.gz
```

### Database Errors

```bash
# Check database permissions
ls -la data/

# Reset database
docker-compose down
rm -f data/installer.db
docker-compose up -d
```

## Performance Tuning

### Nginx Caching

Add to nginx.conf:
```nginx
proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=installer_cache:10m max_size=100m;

location /api/stats {
    proxy_cache installer_cache;
    proxy_cache_valid 200 30s;
    # ... rest of config
}
```

### Docker Resources

Limit container resources in docker-compose.yml:
```yaml
services:
  installer:
    # ... existing config
    deploy:
      resources:
        limits:
          cpus: '0.5'
          memory: 512M
        reservations:
          cpus: '0.25'
          memory: 256M
```

## Cost Optimization

### CloudFlare CDN (Free)

1. Add terminals.tech to CloudFlare
2. Enable proxying for terminals.tech
3. Configure caching rules:
   - Cache static assets (js, css, images)
   - Bypass cache for /api/*
   - Cache /install for 5 minutes

### Compress Database

```bash
# Vacuum database monthly
docker-compose exec installer node -e "
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite('/app/data/installer.db');
db.exec('VACUUM;');
console.log('Database vacuumed');
"
```

## Maintenance

### Monthly Tasks

- [ ] Review logs for errors
- [ ] Check disk space
- [ ] Verify SSL certificate renewal
- [ ] Update dependencies
- [ ] Backup database
- [ ] Review stats and analytics

### Quarterly Tasks

- [ ] Security audit
- [ ] Performance testing
- [ ] Update documentation
- [ ] Review and update monitoring

## Support

For issues and questions:
- GitHub Issues: https://github.com/terminals-tech/semantic-mesh/issues
- Documentation: https://terminals.tech/docs
- Email: support@terminals.tech
