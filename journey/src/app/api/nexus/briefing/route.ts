import { generateDailyBriefing } from '@/services/nexus-intelligence';
import { clearCorpusCache } from '@/services/news-corpus';
import { prewarmCorpus } from '@/lib/corpus-prewarm';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';
import { promises as fs } from 'fs';
import path from 'path';
import { getNexusCacheDir } from '@/lib/nexus-cache-dir';

export const dynamic = 'force-dynamic';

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

async function deleteBriefingCache(category: string): Promise<void> {
    try {
        await fs.unlink(path.join(CACHE_DIR, `briefing-v1-${slugify(category)}.json`));
    } catch {
        // ignore
    }
}

export async function OPTIONS() {
    return optionsResponse();
}

export async function GET(request: Request) {
    prewarmCorpus();
    try {
        const { searchParams } = new URL(request.url);
        const category = (searchParams.get('category') || '').replace(/\s+/g, ' ').trim();
        const desc = (searchParams.get('desc') || '').replace(/\s+/g, ' ').trim();
        const tags =
            searchParams
                .get('tags')
                ?.split(',')
                .map((t) => t.trim())
                .filter(Boolean) || [];
        const refresh = searchParams.get('refresh') === '1';

        if (!category) {
            return jsonWithCors(
                { success: false, error: 'category erforderlich' },
                { status: 400 }
            );
        }

        if (refresh) {
            clearCorpusCache();
            await deleteBriefingCache(category);
        }

        const result = await generateDailyBriefing(category, desc, tags, refresh);

        return jsonWithCors({
            success: true,
            refreshed: refresh,
            ...result,
        });
    } catch (error) {
        console.error('Nexus briefing error:', error);
        return jsonWithCors(
            {
                success: false,
                error: 'Daily Briefing konnte nicht generiert werden',
                details: String(error),
            },
            { status: 500 }
        );
    }
}
