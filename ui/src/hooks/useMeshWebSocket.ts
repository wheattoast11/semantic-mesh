/**
 * Real-time WebSocket Hook
 *
 * Connects to mesh WebSocket server for live updates
 */

import { useEffect, useRef } from 'react';
import { useMeshStore } from '../store/meshStore';

const WS_URL = import.meta.env.VITE_MESH_WS || 'ws://localhost:3000/ws';

export function useMeshWebSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let reconnectAttempts = 0;
    const maxReconnectAttempts = 5;
    const baseReconnectDelay = 1000;

    function connect() {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        return;
      }

      useMeshStore.getState().setConnecting(true);
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('🔌 WebSocket connected');
        useMeshStore.getState().setConnected(true);
        reconnectAttempts = 0;
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);

          switch (message.type) {
            case 'agents':
              useMeshStore.getState().setAgents(message.data);
              break;

            case 'tasks':
              useMeshStore.getState().setTasks(message.data);
              break;

            case 'event':
              useMeshStore.getState().addEvent(message.data);
              break;

            case 'system_state':
              useMeshStore.getState().setSystemState(message.data);
              break;

            default:
              console.warn('Unknown message type:', message.type);
          }
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error);
        }
      };

      ws.onerror = (error) => {
        console.error('❌ WebSocket error:', error);
        useMeshStore.getState().setError('WebSocket connection error');
      };

      ws.onclose = () => {
        console.log('🔌 WebSocket disconnected');
        useMeshStore.getState().setConnected(false);
        wsRef.current = null;

        // Exponential backoff reconnection
        if (reconnectAttempts < maxReconnectAttempts) {
          const delay = baseReconnectDelay * Math.pow(2, reconnectAttempts);
          console.log(`Reconnecting in ${delay}ms... (attempt ${reconnectAttempts + 1}/${maxReconnectAttempts})`);

          reconnectTimeoutRef.current = setTimeout(() => {
            reconnectAttempts++;
            connect();
          }, delay);
        } else {
          useMeshStore.getState().setError('Failed to connect after multiple attempts');
        }
      };
    }

    connect();

    // Cleanup
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  return {
    isConnected: useMeshStore((state) => state.connected),
    isConnecting: useMeshStore((state) => state.connecting),
    error: useMeshStore((state) => state.error),
  };
}
