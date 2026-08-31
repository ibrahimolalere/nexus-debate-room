import { generateBubbles, generateSubtopics } from '@/services/nexus-intelligence';
import { clearCorpusCache } from '@/services/news-corpus';
import { DYNAMIC_TAGS } from '@/lib/topic-taxonomy';
import { durableCacheBackend } from '@/lib/durable-cache';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function authorized(request: Request): boolean {
    const secret = (process.env.CRON_SECRET || '').trim();
    if (!secret) {
        // Ohne Secret: nur Vercel-Cron-Header oder lokale Dev
        const cronHeader = request.headers.get('x-vercel-cron');
        return Boolean(cronHeader) || process.env.NODE_ENV !== 'production';
    }
    const auth = request.headers.get('authorization') || '';
    return auth === `Bearer ${secret}`;
}

export async function OPTIONS() {
    return optionsResponse();
}

/**
 * Prefetch: Korpus + LLM-Bubbles + Unterthemen für Top-Themen.
 * Läuft per Vercel Cron — danach sind Online-Requests schnell + gute Qualität.
 */
export async function GET(request: Request) {
    if (!authorized(request)) {
        return jsonWithCors({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const started = Date.now();
    try {
        clearCorpusCache();
        const bubbles = await generateBubbles(true);
        const dynamic = bubbles.dynamic || [];

        const warmed: Array<{ id: string; label: string; subtopics: number }> = [];
        // Top-Themen sequentiell — stabiler unter Timeout
        for (const b of dynamic.slice(0, 6)) {
            const pool = DYNAMIC_TAGS.find((t) => t.id === b.id);
            try {
                const res = await generateSubtopics(
                    b.id,
                    b.label,
                    b.reason || pool?.description || '',
                    pool ? [pool.label, ...pool.keywords.slice(0, 4)] : [b.label],
                    b.id
                );
                warmed.push({
                    id: b.id,
                    label: b.label,
                    subtopics: res.subtopics.length,
                });
            } catch (err) {
                console.warn(`[cron/prewarm] subtopics failed for ${b.id}:`, err);
                warmed.push({ id: b.id, label: b.label, subtopics: 0 });
            }
        }

        return jsonWithCors({
            success: true,
            backend: durableCacheBackend(),
            corpusSize: bubbles.corpusSize,
            bubbles: dynamic.length,
            warmed,
            elapsedMs: Date.now() - started,
        });
    } catch (error) {
        console.error('[cron/prewarm] failed:', error);
        return jsonWithCors(
            {
                success: false,
                error: 'Prewarm fehlgeschlagen',
                details: String(error),
                elapsedMs: Date.now() - started,
            },
            { status: 500 }
        );
    }
}
