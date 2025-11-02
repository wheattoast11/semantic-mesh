#!/usr/bin/env node
/**
 * Zero Sigil Animation Generator
 *
 * Generates flipbook-style animation frames for:
 * - Shimmer effect (gradient pulse)
 * - Breathing effect (scale oscillation)
 * - Rotation (slow outer ring rotation)
 * - Particle flow (convergence particles)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AnimationConfig {
  size: number;
  frameCount: number;
  animationType: 'shimmer' | 'breathe' | 'rotate' | 'flow';
  outputDir: string;
}

/**
 * Generate shimmer animation (pulsing gradient)
 */
function generateShimmerFrame(
  size: number,
  frame: number,
  totalFrames: number
): string {
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = size * 0.42;
  const innerRadius = size * 0.08;

  // Oscillate opacity
  const phase = (frame / totalFrames) * Math.PI * 2;
  const opacity = 0.5 + 0.5 * Math.sin(phase);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"
     xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="#0a0a0a" />
  <defs>
    <radialGradient id="shimmerGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" style="stop-color:#00d4ff;stop-opacity:${opacity}" />
      <stop offset="100%" style="stop-color:#ffffff;stop-opacity:${opacity * 0.3}" />
    </radialGradient>
  </defs>
  <g>
    <circle cx="${cx}" cy="${cy}" r="${outerRadius}" fill="none"
            stroke="url(#shimmerGrad)" stroke-width="2" opacity="0.6" />
    ${generateRays(cx, cy, innerRadius, outerRadius, 8, 'url(#shimmerGrad)')}
    <circle cx="${cx}" cy="${cy}" r="${innerRadius * 1.5}" fill="none"
            stroke="#00d4ff" stroke-width="2" />
    <circle cx="${cx}" cy="${cy}" r="${innerRadius * 0.6}" fill="#00d4ff"
            opacity="${opacity}" />
  </g>
</svg>`;

  return svg;
}

/**
 * Generate breathing animation (scale oscillation)
 */
function generateBreatheFrame(
  size: number,
  frame: number,
  totalFrames: number
): string {
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = size * 0.42;
  const innerRadius = size * 0.08;

  // Oscillate scale
  const phase = (frame / totalFrames) * Math.PI * 2;
  const scale = 0.95 + 0.1 * Math.sin(phase);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"
     xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="#0a0a0a" />
  <defs>
    <radialGradient id="breatheGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" style="stop-color:#00d4ff;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#ffffff;stop-opacity:0.3" />
    </radialGradient>
  </defs>
  <g transform="translate(${cx}, ${cy}) scale(${scale}) translate(-${cx}, -${cy})">
    <circle cx="${cx}" cy="${cy}" r="${outerRadius}" fill="none"
            stroke="url(#breatheGrad)" stroke-width="2" opacity="0.6" />
    ${generateRays(cx, cy, innerRadius, outerRadius, 8, 'url(#breatheGrad)')}
    <circle cx="${cx}" cy="${cy}" r="${innerRadius * 1.5}" fill="none"
            stroke="#00d4ff" stroke-width="2" />
    <circle cx="${cx}" cy="${cy}" r="${innerRadius * 0.6}" fill="#00d4ff" />
  </g>
</svg>`;

  return svg;
}

/**
 * Generate rotation animation (outer ring spins)
 */
function generateRotateFrame(
  size: number,
  frame: number,
  totalFrames: number
): string {
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = size * 0.42;
  const innerRadius = size * 0.08;

  // Rotation angle
  const angle = (frame / totalFrames) * 360;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"
     xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="#0a0a0a" />
  <defs>
    <radialGradient id="rotateGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" style="stop-color:#00d4ff;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#ffffff;stop-opacity:0.3" />
    </radialGradient>
  </defs>
  <g>
    <circle cx="${cx}" cy="${cy}" r="${outerRadius}" fill="none"
            stroke="url(#rotateGrad)" stroke-width="2" opacity="0.6" />
    <g transform="rotate(${angle}, ${cx}, ${cy})">
      ${generateRays(cx, cy, innerRadius, outerRadius, 8, 'url(#rotateGrad)')}
      ${generateNodes(cx, cy, outerRadius, 8)}
    </g>
    <circle cx="${cx}" cy="${cy}" r="${innerRadius * 1.5}" fill="none"
            stroke="#00d4ff" stroke-width="2" />
    <circle cx="${cx}" cy="${cy}" r="${innerRadius * 0.6}" fill="#00d4ff" />
  </g>
</svg>`;

  return svg;
}

/**
 * Generate particle flow animation (particles converge to center)
 */
function generateFlowFrame(
  size: number,
  frame: number,
  totalFrames: number
): string {
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = size * 0.42;
  const innerRadius = size * 0.08;

  // Particle progress (0 = outer, 1 = center)
  const progress = frame / totalFrames;

  const particles: string[] = [];
  const particleCount = 8;

  for (let i = 0; i < particleCount; i++) {
    const angle = (i / particleCount) * Math.PI * 2 - Math.PI / 2;
    const currentRadius = outerRadius * (1 - progress) + innerRadius * progress;
    const x = cx + Math.cos(angle) * currentRadius;
    const y = cy + Math.sin(angle) * currentRadius;
    const opacity = 1 - progress * 0.5;

    particles.push(
      `<circle cx="${x}" cy="${y}" r="3" fill="#00d4ff" opacity="${opacity}" />`
    );
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"
     xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="#0a0a0a" />
  <defs>
    <radialGradient id="flowGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" style="stop-color:#00d4ff;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#ffffff;stop-opacity:0.3" />
    </radialGradient>
  </defs>
  <g>
    <circle cx="${cx}" cy="${cy}" r="${outerRadius}" fill="none"
            stroke="url(#flowGrad)" stroke-width="2" opacity="0.6" />
    ${generateRays(cx, cy, innerRadius, outerRadius, 8, 'url(#flowGrad)')}
    ${particles.join('\n    ')}
    <circle cx="${cx}" cy="${cy}" r="${innerRadius * 1.5}" fill="none"
            stroke="#00d4ff" stroke-width="2" />
    <circle cx="${cx}" cy="${cy}" r="${innerRadius * 0.6}" fill="#00d4ff" />
  </g>
</svg>`;

  return svg;
}

/**
 * Helper: Generate radial rays
 */
function generateRays(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  count: number,
  stroke: string
): string {
  const rays: string[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const x1 = cx + Math.cos(angle) * (innerRadius * 2);
    const y1 = cy + Math.sin(angle) * (innerRadius * 2);
    const x2 = cx + Math.cos(angle) * outerRadius;
    const y2 = cy + Math.sin(angle) * outerRadius;

    rays.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="1.5" opacity="0.7" />`
    );
  }

  return rays.join('\n    ');
}

/**
 * Helper: Generate nodes at ray endpoints
 */
function generateNodes(
  cx: number,
  cy: number,
  outerRadius: number,
  count: number
): string {
  const nodes: string[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(angle) * outerRadius;
    const y = cy + Math.sin(angle) * outerRadius;

    nodes.push(`<circle cx="${x}" cy="${y}" r="3" fill="#00d4ff" opacity="0.8" />`);
  }

  return nodes.join('\n      ');
}

/**
 * Generate animation frames
 */
async function generateAnimation(config: AnimationConfig): Promise<void> {
  const { size, frameCount, animationType, outputDir } = config;

  // Create output directory
  const animDir = path.join(outputDir, animationType);
  if (!fs.existsSync(animDir)) {
    fs.mkdirSync(animDir, { recursive: true });
  }

  console.log(`\nGenerating ${animationType} animation (${frameCount} frames)...`);

  for (let i = 0; i < frameCount; i++) {
    let svg: string;

    switch (animationType) {
      case 'shimmer':
        svg = generateShimmerFrame(size, i, frameCount);
        break;
      case 'breathe':
        svg = generateBreatheFrame(size, i, frameCount);
        break;
      case 'rotate':
        svg = generateRotateFrame(size, i, frameCount);
        break;
      case 'flow':
        svg = generateFlowFrame(size, i, frameCount);
        break;
      default:
        throw new Error(`Unknown animation type: ${animationType}`);
    }

    const filename = `frame-${String(i).padStart(4, '0')}.svg`;
    const filepath = path.join(animDir, filename);
    fs.writeFileSync(filepath, svg);

    if (i % 10 === 0) {
      process.stdout.write('.');
    }
  }

  console.log(` ✓ Complete\n`);
}

/**
 * Generate all animation types
 */
async function main() {
  const outputDir = path.join(__dirname, '../electron/animations');

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  console.log('Zero Sigil Animation Generator');
  console.log('==============================\n');

  const animations: AnimationConfig[] = [
    { size: 256, frameCount: 30, animationType: 'shimmer', outputDir },
    { size: 256, frameCount: 60, animationType: 'breathe', outputDir },
    { size: 256, frameCount: 120, animationType: 'rotate', outputDir },
    { size: 256, frameCount: 60, animationType: 'flow', outputDir },
  ];

  for (const config of animations) {
    await generateAnimation(config);
  }

  console.log('✨ All animations generated!\n');
  console.log('Next steps:');
  console.log('1. Convert frames to PNG: npm run anim:convert');
  console.log('2. Create GIF/WebM: npm run anim:package');
  console.log('\nOr use ffmpeg for video conversion:');
  console.log('  ffmpeg -i frame-%04d.png -vf palettegen palette.png');
  console.log('  ffmpeg -i frame-%04d.png -i palette.png output.gif');
}

main().catch(console.error);
