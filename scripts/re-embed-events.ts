#!/usr/bin/env node
/**
 * Re-embed Events Migration Script
 *
 * Re-generates embeddings for existing events using a specified model.
 * Useful for migrating from legacy models to higher-quality alternatives.
 *
 * Usage:
 *   npm run reembed-events -- --since="2024-01-01" --batch-size=100
 *   node scripts/re-embed-events.js --dry-run
 *   npx tsx scripts/re-embed-events.ts --model=granite-modernbert
 */

import { Mesh } from '../src/core/mesh.js';
import { PGliteBackend } from '../src/storage/pglite.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';
import type { EmbeddingModelType } from '../src/embeddings/types.js';

interface ReembedOptions {
  since?: string;
  before?: string;
  batchSize: number;
  dryRun: boolean;
  model: EmbeddingModelType;
  dataDir?: string;
  verbose: boolean;
}

function parseArgs(): ReembedOptions {
  const args = process.argv.slice(2);
  const options: ReembedOptions = {
    batchSize: 100,
    dryRun: false,
    model: 'granite-modernbert',
    verbose: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    }

    if (arg.startsWith('--since=')) {
      options.since = arg.split('=')[1];
    } else if (arg.startsWith('--before=')) {
      options.before = arg.split('=')[1];
    } else if (arg.startsWith('--batch-size=')) {
      options.batchSize = parseInt(arg.split('=')[1], 10);
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg.startsWith('--model=')) {
      options.model = arg.split('=')[1] as EmbeddingModelType;
    } else if (arg.startsWith('--data-dir=')) {
      options.dataDir = arg.split('=')[1];
    } else if (arg === '--verbose' || arg === '-v') {
      options.verbose = true;
    }
  }

  return options;
}

function printHelp() {
  console.log(`
Re-embed Events Migration Script

Regenerates embeddings for existing events using a specified model.

Usage:
  npm run reembed-events -- [options]
  npx tsx scripts/re-embed-events.ts [options]

Options:
  --since=<date>         Re-embed events after this date (ISO format)
                         Example: --since="2024-01-01"

  --before=<date>        Re-embed events before this date (ISO format)
                         Example: --before="2024-12-31"

  --batch-size=<n>       Process N events at a time (default: 100)
                         Larger = faster but more memory

  --model=<type>         Model to use for embeddings (default: granite-modernbert)
                         Options: granite-modernbert, gte-small, stella-400m, custom

  --data-dir=<path>      Database directory (default: idb://semantic-mesh)

  --dry-run              Show what would be done without making changes

  --verbose, -v          Show detailed progress

  --help, -h             Show this help message

Examples:
  # Re-embed all events from last 7 days
  npm run reembed-events -- --since="$(date -d '7 days ago' -I)"

  # Dry run to preview impact
  npm run reembed-events -- --dry-run

  # Use Stella for maximum quality (slower)
  npm run reembed-events -- --model=stella-400m

  # Custom batch size for large databases
  npm run reembed-events -- --batch-size=500 --verbose

  # Re-embed specific date range
  npm run reembed-events -- --since="2024-01-01" --before="2024-06-30"
`);
}

interface EventRow {
  id: string;
  created_at: Date;
  type: string;
  payload: any;
  path?: string;
  parent_id?: string;
  claimed_by?: string;
  metadata?: any;
  confidence?: number;
}

async function getEventsToReembed(
  mesh: Mesh,
  options: ReembedOptions
): Promise<EventRow[]> {
  const conditions: string[] = ['1=1'];
  const params: any[] = [];

  if (options.since) {
    conditions.push(`created_at >= $${params.length + 1}`);
    params.push(options.since);
  }

  if (options.before) {
    conditions.push(`created_at <= $${params.length + 1}`);
    params.push(options.before);
  }

  const sql = `
    SELECT
      id,
      created_at,
      type,
      payload,
      path,
      parent_id,
      claimed_by,
      metadata,
      confidence
    FROM events
    WHERE ${conditions.join(' AND ')}
    ORDER BY created_at ASC
  `;

  const result = await mesh.query(sql, params);
  return result.rows as EventRow[];
}

async function reembedEvent(
  mesh: Mesh,
  embeddings: LocalEmbeddings,
  event: EventRow,
  verbose: boolean
): Promise<void> {
  // Extract text content for embedding
  const payload = typeof event.payload === 'string'
    ? JSON.parse(event.payload)
    : event.payload;

  const textContent =
    payload.description ||
    payload.query ||
    payload.content ||
    JSON.stringify(payload);

  if (!textContent) {
    if (verbose) {
      console.log(`  Skipping event ${event.id}: No text content`);
    }
    return;
  }

  // Generate new embedding
  const embedding = await embeddings.embed(textContent);

  // Update event with new embedding
  await mesh.query(
    `
    UPDATE events
    SET embedding = $1
    WHERE id = $2
    `,
    [JSON.stringify(embedding), event.id]
  );

  if (verbose) {
    console.log(`  ✓ Re-embedded event ${event.id} (${event.type})`);
  }
}

async function reembedBatch(
  mesh: Mesh,
  embeddings: LocalEmbeddings,
  events: EventRow[],
  batchNum: number,
  totalBatches: number,
  options: ReembedOptions
): Promise<{ success: number; errors: number }> {
  console.log(
    `Processing batch ${batchNum}/${totalBatches} (${events.length} events)...`
  );

  let success = 0;
  let errors = 0;

  for (const event of events) {
    try {
      if (!options.dryRun) {
        await reembedEvent(mesh, embeddings, event, options.verbose);
      } else if (options.verbose) {
        console.log(`  [DRY RUN] Would re-embed event ${event.id} (${event.type})`);
      }
      success++;
    } catch (error) {
      errors++;
      console.error(
        `  ✗ Error re-embedding event ${event.id}:`,
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  return { success, errors };
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  if (minutes > 0) {
    return `${minutes}m ${remainingSeconds}s`;
  }
  return `${seconds}s`;
}

async function main() {
  const options = parseArgs();

  console.log('Re-embedding Events Migration Script');
  console.log('=====================================\n');

  // Initialize embeddings with specified model
  const embeddings = new LocalEmbeddings({
    modelType: options.model,
  });

  const mesh = new Mesh(
    new PGliteBackend(options.dataDir || 'idb://semantic-mesh'),
    embeddings
  );

  console.log('Initializing mesh and embeddings...');
  await mesh.initialize();

  // Get model info
  const modelInfo = embeddings.getModelInfo();
  console.log('\nEmbedding Model Configuration:');
  console.log(`  Model: ${modelInfo.modelName}`);
  console.log(`  Type: ${modelInfo.modelType}`);
  console.log(`  Dimensions: ${modelInfo.dimensions}`);
  if (modelInfo.parameters) {
    console.log(`  Parameters: ${modelInfo.parameters}`);
  }
  console.log(`  Using Transformers: ${modelInfo.usingTransformers}`);

  if (modelInfo.usingFallback) {
    console.warn(`\n⚠️  WARNING: Using fallback embeddings!`);
    console.warn(`  Reason: ${modelInfo.fallbackReason}`);
    console.warn(`  Proceeding will use low-quality hash-based embeddings.`);
    console.warn(`  Press Ctrl+C to cancel, or wait 5 seconds to continue...\n`);
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }

  console.log('\nQuery Configuration:');
  if (options.since) {
    console.log(`  Since: ${options.since}`);
  }
  if (options.before) {
    console.log(`  Before: ${options.before}`);
  }
  console.log(`  Batch Size: ${options.batchSize}`);
  console.log(`  Dry Run: ${options.dryRun}`);
  console.log();

  // Get events to re-embed
  console.log('Querying events...');
  const events = await getEventsToReembed(mesh, options);

  if (events.length === 0) {
    console.log('No events found matching criteria.');
    return;
  }

  console.log(`Found ${events.length.toLocaleString()} events to re-embed\n`);

  if (options.dryRun) {
    console.log('DRY RUN - No changes will be made\n');
  }

  // Process in batches
  const totalBatches = Math.ceil(events.length / options.batchSize);
  let totalSuccess = 0;
  let totalErrors = 0;
  const startTime = Date.now();

  for (let i = 0; i < totalBatches; i++) {
    const batchStart = i * options.batchSize;
    const batchEnd = Math.min(batchStart + options.batchSize, events.length);
    const batch = events.slice(batchStart, batchEnd);

    const { success, errors } = await reembedBatch(
      mesh,
      embeddings,
      batch,
      i + 1,
      totalBatches,
      options
    );

    totalSuccess += success;
    totalErrors += errors;

    // Show progress
    const progress = ((i + 1) / totalBatches) * 100;
    const elapsed = Date.now() - startTime;
    const rate = totalSuccess / (elapsed / 1000);
    const estimated = totalBatches > i + 1
      ? formatDuration((events.length - totalSuccess) / rate * 1000)
      : '0s';

    console.log(
      `  Progress: ${progress.toFixed(1)}% | ` +
      `Rate: ${rate.toFixed(1)} events/sec | ` +
      `ETA: ${estimated}`
    );
  }

  // Summary
  const duration = Date.now() - startTime;
  console.log('\n=====================================');
  console.log('Re-embedding Complete\n');
  console.log(`Total Events: ${events.length.toLocaleString()}`);
  console.log(`  Success: ${totalSuccess.toLocaleString()}`);
  console.log(`  Errors: ${totalErrors.toLocaleString()}`);
  console.log(`Duration: ${formatDuration(duration)}`);
  console.log(`Average Rate: ${(totalSuccess / (duration / 1000)).toFixed(1)} events/sec`);

  if (options.dryRun) {
    console.log('\n[DRY RUN] No changes were made to the database.');
  }

  if (totalErrors > 0) {
    console.log('\n⚠️  Some events failed to re-embed. Review errors above.');
    process.exit(1);
  }
}

// Run script
main().catch((error) => {
  console.error('\n✗ Fatal Error:', error instanceof Error ? error.message : String(error));
  if (error instanceof Error && error.stack) {
    console.error('\nStack Trace:');
    console.error(error.stack);
  }
  process.exit(1);
});
