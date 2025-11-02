// Terminal animation using xterm.js
class TerminalAnimation {
  constructor(elementId) {
    this.terminal = new Terminal({
      theme: {
        background: '#1a1b26',
        foreground: '#a9b1d6',
        cursor: '#f7768e',
        black: '#32344a',
        red: '#f7768e',
        green: '#9ece6a',
        yellow: '#e0af68',
        blue: '#7aa2f7',
        magenta: '#ad8ee6',
        cyan: '#449dab',
        white: '#787c99',
        brightBlack: '#444b6a',
        brightRed: '#ff7a93',
        brightGreen: '#b9f27c',
        brightYellow: '#ff9e64',
        brightBlue: '#7da6ff',
        brightMagenta: '#bb9af7',
        brightCyan: '#0db9d7',
        brightWhite: '#acb0d0'
      },
      fontFamily: '"Fira Code", monospace',
      fontSize: 14,
      cursorBlink: true,
      cursorStyle: 'block',
      rows: 12,
      cols: 80
    });

    this.fitAddon = new FitAddon.FitAddon();
    this.terminal.loadAddon(this.fitAddon);

    const element = document.getElementById(elementId);
    if (element) {
      this.terminal.open(element);
      this.fitAddon.fit();
    }

    this.isAnimating = false;
  }

  async type(text, color = 'white') {
    const colors = {
      white: '\x1b[37m',
      green: '\x1b[32m',
      yellow: '\x1b[33m',
      blue: '\x1b[34m',
      cyan: '\x1b[36m',
      red: '\x1b[31m',
      gray: '\x1b[90m',
      reset: '\x1b[0m'
    };

    this.terminal.write(colors[color] || colors.white);

    for (const char of text) {
      this.terminal.write(char);
      await this.sleep(Math.random() * 20 + 10); // Random typing speed
    }

    this.terminal.write(colors.reset);
  }

  async writeLine(text, color = 'white') {
    await this.type(text + '\r\n', color);
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async animateInstall(platformInfo) {
    if (this.isAnimating) return;
    this.isAnimating = true;

    this.terminal.clear();

    // Command prompt
    await this.type('$ ', 'green');
    await this.type('curl -fsSL https://terminals.tech/install.sh | sh', 'white');
    await this.sleep(500);
    await this.writeLine('', 'white');

    // Detecting platform
    await this.type('Detecting platform... ', 'cyan');
    await this.sleep(800);
    await this.type('✓ ', 'green');
    await this.writeLine(`${platformInfo.displayName}`, 'white');

    // Downloading
    await this.type('Downloading Zero v1.0.0... ', 'cyan');
    await this.sleep(1200);

    // Progress bar simulation
    const progressChars = ['▱', '▰'];
    const totalSteps = 20;
    for (let i = 0; i <= totalSteps; i++) {
      const progress = Math.floor((i / totalSteps) * 100);
      const filled = Math.floor((i / totalSteps) * 20);
      const bar = progressChars[1].repeat(filled) + progressChars[0].repeat(20 - filled);

      // Move cursor to start of line and clear
      this.terminal.write('\r\x1b[K');
      await this.type(`Downloading Zero v1.0.0... [${bar}] ${progress}%`, 'cyan');
      await this.sleep(50);
    }

    this.terminal.write('\r\x1b[K');
    await this.type('Downloading Zero v1.0.0... ', 'cyan');
    await this.type('✓', 'green');
    await this.writeLine('', 'white');

    // Verifying checksum
    await this.type('Verifying checksum... ', 'cyan');
    await this.sleep(600);
    await this.type('✓', 'green');
    await this.writeLine('', 'white');

    // Installing
    const installPath = platformInfo.os === 'windows'
      ? 'C:\\Program Files\\Zero'
      : platformInfo.os === 'macos'
      ? '/Applications/Zero.app'
      : '/usr/local/bin/zero';

    await this.type(`Installing to ${installPath}... `, 'cyan');
    await this.sleep(900);
    await this.type('✓', 'green');
    await this.writeLine('', 'white');

    // Setting up PATH
    await this.type('Adding to PATH... ', 'cyan');
    await this.sleep(400);
    await this.type('✓', 'green');
    await this.writeLine('', 'white');

    // Blank line
    await this.writeLine('', 'white');

    // Success message
    await this.type('🎉 ', 'white');
    await this.type('Zero is ready! ', 'green');
    await this.writeLine('Run ', 'white');
    await this.type('    zero', 'yellow');
    await this.writeLine(' to get started.', 'white');

    // Blank line
    await this.writeLine('', 'white');

    // Help text
    await this.writeLine('Quick start:', 'gray');
    await this.type('  zero init', 'yellow');
    await this.writeLine('           # Initialize a new mesh', 'gray');
    await this.type('  zero status', 'yellow');
    await this.writeLine('         # Check system health', 'gray');
    await this.type('  zero emit', 'yellow');
    await this.writeLine('           # Emit a task to the mesh', 'gray');

    // Blank line
    await this.writeLine('', 'white');

    // Documentation link
    await this.type('Documentation: ', 'gray');
    await this.writeLine('https://terminals.tech/docs', 'blue');

    this.isAnimating = false;
  }

  async animateQuickDemo() {
    if (this.isAnimating) return;
    this.isAnimating = true;

    this.terminal.clear();

    // Show a quick demo
    await this.type('$ ', 'green');
    await this.type('zero init my-project', 'white');
    await this.sleep(300);
    await this.writeLine('', 'white');
    await this.writeLine('', 'white');

    await this.type('✓ ', 'green');
    await this.writeLine('Created mesh database', 'cyan');
    await this.type('✓ ', 'green');
    await this.writeLine('Loaded schema and indexes', 'cyan');
    await this.type('✓ ', 'green');
    await this.writeLine('Initialized embeddings', 'cyan');
    await this.type('✓ ', 'green');
    await this.writeLine('Registered system agents', 'cyan');

    await this.writeLine('', 'white');
    await this.type('🎉 ', 'white');
    await this.writeLine('Mesh initialized successfully!', 'green');

    await this.writeLine('', 'white');
    await this.type('$ ', 'green');
    await this.type('cd my-project && zero status', 'white');
    await this.sleep(300);
    await this.writeLine('', 'white');
    await this.writeLine('', 'white');

    await this.writeLine('Mesh Status:', 'cyan');
    await this.writeLine('  Agents:     3 active', 'white');
    await this.writeLine('  Tasks:      0 pending', 'white');
    await this.writeLine('  Events:     12 total', 'white');
    await this.writeLine('  Uptime:     0.2s', 'white');

    await this.writeLine('', 'white');
    await this.type('$ ', 'green');

    this.isAnimating = false;
  }

  clear() {
    this.terminal.clear();
  }

  resize() {
    this.fitAddon.fit();
  }
}

// Export for use in other scripts
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TerminalAnimation;
}
