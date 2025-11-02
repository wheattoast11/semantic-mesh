#!/usr/bin/env node

import('../dist/cli/cli.js').then(({ main }) => {
  main().catch((error) => {
    console.error('Fatal error:', error.message);
    process.exit(1);
  });
}).catch((error) => {
  console.error('Failed to load CLI:', error.message);
  console.error('Make sure to run "npm run build" first');
  process.exit(1);
});
