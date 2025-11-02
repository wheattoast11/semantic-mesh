/**
 * Mesh API Client
 *
 * Handles HTTP requests to the mesh backend
 */

import type { Agent, Task, SystemState, Event } from '../store/meshStore';

const API_BASE = import.meta.env.VITE_MESH_API || 'http://localhost:3000/api';

class MeshClient {
  private baseUrl: string;

  constructor(baseUrl: string = API_BASE) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    });

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }

    return response.json();
  }

  // Agents
  async getAgents(): Promise<Agent[]> {
    return this.request<Agent[]>('/agents');
  }

  async getAgent(id: string): Promise<Agent> {
    return this.request<Agent>(`/agents/${id}`);
  }

  // Tasks
  async getTasks(filter?: 'all' | 'pending' | 'claimed' | 'completed'): Promise<Task[]> {
    const query = filter ? `?filter=${filter}` : '';
    return this.request<Task[]>(`/tasks${query}`);
  }

  async getTask(id: string): Promise<Task> {
    return this.request<Task>(`/tasks/${id}`);
  }

  async emitTask(description: string, options?: {
    priority?: number;
    parent?: string;
    metadata?: Record<string, any>;
  }): Promise<{ id: string }> {
    return this.request<{ id: string }>('/tasks', {
      method: 'POST',
      body: JSON.stringify({ description, ...options }),
    });
  }

  // Events
  async getEvents(limit: number = 100): Promise<Event[]> {
    return this.request<Event[]>(`/events?limit=${limit}`);
  }

  // System
  async getSystemState(): Promise<SystemState> {
    return this.request<SystemState>('/system/state');
  }

  async getHealth(): Promise<{ status: string; uptime: number }> {
    return this.request<{ status: string; uptime: number }>('/health');
  }

  // Query (raw SQL - careful!)
  async query(sql: string, params?: any[]): Promise<any> {
    return this.request<any>('/query', {
      method: 'POST',
      body: JSON.stringify({ sql, params }),
    });
  }
}

export const meshClient = new MeshClient();
