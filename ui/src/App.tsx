/**
 * Main App Component
 *
 * Sick UI for Semantic Mesh with real-time 3D visualization
 */

import { useEffect } from 'react';
import { MeshObservatory } from './components/MeshObservatory';
import { useMeshWebSocket } from './hooks/useMeshWebSocket';
import { useMeshStore } from './store/meshStore';
import { meshClient } from './api/meshClient';
import './styles/globals.css';

function App() {
  // Connect to real-time WebSocket
  const { isConnecting, error } = useMeshWebSocket();

  // Load initial data
  useEffect(() => {
    async function loadInitialData() {
      try {
        // Fetch initial agents and tasks
        const [agents, tasks, systemState] = await Promise.all([
          meshClient.getAgents(),
          meshClient.getTasks(),
          meshClient.getSystemState(),
        ]);

        useMeshStore.getState().setAgents(agents);
        useMeshStore.getState().setTasks(tasks);
        useMeshStore.getState().setSystemState(systemState);

        // Convert agents and tasks to 3D entities
        // This is a simplified conversion - in production, you'd want to
        // use a proper layout algorithm (force-directed, hierarchical, etc.)
        const entities = new Map();

        agents.forEach((agent, index) => {
          const angle = (index / agents.length) * Math.PI * 2;
          const radius = 5;
          entities.set(agent.id, {
            id: agent.id,
            type: 'agent' as const,
            position: [
              Math.cos(angle) * radius,
              Math.sin(angle) * radius,
              0
            ] as [number, number, number],
            embedding: new Array(384).fill(0), // Would be actual embedding
            metadata: {
              capabilities: agent.capabilities.join(', '),
              last_heartbeat: agent.last_heartbeat,
            },
            connections: []
          });
        });

        tasks.forEach((task, index) => {
          const angle = (index / tasks.length) * Math.PI * 2;
          const radius = 3;
          entities.set(task.id, {
            id: task.id,
            type: 'task' as const,
            position: [
              Math.cos(angle + Math.PI) * radius,
              Math.sin(angle + Math.PI) * radius,
              1
            ] as [number, number, number],
            embedding: task.embedding || new Array(384).fill(0),
            metadata: {
              type: task.type,
              claimed_by: task.claimed_by || 'unclaimed',
            },
            connections: task.claimed_by ? [task.claimed_by] : []
          });
        });

        useMeshStore.getState().setEntities(entities);

      } catch (err) {
        console.error('Failed to load initial data:', err);
      }
    }

    loadInitialData();

    // Poll for updates every 5 seconds (fallback if WebSocket fails)
    const interval = setInterval(loadInitialData, 5000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="w-full h-screen bg-black">
      {/* Connection status banner */}
      {(isConnecting || error) && (
        <div className={`
          absolute top-4 left-1/2 transform -translate-x-1/2 z-50
          px-6 py-3 rounded-full glass
          ${error ? 'border-red-500/50' : 'border-yellow-500/50'}
        `}>
          <div className="flex items-center gap-3">
            {isConnecting && (
              <>
                <div className="w-2 h-2 bg-yellow-400 rounded-full animate-pulse" />
                <span className="text-yellow-400 text-sm font-mono">Connecting to mesh...</span>
              </>
            )}
            {error && (
              <>
                <div className="w-2 h-2 bg-red-400 rounded-full" />
                <span className="text-red-400 text-sm font-mono">{error}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main 3D visualization */}
      <MeshObservatory />

      {/* Sick branding in corner */}
      <div className="absolute top-6 left-1/2 transform -translate-x-1/2 z-10">
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 bg-neon-purple rounded-full animate-pulse-glow" />
          <h1 className="text-2xl font-bold font-mono">
            <span className="text-neon-purple">semantic</span>
            <span className="text-white">-</span>
            <span className="text-neon-green">mesh</span>
          </h1>
          <div className="w-3 h-3 bg-neon-green rounded-full animate-pulse-glow" />
        </div>
        <p className="text-center text-gray-500 text-xs mt-1 font-mono">
          coordination through vibes, not rules
        </p>
      </div>
    </div>
  );
}

export default App;
