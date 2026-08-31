import { FREE_TIER_MODEL } from '@/lib/openrouter-constants';

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

function openRouterAuthHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': 'https://gmx-news.de',
    'X-Title': 'GMX AI',
  };
}

type OpenRouterKeyInfo = {
  limit_remaining: number | null;
  is_free_tier?: boolean;
};

export type OpenRouterAccess = {
  apiKey: string | null;
  /** Eigener Key hinterlegt, aber kein Guthaben → Free-Modell mit eigenem Key */
  freeTierMode: boolean;
  forcedModel: string | null;
  hasOwnKey: boolean;
};

export async function checkOpenRouterKeyHasBalance(apiKey: string): Promise<boolean> {
  try {
    const res = await fetch(`${OPENROUTER_BASE_URL}/key`, {
      headers: openRouterAuthHeaders(apiKey),
      cache: 'no-store',
    });

    if (!res.ok) {
      return true;
    }

    const json = (await res.json()) as { data?: OpenRouterKeyInfo };
    const data = json.data;
    if (!data) return true;

    if (data.is_free_tier) {
      return false;
    }

    if (data.limit_remaining !== null && data.limit_remaining <= 0) {
      return false;
    }

    return true;
  } catch {
    return true;
  }
}

/**
 * GMX AI hat keinen Account. Es wird – falls vorhanden – ein lokal hinterlegter
 * eigener OpenRouter-Schlüssel verwendet, ansonsten der zentrale Schlüssel aus
 * der Umgebungsvariable OPENROUTER_API_KEY.
 */
export async function resolveOpenRouterAccess(userId: string): Promise<OpenRouterAccess> {
  let userKey: string | null = null;
  // In Nexus we don't have user keys in the DB.

  const envKey = process.env.OPENROUTER_API_KEY?.trim() || null;
  const apiKey = userKey || envKey;

  if (!apiKey) {
    return {
      apiKey: null,
      freeTierMode: false,
      forcedModel: null,
      hasOwnKey: false,
    };
  }

  return {
    apiKey,
    freeTierMode: false,
    forcedModel: null,
    hasOwnKey: true,
  };
}
