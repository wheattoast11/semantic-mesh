// PGlite storage backend
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { live, type PGliteWithLive } from '@electric-sql/pglite/live';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { StorageBackend, QueryResult, LiveQueryHandle, Transaction } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

class PGliteTransaction implements Transaction {
  private db: PGliteWithLive;
  private committed = false;
  private rolledBack = false;

  constructor(db: PGliteWithLive) {
    this.db = db;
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
    const result = await this.db.query<T>(sql, params);
    return { rows: result.rows };
  }

  async exec(sql: string): Promise<void> {
    this.ensureActive();
    await this.db.exec(sql);
  }

  async commit(): Promise<void> {
    this.ensureActive();
    await this.db.exec('COMMIT');
    this.committed = true;
  }

  async rollback(): Promise<void> {
    this.ensureActive();
    await this.db.exec('ROLLBACK');
    this.rolledBack = true;
  }
}

export class PGliteStorage implements StorageBackend {
  private db: PGliteWithLive;

  constructor(dataDir: string = 'idb://semantic-mesh') {
    this.db = new PGlite(dataDir, {
      extensions: { vector, live },
      relaxedDurability: true,
    }) as unknown as PGliteWithLive;
  }

  async initialize(): Promise<void> {
    // Load schema
    const schemaPath = join(__dirname, '../db/schema.sql');
    const schema = readFileSync(schemaPath, 'utf-8');
    await this.db.exec(schema);

    // Load views
    const viewsPath = join(__dirname, '../db/views.sql');
    const views = readFileSync(viewsPath, 'utf-8');
    await this.db.exec(views);

    // Load triggers
    const triggersPath = join(__dirname, '../db/triggers.sql');
    const triggers = readFileSync(triggersPath, 'utf-8');
    await this.db.exec(triggers);
  }

  async query<T>(sql: string, params: any[] = []): Promise<QueryResult<T>> {
    const result = await this.db.query<T>(sql, params);
    return { rows: result.rows };
  }

  async exec(sql: string): Promise<void> {
    await this.db.exec(sql);
  }

  async liveQuery<T>(sql: string, params: any[] = []): Promise<LiveQueryHandle<T>> {
    const liveQuery = await this.db.live.query<T>(sql, params);
    return {
      initialResults: { rows: liveQuery.initialResults.rows },
      subscribe: (callback) => {
        liveQuery.subscribe((results) => {
          callback({ rows: results.rows });
        });
      },
      unsubscribe: async () => {
        await liveQuery.unsubscribe();
      },
    };
  }

  async close(): Promise<void> {
    await this.db.close();
  }

  async beginTransaction(): Promise<Transaction> {
    await this.db.exec('BEGIN');
    return new PGliteTransaction(this.db);
  }

  async transaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    const tx = await this.beginTransaction();
    try {
      const result = await fn(tx);
      await tx.commit();
      return result;
    } catch (error) {
      await tx.rollback();
      throw error;
    }
  }

  getDB(): PGliteWithLive {
    return this.db;
  }
}
