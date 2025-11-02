# Hardware Detection Module

Dynamic hardware capability detection for Zero agent, enabling hardware-aware model routing without hardcoding.

## Overview

The hardware detection module automatically detects local hardware capabilities including:
- Platform (Linux, macOS, Windows)
- CPU (AMD Ryzen AI Max, Apple Silicon, Intel, generic)
- GPU (AMD with ROCm, NVIDIA with CUDA, Apple Metal)
- Memory (total RAM, available VRAM, unified memory detection)
- Compute runtimes (ROCm version, CUDA version, Metal support)

## Quick Start

```typescript
import { HardwareDetector } from '@terminals-tech/semantic-mesh';

const detector = new HardwareDetector();
const capability = await detector.detect();

console.log(capability);
// {
//   platform: 'darwin',
//   cpu: { vendor: 'apple', model: 'M1 Max', cores: 10, isAI: false },
//   gpu: { vendor: 'apple', model: 'Apple M1 Max', ... },
//   memory: { total: 32, available: 27, isUnified: true },
//   ...
// }
```

## Special Hardware Detection

### AMD Strix Halo

Detects AMD Ryzen AI Max processors with integrated Radeon 806xS GPU and gfx1151 architecture:

```typescript
if (detector.isStrixHalo()) {
  console.log('Strix Halo detected!');
  const optimalVRAM = detector.getOptimalVRAM(); // Up to 96GB on 128GB systems
}
```

### Apple Silicon

Detects Apple M1/M2/M3/M4 processors with unified memory:

```typescript
if (detector.isAppleSilicon()) {
  console.log('Apple Silicon detected!');
  // Unified memory - up to 80% can be used as VRAM
}
```

## Capability Assessment

### Model Compatibility

Check if hardware can run a specific model size:

```typescript
import { canRunModel } from '@terminals-tech/semantic-mesh';

const capability = await detector.detect();
const canRun7B = canRunModel(capability, 7); // 7GB model
const canRun70B = canRunModel(capability, 70); // 70GB model
```

### Performance Estimation

Estimate inference performance in tokens/second:

```typescript
import { estimatePerformance } from '@terminals-tech/semantic-mesh';

const perf = estimatePerformance(capability, 7); // ~47 tokens/s on M1 Max
```

### Recommended Sizes

Get recommended model sizes for your hardware:

```typescript
import { getRecommendedModelSizes } from '@terminals-tech/semantic-mesh';

const sizes = getRecommendedModelSizes(capability);
// { min: 3, recommended: 13, max: 20 }
```

## Hardware Tiers

Classify hardware into tiers for routing decisions:

```typescript
import { getHardwareTier } from '@terminals-tech/semantic-mesh';

const tier = getHardwareTier(capability);
// 'high' | 'medium' | 'low'

switch (tier) {
  case 'high':
    // Run large models (13B-70B) locally
    break;
  case 'medium':
    // Run medium models (7B-13B) locally, cloud for larger
    break;
  case 'low':
    // Cloud-first with small local models (3B)
    break;
}
```

## Quantization Support

Check supported quantization levels:

```typescript
import { supportsQuantization } from '@terminals-tech/semantic-mesh';

const quant = supportsQuantization(capability);
// { fp16: true, int8: true, int4: false }
```

## Optimal Batch Size

Get optimal batch size for inference:

```typescript
import { getOptimalBatchSize } from '@terminals-tech/semantic-mesh';

const batchSize = getOptimalBatchSize(capability, 7); // 7GB model
```

## Formatting

Display hardware info in human-readable format:

```typescript
import { formatCapability } from '@terminals-tech/semantic-mesh';

console.log(formatCapability(capability));
// Platform: darwin
// CPU: M1 Max (10 cores)
// GPU: Apple M1 Max (0.0GB VRAM)
// Compute: METAL macOS 26.0.1
// ...
```

## Compute Runtime Detection

The module automatically detects available compute runtimes:

### AMD ROCm

```bash
# Detected if rocm-smi is available
rocm-smi --version
rocm-smi --showproductname
```

### NVIDIA CUDA

```bash
# Detected if nvidia-smi is available
nvidia-smi --version
nvidia-smi --query-gpu=name,memory.total --format=csv
```

### Apple Metal

Automatically detected on macOS with Apple Silicon or AMD GPUs.

## Error Handling

Detection errors are recorded but don't fail the entire process:

```typescript
const capability = await detector.detect();
const errors = detector.getErrors();

if (errors.length > 0) {
  console.warn('Detection warnings:', errors);
  // [{ component: 'ROCm', error: 'Command not found', fallback: true }]
}
```

## Platform Support

| Platform | CPU Detection | GPU Detection | Compute Runtime |
|----------|---------------|---------------|-----------------|
| Linux    | ✅            | ✅            | ROCm, CUDA      |
| macOS    | ✅            | ✅            | Metal           |
| Windows  | ✅            | ✅            | CUDA            |

## Example: Hardware-Aware Model Router

```typescript
import {
  HardwareDetector,
  getHardwareTier,
  canRunModel
} from '@terminals-tech/semantic-mesh';

class ModelRouter {
  private capability: HardwareCapability;

  async initialize() {
    const detector = new HardwareDetector();
    this.capability = await detector.detect();
  }

  async selectModel(task: string): Promise<ModelConfig> {
    const tier = getHardwareTier(this.capability);

    // Complex reasoning task
    if (task.includes('complex') || task.includes('reasoning')) {
      if (tier === 'high' && canRunModel(this.capability, 70)) {
        return { provider: 'local', model: 'llama-70b', quantization: 'int4' };
      }
      return { provider: 'cloud', model: 'claude-opus-4' };
    }

    // Medium tasks
    if (tier === 'high' || tier === 'medium') {
      return { provider: 'local', model: 'llama-13b', quantization: 'int8' };
    }

    // Simple tasks
    if (tier === 'medium' && canRunModel(this.capability, 7)) {
      return { provider: 'local', model: 'llama-7b', quantization: 'fp16' };
    }

    return { provider: 'cloud', model: 'claude-haiku-3-5' };
  }
}
```

## Architecture Detection

### AMD GPU Architecture

Detects specific GPU architectures like gfx1151 (Strix Halo):

```typescript
capability.gpu?.architecture // 'gfx1151', 'gfx900', 'gfx906', etc.
```

### NVIDIA Compute Capability

Detects NVIDIA compute capability (sm_XX):

```typescript
capability.gpu?.architecture // 'sm_89' (RTX 4090), 'sm_86' (RTX 3090), etc.
```

### Apple GPU Generation

Detects Apple Silicon generation:

```typescript
capability.gpu?.architecture // 'apple-m1', 'apple-m2', 'apple-m3', 'apple-m4'
```

## Dependencies

- `systeminformation`: Cross-platform hardware detection
- `os`: Node.js built-in for platform/CPU info
- `child_process`: For executing detection commands (rocm-smi, nvidia-smi)

## Performance

Hardware detection is fast (typically < 500ms) and can be cached:

```typescript
class CachedDetector {
  private cache: HardwareCapability | null = null;
  private detector = new HardwareDetector();

  async get(): Promise<HardwareCapability> {
    if (!this.cache) {
      this.cache = await this.detector.detect();
    }
    return this.cache;
  }

  invalidate() {
    this.cache = null;
  }
}
```

## Testing

Run the example to see detection in action:

```bash
npm run build
npx tsx examples/hardware-detection.ts
```

Or use the simple test script:

```bash
npx tsx test-hardware.ts
```

## Future Enhancements

Potential improvements for future versions:

- [ ] TPU detection (Google Cloud TPU)
- [ ] Intel Arc GPU detection
- [ ] AMD RDNA3/CDNA architecture details
- [ ] Power consumption estimation
- [ ] Thermal headroom detection
- [ ] Multi-GPU support
- [ ] Memory bandwidth measurement
- [ ] PCIe bandwidth detection
