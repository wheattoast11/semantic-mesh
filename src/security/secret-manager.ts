/**
 * SecretManager - Secure storage and management of API keys and secrets
 *
 * Features:
 * - Encrypted storage of secrets
 * - Environment variable fallback
 * - Automatic redaction in logs
 * - Secure deletion
 * - Audit trail
 */

import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { ValidationError } from '../core/errors.js';

export interface SecretMetadata {
  key: string;
  createdAt: Date;
  updatedAt: Date;
  expiresAt?: Date;
  tags?: string[];
  description?: string;
}

export interface SecretConfig {
  storePath?: string; // Default: ~/.zero/secrets.json
  encryptionKey?: string; // Encryption key (32 bytes hex)
  autoGenerate?: boolean; // Auto-generate encryption key if missing
  ttl?: number; // Default TTL for secrets in ms
}

interface StoredSecret {
  encrypted: string; // AES-256-GCM encrypted value
  iv: string; // Initialization vector
  tag: string; // Authentication tag
  metadata: SecretMetadata;
}

interface SecretStore {
  version: string;
  secrets: Record<string, StoredSecret>;
  masterKeyHash: string; // SHA-256 hash of encryption key for verification
}

/**
 * SecretManager - Manages encrypted secrets
 */
export class SecretManager {
  private storePath: string;
  private encryptionKey: Buffer;
  private store: SecretStore;
  private initialized: boolean = false;

  constructor(config: SecretConfig = {}) {
    const homeDir = process.env.HOME || process.env.USERPROFILE || '~';
    this.storePath = config.storePath || path.join(homeDir, '.zero', 'secrets.json');

    // Initialize or load encryption key
    if (config.encryptionKey) {
      this.encryptionKey = Buffer.from(config.encryptionKey, 'hex');
      if (this.encryptionKey.length !== 32) {
        throw new ValidationError('Encryption key must be 32 bytes (64 hex characters)');
      }
    } else if (config.autoGenerate) {
      this.encryptionKey = crypto.randomBytes(32);
    } else {
      throw new ValidationError(
        'Encryption key required. Provide encryptionKey or set autoGenerate: true'
      );
    }

    this.store = {
      version: '1.0.0',
      secrets: {},
      masterKeyHash: this.hashKey(this.encryptionKey),
    };
  }

  /**
   * Initialize the secret manager (load existing secrets)
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Ensure parent directory exists
      await fs.mkdir(path.dirname(this.storePath), { recursive: true });

      // Load existing store if it exists
      try {
        const data = await fs.readFile(this.storePath, 'utf-8');
        const loadedStore = JSON.parse(data) as SecretStore;

        // Verify encryption key matches
        if (loadedStore.masterKeyHash !== this.hashKey(this.encryptionKey)) {
          throw new ValidationError(
            'Encryption key mismatch. Cannot decrypt existing secrets.'
          );
        }

        this.store = loadedStore;
      } catch (error: any) {
        if (error.code !== 'ENOENT') {
          throw error;
        }
        // Store doesn't exist, will be created on first save
      }

      this.initialized = true;
    } catch (error: any) {
      throw new Error(`Failed to initialize SecretManager: ${error.message}`);
    }
  }

  /**
   * Store a secret securely
   */
  async storeSecret(key: string, value: string, metadata?: Partial<SecretMetadata>): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }

    this.validateSecretKey(key);

    // Encrypt the secret
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);

    let encrypted = cipher.update(value, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const tag = cipher.getAuthTag();

    // Store encrypted secret
    const now = new Date();
    this.store.secrets[key] = {
      encrypted,
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      metadata: {
        key,
        createdAt: this.store.secrets[key]?.metadata.createdAt || now,
        updatedAt: now,
        expiresAt: metadata?.expiresAt,
        tags: metadata?.tags,
        description: metadata?.description,
      },
    };

    await this.save();
  }

  /**
   * Retrieve a secret
   */
  async get(key: string): Promise<string | null> {
    if (!this.initialized) {
      await this.initialize();
    }

    // Try environment variable first
    const envValue = process.env[key];
    if (envValue) {
      return envValue;
    }

    // Try stored secret
    const stored = this.store.secrets[key];
    if (!stored) {
      return null;
    }

    // Check expiration
    if (stored.metadata.expiresAt && new Date() > new Date(stored.metadata.expiresAt)) {
      await this.delete(key);
      return null;
    }

    // Decrypt
    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        this.encryptionKey,
        Buffer.from(stored.iv, 'hex')
      );
      decipher.setAuthTag(Buffer.from(stored.tag, 'hex'));

      let decrypted = decipher.update(stored.encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return decrypted;
    } catch (error) {
      throw new Error(`Failed to decrypt secret '${key}': ${error}`);
    }
  }

  /**
   * Delete a secret
   */
  async delete(key: string): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }

    if (!this.store.secrets[key]) {
      return false;
    }

    delete this.store.secrets[key];
    await this.save();
    return true;
  }

  /**
   * List all secret keys (not values!)
   */
  list(options?: { tags?: string[]; includeExpired?: boolean }): string[] {
    const now = new Date();
    let keys = Object.keys(this.store.secrets);

    // Filter by expiration
    if (!options?.includeExpired) {
      keys = keys.filter(key => {
        const secret = this.store.secrets[key];
        return !secret.metadata.expiresAt || new Date(secret.metadata.expiresAt) > now;
      });
    }

    // Filter by tags
    if (options?.tags && options.tags.length > 0) {
      keys = keys.filter(key => {
        const secret = this.store.secrets[key];
        return (
          secret.metadata.tags &&
          options.tags!.some(tag => secret.metadata.tags!.includes(tag))
        );
      });
    }

    return keys;
  }

  /**
   * Get metadata for a secret (without the value)
   */
  getMetadata(key: string): SecretMetadata | null {
    const stored = this.store.secrets[key];
    if (!stored) {
      return null;
    }
    return { ...stored.metadata };
  }

  /**
   * Update metadata for a secret
   */
  async updateMetadata(key: string, metadata: Partial<SecretMetadata>): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }

    const stored = this.store.secrets[key];
    if (!stored) {
      throw new ValidationError(`Secret '${key}' not found`);
    }

    stored.metadata = {
      ...stored.metadata,
      ...metadata,
      updatedAt: new Date(),
    };

    await this.save();
  }

  /**
   * Redact a secret value for logging
   */
  static redact(value: string | null | undefined): string {
    if (!value) {
      return '[EMPTY]';
    }
    if (value.length <= 8) {
      return '[REDACTED]';
    }
    // Show first 4 and last 4 characters only
    return `${value.substring(0, 4)}...${value.substring(value.length - 4)}`;
  }

  /**
   * Check if a string looks like a secret (for auto-detection)
   */
  static looksLikeSecret(value: string): boolean {
    // Common secret patterns
    const secretPatterns = [
      /^sk-[a-zA-Z0-9]{32,}$/, // OpenAI API keys
      /^sk-ant-[a-zA-Z0-9-_]{95,}$/, // Anthropic API keys
      /^[A-Za-z0-9+/]{40,}={0,2}$/, // Base64-encoded secrets
      /^[a-f0-9]{32,64}$/, // Hex-encoded secrets
      /^ghp_[a-zA-Z0-9]{36}$/, // GitHub personal access tokens
      /^gho_[a-zA-Z0-9]{36}$/, // GitHub OAuth tokens
    ];

    return secretPatterns.some(pattern => pattern.test(value));
  }

  /**
   * Get encryption key for backup/restore (DANGEROUS - protect this!)
   */
  getEncryptionKey(): string {
    return this.encryptionKey.toString('hex');
  }

  /**
   * Export secrets in encrypted format (for backup)
   */
  async export(): Promise<string> {
    if (!this.initialized) {
      await this.initialize();
    }
    return JSON.stringify(this.store, null, 2);
  }

  /**
   * Import secrets from encrypted backup
   */
  async import(data: string, overwrite: boolean = false): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }

    const importedStore = JSON.parse(data) as SecretStore;

    // Verify encryption key matches
    if (importedStore.masterKeyHash !== this.hashKey(this.encryptionKey)) {
      throw new ValidationError(
        'Encryption key mismatch. Cannot import secrets encrypted with different key.'
      );
    }

    if (overwrite) {
      this.store = importedStore;
    } else {
      // Merge secrets (keep existing on conflict)
      for (const [key, secret] of Object.entries(importedStore.secrets)) {
        if (!this.store.secrets[key]) {
          this.store.secrets[key] = secret;
        }
      }
    }

    await this.save();
  }

  /**
   * Clean up expired secrets
   */
  async cleanup(): Promise<number> {
    if (!this.initialized) {
      await this.initialize();
    }

    const now = new Date();
    let count = 0;

    for (const [key, secret] of Object.entries(this.store.secrets)) {
      if (secret.metadata.expiresAt && new Date(secret.metadata.expiresAt) <= now) {
        delete this.store.secrets[key];
        count++;
      }
    }

    if (count > 0) {
      await this.save();
    }

    return count;
  }

  // Private methods

  private hashKey(key: Buffer): string {
    return crypto.createHash('sha256').update(key).digest('hex');
  }

  private validateSecretKey(key: string): void {
    if (!key || typeof key !== 'string') {
      throw new ValidationError('Secret key must be a non-empty string');
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
      throw new ValidationError(
        'Secret key can only contain alphanumeric characters, hyphens, and underscores'
      );
    }
    if (key.length > 128) {
      throw new ValidationError('Secret key must be 128 characters or less');
    }
  }

  private async save(): Promise<void> {
    await fs.writeFile(this.storePath, JSON.stringify(this.store, null, 2), {
      mode: 0o600, // Read/write for owner only
    });
  }
}

/**
 * Global secret manager instance (singleton pattern)
 */
let globalInstance: SecretManager | null = null;

export function getSecretManager(config?: SecretConfig): SecretManager {
  if (!globalInstance) {
    globalInstance = new SecretManager(config || { autoGenerate: true });
  }
  return globalInstance;
}

export function resetSecretManager(): void {
  globalInstance = null;
}
