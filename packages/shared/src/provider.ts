export type ProviderCategory = 'text' | 'image' | 'video';

export interface AIProvider {
  id: string;
  name: string;
  category: ProviderCategory;
  config: Record<string, unknown>;
  isDefault: boolean;
  createTime: number;
}

export interface CreateProviderInput {
  name: string;
  category: ProviderCategory;
  config: Record<string, unknown>;
  apiKey: string;
  isDefault?: boolean;
}
