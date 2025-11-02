// Platform detection with enhanced architecture detection
function detectPlatform() {
  const userAgent = navigator.userAgent.toLowerCase();
  const platform = navigator.platform.toLowerCase();
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  // macOS detection
  if (platform.includes('mac') || platform.includes('darwin')) {
    // Check for Apple Silicon (M1/M2/M3)
    // navigator.userAgent doesn't reliably report ARM on macOS, so we check for 'macintosh' + maxTouchPoints
    // However, we'll use a more reliable check with feature detection

    // Apple Silicon Macs running Safari will have certain characteristics
    const isAppleSilicon = (
      maxTouchPoints > 0 || // iPadOS/iOS detection fallback
      /arm|aarch64/i.test(userAgent) || // Direct ARM detection
      // Check for M1/M2 specific markers (Safari on Apple Silicon)
      (navigator.hardwareConcurrency >= 8 && !userAgent.includes('intel'))
    );

    return {
      os: 'macos',
      arch: isAppleSilicon ? 'arm64' : 'x64',
      platform: isAppleSilicon ? 'macos-arm64' : 'macos-x64',
      displayName: isAppleSilicon ? 'macOS (Apple Silicon)' : 'macOS (Intel)',
      emoji: '',
      downloadUrl: isAppleSilicon
        ? '/download?platform=macos-arm64'
        : '/download?platform=macos-x64'
    };
  }

  // Windows detection
  if (platform.includes('win')) {
    // Check for ARM Windows (Surface Pro X, etc.)
    const isARM = /arm|aarch64/i.test(userAgent) || /arm64/i.test(platform);

    return {
      os: 'windows',
      arch: isARM ? 'arm64' : 'x64',
      platform: isARM ? 'windows-arm64' : 'windows-x64',
      displayName: isARM ? 'Windows (ARM64)' : 'Windows (x64)',
      emoji: '🪟',
      downloadUrl: isARM
        ? '/download?platform=windows-arm64'
        : '/download?platform=windows-x64'
    };
  }

  // Linux detection
  if (platform.includes('linux')) {
    // Check for ARM Linux (Raspberry Pi, ARM servers, etc.)
    const isARM = (
      /arm|aarch64/i.test(userAgent) ||
      /armv[67]|arm64/i.test(platform)
    );

    return {
      os: 'linux',
      arch: isARM ? 'arm64' : 'x64',
      platform: isARM ? 'linux-arm64' : 'linux-x64',
      displayName: isARM ? 'Linux (ARM64)' : 'Linux (x64)',
      emoji: '🐧',
      downloadUrl: isARM
        ? '/download?platform=linux-arm64'
        : '/download?platform=linux-x64'
    };
  }

  // FreeBSD/other Unix
  if (platform.includes('freebsd') || platform.includes('openbsd')) {
    return {
      os: 'bsd',
      arch: 'x64',
      platform: 'bsd-x64',
      displayName: 'BSD (x64)',
      emoji: '👹',
      downloadUrl: '/download?platform=bsd-x64'
    };
  }

  // Unknown platform
  return {
    os: 'unknown',
    arch: 'unknown',
    platform: 'unknown',
    displayName: 'Unknown Platform',
    emoji: '❓',
    downloadUrl: null
  };
}

// Get install command for platform
function getInstallCommand(platformInfo) {
  switch (platformInfo.os) {
    case 'macos':
    case 'linux':
    case 'bsd':
      return 'curl -fsSL https://terminals.tech/install.sh | sh';

    case 'windows':
      return 'irm https://terminals.tech/install.ps1 | iex';

    default:
      return 'curl -fsSL https://terminals.tech/install.sh | sh';
  }
}

// Get platform icon/emoji
function getPlatformEmoji(platform) {
  const emojiMap = {
    'macos-arm64': '',
    'macos-x64': '',
    'windows-x64': '🪟',
    'windows-arm64': '🪟',
    'linux-x64': '🐧',
    'linux-arm64': '🐧',
    'bsd-x64': '👹'
  };
  return emojiMap[platform] || '❓';
}

// Export for use in other scripts
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    detectPlatform,
    getInstallCommand,
    getPlatformEmoji
  };
}
