/**
 * MagicToast - Beautiful notification component
 *
 * Non-intrusive toast notifications with action buttons
 */

import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';

export type MagicNotificationType = 'success' | 'info' | 'warning' | 'magic' | 'error';

export interface MagicAction {
  label: string;
  handler: () => void | Promise<void>;
  style?: 'primary' | 'secondary' | 'danger';
}

export interface MagicNotification {
  id: string;
  type: MagicNotificationType;
  title: string;
  message: string;
  timestamp: Date;
  duration?: number;
  icon?: string;
  actions?: MagicAction[];
  metadata?: Record<string, any>;
}

interface MagicToastProps {
  notification: MagicNotification;
  onDismiss: (id: string) => void;
}

const typeStyles: Record<MagicNotificationType, string> = {
  success: 'bg-green-500/10 border-green-500/50 text-green-100',
  info: 'bg-blue-500/10 border-blue-500/50 text-blue-100',
  warning: 'bg-yellow-500/10 border-yellow-500/50 text-yellow-100',
  error: 'bg-red-500/10 border-red-500/50 text-red-100',
  magic: 'bg-gradient-to-br from-purple-500/10 to-pink-500/10 border-purple-500/50 text-purple-100',
};

const typeIcons: Record<MagicNotificationType, string> = {
  success: '✓',
  info: 'ℹ',
  warning: '⚠',
  error: '✕',
  magic: '✨',
};

const actionStyles = {
  primary: 'bg-white/20 hover:bg-white/30 text-white',
  secondary: 'bg-white/10 hover:bg-white/20 text-white/80',
  danger: 'bg-red-500/20 hover:bg-red-500/30 text-red-100',
};

export function MagicToast({ notification, onDismiss }: MagicToastProps) {
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    if (notification.duration && !isHovered) {
      const timer = setTimeout(() => {
        onDismiss(notification.id);
      }, notification.duration);

      return () => clearTimeout(timer);
    }
  }, [notification.id, notification.duration, isHovered, onDismiss]);

  const handleAction = async (action: MagicAction) => {
    try {
      await action.handler();
      onDismiss(notification.id);
    } catch (error) {
      console.error('Action failed:', error);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 100, scale: 0.95 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 100, scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      className={`
        relative w-96 p-4 rounded-lg border backdrop-blur-md
        ${typeStyles[notification.type]}
        ${notification.type === 'magic' ? 'shadow-xl shadow-purple-500/20' : 'shadow-lg'}
      `}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Close button */}
      <button
        onClick={() => onDismiss(notification.id)}
        className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors"
        aria-label="Dismiss"
      >
        ×
      </button>

      {/* Icon and content */}
      <div className="flex items-start gap-3">
        {/* Icon */}
        <div
          className={`
          flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-full
          ${notification.type === 'magic' ? 'bg-gradient-to-br from-purple-500 to-pink-500 animate-pulse' : 'bg-white/20'}
        `}
        >
          <span className="text-lg">{notification.icon || typeIcons[notification.type]}</span>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-sm mb-1">{notification.title}</h4>
          <p className="text-xs opacity-90 leading-relaxed">{notification.message}</p>

          {/* Actions */}
          {notification.actions && notification.actions.length > 0 && (
            <div className="flex gap-2 mt-3">
              {notification.actions.map((action, idx) => (
                <button
                  key={idx}
                  onClick={() => handleAction(action)}
                  className={`
                    px-3 py-1.5 rounded text-xs font-medium transition-colors
                    ${actionStyles[action.style || 'secondary']}
                  `}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Progress bar for auto-dismiss */}
      {notification.duration && !isHovered && (
        <motion.div
          className="absolute bottom-0 left-0 h-0.5 bg-white/30 rounded-full"
          initial={{ width: '100%' }}
          animate={{ width: '0%' }}
          transition={{ duration: notification.duration / 1000, ease: 'linear' }}
        />
      )}
    </motion.div>
  );
}

interface MagicToastContainerProps {
  notifications: MagicNotification[];
  onDismiss: (id: string) => void;
  maxVisible?: number;
}

export function MagicToastContainer({
  notifications,
  onDismiss,
  maxVisible = 3,
}: MagicToastContainerProps) {
  // Show only the most recent notifications
  const visibleNotifications = notifications.slice(-maxVisible);

  return (
    <div className="fixed bottom-4 right-4 z-50 space-y-3 pointer-events-none">
      <AnimatePresence mode="popLayout">
        {visibleNotifications.map((notification) => (
          <div key={notification.id} className="pointer-events-auto">
            <MagicToast notification={notification} onDismiss={onDismiss} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  );
}
