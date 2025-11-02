import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { Observable } from 'rxjs';

// Types
export interface MeshEntity {
  id: string;
  position: [number, number, number];
  type: 'agent' | 'task' | 'event';
  embedding: number[];
  metadata: Record<string, any>;
  connections: string[];
  timestamp: Date;
  status?: 'pending' | 'in_progress' | 'completed' | 'failed';
}

export interface ParticleStream {
  id: string;
  source: string;
  target: string;
  progress: number;
  color: THREE.Color;
  type: 'claim' | 'complete' | 'message' | 'spawn';
}

export interface SystemMetrics {
  eventsPerSecond: number;
  activeAgents: number;
  pendingTasks: number;
  convergence: number;
  systemPotential: number;
  throughput: number[];
  latency: number[];
}

export interface TimeRange {
  start: Date;
  end: Date;
  isLive: boolean;
}

interface MeshState {
  // Core data
  entities: Map<string, MeshEntity>;
  streams: ParticleStream[];
  metrics: SystemMetrics;

  // UI state
  selectedEntity: string | null;
  hoveredEntity: string | null;
  viewMode: 'graph' | '3D' | '2D' | 'timeline';
  filters: {
    agents: boolean;
    tasks: boolean;
    events: boolean;
    connections: boolean;
  };
  timeRange: TimeRange;
  playbackSpeed: number;
  isPlaying: boolean;

  // Semantic search
  searchQuery: string;
  searchResults: string[];
  searchEmbedding: number[] | null;

  // Actions
  setSelectedEntity: (id: string | null) => void;
  setHoveredEntity: (id: string | null) => void;
  setViewMode: (mode: MeshState['viewMode']) => void;
  setFilters: (filters: Partial<MeshState['filters']>) => void;
  setTimeRange: (range: TimeRange) => void;
  setPlaybackSpeed: (speed: number) => void;
  togglePlayback: () => void;

  // Entity operations
  addEntity: (entity: MeshEntity) => void;
  updateEntity: (id: string, updates: Partial<MeshEntity>) => void;
  removeEntity: (id: string) => void;

  // Stream operations
  addStream: (stream: ParticleStream) => void;
  updateStream: (id: string, progress: number) => void;
  removeStream: (id: string) => void;

  // Search operations
  setSearchQuery: (query: string) => void;
  performSemanticSearch: (embedding: number[]) => void;

  // Metrics
  updateMetrics: (metrics: Partial<SystemMetrics>) => void;

  // Time travel
  rewindTo: (timestamp: Date) => void;
  fastForwardTo: (timestamp: Date) => void;
}

// Create store with middleware for subscriptions
export const useStore = create<MeshState>()(
  subscribeWithSelector((set, get) => ({
    // Initial state
    entities: new Map(),
    streams: [],
    metrics: {
      eventsPerSecond: 0,
      activeAgents: 0,
      pendingTasks: 0,
      convergence: 100,
      systemPotential: 0,
      throughput: [],
      latency: []
    },

    // UI state
    selectedEntity: null,
    hoveredEntity: null,
    viewMode: '3D',
    filters: {
      agents: true,
      tasks: true,
      events: true,
      connections: true
    },
    timeRange: {
      start: new Date(Date.now() - 3600000), // 1 hour ago
      end: new Date(),
      isLive: true
    },
    playbackSpeed: 1,
    isPlaying: false,

    // Search state
    searchQuery: '',
    searchResults: [],
    searchEmbedding: null,

    // Actions
    setSelectedEntity: (id) => set({ selectedEntity: id }),
    setHoveredEntity: (id) => set({ hoveredEntity: id }),
    setViewMode: (mode) => set({ viewMode: mode }),
    setFilters: (filters) => set(state => ({
      filters: { ...state.filters, ...filters }
    })),
    setTimeRange: (range) => set({ timeRange: range }),
    setPlaybackSpeed: (speed) => set({ playbackSpeed: speed }),
    togglePlayback: () => set(state => ({ isPlaying: !state.isPlaying })),

    // Entity operations
    addEntity: (entity) => set(state => {
      const newEntities = new Map(state.entities);
      newEntities.set(entity.id, entity);
      return { entities: newEntities };
    }),

    updateEntity: (id, updates) => set(state => {
      const newEntities = new Map(state.entities);
      const existing = newEntities.get(id);
      if (existing) {
        newEntities.set(id, { ...existing, ...updates });
      }
      return { entities: newEntities };
    }),

    removeEntity: (id) => set(state => {
      const newEntities = new Map(state.entities);
      newEntities.delete(id);
      return { entities: newEntities };
    }),

    // Stream operations
    addStream: (stream) => set(state => ({
      streams: [...state.streams, stream]
    })),

    updateStream: (id, progress) => set(state => ({
      streams: state.streams.map(s =>
        s.id === id ? { ...s, progress } : s
      )
    })),

    removeStream: (id) => set(state => ({
      streams: state.streams.filter(s => s.id !== id)
    })),

    // Search operations
    setSearchQuery: (query) => set({ searchQuery: query }),

    performSemanticSearch: (embedding) => {
      const state = get();
      // Calculate cosine similarity with all entities
      const results: Array<{ id: string; similarity: number }> = [];

      state.entities.forEach((entity, id) => {
        const similarity = cosineSimilarity(embedding, entity.embedding);
        results.push({ id, similarity });
      });

      // Sort by similarity and take top 10
      results.sort((a, b) => b.similarity - a.similarity);
      const topResults = results.slice(0, 10).map(r => r.id);

      set({
        searchEmbedding: embedding,
        searchResults: topResults
      });
    },

    // Metrics
    updateMetrics: (metrics) => set(state => ({
      metrics: { ...state.metrics, ...metrics }
    })),

    // Time travel
    rewindTo: (timestamp) => set(state => {
      // Filter entities to only those before timestamp
      const newEntities = new Map();
      state.entities.forEach((entity, id) => {
        if (entity.timestamp <= timestamp) {
          newEntities.set(id, entity);
        }
      });
      return {
        entities: newEntities,
        timeRange: {
          ...state.timeRange,
          end: timestamp,
          isLive: false
        }
      };
    }),

    fastForwardTo: (timestamp) => set(state => ({
      timeRange: {
        ...state.timeRange,
        end: timestamp,
        isLive: timestamp >= new Date()
      }
    }))
  }))
);

// Helper function for cosine similarity
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// WebSocket connection for real-time updates
export class MeshWebSocketClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;

  connect(url: string) {
    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log('[Mesh] WebSocket connected');
        this.reconnectAttempts = 0;
      };

      this.ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        this.handleMessage(data);
      };

      this.ws.onerror = (error) => {
        console.error('[Mesh] WebSocket error:', error);
      };

      this.ws.onclose = () => {
        console.log('[Mesh] WebSocket disconnected');
        this.attemptReconnect(url);
      };
    } catch (error) {
      console.error('[Mesh] Failed to connect:', error);
      this.attemptReconnect(url);
    }
  }

  private attemptReconnect(url: string) {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[Mesh] Max reconnection attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);

    console.log(`[Mesh] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);

    this.reconnectTimer = setTimeout(() => {
      this.connect(url);
    }, delay);
  }

  private handleMessage(data: any) {
    const { type, payload } = data;

    switch (type) {
      case 'entity:add':
        useStore.getState().addEntity(payload);
        break;

      case 'entity:update':
        useStore.getState().updateEntity(payload.id, payload.updates);
        break;

      case 'entity:remove':
        useStore.getState().removeEntity(payload.id);
        break;

      case 'stream:add':
        useStore.getState().addStream(payload);
        break;

      case 'stream:update':
        useStore.getState().updateStream(payload.id, payload.progress);
        break;

      case 'metrics:update':
        useStore.getState().updateMetrics(payload);
        break;

      default:
        console.warn('[Mesh] Unknown message type:', type);
    }
  }

  disconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    if (this.ws) {
      this.ws.close();
    }
  }

  send(type: string, payload: any) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    } else {
      console.warn('[Mesh] WebSocket not connected');
    }
  }
}

// Export singleton instance
export const meshWebSocket = new MeshWebSocketClient();