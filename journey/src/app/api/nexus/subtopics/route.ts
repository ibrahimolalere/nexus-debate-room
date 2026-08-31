import { generateSubtopics } from '@/services/nexus-intelligence';
import { clearCorpusCache } from '@/services/news-corpus';
import { prewarmCorpus } from '@/lib/corpus-prewarm';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';
import { useMockContent, mockSubtopics } from '@/lib/mock-content';
import { promises as fs } from 'fs';
import path from 'path';
import { getNexusCacheDir } from '@/lib/nexus-cache-dir';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const CACHE_DIR = getNexusCacheDir();

async function deleteCacheFileFor(prefix: string, id: string): Promise<void> {
    for (const version of ['v9', 'v8', 'v7', 'v6', 'v5', 'v4']) {
        try {
            await fs.unlink(path.join(CACHE_DIR, `subtopics-${version}-${id}.json`));
        } catch {
            // ignore
        }
    }
}

export async function OPTIONS() {
    return optionsResponse();
}

export async function GET(request: Request) {
    prewarmCorpus();
    try {
        const { searchParams } = new URL(request.url);
        const id = searchParams.get('id') || '';
        const title = searchParams.get('title') || id;
        const desc = searchParams.get('desc') || '';
        const tags = searchParams.get('tags')?.split(',').filter(Boolean) || [];
        const tagId = searchParams.get('tagId') || undefined;
        const refresh = searchParams.get('refresh') === '1';

        if (!id && !title) {
            return jsonWithCors({ success: false, error: 'id oder title erforderlich' }, { status: 400 });
        }

        if (refresh) {
            clearCorpusCache();
            // Sowohl generischen als auch tagId-spezifischen Subtopic-Cache löschen
            await deleteCacheFileFor('subtopics', id || title);
            if (tagId) await deleteCacheFileFor('subtopics', `${id || title}__${tagId}`);
        }

        if (useMockContent()) {
            return jsonWithCors({
                success: true, categoryId: id, categoryTitle: title, tagId: tagId || null,
                refreshed: refresh, simulated: true, ...mockSubtopics(title || id),
            });
        }

        const effectiveTagId = tagId || id || undefined;
        const result = await generateSubtopics(id || title, title, desc, tags, effectiveTagId);
        return jsonWithCors({
            success: true,
            categoryId: id,
            categoryTitle: title,
            tagId: tagId || null,
            refreshed: refresh,
            ...result,
        });
    } catch (error) {
        console.error('Nexus subtopics error:', error);
        return jsonWithCors(
            { success: false, error: 'Unterthemen konnten nicht generiert werden', details: String(error) },
            { status: 500 }
        );
    }
}
