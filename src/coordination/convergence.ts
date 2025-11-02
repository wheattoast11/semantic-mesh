// Convergence monitoring - tracks system health and potential
import { Mesh } from '../core/mesh.js';
import type { SystemPotential } from '../core/types.js';
import {
  ConvergenceError,
  ValidationError,
  withTimeout,
  withErrorContext,
} from '../core/errors.js';

export interface ConvergenceAlert {
  type: 'age_pressure_increase' | 'stale_tasks_increase' | 'health_score_drop';
  old_value: number;
  new_value: number;
  timestamp: Date;
}

export class ConvergenceMonitor {
  private mesh: Mesh;
  private monitoringInterval: NodeJS.Timeout | null = null;
  private alertCallbacks: Array<(alert: ConvergenceAlert) => void> = [];

  constructor(mesh: Mesh) {
    this.mesh = mesh;
  }

  async start(intervalMs: number = 60000): Promise<void> {
    // Validate interval
    if (typeof intervalMs !== 'number' || intervalMs < 5000 || intervalMs > 600000) {
      throw new ValidationError(
        'Monitor interval must be between 5000ms and 600000ms',
        { providedInterval: intervalMs }
      );
    }

    console.log(`Starting convergence monitor (${intervalMs}ms interval)`);

    let previousPotential: SystemPotential | null = null;

    this.monitoringInterval = setInterval(async () => {
      try {
        const currentPotential = await withTimeout(
          this.mesh.getSystemPotential(),
          10000,
          'convergence potential query'
        );

        if (previousPotential) {
          // Check for convergence issues with error handling
          try {
            await this.checkConvergence(previousPotential, currentPotential);
          } catch (error) {
            console.error('Error checking convergence:', error);
            // Non-fatal: continue monitoring
          }
        }

        previousPotential = currentPotential;
      } catch (error) {
        console.error('Error in convergence monitor loop:', error);
        // Continue monitoring despite errors
      }
    }, intervalMs);
  }

  stop(): void {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
      console.log('Convergence monitor stopped');
    }
  }

  onAlert(callback: (alert: ConvergenceAlert) => void): void {
    this.alertCallbacks.push(callback);
  }

  private async checkConvergence(
    previous: SystemPotential,
    current: SystemPotential
  ): Promise<void> {
    return withErrorContext(async () => {
      // Validate inputs
      if (!previous || typeof previous !== 'object') {
        throw new ValidationError('Previous potential must be a valid object', { previous });
      }

      if (!current || typeof current !== 'object') {
        throw new ValidationError('Current potential must be a valid object', { current });
      }

      // Check age pressure
      if (current.age_pressure > previous.age_pressure * 1.2) {
        const alert: ConvergenceAlert = {
          type: 'age_pressure_increase',
          old_value: previous.age_pressure,
          new_value: current.age_pressure,
          timestamp: new Date(),
        };

        console.warn('Convergence alert: Age pressure increasing', alert);
        await this.emitAlert(alert);
      }

      // Check stale tasks
      if (current.stale_tasks > previous.stale_tasks + 5) {
        const alert: ConvergenceAlert = {
          type: 'stale_tasks_increase',
          old_value: previous.stale_tasks,
          new_value: current.stale_tasks,
          timestamp: new Date(),
        };

        console.warn('Convergence alert: Stale tasks increasing', alert);
        await this.emitAlert(alert);
      }

      // Check health score
      if (current.health_score < previous.health_score - 0.1) {
        const alert: ConvergenceAlert = {
          type: 'health_score_drop',
          old_value: previous.health_score,
          new_value: current.health_score,
          timestamp: new Date(),
        };

        console.warn('Convergence alert: Health score dropping', alert);
        await this.emitAlert(alert);
      }
    }, 'Convergence check', ConvergenceError);
  }

  private async emitAlert(alert: ConvergenceAlert): Promise<void> {
    return withErrorContext(async () => {
      // Store alert in events with timeout
      try {
        await withTimeout(
          this.mesh.emit({
            type: 'convergence_alert',
            payload: alert,
          }),
          5000,
          'alert emission'
        );
      } catch (error) {
        console.error('Failed to emit convergence alert to mesh:', error);
        // Non-fatal: continue to notify callbacks
      }

      // Notify callbacks with error handling
      this.alertCallbacks.forEach((callback) => {
        try {
          callback(alert);
        } catch (error) {
          console.error('Error in alert callback:', error);
          // Continue notifying other callbacks
        }
      });
    }, 'Alert emission', ConvergenceError);
  }

  async getCurrentPotential(): Promise<SystemPotential> {
    return withErrorContext(async () => {
      return await withTimeout(
        this.mesh.getSystemPotential(),
        10000,
        'current potential query'
      );
    }, 'Get current potential', ConvergenceError);
  }

  async getMetrics(): Promise<{
    potential: SystemPotential;
    is_converging: boolean;
    recommendations: string[];
  }> {
    return withErrorContext(async () => {
      const potential = await withTimeout(
        this.mesh.getSystemPotential(),
        10000,
        'metrics potential query'
      );

      const is_converging =
        potential.unclaimed_tasks < 10 &&
        potential.stale_tasks < 5 &&
        potential.health_score > 0.8;

      const recommendations: string[] = [];

      if (potential.unclaimed_tasks > 20) {
        recommendations.push('High unclaimed task count - consider adding more agents');
      }

      if (potential.stale_tasks > 10) {
        recommendations.push('High stale task count - check for blocked agents or difficult tasks');
      }

      if (potential.health_score < 0.7) {
        recommendations.push('Low health score - investigate recent failures');
      }

      if (potential.age_pressure > 100000) {
        recommendations.push('High age pressure - old tasks accumulating, prioritize completion');
      }

      return {
        potential,
        is_converging,
        recommendations,
      };
    }, 'Get metrics', ConvergenceError);
  }
}
