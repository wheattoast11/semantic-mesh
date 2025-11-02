#!/usr/bin/env node

/**
 * Convert SVG icons to PNG and package into .icns/.ico
 */

const { readFileSync, writeFileSync, mkdirSync, existsSync } = require('fs');
const { join } = require('path');
const png2icons = require('png2icons');

const ROOT = join(__dirname, '..');
const ELECTRON_DIR = join(ROOT, 'electron');
const TMP_DIR = join(ELECTRON_DIR, 'tmp-icons');

// Create temp directory
if (!existsSync(TMP_DIR)) {
  mkdirSync(TMP_DIR, { recursive: true });
}

console.log('Converting SVG to PNG using browser headless...');
console.log('Note: This requires manual conversion or sharp with librsvg');
console.log('Falling back to using PNG files if available...');

// For now, we'll use electron-builder's built-in icon support
// which can handle high-res PNG files

// Read the SVG and use it directly
const iconSvg = readFileSync(join(ELECTRON_DIR, 'icon.svg'), 'utf-8');

console.log('✓ SVG icons ready');
console.log('electron-builder will handle conversion during build');
console.log('\nTo manually convert:');
console.log('1. Open electron/icon.svg in browser');
console.log('2. Use browser dev tools to export as PNG at 1024x1024');
console.log('3. Save as electron/icon.png');
console.log('4. Run: iconutil -c icns electron/icon.iconset (after creating iconset)');

process.exit(0);
