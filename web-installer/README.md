# Zero Web Installer

Beautiful web installer page for Zero with smart platform detection, live stats, and embedded terminal animation.

## Features

- **Smart Platform Detection**: Automatically detects OS and architecture (macOS Apple Silicon/Intel, Windows, Linux x64/ARM64)
- **Beautiful UI**: Gradient backgrounds, glass morphism, smooth animations
- **Terminal Animation**: Embedded xterm.js terminal showing installation process
- **Live Stats Dashboard**: Total downloads, active users, latest version, system uptime
- **One-Click Install**: Platform-specific download buttons
- **Shell Script Support**: `curl` and PowerShell install scripts
- **Download Tracking**: PGlite database for analytics
- **Docker Ready**: Full containerization support

## Quick Start

### Local Development

```bash
# Install dependencies
npm install

# Start server
npm start

# Visit http://localhost:3000/install
```

### With Docker

```bash
# Build and run with docker-compose
docker-compose up -d

# Or build manually
docker build -t terminals-tech/installer .
docker run -p 3000:3000 -v $(pwd)/data:/app/data terminals-tech/installer
```

## Architecture

```
web-installer/
├── index.html              # Landing page with beautiful UI
├── detect.js               # Platform detection logic
├── terminal-animation.js   # Xterm.js terminal animation
├── app.js                  # Main application logic
├── server.js               # Express server with PGlite
├── package.json            # Dependencies
├── Dockerfile              # Container definition
├── docker-compose.yml      # Orchestration
└── README.md               # This file
```

## Platform Detection

The installer automatically detects:

- **macOS**: Apple Silicon (arm64) vs Intel (x64)
- **Windows**: x64 and ARM64 support
- **Linux**: x64 and ARM64 support
- **BSD**: FreeBSD and OpenBSD support

Detection uses:
- `navigator.userAgent`
- `navigator.platform`
- `navigator.hardwareConcurrency`
- `navigator.maxTouchPoints`

## API Endpoints

### GET /install
Serves the installer landing page

### GET /download?platform={platform}
Downloads the binary for specified platform. Redirects to GitHub releases.

Platforms: `macos-arm64`, `macos-x64`, `windows-x64`, `windows-arm64`, `linux-x64`, `linux-arm64`, `bsd-x64`

### GET /install.sh
Returns shell script for Unix-like systems:
```bash
curl -fsSL https://terminals.tech/install.sh | sh
```

### GET /install.ps1
Returns PowerShell script for Windows:
```powershell
irm https://terminals.tech/install.ps1 | iex
```

### GET /api/stats
Returns installation statistics:
```json
{
  "totalDownloads": 1247,
  "activeUsers24h": 89,
  "latestVersion": "v1.0.0",
  "uptimeSeconds": 2592000,
  "platformBreakdown": [
    { "platform": "macos-arm64", "count": 450 },
    { "platform": "linux-x64", "count": 380 },
    ...
  ]
}
```

### POST /api/track-download
Track a download event:
```json
{
  "platform": "macos-arm64",
  "userAgent": "Mozilla/5.0...",
  "timestamp": "2025-11-01T12:00:00Z"
}
```

### POST /api/heartbeat
Update active user status:
```json
{
  "userId": "unique-id",
  "platform": "macos-arm64",
  "version": "v1.0.0"
}
```

### GET /health
Health check endpoint for monitoring:
```json
{
  "status": "healthy",
  "timestamp": "2025-11-01T12:00:00Z"
}
```

## Database Schema

The installer uses PGlite (PostgreSQL in WASM) with these tables:

### downloads
```sql
CREATE TABLE downloads (
  id SERIAL PRIMARY KEY,
  platform TEXT NOT NULL,
  user_agent TEXT,
  ip_address TEXT,
  timestamp TIMESTAMP DEFAULT NOW()
);
```

### active_users
```sql
CREATE TABLE active_users (
  id TEXT PRIMARY KEY,
  last_seen TIMESTAMP DEFAULT NOW(),
  platform TEXT,
  version TEXT
);
```

### system_stats
```sql
CREATE TABLE system_stats (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TIMESTAMP DEFAULT NOW()
);
```

## Environment Variables

- `PORT`: Server port (default: 3000)
- `DB_PATH`: Path to PGlite database (default: ./data/installer.db)
- `GITHUB_REPO`: GitHub repository for releases (default: terminals-tech/semantic-mesh)
- `GITHUB_RELEASE_TAG`: GitHub release tag (default: latest)
- `NODE_ENV`: Environment (development/production)

## Deployment

### Deploy to terminals.tech

1. **Build the Docker image**:
   ```bash
   docker build -t terminals-tech/installer:latest .
   ```

2. **Push to registry**:
   ```bash
   docker push terminals-tech/installer:latest
   ```

3. **Deploy with docker-compose**:
   ```bash
   docker-compose up -d
   ```

4. **Configure nginx reverse proxy**:
   ```nginx
   server {
     listen 443 ssl http2;
     server_name terminals.tech;

     location /install {
       proxy_pass http://localhost:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
     }

     location /download {
       proxy_pass http://localhost:3000;
     }

     location /api/ {
       proxy_pass http://localhost:3000;
     }

     location /install.sh {
       proxy_pass http://localhost:3000;
     }

     location /install.ps1 {
       proxy_pass http://localhost:3000;
     }
   }
   ```

5. **Set up SSL with Let's Encrypt**:
   ```bash
   certbot --nginx -d terminals.tech
   ```

### GitHub Webhook Auto-Deploy

Create a webhook to auto-deploy on new releases:

```bash
# webhook-deploy.sh
#!/bin/bash
set -e

echo "Received webhook from GitHub"

# Pull latest code
cd /opt/web-installer
git pull origin main

# Rebuild and restart
docker-compose down
docker-compose build
docker-compose up -d

echo "Deploy complete"
```

Configure webhook in GitHub:
- URL: https://terminals.tech/webhook/deploy
- Content type: application/json
- Events: Releases

## Customization

### Change Color Scheme

Edit `index.html` to modify the gradient:

```css
body {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}
```

### Add New Platform

1. Update `detect.js` to detect the platform
2. Add platform button in `index.html`
3. Update `getDownloadUrl()` in `server.js`
4. Create installer script for the platform

### Modify Terminal Animation

Edit `terminal-animation.js` to customize the installation flow:

```javascript
await this.type('Custom step... ', 'cyan');
await this.sleep(800);
await this.type('✓', 'green');
```

## Monitoring

### View Logs

```bash
# Docker logs
docker-compose logs -f

# Check health
curl http://localhost:3000/health

# View stats
curl http://localhost:3000/api/stats | jq
```

### Database Queries

```bash
# Connect to PGlite database
node -e "
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite('./data/installer.db');
const result = await db.query('SELECT * FROM downloads ORDER BY timestamp DESC LIMIT 10');
console.log(result.rows);
"
```

## Performance

- **Page Load**: < 1s (with CDN)
- **Terminal Animation**: 3-5s
- **Stats Refresh**: 30s interval
- **Database**: In-memory for reads, persisted to disk
- **Docker Image**: ~100MB compressed

## Security

- Input validation on all endpoints
- Parameterized SQL queries (no SQL injection)
- CORS headers configured
- Non-root user in Docker
- Health checks for monitoring
- Rate limiting recommended for production

## Browser Support

- Chrome/Edge: ✓
- Firefox: ✓
- Safari: ✓
- Mobile browsers: ✓

Requires:
- ES6+ JavaScript
- CSS Grid
- Fetch API
- WebAssembly (for PGlite)

## Troubleshooting

### Platform Detection Not Working

Check browser compatibility and console for errors. Fallback to manual platform selection.

### Download Links Broken

Verify `GITHUB_REPO` and `GITHUB_RELEASE_TAG` environment variables point to valid releases.

### Database Errors

Ensure `data/` directory exists and has write permissions:
```bash
mkdir -p data
chmod 755 data
```

### Docker Issues

Check logs and health status:
```bash
docker-compose logs installer
docker-compose ps
```

## License

MIT

## Contributing

Contributions welcome! Please submit issues and pull requests to the main repository.

## Links

- **GitHub**: https://github.com/terminals-tech/semantic-mesh
- **Documentation**: https://terminals.tech/docs
- **Website**: https://terminals.tech
