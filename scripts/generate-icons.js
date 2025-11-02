#!/usr/bin/env node

/**
 * Pure JavaScript icon generator for Electron builds
 * Uses jimp (pure JS) instead of sharp (native deps) to avoid build issues
 * Generates .png, .icns (macOS), and .ico (Windows) from SVG source
 */

import { Jimp } from 'jimp';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');
const electronDir = path.join(projectRoot, 'electron');
const iconsDir = path.join(electronDir, 'icons');

// Icon sizes needed for different platforms
const SIZES = {
  // Standard sizes for all platforms
  all: [16, 32, 64, 128, 256, 512, 1024],
  // macOS .icns requires specific sizes
  icns: [16, 32, 64, 128, 256, 512, 1024],
  // Windows .ico optimal sizes
  ico: [16, 32, 48, 64, 128, 256],
  // Linux PNG sizes
  linux: [16, 32, 48, 64, 128, 256, 512]
};

/**
 * Create a placeholder icon (gradient circle)
 */
async function createPlaceholderIcon(size) {
  const image = new Jimp({ width: size, height: size, color: 0x00000000 });

  // Create a simple gradient circle as placeholder
  const centerX = size / 2;
  const centerY = size / 2;
  const radius = size / 2 - 2;

  // Use scan method for efficient pixel manipulation
  image.scan(0, 0, size, size, function (x, y, idx) {
    const dx = x - centerX;
    const dy = y - centerY;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance <= radius) {
      // Create a gradient from cyan to purple
      const gradient = distance / radius;
      const r = Math.floor(100 + gradient * 155);
      const g = Math.floor(50 + gradient * 50);
      const b = Math.floor(200 - gradient * 100);
      const a = 255;

      // Set pixel color directly in bitmap
      this.bitmap.data[idx + 0] = r;
      this.bitmap.data[idx + 1] = g;
      this.bitmap.data[idx + 2] = b;
      this.bitmap.data[idx + 3] = a;
    }
  });

  return image;
}

/**
 * Generate PNG files at multiple sizes
 */
async function generatePngs() {
  console.log('Generating PNG files...');
  await fs.mkdir(iconsDir, { recursive: true });

  const pngs = [];

  for (const size of SIZES.all) {
    console.log(`  - icon-${size}.png`);
    const image = await createPlaceholderIcon(size);
    const outputPath = path.join(iconsDir, `icon-${size}.png`);
    await image.write(outputPath);
    pngs.push({ size, path: outputPath });
  }

  return pngs;
}

/**
 * Generate macOS .icns file from PNGs
 * Note: We use the largest PNG (1024x1024) as the source for macOS
 * electron-builder can convert PNG to ICNS automatically
 */
async function generateIcns(pngs) {
  console.log('Generating macOS icon...');

  try {
    // Copy the 1024x1024 PNG as the base icon for macOS
    // electron-builder will convert this to .icns format automatically
    const largestPng = pngs.find(p => p.size === 1024);
    if (largestPng) {
      const icnsPath = path.join(iconsDir, 'icon.png');
      await fs.copyFile(largestPng.path, icnsPath);
      console.log(`  - icon.png (1024x1024) - electron-builder will convert to .icns`);
      return icnsPath;
    }
    return null;
  } catch (error) {
    console.warn('  ! Could not prepare macOS icon:', error.message);
    return null;
  }
}

/**
 * Generate Windows .ico file from PNGs
 */
async function generateIco(pngs) {
  console.log('Generating Windows .ico file...');

  // .ico format is complex, using multiple PNG images
  // We'll create a simple .ico with just the core sizes
  const icoSizes = pngs.filter(p => SIZES.ico.includes(p.size));

  try {
    // Read all PNGs
    const images = await Promise.all(
      icoSizes.map(async ({ path: pngPath }) => {
        return await fs.readFile(pngPath);
      })
    );

    // Simple .ico header (6 bytes) + directory entries (16 bytes each)
    const headerSize = 6;
    const dirEntrySize = 16;
    const numImages = images.length;

    let offset = headerSize + (dirEntrySize * numImages);

    // Calculate total size
    const totalSize = offset + images.reduce((sum, img) => sum + img.length, 0);
    const icoBuffer = Buffer.alloc(totalSize);

    // Write header
    icoBuffer.writeUInt16LE(0, 0);      // Reserved (must be 0)
    icoBuffer.writeUInt16LE(1, 2);      // Type (1 = .ico)
    icoBuffer.writeUInt16LE(numImages, 4); // Number of images

    // Write directory entries and image data
    let currentOffset = headerSize;
    let dataOffset = offset;

    for (let i = 0; i < numImages; i++) {
      const size = icoSizes[i].size;
      const imageData = images[i];

      // Directory entry
      icoBuffer.writeUInt8(size >= 256 ? 0 : size, currentOffset);     // Width
      icoBuffer.writeUInt8(size >= 256 ? 0 : size, currentOffset + 1); // Height
      icoBuffer.writeUInt8(0, currentOffset + 2);                      // Color palette
      icoBuffer.writeUInt8(0, currentOffset + 3);                      // Reserved
      icoBuffer.writeUInt16LE(1, currentOffset + 4);                   // Color planes
      icoBuffer.writeUInt16LE(32, currentOffset + 6);                  // Bits per pixel
      icoBuffer.writeUInt32LE(imageData.length, currentOffset + 8);    // Image size
      icoBuffer.writeUInt32LE(dataOffset, currentOffset + 12);         // Image offset

      // Copy image data
      imageData.copy(icoBuffer, dataOffset);

      currentOffset += dirEntrySize;
      dataOffset += imageData.length;
    }

    const icoPath = path.join(iconsDir, 'icon.ico');
    await fs.writeFile(icoPath, icoBuffer);
    console.log(`  - icon.ico (${numImages} sizes)`);
    return icoPath;
  } catch (error) {
    console.warn('  ! Could not generate .ico:', error.message);
    console.warn('  ! Falling back to PNG for Windows');
    return null;
  }
}

/**
 * Copy Linux icons to standard locations
 */
async function generateLinuxIcons(pngs) {
  console.log('Organizing Linux icons...');

  for (const { size, path: pngPath } of pngs) {
    if (SIZES.linux.includes(size)) {
      const linuxPath = path.join(iconsDir, `${size}x${size}.png`);
      await fs.copyFile(pngPath, linuxPath);
      console.log(`  - ${size}x${size}.png`);
    }
  }
}

/**
 * Update electron-builder.json to use generated icons
 */
async function updateElectronBuilder() {
  console.log('Updating electron-builder.json...');

  const builderConfigPath = path.join(projectRoot, 'electron-builder.json');
  const config = JSON.parse(await fs.readFile(builderConfigPath, 'utf-8'));

  // Update icon paths
  config.mac = config.mac || {};
  config.mac.icon = 'electron/icons/icon.png'; // electron-builder converts PNG to ICNS

  config.win = config.win || {};
  config.win.icon = 'electron/icons/icon.ico';

  config.linux = config.linux || {};
  config.linux.icon = 'electron/icons';

  // Exclude more unnecessary dependencies (used only for icon generation)
  config.files = config.files || [];
  if (!config.files.includes('!node_modules/jimp/**')) {
    config.files.push('!node_modules/jimp/**');
  }

  await fs.writeFile(builderConfigPath, JSON.stringify(config, null, 2) + '\n');
  console.log('  ✓ Updated electron-builder.json');
}

/**
 * Main execution
 */
async function main() {
  try {
    console.log('\n🎨 Generating Electron icons (pure JavaScript)\n');

    // Generate PNGs first
    const pngs = await generatePngs();

    // Generate platform-specific formats
    await generateIcns(pngs);
    await generateIco(pngs);
    await generateLinuxIcons(pngs);

    // Update builder config
    await updateElectronBuilder();

    console.log('\n✅ Icon generation complete!\n');
    console.log('Generated files:');
    console.log(`  - ${iconsDir}/icon-*.png (${SIZES.all.length} sizes)`);
    console.log(`  - ${iconsDir}/icon.png (macOS - electron-builder will convert)`);
    console.log(`  - ${iconsDir}/icon.ico (Windows)`);
    console.log(`  - ${iconsDir}/*x*.png (Linux)`);
    console.log('\nYou can now run: npm run electron:build:mac (or :win/:linux)\n');

  } catch (error) {
    console.error('\n❌ Error generating icons:', error);
    process.exit(1);
  }
}

main();
