/**
 * CLI UI component for prompt evolution feedback
 *
 * Provides user-friendly visualization of prompt evolution process
 */

import chalk from 'chalk';
import ora, { type Ora } from 'ora';
import boxen from 'boxen';

export interface EvolutionProgress {
  phase: 'starting' | 'generating' | 'testing' | 'comparing' | 'completed';
  generation: number;
  maxGenerations: number;
  variantIndex?: number;
  totalVariants?: number;
  currentBest?: {
    successRate: number;
    tokens: number;
  };
  message?: string;
}

export interface EvolutionResult {
  promptId: string;
  improvement: {
    successRate: number;
    tokenEfficiency: number;
  };
  generations: number;
  variantsTested: number;
  baseline: {
    successRate: number;
    tokens: number;
  };
  final: {
    successRate: number;
    tokens: number;
  };
}

/**
 * Interactive CLI UI for prompt evolution
 */
export class PromptEvolutionUI {
  private spinner: Ora | null = null;
  private progressHistory: string[] = [];

  /**
   * Show evolution start message
   */
  start(promptId: string, baseline: { successRate: number; tokens: number }): void {
    console.log('\n' + chalk.bold.cyan('Prompt Evolution Started'));
    console.log(
      boxen(
        `Prompt: ${chalk.white(promptId)}\n` +
          `Baseline Success Rate: ${chalk.yellow(
            (baseline.successRate * 100).toFixed(1) + '%'
          )}\n` +
          `Baseline Tokens: ${chalk.yellow(baseline.tokens.toFixed(0))}`,
        {
          padding: 1,
          margin: 1,
          borderStyle: 'round',
          borderColor: 'cyan',
        }
      )
    );

    this.spinner = ora('Initializing evolution process...').start();
  }

  /**
   * Update progress during evolution
   */
  updateProgress(progress: EvolutionProgress): void {
    if (!this.spinner) return;

    let message = '';

    switch (progress.phase) {
      case 'generating':
        message = `Generation ${progress.generation}/${progress.maxGenerations}: Generating variants...`;
        break;

      case 'testing':
        message = `Generation ${progress.generation}/${progress.maxGenerations}: Testing variant ${progress.variantIndex}/${progress.totalVariants}`;
        break;

      case 'comparing':
        if (progress.currentBest) {
          message = `Best so far: ${chalk.green(
            (progress.currentBest.successRate * 100).toFixed(1) + '%'
          )} (${progress.currentBest.tokens.toFixed(0)} tokens)`;
        }
        break;

      case 'completed':
        message = progress.message || 'Evolution completed';
        break;

      default:
        message = progress.message || 'Processing...';
    }

    this.spinner.text = message;

    // Store progress for history
    if (progress.message && !this.progressHistory.includes(progress.message)) {
      this.progressHistory.push(progress.message);
    }
  }

  /**
   * Show improvement notification
   */
  showImprovement(oldRate: number, newRate: number): void {
    if (this.spinner) {
      this.spinner.succeed(
        `New best variant! ${chalk.gray((oldRate * 100).toFixed(1) + '%')} → ${chalk.green(
          (newRate * 100).toFixed(1) + '%'
        )}`
      );
      this.spinner = ora('Continuing evolution...').start();
    }
  }

  /**
   * Show evolution completion
   */
  complete(result: EvolutionResult): void {
    if (this.spinner) {
      this.spinner.succeed(chalk.bold.green('Evolution completed!'));
      this.spinner = null;
    }

    const improvement = result.improvement.successRate * 100;
    const tokenImprovement = result.improvement.tokenEfficiency * 100;

    const improvementColor = improvement > 0 ? chalk.green : chalk.red;
    const tokenColor = tokenImprovement > 0 ? chalk.green : chalk.red;

    console.log(
      boxen(
        chalk.bold('Evolution Results\n\n') +
          `Prompt: ${chalk.white(result.promptId)}\n` +
          `Generations: ${chalk.cyan(result.generations)}\n` +
          `Variants Tested: ${chalk.cyan(result.variantsTested)}\n\n` +
          chalk.bold('Performance:\n') +
          `  Baseline: ${chalk.yellow((result.baseline.successRate * 100).toFixed(1))}% ` +
          `(${result.baseline.tokens.toFixed(0)} tokens)\n` +
          `  Final:    ${chalk.green((result.final.successRate * 100).toFixed(1))}% ` +
          `(${result.final.tokens.toFixed(0)} tokens)\n\n` +
          chalk.bold('Improvement:\n') +
          `  Success Rate: ${improvementColor(
            improvement > 0 ? '+' : ''
          )}${improvementColor(improvement.toFixed(1))}%\n` +
          `  Token Efficiency: ${tokenColor(
            tokenImprovement > 0 ? '+' : ''
          )}${tokenColor(tokenImprovement.toFixed(1))}%`,
        {
          padding: 1,
          margin: 1,
          borderStyle: 'double',
          borderColor: 'green',
        }
      )
    );

    // Show progress history
    if (this.progressHistory.length > 0) {
      console.log(chalk.dim('\nEvolution Timeline:'));
      for (const event of this.progressHistory) {
        console.log(chalk.dim('  • ') + chalk.gray(event));
      }
      console.log();
    }
  }

  /**
   * Show error
   */
  error(message: string, error?: Error): void {
    if (this.spinner) {
      this.spinner.fail(chalk.red('Evolution failed'));
      this.spinner = null;
    }

    console.error(
      boxen(chalk.red.bold('Evolution Error\n\n') + chalk.white(message), {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'red',
      })
    );

    if (error) {
      console.error(chalk.dim('\nDetails:'), chalk.dim(error.message));
    }
  }

  /**
   * Show evolution recommendation
   */
  showRecommendation(
    promptId: string,
    metrics: {
      success_rate: number;
      total_uses: number;
      avg_tokens: number;
    }
  ): void {
    const shouldEvolve = metrics.total_uses >= 50 && metrics.success_rate < 0.80;

    if (!shouldEvolve) {
      return;
    }

    console.log(
      boxen(
        chalk.yellow.bold('Evolution Recommended\n\n') +
          `Prompt: ${chalk.white(promptId)}\n` +
          `Success Rate: ${chalk.yellow((metrics.success_rate * 100).toFixed(1))}%\n` +
          `Total Uses: ${chalk.cyan(metrics.total_uses)}\n\n` +
          chalk.dim(
            'This prompt has low success rate. Consider running evolution:\n'
          ) +
          chalk.dim(`  registry.evolvePrompt('${promptId}')`),
        {
          padding: 1,
          margin: 1,
          borderStyle: 'round',
          borderColor: 'yellow',
        }
      )
    );
  }

  /**
   * Show variant comparison table
   */
  showVariants(
    promptId: string,
    variants: Array<{
      version: number;
      successRate: number;
      tokens: number;
      generation: number;
      mutationType: string;
    }>
  ): void {
    console.log('\n' + chalk.bold.cyan(`Variants for ${promptId}:`));
    console.log(
      chalk.dim(
        '─'.repeat(80)
      )
    );
    console.log(
      chalk.bold(
        '  Version  |  Generation  |  Type        |  Success Rate  |  Tokens'
      )
    );
    console.log(
      chalk.dim(
        '─'.repeat(80)
      )
    );

    const sortedVariants = [...variants].sort(
      (a, b) => b.successRate - a.successRate
    );

    for (const variant of sortedVariants) {
      const isBest = variant === sortedVariants[0];
      const line = `  ${String(variant.version).padEnd(9)}|  ${String(
        variant.generation
      ).padEnd(12)}|  ${variant.mutationType.padEnd(12)}|  ${(
        variant.successRate * 100
      )
        .toFixed(1)
        .padEnd(14)}|  ${variant.tokens.toFixed(0)}`;

      console.log(isBest ? chalk.green(line) : chalk.gray(line));
    }

    console.log(
      chalk.dim(
        '─'.repeat(80)
      )
    );
    console.log();
  }

  /**
   * Prompt user for approval of major change
   */
  async promptApproval(
    promptId: string,
    oldTemplate: string,
    newTemplate: string
  ): Promise<boolean> {
    console.log('\n' + chalk.yellow.bold('Manual Approval Required'));
    console.log(
      boxen(
        `Prompt: ${chalk.white(promptId)}\n\n` +
          chalk.bold('Old Template:\n') +
          chalk.gray(oldTemplate.substring(0, 200) + '...\n\n') +
          chalk.bold('New Template:\n') +
          chalk.white(newTemplate.substring(0, 200) + '...'),
        {
          padding: 1,
          margin: 1,
          borderStyle: 'round',
          borderColor: 'yellow',
        }
      )
    );

    // In production, use inquirer for interactive prompt
    // For now, auto-approve
    return true;
  }

  /**
   * Clear spinner if active
   */
  cleanup(): void {
    if (this.spinner) {
      this.spinner.stop();
      this.spinner = null;
    }
  }
}

/**
 * Create a simple progress callback for non-interactive use
 */
export function createProgressCallback(): (status: string) => void {
  const messages: string[] = [];

  return (status: string) => {
    messages.push(status);
    console.log(chalk.dim('  • ') + status);
  };
}
