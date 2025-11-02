// In-memory storage backend for testing
import type { StorageBackend, QueryResult, LiveQueryHandle, Transaction } from './types.js';

class MemoryTransaction implements Transaction {
  private storage: MemoryStorage;
  private snapshot: Map<string, any[]>;
  private committed = false;
  private rolledBack = false;
  private pendingChanges: Map<string, any[]>;

  constructor(storage: MemoryStorage) {
    this.storage = storage;
    // Create deep copy of all tables
    this.snapshot = new Map();
    for (const [tableName, rows] of storage.getTables().entries()) {
      this.snapshot.set(tableName, JSON.parse(JSON.stringify(rows)));
    }
    this.pendingChanges = new Map(this.snapshot);
  }

  private ensureActive(): void {
    if (this.committed) {
      throw new Error('Transaction already committed');
    }
    if (this.rolledBack) {
      throw new Error('Transaction already rolled back');
    }
  }

  async query<T>(sql: string, params: any[] = []): Promise<QueryResult<T>> {
    this.ensureActive();
    return this.storage.queryInternal<T>(sql, params, this.pendingChanges);
  }

  async exec(_sql: string): Promise<void> {
    this.ensureActive();
    // No-op for memory backend
  }

  async commit(): Promise<void> {
    this.ensureActive();
    // Apply pending changes to actual storage
    for (const [tableName, rows] of this.pendingChanges.entries()) {
      // Deep copy to avoid mutation
      this.storage.getTables().set(tableName, JSON.parse(JSON.stringify(rows)));
    }
    this.committed = true;
  }

  async rollback(): Promise<void> {
    this.ensureActive();
    // Discard pending changes, restore from snapshot
    this.pendingChanges.clear();
    this.rolledBack = true;
  }
}

export class MemoryStorage implements StorageBackend {
  private tables: Map<string, any[]> = new Map();
  private transactionLock: Promise<void> = Promise.resolve();

  getTables(): Map<string, any[]> {
    return this.tables;
  }

  async initialize(): Promise<void> {
    // Initialize all tables needed for mesh operations
    this.tables.set('events', []);
    this.tables.set('agents', []);
    this.tables.set('approval_requests', []);
    // Materialized views (simulated as tables)
    this.tables.set('system_state', []);
    this.tables.set('system_potential', []);
    this.tables.set('agent_workload', []);
    this.tables.set('agent_work_matches', []);
    this.tables.set('cache_stats', []);
  }

  queryInternal<T>(sql: string, params: any[] = [], tables: Map<string, any[]>): QueryResult<T> {
    const sqlLower = sql.toLowerCase().trim();

    // Handle INSERT
    if (sqlLower.includes('insert')) {
      const match = sql.match(/insert\s+into\s+(\w+)\s*\(([^)]+)\)/i);
      if (!match) return { rows: [] };

      const tableName = match[1];
      const columnsStr = match[2];
      const columns = columnsStr.split(',').map(c => c.trim());

      if (!tables.has(tableName)) {
        tables.set(tableName, []);
      }

      // Create row with proper column mapping
      const row: any = {
        id: crypto.randomUUID(), // Always generate UUID for id
      };

      // Map params to columns based on column order in INSERT statement
      params.forEach((value, index) => {
        if (columns[index]) {
          const colName = columns[index];
          // Handle JSON stringified values
          if (typeof value === 'string' && (colName.includes('embedding') || colName.includes('payload') || colName.includes('metadata') || colName.includes('policy') || colName.includes('approvers'))) {
            try {
              row[colName] = JSON.parse(value);
            } catch {
              row[colName] = value;
            }
          } else {
            row[colName] = value;
          }
        }
      });

      // Set created_at if not provided
      if (!row.created_at) {
        row.created_at = new Date();
      }

      tables.get(tableName)!.push(row);

      // Return the row if RETURNING clause
      if (sqlLower.includes('returning')) {
        return { rows: [row] as T[] };
      }

      return { rows: [] };
    }

    // Handle UPDATE
    if (sqlLower.includes('update')) {
      const match = sql.match(/update\s+(\w+)/i);
      if (!match) return { rows: [] };

      const tableName = match[1];
      const table = tables.get(tableName) || [];

      // Simple WHERE handling for UPDATE
      if (sqlLower.includes('where') && params.length >= 2) {
        const updated: any[] = [];
        for (const row of table) {
          // Assuming WHERE id = $2 pattern for task claiming
          if (row.id === params[params.length - 1]) {
            // Update row with first param value
            Object.assign(row, { claimed_by: params[0], claimed_at: new Date() });
            updated.push(row);
          }
        }

        if (sqlLower.includes('returning')) {
          return { rows: updated as T[] };
        }
      }

      return { rows: [] };
    }

    // Handle SELECT
    const match = sql.match(/from\s+(\w+)/i);
    if (!match) return { rows: [] };

    const tableName = match[1];
    let table = tables.get(tableName) || [];

    // Simple WHERE handling (WHERE id = $1)
    if (sqlLower.includes('where') && params.length > 0) {
      table = table.filter((row: any) => row.id === params[0]);
    }

    return { rows: table as T[] };
  }

  async query<T>(sql: string, params: any[] = []): Promise<QueryResult<T>> {
    return this.queryInternal<T>(sql, params, this.tables);
  }

  async exec(_sql: string): Promise<void> {
    // No-op for memory backend
  }

  async liveQuery<T>(sql: string, params: any[] = []): Promise<LiveQueryHandle<T>> {
    const initialResults = await this.query<T>(sql, params);
    return {
      initialResults,
      subscribe: (_callback) => {
        // No-op for memory backend
      },
      unsubscribe: async () => {
        // No-op
      },
    };
  }

  async close(): Promise<void> {
    this.tables.clear();
  }

  async beginTransaction(): Promise<Transaction> {
    return new MemoryTransaction(this);
  }

  async transaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    // Serialize transactions to prevent concurrent modification
    const previousLock = this.transactionLock;
    let resolveLock: () => void;
    this.transactionLock = new Promise((resolve) => {
      resolveLock = resolve;
    });

    try {
      // Wait for previous transaction to complete
      await previousLock;

      const tx = await this.beginTransaction();
      try {
        const result = await fn(tx);
        await tx.commit();
        return result;
      } catch (error) {
        await tx.rollback();
        throw error;
      }
    } finally {
      // Release lock
      resolveLock!();
    }
  }
}
