/**
 * Test hardware detection and model discovery
 */

import { HardwareDetector, MLKernelOptimizer } from '../dist/hardware/index.js';
import { ModelScanner, CompatibilityMatcher } from '../dist/discovery/index.js';

async function main() {
  console.log('=== Testing Hardware Detection ===\n');

  // Test 1: Hardware Detection
  const detector = new HardwareDetector();
  const hardware = await detector.detect();

  console.log('Detected Hardware:');
  console.log(`  Platform: ${hardware.platform}`);
  console.log(`  CPU: ${hardware.cpu.vendor} ${hardware.cpu.model} (${hardware.cpu.cores} cores)`);
  console.log(`  CPU AI Enhanced: ${hardware.cpu.isAI}`);

  if (hardware.gpu) {
    console.log(`  GPU: ${hardware.gpu.vendor} ${hardware.gpu.model}`);
    console.log(`  VRAM: ${hardware.gpu.vram}GB`);
    console.log(`  Compute: ${hardware.gpu.compute}${hardware.gpu.version ? ` ${hardware.gpu.version}` : ''}`);
    console.log(`  Architecture: ${hardware.gpu.architecture || 'unknown'}`);
  } else {
    console.log('  GPU: None detected');
  }

  console.log(`  Memory: ${hardware.memory.total}GB total, ${hardware.memory.available}GB available`);
  console.log(`  Unified Memory: ${hardware.memory.isUnified}`);

  if (hardware.optimization) {
    console.log(`  Kernel: ${hardware.optimization.kernelVersion || 'N/A'}`);
    console.log(`  Supports Optimization: ${hardware.optimization.supportsOptimization}`);
    console.log(`  Optimization Applied: ${hardware.optimization.optimizationApplied}`);
  }

  console.log('\n=== Testing Special Hardware Detection ===\n');

  console.log(`Is Strix Halo: ${detector.isStrixHalo()}`);
  console.log(`Is Apple Silicon: ${detector.isAppleSilicon()}`);
  console.log(`Optimal VRAM: ${detector.getOptimalVRAM()}GB`);

  const errors = detector.getErrors();
  if (errors.length > 0) {
    console.log('\nDetection Warnings:');
    errors.forEach(err => {
      console.log(`  - ${err.component}: ${err.error}`);
    });
  }

  console.log('\n=== Testing Kernel Optimizer ===\n');

  const optimizer = new MLKernelOptimizer(hardware);
  const recommendations = optimizer.getRecommendations();

  console.log('Optimization Recommendations:');
  console.log(`  Target VRAM: ${recommendations.targetVRAM}GB`);
  console.log(`  IOMMU: ${recommendations.enableIOMMU ?? 'default'}`);
  console.log(`  CPU Governor: ${recommendations.cpuGovernor || 'default'}`);
  console.log(`  Swappiness: ${recommendations.swappiness ?? 'default'}`);
  console.log(`  Huge Pages: ${recommendations.enableHugePages ?? 'default'}`);

  // Test TTM calculation
  if (hardware.gpu?.vendor === 'amd') {
    const kernelVersion = await optimizer.detectKernelVersion();
    console.log(`\nKernel Version: ${kernelVersion?.full || 'unknown'}`);

    const ttm = optimizer.calculateTTMParameters(recommendations.targetVRAM);
    console.log(`TTM Parameters (${ttm.method}):`);
    console.log(`  pages_limit: ${ttm.pages_limit}`);
    console.log(`  page_pool_size: ${ttm.page_pool_size}`);
  }

  console.log('\n=== Testing Model Discovery ===\n');

  const scanner = new ModelScanner(hardware);

  // Add common local endpoints
  scanner.addEndpoints([
    { url: 'http://localhost:1234', name: 'LMStudio' },
    { url: 'http://localhost:11434', name: 'Ollama' },
    { url: 'http://localhost:8000', name: 'vLLM' },
  ]);

  console.log('Scanning endpoints (this may take a few seconds)...');
  const results = await scanner.scanAll({ timeout: 3000, retries: 1 });

  console.log('\nEndpoint Scan Results:');
  results.forEach(endpoint => {
    const status = endpoint.available ? '✓' : '✗';
    console.log(`  ${status} ${endpoint.name} (${endpoint.url})`);
    if (endpoint.available) {
      console.log(`    Models: ${endpoint.models.length}`);
      endpoint.models.forEach(model => {
        const params = model.parameters ? `${model.parameters}B` : 'unknown size';
        const quant = model.quantization || 'unknown quant';
        const context = model.context_length ? `${model.context_length}` : 'unknown';
        console.log(`      - ${model.id} (${params}, ${quant}, ctx:${context})`);
      });
    } else {
      console.log(`    Error: ${endpoint.error}`);
    }
  });

  const allModels = scanner.getAllModels();
  console.log(`\nTotal discovered models: ${allModels.length}`);

  if (allModels.length > 0) {
    console.log('\n=== Testing Compatibility Matching ===\n');

    const matcher = new CompatibilityMatcher(hardware);

    console.log(`Available Memory: ${matcher.getAvailableMemory()}GB`);

    const matches = matcher.matchAll(allModels);

    console.log('\nModel Compatibility Rankings:');
    matches.slice(0, 5).forEach((match, index) => {
      console.log(`\n${index + 1}. ${match.model.id}`);
      console.log(`   Overall Score: ${match.score.overall.toFixed(1)}/100 (${match.recommendation})`);
      console.log(`   Memory: ${match.score.memory.toFixed(1)}/100 ${match.score.fits ? '✓' : '✗'}`);
      console.log(`   Compute: ${match.score.compute.toFixed(1)}/100`);
      console.log(`   Context: ${match.score.context.toFixed(1)}/100`);
      console.log(`   Performance: ${match.score.performance.toFixed(1)}/100`);
      console.log(`   Reasons: ${match.reasons[0]}`);
      if (match.warnings.length > 0) {
        console.log(`   Warnings: ${match.warnings.join(', ')}`);
      }
    });

    const bestMatch = matcher.getBestMatch(allModels);
    if (bestMatch) {
      console.log(`\nBest Overall Match: ${bestMatch.model.id} (${bestMatch.score.overall.toFixed(1)}/100)`);
    }
  }

  console.log('\n=== Test Complete ===');
}

main().catch(console.error);
