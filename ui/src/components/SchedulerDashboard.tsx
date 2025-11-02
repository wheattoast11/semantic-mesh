/**
 * SchedulerDashboard - Real-time visualization of semantic scheduler
 *
 * Features:
 * - Live task queue with semantic relevance scores
 * - Priority distribution chart
 * - Wait time metrics by priority
 * - Preemption rate monitoring
 * - GPU resource utilization
 * - Starvation alerts
 */

import React, { useEffect, useState } from 'react';
import type { SchedulerStats, ScheduleScore, GPUResource } from '../../../src/runtime/semantic-scheduler';

interface SchedulerDashboardProps {
  /** Function to fetch scheduler stats */
  fetchStats: () => Promise<SchedulerStats>;
  /** Function to fetch task scores */
  fetchTaskScores: () => Promise<ScheduleScore[]>;
  /** Function to fetch GPU resources */
  fetchGPUResources: () => Promise<GPUResource[]>;
  /** Refresh interval in ms (default: 2000) */
  refreshInterval?: number;
}

/**
 * Priority badge component
 */
const PriorityBadge: React.FC<{ priority: string }> = ({ priority }) => {
  const colors = {
    low: 'bg-gray-200 text-gray-700',
    normal: 'bg-blue-200 text-blue-700',
    high: 'bg-yellow-200 text-yellow-700',
    critical: 'bg-red-200 text-red-700',
  };

  return (
    <span className={`px-2 py-1 rounded text-xs font-semibold ${colors[priority as keyof typeof colors] || colors.normal}`}>
      {priority.toUpperCase()}
    </span>
  );
};

/**
 * Progress bar component
 */
const ProgressBar: React.FC<{ value: number; max: number; color?: string }> = ({ value, max, color = 'bg-blue-500' }) => {
  const percentage = max > 0 ? (value / max) * 100 : 0;

  return (
    <div className="w-full bg-gray-200 rounded-full h-2.5">
      <div
        className={`${color} h-2.5 rounded-full transition-all duration-300`}
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
};

/**
 * Metric card component
 */
const MetricCard: React.FC<{ title: string; value: string | number; subtitle?: string; alert?: boolean }> = ({
  title,
  value,
  subtitle,
  alert,
}) => {
  return (
    <div className={`bg-white rounded-lg shadow p-4 ${alert ? 'border-2 border-red-500' : ''}`}>
      <div className="text-sm font-medium text-gray-600">{title}</div>
      <div className={`text-2xl font-bold mt-1 ${alert ? 'text-red-600' : 'text-gray-900'}`}>{value}</div>
      {subtitle && <div className="text-xs text-gray-500 mt-1">{subtitle}</div>}
    </div>
  );
};

/**
 * Scheduler dashboard component
 */
export const SchedulerDashboard: React.FC<SchedulerDashboardProps> = ({
  fetchStats,
  fetchTaskScores,
  fetchGPUResources,
  refreshInterval = 2000,
}) => {
  const [stats, setStats] = useState<SchedulerStats | null>(null);
  const [taskScores, setTaskScores] = useState<ScheduleScore[]>([]);
  const [gpuResources, setGPUResources] = useState<GPUResource[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Fetch data on interval
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [statsData, scoresData, gpuData] = await Promise.all([
          fetchStats(),
          fetchTaskScores(),
          fetchGPUResources(),
        ]);

        setStats(statsData);
        setTaskScores(scoresData.slice(0, 10)); // Top 10 tasks
        setGPUResources(gpuData);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch scheduler data');
        console.error('Scheduler dashboard fetch error:', err);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, refreshInterval);

    return () => clearInterval(interval);
  }, [fetchStats, fetchTaskScores, fetchGPUResources, refreshInterval]);

  if (error) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-lg">
        <h3 className="text-red-800 font-semibold">Error Loading Scheduler Dashboard</h3>
        <p className="text-red-600 text-sm mt-2">{error}</p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="p-6 bg-gray-50 rounded-lg">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-4"></div>
          <div className="space-y-3">
            <div className="h-4 bg-gray-200 rounded w-3/4"></div>
            <div className="h-4 bg-gray-200 rounded w-1/2"></div>
          </div>
        </div>
      </div>
    );
  }

  // Check for alerts
  const hasStarvation = stats.starvation_count > 0;
  const hasHighPreemption = stats.preemption_rate > 0.2;

  return (
    <div className="space-y-6 p-6 bg-gray-50 rounded-lg">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">Semantic Scheduler</h2>
        <div className="flex items-center space-x-2">
          <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
          <span className="text-sm text-gray-600">Live</span>
        </div>
      </div>

      {/* Alerts */}
      {(hasStarvation || hasHighPreemption) && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <div className="flex items-start">
            <svg
              className="w-5 h-5 text-yellow-600 mt-0.5 mr-3"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                clipRule="evenodd"
              />
            </svg>
            <div>
              <h3 className="text-sm font-medium text-yellow-800">Scheduler Alerts</h3>
              <ul className="mt-2 text-sm text-yellow-700 list-disc list-inside">
                {hasStarvation && (
                  <li>
                    {stats.starvation_count} task{stats.starvation_count > 1 ? 's' : ''} waiting over 5
                    minutes
                  </li>
                )}
                {hasHighPreemption && (
                  <li>High preemption rate: {(stats.preemption_rate * 100).toFixed(1)}%</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <MetricCard
          title="Total Scheduled"
          value={stats.total_scheduled}
          subtitle={`${stats.total_completed} completed`}
        />
        <MetricCard
          title="Avg Wait Time"
          value={`${(stats.average_wait_time_ms / 1000).toFixed(1)}s`}
          subtitle="All priorities"
        />
        <MetricCard
          title="Avg Relevance"
          value={`${(stats.average_relevance_score * 100).toFixed(1)}%`}
          subtitle="Semantic match quality"
        />
        <MetricCard
          title="Starvation"
          value={stats.starvation_count}
          subtitle="Tasks waiting >5min"
          alert={hasStarvation}
        />
      </div>

      {/* Priority Distribution */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Priority Distribution</h3>
        <div className="space-y-4">
          {(['critical', 'high', 'normal', 'low'] as const).map((priority) => {
            const count = stats.tasks_by_priority[priority];
            const waitTime = stats.wait_times_by_priority[priority];
            const maxCount = Math.max(...Object.values(stats.tasks_by_priority));

            return (
              <div key={priority} className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <PriorityBadge priority={priority} />
                    <span className="text-sm font-medium text-gray-700">{count} tasks</span>
                  </div>
                  <span className="text-sm text-gray-500">
                    {waitTime > 0 ? `${(waitTime / 1000).toFixed(1)}s avg wait` : 'No wait'}
                  </span>
                </div>
                <ProgressBar
                  value={count}
                  max={maxCount}
                  color={
                    priority === 'critical'
                      ? 'bg-red-500'
                      : priority === 'high'
                        ? 'bg-yellow-500'
                        : priority === 'normal'
                          ? 'bg-blue-500'
                          : 'bg-gray-400'
                  }
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Task Queue */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Top Scheduled Tasks</h3>
        {taskScores.length === 0 ? (
          <p className="text-gray-500 text-sm">No tasks in queue</p>
        ) : (
          <div className="space-y-3">
            {taskScores.map((score, index) => (
              <div
                key={score.task_id}
                className="border border-gray-200 rounded-lg p-4 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center">
                      <span className="text-sm font-medium text-gray-600">{index + 1}</span>
                    </div>
                    <div>
                      <div className="text-sm font-mono text-gray-500">{score.task_id.slice(0, 8)}...</div>
                      <div className="text-xs text-gray-400 mt-1">{score.breakdown}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold text-gray-900">
                      {score.total_score.toFixed(3)}
                    </div>
                    <div className="text-xs text-gray-500">score</div>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-gray-500">Similarity:</span>
                    <span className="ml-1 font-medium">{(score.similarity_score * 100).toFixed(0)}%</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Priority:</span>
                    <span className="ml-1 font-medium">{(score.priority_score * 100).toFixed(0)}%</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Age:</span>
                    <span className="ml-1 font-medium">{(score.age_score * 100).toFixed(0)}%</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* GPU Resources */}
      {gpuResources.length > 0 && (
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">GPU Resources</h3>
          <div className="space-y-4">
            {gpuResources.map((gpu) => {
              const utilizationPercent = ((gpu.total_vram_mb - gpu.available_vram_mb) / gpu.total_vram_mb) * 100;

              return (
                <div key={gpu.gpu_index} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-gray-700">GPU {gpu.gpu_index}</span>
                    <span className="text-sm text-gray-500">
                      {gpu.available_vram_mb}MB / {gpu.total_vram_mb}MB available
                    </span>
                  </div>
                  <ProgressBar
                    value={gpu.total_vram_mb - gpu.available_vram_mb}
                    max={gpu.total_vram_mb}
                    color={utilizationPercent > 90 ? 'bg-red-500' : utilizationPercent > 70 ? 'bg-yellow-500' : 'bg-green-500'}
                  />
                  <div className="text-xs text-gray-500">
                    {gpu.current_tasks.length} active task{gpu.current_tasks.length !== 1 ? 's' : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Preemption Stats */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Preemption Statistics</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-sm text-gray-600">Total Preemptions</div>
            <div className="text-3xl font-bold text-gray-900 mt-1">{stats.preemption_count}</div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Preemption Rate</div>
            <div
              className={`text-3xl font-bold mt-1 ${hasHighPreemption ? 'text-red-600' : 'text-gray-900'}`}
            >
              {(stats.preemption_rate * 100).toFixed(1)}%
            </div>
          </div>
        </div>
        {hasHighPreemption && (
          <div className="mt-4 text-sm text-yellow-700 bg-yellow-50 rounded p-3">
            High preemption rate detected. Consider adjusting task priorities or agent allocation.
          </div>
        )}
      </div>
    </div>
  );
};

export default SchedulerDashboard;
