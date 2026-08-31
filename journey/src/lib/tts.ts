import { generateEdgeTTS, DEFAULT_EDGE_VOICE } from '@/lib/edge-tts';
import { OPENROUTER_BASE_URL, openRouterAuthHeaders } from '@/lib/openrouter-client';
import { resolveOpenRouterTtsConfig } from '@/lib/openrouter-constants';

export function isQuotaPlaceholderAudio(url: string | null | undefined): boolean {
  return !!url && url.includes('quota.m4a');
}

async function generateOpenRouterTTS(text: string, speed = 1): Promise<Buffer> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY not configured');
  }

  const { model, voice } = resolveOpenRouterTtsConfig();
  const clampedSpeed = Math.min(4, Math.max(0.25, speed));

  const res = await fetch(`${OPENROUTER_BASE_URL}/audio/speech`, {
    method: 'POST',
    headers: openRouterAuthHeaders(apiKey),
    body: JSON.stringify({
      model,
      input: text,
      voice,
      response_format: 'mp3',
      speed: clampedSpeed,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenRouter TTS error (${res.status}): ${errText}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0) {
    throw new Error('OpenRouter TTS returned empty audio');
  }

  return buffer;
}

async function generateElevenLabsTTS(text: string): Promise<Buffer> {
  const elevenLabsKey = process.env.ELEVENLABS_API_KEY;
  if (!elevenLabsKey) {
    throw new Error('ELEVENLABS_API_KEY not configured');
  }

  const voiceId = process.env.ELEVENLABS_VOICE_ID || 'Xb7hH8MSUJpSbSDYk0k2';
  const modelId = process.env.ELEVENLABS_TTS_MODEL || 'eleven_multilingual_v2';

  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'xi-api-key': elevenLabsKey,
    },
    body: JSON.stringify({
      text,
      model_id: modelId,
      voice_settings: {
        stability: 0.6,
        similarity_boost: 0.8,
        style: 0.3,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs error (${res.status}): ${errText}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0) {
    throw new Error('ElevenLabs returned empty audio');
  }

  return buffer;
}

export type SynthesizeSpeechOptions = {
  maxChars?: number;
  /** Playback speed 0.25–4 (OpenRouter) / mapped to Edge prosody rate */
  speed?: number;
};

/**
 * TTS-Fallback-Kette: OpenRouter → Edge TTS → ElevenLabs (falls konfiguriert).
 * Kein Quota-Platzhalter — wirft bei Totalausfall einen Fehler.
 */
export async function synthesizeSpeech(
  text: string,
  options?: SynthesizeSpeechOptions
): Promise<Buffer> {
  const input = text.trim().slice(0, options?.maxChars ?? 4000);
  if (!input) {
    throw new Error('Empty text for TTS');
  }

  const speed = options?.speed ?? 1;

  const providers: Array<{ name: string; fn: () => Promise<Buffer> }> = [];

  // 1. ElevenLabs (Prio 1)
  if (process.env.ELEVENLABS_API_KEY) {
    providers.push({ name: 'ElevenLabs', fn: () => generateElevenLabsTTS(input) });
  }

  // 2. OpenRouter (Prio 2)
  if (process.env.OPENROUTER_API_KEY) {
    providers.push({ name: 'OpenRouter', fn: () => generateOpenRouterTTS(input, speed) });
  }

  // 3. Edge TTS (Fallback)
  providers.push({
    name: 'Edge TTS',
    fn: () => generateEdgeTTS(input, DEFAULT_EDGE_VOICE, speed),
  });

  const errors: string[] = [];

  for (const provider of providers) {
    try {
      const buffer = await provider.fn();
      const ttsConfig = provider.name === 'OpenRouter' ? resolveOpenRouterTtsConfig() : null;
      const modelInfo = ttsConfig ? ` (${ttsConfig.model})` : '';
      console.log(`[TTS] Success via ${provider.name}${modelInfo} (${buffer.length} bytes, speed=${speed})`);
      return buffer;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[TTS] ${provider.name} failed:`, msg);
      errors.push(`${provider.name}: ${msg}`);
    }
  }

  throw new Error(`All TTS providers failed: ${errors.join(' | ')}`);
}
