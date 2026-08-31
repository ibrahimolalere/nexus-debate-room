import { promises as fs } from 'fs';
import path from 'path';
import { getNexusCacheDir } from '@/lib/nexus-cache-dir';
import { jsonWithCors, optionsResponse } from '@/lib/api-cors';

export const dynamic = 'force-dynamic';

const CACHE_VERSION = 'v2';

export async function OPTIONS() {
    return optionsResponse();
}

/**
 * Serve cached AI bubble images: GET /api/nexus/bubble-img?id=reisen-urlaub
 */
export async function GET(request: Request) {
    const id = new URL(request.url).searchParams.get('id')?.trim() || '';
    if (!id || !/^[a-z0-9_-]+$/i.test(id)) {
        return jsonWithCors({ error: 'invalid id' }, { status: 400 });
    }

    const safe = id.replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
    const file = path.join(getNexusCacheDir(), 'bubble-images', `${CACHE_VERSION}-${safe}.json`);

    try {
        const raw = await fs.readFile(file, 'utf-8');
        const parsed = JSON.parse(raw) as { dataUrl?: string };
        const dataUrl = parsed.dataUrl || '';
        if (!dataUrl) {
            return jsonWithCors({ error: 'empty' }, { status: 404 });
        }

        // data:image/png;base64,....
        const m = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
        if (m) {
            const mime = m[1];
            const buf = Buffer.from(m[2], 'base64');
            return new Response(buf, {
                status: 200,
                headers: {
                    'Content-Type': mime,
                    'Cache-Control': 'public, max-age=86400',
                    'Access-Control-Allow-Origin': '*',
                },
            });
        }

        // External https URL — redirect
        if (dataUrl.startsWith('http')) {
            return Response.redirect(dataUrl, 302);
        }

        return jsonWithCors({ error: 'unsupported' }, { status: 415 });
    } catch {
        return jsonWithCors({ error: 'not found' }, { status: 404 });
    }
}
