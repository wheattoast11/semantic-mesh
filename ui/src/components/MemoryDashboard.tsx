/**
 * Memory Dashboard - Real-time visualization of memory management
 *
 * Features:
 * - Memory pool usage visualization (semantic, agent_state, model_context, skill_code)
 * - GC statistics and history
 * - VRAM pressure monitoring
 * - Memory tier breakdown (hot/warm/cold/disk)
 * - Action history timeline
 */

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type {
  GCStats,
  VRAMStatus,
  MemoryPoolStats,
  PressureAction,
} from '../../../src/runtime/index.js';

interface MemoryDashboardProps {
  /** Fetch interval in milliseconds (default: 1000 = 1s) */
  refreshInterval?: number;
  /** Callback to fetch memory stats */
  onFetchStats: () => Promise<{
    gc: GCStats;
    vram: VRAMStatus;
    pools: MemoryPoolStats;
  }>;
  /** Callback to fetch action history */
  onFetchActions?: () => Promise<PressureAction[]>;
  /** Callback to trigger manual GC */
  onForceGC?: () => Promise<{ freed_mb: number; chunks_removed: number }>;
}

export function MemoryDashboard({
  refreshInterval = 1000,
  onFetchStats,
  onFetchActions,
  onForceGC,
}: MemoryDashboardProps) {
  const [gcStats, setGCStats] = useState<GCStats | null>(null);
  const [vramStatus, setVRAMStatus] = useState<VRAMStatus | null>(null);
  const [poolStats, setPoolStats] = useState<MemoryPoolStats | null>(null);
  const [actions, setActions] = useState<PressureAction[]>([]);
  const [isGCRunning, setIsGCRunning] = useState(false);

  // Fetch stats periodically
  useEffect(() => {
    const fetchData = async () => {
      try {
        const stats = await onFetchStats();
        setGCStats(stats.gc);
        setVRAMStatus(stats.vram);
        setPoolStats(stats.pools);
      } catch (error) {
        console.error('Failed to fetch memory stats:', error);
      }

      if (onFetchActions) {
        try {
          const actionHistory = await onFetchActions();
          setActions(actionHistory);
        } catch (error) {
          console.error('Failed to fetch action history:', error);
        }
      }
    };

    fetchData();
    const interval = setInterval(fetchData, refreshInterval);

    return () => clearInterval(interval);
  }, [refreshInterval, onFetchStats, onFetchActions]);

  // Handle manual GC trigger
  const handleForceGC = async () => {
    if (!onForceGC || isGCRunning) return;

    setIsGCRunning(true);
    try {
      const result = await onForceGC();
      console.log(`GC completed: freed ${result.freed_mb.toFixed(2)}MB, removed ${result.chunks_removed} chunks`);
    } catch (error) {
      console.error('Manual GC failed:', error);
    } finally {
      setIsGCRunning(false);
    }
  };

  if (!gcStats || !vramStatus || !poolStats) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-400">Loading memory dashboard...</div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 bg-gray-900 text-white">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Memory Management Dashboard</h2>
        {onForceGC && (
          <button
            onClick={handleForceGC}
            disabled={isGCRunning}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              isGCRunning
                ? 'bg-gray-600 cursor-not-allowed'
                : 'bg-purple-600 hover:bg-purple-700'
            }`}
          >
            {isGCRunning ? 'Running GC...' : 'Force GC'}
          </button>
        )}
      </div>

      {/* VRAM Pressure Status */}
      <VRAMPressureCard status={vramStatus} />

      {/* Memory Pools Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <MemoryPoolCard
          name="Semantic Memory"
          allocation={poolStats.semantic}
          color="purple"
        />
        <MemoryPoolCard
          name="Agent State"
          allocation={poolStats.agent_state}
          color="green"
        />
        <MemoryPoolCard
          name="Model Context"
          allocation={poolStats.model_context}
          color="blue"
        />
        <MemoryPoolCard
          name="Skill Code"
          allocation={poolStats.skill_code}
          color="orange"
        />
      </div>

      {/* GC Statistics */}
      <GCStatsCard stats={gcStats} />

      {/* Total Memory Usage */}
      <TotalMemoryCard pools={poolStats} />

      {/* Action History Timeline */}
      {actions.length > 0 && <ActionHistoryTimeline actions={actions} />}
    </div>
  );
}

// VRAM Pressure Status Card
function VRAMPressureCard({ status }: { status: VRAMStatus }) {
  const pressureColors = {
    low: 'bg-green-500',
    medium: 'bg-yellow-500',
    high: 'bg-orange-500',
    critical: 'bg-red-500',
  };

  const pressureColor = pressureColors[status.pressure];

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-6 rounded-lg bg-gray-800 border border-gray-700"
    >
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold">VRAM Pressure</h3>
        <span
          className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${pressureColor}`}
        >
          {status.pressure}
        </span>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-gray-400">Usage</span>
          <span>{status.percentage.toFixed(1)}%</span>
        </div>
        <div className="w-full h-2 bg-gray-700 rounded-full overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${status.percentage}%` }}
            className={`h-full ${pressureColor}`}
          />
        </div>
        <div className="flex justify-between text-xs text-gray-400">
          <span>
            {status.used.toFixed(2)} GB / {status.total.toFixed(2)} GB
          </span>
          <span>{status.available.toFixed(2)} GB available</span>
        </div>
      </div>
    </motion.div>
  );
}

// Memory Pool Card
function MemoryPoolCard({
  name,
  allocation,
  color,
}: {
  name: string;
  allocation: { used: number; total: number; percentage: number; protected: boolean; tier: string };
  color: string;
}) {
  const colorClasses = {
    purple: 'bg-purple-500',
    green: 'bg-green-500',
    blue: 'bg-blue-500',
    orange: 'bg-orange-500',
  }[color];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="p-4 rounded-lg bg-gray-800 border border-gray-700"
    >
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-semibold">{name}</h4>
        {allocation.protected && (
          <span className="px-2 py-0.5 text-xs bg-yellow-600 rounded">Protected</span>
        )}
      </div>

      <div className="space-y-2">
        <div className="text-2xl font-bold">{allocation.percentage.toFixed(0)}%</div>
        <div className="w-full h-1.5 bg-gray-700 rounded-full overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${allocation.percentage}%` }}
            className={`h-full ${colorClasses}`}
          />
        </div>
        <div className="text-xs text-gray-400">
          {(allocation.used / (1024 * 1024)).toFixed(1)} MB / {(allocation.total / (1024 * 1024)).toFixed(1)} MB
        </div>
        <div className="text-xs text-gray-500">Tier: {allocation.tier}</div>
      </div>
    </motion.div>
  );
}

// GC Statistics Card
function GCStatsCard({ stats }: { stats: GCStats }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-6 rounded-lg bg-gray-800 border border-gray-700"
    >
      <h3 className="text-lg font-semibold mb-4">Garbage Collector Statistics</h3>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatItem label="Total Chunks" value={stats.total_chunks} />
        <StatItem label="Protected" value={stats.protected_chunks} color="yellow" />
        <StatItem label="Evictable" value={stats.evictable_chunks} color="purple" />
        <StatItem label="GC Cycles" value={stats.gc_count} color="green" />
      </div>

      <div className="mt-4 pt-4 border-t border-gray-700">
        <div className="grid grid-cols-2 gap-4">
          <StatItem
            label="Total Memory"
            value={`${(stats.total_bytes / (1024 * 1024)).toFixed(2)} MB`}
          />
          <StatItem
            label="Freed"
            value={`${(stats.freed_bytes / (1024 * 1024)).toFixed(2)} MB`}
            color="green"
          />
          <StatItem label="Chunks Removed" value={stats.chunks_removed} color="red" />
          <StatItem
            label="Last GC"
            value={stats.last_gc ? new Date(stats.last_gc).toLocaleTimeString() : 'Never'}
          />
        </div>
      </div>
    </motion.div>
  );
}

// Total Memory Usage Card
function TotalMemoryCard({ pools }: { pools: MemoryPoolStats }) {
  const total = pools.total;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-6 rounded-lg bg-gray-800 border border-gray-700"
    >
      <h3 className="text-lg font-semibold mb-4">Total Memory Usage</h3>

      <div className="flex items-center justify-between mb-2">
        <span className="text-3xl font-bold">{total.percentage.toFixed(1)}%</span>
        <span className="text-gray-400">
          {(total.used / (1024 * 1024)).toFixed(2)} MB / {(total.budget / (1024 * 1024)).toFixed(2)} MB
        </span>
      </div>

      <div className="w-full h-4 bg-gray-700 rounded-full overflow-hidden">
        <div className="h-full flex">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${(pools.semantic.used / total.budget) * 100}%` }}
            className="bg-purple-500"
          />
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${(pools.agent_state.used / total.budget) * 100}%` }}
            className="bg-green-500"
          />
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${(pools.model_context.used / total.budget) * 100}%` }}
            className="bg-blue-500"
          />
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${(pools.skill_code.used / total.budget) * 100}%` }}
            className="bg-orange-500"
          />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
        <div className="flex items-center">
          <div className="w-3 h-3 bg-purple-500 rounded mr-2" />
          <span>Semantic</span>
        </div>
        <div className="flex items-center">
          <div className="w-3 h-3 bg-green-500 rounded mr-2" />
          <span>Agent State</span>
        </div>
        <div className="flex items-center">
          <div className="w-3 h-3 bg-blue-500 rounded mr-2" />
          <span>Model Context</span>
        </div>
        <div className="flex items-center">
          <div className="w-3 h-3 bg-orange-500 rounded mr-2" />
          <span>Skill Code</span>
        </div>
      </div>
    </motion.div>
  );
}

// Action History Timeline
function ActionHistoryTimeline({ actions }: { actions: PressureAction[] }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-6 rounded-lg bg-gray-800 border border-gray-700"
    >
      <h3 className="text-lg font-semibold mb-4">Action History</h3>

      <div className="space-y-3 max-h-96 overflow-y-auto">
        {actions.slice(-20).reverse().map((action, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: idx * 0.05 }}
            className="flex items-start space-x-3 p-3 rounded bg-gray-750 border border-gray-700"
          >
            <div
              className={`flex-shrink-0 w-2 h-2 rounded-full mt-1 ${
                action.success ? 'bg-green-500' : 'bg-red-500'
              }`}
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{action.action.replace(/_/g, ' ')}</span>
                <span className="text-xs text-gray-400">
                  {new Date(action.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-1">{action.description}</p>
              {action.error && (
                <p className="text-xs text-red-400 mt-1">Error: {action.error}</p>
              )}
            </div>
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}

// Stat Item Component
function StatItem({
  label,
  value,
  color,
}: {
  label: string;
  value: string | number;
  color?: string;
}) {
  const colorClass = color
    ? {
        yellow: 'text-yellow-400',
        purple: 'text-purple-400',
        green: 'text-green-400',
        red: 'text-red-400',
        blue: 'text-blue-400',
      }[color]
    : 'text-white';

  return (
    <div>
      <div className="text-xs text-gray-400 mb-1">{label}</div>
      <div className={`text-lg font-semibold ${colorClass}`}>{value}</div>
    </div>
  );
}
