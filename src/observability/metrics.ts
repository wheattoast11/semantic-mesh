// Stub metrics
export class MetricsCollector {
  isEnabled() { return false; }
  tasksSubmitted = { inc: (_?: any) => {} };
  tasksCompleted = { inc: (_?: any) => {} };
  tasksFailed = { inc: (_?: any) => {} };
  taskDuration = { observe: (_?: any, __?: any) => {} };
  agentsActive = { set: (_?: any, __?: any) => {} };
  modelInvocations = { inc: (_?: any) => {} };
  modelLatency = { observe: (_?: any, __?: any) => {} };
  memoryUsage = { set: (_?: any, __?: any) => {} };
  agentsRegistered = { inc: (_?: any) => {} };
  tasksClaimed = { inc: (_?: any) => {} };
  taskCompletionTime = { observe: (_?: any, __?: any) => {} };
  eventsTotal = { inc: (_?: any) => {} };
  tasksEmitted = { inc: (_?: any) => {} };
  queryDuration = { observe: (_?: any, __?: any) => {} };
  activeAgents = { set: (_?: any, __?: any) => {} };
  unclaimedTasks = { set: (_?: any, __?: any) => {} };
  inProgressTasks = { set: (_?: any, __?: any) => {} };
  async getMetrics(): Promise<string> { return ''; }
  reset(): void {}
}

export const metrics = new MetricsCollector();
export type MeshMetrics = MetricsCollector;
export type MetricsConfig = any;
export const getGlobalMetrics = (_config?: any) => metrics;
export const resetGlobalMetrics = () => metrics.reset();
