/**
 * Terminal Sigil Renderer
 *
 * Renders the Zero sigil in terminal with ANSI colors and optional gradients.
 * Supports three sizes: small (1 line), medium (3 lines), large (5 lines).
 */

export type TerminalSigilSize = 'small' | 'medium' | 'large';

export interface TerminalSigilOptions {
  size?: TerminalSigilSize;
  color?: boolean;
  gradient?: boolean;
  animate?: boolean;
}

/**
 * ANSI color codes
 */
const ANSI = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  brightCyan: '\x1b[96m',
  white: '\x1b[37m',
  brightWhite: '\x1b[97m',
  blue: '\x1b[34m',
  brightBlue: '\x1b[94m',
};

/**
 * Apply gradient effect to string (cyan → white)
 */
function applyGradient(chars: string[]): string {
  const colors = [
    ANSI.dim + ANSI.cyan,
    ANSI.cyan,
    ANSI.brightCyan,
    ANSI.white,
    ANSI.brightWhite,
  ];

  return chars
    .map((char, i) => {
      const colorIndex = Math.floor((i / chars.length) * colors.length);
      return colors[colorIndex] + char;
    })
    .join('') + ANSI.reset;
}

/**
 * Render small sigil (single character)
 */
function renderSmall(options: TerminalSigilOptions): string {
  const { color = true } = options;

  if (color) {
    return `${ANSI.brightCyan}⦿${ANSI.reset}`;
  }

  return '⦿';
}

/**
 * Render medium sigil (3 lines)
 */
function renderMedium(options: TerminalSigilOptions): string {
  const { color = true, gradient = false } = options;

  const lines = [
    '  ╲│╱  ',
    '  ─⦿─  ',
    '  ╱│╲  ',
  ];

  if (!color) {
    return lines.join('\n');
  }

  if (gradient) {
    return lines
      .map(line => applyGradient(line.split('')))
      .join('\n');
  }

  // Simple colored version
  return lines
    .map(line => `${ANSI.brightCyan}${line}${ANSI.reset}`)
    .join('\n');
}

/**
 * Render large sigil (5 lines)
 */
function renderLarge(options: TerminalSigilOptions): string {
  const { color = true, gradient = false } = options;

  const lines = [
    '    ╲ │ ╱    ',
    '     ╲│╱     ',
    '  ─── ⦿ ───  ',
    '     ╱│╲     ',
    '    ╱ │ ╲    ',
  ];

  if (!color) {
    return lines.join('\n');
  }

  if (gradient) {
    return lines
      .map(line => applyGradient(line.split('')))
      .join('\n');
  }

  // Simple colored version with center accent
  return lines
    .map((line, i) => {
      if (i === 2) {
        // Center line - brightest
        return `${ANSI.brightWhite}${line}${ANSI.reset}`;
      }
      return `${ANSI.brightCyan}${line}${ANSI.reset}`;
    })
    .join('\n');
}

/**
 * Render Zero sigil for terminal
 */
export function renderTerminalSigil(options: TerminalSigilOptions = {}): string {
  const { size = 'medium' } = options;

  switch (size) {
    case 'small':
      return renderSmall(options);
    case 'medium':
      return renderMedium(options);
    case 'large':
      return renderLarge(options);
    default:
      return renderMedium(options);
  }
}

/**
 * Render animated sigil (requires terminal support for cursor control)
 */
export async function renderAnimatedSigil(
  options: TerminalSigilOptions = {},
  duration: number = 5000
): Promise<void> {
  const { size = 'medium' } = options;

  // Save cursor position
  process.stdout.write('\x1b[s');

  const frames = [
    renderTerminalSigil({ ...options, gradient: false }),
    renderTerminalSigil({ ...options, gradient: true }),
  ];

  const interval = 500; // ms between frames
  const iterations = Math.floor(duration / interval);

  for (let i = 0; i < iterations; i++) {
    // Restore cursor position
    process.stdout.write('\x1b[u');

    // Clear from cursor down
    process.stdout.write('\x1b[J');

    // Render current frame
    const frame = frames[i % frames.length];
    process.stdout.write(frame);

    await new Promise(resolve => setTimeout(resolve, interval));
  }

  // Final frame
  process.stdout.write('\x1b[u');
  process.stdout.write('\x1b[J');
  process.stdout.write(renderTerminalSigil(options));
  process.stdout.write('\n');
}

/**
 * Get sigil for use in CLI headers/branding
 */
export function getSigilBanner(title?: string): string {
  const sigil = renderTerminalSigil({ size: 'medium', color: true, gradient: true });

  if (!title) {
    return sigil;
  }

  const lines = sigil.split('\n');
  const padding = ' '.repeat(8);

  return [
    lines[0],
    `${lines[1]}${padding}${ANSI.bright}${title}${ANSI.reset}`,
    lines[2],
  ].join('\n');
}

/**
 * Example usage patterns
 */
export const examples = {
  small: () => renderTerminalSigil({ size: 'small' }),
  medium: () => renderTerminalSigil({ size: 'medium', gradient: true }),
  large: () => renderTerminalSigil({ size: 'large', gradient: true }),
  banner: () => getSigilBanner('Zero Agent System'),
  animate: () => renderAnimatedSigil({ size: 'medium' }, 3000),
};

// CLI test if run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('\nZero Sigil Terminal Renderer\n');
  console.log('Small:');
  console.log(examples.small());
  console.log('\nMedium:');
  console.log(examples.medium());
  console.log('\nLarge:');
  console.log(examples.large());
  console.log('\nBanner:');
  console.log(examples.banner());
}
