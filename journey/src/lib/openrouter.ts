const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

export const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || 'deepseek/deepseek-v4-flash-0731';

const KIMI_DEFAULT_MAX_TOKENS = 32000;

export interface ChatMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

function isKimiModel(model: string): boolean {
    return /kimi/i.test(model);
}

/** DeepSeek-V4 / Reasoning-Modelle: Reasoning drosseln, sonst frisst es max_tokens. */
function wantsLowReasoning(model: string): boolean {
    return isKimiModel(model) || /deepseek/i.test(model) || /reason/i.test(model);
}

function extractMessageText(message: {
    content?: string | null | Array<{ type?: string; text?: string }>;
    reasoning?: string | null;
    reasoning_content?: string | null;
}): string {
    const content = message.content;
    if (typeof content === 'string' && content.trim()) return content.trim();
    if (Array.isArray(content)) {
        const joined = content
            .map((part) => (typeof part?.text === 'string' ? part.text : ''))
            .join('')
            .trim();
        if (joined) return joined;
    }

    const reasoning = (message.reasoning || message.reasoning_content || '').trim();
    if (reasoning) {
        const jsonStart = reasoning.indexOf('{');
        const jsonEnd = reasoning.lastIndexOf('}');
        if (jsonStart !== -1 && jsonEnd > jsonStart) {
            return reasoning.slice(jsonStart, jsonEnd + 1);
        }
        return reasoning;
    }

    return '';
}

export function hasOpenRouterKey(): boolean {
    return Boolean(
        (process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY || '').trim()
    );
}

function buildRequestBody(
    messages: ChatMessage[],
    options?: {
        model?: string;
        temperature?: number;
        maxTokens?: number;
        stream?: boolean;
        sort?: 'throughput' | 'latency';
    }
): { model: string; body: Record<string, unknown> } {
    const model = options?.model || DEFAULT_MODEL;
    const maxTokens = options?.maxTokens ?? (isKimiModel(model) ? KIMI_DEFAULT_MAX_TOKENS : 8000);
    const body: Record<string, unknown> = {
        model,
        messages,
        temperature: options?.temperature ?? 0.4,
        max_tokens: maxTokens,
        provider: { sort: options?.sort || 'throughput' },
    };
    if (options?.stream) body.stream = true;
    if (wantsLowReasoning(model)) {
        body.reasoning = { effort: 'low' };
    }
    return { model, body };
}

export async function chatCompletion(
    messages: ChatMessage[],
    options?: {
        model?: string;
        temperature?: number;
        maxTokens?: number;
        timeoutMs?: number;
        sort?: 'throughput' | 'latency';
    }
): Promise<string> {
    const apiKey = (process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY || '').trim();
    if (!apiKey) {
        throw new Error('OPENROUTER_API_KEY nicht konfiguriert');
    }

    const defaultTimeout = process.env.VERCEL === '1' ? 28_000 : 90_000;
    const timeoutMs = options?.timeoutMs ?? defaultTimeout;
    const { model, body } = buildRequestBody(messages, options);

    const response = await fetch(OPENROUTER_API_URL, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.OPENROUTER_REFERER || 'https://nexus.local',
            'X-Title': 'Nexus News Intelligence',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`OpenRouter ${response.status}: ${errText.substring(0, 400)}`);
    }

    const data = await response.json();
    const choice = data.choices?.[0];
    const content = extractMessageText(choice?.message || {});
    if (!content) {
        const finish = choice?.finish_reason || 'unknown';
        const modelUsed = data.model || model;
        console.warn(
            `[openrouter] empty content model=${modelUsed} finish=${finish} keys=${Object.keys(choice?.message || {}).join(',')}`
        );
        throw new Error(`Leere LLM-Antwort (finish_reason: ${finish}, model: ${modelUsed})`);
    }
    return content;
}

/**
 * Streaming-Completion: liefert auch bei Timeout den bisher empfangenen Text.
 * Ideal für Story-JSON auf Vercel — Partial + repairTruncatedJson rettet knappe Budgets.
 */
export async function chatCompletionStreaming(
    messages: ChatMessage[],
    options?: {
        model?: string;
        temperature?: number;
        maxTokens?: number;
        timeoutMs?: number;
        sort?: 'throughput' | 'latency';
    }
): Promise<string> {
    const apiKey = (process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY || '').trim();
    if (!apiKey) {
        throw new Error('OPENROUTER_API_KEY nicht konfiguriert');
    }

    const timeoutMs = options?.timeoutMs ?? 45_000;
    const { model, body } = buildRequestBody(messages, {
        ...options,
        stream: true,
        sort: options?.sort || 'latency',
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let accumulated = '';
    try {
        const response = await fetch(OPENROUTER_API_URL, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': process.env.OPENROUTER_REFERER || 'https://nexus.local',
                'X-Title': 'Nexus News Intelligence',
            },
            body: JSON.stringify(body),
            signal: controller.signal,
        });

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`OpenRouter ${response.status}: ${errText.substring(0, 400)}`);
        }

        if (!response.body) {
            throw new Error('OpenRouter stream: kein body');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data:')) continue;
                const payload = trimmed.slice(5).trim();
                if (!payload || payload === '[DONE]') continue;
                try {
                    const chunk = JSON.parse(payload) as {
                        choices?: Array<{
                            delta?: {
                                content?: string | null;
                                reasoning?: string | null;
                                reasoning_content?: string | null;
                            };
                        }>;
                    };
                    const delta = chunk.choices?.[0]?.delta;
                    const piece =
                        (typeof delta?.content === 'string' && delta.content) ||
                        (typeof delta?.reasoning === 'string' && delta.reasoning) ||
                        (typeof delta?.reasoning_content === 'string' &&
                            delta.reasoning_content) ||
                        '';
                    if (piece) accumulated += piece;
                } catch {
                    // ignore malformed SSE lines
                }
            }
        }
    } catch (err) {
        if (accumulated.trim().length >= 80 && accumulated.includes('{')) {
            console.warn(
                `[openrouter] stream aborted with partial (${accumulated.length} chars) model=${model}:`,
                err
            );
            return accumulated.trim();
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }

    const content = accumulated.trim();
    if (!content) {
        throw new Error(`Leere LLM-Stream-Antwort (model: ${model})`);
    }
    return content;
}

export function parseJsonFromLlm<T>(raw: string): T {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = fenced ? fenced[1].trim() : raw.trim();
    const start = candidate.indexOf('{');
    if (start === -1) {
        throw new Error('Kein JSON in LLM-Antwort gefunden');
    }

    // Auch abgeschnittene Antworten versuchen (kein schließendes } am Ende)
    const end = candidate.lastIndexOf('}');
    const jsonSlice =
        end > start ? candidate.slice(start, end + 1) : candidate.slice(start);
    const attempts = [
        jsonSlice,
        jsonSlice.replace(/,\s*([}\]])/g, '$1'),
        repairTruncatedJson(jsonSlice),
        repairTruncatedJson(jsonSlice.replace(/,\s*([}\]])/g, '$1')),
    ];

    for (const attempt of attempts) {
        try {
            return JSON.parse(attempt) as T;
        } catch {
            continue;
        }
    }

    throw new Error(
        `JSON in LLM-Antwort konnte nicht geparst werden (${raw.length} chars)`
    );
}

function repairTruncatedJson(json: string): string {
    let repaired = json.replace(/,\s*([}\]])/g, '$1');

    // Offenen String am Ende schließen (häufig bei Token-Limit)
    const quoteCount = (repaired.match(/(?<!\\)"/g) || []).length;
    if (quoteCount % 2 === 1) repaired += '"';

    repaired = repaired.replace(/,\s*$/, '');
    // Trailing partial key: `"foo":` oder `"foo"`
    repaired = repaired.replace(/,\s*"[^"]*"\s*:\s*$/, '');
    repaired = repaired.replace(/,\s*"[^"]*"\s*$/, '');
    repaired = repaired.replace(/:\s*$/, ': null');

    const openBraces = (repaired.match(/\{/g) || []).length;
    const closeBraces = (repaired.match(/\}/g) || []).length;
    const openBrackets = (repaired.match(/\[/g) || []).length;
    const closeBrackets = (repaired.match(/\]/g) || []).length;

    repaired = repaired.replace(/,\s*$/, '');
    for (let i = 0; i < openBrackets - closeBrackets; i++) repaired += ']';
    for (let i = 0; i < openBraces - closeBraces; i++) repaired += '}';
    return repaired;
}
