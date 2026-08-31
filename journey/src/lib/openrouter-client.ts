import { resolveOpenRouterAccess } from '@/lib/openrouter-billing';
import type { OpenRouterModel } from '@/lib/openrouter-models';

export { FREE_TIER_MODEL } from '@/lib/openrouter-constants';
export type { OpenRouterAccess } from '@/lib/openrouter-billing';

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export const OPENROUTER_HEADERS = {
  'HTTP-Referer': 'https://gmx-news.de',
  'X-Title': 'GMX AI',
};

export async function getOpenRouterAccess(userId: string) {
  return resolveOpenRouterAccess(userId);
}

export async function getOpenRouterApiKey(userId: string): Promise<string | null> {
  const access = await resolveOpenRouterAccess(userId);
  return access.apiKey;
}

export function openRouterAuthHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    ...OPENROUTER_HEADERS,
  };
}

let modelCache: { models: Map<string, OpenRouterModel>; expires: number } | null = null;

export async function fetchOpenRouterModelMeta(modelId: string): Promise<OpenRouterModel | null> {
  const now = Date.now();
  if (!modelCache || modelCache.expires < now) {
    const res = await fetch(`${OPENROUTER_BASE_URL}/models?output_modalities=all`, {
      next: { revalidate: 3600 },
    });
    const data = res.ok ? await res.json() : { data: [] };
    const map = new Map<string, OpenRouterModel>();
    for (const m of data.data ?? []) {
      map.set(m.id, m);
    }
    modelCache = { models: map, expires: now + 3600_000 };
  }
  return modelCache.models.get(modelId) ?? null;
}
