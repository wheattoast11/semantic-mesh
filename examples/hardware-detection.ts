/**
 * Hardware detection example
 * Demonstrates dynamic hardware capability detection for Zero agent
 */

import {
  HardwareDetector,
  formatCapability,
  canRunModel,
  estimatePerformance,
  getRecommendedModelSizes,
  getHardwareTier,
  supportsQuantization,
  getOptimalBatchSize,
} from '../src/index.js';

async function main() {
  console.log('='.repeat(80));
  console.log('Zero Agent - Hardware Detection Demo');
  console.log('='.repeat(80));
  console.log();

  // Initialize detector
  const detector = new HardwareDetector();

  console.log('🔍 Detecting hardware capabilities...');
  const capability = await detector.detect();
  console.log();

  // Display formatted capability
  console.log('📊 Hardware Summary:');
  console.log('-'.repeat(80));
  console.log(formatCapability(capability));
  console.log('-'.repeat(80));
  console.log();

  // Special hardware detection
  console.log('🎯 Hardware Classification:');
  console.log(`  Platform: ${capability.platform}`);
  console.log(`  Strix Halo: ${detector.isStrixHalo() ? '✅ Detected' : '❌ Not detected'}`);
  console.log(`  Apple Silicon: ${detector.isAppleSilicon() ? '✅ Detected' : '❌ Not detected'}`);
  console.log(`  Hardware Tier: ${getHardwareTier(capability).toUpperCase()}`);
  console.log(`  Optimal VRAM: ${detector.getOptimalVRAM().toFixed(1)}GB`);
  console.log();

  // Model compatibility analysis
  console.log('🤖 Model Compatibility Analysis:');
  console.log('-'.repeat(80));
  console.log('Model Size | Compatible | Est. Performance');
  console.log('-'.repeat(80));

  const modelSizes = [
    { name: '3B (Small)', size: 3 },
    { name: '7B (Medium)', size: 7 },
    { name: '13B (Large)', size: 13 },
    { name: '30B (XL)', size: 30 },
    { name: '70B (XXL)', size: 70 },
  ];

  for (const { name, size } of modelSizes) {
    const canRun = canRunModel(capability, size);
    const perf = estimatePerformance(capability, size);
    const batchSize = getOptimalBatchSize(capability, size);

    console.log(
      `${name.padEnd(15)} | ${canRun ? '✅ Yes    ' : '❌ No     '} | ~${perf.toString().padStart(3)} tokens/s (batch: ${batchSize})`
    );
  }
  console.log('-'.repeat(80));
  console.log();

  // Recommended sizes
  const recommended = getRecommendedModelSizes(capability);
  console.log('💡 Recommended Model Sizes:');
  console.log(`  Minimum:     ${recommended.min}GB`);
  console.log(`  Recommended: ${recommended.recommended}GB`);
  console.log(`  Maximum:     ${recommended.max}GB`);
  console.log();

  // Quantization support
  const quant = supportsQuantization(capability);
  console.log('⚙️  Quantization Support:');
  console.log(`  FP16 (half-precision):  ${quant.fp16 ? '✅' : '❌'}`);
  console.log(`  INT8 (8-bit):          ${quant.int8 ? '✅' : '❌'}`);
  console.log(`  INT4 (4-bit GPTQ/AWQ): ${quant.int4 ? '✅' : '❌'}`);
  console.log();

  // Compute runtime details
  if (capability.gpu) {
    console.log('🖥️  GPU Configuration:');
    console.log(`  Vendor: ${capability.gpu.vendor.toUpperCase()}`);
    console.log(`  Model: ${capability.gpu.model}`);
    console.log(`  VRAM: ${capability.gpu.vram.toFixed(1)}GB`);
    if (capability.gpu.compute !== 'none') {
      console.log(`  Runtime: ${capability.gpu.compute.toUpperCase()}`);
      console.log(`  Version: ${capability.gpu.version || 'Unknown'}`);
    }
    if (capability.gpu.architecture) {
      console.log(`  Architecture: ${capability.gpu.architecture}`);
    }
    console.log();
  }

  // Memory configuration
  console.log('💾 Memory Configuration:');
  console.log(`  Total RAM: ${capability.memory.total.toFixed(1)}GB`);
  console.log(`  Available: ${capability.memory.available.toFixed(1)}GB`);
  console.log(`  Unified Memory: ${capability.memory.isUnified ? 'Yes' : 'No'}`);
  console.log();

  // Optimization status
  console.log('⚡ Optimization Status:');
  console.log(`  Supports Optimization: ${capability.optimization.supportsOptimization ? 'Yes' : 'No'}`);
  console.log(`  Optimization Applied: ${capability.optimization.optimizationApplied ? 'Yes' : 'No'}`);
  if (capability.optimization.kernelVersion) {
    console.log(`  Kernel Version: ${capability.optimization.kernelVersion}`);
  }
  console.log();

  // Detection errors
  const errors = detector.getErrors();
  if (errors.length > 0) {
    console.log('⚠️  Detection Warnings:');
    for (const error of errors) {
      console.log(`  ${error.component}: ${error.error}`);
    }
    console.log();
  }

  // Hardware-aware routing recommendations
  console.log('🚀 Routing Recommendations:');
  console.log('-'.repeat(80));

  const tier = getHardwareTier(capability);

  switch (tier) {
    case 'high':
      console.log('  Tier: HIGH-END');
      console.log('  Recommended: Run large models (13B-70B) locally');
      console.log('  Strategy: Local-first with cloud fallback for very large models');
      console.log('  Optimization: Enable all quantization options for maximum throughput');
      break;
    case 'medium':
      console.log('  Tier: MEDIUM');
      console.log('  Recommended: Run medium models (7B-13B) locally');
      console.log('  Strategy: Hybrid - local for common tasks, cloud for complex reasoning');
      console.log('  Optimization: Use INT8 quantization for better memory efficiency');
      break;
    case 'low':
      console.log('  Tier: LOW-END / CPU-ONLY');
      console.log('  Recommended: Use cloud APIs for most tasks');
      console.log('  Strategy: Cloud-first with small local models (3B) for simple tasks');
      console.log('  Optimization: Enable INT4 quantization if GPU available');
      break;
  }

  console.log('-'.repeat(80));
  console.log();

  console.log('✅ Hardware detection complete!');
  console.log('='.repeat(80));
}

main().catch((error) => {
  console.error('❌ Error during hardware detection:');
  console.error(error);
  process.exit(1);
});
