// Enhanced NLP parsing for converting natural language to semantic tasks
import type { Task } from './core/types.js';

// Simple NLP parser for demonstration purposes
// In a real implementation, this would use more sophisticated NLP techniques

export interface ParsedTask {
  description: string;
  priority?: number;
  category?: string;
  tags?: string[];
  deadline?: Date;
}

export class NLPParser {
  /**
   * Parse natural language input into a structured task
   */
  static parse(input: string): ParsedTask {
    // Normalize input
    const normalized = input.trim().toLowerCase();
    
    // Extract priority (high, medium, low)
    let priority: number | undefined;
    if (normalized.includes('urgent') || normalized.includes('high priority')) {
      priority = 3;
    } else if (normalized.includes('medium priority') || normalized.includes('normal')) {
      priority = 2;
    } else if (normalized.includes('low priority') || normalized.includes('low')) {
      priority = 1;
    }
    
    // Extract category from keywords
    let category: string | undefined;
    const categories = ['code', 'data', 'research', 'design', 'marketing', 'writing'];
    for (const cat of categories) {
      if (normalized.includes(cat)) {
        category = cat;
        break;
      }
    }
    
    // Extract tags from keywords
    const tags: string[] = [];
    const tagKeywords = ['debug', 'test', 'review', 'optimize', 'document'];
    for (const tag of tagKeywords) {
      if (normalized.includes(tag)) {
        tags.push(tag);
      }
    }
    
    // Extract deadline from time-related phrases
    let deadline: Date | undefined;
    const now = new Date();
    
    // Look for time-related phrases
    if (normalized.includes('tomorrow')) {
      deadline = new Date(now);
      deadline.setDate(deadline.getDate() + 1);
    } else if (normalized.includes('today')) {
      deadline = new Date(now);
    } else if (normalized.includes('next week')) {
      deadline = new Date(now);
      deadline.setDate(deadline.getDate() + 7);
    }
    
    // Extract description (everything that's not metadata)
    const description = input.trim();
    
    return {
      description,
      priority,
      category,
      tags,
      deadline
    };
  }
  
  /**
   * Convert parsed task to semantic task structure
   */
  static toTask(parsed: ParsedTask): Task {
    return {
      id: `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      created_at: new Date(),
      type: 'task_pending',
      room_id: 'default', // Will be set by Mesh when emitted
      payload: {
        description: parsed.description,
        priority: parsed.priority || 1,
        category: parsed.category || 'general',
        tags: parsed.tags || [],
        deadline: parsed.deadline ? parsed.deadline.toISOString() : undefined,
      },
    };
  }
}