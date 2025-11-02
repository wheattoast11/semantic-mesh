/**
 * Mesh State Management with Zustand
 *
 * Central store for mesh data with real-time WebSocket updates
 */

import { create } from 'zustand';

export interface Agent {
  id: string;
  capabilities: string[];
  created_at: string;
  last_heartbeat: string;
  metadata?: Record<string, any>;
}

export interface Task {
  id: string;
  type: string;
  payload: any;
  created_at: string;
  claimed_by?: string;
  claimed_at?: string;
  parent_id?: string;
  embedding?: number[];
}

export interface SystemState {
  active_agents: number;
  unclaimed_tasks: number;
  claimed_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  avg_claim_time_ms: number;
  avg_completion_time_ms: number;
  system_load: number;
}

export interface Event {
  id: string;
  type: string;
  payload: any;
  created_at: string;
  agent_id?: string;
  parent_id?: string;
}

export interface MeshEntity {
  id: string;
  position: [number, number, number];
  type: 'agent' | 'task' | 'event';
  embedding: number[];
  metadata: Record<string, any>;
  connections: string[];
}

export interface ParticleStream {
  source: string;
  target: string;
  progress: number;
  color: [number, number, number];
}

interface MeshStore {
  // Data
  agents: Agent[];
  tasks: Task[];
  events: Event[];
  systemState: SystemState | null;

  // 3D Visualization
  entities: Map<string, MeshEntity>;
  streams: ParticleStream[];
  selectedEntity: string | null;
  viewMode: string;
  filters: {
    agents: boolean;
    tasks: boolean;
    events: boolean;
  };

  // Connection status
  connected: boolean;
  connecting: boolean;
  error: string | null;

  // Filters
  selectedAgentId: string | null;
  selectedTaskId: string | null;
  eventFilter: string | null;

  // Actions
  setAgents: (agents: Agent[]) => void;
  setTasks: (tasks: Task[]) => void;
  addEvent: (event: Event) => void;
  setSystemState: (state: SystemState) => void;
  setConnected: (connected: boolean) => void;
  setConnecting: (connecting: boolean) => void;
  setError: (error: string | null) => void;
  selectAgent: (id: string | null) => void;
  selectTask: (id: string | null) => void;
  setEventFilter: (filter: string | null) => void;

  // 3D Visualization actions
  setEntities: (entities: Map<string, MeshEntity>) => void;
  addEntity: (entity: MeshEntity) => void;
  setStreams: (streams: ParticleStream[]) => void;
  setSelectedEntity: (id: string | null) => void;
  setViewMode: (mode: string) => void;
  setFilters: (filters: { agents: boolean; tasks: boolean; events: boolean }) => void;

  reset: () => void;
}

const initialState = {
  agents: [],
  tasks: [],
  events: [],
  systemState: null,
  entities: new Map(),
  streams: [],
  selectedEntity: null,
  viewMode: '3d',
  filters: {
    agents: true,
    tasks: true,
    events: true,
  },
  connected: false,
  connecting: false,
  error: null,
  selectedAgentId: null,
  selectedTaskId: null,
  eventFilter: null,
};

export const useMeshStore = create<MeshStore>((set) => ({
  ...initialState,

  setAgents: (agents) => set({ agents }),

  setTasks: (tasks) => set({ tasks }),

  addEvent: (event) => set((state) => ({
    events: [event, ...state.events].slice(0, 1000) // Keep last 1000 events
  })),

  setSystemState: (systemState) => set({ systemState }),

  setConnected: (connected) => set({ connected, connecting: false, error: null }),

  setConnecting: (connecting) => set({ connecting }),

  setError: (error) => set({ error, connecting: false }),

  selectAgent: (selectedAgentId) => set({ selectedAgentId }),

  selectTask: (selectedTaskId) => set({ selectedTaskId }),

  setEventFilter: (eventFilter) => set({ eventFilter }),

  // 3D Visualization actions
  setEntities: (entities) => set({ entities }),

  addEntity: (entity) => set((state) => {
    const newEntities = new Map(state.entities);
    newEntities.set(entity.id, entity);
    return { entities: newEntities };
  }),

  setStreams: (streams) => set({ streams }),

  setSelectedEntity: (selectedEntity) => set({ selectedEntity }),

  setViewMode: (viewMode) => set({ viewMode }),

  setFilters: (filters) => set({ filters }),

  reset: () => set(initialState),
}));
