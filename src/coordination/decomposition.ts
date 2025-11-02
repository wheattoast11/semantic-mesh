// Task decomposition via semantic similarity to historical decompositions
import { Mesh } from '../core/mesh.js';
import type { Task, Event } from '../core/types.js';

export interface DecompositionResult {
  subtasks: Task[];
  confidence: number;
  based_on?: string; // ID of similar historical task
}

export class TaskDecomposer {
  private mesh: Mesh;
  private similarityThreshold: number;

  constructor(mesh: Mesh, similarityThreshold: number = 0.1) {
    this.mesh = mesh;
    this.similarityThreshold = similarityThreshold;
  }

  async decompose(task: Task, maxSubtasks: number = 5): Promise<DecompositionResult> {
    // Generate task embedding if not present
    if (!task.embedding) {
      const textContent = task.payload.description || JSON.stringify(task.payload);
      task.embedding = await this.mesh.getEmbeddings().embed(textContent);
    }

    // Find similar historical tasks that were successfully decomposed
    const similar = await this.mesh.query(
      `
      WITH successful_parents AS (
        SELECT DISTINCT e1.id, e1.embedding, e1.path, e1.payload
        FROM events e1
        WHERE e1.type = 'task_completed'
        AND e1.path IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM events e2 
          WHERE e2.path <@ e1.path 
          AND e2.path != e1.path
          AND e2.type = 'task_completed'
        )
      )
      SELECT 
        sp.id,
        sp.path,
        sp.payload,
        sp.embedding <-> $1::vector as similarity,
        json_agg(
          json_build_object(
            'id', sub.id,
            'path', sub.path,
            'payload', sub.payload,
            'created_at', sub.created_at
          ) ORDER BY sub.created_at
        ) as subtasks
      FROM successful_parents sp
      JOIN events sub ON sub.path <@ sp.path AND sub.path != sp.path AND nlevel(sub.path) = nlevel(sp.path) + 1
      WHERE sp.embedding <-> $1::vector < $2
      GROUP BY sp.id, sp.path, sp.payload, sp.embedding
      ORDER BY sp.embedding <-> $1::vector
      LIMIT 3
      `,
      [JSON.stringify(task.embedding), this.similarityThreshold]
    );

    if (similar.rows.length > 0) {
      // Use historical decomposition as template
      const template = similar.rows[0];
      const subtaskTemplates = template.subtasks as any[];

      console.log(
        `Found similar task (similarity: ${template.similarity.toFixed(4)}), using as template`
      );

      // Generate subtasks based on template
      const subtasks: Task[] = await Promise.all(
        subtaskTemplates.slice(0, maxSubtasks).map(async (st: any, idx: number) => {
          const subtaskPath = task.path ? `${task.path}.${idx + 1}` : `${idx + 1}`;

          const subtaskDescription = st.payload.description || '';
          const subtaskEmbedding = await this.mesh.getEmbeddings().embed(subtaskDescription);

          return {
            id: '',
            created_at: new Date(),
            type: 'task_pending',
            room_id: task.room_id,
            embedding: subtaskEmbedding,
            path: subtaskPath,
            parent_id: task.id,
            payload: {
              description: subtaskDescription,
              priority: task.payload.priority || 1,
              inherited_from: template.id,
            },
          } as Task;
        })
      );

      return {
        subtasks,
        confidence: 1.0 - template.similarity,
        based_on: template.id,
      };
    }

    console.log('No similar historical decompositions found');
    return {
      subtasks: [],
      confidence: 0,
    };
  }

  async emitSubtasks(subtasks: Task[]): Promise<string[]> {
    if (subtasks.length === 0) {
      return [];
    }

    const storage = this.mesh.getStorage();
    const roomId = this.mesh.getRoomId();

    // Validate all subtasks have room_id matching mesh room_id
    for (const subtask of subtasks) {
      if (!subtask.room_id || subtask.room_id !== roomId) {
        throw new Error(
          `Subtask room_id mismatch: expected ${roomId}, got ${subtask.room_id}. All subtasks must have room_id matching the mesh room_id.`
        );
      }
    }

    // Use transaction to ensure all subtasks + decomposition event are atomic
    const ids = await storage.transaction(async (tx) => {
      const subtaskIds: string[] = [];

      // Emit all subtasks within transaction
      for (const subtask of subtasks) {
        const embedding = subtask.embedding ? JSON.stringify(subtask.embedding) : null;

        const result = await tx.query<{ id: string }>(
          `
          INSERT INTO events (type, room_id, embedding, path, parent_id, payload, confidence, created_at)
          VALUES ($1, $2, $3::vector, $4, $5, $6, $7, NOW())
          RETURNING id
          `,
          [
            'task_pending',
            subtask.room_id || roomId, // Use subtask room_id or mesh room_id as fallback
            embedding,
            subtask.path,
            subtask.parent_id,
            JSON.stringify(subtask.payload),
            subtask.confidence || null,
          ]
        );

        if (result.rows.length > 0) {
          subtaskIds.push(result.rows[0].id);
        }
      }

      // Emit decomposition event within same transaction
      const decompositionPayload = {
        parent_id: subtasks[0].parent_id,
        subtask_count: subtasks.length,
        subtask_ids: subtaskIds,
        timestamp: new Date().toISOString(),
      };

      await tx.query(
        `
        INSERT INTO events (type, room_id, payload, created_at)
        VALUES ($1, $2, $3, NOW())
        `,
        ['decomposition', roomId, JSON.stringify(decompositionPayload)]
      );

      return subtaskIds;
    });

    console.log(`Emitted ${subtasks.length} subtasks atomically`);
    return ids;
  }
}
