/**
 * MeshSemanticField - Production Semantic Field backed by Mesh
 *
 * Ports zero's SimpleSemanticField to use PGlite/Mesh as the persistence layer.
 * Replaces in-memory storage with production-ready database operations.
 */

import type { Mesh } from '../core/mesh.js';
import type { EmbeddingProvider } from '../embeddings/types.js';
import { createHash } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { fileURLToPath } from 'url';

// Re-export zero's semantic field interfaces
export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface SemanticCoordinate extends Vector3 {
  entropy: number;      // Information density (0-1)
  relevance: number;    // Task alignment (0-1)
  confidence: number;   // Model certainty (0-1)
}

export interface CodeChunk {
  id: string;
  path: string;
  content: string;
  embedding?: number[];
  coordinate?: SemanticCoordinate;
  dependencies: string[];
  ast?: any;
  tokens?: number;
  range?: { start: number; end: number };  // Line range
}

export interface Constraint {
  type: 'type' | 'dependency' | 'semantic' | 'temporal';
  specification: any;
  strength: number;  // 0-1
  description?: string;  // Human-readable description
}

export interface Constitution {
  patterns: Map<string, number>;
  preferences: Map<string, number>;
  constraints: Constraint[];
  version: number;
}

export interface BoundedContext {
  focus: CodeChunk[];        // Direct attention (<2k tokens)
  peripheral: CodeChunk[];   // Awareness (<8k tokens)
  constraints: Constraint[];
  aperture: number;          // Semantic radius (0-1)
  coordinate: SemanticCoordinate;
}

export interface Operation {
  id: string;
  type: 'read' | 'write' | 'edit' | 'delete' | 'refactor' | 'analyze' | 'generate' | 'search' | 'navigate';
  target: string;           // File path or pattern
  context: string;          // Natural language intent
  coordinate?: SemanticCoordinate;
  priority: number;
}

export interface Action {
  operation: Operation;
  effects: string[];        // Predicted state changes
  confidence: number;
  tokens: number;
}

export interface Effects {
  modified: CodeChunk[];
  added: CodeChunk[];
  removed: string[];
  propagated: Map<string, any>;
  tokens_used: number;
}

export interface ISemanticField {
  bound_context(operation: Operation): Promise<BoundedContext>;
  valid_actions(context: BoundedContext): Promise<Action[]>;
  find_parallel_groups(operations: Operation[]): Operation[][];
  propagate(action: Action): Promise<Effects>;
  update_field(chunks: CodeChunk[]): Promise<void>;
  navigate(from: SemanticCoordinate, to: SemanticCoordinate): SemanticCoordinate[];
  density(coordinate: SemanticCoordinate): number;
  curvature(coordinate: SemanticCoordinate): number;
}

/**
 * MeshSemanticField - Production semantic field implementation
 *
 * Uses Mesh for persistence:
 * - Code chunks stored as 'semantic_chunk' events
 * - Vector similarity via HNSW indexes
 * - Dependencies tracked via parent_id relationships
 * - Real embeddings via LocalEmbeddings (gte-small)
 */
export class MeshSemanticField implements ISemanticField {
  public mesh: Mesh; // Public for WebSocket protocol access
  private embeddings: EmbeddingProvider;
  private router?: any; // ModelRouter - lazy loaded
  private consolidation?: any; // ConsolidationService - lazy loaded
  private constitution?: any; // ConstitutionEvolver - lazy loaded
  private position: SemanticCoordinate = {
    x: 0, y: 0, z: 0,
    entropy: 0.5,
    relevance: 1.0,
    confidence: 0.8
  };
  private chunkCache: Map<string, CodeChunk> = new Map();
  private cacheExpiry = 5000; // 5 second cache
  private lastCacheUpdate = 0;

  constructor(mesh: Mesh, embeddings: EmbeddingProvider) {
    this.mesh = mesh;
    this.embeddings = embeddings;
  }

  async initialize(projectPath: string): Promise<void> {
    // Initialize ConstitutionEvolver for learning
    try {
      const { ConstitutionEvolver } = await import('../learning/constitution-evolver.js');
      this.constitution = new ConstitutionEvolver({
        storageDir: '.zero/constitutions',
        emaAlpha: 0.1,
        minPatternScore: 0.3,
        maxPatternScore: 5.0,
        contradictionPairs: [],
        majorChangeThreshold: 0.3,
        significantDropThreshold: 0.2,
        abTestMinTasks: 10,
        abTestMinConfidence: 0.95
      });
      await this.constitution.initialize();
    } catch (error: any) {
      console.warn('[MeshSemanticField] ConstitutionEvolver not available:', error.message);
    }

    // Index the project
    await this.indexProject(projectPath);
  }

  async bound_context(operation: Operation): Promise<BoundedContext> {
    // Use Mesh vector search for semantic similarity
    const embedding = await this.embeddings.embed(operation.context);

    // Query semantic_chunk events with vector similarity
    const result = await this.mesh.query(
      `SELECT id, payload, embedding,
              embedding <-> $1::vector as distance
       FROM events
       WHERE type = 'semantic_chunk' AND room_id = $2
       ORDER BY distance
       LIMIT 10`,
      [JSON.stringify(embedding), this.mesh.getRoomId()]
    );

    // Convert to CodeChunks
    const relevant: CodeChunk[] = result.rows.map((row: any) => ({
      id: row.id,
      path: row.payload.path,
      content: row.payload.content,
      embedding: row.embedding,
      coordinate: row.payload.coordinate,
      dependencies: row.payload.dependencies || [],
      tokens: row.payload.tokens || this.estimateTokens(row.payload.content)
    }));

    // Get connected chunks via dependency graph traversal
    const connectedIds = await this.getConnectedChunks(
      relevant.map(c => c.id),
      2  // maxDepth
    );

    // Fetch connected chunks
    const connectedChunks = await this.getChunksByIds(connectedIds);

    // Split by token budget
    const focus: CodeChunk[] = [];
    const peripheral: CodeChunk[] = [];
    let focusTokens = 0;
    let peripheralTokens = 0;

    // Fill focus first (most relevant)
    for (const chunk of relevant) {
      if (focusTokens + (chunk.tokens || 0) < 2000) {
        focus.push(chunk);
        focusTokens += chunk.tokens || 0;
      } else if (peripheralTokens + (chunk.tokens || 0) < 8000) {
        peripheral.push(chunk);
        peripheralTokens += chunk.tokens || 0;
      }
    }

    // Add connected chunks to peripheral
    for (const chunk of connectedChunks) {
      if (peripheralTokens + (chunk.tokens || 0) < 8000) {
        if (!focus.some(c => c.id === chunk.id) && !peripheral.some(c => c.id === chunk.id)) {
          peripheral.push(chunk);
          peripheralTokens += chunk.tokens || 0;
        }
      }
    }

    // Derive constraints from context
    const constraints = this.deriveConstraints(operation, focus);

    return {
      focus,
      peripheral,
      constraints,
      aperture: this.calculateAperture(focus, peripheral),
      coordinate: this.position
    };
  }

  async valid_actions(context: BoundedContext): Promise<Action[]> {
    const actions: Action[] = [];

    // Load constitution patterns if evolver is initialized
    let patterns: Map<string, number> | null = null;
    if (this.constitution) {
      try {
        const constitution = await this.constitution.getConstitution();
        patterns = constitution.patterns;
      } catch (error) {
        // Constitution not yet ready - use defaults
        patterns = null;
      }
    }

    // For each chunk in focus, derive possible modifications
    for (const chunk of context.focus) {
      // Refactor action for complex code
      if ((chunk.coordinate?.entropy || 0) > 0.7) {
        // Boost confidence if refactor has been successful before
        const refactorPattern = patterns?.get('refactor_success') || 0;
        const baseConfidence = 0.8;
        const adjustedConfidence = Math.min(0.95, baseConfidence + (refactorPattern * 0.15));

        actions.push({
          operation: {
            id: this.generateId(),
            type: 'refactor',
            target: chunk.path,
            context: 'Simplify complex code',
            priority: chunk.coordinate?.entropy || 0.7
          },
          effects: [`Reduce complexity of ${chunk.path}`],
          confidence: adjustedConfidence,
          tokens: (chunk.tokens || 0) * 1.5
        });
      }

      // Fix type issues
      const typeConstraints = context.constraints.filter(c => c.type === 'type');
      if (typeConstraints.length > 0) {
        // Boost confidence if write operations have been successful
        const writePattern = patterns?.get('write_success') || 0;
        const baseConfidence = 0.9;
        const adjustedConfidence = Math.min(0.98, baseConfidence + (writePattern * 0.08));

        actions.push({
          operation: {
            id: this.generateId(),
            type: 'write',
            target: chunk.path,
            context: 'Fix type constraints',
            priority: 0.9
          },
          effects: [`Fix type issues in ${chunk.path}`],
          confidence: adjustedConfidence,
          tokens: (chunk.tokens || 0) * 0.5
        });
      }
    }

    // Adjust actions based on learned patterns
    if (patterns) {
      // Prefer edit over rewrite if learned
      const preferEdit = patterns.get('prefer_edit_over_rewrite') || 0;
      if (preferEdit > 0.8) {
        for (const action of actions) {
          if (action.operation.type === 'edit') {
            action.confidence *= 1.1; // 10% boost
          }
        }
      }

      // Apply token efficiency pattern
      const tokenEfficient = patterns.get('token_efficient') || 0;
      if (tokenEfficient > 0.8) {
        for (const action of actions) {
          // Slightly prefer actions with lower token estimates
          action.confidence *= (1 + (0.05 * (1 - action.tokens / 10000)));
        }
      }
    }

    // Sort by score: (priority × confidence) / log(tokens + 10)
    return actions.sort((a, b) => {
      const scoreA = (a.operation.priority * a.confidence) / Math.log(a.tokens + 10);
      const scoreB = (b.operation.priority * b.confidence) / Math.log(b.tokens + 10);
      return scoreB - scoreA;
    });
  }

  find_parallel_groups(operations: Operation[]): Operation[][] {
    // Group by non-overlapping files and dependencies
    const groups: Operation[][] = [];
    const used = new Set<string>();

    for (const op of operations) {
      if (!used.has(op.target)) {
        const group = [op];
        used.add(op.target);

        for (const other of operations) {
          if (other !== op && !used.has(other.target)) {
            // TODO: Check dependency overlap via Mesh queries
            // For now, simple non-overlapping file check
            group.push(other);
            used.add(other.target);
          }
        }

        groups.push(group);
      }
    }

    return groups;
  }

  async propagate(action: Action): Promise<Effects> {
    const effects: Effects = {
      modified: [],
      added: [],
      removed: [],
      propagated: new Map(),
      tokens_used: 0
    };

    // Emit propagation event to Mesh (start)
    const requestId = await this.mesh.emit({
      type: 'llm_request',
      payload: {
        action: action.operation.type,
        target: action.operation.target,
        context: action.operation.context,
        tokens_estimated: action.tokens
      }
    });

    // Execute operation via LLM
    try {
      // Lazy-initialize ModelRouter
      if (!this.router) {
        const { ModelRouter } = await import('../llm/model-router.js');
        this.router = new ModelRouter({
          lmstudioURL: process.env.LMSTUDIO_URL || 'http://localhost:1234'
        });
        await this.router.initialize();
      }

      // Get bounded context for the action
      const context = await this.bound_context(action.operation);

      // Build prompt
      const { buildPrompt, parseResponse } = await import('./prompt-builder.js');
      const prompt = buildPrompt(action.operation, context);

      // Execute via ModelRouter
      const response = await this.router.execute({
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
        maxTokens: action.tokens
      });

      // Parse response
      const parsed = parseResponse(response.content);

      // Update effects with modifications
      parsed.modifications.forEach(mod => {
        if (mod.action === 'create') {
          effects.added.push({
            path: mod.file,
            content: mod.content,
            type: 'file'
          } as any);
        } else if (mod.action === 'edit') {
          effects.modified.push({
            path: mod.file,
            content: mod.content,
            type: 'file'
          } as any);
        } else if (mod.action === 'delete') {
          effects.removed.push(mod.file);
        }
      });

      effects.tokens_used = response.tokensUsed?.total || action.tokens;

      // Emit completion event
      await this.mesh.emit({
        type: 'llm_response',
        parent_id: requestId,
        payload: {
          action: action.operation.type,
          target: action.operation.target,
          tokens_used: effects.tokens_used,
          status: 'completed',
          explanation: parsed.explanation,
          modifications_count: parsed.modifications.length
        }
      });

      // Record success for learning (lazy-load memory systems)
      if (effects.modified.length > 0 || effects.added.length > 0) {
        await this.recordSuccess(action, effects, parsed.explanation);
      }

    } catch (error: any) {
      // Graceful fallback if LMStudio unavailable
      console.warn('[MeshSemanticField] LLM execution failed:', error.message);

      // Emit error event
      await this.mesh.emit({
        type: 'llm_response',
        parent_id: requestId,
        payload: {
          action: action.operation.type,
          target: action.operation.target,
          tokens_used: 0,
          status: 'failed',
          error: error.message
        }
      });

      effects.tokens_used = 0;
    }

    // Update position in semantic space
    if (action.operation.coordinate) {
      const path = this.navigate(this.position, action.operation.coordinate);
      this.position = path[path.length - 1];
    }

    return effects;
  }

  /**
   * Record successful operation for learning
   */
  private async recordSuccess(action: Action, effects: Effects, explanation: string): Promise<void> {
    try {
      // Skip if constitution evolver not initialized
      if (!this.constitution) {
        return;
      }

      // Extract patterns from this successful operation
      const patterns = new Map<string, number>();

      // Pattern: operation type success
      patterns.set(`${action.operation.type}_success`, 1.0);

      // Pattern: successful with modifications
      if (effects.modified.length > 0) {
        patterns.set('prefer_edit_over_rewrite', 0.9);
      }

      // Pattern: token efficiency
      if (effects.tokens_used < action.tokens) {
        patterns.set('token_efficient', 0.85);
      }

      // Update constitution with EMA
      await this.constitution.updateConstitution(patterns, {
        tasks_completed: 1,
        avg_success_rate: action.confidence,
        total_tokens_used: effects.tokens_used,
        avg_confidence: action.confidence,
        avg_response_time_ms: 0
      });

      // Emit task_completed event for consolidation
      await this.mesh.emit({
        type: 'task_completed',
        payload: {
          operation: action.operation,
          effects: {
            modified_count: effects.modified.length,
            added_count: effects.added.length,
            removed_count: effects.removed.length
          },
          tokens_used: effects.tokens_used,
          confidence: action.confidence,
          explanation,
          patterns: Array.from(patterns.entries())
        }
      });

    } catch (error: any) {
      // Don't fail the operation if learning fails
      console.warn('[MeshSemanticField] Failed to record success:', error.message);
    }
  }

  async update_field(chunks: CodeChunk[]): Promise<void> {
    // Store chunks as semantic_chunk events in Mesh
    for (const chunk of chunks) {
      // Generate embedding if not present
      if (!chunk.embedding) {
        chunk.embedding = await this.embeddings.embed(chunk.content);
      }

      // Assign coordinate if not present
      if (!chunk.coordinate) {
        chunk.coordinate = this.assignCoordinate(chunk.path, chunk.content);
      }

      // Store in Mesh
      await this.mesh.emit({
        type: 'semantic_chunk' as any, // Will add to EventType in next step
        payload: {
          chunk_id: chunk.id,
          path: chunk.path,
          content: chunk.content,
          dependencies: chunk.dependencies,
          tokens: chunk.tokens,
          coordinate: chunk.coordinate
        },
        embedding: chunk.embedding
      });

      // Update cache
      this.chunkCache.set(chunk.id, chunk);
    }

    this.lastCacheUpdate = Date.now();
  }

  navigate(from: SemanticCoordinate, to: SemanticCoordinate): SemanticCoordinate[] {
    // Linear interpolation through semantic space
    const steps = 10;
    const path: SemanticCoordinate[] = [];

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      path.push({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        z: from.z + (to.z - from.z) * t,
        entropy: from.entropy + (to.entropy - from.entropy) * t,
        relevance: from.relevance + (to.relevance - from.relevance) * t,
        confidence: from.confidence + (to.confidence - from.confidence) * t
      });
    }

    return path;
  }

  density(coordinate: SemanticCoordinate): number {
    // Measure information density at point
    // Use cached chunks for performance
    let density = 0;

    const chunks = Array.from(this.chunkCache.values());
    for (const chunk of chunks) {
      if (chunk.coordinate) {
        const distance = this.distance(coordinate, chunk.coordinate);
        density += Math.exp(-distance * distance);
      }
    }

    return Math.min(1, density / Math.max(1, this.chunkCache.size));
  }

  curvature(coordinate: SemanticCoordinate): number {
    // Measure field curvature (complexity gradient)
    const samples = 8;
    const radius = 0.1;
    const densities: number[] = [];

    for (let i = 0; i < samples; i++) {
      const angle = (i / samples) * Math.PI * 2;
      const sample: SemanticCoordinate = {
        x: coordinate.x + Math.cos(angle) * radius,
        y: coordinate.y + Math.sin(angle) * radius,
        z: coordinate.z,
        entropy: coordinate.entropy,
        relevance: coordinate.relevance,
        confidence: coordinate.confidence
      };
      densities.push(this.density(sample));
    }

    // Calculate variance
    const mean = densities.reduce((a, b) => a + b, 0) / densities.length;
    const variance = densities.reduce((sum, d) => sum + (d - mean) ** 2, 0) / densities.length;

    return Math.sqrt(variance);
  }

  // Private helper methods

  private async indexProject(projectPath: string): Promise<void> {
    const files = await this.getSourceFiles(projectPath);

    for (const file of files) {
      const content = await fs.readFile(file, 'utf-8');
      const chunk: CodeChunk = {
        id: this.hashPath(file),
        path: file,
        content,
        dependencies: this.extractDependencies(content, file),
        tokens: this.estimateTokens(content),
        coordinate: this.assignCoordinate(file, content)
      };

      await this.update_field([chunk]);
    }
  }

  private async getSourceFiles(dir: string): Promise<string[]> {
    const files: string[] = [];

    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          // Skip common non-source directories
          if (!['node_modules', '.git', 'dist', 'build', 'coverage'].includes(entry.name)) {
            files.push(...await this.getSourceFiles(fullPath));
          }
        } else if (entry.isFile()) {
          // Include source files
          if (/\.(ts|js|tsx|jsx|py|rs|go|java|cpp|c|h|hpp)$/.test(entry.name)) {
            files.push(fullPath);
          }
        }
      }
    } catch (error) {
      // Ignore permission errors
      if ((error as any).code !== 'EACCES') {
        throw error;
      }
    }

    return files;
  }

  private extractDependencies(content: string, filePath: string): string[] {
    const deps: string[] = [];
    const ext = path.extname(filePath);

    if (['.ts', '.js', '.tsx', '.jsx'].includes(ext)) {
      // ES6 imports
      const importRegex = /import\s+.*?\s+from\s+['"]([^'"]+)['"]/g;
      let match;
      while ((match = importRegex.exec(content)) !== null) {
        deps.push(this.resolveImport(match[1], filePath));
      }

      // CommonJS requires
      const requireRegex = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
      while ((match = requireRegex.exec(content)) !== null) {
        deps.push(this.resolveImport(match[1], filePath));
      }
    }

    return deps;
  }

  private resolveImport(importPath: string, fromFile: string): string {
    if (importPath.startsWith('.')) {
      const dir = path.dirname(fromFile);
      return path.resolve(dir, importPath);
    }
    return importPath;  // npm module
  }

  private async getConnectedChunks(
    ids: string[],
    maxDepth: number
  ): Promise<Set<string>> {
    const connected = new Set<string>(ids);
    const queue: Array<[string, number]> = ids.map(id => [id, 0]);
    const visited = new Set<string>();

    while (queue.length > 0) {
      const [current, depth] = queue.shift()!;

      if (visited.has(current) || depth > maxDepth) {
        continue;
      }

      visited.add(current);
      connected.add(current);

      // Get dependencies from chunk payload
      const chunk = await this.getChunkById(current);
      if (chunk) {
        for (const dep of chunk.dependencies) {
          const depId = this.hashPath(dep);
          if (!visited.has(depId)) {
            queue.push([depId, depth + 1]);
          }
        }
      }
    }

    return connected;
  }

  private async getChunkById(id: string): Promise<CodeChunk | null> {
    // Check cache first
    if (this.chunkCache.has(id) && Date.now() - this.lastCacheUpdate < this.cacheExpiry) {
      return this.chunkCache.get(id)!;
    }

    // Query from Mesh
    const result = await this.mesh.query(
      `SELECT id, payload, embedding
       FROM events
       WHERE type = 'semantic_chunk' AND id = $1 AND room_id = $2
       LIMIT 1`,
      [id, this.mesh.getRoomId()]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const row = result.rows[0];
    const chunk: CodeChunk = {
      id: row.id,
      path: row.payload.path,
      content: row.payload.content,
      embedding: row.embedding,
      coordinate: row.payload.coordinate,
      dependencies: row.payload.dependencies || [],
      tokens: row.payload.tokens
    };

    this.chunkCache.set(id, chunk);
    return chunk;
  }

  private async getChunksByIds(ids: Set<string>): Promise<CodeChunk[]> {
    if (ids.size === 0) {
      return [];
    }

    const idsArray = Array.from(ids);
    const result = await this.mesh.query(
      `SELECT id, payload, embedding
       FROM events
       WHERE type = 'semantic_chunk' AND id = ANY($1) AND room_id = $2`,
      [idsArray, this.mesh.getRoomId()]
    );

    return result.rows.map((row: any) => ({
      id: row.id,
      path: row.payload.path,
      content: row.payload.content,
      embedding: row.embedding,
      coordinate: row.payload.coordinate,
      dependencies: row.payload.dependencies || [],
      tokens: row.payload.tokens
    }));
  }

  private deriveConstraints(operation: Operation, focus: CodeChunk[]): Constraint[] {
    const constraints: Constraint[] = [];

    // Type constraints from TypeScript
    for (const chunk of focus) {
      if (chunk.path.endsWith('.ts') || chunk.path.endsWith('.tsx')) {
        constraints.push({
          type: 'type',
          specification: { file: chunk.path, strict: true },
          strength: 0.9
        });
      }
    }

    // Dependency constraints
    for (const chunk of focus) {
      for (const dep of chunk.dependencies) {
        constraints.push({
          type: 'dependency',
          specification: { from: chunk.id, to: dep },
          strength: 0.8
        });
      }
    }

    return constraints;
  }

  private calculateAperture(focus: CodeChunk[], peripheral: CodeChunk[]): number {
    const totalChunks = focus.length + peripheral.length;
    return Math.min(1, totalChunks / 50);
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2, 9);
  }

  private hashPath(filePath: string): string {
    return createHash('md5').update(filePath).digest('hex').substring(0, 8);
  }

  private estimateTokens(content: string): number {
    // Rough estimate: 1 token ≈ 4 characters
    return Math.ceil(content.length / 4);
  }

  private assignCoordinate(filePath: string, content: string): SemanticCoordinate {
    // Hash-based position assignment (deterministic)
    const hash = this.hashPath(filePath);
    const x = (parseInt(hash.substring(0, 2), 16) / 255) * 2 - 1;
    const y = (parseInt(hash.substring(2, 4), 16) / 255) * 2 - 1;
    const z = (parseInt(hash.substring(4, 6), 16) / 255) * 2 - 1;

    // Calculate entropy (complexity)
    const lines = content.split('\n').length;
    const entropy = Math.min(1, lines / 500);

    return {
      x, y, z,
      entropy,
      relevance: 0.5,
      confidence: 0.7
    };
  }

  private distance(a: SemanticCoordinate, b: SemanticCoordinate): number {
    return Math.sqrt(
      (a.x - b.x) ** 2 +
      (a.y - b.y) ** 2 +
      (a.z - b.z) ** 2
    );
  }
}
