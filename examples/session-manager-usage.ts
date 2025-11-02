/**
 * SessionManager Usage Example
 *
 * Demonstrates session lifecycle management for ZeroServer
 */

import { SessionManager } from '../src/zero/session-manager.js';
import { RoomManager } from '../src/core/room-manager.js';
import { LocalEmbeddings } from '../src/embeddings/local.js';

async function main() {
  console.log('=== SessionManager Example ===\n');

  // 1. Setup
  const embeddings = new LocalEmbeddings();
  await embeddings.init();

  const roomManager = new RoomManager(embeddings);
  const sessionManager = new SessionManager(roomManager, {
    idleTimeout: 5 * 60 * 1000, // 5 minutes for demo
    cleanupInterval: 1 * 60 * 1000, // 1 minute for demo
    autoCleanup: true,
  });

  await sessionManager.initialize();
  console.log('✓ SessionManager initialized\n');

  // 2. Create new session
  console.log('Creating session...');
  const session = await sessionManager.createSession({
    userId: 'user-123',
    projectPath: '/path/to/project',
    metadata: { description: 'Example coding session' },
  });

  console.log('✓ Session created:', {
    id: session.id,
    userId: session.userId,
    roomId: session.roomId,
    status: session.status,
  });
  console.log();

  // 3. Resume session
  console.log('Resuming session...');
  const resumed = await sessionManager.resumeSession(session.id);
  console.log('✓ Session resumed:', {
    id: resumed.id,
    status: resumed.status,
    lastAccessed: resumed.last_accessed,
  });
  console.log();

  // 4. Export session
  console.log('Exporting session snapshot...');
  const snapshot = await sessionManager.exportSession(session.id);
  console.log('✓ Session exported:', {
    version: snapshot.version,
    exportedAt: snapshot.exported_at,
    eventCount: snapshot.room.events.length,
    agentCount: snapshot.room.agents.length,
  });
  console.log();

  // 5. List sessions
  console.log('Listing sessions for user...');
  const sessions = await sessionManager.listSessions('user-123');
  console.log('✓ Found sessions:', sessions.length);
  for (const s of sessions) {
    console.log(`  - ${s.id}: ${s.status} (last: ${s.last_accessed})`);
  }
  console.log();

  // 6. Close session
  console.log('Closing session...');
  await sessionManager.closeSession(session.id);
  const closedSession = await sessionManager.getSessionMetadata(session.id);
  console.log('✓ Session closed:', {
    id: closedSession?.id,
    status: closedSession?.status,
  });
  console.log();

  // 7. Archive session
  console.log('Archiving session...');
  await sessionManager.archiveSession(session.id);
  const archivedSession = await sessionManager.getSessionMetadata(session.id);
  console.log('✓ Session archived:', {
    id: archivedSession?.id,
    status: archivedSession?.status,
  });
  console.log();

  // 8. Import session (creates new ID)
  console.log('Importing session from snapshot...');
  const newSessionId = await sessionManager.importSession(snapshot);
  console.log('✓ Session imported with new ID:', newSessionId);
  console.log();

  // 9. Cleanup
  console.log('Shutting down...');
  await sessionManager.shutdown();
  await roomManager.closeAll();
  console.log('✓ Shutdown complete\n');

  console.log('=== Example Complete ===');
}

main().catch((error) => {
  console.error('Error:', error);
  process.exit(1);
});
