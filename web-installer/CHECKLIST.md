# Zero Web Installer - Deployment Checklist

Complete checklist for deploying the web installer to production.

## Pre-Deployment

### Code Review
- [ ] All HTML/CSS/JS files reviewed
- [ ] Server.js endpoints tested
- [ ] Platform detection logic verified
- [ ] Terminal animation tested in multiple browsers
- [ ] Error handling implemented
- [ ] Security best practices followed

### Testing
- [ ] Local testing completed (`./test-local.sh`)
- [ ] API tests passing (`./test-api.sh`)
- [ ] Tested on Chrome/Firefox/Safari
- [ ] Tested on mobile devices
- [ ] Platform detection tested on all OSes
- [ ] Download tracking works
- [ ] Stats API returns correct data

### Configuration
- [ ] Environment variables set in `.env`
- [ ] `GITHUB_REPO` points to correct repository
- [ ] `GITHUB_RELEASE_TAG` set to latest
- [ ] Port configured (default: 3000)
- [ ] Database path configured

### Documentation
- [ ] README.md reviewed
- [ ] DEPLOYMENT.md reviewed
- [ ] QUICKSTART.md reviewed
- [ ] API documentation complete
- [ ] Comments added to complex code

## Server Setup

### Infrastructure
- [ ] Server provisioned (VPS/cloud)
- [ ] Domain name configured (terminals.tech)
- [ ] DNS A record points to server IP
- [ ] SSH access configured
- [ ] Non-root user created
- [ ] Firewall configured (ufw)

### Dependencies
- [ ] Docker installed
- [ ] docker-compose installed
- [ ] Nginx installed
- [ ] Certbot installed (for SSL)
- [ ] Git installed

### Directories
- [ ] `/opt/web-installer` created
- [ ] Repository cloned
- [ ] Correct permissions set
- [ ] Data directory created (`./data`)

## SSL/TLS

### Certificate
- [ ] SSL certificate obtained (Let's Encrypt)
- [ ] Certificate for terminals.tech
- [ ] Certificate for www.terminals.tech
- [ ] Auto-renewal configured
- [ ] Renewal tested (`certbot renew --dry-run`)

### Nginx Configuration
- [ ] Nginx config copied to `/etc/nginx/sites-available/`
- [ ] Symlink created in `/etc/nginx/sites-enabled/`
- [ ] Config tested (`nginx -t`)
- [ ] Nginx reloaded
- [ ] HTTPS redirect working
- [ ] Security headers configured

## Docker Deployment

### Build
- [ ] Dockerfile reviewed
- [ ] docker-compose.yml configured
- [ ] Image builds successfully
- [ ] Container runs without errors

### Running
- [ ] `docker-compose up -d` executed
- [ ] Container is running (`docker-compose ps`)
- [ ] Logs look healthy (`docker-compose logs`)
- [ ] Health check passing
- [ ] Database initialized

### Networking
- [ ] Port 3000 accessible from nginx
- [ ] Reverse proxy working
- [ ] CORS headers configured
- [ ] Rate limiting active

## Verification

### Functional Testing
- [ ] Main page loads: https://terminals.tech/install
- [ ] Platform detection works
- [ ] Terminal animation plays
- [ ] Copy button works
- [ ] Platform selector buttons work
- [ ] Download redirects work
- [ ] Install scripts accessible:
  - [ ] https://terminals.tech/install.sh
  - [ ] https://terminals.tech/install.ps1

### API Testing
- [ ] Health check: https://terminals.tech/health
- [ ] Stats API: https://terminals.tech/api/stats
- [ ] Download tracking works
- [ ] Heartbeat endpoint works
- [ ] Run `./test-api.sh https://terminals.tech`

### Performance
- [ ] Page loads in < 2 seconds
- [ ] Terminal animation smooth
- [ ] Stats update correctly
- [ ] No console errors
- [ ] No memory leaks

### Security
- [ ] SSL certificate valid
- [ ] HTTPS redirect working
- [ ] Security headers present
- [ ] No sensitive data exposed
- [ ] SQL injection protection verified
- [ ] Rate limiting tested
- [ ] CORS configured correctly

## Monitoring

### Setup
- [ ] Health check endpoint configured
- [ ] Monitoring service added (UptimeRobot, etc.)
- [ ] Alert notifications configured
- [ ] Log rotation configured
- [ ] Database backup script created
- [ ] Backup cron job added

### Metrics
- [ ] Track total downloads
- [ ] Track active users
- [ ] Track platform breakdown
- [ ] Monitor uptime
- [ ] Monitor error rates

## GitHub Integration

### Releases
- [ ] GitHub releases configured
- [ ] Release binaries uploaded
- [ ] Version tags created
- [ ] Release notes written

### Webhook (Optional)
- [ ] Webhook service installed
- [ ] Webhook config created
- [ ] Deploy script created
- [ ] Webhook URL configured in GitHub
- [ ] Secret configured
- [ ] Test webhook triggered
- [ ] Auto-deploy working

## Post-Deployment

### Smoke Tests
- [ ] Visit https://terminals.tech/install
- [ ] Download binary for your platform
- [ ] Verify download link works
- [ ] Check stats dashboard shows real data
- [ ] Test on mobile device
- [ ] Test curl install command
- [ ] Test PowerShell install command

### Monitoring
- [ ] Check logs for errors
- [ ] Monitor resource usage (CPU/RAM)
- [ ] Monitor disk space
- [ ] Monitor network traffic
- [ ] Set up alerts for downtime

### Documentation
- [ ] Update deployment date in docs
- [ ] Document any custom configurations
- [ ] Share install URL with team
- [ ] Update README with production URL
- [ ] Add to main project documentation

## Maintenance Schedule

### Daily
- [ ] Check health endpoint
- [ ] Review error logs
- [ ] Monitor download stats

### Weekly
- [ ] Review resource usage
- [ ] Check SSL certificate expiry
- [ ] Review security logs
- [ ] Update stats dashboard

### Monthly
- [ ] Update dependencies
- [ ] Backup database
- [ ] Review and optimize performance
- [ ] Security audit
- [ ] Test disaster recovery

### Quarterly
- [ ] Major version updates
- [ ] Performance benchmarking
- [ ] Security penetration testing
- [ ] Documentation review

## Rollback Plan

If something goes wrong:

1. **Immediate Rollback**:
   ```bash
   cd /opt/web-installer/web-installer
   docker-compose down
   git checkout previous-stable-tag
   docker-compose up -d
   ```

2. **Verify Rollback**:
   - [ ] Health check passing
   - [ ] Page loads correctly
   - [ ] Downloads working

3. **Investigate Issue**:
   - [ ] Review logs
   - [ ] Identify root cause
   - [ ] Fix in development
   - [ ] Test thoroughly
   - [ ] Redeploy

## Emergency Contacts

- **DevOps Lead**: [Name/Email]
- **Backend Dev**: [Name/Email]
- **Frontend Dev**: [Name/Email]
- **On-Call**: [Phone/Slack]

## Sign-Off

Deployment completed by: ___________________

Date: ___________________

Verified by: ___________________

Date: ___________________

## Notes

Additional deployment notes:

_____________________________________________

_____________________________________________

_____________________________________________
