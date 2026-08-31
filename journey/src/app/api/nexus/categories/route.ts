import { generateMainCategories } from '@/services/nexus-intelligence';
import { clearCorpusCache } from '@/services/news-corpus';
import { prewarmCorpus } from '@/lib/corpus-prewarm';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';
import { promises as fs } from 'fs';
import path from 'path';
import { getNexusCacheDir } from '@/lib/nexus-cache-dir';

const CACHE_DIR = getNexusCacheDir();

async function deleteCacheFile(key: string): Promise<void> {
    try {
        await fs.unlink(path.join(CACHE_DIR, `${key}.json`));
    } catch {
        // ignore
    }
}

async function deleteSubtopicCachesForCategories(): Promise<void> {
    try {
        const { UEBERTHEMAS } = await import('@/lib/topic-taxonomy');
        for (const ue of UEBERTHEMAS) {
            await deleteCacheFile(`subtopics-v7-${ue.id}`);
        }
    } catch (err) {
        console.warn('[categories route] Fehler beim Löschen der Subtopic-Caches:', err);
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
            clearCorpusCache();
            await deleteCacheFile('categories-v7');
            await deleteSubtopicCachesForCategories();
        }
        const result = await generateMainCategories(refresh);
        return jsonWithCors({
            success: true,
            ...result,
            generatedAt: new Date().toISOString(),
        });
    } catch (error) {
        console.error('Nexus categories error:', error);
        return jsonWithCors(
            { success: false, error: 'Kategorien konnten nicht generiert werden', details: String(error) },
            { status: 500 }
        );
    }
}
