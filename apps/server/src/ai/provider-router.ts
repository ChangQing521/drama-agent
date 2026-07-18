import db from '../db/knex';

export interface ProviderConfig {
  id: string;
  name: string;
  category: string;
  config: Record<string, unknown>;
  apiKey: string;
  baseUrl: string;
  model: string;
  isDefault: boolean;
}

/**
 * Load all providers for a given category from the database.
 */
export async function loadProviders(category: string): Promise<ProviderConfig[]> {
  const rows = await db('ai_providers')
    .where({ category })
    .orderBy('is_default', 'desc')
    .orderBy('create_time', 'desc');

  return rows.map(buildProviderConfig);
}

/**
 * Get the default provider for a category, or fall back to the first one.
 */
export async function getDefaultProvider(category: string): Promise<ProviderConfig | null> {
  const row = await db('ai_providers')
    .where({ category, is_default: 1 })
    .first();

  if (row) {
    return buildProviderConfig(row);
  }

  // Fall back to the first provider in this category
  const fallback = await db('ai_providers')
    .where({ category })
    .orderBy('create_time', 'desc')
    .first();

  return fallback ? buildProviderConfig(fallback) : null;
}

/**
 * Build a normalized ProviderConfig from a database row.
 * Parses the JSON config and extracts apiKey (no decryption yet).
 */
export function buildProviderConfig(row: Record<string, unknown>): ProviderConfig {
  const config = typeof row.config === 'string'
    ? JSON.parse(row.config) as Record<string, unknown>
    : (row.config as Record<string, unknown>) ?? {};

  return {
    id: row.id as string,
    name: row.name as string,
    category: row.category as string,
    config,
    apiKey: row.api_key as string,
    baseUrl: (config.baseUrl as string) ?? (config.base_url as string) ?? '',
    model: (config.model as string) ?? '',
    isDefault: row.is_default === 1,
  };
}
