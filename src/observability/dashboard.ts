// Real-time observability dashboard for Zero
import express, { Request, Response } from 'express';
import { metrics } from './metrics.js';

export interface DashboardConfig {
  port: number;
  refreshInterval?: number;
}

export class ObservabilityDashboard {
  private app: express.Application;
  private config: DashboardConfig;
  private stats: Map<string, any> = new Map();

  constructor(config: DashboardConfig) {
    this.config = {
      refreshInterval: 5000,
      ...config,
    };

    this.app = express();
    this.setupRoutes();
    this.startStatsCollection();
  }

  private setupRoutes(): void {
    // Prometheus metrics endpoint
    this.app.get('/metrics', async (req: Request, res: Response) => {
      res.setHeader('Content-Type', 'text/plain');
      res.send(await metrics.getMetrics());
    });

    // Dashboard HTML
    this.app.get('/', (req: Request, res: Response) => {
      res.send(this.getDashboardHTML());
    });

    // Stats API
    this.app.get('/api/stats', (req: Request, res: Response) => {
      res.json(this.getStats());
    });

    // Health check
    this.app.get('/health', (req: Request, res: Response) => {
      res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });
  }

  private startStatsCollection(): void {
    setInterval(() => {
      this.updateStats();
    }, this.config.refreshInterval);
  }

  private updateStats(): void {
    // Collect current stats (would query Prometheus in production)
    this.stats.set('timestamp', Date.now());
    this.stats.set('uptime', process.uptime());

    const mem = process.memoryUsage();
    this.stats.set('memory', {
      heap: mem.heapUsed,
      rss: mem.rss,
      external: mem.external,
    });
  }

  private getStats(): any {
    return {
      timestamp: this.stats.get('timestamp') || Date.now(),
      uptime: this.stats.get('uptime') || 0,
      memory: this.stats.get('memory') || {},
      // Additional stats would be aggregated from metrics here
    };
  }

  private getDashboardHTML(): string {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Zero Observability Dashboard</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif;
      background: #0a0a0a;
      color: #e0e0e0;
      padding: 20px;
    }

    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      padding: 2rem;
      border-radius: 12px;
      margin-bottom: 2rem;
      box-shadow: 0 4px 20px rgba(102, 126, 234, 0.3);
    }

    h1 {
      font-size: 2.5rem;
      font-weight: 700;
      margin-bottom: 0.5rem;
    }

    .subtitle {
      opacity: 0.9;
      font-size: 1.1rem;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 1.5rem;
      margin-bottom: 2rem;
    }

    .card {
      background: #1a1a1a;
      border: 1px solid #333;
      border-radius: 12px;
      padding: 1.5rem;
      transition: transform 0.2s, box-shadow 0.2s;
    }

    .card:hover {
      transform: translateY(-4px);
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.4);
    }

    .card-title {
      font-size: 0.9rem;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #888;
      margin-bottom: 1rem;
    }

    .card-value {
      font-size: 2.5rem;
      font-weight: 700;
      color: #667eea;
      margin-bottom: 0.5rem;
    }

    .card-label {
      font-size: 0.9rem;
      color: #aaa;
    }

    .chart {
      background: #1a1a1a;
      border: 1px solid #333;
      border-radius: 12px;
      padding: 1.5rem;
      margin-bottom: 2rem;
    }

    .chart-title {
      font-size: 1.2rem;
      font-weight: 600;
      margin-bottom: 1rem;
    }

    .status-dot {
      display: inline-block;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      margin-right: 8px;
    }

    .status-dot.green {
      background: #10b981;
      box-shadow: 0 0 10px rgba(16, 185, 129, 0.5);
    }

    .status-dot.yellow {
      background: #f59e0b;
      box-shadow: 0 0 10px rgba(245, 158, 11, 0.5);
    }

    .status-dot.red {
      background: #ef4444;
      box-shadow: 0 0 10px rgba(239, 68, 68, 0.5);
    }

    .metric-bar {
      background: #2a2a2a;
      height: 8px;
      border-radius: 4px;
      overflow: hidden;
      margin-top: 0.5rem;
    }

    .metric-bar-fill {
      background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);
      height: 100%;
      transition: width 0.3s ease;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }

    .loading {
      animation: pulse 2s ease-in-out infinite;
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>Zero Observability</h1>
    <div class="subtitle">
      <span class="status-dot green"></span>
      System Running
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <div class="card-title">Tasks Completed</div>
      <div class="card-value" id="tasks-completed">--</div>
      <div class="card-label">Total across all agents</div>
    </div>

    <div class="card">
      <div class="card-title">Active Agents</div>
      <div class="card-value" id="active-agents">--</div>
      <div class="card-label">Currently processing tasks</div>
    </div>

    <div class="card">
      <div class="card-title">Avg Latency</div>
      <div class="card-value" id="avg-latency">--</div>
      <div class="card-label">P95: <span id="p95-latency">--</span>ms</div>
    </div>

    <div class="card">
      <div class="card-title">Memory Usage</div>
      <div class="card-value" id="memory-usage">--</div>
      <div class="card-label">
        Heap: <span id="heap-usage">--</span>MB
        <div class="metric-bar">
          <div class="metric-bar-fill" id="memory-bar" style="width: 0%"></div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Model Invocations</div>
      <div class="card-value" id="model-invocations">--</div>
      <div class="card-label">Total API calls</div>
    </div>

    <div class="card">
      <div class="card-title">Total Cost</div>
      <div class="card-value" id="total-cost">--</div>
      <div class="card-label">Estimated LLM spend</div>
    </div>
  </div>

  <div class="chart">
    <div class="chart-title">System Status</div>
    <div style="padding: 1rem 0;">
      <div style="margin-bottom: 1rem;">
        <strong>Uptime:</strong> <span id="uptime">--</span>
      </div>
      <div style="margin-bottom: 1rem;">
        <strong>Throughput:</strong> <span id="throughput">--</span> tasks/sec
      </div>
      <div style="margin-bottom: 1rem;">
        <strong>Error Rate:</strong> <span id="error-rate">--</span>%
      </div>
    </div>
  </div>

  <div class="chart">
    <div class="chart-title">Recent Activity</div>
    <div id="activity-log" style="font-family: monospace; font-size: 0.9rem; color: #aaa;">
      <div class="loading">Loading metrics...</div>
    </div>
  </div>

  <script>
    async function updateStats() {
      try {
        const response = await fetch('/api/stats');
        const stats = await response.json();

        // Update cards
        document.getElementById('tasks-completed').textContent = stats.tasksCompleted || 0;
        document.getElementById('active-agents').textContent = stats.activeAgents || 0;
        document.getElementById('avg-latency').textContent = stats.avgLatency ? stats.avgLatency.toFixed(0) + 'ms' : '--';
        document.getElementById('p95-latency').textContent = stats.p95Latency || '--';

        // Memory
        const memoryMB = stats.memory ? (stats.memory.heap / 1024 / 1024).toFixed(0) : 0;
        document.getElementById('memory-usage').textContent = memoryMB + 'MB';
        document.getElementById('heap-usage').textContent = memoryMB;

        const memoryPercent = stats.memory ? (stats.memory.heap / stats.memory.rss) * 100 : 0;
        document.getElementById('memory-bar').style.width = memoryPercent + '%';

        // Models
        document.getElementById('model-invocations').textContent = stats.modelInvocations || 0;
        document.getElementById('total-cost').textContent = stats.totalCost ? '$' + stats.totalCost.toFixed(2) : '$0.00';

        // System
        const uptimeHours = stats.uptime ? (stats.uptime / 3600).toFixed(1) : 0;
        document.getElementById('uptime').textContent = uptimeHours + ' hours';
        document.getElementById('throughput').textContent = stats.throughput?.toFixed(1) || '0.0';
        document.getElementById('error-rate').textContent = stats.errorRate?.toFixed(2) || '0.00';

        // Activity log
        if (stats.recentActivity) {
          const log = document.getElementById('activity-log');
          log.innerHTML = stats.recentActivity.map(a =>
            \`<div style="margin-bottom: 0.5rem;">\${a.timestamp} - \${a.message}</div>\`
          ).join('');
        }
      } catch (error) {
        console.error('Failed to fetch stats:', error);
      }
    }

    // Update every 2 seconds
    updateStats();
    setInterval(updateStats, 2000);
  </script>
</body>
</html>
    `;
  }

  start(): void {
    this.app.listen(this.config.port, () => {
      console.log(`📊 Observability dashboard running on http://localhost:${this.config.port}`);
      console.log(`📈 Metrics endpoint: http://localhost:${this.config.port}/metrics`);
    });
  }
}
