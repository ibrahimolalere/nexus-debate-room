import { generateBubbles } from '@/services/nexus-intelligence';
import { clearCorpusCache } from '@/services/news-corpus';
import { prewarmCorpus } from '@/lib/corpus-prewarm';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';
import { promises as fs } from 'fs';
import path from 'path';
import { getNexusCacheDir } from '@/lib/nexus-cache-dir';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const CACHE_DIR = getNexusCacheDir();

async function deleteCacheFile(key: string): Promise<void> {
    try {
        await fs.unlink(path.join(CACHE_DIR, `${key}.json`));
    } catch {
        // ignore — Datei existiert nicht oder nicht löschbar
    }
}

async function deleteSubtopicCachesForDynamicTags(): Promise<void> {
    try {
        const { DYNAMIC_TAGS } = await import('@/lib/topic-taxonomy');
        for (const tag of DYNAMIC_TAGS) {
            for (const ver of ['v9', 'v8', 'v7', 'v6']) {
                await deleteCacheFile(`subtopics-${ver}-${tag.id}`);
                await deleteCacheFile(`subtopics-${ver}-${tag.id}__${tag.id}`);
            }
        }
    } catch (err) {
        console.warn('[bubbles route] Fehler beim Löschen der Subtopic-Caches:', err);
    }
}

async function deleteSubtopicCachesForFixedCategories(): Promise<void> {
    try {
        const { UEBERTHEMAS } = await import('@/lib/topic-taxonomy');
        for (const ue of UEBERTHEMAS) {
            for (const ver of ['v9', 'v8', 'v7', 'v6']) {
                await deleteCacheFile(`subtopics-${ver}-${ue.id}`);
            }
        }
    } catch (err) {
        console.warn('[bubbles route] Fehler beim Löschen der festen Subtopic-Caches:', err);
    }
}

export async function OPTIONS() {
    return optionsResponse();
}

export async function GET(request: Request) {
    prewarmCorpus();
    try {
        const refresh = new URL(request.url).searchParams.get('refresh') === '1';
        if (refresh) {
            // Sowohl Corpus-Cache als auch bubbles-Cache löschen — sonst kommt die alte Auswahl zurück.
            // Auch die categories- + Subtopic-Caches (dynamische Tags + feste Überthemen) löschen,
            // damit sich die gesamte Startseite an die neuen Themen anpasst.
            clearCorpusCache();
            for (const key of [
                'bubbles-v11',
                'bubbles-v10',
                'bubbles-v9',
                'bubbles-v8',
                'bubbles-v7',
                'bubbles-v6',
                'bubbles-v5',
                'bubbles-v4',
                'bubbles-v3',
                'bubbles-v2',
                'bubbles-v1',
                'categories-v7',
            ]) {
                await deleteCacheFile(key);
            }
            await deleteSubtopicCachesForDynamicTags();
            await deleteSubtopicCachesForFixedCategories();
        }
        const result = await generateBubbles(refresh);
        return jsonWithCors({
            success: true,
            ...result,
            refreshed: refresh,
            generatedAt: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Nexus bubbles error:', error);
        return jsonWithCors(
            { success: false, error: 'Bubbles konnten nicht generiert werden', details: String(error) },
            { status: 500 }
        );
    }
}
