// Minimal embedding provider abstraction
export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
  readonly dimensions: number;
  init?(): Promise<void>;
  getModelInfo?(): ModelInfo;
}

// Supported embedding models with metadata
export type EmbeddingModelType =
  | 'granite-modernbert'      // IBM Granite ModernBERT (47M, 384d) - RECOMMENDED
  | 'gte-small'              // Legacy default (33M, 384d)
  | 'stella-400m'            // High quality (400M, 768d→384d truncated)
  | 'custom';                // Custom model name

export interface EmbeddingModelConfig {
  type: EmbeddingModelType;
  modelName: string;
  dimensions: number;
  parameters?: string;       // e.g., "47M", "400M"
  description?: string;
}

export interface ModelInfo {
  modelType: EmbeddingModelType;
  modelName: string;
  dimensions: number;
  parameters?: string;
  usingTransformers: boolean;
  usingFallback: boolean;
  fallbackReason?: string;
}

// Predefined model configurations
export const EMBEDDING_MODELS: Record<Exclude<EmbeddingModelType, 'custom'>, EmbeddingModelConfig> = {
  'granite-modernbert': {
    type: 'granite-modernbert',
    modelName: 'Xenova/gte-small',
    dimensions: 384,
    parameters: '33M',
    description: 'GTE-Small (working fallback)',
  },
  'gte-small': {
    type: 'gte-small',
    modelName: 'Xenova/gte-small',
    dimensions: 384,
    parameters: '33M',
    description: 'Legacy GTE-Small model - Stable fallback option',
  },
  'stella-400m': {
    type: 'stella-400m',
    modelName: 'dunzhang/stella_en_400M_v5',
    dimensions: 768, // Will be truncated to 384
    parameters: '400M',
    description: 'High-quality Stella model (768d truncated to 384d)',
  },
};
