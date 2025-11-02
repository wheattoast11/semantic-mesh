/**
 * Hardware detection test script
 */

import { HardwareDetector, formatCapability, canRunModel, estimatePerformance, getRecommendedModelSizes, getHardwareTier } from './src/hardware/index.js';

async function main() {
  console.log('🔍 Detecting hardware capabilities...\n');

  const detector = new HardwareDetector();
  const capability = await detector.detect();

  // Display raw capability
  console.log('📊 Hardware Capability:');
  console.log(JSON.stringify(capability, null, 2));
  console.log();

  // Display formatted capability
  console.log('📝 Formatted Capability:');
  console.log(formatCapability(capability));
  console.log();

  // Check for special hardware
  console.log('🎯 Special Hardware Detection:');
  console.log(`  Strix Halo: ${detector.isStrixHalo() ? '✅' : '❌'}`);
  console.log(`  Apple Silicon: ${detector.isAppleSilicon() ? '✅' : '❌'}`);
  console.log(`  Optimal VRAM: ${detector.getOptimalVRAM().toFixed(1)}GB`);
  console.log();

  // Model compatibility
  console.log('🤖 Model Compatibility:');
  const modelSizes = [3, 7, 13, 30, 70];
  for (const size of modelSizes) {
    const canRun = canRunModel(capability, size);
    const perf = estimatePerformance(capability, size);
    console.log(`  ${size}B: ${canRun ? '✅' : '❌'} (~${perf} tokens/s)`);
  }
  console.log();

  // Recommended sizes
  const recommended = getRecommendedModelSizes(capability);
  console.log('💡 Recommended Model Sizes:');
  console.log(`  Min: ${recommended.min}GB`);
  console.log(`  Recommended: ${recommended.recommended}GB`);
  console.log(`  Max: ${recommended.max}GB`);
  console.log();

  // Hardware tier
  const tier = getHardwareTier(capability);
  console.log(`🏆 Hardware Tier: ${tier.toUpperCase()}`);
  console.log();

  // Detection errors
  const errors = detector.getErrors();
  if (errors.length > 0) {
    console.log('⚠️  Detection Errors:');
    for (const error of errors) {
      console.log(`  ${error.component}: ${error.error}`);
    }
    console.log();
  }

  console.log('✅ Hardware detection complete!');
}

main().catch((error) => {
  console.error('❌ Error during hardware detection:');
  console.error(error);
  process.exit(1);
});
