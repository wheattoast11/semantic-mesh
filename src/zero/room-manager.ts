/**
 * RoomManager - Multi-tenant room coordination for zero server
 *
 * Manages isolated semantic fields per project/room, with lifecycle management
 * and automatic cleanup.
 */

import { Mesh } from '../core/mesh.js';
import type { EmbeddingProvider } from '../embeddings/types.js';
import { MeshSemanticField } from './mesh-semantic-field.js';
import { StorageError } from '../core/errors.js';

export interface RoomConfig {
  projectPath?: string;
  autoCleanupMs?: number; // Auto-cleanup after inactivity (default: 30min)
  maxRooms?: number; // Maximum concurrent rooms (default: 100)
}

export interface RoomInfo {
  roomId: string;
  createdAt: Date;
  lastActivity: Date;
  projectPath?: string;
  active: boolean;
}

/**
 * RoomManager - Manages isolated semantic fields per room
 *
 * Each room gets its own:
 * - Mesh instance (with room_id isolation)
 * - MeshSemanticField instance
 * - Project-specific code index
 */
export class RoomManager {
  private rooms: Map<string, {
    field: MeshSemanticField;
    mesh: Mesh;
    info: RoomInfo;
  }> = new Map();

  private embeddings: EmbeddingProvider;
  private config: Required<RoomConfig>;
  private cleanupInterval?: NodeJS.Timeout;

  constructor(embeddings: EmbeddingProvider, config: RoomConfig = {}) {
    this.embeddings = embeddings;
    this.config = {
      projectPath: config.projectPath || process.cwd(),
      autoCleanupMs: config.autoCleanupMs || 30 * 60 * 1000, // 30 minutes
      maxRooms: config.maxRooms || 100,
    };

    // Start periodic cleanup
    this.startCleanup();
  }

  /**
   * Get or create a room's semantic field
   */
  async getOrCreateRoom(
    roomId: string,
    storageFactory: (roomId: string) => any,
    projectPath?: string
  ): Promise<MeshSemanticField> {
    // Check if room exists
    if (this.rooms.has(roomId)) {
      const room = this.rooms.get(roomId)!;
      room.info.lastActivity = new Date();
      room.info.active = true;
      return room.field;
    }

    // Check room limit
    if (this.rooms.size >= this.config.maxRooms) {
      throw new StorageError(
        `Room limit reached (${this.config.maxRooms}). Close inactive rooms.`,
        { roomId, currentRooms: this.rooms.size }
      );
    }

    // Create new room
    const storage = storageFactory(roomId);
    const mesh = new Mesh(storage, this.embeddings, { roomId });
    await mesh.initialize();

    const field = new MeshSemanticField(mesh, this.embeddings);

    // Initialize with project if provided
    if (projectPath) {
      await field.initialize(projectPath);
    }

    // Schedule auto-consolidation for this room
    await this.scheduleConsolidation(mesh, roomId);

    const info: RoomInfo = {
      roomId,
      createdAt: new Date(),
      lastActivity: new Date(),
      projectPath,
      active: true,
    };

    this.rooms.set(roomId, { field, mesh, info });

    console.log(`Created room: ${roomId} (total: ${this.rooms.size})`);

    return field;
  }

  /**
   * Get room info
   */
  getRoomInfo(roomId: string): RoomInfo | null {
    const room = this.rooms.get(roomId);
    return room ? room.info : null;
  }

  /**
   * List all rooms
   */
  listRooms(): RoomInfo[] {
    return Array.from(this.rooms.values()).map((room) => room.info);
  }

  /**
   * Close a specific room
   */
  async closeRoom(roomId: string): Promise<boolean> {
    const room = this.rooms.get(roomId);
    if (!room) {
      return false;
    }

    try {
      await room.mesh.close();
      this.rooms.delete(roomId);
      console.log(`Closed room: ${roomId} (remaining: ${this.rooms.size})`);
      return true;
    } catch (error) {
      console.error(`Error closing room ${roomId}:`, error);
      return false;
    }
  }

  /**
   * Close all rooms
   */
  async closeAllRooms(): Promise<void> {
    const closePromises = Array.from(this.rooms.keys()).map((roomId) =>
      this.closeRoom(roomId)
    );
    await Promise.all(closePromises);
  }

  /**
   * Periodic cleanup of inactive rooms
   */
  private startCleanup(): void {
    this.cleanupInterval = setInterval(() => {
      this.cleanupInactiveRooms();
    }, 60 * 1000); // Check every minute
  }

  private async cleanupInactiveRooms(): Promise<void> {
    const now = Date.now();
    const toClose: string[] = [];
    const roomEntries = Array.from(this.rooms.entries());

    for (const [roomId, room] of roomEntries) {
      const inactiveMs = now - room.info.lastActivity.getTime();
      if (inactiveMs > this.config.autoCleanupMs) {
        toClose.push(roomId);
      }
    }

    if (toClose.length > 0) {
      console.log(`Cleaning up ${toClose.length} inactive rooms...`);
      for (const roomId of toClose) {
        await this.closeRoom(roomId);
      }
    }
  }

  /**
   * Schedule memory consolidation for a room
   * Runs every hour to detect patterns and generate training examples
   */
  private async scheduleConsolidation(mesh: Mesh, roomId: string): Promise<void> {
    try {
      const { ConsolidationService } = await import('../memory/consolidation.js');

      const consolidation = new ConsolidationService(mesh, this.embeddings, {
        autoScheduleEnabled: true,
        consolidationThreshold: 50, // Run after 50 completed tasks
        minSuccessRate: 0.7,
        dbscanEpsilon: 0.15,
        lookbackLimit: 1000
      });

      // Schedule periodic consolidation (every hour)
      const intervalId = setInterval(async () => {
        try {
          console.log(`[Room ${roomId}] Running memory consolidation...`);
          const result = await consolidation.consolidate();

          if (result.rippleCount > 0) {
            console.log(`[Room ${roomId}] Consolidated ${result.rippleCount} ripples into ${result.exampleCount} training examples`);
          }
        } catch (error: any) {
          console.warn(`[Room ${roomId}] Consolidation failed:`, error.message);
        }
      }, 60 * 60 * 1000); // Every hour

      // Store interval for cleanup
      const room = this.rooms.get(roomId);
      if (room) {
        (room as any).consolidationInterval = intervalId;
      }

      console.log(`[Room ${roomId}] Memory consolidation scheduled (hourly)`);

    } catch (error: any) {
      console.warn(`[Room ${roomId}] Could not schedule consolidation:`, error.message);
    }
  }

  /**
   * Stop cleanup and close all rooms
   */
  async shutdown(): Promise<void> {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = undefined;
    }

    // Clear consolidation intervals
    for (const [roomId, room] of this.rooms.entries()) {
      if ((room as any).consolidationInterval) {
        clearInterval((room as any).consolidationInterval);
      }
    }

    await this.closeAllRooms();
  }
}
