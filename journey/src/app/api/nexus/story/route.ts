import { generateStory } from '@/services/nexus-intelligence';
import { clearCorpusCache } from '@/services/news-corpus';
import { prewarmCorpus } from '@/lib/corpus-prewarm';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';
import { useMockContent, mockStory } from '@/lib/mock-content';
import { promises as fs } from 'fs';
import path from 'path';
import { getNexusCacheDir } from '@/lib/nexus-cache-dir';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const CACHE_DIR = getNexusCacheDir();

function slugify(s: string): string {
    return s
        .toLowerCase()
        .replace(/ä/g, 'ae')
        .replace(/ö/g, 'oe')
        .replace(/ü/g, 'ue')
        .replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 60);
}

async function deleteStoryCache(category: string, title: string): Promise<void> {
    for (const version of ['v24', 'v23', 'v22', 'v21', 'v20', 'v19', 'v18', 'v17', 'v16', 'v15', 'v14', 'v13', 'v12', 'v11', 'v10', 'v9', 'v8']) {
        try {
            await fs.unlink(
                path.join(
                    CACHE_DIR,
                    `story-${version}-${slugify(category)}-${slugify(title)}.json`
                )
            );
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
        const category = searchParams.get('category') || '';
        const title = searchParams.get('title') || '';
        const desc = searchParams.get('desc') || '';
        const tags = searchParams.get('tags')?.split(',').filter(Boolean) || [];
        const tagId = searchParams.get('tagId') || undefined;
        const refresh = searchParams.get('refresh') === '1';

        if (!category || !title) {
            return jsonWithCors(
                { success: false, error: 'category und title erforderlich' },
                { status: 400 }
            );
        }

        if (refresh) {
            clearCorpusCache();
            await deleteStoryCache(category, title);
            // Auch tagId-spezifische Cache-Version löschen
            if (tagId) {
                try {
                    await fs.unlink(
                        path.join(
                            CACHE_DIR,
                            `story-v11-${slugify(category)}-${slugify(title)}-${tagId}.json`
                        )
                    );
                } catch {
                    // ignore
                }
            }
        }

        /* No LLM key configured — serve simulated content so the journey can be
           walked end to end. Switches off automatically once a key is set. */
        if (useMockContent()) {
            const mock = mockStory(category, title);
            const segs = mock.segments as unknown as Record<string, unknown>;
            segs.kontext = mock.segments.hintergrund;   /* the UI expects this name */
            delete segs.hintergrund;
            return jsonWithCors({
                success: true, category, subtopic: title, tagId: tagId || null,
                refreshed: refresh, simulated: true, ...mock,
            });
        }

        const result = await generateStory(category, title, desc, tags, refresh, tagId);

        // UI-Kompatibilität: Frontend erwartet 'kontext' statt 'hintergrund'
        if (result.segments && result.segments.hintergrund) {
            const segs = result.segments as unknown as Record<string, unknown>;
            segs.kontext = result.segments.hintergrund;
            delete segs.hintergrund;
        }

        return jsonWithCors({
            success: true,
            category,
            subtopic: title,
            tagId: tagId || null,
            refreshed: refresh,
            ...result,
        });
    } catch (error) {
        console.error('Nexus story error:', error);
        return jsonWithCors(
            { success: false, error: 'Story konnte nicht generiert werden', details: String(error) },
            { status: 500 }
        );
    }
}
