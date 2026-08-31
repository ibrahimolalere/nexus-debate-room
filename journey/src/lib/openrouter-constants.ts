/** Kostenloses Standardmodell für Nutzer mit eigenem Key ohne Guthaben */
export const FREE_TIER_MODEL = 'cohere/north-mini-code:free';

/** Standard-Chat-LLM in GMX AI (Text, Code, Reasoning) */
export const CHAT_DEFAULT_MODEL = 'moonshotai/kimi-k2.7-code';

/**
 * Dediziertes OpenRouter-Bildmodell (unabhängig vom Chat-LLM).
 * FLUX.2 Klein 4B: sehr günstig, nur Bild-Output.
 */
export const OPENROUTER_IMAGE_MODEL = 'black-forest-labs/flux.2-klein-4b';

export function resolveOpenRouterImageModel(): string {
  return process.env.OPENROUTER_IMAGE_MODEL?.trim() || OPENROUTER_IMAGE_MODEL;
}

/**
 * Dediziertes OpenRouter-TTS-Modell (unabhängig vom Chat-LLM, z. B. Kimi).
 * Wird für Audiozusammenfassung, Audiobriefing, Reel/Storify-Voiceover etc. genutzt.
 */
export const OPENROUTER_TTS_MODEL = 'microsoft/mai-voice-2';
export const OPENROUTER_TTS_VOICE = 'de-DE-Klaus:MAI-Voice-2';

export function resolveOpenRouterTtsConfig() {
  return {
    model: process.env.OPENROUTER_TTS_MODEL?.trim() || OPENROUTER_TTS_MODEL,
    voice: process.env.OPENROUTER_TTS_VOICE?.trim() || OPENROUTER_TTS_VOICE,
  };
}

/** Modelle, die immer ihr volles OpenRouter-Output- und Kontext-Limit nutzen */
export const MODELS_WITH_FULL_LIMITS = new Set([
  FREE_TIER_MODEL,
  CHAT_DEFAULT_MODEL,
]);

/** Fallback, falls OpenRouter-Metadaten fehlen (North Mini: 64k Output) */
export const FREE_TIER_MAX_OUTPUT_TOKENS = 64_000;

export function modelUsesFullLimits(modelId: string): boolean {
  return MODELS_WITH_FULL_LIMITS.has(modelId);
}

export function resolveMaxOutputTokens(
  activeMaxTokens: number,
  options?: {
    modelId?: string;
    freeTier?: boolean;
    deepResearch?: boolean;
    modelMaxOutputTokens?: number | null;
  }
): number {
  const useFullLimits =
    !!options?.freeTier ||
    (options?.modelId != null && modelUsesFullLimits(options.modelId));

  if (useFullLimits) {
    const rawLimit = options?.modelMaxOutputTokens ?? FREE_TIER_MAX_OUTPUT_TOKENS;
    return Math.min(rawLimit, 16384);
  }
  if (options?.deepResearch) {
    return Math.max(activeMaxTokens, 8192);
  }
  return activeMaxTokens;
}
