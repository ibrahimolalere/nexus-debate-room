/**
 * Websuche für Nexus:
 * 1) Tavily (optional, TAVILY_API_KEY)
 * 2) Exa MCP (kostenlos, kein Key)
 * 3) Jina Search (s.jina.ai — kostenlos, kein Key)
 * 4) Search-Proxy (SEARCH_PROXY_URL oder proxy.askgulliver.com auf Vercel)
 * 5) DuckDuckGo HTML
 *
 * WEB_SEARCH=0 deaktiviert.
 */

export interface WebSearchHit {
    title: string;
    url: string;
    snippet: string;
    sourceName: string;
}

function hostnameOf(url: string): string {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return 'web';
    }
}

function toHits(
    rows: Array<{ title: string; url: string; description?: string; snippet?: string }>
): WebSearchHit[] {
    return rows
        .filter((r) => r.url && r.title && /^https?:\/\//i.test(r.url))
        .map((r) => ({
            title: r.title.slice(0, 200),
            url: r.url,
            snippet: String(r.description || r.snippet || '').slice(0, 400),
            sourceName: hostnameOf(r.url),
        }));
}

// ── Tavily ──────────────────────────────────────────────

async function searchTavily(query: string, apiKey: string, limit: number): Promise<WebSearchHit[]> {
    const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            api_key: apiKey,
            query,
            search_depth: 'advanced',
            max_results: Math.min(10, Math.max(limit, 5)),
            include_images: false,
        }),
        signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Tavily ${res.status}`);
    const data = (await res.json()) as {
        results?: Array<{ title?: string; url?: string; content?: string; snippet?: string }>;
    };
    return toHits(
        (data.results || []).map((r) => ({
            title: r.title || 'Kein Titel',
            url: r.url || '',
            description: r.content || r.snippet || '',
        }))
    ).slice(0, limit);
}

// ── Exa MCP (Agent-Reach-Kanal, kostenlos) ───────────────

const EXA_MCP_URL = 'https://mcp.exa.ai/mcp';

function parseSseResponse(text: string): Record<string, unknown> | null {
    for (const line of text.split('\n')) {
        if (!line.startsWith('data:')) continue;
        try {
            const parsed = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
            if (parsed.result || parsed.error) return parsed;
        } catch {
            // next line
        }
    }
    return null;
}

async function exaMcpPost(
    payload: Record<string, unknown>,
    sessionId?: string,
    timeoutMs = 20_000
): Promise<{ sessionId: string | null; body: Record<string, unknown> | null }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(EXA_MCP_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json, text/event-stream',
                ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Exa MCP HTTP ${res.status}`);
        return {
            sessionId: res.headers.get('mcp-session-id'),
            body: parseSseResponse(await res.text()),
        };
    } finally {
        clearTimeout(timeout);
    }
}

function parseExaResults(text: string): WebSearchHit[] {
    const results: WebSearchHit[] = [];
    for (const chunk of text.split(/(?=^Title: )/m)) {
        const title = chunk.match(/^Title:\s*(.+)$/m)?.[1]?.trim();
        const url = chunk.match(/^URL:\s*(\S+)$/m)?.[1]?.trim();
        if (!title || !url || !url.startsWith('http')) continue;

        let snippet = '';
        const highlightsIdx = chunk.search(/^Highlights:/m);
        if (highlightsIdx >= 0) {
            snippet = chunk
                .slice(highlightsIdx)
                .split('\n')
                .slice(1)
                .map((l) => l.trim())
                .filter((l) => l && l !== '...')
                .slice(0, 2)
                .join(' ')
                .slice(0, 400);
        }
        results.push({
            title: title.slice(0, 200),
            url,
            snippet: snippet || title,
            sourceName: hostnameOf(url),
        });
    }
    return results;
}

async function searchViaExaMcp(query: string, limit: number): Promise<WebSearchHit[]> {
    const init = await exaMcpPost({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'nexus-journey', version: '1.0' },
        },
    });
    if (!init.sessionId) throw new Error('Exa MCP: keine Session-ID');

    await exaMcpPost(
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        init.sessionId
    ).catch(() => undefined);

    const call = await exaMcpPost(
        {
            jsonrpc: '2.0',
            id: 2,
            method: 'tools/call',
            params: {
                name: 'web_search_exa',
                arguments: { query, numResults: Math.min(10, Math.max(limit, 5)) },
            },
        },
        init.sessionId,
        30_000
    );

    const content = call.body?.result as
        | { content?: Array<{ text?: string }>; isError?: boolean }
        | undefined;
    const text = content?.content?.[0]?.text;
    if (!text || content?.isError) throw new Error('Exa MCP: keine Treffer');

    const results = parseExaResults(text);
    if (results.length === 0) throw new Error('Exa MCP: nicht parsebar');
    return results.slice(0, limit);
}

// ── DuckDuckGo / Proxy ──────────────────────────────────

function parseDdgStyleResults(html: string): WebSearchHit[] {
    const results: WebSearchHit[] = [];
    const itemRegex =
        /<h2 class="result__title">\s*<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>\s*<\/h2>[\s\S]*?<a class="result__snippet[^>]*>(.*?)<\/a>/g;
    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(html)) !== null) {
        let resultUrl = match[1];
        if (resultUrl.startsWith('//duckduckgo.com/l/?uddg=')) {
            resultUrl = decodeURIComponent(resultUrl.split('uddg=')[1].split('&')[0]);
        }
        const title = match[2].replace(/<[^>]+>/g, '').trim();
        const snippet = match[3].replace(/<[^>]+>/g, '').trim();
        if (!title || !resultUrl.startsWith('http')) continue;
        results.push({
            title: title.slice(0, 200),
            url: resultUrl,
            snippet: snippet.slice(0, 400),
            sourceName: hostnameOf(resultUrl),
        });
    }
    return results;
}

async function searchViaProxy(query: string, proxyUrl: string, limit: number): Promise<WebSearchHit[]> {
    const url = `${proxyUrl}?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
        headers: {
            'User-Agent':
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:109.0) Gecko/20100101 Firefox/111.0',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'de-DE,de;q=0.9,en;q=0.7',
        },
        signal: AbortSignal.timeout(18_000),
    });
    if (!res.ok) throw new Error(`Proxy ${res.status}`);
    return parseDdgStyleResults(await res.text()).slice(0, limit);
}

async function searchDDGDirect(query: string, limit: number): Promise<WebSearchHit[]> {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
        headers: {
            'User-Agent':
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:109.0) Gecko/20100101 Firefox/111.0',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'de-DE,de;q=0.9,en;q=0.7',
        },
        signal: AbortSignal.timeout(18_000),
    });
    if (!res.ok) throw new Error(`DDG ${res.status}`);
    return parseDdgStyleResults(await res.text()).slice(0, limit);
}



/**
 * Websuche — gleiche Priorität wie gulliver-ai.
 */
export async function searchWeb(query: string, limit = 5): Promise<WebSearchHit[]> {
    if ((process.env.WEB_SEARCH || '1').trim() === '0') return [];
    const q = String(query || '').trim().slice(0, 160);
    if (q.length < 4) return [];

    const tavilyKey = (process.env.TAVILY_API_KEY || '').trim();
    if (tavilyKey) {
        try {
            const hits = await searchTavily(q, tavilyKey, limit);
            if (hits.length) {
                console.log(`[web-search] ✓ Tavily ${hits.length} · "${q.slice(0, 50)}"`);
                return hits;
            }
        } catch (err) {
            console.warn('[web-search] Tavily failed:', err);
        }
    }

    try {
        const hits = await searchViaExaMcp(q, limit);
        if (hits.length) {
            console.log(`[web-search] ✓ Exa ${hits.length} · "${q.slice(0, 50)}"`);
            return hits;
        }
    } catch (err) {
        console.warn('[web-search] Exa MCP failed:', err);
    }

    try {
        const { searchViaJina } = await import('@/services/agent-reach');
        const jinaHits = await searchViaJina(q, limit);
        if (jinaHits.length) {
            const hits = toHits(jinaHits.map((j) => ({ title: j.title, url: j.url, description: j.description })));
            if (hits.length) {
                console.log(`[web-search] ✓ Jina Search ${hits.length} · "${q.slice(0, 50)}"`);
                return hits;
            }
        }
    } catch (err) {
        console.warn('[web-search] Jina Search failed:', err);
    }

    const proxyUrl =
        (process.env.SEARCH_PROXY_URL || '').trim() ||
        (process.env.VERCEL === '1' ? 'https://proxy.askgulliver.com/search.php' : '');
    if (proxyUrl) {
        try {
            const hits = await searchViaProxy(q, proxyUrl, limit);
            if (hits.length) {
                console.log(`[web-search] ✓ Proxy ${hits.length} · "${q.slice(0, 50)}"`);
                return hits;
            }
        } catch (err) {
            console.warn('[web-search] Proxy failed:', err);
        }
    }

    try {
        const hits = await searchDDGDirect(q, limit);
        if (hits.length) {
            console.log(`[web-search] ✓ DDG ${hits.length} · "${q.slice(0, 50)}"`);
            return hits;
        }
    } catch (err) {
        console.warn('[web-search] DDG failed:', err);
    }

    return [];
}
