import { NextRequest } from 'next/server';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';
import { useMockContent, mockChat } from '@/lib/mock-content';
import { chatCompletion, type ChatMessage } from '@/lib/openrouter';

export async function OPTIONS() {
    return optionsResponse();
}

interface HistoryMessage {
    role: 'user' | 'assistant';
    content: string;
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { message, segmentContext, segmentLabel, history } = body as {
            message: string;
            segmentContext?: string;
            segmentLabel?: string;
            history?: HistoryMessage[];
        };

        if (!message || !message.trim()) {
            return jsonWithCors({ error: 'message ist erforderlich' }, { status: 400 });
        }

        /* Answer rather than 500 when there is no key, so the assistant can be
           exercised while testing. */
        if (useMockContent()) {
            return jsonWithCors({ result: mockChat(String(message)), simulated: true });
        }

        const apiKey = process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY;
        if (!apiKey) {
            return jsonWithCors({ error: 'OPENROUTER_API_KEY nicht konfiguriert' }, { status: 500 });
        }

        const systemPrompt =
            'Du bist ein hilfsbereiter KI-Assistent für eine Nachrichten-Story. ' +
            'Du beantwortest Fragen zum aktuellen Abschnitt auf Deutsch, präzise und sachlich. ' +
            'Verwende ABSOLUT KEINE Markdown-Formatierung — keine **, keine #, keine Aufzählungen, keine Code-Blöcke. ' +
            'Antworte in maximal 3-4 klaren Sätzen. Wenn du etwas nicht weißt, sage ehrlich, dass es im Text nicht steht.';

        const contextBlock = segmentContext
            ? `\n\nAktueller Abschnitt (${segmentLabel || 'Story'}):\n${segmentContext}\n`
            : '';

        const messages: ChatMessage[] = [
            { role: 'system', content: `${systemPrompt}${contextBlock}` },
            ...((history || []).slice(-10)),
            { role: 'user', content: message.trim() },
        ];

        const result = await chatCompletion(messages, { temperature: 0.4, maxTokens: 600 });

        return jsonWithCors({ result });
    } catch (err) {
        console.error('[chat] error:', err);
        return jsonWithCors(
            { error: err instanceof Error ? err.message : 'Unbekannter Fehler' },
            { status: 500 }
        );
    }
}
