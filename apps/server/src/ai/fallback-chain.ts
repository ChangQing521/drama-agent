import { loadProviders, type ProviderConfig } from './provider-router';

export interface FallbackOptions {
  maxRetries?: number;
  timeout?: number;
}

/**
 * Execute a function against providers in a category with fallback and retry logic.
 * Tries each provider in order. For each provider, retries up to maxRetries times.
 * Total attempts across all providers <= maxRetries (default 3).
 * Timeout per attempt defaults to 30000ms.
 */
export async function executeWithFallback<T>(
  category: string,
  fn: (provider: ProviderConfig) => Promise<T>,
  options?: FallbackOptions,
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 3;
  const timeout = options?.timeout ?? 30_000;

  const providers = await loadProviders(category);
  if (providers.length === 0) {
    throw new Error(`No providers found for category: ${category}`);
  }

  let lastError: Error | undefined;
  let attempts = 0;

  for (const provider of providers) {
    while (attempts < maxRetries) {
      attempts++;
      try {
        const result = await withTimeout(fn(provider), timeout);
        return result;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        console.warn(
          `[FallbackChain] Attempt ${attempts}/${maxRetries} failed for provider "${provider.name}": ${lastError.message}`,
        );
      }
    }
  }

  throw lastError ?? new Error('All providers exhausted');
}

/**
 * Alias for executeWithFallback with identical implementation.
 */
export const executeWithFallbackChain = executeWithFallback;

/**
 * Wrap a promise with a timeout.
 */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}
