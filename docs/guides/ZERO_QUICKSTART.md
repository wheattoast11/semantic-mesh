# ZeroServer Quick Start Guide

## Installation

```bash
# Install dependencies (ws library already added)
npm install

# Build the project
npm run build
```

## Start the Server

### Option 1: Using npm script
```bash
npm run example:zero-server
```

### Option 2: Programmatically
```typescript
import { ZeroServer } from './src/zero/server.js';
import { LocalEmbeddings } from './src/embeddings/local.js';
import { PGliteStorage } from './src/storage/pglite.js';

const embeddings = new LocalEmbeddings();
const storageFactory = (roomId: string) =>
  new PGliteStorage({ dataDir: `idb://zero-${roomId}` });

const server = new ZeroServer(embeddings, storageFactory, {
  port: 7331,
  host: '0.0.0.0',
});

await server.start();
console.log('ZeroServer running on ws://localhost:7331');
```

## Test the Server

### Health Check
```bash
curl http://localhost:7331/health
# {"status":"healthy","uptime":123.45,"timestamp":"2025-10-30T12:00:00.000Z"}
```

### Status Check
```bash
curl http://localhost:7331/status
# Shows active rooms and connections
```

### WebSocket Client Test
```bash
npm run example:zero-client
```

## WebSocket Client (Node.js)

```typescript
import WebSocket from 'ws';

const ws = new WebSocket('ws://localhost:7331');

ws.on('open', () => {
  // Join a room
  ws.send(JSON.stringify({
    type: 'join_room',
    id: 'req-1',
    data: {
      roomId: 'my-project',
      projectPath: process.cwd()
    }
  }));
});

ws.on('message', (data) => {
  const response = JSON.parse(data.toString());
  console.log('Received:', response);
});
```

## WebSocket Client (Browser)

```javascript
const ws = new WebSocket('ws://localhost:7331');

ws.onopen = () => {
  // Join a room
  ws.send(JSON.stringify({
    type: 'join_room',
    id: 'req-1',
    data: {
      roomId: 'my-project',
      projectPath: '/path/to/project'
    }
  }));
};

ws.onmessage = (event) => {
  const response = JSON.parse(event.data);
  console.log('Received:', response);
};
```

## Common Operations

### 1. Join a Room
```json
{
  "type": "join_room",
  "id": "req-1",
  "data": {
    "roomId": "my-project",
    "projectPath": "/path/to/project"
  }
}
```

### 2. Get Bounded Context
```json
{
  "type": "bound_context",
  "id": "req-2",
  "data": {
    "operation": {
      "id": "op-1",
      "type": "read",
      "target": "src/**/*.ts",
      "context": "Find authentication logic",
      "priority": 0.9
    }
  }
}
```

### 3. Get Valid Actions
```json
{
  "type": "valid_actions",
  "id": "req-3",
  "data": {
    "context": { /* BoundedContext from previous call */ }
  }
}
```

### 4. Navigate Semantic Space
```json
{
  "type": "navigate",
  "id": "req-4",
  "data": {
    "from": { "x": 0, "y": 0, "z": 0, "entropy": 0.5, "relevance": 1.0, "confidence": 0.8 },
    "to": { "x": 1, "y": 1, "z": 0, "entropy": 0.7, "relevance": 0.9, "confidence": 0.9 }
  }
}
```

## Configuration

### Server Config
```typescript
{
  port: 7331,                    // WebSocket port
  host: '0.0.0.0',              // Bind address
  heartbeatInterval: 30000,      // 30s ping interval
  heartbeatTimeout: 60000,       // 60s before dead
  maxRooms: 100,                 // Max concurrent rooms
  autoCleanupMs: 1800000,        // 30min cleanup
  enableLogging: true            // Console logging
}
```

## Monitoring

### Check Active Rooms
```bash
curl http://localhost:7331/status | jq '.roomDetails'
```

### Check Metrics
```bash
curl http://localhost:7331/metrics | jq
```

### Programmatic Status
```typescript
const status = server.getStatus();
console.log('Running:', status.running);
console.log('Rooms:', status.rooms);
console.log('Connections:', status.connections);
```

## Shutdown

### Graceful Shutdown (Ctrl+C)
The server handles SIGTERM and SIGINT signals automatically:
1. Stops accepting connections
2. Closes all WebSocket connections
3. Saves room state
4. Exits cleanly

### Programmatic Shutdown
```typescript
await server.stop();
```

## Troubleshooting

### Port Already in Use
```bash
# Find process using port 7331
lsof -i :7331

# Kill process
kill -9 <PID>
```

### Connection Timeout
- Check firewall settings
- Verify port 7331 is open
- Check server logs for errors

### Room Limit Reached
- Increase `maxRooms` in config
- Close inactive rooms manually
- Reduce `autoCleanupMs` for faster cleanup

## Next Steps

1. Read full documentation: `src/zero/README.md`
2. Review implementation: `ZERO_SERVER_IMPLEMENTATION.md`
3. Check examples: `examples/zero-*.ts`
4. Integrate with your agent

## Files Reference

```
src/zero/
├── server.ts              - Main ZeroServer class
├── room-manager.ts        - Multi-tenant room management
├── mesh-semantic-field.ts - Semantic field operations
├── index.ts               - Public exports
└── README.md              - Full documentation

examples/
├── zero-server.ts         - Server startup example
└── zero-client-test.ts    - Client integration test
```

## Support

- GitHub Issues: Report bugs or request features
- Documentation: `src/zero/README.md`
- Examples: `examples/zero-*.ts`
