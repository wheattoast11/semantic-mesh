# Zero Agent Integration

Production-ready WebSocket coordination server for the "zero" coding agent, built on semantic-mesh infrastructure.

## Overview

The ZeroServer provides real-time semantic coordination for coding agents through:

- **WebSocket Protocol**: Real-time bidirectional communication on port 7331
- **HTTP Endpoints**: Health checks, status monitoring, metrics
- **Multi-tenant Rooms**: Isolated semantic fields per project
- **Semantic Field**: Vector-based code understanding and navigation
- **Production Features**: Heartbeat monitoring, graceful shutdown, auto-cleanup

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        ZeroServer                            │
│  ┌────────────┐  ┌──────────────┐  ┌──────────────────┐    │
│  │   HTTP     │  │  WebSocket   │  │  RoomManager     │    │
│  │  /health   │  │  ws://7331   │  │  - Room A        │    │
│  │  /status   │  │              │  │  - Room B        │    │
│  │  /metrics  │  │  Heartbeat   │  │  - Room C        │    │
│  └────────────┘  └──────────────┘  └──────────────────┘    │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐    │
│  │            MeshSemanticField (per room)             │    │
│  │  - Code indexing                                    │    │
│  │  - Vector similarity search                         │    │
│  │  - Bounded context generation                       │    │
│  │  - Action planning                                  │    │
│  │  - Semantic navigation                              │    │
│  └─────────────────────────────────────────────────────┘    │
│                          ↓                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │                  Mesh + PGlite                      │    │
│  │  - Event storage                                    │    │
│  │  - Vector embeddings (HNSW)                         │    │
│  │  - Dependency graphs                                │    │
│  │  - Transaction safety                               │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
```

## Quick Start

### 1. Start the Server

```typescript
import { ZeroServer } from '@terminals-tech/semantic-mesh/zero';
import { LocalEmbeddings } from '@terminals-tech/semantic-mesh/embeddings';
import { PGliteStorage } from '@terminals-tech/semantic-mesh/storage';

const embeddings = new LocalEmbeddings();
const storageFactory = (roomId: string) =>
  new PGliteStorage({ dataDir: `idb://zero-${roomId}` });

const server = new ZeroServer(embeddings, storageFactory, {
  port: 7331,
  host: '0.0.0.0',
});

await server.start();
```

### 2. Connect a Client

```typescript
import WebSocket from 'ws';

const ws = new WebSocket('ws://localhost:7331');

// Join a room
ws.send(JSON.stringify({
  type: 'join_room',
  id: 'req-1',
  data: {
    roomId: 'my-project',
    projectPath: '/path/to/project'
  }
}));

// Request bounded context
ws.send(JSON.stringify({
  type: 'bound_context',
  id: 'req-2',
  data: {
    operation: {
      id: 'op-1',
      type: 'read',
      target: 'src/**/*.ts',
      context: 'Find authentication logic',
      priority: 0.9
    }
  }
}));
```

## WebSocket Protocol

### Client → Server Messages

#### `join_room`
Join or create a room.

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

#### `bound_context`
Get bounded context for an operation.

```json
{
  "type": "bound_context",
  "id": "req-2",
  "data": {
    "operation": {
      "id": "op-1",
      "type": "read",
      "target": "src/auth/**",
      "context": "Find authentication logic",
      "priority": 0.9
    }
  }
}
```

#### `valid_actions`
Get valid actions for a context.

```json
{
  "type": "valid_actions",
  "id": "req-3",
  "data": {
    "context": { /* BoundedContext */ }
  }
}
```

#### `propagate`
Execute an action and propagate effects.

```json
{
  "type": "propagate",
  "id": "req-4",
  "data": {
    "action": { /* Action */ }
  }
}
```

#### `navigate`
Navigate between semantic coordinates.

```json
{
  "type": "navigate",
  "id": "req-5",
  "data": {
    "from": { "x": 0, "y": 0, "z": 0, "entropy": 0.5, "relevance": 1.0, "confidence": 0.8 },
    "to": { "x": 1, "y": 1, "z": 0, "entropy": 0.7, "relevance": 0.9, "confidence": 0.9 }
  }
}
```

### Server → Client Responses

All responses include the request `id` for correlation:

```json
{
  "type": "bound_context",
  "id": "req-2",
  "data": {
    "context": {
      "focus": [ /* CodeChunk[] */ ],
      "peripheral": [ /* CodeChunk[] */ ],
      "constraints": [ /* Constraint[] */ ],
      "aperture": 0.45,
      "coordinate": { /* SemanticCoordinate */ }
    }
  }
}
```

Errors:

```json
{
  "type": "error",
  "id": "req-2",
  "error": "Error message"
}
```

## HTTP Endpoints

### Health Check
```bash
curl http://localhost:7331/health
```

Response:
```json
{
  "status": "healthy",
  "uptime": 123.45,
  "timestamp": "2025-10-30T12:00:00.000Z"
}
```

### Status
```bash
curl http://localhost:7331/status
```

Response:
```json
{
  "status": "running",
  "rooms": 3,
  "connections": 5,
  "roomDetails": [
    {
      "roomId": "project-a",
      "createdAt": "2025-10-30T11:00:00.000Z",
      "lastActivity": "2025-10-30T12:00:00.000Z",
      "projectPath": "/path/to/project-a",
      "active": true
    }
  ]
}
```

### Metrics
```bash
curl http://localhost:7331/metrics
```

Response:
```json
{
  "rooms": {
    "total": 3,
    "active": 2,
    "inactive": 1
  },
  "connections": {
    "total": 5,
    "alive": 4,
    "dead": 1
  },
  "uptime": 123.45
}
```

## Configuration

```typescript
interface ZeroServerConfig {
  port?: number;              // Default: 7331
  host?: string;              // Default: '0.0.0.0'
  heartbeatInterval?: number; // Default: 30000 (30s)
  heartbeatTimeout?: number;  // Default: 60000 (60s)
  maxRooms?: number;          // Default: 100
  autoCleanupMs?: number;     // Default: 1800000 (30min)
  enableLogging?: boolean;    // Default: true
}
```

## Room Management

Rooms are automatically:
- **Created** on first `join_room` request
- **Isolated** with separate Mesh instances and room_id
- **Cleaned up** after 30 minutes of inactivity
- **Closed** gracefully on server shutdown

### Manual Room Management

```typescript
// Get room info
const info = roomManager.getRoomInfo('my-project');

// List all rooms
const rooms = roomManager.listRooms();

// Close a specific room
await roomManager.closeRoom('my-project');

// Close all rooms
await roomManager.closeAllRooms();
```

## Semantic Field Operations

### Bounded Context
Generate a token-aware context window for an operation:

```typescript
const context = await field.bound_context(operation);
// context.focus: <2k tokens (high relevance)
// context.peripheral: <8k tokens (connected code)
// context.constraints: Type, dependency, semantic constraints
```

### Valid Actions
Derive possible actions from context:

```typescript
const actions = await field.valid_actions(context);
// Sorted by: (priority × confidence) / log(tokens)
```

### Propagate Effects
Execute an action and track changes:

```typescript
const effects = await field.propagate(action);
// effects.modified, effects.added, effects.removed
// effects.tokens_used, effects.propagated
```

### Navigate Semantic Space
Interpolate path through semantic coordinates:

```typescript
const path = field.navigate(from, to);
// Returns 10-step linear interpolation
```

### Measure Density & Curvature
Analyze semantic field properties:

```typescript
const density = field.density(coordinate);
const curvature = field.curvature(coordinate);
```

## Heartbeat Monitoring

The server uses ping/pong heartbeats to detect dead connections:

1. Every 30s, server sends WebSocket `ping`
2. Client must respond with `pong` (automatic in most clients)
3. If no `pong` received within 60s, connection is terminated
4. Dead connections are cleaned up automatically

## Graceful Shutdown

The server handles `SIGTERM` and `SIGINT` signals:

1. Stop accepting new connections
2. Close all WebSocket connections
3. Save room state to Mesh
4. Close all room Mesh instances
5. Close HTTP server
6. Exit cleanly

```typescript
// Programmatic shutdown
await server.stop();
```

## Production Considerations

### Security
- Add authentication/authorization layer
- Validate room access permissions
- Rate limit requests per client
- Sanitize file paths in operations

### Scaling
- Use Redis for cross-server room coordination
- Add load balancer for horizontal scaling
- Monitor memory usage per room
- Implement room quota limits

### Monitoring
- Add OpenTelemetry tracing
- Track WebSocket message rates
- Monitor room creation/destruction
- Alert on high error rates

### Persistence
- Configure PGlite data directory
- Backup room databases periodically
- Implement room state snapshots
- Add disaster recovery procedures

## Examples

See `examples/` directory:
- `zero-server.ts` - Start server
- `zero-client-test.ts` - WebSocket client integration test

## License

MIT
