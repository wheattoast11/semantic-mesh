# Zero Web Installer - Quick Start

Get the installer running in 5 minutes.

## TL;DR

```bash
cd web-installer
npm install
npm start
# Visit http://localhost:3000/install
```

## Local Development

### 1. Install Dependencies

```bash
npm install
```

This installs:
- `express` - Web server
- `@electric-sql/pglite` - PostgreSQL in WASM

### 2. Start Server

```bash
npm start
```

Or with auto-reload during development:

```bash
npm run dev
```

### 3. Open Browser

```
http://localhost:3000/install
```

You should see:
- Beautiful gradient background
- Platform auto-detection
- "Install Zero" button
- Terminal animation
- Live stats dashboard

## Testing

### Run API Tests

```bash
# Start server in one terminal
npm start

# Run tests in another terminal
./test-api.sh

# Or test against production
./test-api.sh https://terminals.tech
```

### Manual Testing Checklist

- [ ] Page loads without errors
- [ ] Platform is detected correctly
- [ ] Terminal animation plays
- [ ] Copy button works
- [ ] Platform selector buttons work
- [ ] Install button triggers download
- [ ] Stats display (may show placeholder data)

## Docker Quick Start

### Build and Run

```bash
docker-compose up -d
```

### View Logs

```bash
docker-compose logs -f
```

### Stop

```bash
docker-compose down
```

## Configuration

Edit environment variables in `.env` or `docker-compose.yml`:

```env
PORT=3000
DB_PATH=./data/installer.db
GITHUB_REPO=terminals-tech/semantic-mesh
GITHUB_RELEASE_TAG=latest
```

## API Endpoints

### GET /install
Main installer page

### GET /download?platform={platform}
Download binary for platform

Platforms:
- `macos-arm64` - macOS Apple Silicon
- `macos-x64` - macOS Intel
- `windows-x64` - Windows
- `linux-x64` - Linux
- `linux-arm64` - Linux ARM

### GET /install.sh
Shell install script for curl

### GET /install.ps1
PowerShell install script for Windows

### GET /api/stats
Get installation statistics

Response:
```json
{
  "totalDownloads": 1247,
  "activeUsers24h": 89,
  "latestVersion": "v1.0.0",
  "uptimeSeconds": 2592000
}
```

### POST /api/track-download
Track a download event

Body:
```json
{
  "platform": "macos-arm64",
  "userAgent": "Mozilla/5.0...",
  "timestamp": "2025-11-01T12:00:00Z"
}
```

### POST /api/heartbeat
Update active user status

Body:
```json
{
  "userId": "unique-id",
  "platform": "macos-arm64",
  "version": "v1.0.0"
}
```

### GET /health
Health check endpoint

Response:
```json
{
  "status": "healthy",
  "timestamp": "2025-11-01T12:00:00Z"
}
```

## Customization

### Change Colors

Edit gradient in `index.html`:

```css
body {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}
```

### Modify Terminal Animation

Edit `terminal-animation.js`:

```javascript
async animateInstall(platformInfo) {
  // Add custom steps here
  await this.writeLine('Custom step...', 'cyan');
}
```

### Update Stats Display

Edit `app.js` to modify how stats are displayed:

```javascript
function updateStatsUI(stats) {
  // Customize stat formatting
}
```

## Troubleshooting

### Port Already in Use

Change port in `.env`:
```
PORT=8080
```

### Platform Detection Not Working

Check browser console for errors. The detection uses:
- `navigator.userAgent`
- `navigator.platform`
- Hardware concurrency checks

### Stats Not Loading

The server falls back to placeholder data if the database is unavailable. Check:

```bash
# Verify data directory exists
ls -la data/

# Check server logs
docker-compose logs
```

### Download Links 404

Verify GitHub releases exist:
```bash
curl -I https://github.com/terminals-tech/semantic-mesh/releases/latest
```

Update `GITHUB_REPO` and `GITHUB_RELEASE_TAG` if needed.

## File Structure

```
web-installer/
├── index.html              # Main installer page
├── detect.js               # Platform detection
├── terminal-animation.js   # Terminal animation with xterm.js
├── app.js                  # Application logic
├── server.js               # Express server
├── package.json            # Dependencies
├── Dockerfile              # Container image
├── docker-compose.yml      # Container orchestration
├── nginx.conf              # Nginx reverse proxy config
├── deploy.sh               # Deployment script
├── test-local.sh           # Local testing script
├── test-api.sh             # API testing script
├── README.md               # Full documentation
├── DEPLOYMENT.md           # Deployment guide
└── QUICKSTART.md           # This file
```

## Next Steps

1. **Customize branding**: Update logo, colors, copy
2. **Add analytics**: Integrate Google Analytics or Plausible
3. **Set up monitoring**: Add error tracking (Sentry)
4. **Deploy to production**: Follow DEPLOYMENT.md
5. **Configure CDN**: Set up CloudFlare or similar
6. **Add tests**: Expand test coverage

## Resources

- **GitHub**: https://github.com/terminals-tech/semantic-mesh
- **Documentation**: https://terminals.tech/docs
- **Full README**: See README.md in this directory
- **Deployment Guide**: See DEPLOYMENT.md

## Support

Questions? Open an issue on GitHub or email support@terminals.tech.
