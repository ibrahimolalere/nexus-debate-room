import { NextRequest } from 'next/server';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';
import { useMockContent, mockAssist } from '@/lib/mock-content';
import { chatCompletion, parseJsonFromLlm } from '@/lib/openrouter';

export async function OPTIONS() {
    return optionsResponse();
}

interface InfoboxFacts {
    facts: Array<{ label: string; value: string }>;
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { text, mode, segmentLabel } = body as {
            text: string;
            mode: 'summary' | 'child' | '5ws' | 'infobox';
            segmentLabel?: string;
        };

        if (!text || !mode) {
            return jsonWithCors({ error: 'text und mode sind erforderlich' }, { status: 400 });
        }

        if (useMockContent()) {
            return jsonWithCors({ result: mockAssist(String(text), String(mode)), simulated: true });
        }

        const prompts: Record<string, { system: string; user: string; maxTokens: number }> = {
            summary: {
                system:
                    'Du bist ein präziser Nachrichten-Assistent. Antworte auf Deutsch in maximal 2-3 klaren Sätzen. ' +
                    'Verwende ABSOLUT KEINE Markdown-Formatierung — keine **, keine #, keine Aufzählungen, keine Code-Blöcke. ' +
                    'Nur reiner Fließtext ohne Anführungszeichen am Anfang oder Ende.',
                user: `Fasse den folgenden Text aus dem Bereich "${segmentLabel || 'Story'}" in maximal 2-3 Sätzen zusammen. Sachlich, präzise, auf Deutsch. Nur Fließtext, kein Markdown.\n\nText:\n${text}`,
                maxTokens: 400,
            },
            child: {
                system:
                    'Du bist ein geduldiger Erklärer für ein 10-jähriges Kind. Antworte auf Deutsch in maximal 3 einfachen Sätzen. ' +
                    'Verwende ABSOLUT KEINE Markdown-Formatierung — keine **, keine #, keine Aufzählungen. ' +
                    'Nur reiner Fließtext.',
                user: `Erkläre den folgenden Text aus dem Bereich "${segmentLabel || 'Story'}" so, dass ein 10-jähriges Kind es versteht. Maximal 3 einfache Sätze, auf Deutsch. Nur Fließtext, kein Markdown.\n\nText:\n${text}`,
                maxTokens: 500,
            },
            '5ws': {
                system:
                    'Du bist ein Journalist und beantwortest die 5 W-Fragen knapp. Maximal 1 Satz pro Antwort, auf Deutsch. ' +
                    'Verwende KEIN Markdown, keine **, keine Spiegelstriche. Nur das exakte Zeilenformat.',
                user: `Beantworte die 5 W-Fragen zum folgenden Text aus dem Bereich "${segmentLabel || 'Story'}".
Genau dieses Format, eine Zeile pro Frage, max 1 Satz pro Antwort:
Wer? ...
Was? ...
Wann? ...
Wo? ...
Warum? ...

Text:
${text}`,
                maxTokens: 500,
            },
            infobox: {
                system:
                    'Du bist ein Fakten-Extraktor. Du antwortest ausschließlich mit einem JSON-Objekt. ' +
                    'Keine Erklärungen, kein Markdown-Wrapper, keine Code-Blöcke (```), keine Prosa davor oder danach.',
                user: `Extrahiere die 5-7 wichtigsten Schlüssel-Fakten aus dem folgenden Text aus dem Bereich "${segmentLabel || 'Story'}".

Antworte AUSSCHLIESSLICH mit einem JSON-Objekt in genau diesem Format (keine Code-Blöcke, kein Markdown-Wrapper, nichts anderes):
{"facts":[{"label":"Fakt-Name","value":"Wert oder kurzer Satz"},...]}

Wähle aussagekräftige Labels passend zum Inhalt (z.B. "Thema", "Beteiligte", "Zeitpunkt", "Ort", "Auslöser", "Reaktion", "Folgen", "Hintergrund", "Quelle", "Zahlen & Fakten").
Die Values sollen maximal 1-2 Sätze lang sein.

Text:
${text}`,
                maxTokens: 800,
            },
        };

        const cfg = prompts[mode] || prompts.summary;

        const raw = await chatCompletion(
            [
                { role: 'system', content: cfg.system },
                { role: 'user', content: cfg.user },
            ],
            { temperature: 0.3, maxTokens: cfg.maxTokens }
        );

        if (mode === 'infobox') {
            try {
                const parsed = parseJsonFromLlm<InfoboxFacts>(raw);
                if (parsed?.facts?.length) {
                    return jsonWithCors({
                        result: raw,
                        data: parsed,
                    });
                }
                return jsonWithCors(
                    { error: 'Infobox konnte nicht erstellt werden — keine Fakten erkannt.' },
                    { status: 422 }
                );
            } catch (parseErr) {
                console.error('[assist] infobox parse error:', parseErr, 'raw:', raw);
                return jsonWithCors(
                    {
                        error: `Infobox-Parsing fehlgeschlagen: ${parseErr instanceof Error ? parseErr.message : 'unknown'}`,
                    },
                    { status: 422 }
                );
            }
        }

        return jsonWithCors({ result: raw });
    } catch (err) {
        console.error('[assist] error:', err);
        return jsonWithCors(
            { error: err instanceof Error ? err.message : 'Unbekannter Fehler' },
            { status: 500 }
        );
    }
}
