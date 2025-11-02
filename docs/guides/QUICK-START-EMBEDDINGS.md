# Quick Start: Embedding Models

## TL;DR

```typescript
// New default (Granite ModernBERT) - just works
import { LocalEmbeddings } from '@terminals-tech/semantic-mesh';
const embeddings = new LocalEmbeddings();
```

## Model Selection

```typescript
// Granite ModernBERT (default) - Best quality, 8192 context
const embeddings = new LocalEmbeddings({ modelType: 'granite-modernbert' });

// GTE-Small (legacy) - Stable, proven, 512 context
const embeddings = new LocalEmbeddings({ modelType: 'gte-small' });

// Stella 400M (advanced) - Highest quality, slower
const embeddings = new LocalEmbeddings({ modelType: 'stella-400m' });

// Custom model
const embeddings = new LocalEmbeddings({
  modelType: 'custom',
  customModelName: 'your-org/your-model',
  customDimensions: 384
});
```

## Check Model Status

```typescript
const state = await mesh.getSystemState();
console.log(state.embedding_model);
// {
//   type: 'granite-modernbert',
//   name: 'ibm-granite/granite-embedding-small-english-r2',
//   dimensions: 384,
//   using_transformers: true,  // ✓ High quality
//   using_fallback: false       // ✓ Not using hash fallback
// }
```

## Test Compatibility

```bash
npm run test-granite
# Tests if Granite ModernBERT loads correctly
# Exit code 0 = working, 1 = failed
```

## Benchmark Performance

```bash
npm run benchmark-embeddings
# Compares loading time, inference speed, semantic quality
# Exports results to /tmp/embedding-benchmark-*.json
```

## Migrate Existing Data

```bash
# Re-embed all events from last 30 days
npm run reembed-events -- --since="$(date -d '30 days ago' -I)"

# Dry run (no changes)
npm run reembed-events -- --dry-run

# Custom batch size
npm run reembed-events -- --batch-size=500 --verbose
```

## Comparison Table

| Feature | GTE-Small | Granite ModernBERT | Stella 400M |
|---------|-----------|-------------------|-------------|
| **Parameters** | 33M | 47M | 400M |
| **Dimensions** | 384 | 384 | 768→384 |
| **Context** | 512 | 8192 (16x) | 8192 |
| **Load Time** | 3-8s | 5-15s | 30-60s |
| **Memory** | ~180MB | ~250MB | ~2GB |
| **Quality** | Good | Excellent | Best |
| **Speed** | Fast | Fast | Medium |
| **Use Case** | Development | Production | Research |

## Troubleshooting

### Model not loading?

```typescript
const info = embeddings.getModelInfo();
if (info.usingFallback) {
  console.log('Fallback reason:', info.fallbackReason);
  // Solution: Use gte-small until Granite supported
  const fallback = new LocalEmbeddings({ modelType: 'gte-small' });
}
```

### Out of memory?

```bash
# Increase Node heap size
NODE_OPTIONS="--max-old-space-size=4096" node your-app.js

# Or use smaller model
const embeddings = new LocalEmbeddings({ modelType: 'gte-small' });
```

### Slow initialization?

```typescript
// Pre-warm model at startup
await embeddings.init();
console.log('Model loaded, ready for requests');
```

## Documentation

- **Quick Start**: This file
- **Full Migration Guide**: `/docs/EMBEDDING-MIGRATION-GUIDE.md`
- **Technical Details**: `/IMPLEMENTATION-SUMMARY.md`
- **Usage Example**: `/examples/granite-embeddings.ts`

## Support

- **Test compatibility**: `npm run test-granite`
- **Benchmark models**: `npm run benchmark-embeddings`
- **Migration help**: `/docs/EMBEDDING-MIGRATION-GUIDE.md`
- **Issues**: GitHub Issues

---

**Remember**: Zero action required. System automatically uses Granite ModernBERT for better quality. If it doesn't load, falls back to hash embeddings with clear logging. Easy to override to `gte-small` if needed.
