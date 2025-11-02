// RoomManager - Multi-tenant room isolation and lifecycle management
import { PGliteStorage } from '../storage/pglite.js';
import type { EmbeddingProvider } from '../embeddings/types.js';
import { Mesh } from './mesh.js';
import type { Event, Agent as AgentType } from './types.js';
import {
  ValidationError,
  StorageError,
  withTimeout,
  withErrorContext,
} from './errors.js';

/**
 * Room configuration for initialization
 */
export interface RoomConfig {
  roomId: string;
  userId?: string;
  projectPath?: string;
  metadata?: Record<string, any>;
}

/**
 * Room metadata with statistics
 */
export interface RoomMetadata {
  roomId: string;
  userId?: string;
  projectPath?: string;
  createdAt: Date;
  lastAccessedAt: Date;
  eventCount: number;
  agentCount: number;
  metadata?: Record<string, any>;
}

/**
 * Exportable room data for backup/migration
 */
export interface RoomData {
  roomId: string;
  metadata: RoomMetadata;
  events: Event[];
  agents: AgentType[];
}

/**
 * Room registry entry stored in global registry database
 */
interface RoomRegistryEntry {
  room_id: string;
  user_id?: string;
  project_path?: string;
  created_at: Date;
  last_accessed_at: Date;
  metadata: Record<string, any>;
}

/**
 * RoomManager manages isolated session databases (rooms)
 * Each room gets a separate PGlite instance with shared schema
 * Provides multi-tenant isolation for semantic-mesh
 */
export class RoomManager {
  private rooms: Map<string, Mesh> = new Map();
  private embeddings: EmbeddingProvider;
  private registryStorage: PGliteStorage | null = null;
  private registryInitialized: boolean = false;

  constructor(embeddings: EmbeddingProvider) {
    this.embeddings = embeddings;
  }

  /**
   * Initialize global room registry database
   */
  private async initializeRegistry(): Promise<void> {
    if (this.registryInitialized) {
      return;
    }

    return withErrorContext(async () => {
      // Create registry database in dedicated location
      this.registryStorage = new PGliteStorage('idb://semantic-mesh-registry');
      await this.registryStorage.initialize();

      // Create registry table if not exists
      await this.registryStorage.exec(`
        CREATE TABLE IF NOT EXISTS room_registry (
          room_id TEXT PRIMARY KEY,
          user_id TEXT,
          project_path TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          metadata JSONB DEFAULT '{}'
        );

        CREATE INDEX IF NOT EXISTS idx_room_registry_user_id ON room_registry(user_id);
        CREATE INDEX IF NOT EXISTS idx_room_registry_last_accessed ON room_registry(last_accessed_at DESC);
      `);

      this.registryInitialized = true;
    }, 'Registry initialization', StorageError);
  }

  /**
   * Create or get existing room
   * @param config - Room configuration
   * @returns Mesh instance for the room
   */
  async getOrCreateRoom(config: RoomConfig): Promise<Mesh> {
    return withErrorContext(async () => {
      const { roomId, userId, projectPath, metadata = {} } = config;

      // Validate roomId
      if (!roomId || typeof roomId !== 'string' || roomId.trim().length === 0) {
        throw new ValidationError('Room ID must be a non-empty string', { roomId });
      }

      // Sanitize roomId for filesystem/database safety
      const sanitizedRoomId = roomId.replace(/[^a-zA-Z0-9-_]/g, '_');

      // Return existing room if already loaded
      if (this.rooms.has(sanitizedRoomId)) {
        await this.updateLastAccessed(sanitizedRoomId);
        return this.rooms.get(sanitizedRoomId)!;
      }

      // Initialize registry if needed
      await this.initializeRegistry();

      // Create new room with isolated database
      const dataDir = `idb://semantic-mesh-room-${sanitizedRoomId}`;
      const storage = new PGliteStorage(dataDir);
      await withTimeout(storage.initialize(), 30000, 'room storage initialization');

      const mesh = new Mesh(storage, this.embeddings, { roomId: sanitizedRoomId });
      await withTimeout(mesh.initialize(), 60000, 'room mesh initialization');

      // Store room metadata in registry
      await this.storeRoomMetadata({
        roomId: sanitizedRoomId,
        userId,
        projectPath,
        metadata,
      });

      this.rooms.set(sanitizedRoomId, mesh);
      return mesh;
    }, 'Room creation', StorageError);
  }

  /**
   * Store or update room metadata in registry
   */
  private async storeRoomMetadata(config: RoomConfig): Promise<void> {
    if (!this.registryStorage) {
      throw new StorageError('Registry not initialized', {});
    }

    await this.registryStorage.query(
      `
      INSERT INTO room_registry (room_id, user_id, project_path, metadata)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (room_id) DO UPDATE
      SET last_accessed_at = CURRENT_TIMESTAMP,
          user_id = EXCLUDED.user_id,
          project_path = EXCLUDED.project_path,
          metadata = EXCLUDED.metadata
      `,
      [
        config.roomId,
        config.userId || null,
        config.projectPath || null,
        JSON.stringify(config.metadata || {}),
      ]
    );
  }

  /**
   * Update last accessed timestamp for room
   */
  private async updateLastAccessed(roomId: string): Promise<void> {
    if (!this.registryStorage) {
      return;
    }

    try {
      await this.registryStorage.query(
        `UPDATE room_registry SET last_accessed_at = CURRENT_TIMESTAMP WHERE room_id = $1`,
        [roomId]
      );
    } catch (error) {
      console.error(`Failed to update last accessed for room ${roomId}:`, error);
      // Non-fatal
    }
  }

  /**
   * List all rooms for a user
   * @param userId - User ID to filter by (optional)
   * @returns Array of room metadata
   */
  async listRooms(userId?: string): Promise<RoomMetadata[]> {
    return withErrorContext(async () => {
      await this.initializeRegistry();

      if (!this.registryStorage) {
        throw new StorageError('Registry not initialized', {});
      }

      // Query registry for rooms
      const query = userId
        ? `SELECT * FROM room_registry WHERE user_id = $1 ORDER BY last_accessed_at DESC`
        : `SELECT * FROM room_registry ORDER BY last_accessed_at DESC`;

      const params = userId ? [userId] : [];
      const result = await this.registryStorage.query<RoomRegistryEntry>(query, params);

      // Enrich with statistics from each room
      const metadata: RoomMetadata[] = [];

      for (const entry of result.rows) {
        const stats = await this.getRoomStatistics(entry.room_id);
        metadata.push({
          roomId: entry.room_id,
          userId: entry.user_id,
          projectPath: entry.project_path,
          createdAt: entry.created_at,
          lastAccessedAt: entry.last_accessed_at,
          eventCount: stats.eventCount,
          agentCount: stats.agentCount,
          metadata: entry.metadata,
        });
      }

      return metadata;
    }, 'List rooms', StorageError);
  }

  /**
   * Get statistics for a room
   */
  private async getRoomStatistics(
    roomId: string
  ): Promise<{ eventCount: number; agentCount: number }> {
    try {
      // Try to get from loaded room first
      const mesh = this.rooms.get(roomId);
      if (mesh) {
        const [eventsResult, agentsResult] = await Promise.all([
          mesh.query('SELECT COUNT(*) as count FROM events WHERE room_id = $1', [roomId]),
          mesh.query('SELECT COUNT(*) as count FROM agents WHERE room_id = $1', [roomId]),
        ]);

        return {
          eventCount: parseInt((eventsResult.rows[0] as any).count) || 0,
          agentCount: parseInt((agentsResult.rows[0] as any).count) || 0,
        };
      }

      // If not loaded, temporarily open the room database
      const dataDir = `idb://semantic-mesh-room-${roomId}`;
      const storage = new PGliteStorage(dataDir);
      await storage.initialize();

      const [eventsResult, agentsResult] = await Promise.all([
        storage.query('SELECT COUNT(*) as count FROM events WHERE room_id = $1', [roomId]),
        storage.query('SELECT COUNT(*) as count FROM agents WHERE room_id = $1', [roomId]),
      ]);

      await storage.close();

      return {
        eventCount: parseInt((eventsResult.rows[0] as any).count) || 0,
        agentCount: parseInt((agentsResult.rows[0] as any).count) || 0,
      };
    } catch (error) {
      console.error(`Failed to get statistics for room ${roomId}:`, error);
      return { eventCount: 0, agentCount: 0 };
    }
  }

  /**
   * Delete a room and all its data (DESTRUCTIVE)
   * @param roomId - Room ID to delete
   */
  async deleteRoom(roomId: string): Promise<void> {
    return withErrorContext(async () => {
      // Validate roomId
      if (!roomId || typeof roomId !== 'string') {
        throw new ValidationError('Room ID must be a non-empty string', { roomId });
      }

      // Close and remove from active rooms
      const mesh = this.rooms.get(roomId);
      if (mesh) {
        await mesh.close();
        this.rooms.delete(roomId);
      }

      // Remove from registry
      await this.initializeRegistry();
      if (this.registryStorage) {
        await this.registryStorage.query(
          `DELETE FROM room_registry WHERE room_id = $1`,
          [roomId]
        );
      }

      // Note: Cannot directly delete IndexedDB from Node.js environment
      // In browser, would use: indexedDB.deleteDatabase(`semantic-mesh-room-${roomId}`)
      // For server environments, this is a no-op (PGlite manages cleanup)
      console.log(`Room ${roomId} deleted from registry. Database files may persist in storage.`);
    }, 'Room deletion', StorageError);
  }

  /**
   * Close a room (but keep data)
   * @param roomId - Room ID to close
   */
  async closeRoom(roomId: string): Promise<void> {
    return withErrorContext(async () => {
      const mesh = this.rooms.get(roomId);
      if (mesh) {
        await mesh.close();
        this.rooms.delete(roomId);
      }
    }, 'Room close', StorageError);
  }

  /**
   * Close all active rooms
   */
  async closeAll(): Promise<void> {
    const closePromises = Array.from(this.rooms.entries()).map(async ([roomId, mesh]) => {
      try {
        await mesh.close();
      } catch (error) {
        console.error(`Failed to close room ${roomId}:`, error);
      }
    });

    await Promise.all(closePromises);
    this.rooms.clear();

    // Close registry
    if (this.registryStorage) {
      await this.registryStorage.close();
      this.registryStorage = null;
      this.registryInitialized = false;
    }
  }

  /**
   * Export room data for backup/migration
   * @param roomId - Room ID to export
   * @returns Room data including events and agents
   */
  async exportRoom(roomId: string): Promise<RoomData> {
    return withErrorContext(async () => {
      // Get or load the room
      const mesh = await this.getOrCreateRoom({ roomId });

      // Export all events and agents for this room
      const [eventsResult, agentsResult, registryResult] = await Promise.all([
        mesh.query('SELECT * FROM events WHERE room_id = $1 ORDER BY created_at ASC', [roomId]),
        mesh.query('SELECT * FROM agents WHERE room_id = $1 ORDER BY created_at ASC', [roomId]),
        this.registryStorage?.query<RoomRegistryEntry>(
          'SELECT * FROM room_registry WHERE room_id = $1',
          [roomId]
        ),
      ]);

      const registryEntry = registryResult?.rows[0];
      const stats = await this.getRoomStatistics(roomId);

      const metadata: RoomMetadata = {
        roomId,
        userId: registryEntry?.user_id,
        projectPath: registryEntry?.project_path,
        createdAt: registryEntry?.created_at || new Date(),
        lastAccessedAt: registryEntry?.last_accessed_at || new Date(),
        eventCount: stats.eventCount,
        agentCount: stats.agentCount,
        metadata: registryEntry?.metadata || {},
      };

      return {
        roomId,
        metadata,
        events: eventsResult.rows as Event[],
        agents: agentsResult.rows as AgentType[],
      };
    }, 'Room export', StorageError);
  }

  /**
   * Import room data from backup
   * @param data - Room data to import
   * @param overwrite - Whether to overwrite existing room data
   */
  async importRoom(data: RoomData, overwrite: boolean = false): Promise<void> {
    return withErrorContext(async () => {
      const { roomId, metadata, events, agents } = data;

      // Validate data
      if (!roomId || !metadata) {
        throw new ValidationError('Invalid room data: missing roomId or metadata', { data });
      }

      // Check if room exists
      await this.initializeRegistry();
      const existingRooms = await this.listRooms();
      const roomExists = existingRooms.some((r) => r.roomId === roomId);

      if (roomExists && !overwrite) {
        throw new ValidationError(
          'Room already exists. Use overwrite=true to replace.',
          { roomId }
        );
      }

      // Create or get room
      const mesh = await this.getOrCreateRoom({
        roomId,
        userId: metadata.userId,
        projectPath: metadata.projectPath,
        metadata: metadata.metadata,
      });

      // Clear existing data if overwriting
      if (overwrite) {
        await mesh.getStorage().transaction(async (tx) => {
          // SECURITY: Use parameterized queries to prevent SQL injection
          await tx.query(`DELETE FROM events WHERE room_id = $1`, [roomId]);
          await tx.query(`DELETE FROM agents WHERE room_id = $1`, [roomId]);
        });
      }

      // Import events and agents
      const storage = mesh.getStorage();
      await storage.transaction(async (tx) => {
        // Import events
        for (const event of events) {
          await tx.query(
            `
            INSERT INTO events (id, created_at, type, room_id, embedding, embedding_cloud,
                                path, parent_id, claimed_by, claimed_at, payload, metadata,
                                trace_id, span_id, duration_estimate, confidence)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
            ON CONFLICT (id) DO NOTHING
            `,
            [
              event.id,
              event.created_at,
              event.type,
              roomId, // Ensure room_id matches
              event.embedding ? JSON.stringify(event.embedding) : null,
              event.embedding_cloud ? JSON.stringify(event.embedding_cloud) : null,
              event.path || null,
              event.parent_id || null,
              event.claimed_by || null,
              event.claimed_at || null,
              JSON.stringify(event.payload),
              event.metadata || null,
              (event as any).trace_id || null,
              (event as any).span_id || null,
              event.duration_estimate ? `[${event.duration_estimate[0]},${event.duration_estimate[1]}]` : null,
              event.confidence || null,
            ]
          );
        }

        // Import agents
        for (const agent of agents) {
          await tx.query(
            `
            INSERT INTO agents (id, created_at, room_id, capabilities, capabilities_description,
                                status, last_heartbeat, metrics, config)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            ON CONFLICT (id) DO NOTHING
            `,
            [
              agent.id,
              agent.created_at,
              roomId, // Ensure room_id matches
              JSON.stringify(agent.capabilities),
              agent.capabilities_description || null,
              agent.status,
              agent.last_heartbeat,
              JSON.stringify(agent.metrics),
              JSON.stringify(agent.config),
            ]
          );
        }
      });

      console.log(`Room ${roomId} imported successfully: ${events.length} events, ${agents.length} agents`);
    }, 'Room import', StorageError);
  }

  /**
   * Get active room count
   */
  getActiveRoomCount(): number {
    return this.rooms.size;
  }

  /**
   * Get active room IDs
   */
  getActiveRoomIds(): string[] {
    return Array.from(this.rooms.keys());
  }
}
