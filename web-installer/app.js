// Main application logic
let terminalAnimation;
let detectedPlatform;
let currentStats = null;

// Initialize on page load
document.addEventListener('DOMContentLoaded', async () => {
  // Initialize terminal
  terminalAnimation = new TerminalAnimation('terminal');

  // Handle window resize
  window.addEventListener('resize', () => {
    terminalAnimation.resize();
  });

  // Detect platform
  detectedPlatform = detectPlatform();
  updatePlatformUI(detectedPlatform);

  // Animate terminal
  await terminalAnimation.animateInstall(detectedPlatform);

  // Load stats
  await loadStats();

  // Set up event listeners
  setupEventListeners();

  // Start stats refresh interval
  setInterval(loadStats, 30000); // Refresh every 30 seconds
});

// Update UI based on detected platform
function updatePlatformUI(platformInfo) {
  // Update detected platform display
  const detectedEl = document.getElementById('detected-platform');
  detectedEl.textContent = `${platformInfo.emoji} Detected: ${platformInfo.displayName}`;

  // Update install button
  const installBtn = document.getElementById('install-btn');
  const installBtnText = document.getElementById('install-btn-text');

  if (platformInfo.os === 'unknown') {
    installBtnText.textContent = 'Platform Not Detected';
    installBtn.disabled = true;
  } else {
    installBtnText.textContent = `Install Zero for ${platformInfo.os === 'macos' ? 'macOS' : platformInfo.os === 'windows' ? 'Windows' : 'Linux'}`;
    installBtn.disabled = false;
  }

  // Update install command
  const installCommand = getInstallCommand(platformInfo);
  document.getElementById('install-command').textContent = installCommand;

  // Highlight the detected platform button
  document.querySelectorAll('.platform-btn').forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.platform === platformInfo.platform) {
      btn.classList.add('active');
    }
  });
}

// Set up event listeners
function setupEventListeners() {
  // Install button
  document.getElementById('install-btn').addEventListener('click', () => {
    if (detectedPlatform.downloadUrl) {
      handleDownload(detectedPlatform.platform);
    }
  });

  // Platform selector buttons
  document.querySelectorAll('.platform-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const platform = btn.dataset.platform;
      handleDownload(platform);

      // Update active state
      document.querySelectorAll('.platform-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Copy button
  document.getElementById('copy-btn').addEventListener('click', async () => {
    const command = document.getElementById('install-command').textContent;
    await copyToClipboard(command);

    // Show feedback
    const btn = document.getElementById('copy-btn');
    const originalText = btn.textContent;
    btn.textContent = 'Copied!';
    btn.classList.add('bg-green-500', 'bg-opacity-50');

    setTimeout(() => {
      btn.textContent = originalText;
      btn.classList.remove('bg-green-500', 'bg-opacity-50');
    }, 2000);
  });

  // Replay button
  document.getElementById('replay-btn').addEventListener('click', async () => {
    await terminalAnimation.animateInstall(detectedPlatform);
  });
}

// Handle download
async function handleDownload(platform) {
  console.log('Downloading for platform:', platform);

  // Track download
  try {
    await fetch('/api/track-download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platform,
        userAgent: navigator.userAgent,
        timestamp: new Date().toISOString()
      })
    });
  } catch (error) {
    console.error('Failed to track download:', error);
  }

  // Redirect to download
  window.location.href = `/download?platform=${platform}`;
}

// Copy to clipboard
async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    // Fallback for older browsers
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }
}

// Load stats from server
async function loadStats() {
  try {
    const response = await fetch('/api/stats');
    if (!response.ok) throw new Error('Failed to fetch stats');

    currentStats = await response.json();
    updateStatsUI(currentStats);
  } catch (error) {
    console.error('Failed to load stats:', error);

    // Use placeholder data if server unavailable
    const placeholderStats = {
      totalDownloads: 1247,
      activeUsers24h: 89,
      latestVersion: 'v1.0.0',
      uptimeSeconds: 2592000 // 30 days
    };
    updateStatsUI(placeholderStats);
  }
}

// Update stats UI
function updateStatsUI(stats) {
  // Total downloads
  document.getElementById('stat-downloads').textContent = formatNumber(stats.totalDownloads);

  // Active users
  document.getElementById('stat-active').textContent = formatNumber(stats.activeUsers24h);

  // Latest version
  document.getElementById('stat-version').textContent = stats.latestVersion;

  // Uptime
  document.getElementById('stat-uptime').textContent = formatUptime(stats.uptimeSeconds);
}

// Format number with commas
function formatNumber(num) {
  if (num === undefined || num === null) return '-';
  return num.toLocaleString();
}

// Format uptime
function formatUptime(seconds) {
  if (!seconds) return '-';

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);

  if (days > 0) {
    return `${days}d ${hours}h`;
  } else if (hours > 0) {
    return `${hours}h`;
  } else {
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m`;
  }
}

// Service worker registration for offline support (optional)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Uncomment to enable service worker
    // navigator.serviceWorker.register('/sw.js')
    //   .then(registration => console.log('SW registered:', registration))
    //   .catch(error => console.log('SW registration failed:', error));
  });
}
