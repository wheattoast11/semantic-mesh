/**
 * ConsolidationService - Hippocampal Sharp Wave Ripple-inspired Memory Consolidation
 *
 * Implements biological memory consolidation analogous to hippocampal replay:
 * - Sharp Wave Ripples (SWRs): Emerge from recurrent excitation in CA3
 * - Sequence Replay: Successful operation patterns are replayed during consolidation
 * - Hippocampus→Cortex Transfer: Converts episodic memories to procedural knowledge
 * - Deep Learning Feature Extraction: Identifies ripples via semantic clustering
 *
 * Architecture:
 * 1. Query Mesh for successful task completions (hippocampal encoding)
 * 2. Cluster related events via semantic similarity (SWR detection)
 * 3. Extract operation sequences from clusters (replay)
 * 4. Generate training examples for MLXTrainer (cortical consolidation)
 *
 * References:
 * - Buzsáki, G. (2015). Hippocampal sharp wave-ripple: A cognitive biomarker
 * - Foster, D.J. & Wilson, M.A. (2006). Reverse replay of behavioural sequences
 */

import type { TrainingExample } from '../learning/mlx-trainer.js'
import type { Mesh } from '../core/mesh.js'
import type { EmbeddingProvider } from '../embeddings/types.js'
import type { Event } from '../core/types.js'

// Re-export TrainingExample for external use
export type { TrainingExample }

interface OperationSequence {
  rippleId: string
  events: Event[]
  startTime: Date
  endTime: Date
  duration: number
  successRate: number
  semanticCohesion: number
  operationChain: string[]
}

export interface ConsolidationResult {
  rippleCount: number
  exampleCount: number
  avgSequenceLength: number
  timestamp: Date
  totalEventsProcessed: number
  successRate: number
  consolidationId: string
}

export interface ConsolidationConfig {
  minClusterSize?: number
  maxTemporalGap?: number
  minSuccessRate?: number
  dbscanEpsilon?: number
  dbscanMinPts?: number
  consolidationThreshold?: number
  autoScheduleEnabled?: boolean
  scheduleCron?: string
  cpuThreshold?: number
  lookbackLimit?: number
}

interface ClusterPoint {
  event: Event
  embedding: number[]
  clusterId: number
  visited: boolean
}

/**
 * ConsolidationService - Biological memory consolidation for semantic mesh
 *
 * Mimics hippocampal sharp wave ripples (SWRs) that enable memory transfer
 * from short-term episodic to long-term procedural memory.
 */
export class ConsolidationService {
  private mesh: Mesh
  private embeddings: EmbeddingProvider
  private config: Required<ConsolidationConfig>
  private consolidationCount: number = 0
  private lastConsolidation: Date | null = null
  private schedulerId: NodeJS.Timeout | null = null

  constructor(
    mesh: Mesh,
    embeddings: EmbeddingProvider,
    config: ConsolidationConfig = {}
  ) {
    this.mesh = mesh
    this.embeddings = embeddings

    this.config = {
      minClusterSize: config.minClusterSize ?? 3,
      maxTemporalGap: config.maxTemporalGap ?? 3600000,
      minSuccessRate: config.minSuccessRate ?? 0.8,
      dbscanEpsilon: config.dbscanEpsilon ?? 0.15,
      dbscanMinPts: config.dbscanMinPts ?? 3,
      consolidationThreshold: config.consolidationThreshold ?? 100,
      autoScheduleEnabled: config.autoScheduleEnabled ?? false,
      scheduleCron: config.scheduleCron ?? '0 2 * * *',
      cpuThreshold: config.cpuThreshold ?? 0.2,
      lookbackLimit: config.lookbackLimit ?? 1000,
    }
  }

  /**
   * Main consolidation flow - analogous to sleep-dependent memory consolidation
   *
   * 1. Query successful events (hippocampal replay candidates)
   * 2. Detect ripples via semantic clustering (CA3 recurrent excitation)
   * 3. Extract operation sequences (replay trajectories)
   * 4. Generate training examples (cortical consolidation)
   */
  async consolidate(): Promise<ConsolidationResult> {
    const startTime = new Date()
    const consolidationId = `consolidation_${Date.now()}`

    try {
      // Step 1: Query successful events from episodic memory
      const successfulEvents = await this.querySuccessfulEvents(
        this.config.lookbackLimit
      )

      if (successfulEvents.length === 0) {
        return {
          rippleCount: 0,
          exampleCount: 0,
          avgSequenceLength: 0,
          timestamp: startTime,
          totalEventsProcessed: 0,
          successRate: 0,
          consolidationId,
        }
      }

      // Step 2: Detect sharp wave ripples via semantic clustering
      const ripples = await this.clusterBySemanticSimilarity(successfulEvents)

      if (ripples.length === 0) {
        return {
          rippleCount: 0,
          exampleCount: 0,
          avgSequenceLength: 0,
          timestamp: startTime,
          totalEventsProcessed: successfulEvents.length,
          successRate: this.calculateSuccessRate(successfulEvents),
          consolidationId,
        }
      }

      // Step 3: Extract operation sequences from each ripple
      const sequences = await this.extractOperationSequences(ripples)

      // Step 4: Generate training examples for procedural memory
      const examples = await this.generateTrainingExamples(sequences)

      // Step 5: Store training examples (cortical consolidation)
      await this.saveTrainingExamples(examples, consolidationId)

      // Step 6: Emit consolidation event to mesh
      const avgSequenceLength =
        sequences.reduce((sum, seq) => sum + seq.events.length, 0) /
        sequences.length

      const result: ConsolidationResult = {
        rippleCount: ripples.length,
        exampleCount: examples.length,
        avgSequenceLength,
        timestamp: startTime,
        totalEventsProcessed: successfulEvents.length,
        successRate: this.calculateSuccessRate(successfulEvents),
        consolidationId,
      }

      await this.mesh.emit({
        type: 'consolidation_event',
        payload: result,
        confidence: result.successRate,
        metadata: {
          consolidation_id: consolidationId,
          ripple_count: String(ripples.length),
          example_count: String(examples.length),
        },
      })

      this.consolidationCount++
      this.lastConsolidation = startTime

      return result
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)

      await this.mesh.emit({
        type: 'consolidation_event',
        payload: {
          status: 'failed',
          error: errorMessage,
          consolidation_id: consolidationId,
        },
        confidence: 0,
      })

      throw new Error(`Consolidation failed: ${errorMessage}`)
    }
  }

  /**
   * Query successful events from semantic mesh
   * Filters for task_completed events with high confidence (>0.8)
   */
  async querySuccessfulEvents(limit: number): Promise<Event[]> {
    const result = await this.mesh.query(
      `
      SELECT
        id,
        created_at,
        type,
        room_id,
        embedding,
        path,
        parent_id,
        claimed_by,
        claimed_at,
        payload,
        metadata,
        confidence
      FROM events
      WHERE type = 'task_completed'
        AND confidence > $1
        AND room_id = $2
      ORDER BY created_at DESC
      LIMIT $3
      `,
      [this.config.minSuccessRate, this.mesh.getRoomId(), limit]
    )

    return result.rows.map((row: any) => ({
      id: row.id,
      created_at: new Date(row.created_at),
      type: row.type,
      room_id: row.room_id,
      embedding: row.embedding ? JSON.parse(row.embedding) : undefined,
      path: row.path,
      parent_id: row.parent_id,
      claimed_by: row.claimed_by,
      claimed_at: row.claimed_at ? new Date(row.claimed_at) : undefined,
      payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
      metadata: row.metadata,
      confidence: row.confidence,
    }))
  }

  /**
   * Cluster events by semantic similarity using DBSCAN
   *
   * DBSCAN (Density-Based Spatial Clustering) detects sharp wave ripples:
   * - Dense regions = ripples (successful pattern clusters)
   * - Noise points = isolated events (filtered out)
   * - No predetermined cluster count (emergent structure)
   *
   * Analogous to CA3 recurrent excitation forming coherent activity patterns
   */
  private async clusterBySemanticSimilarity(events: Event[]): Promise<Event[][]> {
    // Filter events with embeddings
    const eventsWithEmbeddings = events.filter(e => e.embedding && e.embedding.length > 0)

    if (eventsWithEmbeddings.length < this.config.minClusterSize) {
      return []
    }

    // Create cluster points
    const points: ClusterPoint[] = eventsWithEmbeddings.map(event => ({
      event,
      embedding: event.embedding!,
      clusterId: -1,
      visited: false,
    }))

    // DBSCAN clustering
    let clusterId = 0

    for (let i = 0; i < points.length; i++) {
      const point = points[i]

      if (point.visited) continue

      point.visited = true
      const neighbors = this.getNeighbors(point, points, this.config.dbscanEpsilon)

      if (neighbors.length < this.config.dbscanMinPts) {
        point.clusterId = -1
        continue
      }

      point.clusterId = clusterId
      this.expandCluster(point, neighbors, clusterId, points)
      clusterId++
    }

    // Group events by cluster ID
    const clusters = new Map<number, Event[]>()

    for (const point of points) {
      if (point.clusterId === -1) continue

      if (!clusters.has(point.clusterId)) {
        clusters.set(point.clusterId, [])
      }
      clusters.get(point.clusterId)!.push(point.event)
    }

    // Filter clusters by minimum size
    const ripples = Array.from(clusters.values()).filter(
      cluster => cluster.length >= this.config.minClusterSize
    )

    // Sort events within each ripple by timestamp
    return ripples.map(ripple =>
      ripple.sort((a, b) => a.created_at.getTime() - b.created_at.getTime())
    )
  }

  /**
   * Get neighbors within epsilon distance (cosine similarity)
   */
  private getNeighbors(
    point: ClusterPoint,
    allPoints: ClusterPoint[],
    epsilon: number
  ): ClusterPoint[] {
    const neighbors: ClusterPoint[] = []

    for (const other of allPoints) {
      if (point === other) continue

      const distance = this.cosineDistance(point.embedding, other.embedding)
      if (distance <= epsilon) {
        neighbors.push(other)
      }
    }

    return neighbors
  }

  /**
   * Expand cluster using DBSCAN algorithm
   */
  private expandCluster(
    point: ClusterPoint,
    neighbors: ClusterPoint[],
    clusterId: number,
    allPoints: ClusterPoint[]
  ): void {
    const queue = [...neighbors]

    while (queue.length > 0) {
      const current = queue.shift()!

      if (!current.visited) {
        current.visited = true
        const currentNeighbors = this.getNeighbors(
          current,
          allPoints,
          this.config.dbscanEpsilon
        )

        if (currentNeighbors.length >= this.config.dbscanMinPts) {
          queue.push(...currentNeighbors)
        }
      }

      if (current.clusterId === -1) {
        current.clusterId = clusterId
      }
    }
  }

  /**
   * Calculate cosine distance between two embeddings
   * Distance = 1 - cosine_similarity
   */
  private cosineDistance(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Embedding dimension mismatch')
    }

    let dotProduct = 0
    let normA = 0
    let normB = 0

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i]
      normA += a[i] * a[i]
      normB += b[i] * b[i]
    }

    const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB))
    return 1 - similarity
  }

  /**
   * Extract operation sequences from ripples
   * Identifies temporal chains of related operations
   */
  private async extractOperationSequences(
    ripples: Event[][]
  ): Promise<OperationSequence[]> {
    const sequences: OperationSequence[] = []

    for (let i = 0; i < ripples.length; i++) {
      const ripple = ripples[i]

      if (ripple.length === 0) continue

      // Filter events by temporal proximity
      const temporalChain = this.filterByTemporalProximity(
        ripple,
        this.config.maxTemporalGap
      )

      if (temporalChain.length < this.config.minClusterSize) continue

      const startTime = temporalChain[0].created_at
      const endTime = temporalChain[temporalChain.length - 1].created_at
      const duration = endTime.getTime() - startTime.getTime()

      // Calculate success rate
      const successCount = temporalChain.filter(
        e => e.confidence && e.confidence >= this.config.minSuccessRate
      ).length
      const successRate = successCount / temporalChain.length

      // Calculate semantic cohesion (average pairwise similarity)
      const cohesion = await this.calculateSemanticCohesion(temporalChain)

      // Extract operation chain
      const operationChain = temporalChain.map(event => {
        const payload = event.payload
        return (
          payload.operation ||
          payload.action ||
          payload.type ||
          event.type
        )
      })

      sequences.push({
        rippleId: `ripple_${i}_${Date.now()}`,
        events: temporalChain,
        startTime,
        endTime,
        duration,
        successRate,
        semanticCohesion: cohesion,
        operationChain,
      })
    }

    return sequences
  }

  /**
   * Filter events by temporal proximity
   * Events within maxTemporalGap of each other form a sequence
   */
  private filterByTemporalProximity(events: Event[], maxGap: number): Event[] {
    if (events.length === 0) return []

    const chain: Event[] = [events[0]]

    for (let i = 1; i < events.length; i++) {
      const prev = chain[chain.length - 1]
      const current = events[i]
      const gap = current.created_at.getTime() - prev.created_at.getTime()

      if (gap <= maxGap) {
        chain.push(current)
      }
    }

    return chain
  }

  /**
   * Calculate semantic cohesion of event sequence
   * Higher cohesion = more semantically related events
   */
  private async calculateSemanticCohesion(events: Event[]): Promise<number> {
    if (events.length < 2) return 1.0

    const embeddings = events
      .filter(e => e.embedding && e.embedding.length > 0)
      .map(e => e.embedding!)

    if (embeddings.length < 2) return 1.0

    let totalSimilarity = 0
    let comparisons = 0

    for (let i = 0; i < embeddings.length - 1; i++) {
      for (let j = i + 1; j < embeddings.length; j++) {
        const distance = this.cosineDistance(embeddings[i], embeddings[j])
        const similarity = 1 - distance
        totalSimilarity += similarity
        comparisons++
      }
    }

    return comparisons > 0 ? totalSimilarity / comparisons : 1.0
  }

  /**
   * Generate training examples from operation sequences
   * Converts episodic memories to procedural training data
   */
  private async generateTrainingExamples(
    sequences: OperationSequence[]
  ): Promise<TrainingExample[]> {
    const examples: TrainingExample[] = []

    for (const sequence of sequences) {
      const { events, operationChain, successRate, semanticCohesion } = sequence

      // Skip low-quality sequences
      if (successRate < this.config.minSuccessRate) continue
      if (semanticCohesion < 0.6) continue

      // Extract input/output pairs from sequence
      for (let i = 0; i < events.length - 1; i++) {
        const current = events[i]
        const next = events[i + 1]

        const input = this.formatEventAsInput(current, operationChain.slice(0, i + 1))
        const output = this.formatEventAsOutput(next)
        const context = this.generateSequenceContext(sequence, i)

        examples.push({
          input,
          output,
          context,
          score: (successRate + semanticCohesion) / 2,
        })
      }

      // Generate summary example for entire sequence
      const sequenceSummary = this.generateSequenceSummary(sequence)
      examples.push(sequenceSummary)
    }

    return examples
  }

  /**
   * Format event as training input
   */
  private formatEventAsInput(event: Event, priorOperations: string[]): string {
    const payload = event.payload
    const description =
      payload.description || payload.query || payload.task || JSON.stringify(payload)

    const context = priorOperations.length > 0
      ? `After: ${priorOperations.join(' → ')}\n\n`
      : ''

    return `${context}Task: ${description}`
  }

  /**
   * Format event as training output
   */
  private formatEventAsOutput(event: Event): string {
    const payload = event.payload
    return (
      payload.result ||
      payload.response ||
      payload.output ||
      JSON.stringify(payload)
    )
  }

  /**
   * Generate context for sequence position
   */
  private generateSequenceContext(sequence: OperationSequence, position: number): string {
    const { operationChain, duration, successRate } = sequence

    return [
      'You are learning from successful operation sequences.',
      `Sequence success rate: ${(successRate * 100).toFixed(1)}%`,
      `Duration: ${(duration / 1000).toFixed(1)}s`,
      `Operation chain: ${operationChain.join(' → ')}`,
      `Current position: ${position + 1}/${operationChain.length}`,
    ].join('\n')
  }

  /**
   * Generate summary training example for entire sequence
   */
  private generateSequenceSummary(sequence: OperationSequence): TrainingExample {
    const { events, operationChain, successRate, semanticCohesion } = sequence

    const firstEvent = events[0]
    const lastEvent = events[events.length - 1]

    const input = `Complete sequence: ${this.formatEventAsInput(firstEvent, [])}`
    const output = `Executed: ${operationChain.join(' → ')}\n\nResult: ${this.formatEventAsOutput(lastEvent)}`

    const context = [
      'This is a complete successful operation sequence.',
      `Success rate: ${(successRate * 100).toFixed(1)}%`,
      `Semantic cohesion: ${(semanticCohesion * 100).toFixed(1)}%`,
      `Steps: ${operationChain.length}`,
    ].join('\n')

    return {
      input,
      output,
      context,
      score: (successRate + semanticCohesion) / 2,
    }
  }

  /**
   * Save training examples to MLXTrainer format
   */
  private async saveTrainingExamples(
    examples: TrainingExample[],
    consolidationId: string
  ): Promise<void> {
    for (const example of examples) {
      await this.mesh.emit({
        type: 'training_example',
        payload: {
          ...example,
          consolidation_id: consolidationId,
        },
        confidence: example.score,
        metadata: {
          consolidation_id: consolidationId,
          example_type: 'consolidated',
        },
      })
    }
  }

  /**
   * Calculate overall success rate from events
   */
  private calculateSuccessRate(events: Event[]): number {
    if (events.length === 0) return 0

    const successCount = events.filter(
      e => e.confidence && e.confidence >= this.config.minSuccessRate
    ).length

    return successCount / events.length
  }

  /**
   * Schedule automatic consolidation
   * Triggers based on:
   * - Completed task threshold (100 tasks)
   * - Daily schedule (2am)
   * - CPU usage (<20%)
   */
  async scheduleAutoConsolidation(): Promise<void> {
    if (!this.config.autoScheduleEnabled) {
      console.log('Auto-consolidation not enabled')
      return
    }

    // Subscribe to task completion events
    const checkThreshold = async () => {
      const result = await this.mesh.query(
        `
        SELECT COUNT(*) as count
        FROM events
        WHERE type = 'task_completed'
          AND created_at > $1
          AND room_id = $2
        `,
        [
          this.lastConsolidation || new Date(0),
          this.mesh.getRoomId(),
        ]
      )

      const completedCount = parseInt(result.rows[0]?.count || '0')

      if (completedCount >= this.config.consolidationThreshold) {
        await this.triggerConsolidationIfIdle()
      }
    }

    // Check threshold every 5 minutes
    this.schedulerId = setInterval(checkThreshold, 5 * 60 * 1000)

    // Daily schedule at 2am
    const scheduleDaily = () => {
      const now = new Date()
      const next2am = new Date(now)
      next2am.setHours(2, 0, 0, 0)

      if (next2am <= now) {
        next2am.setDate(next2am.getDate() + 1)
      }

      const msUntil2am = next2am.getTime() - now.getTime()

      setTimeout(async () => {
        await this.triggerConsolidationIfIdle()
        scheduleDaily()
      }, msUntil2am)
    }

    scheduleDaily()
  }

  /**
   * Trigger consolidation if system is idle (low CPU usage)
   */
  private async triggerConsolidationIfIdle(): Promise<void> {
    const cpuUsage = await this.getCurrentCpuUsage()

    if (cpuUsage < this.config.cpuThreshold) {
      console.log(`Triggering auto-consolidation (CPU: ${(cpuUsage * 100).toFixed(1)}%)`)
      await this.consolidate()
    } else {
      console.log(`Skipping consolidation - CPU too high (${(cpuUsage * 100).toFixed(1)}%)`)
    }
  }

  /**
   * Get current CPU usage (simple heuristic)
   */
  private async getCurrentCpuUsage(): Promise<number> {
    const startUsage = process.cpuUsage()
    await new Promise(resolve => setTimeout(resolve, 100))
    const endUsage = process.cpuUsage(startUsage)

    const totalUsage = (endUsage.user + endUsage.system) / 1000000
    return Math.min(1, totalUsage / 100)
  }

  /**
   * Stop automatic consolidation scheduler
   */
  stopAutoConsolidation(): void {
    if (this.schedulerId) {
      clearInterval(this.schedulerId)
      this.schedulerId = null
      console.log('Auto-consolidation stopped')
    }
  }

  /**
   * Get consolidation statistics
   */
  getStats(): {
    consolidationCount: number
    lastConsolidation: Date | null
    autoScheduleEnabled: boolean
  } {
    return {
      consolidationCount: this.consolidationCount,
      lastConsolidation: this.lastConsolidation,
      autoScheduleEnabled: this.config.autoScheduleEnabled,
    }
  }
}
