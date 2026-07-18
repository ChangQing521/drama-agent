import type { ProviderConfig } from '../provider-router';

export interface GenerateTextOptions {
  temperature?: number;
  maxTokens?: number;
  system?: string;
}

export interface GenerateTextResult {
  text: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/**
 * Create a reusable OpenAI-compatible client object from a provider config.
 */
export function createOpenAIClient(provider: ProviderConfig) {
  const baseUrl = provider.baseUrl.replace(/\/+$/, '');
  const apiKey = provider.apiKey;
  const model = provider.model;

  return {
    baseUrl,
    apiKey,
    model,
    async request(path: string, body: Record<string, unknown>) {
      const url = `${baseUrl}${path}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(`OpenAI-compatible API error ${response.status}: ${text}`);
      }

      return response.json() as Promise<Record<string, unknown>>;
    },
  };
}

/**
 * Generate text using an OpenAI-compatible /v1/chat/completions endpoint.
 */
export async function generateText(
  prompt: string,
  provider: ProviderConfig,
  options?: GenerateTextOptions,
): Promise<GenerateTextResult> {
  const client = createOpenAIClient(provider);

  const messages: Array<{ role: string; content: string }> = [];
  if (options?.system) {
    messages.push({ role: 'system', content: options.system });
  }
  messages.push({ role: 'user', content: prompt });

  const body: Record<string, unknown> = {
    model: client.model,
    messages,
    temperature: options?.temperature ?? 0.7,
    max_tokens: options?.maxTokens ?? 2048,
  };

  const data = await client.request('/v1/chat/completions', body);
  const choices = data.choices as Array<Record<string, unknown>> | undefined;
  const text = (choices?.[0]?.message as Record<string, unknown>)?.content as string ?? '';
  const usage = data.usage as Record<string, number> | undefined;

  return {
    text,
    usage: usage
      ? {
          promptTokens: usage.prompt_tokens ?? 0,
          completionTokens: usage.completion_tokens ?? 0,
          totalTokens: usage.total_tokens ?? 0,
        }
      : undefined,
  };
}

/**
 * Generate text with automatic retry on failure.
 */
export async function generateTextWithRetry(
  prompt: string,
  provider: ProviderConfig,
  retries = 3,
  options?: GenerateTextOptions,
): Promise<GenerateTextResult> {
  let lastError: Error | undefined;

  for (let i = 0; i < retries; i++) {
    try {
      return await generateText(prompt, provider, options);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.warn(
        `[OpenAI-compatible] Retry ${i + 1}/${retries} for "${provider.name}": ${lastError.message}`,
      );
    }
  }

  throw lastError ?? new Error('generateTextWithRetry: all retries exhausted');
}
