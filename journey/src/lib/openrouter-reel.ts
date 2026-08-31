import { resolveOpenRouterImageModel } from '@/lib/openrouter-constants';

export async function openrouterChat(
    messages: Array<{ role: string; content: string | unknown }>,
    model: string = 'openai/gpt-4o-mini',
    temperature: number = 0.5,
    maxTokens?: number
) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
        throw new Error('OPENROUTER_API_KEY not configured');
    }

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
            'HTTP-Referer': 'https://gmx-news.de',
            'X-Title': 'GMX News',
        },
        body: JSON.stringify({
            model,
            messages,
            temperature,
            ...(maxTokens ? { max_tokens: maxTokens } : {}),
        }),
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`OpenRouter API error (${response.status}): ${errText}`);
    }

    const data = await response.json();
    return data;
}

export type VisionContentPart =
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } };

/** Vision-capable chat (image URL + text) via OpenRouter. */
export async function openrouterVisionChat(
    userContent: VisionContentPart[],
    options?: {
        system?: string;
        model?: string;
        temperature?: number;
        maxTokens?: number;
    },
) {
    const messages: Array<{ role: string; content: string | VisionContentPart[] }> = [];
    if (options?.system) {
        messages.push({ role: 'system', content: options.system });
    }
    messages.push({ role: 'user', content: userContent });

    return openrouterChat(
        messages,
        options?.model || 'openai/gpt-4o-mini',
        options?.temperature ?? 0.1,
        options?.maxTokens ?? 120,
    );
}

export async function openrouterImage(
    prompt: string,
    model: string = resolveOpenRouterImageModel()
): Promise<string | null> {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
        throw new Error('OPENROUTER_API_KEY not configured');
    }

    try {
        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
                'HTTP-Referer': 'https://gmx-news.de',
                'X-Title': 'GMX News',
            },
            body: JSON.stringify({
                model,
                messages: [
                    { role: 'user', content: prompt }
                ],
                modalities: ['image'],
            }),
        });

        if (!response.ok) {
            const errText = await response.text();
            console.error(`[OpenRouter Image] API error (${response.status}):`, errText);
            return null;
        }

        const data = await response.json();
        const imageUrl = data.choices?.[0]?.message?.images?.[0]?.image_url?.url || null;

        // Fallback: search for URL in text response content if modality isn't fully supported
        if (!imageUrl) {
            const content = data.choices?.[0]?.message?.content?.trim();
            if (content) {
                if (content.startsWith('iVBORw0KGgo') || content.startsWith('/9j/')) {
                    const mimeType = content.startsWith('iVBORw0KGgo') ? 'image/png' : 'image/jpeg';
                    return `data:${mimeType};base64,${content}`;
                }

                const urlMatch = content.match(/https?:\/\/[^\s\)\"]+\.(png|jpg|jpeg|webp)[^\s\)\"]*/i);
                if (urlMatch) return urlMatch[0];

                const mdMatch = content.match(/!\[.*?\]\((https?:\/\/[^\)]+)\)/);
                if (mdMatch) return mdMatch[1];

                if (content.startsWith('http')) return content.split(/\s/)[0];
            }
        }

        return imageUrl;
    } catch (e) {
        console.error('[OpenRouter Image] Exception:', e);
        return null;
    }
}
