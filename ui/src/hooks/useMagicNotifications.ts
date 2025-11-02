/**
 * useMagicNotifications - React hook for magic notifications
 *
 * Connects to the MagicManager backend and manages notification state
 */

import { useState, useEffect, useCallback } from 'react';
import type { MagicNotification } from '../components/MagicToast';

export function useMagicNotifications() {
  const [notifications, setNotifications] = useState<MagicNotification[]>([]);
  const [stats, setStats] = useState({
    totalNotifications: 0,
    autoOptimizations: 0,
    skillSuggestions: 0,
    errorsRecovered: 0,
  });

  // Connect to backend magic manager via WebSocket or API
  useEffect(() => {
    // TODO: Connect to backend MagicManager
    // For now, this is a placeholder for the connection logic

    // Example WebSocket connection:
    // const ws = new WebSocket('ws://localhost:3000/magic');
    // ws.onmessage = (event) => {
    //   const notification = JSON.parse(event.data);
    //   addNotification(notification);
    // };

    // Return cleanup function
    return () => {
      // ws.close();
    };
  }, []);

  const addNotification = useCallback((notification: MagicNotification) => {
    setNotifications((prev) => [...prev, notification]);

    // Update stats
    setStats((prev) => ({
      ...prev,
      totalNotifications: prev.totalNotifications + 1,
    }));
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  // Demo notifications for testing
  const showDemoNotifications = useCallback(() => {
    // Hardware optimization
    addNotification({
      id: 'demo-1',
      type: 'magic',
      title: 'Zero optimized your kernel',
      message: 'Detected 96GB VRAM and configured optimal settings',
      timestamp: new Date(),
      duration: 8000,
      icon: '⚡',
      actions: [
        {
          label: 'View Details',
          handler: () => console.log('View details clicked'),
          style: 'primary',
        },
        {
          label: 'Undo',
          handler: () => console.log('Undo clicked'),
          style: 'secondary',
        },
      ],
    });

    // Skill suggestion
    setTimeout(() => {
      addNotification({
        id: 'demo-2',
        type: 'info',
        title: 'Install code-review-expert?',
        message: "You've run 5 code review tasks. This skill could help.",
        timestamp: new Date(),
        duration: 10000,
        icon: '💡',
        actions: [
          {
            label: 'Install',
            handler: () => console.log('Install skill clicked'),
            style: 'primary',
          },
          {
            label: 'Learn More',
            handler: () => console.log('Learn more clicked'),
            style: 'secondary',
          },
        ],
      });
    }, 2000);

    // Performance insight
    setTimeout(() => {
      addNotification({
        id: 'demo-3',
        type: 'success',
        title: 'Weekly Performance Summary',
        message: 'Completed 47 tasks this week. Top model: llama-70b (82% success rate)',
        timestamp: new Date(),
        duration: 12000,
        icon: '📊',
        actions: [
          {
            label: 'View Full Report',
            handler: () => console.log('View report clicked'),
            style: 'primary',
          },
        ],
      });
    }, 4000);

    // Error recovery
    setTimeout(() => {
      addNotification({
        id: 'demo-4',
        type: 'warning',
        title: 'Model unavailable',
        message: 'llama-70b unavailable. Trying llama-13b...',
        timestamp: new Date(),
        duration: 8000,
        icon: '⚠️',
        actions: [
          {
            label: 'Use llama-13b',
            handler: () => console.log('Switch model clicked'),
            style: 'primary',
          },
          {
            label: 'Retry',
            handler: () => console.log('Retry clicked'),
            style: 'secondary',
          },
        ],
      });
    }, 6000);
  }, [addNotification]);

  return {
    notifications,
    stats,
    addNotification,
    dismissNotification,
    clearAll,
    showDemoNotifications,
  };
}
