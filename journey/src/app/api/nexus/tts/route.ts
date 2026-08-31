import { NextRequest } from 'next/server';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';

const TTS_MODEL = process.env.OPENROUTER_TTS_MODEL || 'microsoft/mai-voice-2';
const TTS_VOICE = process.env.OPENROUTER_TTS_VOICE || 'de-DE-Klaus:MAI-Voice-2';
const TTS_FORMAT = process.env.OPENROUTER_TTS_FORMAT || 'mp3';
const TTS_MAX_CHARS = 4096;

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
    return optionsResponse();
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { input } = body as { input?: string };

        if (!input || !input.trim()) {
            return jsonWithCors({ error: 'input ist erforderlich' }, { status: 400 });
        }

        const apiKey = process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY;
        if (!apiKey) {
            return jsonWithCors({ error: 'OPENROUTER_API_KEY nicht konfiguriert' }, { status: 500 });
        }

        const response = await fetch('https://openrouter.ai/api/v1/audio/speech', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': process.env.OPENROUTER_REFERER || 'https://nexus.local',
                'X-Title': 'Nexus News Intelligence',
            },
            body: JSON.stringify({
                model: TTS_MODEL,
                input: input.substring(0, TTS_MAX_CHARS),
                voice: TTS_VOICE,
                response_format: TTS_FORMAT,
            }),
        });

        if (!response.ok) {
            const errText = await response.text();
            return jsonWithCors(
                { error: `OpenRouter TTS ${response.status}: ${errText.substring(0, 400)}` },
                { status: response.status }
            );
        }

        const audioBuffer = await response.arrayBuffer();
        const contentType = TTS_FORMAT === 'mp3' ? 'audio/mpeg' : 'audio/pcm';

        return new Response(audioBuffer, {
            status: 200,
            headers: {
                'Content-Type': contentType,
                'Cache-Control': 'public, max-age=3600',
                ...CORS_HEADERS,
            },
        });
    } catch (err) {
        console.error('[tts] error:', err);
        return jsonWithCors(
            { error: err instanceof Error ? err.message : 'Unbekannter Fehler' },
            { status: 500 }
        );
    }
}
