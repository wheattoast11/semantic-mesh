/**
 * Example: ZeroServer WebSocket Client Test
 *
 * Demonstrates:
 * - Connecting to ZeroServer via WebSocket
 * - Joining a room
 * - Requesting bounded context
 * - Navigation in semantic space
 * - Proper connection lifecycle
 */

import WebSocket from 'ws';

interface WSMessage {
  type: string;
  id?: string;
  roomId?: string;
  data?: any;
  error?: string;
}

class ZeroClient {
  private ws: WebSocket;
  private requestId = 0;
  private pending = new Map<string, { resolve: Function; reject: Function }>();

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.setupHandlers();
  }

  private setupHandlers() {
    this.ws.on('open', () => {
      console.log('✓ Connected to ZeroServer');
    });

    this.ws.on('message', (data: Buffer) => {
      const message: WSMessage = JSON.parse(data.toString());
      console.log('← Received:', message.type, message.id ? `(${message.id})` : '');

      if (message.error) {
        console.error('  Error:', message.error);
        if (message.id && this.pending.has(message.id)) {
          const { reject } = this.pending.get(message.id)!;
          this.pending.delete(message.id);
          reject(new Error(message.error));
        }
        return;
      }

      if (message.id && this.pending.has(message.id)) {
        const { resolve } = this.pending.get(message.id)!;
        this.pending.delete(message.id);
        resolve(message.data);
      }
    });

    this.ws.on('close', () => {
      console.log('✗ Disconnected from ZeroServer');
    });

    this.ws.on('error', (error) => {
      console.error('WebSocket error:', error);
    });
  }

  async waitForConnection(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.ws.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }

      this.ws.once('open', () => resolve());
      this.ws.once('error', (error) => reject(error));
    });
  }

  async send(type: string, data?: any): Promise<any> {
    const id = `req-${++this.requestId}`;
    const message: WSMessage = { type, id, data };

    console.log('→ Sending:', type, `(${id})`);

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });

      this.ws.send(JSON.stringify(message), (error) => {
        if (error) {
          this.pending.delete(id);
          reject(error);
        }
      });

      // Timeout after 10s
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Request ${id} timed out`));
        }
      }, 10000);
    });
  }

  close() {
    this.ws.close();
  }
}

async function main() {
  console.log('ZeroServer WebSocket Client Test\n');
  console.log('Connecting to ws://localhost:7331...\n');

  const client = new ZeroClient('ws://localhost:7331');

  try {
    // Wait for connection
    await client.waitForConnection();

    // Test 1: Join room
    console.log('\n--- Test 1: Join Room ---');
    const joinResult = await client.send('join_room', {
      roomId: 'test-project',
      projectPath: process.cwd(),
    });
    console.log('✓ Joined room:', joinResult.roomId);

    // Test 2: Request bounded context
    console.log('\n--- Test 2: Bounded Context ---');
    const operation = {
      id: 'op-1',
      type: 'read',
      target: 'src/**/*.ts',
      context: 'Find all TypeScript files related to semantic coordination',
      priority: 0.8,
    };
    const contextResult = await client.send('bound_context', { operation });
    console.log('✓ Bounded context received:');
    console.log('  Focus chunks:', contextResult.context.focus.length);
    console.log('  Peripheral chunks:', contextResult.context.peripheral.length);
    console.log('  Aperture:', contextResult.context.aperture);

    // Test 3: Navigate semantic space
    console.log('\n--- Test 3: Navigate ---');
    const from = { x: 0, y: 0, z: 0, entropy: 0.5, relevance: 1.0, confidence: 0.8 };
    const to = { x: 1, y: 1, z: 0, entropy: 0.7, relevance: 0.9, confidence: 0.9 };
    const navResult = await client.send('navigate', { from, to });
    console.log('✓ Navigation path:', navResult.path.length, 'steps');

    // Test 4: Density at coordinate
    console.log('\n--- Test 4: Density ---');
    const densityResult = await client.send('density', {
      coordinate: { x: 0.5, y: 0.5, z: 0, entropy: 0.6, relevance: 0.95, confidence: 0.85 },
    });
    console.log('✓ Density:', densityResult.density);

    // Test 5: Leave room
    console.log('\n--- Test 5: Leave Room ---');
    const leaveResult = await client.send('leave_room');
    console.log('✓ Left room:', leaveResult.roomId);

    console.log('\n✓ All tests passed!\n');
  } catch (error) {
    console.error('\n✗ Test failed:', error);
    process.exit(1);
  } finally {
    client.close();
    // Give time for graceful close
    setTimeout(() => process.exit(0), 500);
  }
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
