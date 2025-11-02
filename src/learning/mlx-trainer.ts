import * as fs from 'fs/promises'
import * as path from 'path'
import { spawn } from 'child_process'
import chalk from 'chalk'
import ora from 'ora'

export interface TrainingExample {
  input: string
  output: string
  context?: string
  score?: number
}

interface LoRAConfig {
  rank: number
  alpha: number
  dropout: number
  target_modules: string[]
  quantization: '4bit' | '8bit' | 'none'
}

/**
 * MLX Trainer - Continuous learning with LoRA
 * Uses Apple MLX for efficient on-device fine-tuning
 */
export class MLXTrainer {
  private dataPath: string
  private adapterPath: string
  private examples: TrainingExample[] = []
  private config: LoRAConfig = {
    rank: 8,
    alpha: 16,
    dropout: 0.05,
    target_modules: ['q_proj', 'k_proj', 'v_proj', 'o_proj'],
    quantization: '4bit'
  }
  
  constructor() {
    const home = process.env.HOME || process.env.USERPROFILE || '.'
    this.dataPath = path.join(home, '.zero', 'training')
    this.adapterPath = path.join(home, '.zero', 'adapters')
  }
  
  async initialize(): Promise<void> {
    // Create directories
    await fs.mkdir(this.dataPath, { recursive: true })
    await fs.mkdir(this.adapterPath, { recursive: true })
  }
  
  /**
   * Collect successful patterns for training
   */
  async collectPatterns(): Promise<void> {
    const spinner = ora('Collecting successful patterns...').start()
    
    try {
      // Load execution history
      const historyPath = path.join(this.dataPath, 'history.jsonl')
      
      if (await this.fileExists(historyPath)) {
        const content = await fs.readFile(historyPath, 'utf-8')
        const lines = content.split('\n').filter(l => l.trim())
        
        for (const line of lines) {
          const entry = JSON.parse(line)
          
          // Filter successful executions
          if (entry.success && entry.score > 0.8) {
            this.examples.push({
              input: entry.input,
              output: entry.output,
              context: entry.context,
              score: entry.score
            })
          }
        }
      }
      
      spinner.succeed(`Collected ${this.examples.length} successful patterns`)
      
      // Save filtered examples
      await this.saveExamples()
      
    } catch (error) {
      spinner.fail('Failed to collect patterns')
      throw error
    }
  }
  
  /**
   * Prepare training data in MLX format
   */
  async prepareData(): Promise<void> {
    const spinner = ora('Preparing training data...').start()
    
    try {
      // Split into train/valid/test
      const total = this.examples.length
      const trainSize = Math.floor(total * 0.8)
      const validSize = Math.floor(total * 0.1)
      
      const train = this.examples.slice(0, trainSize)
      const valid = this.examples.slice(trainSize, trainSize + validSize)
      const test = this.examples.slice(trainSize + validSize)
      
      // Convert to MLX format (chat format for instruction models)
      const formatExample = (ex: TrainingExample) => ({
        messages: [
          {
            role: 'system',
            content: ex.context || 'You are a code assistant that inhabits a semantic field.'
          },
          {
            role: 'user',
            content: ex.input
          },
          {
            role: 'assistant',
            content: ex.output
          }
        ]
      })
      
      // Save datasets
      await fs.writeFile(
        path.join(this.dataPath, 'train.jsonl'),
        train.map(e => JSON.stringify(formatExample(e))).join('\n')
      )
      
      await fs.writeFile(
        path.join(this.dataPath, 'valid.jsonl'),
        valid.map(e => JSON.stringify(formatExample(e))).join('\n')
      )
      
      await fs.writeFile(
        path.join(this.dataPath, 'test.jsonl'),
        test.map(e => JSON.stringify(formatExample(e))).join('\n')
      )
      
      spinner.succeed(`Prepared ${train.length} train, ${valid.length} valid, ${test.length} test examples`)
      
    } catch (error) {
      spinner.fail('Failed to prepare data')
      throw error
    }
  }
  
  /**
   * Start LoRA fine-tuning with MLX
   */
  async startTraining(modelId: string = 'base-model'): Promise<void> {
    console.log(chalk.cyan('\n═══ Starting LoRA Training ═══\n'))
    
    // Check if MLX is available
    const hasMlx = await this.checkMlxInstalled()
    if (!hasMlx) {
      console.log(chalk.yellow('Installing MLX...'))
      await this.installMlx()
    }
    
    // Create config file
    const config = {
      model: modelId,
      train: true,
      data: this.dataPath,
      ...this.config,
      iters: 500,
      batch_size: 4,
      learning_rate: 5e-5,
      warmup_steps: 100,
      save_every: 100,
      eval_every: 50,
      adapter_file: path.join(this.adapterPath, `${modelId}-lora.npz`)
    }
    
    await fs.writeFile(
      path.join(this.dataPath, 'lora_config.yaml'),
      this.toYaml(config)
    )
    
    // Run training
    const spinner = ora('Training LoRA adapter...').start()
    
    return new Promise((resolve, reject) => {
      const child = spawn('python', [
        '-m', 'mlx_lm.lora',
        '--config', path.join(this.dataPath, 'lora_config.yaml')
      ], {
        stdio: 'pipe'
      })
      
      let lastLine = ''
      
      child.stdout.on('data', (data) => {
        const lines = data.toString().split('\n')
        for (const line of lines) {
          if (line.includes('Iter')) {
            lastLine = line
            spinner.text = `Training: ${line}`
          }
        }
      })
      
      child.stderr.on('data', (data) => {
        console.error(chalk.red(data.toString()))
      })
      
      child.on('close', (code) => {
        if (code === 0) {
          spinner.succeed('Training completed')
          resolve()
        } else {
          spinner.fail('Training failed')
          reject(new Error(`Training exited with code ${code}`))
        }
      })
    })
  }
  
  /**
   * Deploy trained adapter
   */
  async deployAdapter(adapterId?: string): Promise<void> {
    const spinner = ora('Deploying adapter...').start()
    
    try {
      // List available adapters
      const files = await fs.readdir(this.adapterPath)
      const adapters = files.filter(f => f.endsWith('.npz'))
      
      if (adapters.length === 0) {
        spinner.fail('No adapters found')
        return
      }
      
      // Select adapter
      const selected = adapterId || adapters[0]
      const adapterFile = path.join(this.adapterPath, selected)
      
      // Fuse adapter with base model (if needed)
      // This creates a new model with LoRA weights merged
      const fusedPath = path.join(this.adapterPath, 'fused_model')
      
      await this.fuseAdapter(adapterFile, fusedPath)
      
      spinner.succeed(`Deployed adapter: ${selected}`)
      
      console.log(chalk.dim(`\nFused model saved to: ${fusedPath}`))
      console.log(chalk.dim('Load this model in LMStudio to use the fine-tuned version'))
      
    } catch (error) {
      spinner.fail('Failed to deploy adapter')
      throw error
    }
  }
  
  /**
   * Track successful execution for learning
   */
  async recordSuccess(
    input: string,
    output: string,
    context: string,
    score: number
  ): Promise<void> {
    const entry = {
      timestamp: Date.now(),
      input,
      output,
      context,
      score,
      success: true
    }
    
    const historyPath = path.join(this.dataPath, 'history.jsonl')
    await fs.appendFile(historyPath, JSON.stringify(entry) + '\n')
  }
  
  // Private helpers
  
  private async checkMlxInstalled(): Promise<boolean> {
    try {
      const child = spawn('python', ['-c', 'import mlx_lm'])
      return new Promise((resolve) => {
        child.on('close', (code) => resolve(code === 0))
      })
    } catch {
      return false
    }
  }
  
  private async installMlx(): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn('pip', ['install', 'mlx-lm', '--break-system-packages'], {
        stdio: 'inherit'
      })
      
      child.on('close', (code) => {
        if (code === 0) {
          resolve()
        } else {
          reject(new Error('Failed to install MLX'))
        }
      })
    })
  }
  
  private async fuseAdapter(adapterPath: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn('python', [
        '-m', 'mlx_lm.fuse',
        '--adapter-file', adapterPath,
        '--save-path', outputPath
      ])
      
      child.on('close', (code) => {
        if (code === 0) {
          resolve()
        } else {
          reject(new Error('Failed to fuse adapter'))
        }
      })
    })
  }
  
  private async saveExamples(): Promise<void> {
    const examplesPath = path.join(this.dataPath, 'examples.json')
    await fs.writeFile(examplesPath, JSON.stringify(this.examples, null, 2))
  }
  
  private async fileExists(path: string): Promise<boolean> {
    try {
      await fs.access(path)
      return true
    } catch {
      return false
    }
  }
  
  private toYaml(obj: any, indent: number = 0): string {
    const lines: string[] = []
    const spaces = ' '.repeat(indent)
    
    for (const [key, value] of Object.entries(obj)) {
      if (value === null || value === undefined) continue
      
      if (typeof value === 'object' && !Array.isArray(value)) {
        lines.push(`${spaces}${key}:`)
        lines.push(this.toYaml(value, indent + 2))
      } else if (Array.isArray(value)) {
        lines.push(`${spaces}${key}:`)
        for (const item of value) {
          lines.push(`${spaces}  - ${item}`)
        }
      } else {
        lines.push(`${spaces}${key}: ${value}`)
      }
    }
    
    return lines.join('\n')
  }
}

/**
 * Continuous constitution evolution
 * Learns and updates agent behavior patterns
 */
export class ConstitutionEvolver {
  private historyPath: string
  private constitutionPath: string
  
  constructor() {
    const home = process.env.HOME || process.env.USERPROFILE || '.'
    this.historyPath = path.join(home, '.zero', 'evolution', 'history.jsonl')
    this.constitutionPath = path.join(home, '.zero', 'constitution.json')
  }
  
  async evolve(): Promise<void> {
    // Analyze successful patterns
    const patterns = await this.analyzePatterns()
    
    // Update constitution
    await this.updateConstitution(patterns)
  }
  
  private async analyzePatterns(): Promise<Map<string, number>> {
    const patterns = new Map<string, number>()
    
    // Load history
    if (await this.fileExists(this.historyPath)) {
      const content = await fs.readFile(this.historyPath, 'utf-8')
      const lines = content.split('\n').filter(l => l.trim())
      
      for (const line of lines) {
        const entry = JSON.parse(line)
        
        // Extract patterns from successful executions
        if (entry.success && entry.score > 0.9) {
          // Simple pattern extraction (can be more sophisticated)
          const patterns_found = this.extractPatterns(entry.output)
          
          for (const pattern of patterns_found) {
            patterns.set(pattern, (patterns.get(pattern) || 0) + entry.score)
          }
        }
      }
    }
    
    return patterns
  }
  
  private extractPatterns(text: string): string[] {
    const patterns: string[] = []
    
    // Look for common coding patterns
    if (text.includes('async')) patterns.push('prefer_async')
    if (text.includes('const')) patterns.push('prefer_const')
    if (text.includes('=>')) patterns.push('prefer_arrow_functions')
    if (text.includes('interface')) patterns.push('use_interfaces')
    if (text.includes('try') && text.includes('catch')) patterns.push('handle_errors')
    
    return patterns
  }
  
  private async updateConstitution(patterns: Map<string, number>): Promise<void> {
    // Load existing constitution
    let constitution: any = { patterns: {}, preferences: {}, version: 1 }
    
    if (await this.fileExists(this.constitutionPath)) {
      const content = await fs.readFile(this.constitutionPath, 'utf-8')
      constitution = JSON.parse(content)
    }
    
    // Update patterns with exponential moving average
    const alpha = 0.1  // Learning rate

    for (const [pattern, score] of Array.from(patterns)) {
      const current = constitution.patterns[pattern] || 0.5
      constitution.patterns[pattern] = current * (1 - alpha) + score * alpha
    }
    
    // Increment version
    constitution.version++
    
    // Save updated constitution
    await fs.writeFile(
      this.constitutionPath,
      JSON.stringify(constitution, null, 2)
    )
    
    console.log(chalk.green(`✓ Constitution evolved to v${constitution.version}`))
  }
  
  private async fileExists(path: string): Promise<boolean> {
    try {
      await fs.access(path)
      return true
    } catch {
      return false
    }
  }
}
