/**
 * Proactive Skill Suggestions
 *
 * Analyzes task patterns and suggests relevant skills to install
 */

import { v4 as uuidv4 } from 'uuid';
import type { MagicNotification, SkillSuggestion, MagicAction } from './types.js';

export interface TaskPattern {
  taskType: string;
  count: number;
  successRate: number;
  lastOccurrence: Date;
  failures: number;
}

export class SkillSuggestions {
  private taskPatterns: Map<string, TaskPattern> = new Map();
  private suggestedSkills: Set<string> = new Set();
  private installedSkills: Set<string> = new Set();

  // Skill database with matching criteria
  private skillDatabase: Map<
    string,
    {
      name: string;
      matchKeywords: string[];
      benefits: {
        successRate: number;
        speedImprovement: number;
        description: string;
      };
      minOccurrences: number;
    }
  > = new Map([
    [
      'code-review-expert',
      {
        name: 'code-review-expert',
        matchKeywords: ['code review', 'review code', 'check code', 'lint', 'analyze code'],
        benefits: {
          successRate: 87,
          speedImprovement: 23,
          description: 'Expert code review with style checking and best practices',
        },
        minOccurrences: 5,
      },
    ],
    [
      'debugging-assistant',
      {
        name: 'debugging-assistant',
        matchKeywords: ['debug', 'fix bug', 'error', 'crash', 'exception'],
        benefits: {
          successRate: 82,
          speedImprovement: 35,
          description: 'Advanced debugging with stack trace analysis and root cause detection',
        },
        minOccurrences: 3,
      },
    ],
    [
      'test-generator',
      {
        name: 'test-generator',
        matchKeywords: ['test', 'unit test', 'testing', 'test coverage', 'jest', 'vitest'],
        benefits: {
          successRate: 91,
          speedImprovement: 45,
          description: 'Automatic test generation with edge case coverage',
        },
        minOccurrences: 4,
      },
    ],
    [
      'refactoring-specialist',
      {
        name: 'refactoring-specialist',
        matchKeywords: ['refactor', 'optimize', 'clean up', 'improve code', 'restructure'],
        benefits: {
          successRate: 85,
          speedImprovement: 28,
          description: 'Intelligent refactoring with pattern recognition and best practices',
        },
        minOccurrences: 6,
      },
    ],
    [
      'documentation-writer',
      {
        name: 'documentation-writer',
        matchKeywords: ['document', 'docs', 'readme', 'api docs', 'comment'],
        benefits: {
          successRate: 94,
          speedImprovement: 52,
          description: 'Clear, comprehensive documentation with examples',
        },
        minOccurrences: 5,
      },
    ],
  ]);

  /**
   * Track task occurrence
   */
  trackTask(taskDescription: string, success: boolean) {
    const taskType = this.extractTaskType(taskDescription);
    const existing = this.taskPatterns.get(taskType) || {
      taskType,
      count: 0,
      successRate: 0,
      lastOccurrence: new Date(),
      failures: 0,
    };

    const newCount = existing.count + 1;
    const successCount = existing.successRate * existing.count + (success ? 1 : 0);

    this.taskPatterns.set(taskType, {
      taskType,
      count: newCount,
      successRate: successCount / newCount,
      lastOccurrence: new Date(),
      failures: success ? existing.failures : existing.failures + 1,
    });
  }

  /**
   * Analyze patterns and generate suggestions
   */
  analyzePatternsAndSuggest(): MagicNotification[] {
    const notifications: MagicNotification[] = [];

    // Check each skill against patterns
    for (const [skillId, skill] of Array.from(this.skillDatabase.entries())) {
      // Skip if already suggested or installed
      if (this.suggestedSkills.has(skillId) || this.installedSkills.has(skillId)) {
        continue;
      }

      const matchingPatterns = this.findMatchingPatterns(skill.matchKeywords);
      const totalOccurrences = matchingPatterns.reduce((sum, p) => sum + p.count, 0);
      const avgSuccessRate =
        matchingPatterns.reduce((sum, p) => sum + p.successRate * p.count, 0) /
        Math.max(totalOccurrences, 1);
      const totalFailures = matchingPatterns.reduce((sum, p) => sum + p.failures, 0);

      // Suggest if minimum occurrences met
      if (totalOccurrences >= skill.minOccurrences) {
        this.suggestedSkills.add(skillId);
        notifications.push(
          this.createSuggestionNotification({
            skillName: skill.name,
            reason: this.buildReason(totalOccurrences, totalFailures, avgSuccessRate),
            confidence: this.calculateConfidence(totalOccurrences, skill.minOccurrences),
            benefits: skill.benefits,
            pattern: {
              taskType: matchingPatterns[0]?.taskType || 'general',
              frequency: totalOccurrences,
              recentFailures: totalFailures,
            },
          })
        );
      }
    }

    return notifications;
  }

  /**
   * Suggest skill based on task failure
   */
  suggestForFailure(taskDescription: string, failureCount: number): MagicNotification | null {
    const taskType = this.extractTaskType(taskDescription);

    // Find best matching skill
    for (const [skillId, skill] of Array.from(this.skillDatabase.entries())) {
      if (this.installedSkills.has(skillId)) continue;

      const matches = skill.matchKeywords.some((keyword) =>
        taskDescription.toLowerCase().includes(keyword.toLowerCase())
      );

      if (matches && failureCount >= 2) {
        this.suggestedSkills.add(skillId);
        return this.createSuggestionNotification({
          skillName: skill.name,
          reason: `This task has failed ${failureCount} times. The ${skill.name} skill might help.`,
          confidence: Math.min(failureCount * 0.3, 0.95),
          benefits: skill.benefits,
          pattern: {
            taskType,
            frequency: 1,
            recentFailures: failureCount,
          },
        });
      }
    }

    return null;
  }

  /**
   * Suggest skill based on semantic match
   */
  suggestBySemantic(taskDescription: string): MagicNotification | null {
    // Find best matching skill
    let bestMatch: { skillId: string; score: number } | null = null;

    for (const [skillId, skill] of Array.from(this.skillDatabase.entries())) {
      if (this.installedSkills.has(skillId) || this.suggestedSkills.has(skillId)) continue;

      const score = this.calculateSemanticMatch(taskDescription, skill.matchKeywords);
      if (score > 0.7 && (!bestMatch || score > bestMatch.score)) {
        bestMatch = { skillId, score };
      }
    }

    if (bestMatch) {
      const skill = this.skillDatabase.get(bestMatch.skillId)!;
      this.suggestedSkills.add(bestMatch.skillId);

      return this.createSuggestionNotification({
        skillName: skill.name,
        reason: `I found a skill that matches this task type`,
        confidence: bestMatch.score,
        benefits: skill.benefits,
      });
    }

    return null;
  }

  /**
   * Mark skill as installed
   */
  markInstalled(skillName: string) {
    this.installedSkills.add(skillName);
  }

  /**
   * Extract task type from description
   */
  private extractTaskType(description: string): string {
    const lower = description.toLowerCase();
    const types = [
      'review',
      'debug',
      'test',
      'refactor',
      'document',
      'optimize',
      'fix',
      'implement',
      'analyze',
    ];
    for (const type of types) {
      if (lower.includes(type)) return type;
    }
    return 'general';
  }

  /**
   * Find patterns matching keywords
   */
  private findMatchingPatterns(keywords: string[]): TaskPattern[] {
    const patterns: TaskPattern[] = [];

    for (const [taskType, pattern] of Array.from(this.taskPatterns.entries())) {
      const matches = keywords.some((keyword) =>
        taskType.toLowerCase().includes(keyword.toLowerCase())
      );
      if (matches) {
        patterns.push(pattern);
      }
    }

    return patterns.sort((a, b) => b.count - a.count);
  }

  /**
   * Calculate semantic match score
   */
  private calculateSemanticMatch(text: string, keywords: string[]): number {
    const lower = text.toLowerCase();
    const matches = keywords.filter((k) => lower.includes(k.toLowerCase()));
    return matches.length / keywords.length;
  }

  /**
   * Calculate confidence score
   */
  private calculateConfidence(occurrences: number, minOccurrences: number): number {
    return Math.min(0.5 + (occurrences / minOccurrences) * 0.4, 0.95);
  }

  /**
   * Build reason message
   */
  private buildReason(occurrences: number, failures: number, successRate: number): string {
    if (failures >= 2) {
      return `You've run ${occurrences} similar tasks with ${failures} failures. This skill could help.`;
    }
    return `You've run ${occurrences} similar tasks. This skill could make them faster.`;
  }

  /**
   * Create suggestion notification
   */
  private createSuggestionNotification(suggestion: SkillSuggestion): MagicNotification {
    return {
      id: uuidv4(),
      type: 'info',
      title: `Install ${suggestion.skillName}?`,
      message: suggestion.reason,
      timestamp: new Date(),
      duration: 10000,
      icon: '💡',
      actions: [
        {
          label: 'Install',
          handler: async () => {
            console.log(`Installing skill: ${suggestion.skillName}`);
            this.markInstalled(suggestion.skillName);
          },
          style: 'primary',
        },
        {
          label: 'Learn More',
          handler: async () => {
            console.log('Skill benefits:', suggestion.benefits);
          },
          style: 'secondary',
        },
      ],
      metadata: {
        suggestion,
        category: 'skill',
      },
    };
  }

  /**
   * Get suggestion stats
   */
  getStats() {
    return {
      totalPatterns: this.taskPatterns.size,
      suggestedSkills: this.suggestedSkills.size,
      installedSkills: this.installedSkills.size,
      availableSkills: this.skillDatabase.size,
      topPatterns: Array.from(this.taskPatterns.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
    };
  }
}
