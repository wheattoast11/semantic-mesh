#!/usr/bin/env node
/**
 * Zero Sigil Icon Generator
 *
 * Generates the Zero agent system visual motif at multiple resolutions.
 * The sigil represents:
 * - Center circled dot: Zero convergence, ground state
 * - Radial rays: Semantic pathways, vector dimensions
 * - Outer ring: Agent mesh boundary
 * - Nodes: Individual agents
 * - Arcs: HNSW interconnections
 * - Gradient flow: Temporal convergence
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface SigilConfig {
  size: number;
  strokeWidth: number;
  rayCount: number;
  showNodes: boolean;
  showArcs: boolean;
  gradient: boolean;
  theme: 'dark' | 'light';
}

function generateZeroSigil(config: SigilConfig): string {
  const { size, strokeWidth, rayCount, showNodes, showArcs, gradient, theme } = config;

  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = size * 0.42;
  const innerRadius = size * 0.08;
  const nodeRadius = size * 0.03;

  // Color scheme
  const isDark = theme === 'dark';
  const bgColor = isDark ? '#0a0a0a' : '#fafafa';
  const fgColor = isDark ? '#ffffff' : '#1a1a1a';
  const accentColor = isDark ? '#00d4ff' : '#0099cc';

  // SVG parts
  const defs: string[] = [];
  const elements: string[] = [];

  // Gradient definitions
  if (gradient) {
    defs.push(`
      <radialGradient id="convergenceGradient" cx="50%" cy="50%" r="50%">
        <stop offset="0%" style="stop-color:${accentColor};stop-opacity:1" />
        <stop offset="50%" style="stop-color:${fgColor};stop-opacity:0.8" />
        <stop offset="100%" style="stop-color:${fgColor};stop-opacity:0.3" />
      </radialGradient>

      <radialGradient id="shimmerGradient" cx="50%" cy="50%" r="50%">
        <stop offset="0%" style="stop-color:${accentColor};stop-opacity:1">
          <animate attributeName="stop-opacity" values="1;0.5;1" dur="3s" repeatCount="indefinite" />
        </stop>
        <stop offset="100%" style="stop-color:${fgColor};stop-opacity:0.2" />
      </radialGradient>
    `);
  }

  const strokeColor = gradient ? 'url(#convergenceGradient)' : fgColor;

  // Outer ring
  elements.push(`
    <circle
      cx="${cx}"
      cy="${cy}"
      r="${outerRadius}"
      fill="none"
      stroke="${strokeColor}"
      stroke-width="${strokeWidth}"
      opacity="0.6"
    />
  `);

  // Radial rays
  const rays: string[] = [];
  const nodePositions: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < rayCount; i++) {
    const angle = (i / rayCount) * Math.PI * 2 - Math.PI / 2; // Start from top
    const x1 = cx + Math.cos(angle) * (innerRadius * 2);
    const y1 = cy + Math.sin(angle) * (innerRadius * 2);
    const x2 = cx + Math.cos(angle) * outerRadius;
    const y2 = cy + Math.sin(angle) * outerRadius;

    rays.push(`
      <line
        x1="${x1}"
        y1="${y1}"
        x2="${x2}"
        y2="${y2}"
        stroke="${strokeColor}"
        stroke-width="${strokeWidth * 0.8}"
        opacity="0.7"
      />
    `);

    nodePositions.push({ x: x2, y: y2 });
  }

  elements.push(...rays);

  // Connecting arcs between rays (HNSW structure)
  if (showArcs && rayCount >= 8) {
    const arcRadius = outerRadius * 0.9;

    for (let i = 0; i < rayCount; i++) {
      const nextIndex = (i + 1) % rayCount;
      const angle1 = (i / rayCount) * Math.PI * 2 - Math.PI / 2;
      const angle2 = (nextIndex / rayCount) * Math.PI * 2 - Math.PI / 2;

      const x1 = cx + Math.cos(angle1) * arcRadius;
      const y1 = cy + Math.sin(angle1) * arcRadius;
      const x2 = cx + Math.cos(angle2) * arcRadius;
      const y2 = cy + Math.sin(angle2) * arcRadius;

      const arcPath = `M ${x1},${y1} A ${arcRadius},${arcRadius} 0 0,1 ${x2},${y2}`;

      elements.push(`
        <path
          d="${arcPath}"
          fill="none"
          stroke="${fgColor}"
          stroke-width="${strokeWidth * 0.5}"
          opacity="0.2"
        />
      `);
    }
  }

  // Nodes at ray-ring intersections (agents)
  if (showNodes) {
    for (const pos of nodePositions) {
      elements.push(`
        <circle
          cx="${pos.x}"
          cy="${pos.y}"
          r="${nodeRadius}"
          fill="${strokeColor}"
          opacity="0.8"
        />
      `);
    }
  }

  // Center circled dot (⦿ - the zero convergence point)
  // Outer circle
  elements.push(`
    <circle
      cx="${cx}"
      cy="${cy}"
      r="${innerRadius * 1.5}"
      fill="none"
      stroke="${gradient ? accentColor : fgColor}"
      stroke-width="${strokeWidth * 1.2}"
    />
  `);

  // Inner dot
  elements.push(`
    <circle
      cx="${cx}"
      cy="${cy}"
      r="${innerRadius * 0.6}"
      fill="${gradient ? 'url(#shimmerGradient)' : accentColor}"
    />
  `);

  // Assemble SVG
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"
     xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
  <rect width="${size}" height="${size}" fill="${bgColor}" />
  ${defs.length > 0 ? `<defs>${defs.join('')}</defs>` : ''}
  <g id="zero-sigil">
    ${elements.join('\n    ')}
  </g>
</svg>`;

  return svg;
}

function generateASCIISigil(size: 'small' | 'medium' | 'large'): string {
  switch (size) {
    case 'small':
      return '⦿';

    case 'medium':
      return `  ╲│╱
  ─⦿─
  ╱│╲`;

    case 'large':
      return `    ╲ │ ╱
     ╲│╱
  ─── ⦿ ───
     ╱│╲
    ╱ │ ╲`;

    default:
      return '⦿';
  }
}

function getDetailLevel(size: number): { rayCount: number; showNodes: boolean; showArcs: boolean } {
  if (size <= 32) {
    return { rayCount: 4, showNodes: false, showArcs: false };
  } else if (size <= 64) {
    return { rayCount: 8, showNodes: false, showArcs: false };
  } else if (size <= 128) {
    return { rayCount: 8, showNodes: true, showArcs: false };
  } else if (size <= 256) {
    return { rayCount: 12, showNodes: true, showArcs: false };
  } else {
    return { rayCount: 12, showNodes: true, showArcs: true };
  }
}

// Generate icon set
async function main() {
  const outputDir = path.join(__dirname, '../electron');

  // Create output directory if it doesn't exist
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Standard icon sizes
  const sizes = [16, 32, 64, 128, 256, 512, 1024];

  console.log('Generating Zero Sigil icons...\n');

  // Generate SVG for each size
  for (const size of sizes) {
    const details = getDetailLevel(size);

    const config: SigilConfig = {
      size,
      strokeWidth: Math.max(1, size / 128),
      ...details,
      gradient: size >= 128,
      theme: 'dark',
    };

    const svg = generateZeroSigil(config);
    const filename = `icon-${size}.svg`;
    const filepath = path.join(outputDir, filename);

    fs.writeFileSync(filepath, svg);
    console.log(`✓ Generated ${filename}`);
  }

  // Generate main icon.svg (1024x1024 master)
  const masterConfig: SigilConfig = {
    size: 1024,
    strokeWidth: 8,
    rayCount: 12,
    showNodes: true,
    showArcs: true,
    gradient: true,
    theme: 'dark',
  };

  const masterSvg = generateZeroSigil(masterConfig);
  fs.writeFileSync(path.join(outputDir, 'icon.svg'), masterSvg);
  console.log('✓ Generated icon.svg (master)');

  // Generate light theme variant
  const lightConfig: SigilConfig = { ...masterConfig, theme: 'light' };
  const lightSvg = generateZeroSigil(lightConfig);
  fs.writeFileSync(path.join(outputDir, 'icon-light.svg'), lightSvg);
  console.log('✓ Generated icon-light.svg');

  // Generate ASCII variants
  const asciiDir = path.join(outputDir, 'ascii');
  if (!fs.existsSync(asciiDir)) {
    fs.mkdirSync(asciiDir, { recursive: true });
  }

  fs.writeFileSync(path.join(asciiDir, 'sigil-small.txt'), generateASCIISigil('small'));
  fs.writeFileSync(path.join(asciiDir, 'sigil-medium.txt'), generateASCIISigil('medium'));
  fs.writeFileSync(path.join(asciiDir, 'sigil-large.txt'), generateASCIISigil('large'));
  console.log('✓ Generated ASCII variants');

  console.log('\n✨ Zero Sigil icon generation complete!');
  console.log('\nNext steps:');
  console.log('1. Convert SVGs to PNG: npm run icon:convert');
  console.log('2. Package into .icns/.ico: npm run icon:package');
  console.log('\nOr install sharp and png2icons for automated conversion.');
}

main().catch(console.error);
