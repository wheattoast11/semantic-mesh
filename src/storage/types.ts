// Minimal storage backend abstraction
export interface QueryResult<T = any> {
  rows: T[];
}

export interface LiveQueryHandle<T = any> {
  initialResults: QueryResult<T>;
  subscribe(callback: (results: QueryResult<T>) => void): void;
  unsubscribe(): Promise<void>;
}

export interface Transaction {
  query<T>(sql: string, params?: any[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

export interface StorageBackend {
  query<T>(sql: string, params?: any[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  liveQuery<T>(sql: string, params?: any[]): Promise<LiveQueryHandle<T>>;
  close(): Promise<void>;

  // Transaction support
  beginTransaction(): Promise<Transaction>;
  transaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>;
}
