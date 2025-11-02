/**
 * HTTP API Server for Mesh
 *
 * RESTful API endpoints for querying mesh state and submitting tasks
 */

import express, { Request, Response } from 'express';
import cors from 'cors';
import { Mesh } from '../core/mesh.js';

export interface ApiServerOptions {
  port: number;
  cors?: boolean;
}

export class MeshApiServer {
  private app: express.Application;
  private mesh: Mesh;
  private server: any;

  constructor(mesh: Mesh, options: ApiServerOptions) {
    this.mesh = mesh;
    this.app = express();

    // Middleware
    this.app.use(express.json());

    if (options.cors !== false) {
      this.app.use(cors({
        origin: '*',
        methods: ['GET', 'POST', 'PUT', 'DELETE'],
      }));
    }

    this.setupRoutes();
  }

  private setupRoutes() {
    // Health check
    this.app.get('/health', (_req: Request, res: Response) => {
      res.json({
        status: 'healthy',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      });
    });

    // Agents
    this.app.get('/api/agents', async (_req: Request, res: Response) => {
      try {
        const result = await this.mesh.query(`
          SELECT * FROM agents
          WHERE last_heartbeat > NOW() - INTERVAL '30 seconds'
          ORDER BY created_at DESC
        `);

        res.json(result.rows);
      } catch (error: any) {
        res.status(500).json({ error: error.message });
      }
    });

    this.app.get('/api/agents/:id', async (req: Request, res: Response) => {
      try {
        const result = await this.mesh.query(
          'SELECT * FROM agents WHERE id = $1',
          [req.params.id]
        );

        if (result.rows.length === 0) {
          res.status(404).json({ error: 'Agent not found' });
          return;
        }

        res.json(result.rows[0]);
      } catch (error: any) {
        res.status(500).json({ error: error.message });
      }
    });

    // Tasks
    this.app.get('/api/tasks', async (req: Request, res: Response) => {
      try {
        const filter = req.query.filter as string || 'all';

        const where = {
          all: '',
          pending: "WHERE type = 'task_pending' AND claimed_by IS NULL",
          claimed: "WHERE type = 'task_claimed'",
          completed: "WHERE type = 'task_completed'",
        }[filter] || '';

        const result = await this.mesh.query(`
          SELECT * FROM events
          ${where}
          ORDER BY created_at DESC
          LIMIT 100
        `);

        res.json(result.rows);
      } catch (error: any) {
        res.status(500).json({ error: error.message });
      }
    });

    this.app.get('/api/tasks/:id', async (req: Request, res: Response) => {
      try {
        const result = await this.mesh.query(
          'SELECT * FROM events WHERE id = $1',
          [req.params.id]
        );

        if (result.rows.length === 0) {
          res.status(404).json({ error: 'Task not found' });
          return;
        }

        res.json(result.rows[0]);
      } catch (error: any) {
        res.status(500).json({ error: error.message });
      }
    });

    this.app.post('/api/tasks', async (req: Request, res: Response) => {
      try {
        const { description, priority, parent, metadata } = req.body;

        if (!description) {
          res.status(400).json({ error: 'Description is required' });
          return;
        }

        const taskId = await this.mesh.emit({
          type: 'task_pending',
          payload: {
            description,
            priority,
            ...metadata,
          },
          parent_id: parent,
        });

        res.json({ id: taskId });
      } catch (error: any) {
        res.status(500).json({ error: error.message });
      }
    });

    // Events
    this.app.get('/api/events', async (req: Request, res: Response) => {
      try {
        const limit = parseInt(req.query.limit as string) || 100;

        const result = await this.mesh.query(`
          SELECT * FROM events
          ORDER BY created_at DESC
          LIMIT $1
        `, [limit]);

        res.json(result.rows);
      } catch (error: any) {
        res.status(500).json({ error: error.message });
      }
    });

    // System state
    this.app.get('/api/system/state', async (_req: Request, res: Response) => {
      try {
        const state = await this.mesh.getSystemState();
        res.json(state);
      } catch (error: any) {
        res.status(500).json({ error: error.message });
      }
    });

    // Query endpoint (use with caution)
    this.app.post('/api/query', async (req: Request, res: Response) => {
      try {
        const { sql, params } = req.body;

        if (!sql) {
          res.status(400).json({ error: 'SQL query is required' });
          return;
        }

        // Basic SQL injection protection
        const dangerousKeywords = ['DROP', 'DELETE', 'UPDATE', 'INSERT', 'ALTER', 'CREATE'];
        const upperSql = sql.toUpperCase();

        for (const keyword of dangerousKeywords) {
          if (upperSql.includes(keyword)) {
            res.status(403).json({
              error: 'Dangerous SQL keyword detected. Use GET/POST endpoints instead.',
            });
            return;
          }
        }

        const result = await this.mesh.query(sql, params || []);
        res.json(result);
      } catch (error: any) {
        res.status(500).json({ error: error.message });
      }
    });
  }

  /**
   * Start the HTTP server
   */
  listen(port: number): Promise<void> {
    return new Promise((resolve) => {
      this.server = this.app.listen(port, () => {
        console.log(`🌐 HTTP API server listening on port ${port}`);
        resolve();
      });
    });
  }

  /**
   * Stop the HTTP server
   */
  close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          console.log('HTTP API server closed');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }
}
