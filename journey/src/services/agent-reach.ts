/**
 * Agent-Reach Web-Reader für Nexus.
 *
 * Primär: Jina Reader (https://r.jina.ai/) — kostenlos, kein API-Key
 * Optional: agent-reach CLI (wenn installiert)
 * Fallback: Direct HTML Reader mit Chrome-Headern
 *
 * @see https://github.com/Panniantong/Agent-Reach
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import { looksLikeJunkBody, toPlainText } from '@/lib/plain-text';

const execFileAsync = promisify(execFile);

const FETCH_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: 'text/plain, text/markdown, text/html;q=0.9, */*;q=0.8',
};

export type ReachBackend = 'jina' | 'agent-reach-cli' | 'direct-html' | 'none';

export interface ReachReadResult {
    url: string;
    title: string;
    content: string;
    backend: ReachBackend;
}

let cliAvailableCache: boolean | null = null;

async function isAgentReachCliAvailable(): Promise<boolean> {
    if (cliAvailableCache !== null) return cliAvailableCache;
    if (process.env.AGENT_REACH_CLI === '0') {
        cliAvailableCache = false;
        return false;
    }
    try {
        await execFileAsync('agent-reach', ['--help'], { timeout: 4000 });
        cliAvailableCache = true;
    } catch {
        cliAvailableCache = false;
    }
    return cliAvailableCache;
}

function cleanReaderText(raw: string): string {
    const cleaned = toPlainText(raw, 14000);
    if (looksLikeJunkBody(cleaned)) {
        // Nav-Chrome verwerfen — Caller kann auf Snippet zurückfallen
        return '';
    }
    // Filter out common ad/cookie remnants
    return cleaned
        .replace(/^(?:Accept All|Cookie Consent|Datenschutz-Einstellungen|Alle akzeptieren).*$/gim, '')
        .replace(/(?:Folgen Sie uns auf|Teilen Sie diesen Artikel|Jetzt kostenlos abonnieren|Newsletter bestellen)[\s\S]*?(?=\n\n|$)/gi, '')
        .trim();
}

/** Jina Search API — Agent-Reach Websuche via s.jina.ai (kostenlos, kein API-Key). */
export interface JinaSearchResult {
    title: string;
    url: string;
    description: string;
}

export async function searchViaJina(query: string, limit = 5): Promise<JinaSearchResult[]> {
    try {
        const endpoint = `https://s.jina.ai/${encodeURIComponent(query)}`;
        const res = await fetch(endpoint, {
            headers: {
                ...FETCH_HEADERS,
                'X-Return-Format': 'markdown',
            },
            signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) return [];
        const raw = await res.text();
        const results: JinaSearchResult[] = [];
        
        // Parse Markdown items from Jina Search output
        const blocks = raw.split(/(?=\nTitle:\s*|\n#+\s+)/i);
        for (const block of blocks) {
            const titleMatch = block.match(/(?:Title:\s*|#\s+)(.+)/i);
            const urlMatch = block.match(/(?:URL Source:\s*|\[.*?\]\()(https?:\/\/[^\s\)]+)/i);
            if (titleMatch && urlMatch) {
                const url = urlMatch[1].trim();
                if (!/^https?:\/\//i.test(url)) continue;
                results.push({
                    title: titleMatch[1].trim().slice(0, 200),
                    url,
                    description: block.replace(/(?:Title:|URL Source:).*$/gim, '').trim().slice(0, 400),
                });
            }
            if (results.length >= limit) break;
        }
        return results;
    } catch (err) {
        console.warn(`[agent-reach] Jina search failed for query "${query}":`, err);
        return [];
    }
}

function extractTitleFromMarkdown(md: string, fallbackUrl: string): string {
    const titleLine = md.match(/^Title:\s*(.+)$/im)?.[1]?.trim();
    if (titleLine) return titleLine.slice(0, 200);
    const h1 = md.match(/^#\s+(.+)$/m)?.[1]?.trim();
    if (h1) return h1.slice(0, 200);
    try {
        return new URL(fallbackUrl).hostname;
    } catch {
        return 'Webquelle';
    }
}

/** Jina Reader — Agent-Reach Default für beliebige Webseiten. */
export async function readViaJina(url: string, timeoutMs = 25_000): Promise<ReachReadResult | null> {
    try {
        const endpoint = `https://r.jina.ai/${url}`;
        const res = await fetch(endpoint, {
            headers: {
                ...FETCH_HEADERS,
                'X-Return-Format': 'markdown',
            },
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
            console.warn(`[agent-reach] Jina ${res.status} for ${url}`);
            return null;
        }
        const raw = await res.text();
        const content = cleanReaderText(raw);
        if (content.length < 120) return null;
        return {
            url,
            title: extractTitleFromMarkdown(raw, url),
            content: content.slice(0, 12000),
            backend: 'jina',
        };
    } catch (err) {
        console.warn(`[agent-reach] Jina failed for ${url}:`, err);
        return null;
    }
}

/** Optional: agent-reach CLI, falls installiert. */
async function readViaAgentReachCli(url: string): Promise<ReachReadResult | null> {
    if (!(await isAgentReachCliAvailable())) return null;
    try {
        // Viele Builds leiten Web-Read an Jina/Upstream weiter; CLI-Ausgabe ist Text/Markdown.
        const { stdout } = await execFileAsync(
            'agent-reach',
            ['read', url],
            { timeout: 35_000, maxBuffer: 2 * 1024 * 1024 }
        );
        const content = cleanReaderText(stdout);
        if (content.length < 120) return null;
        return {
            url,
            title: extractTitleFromMarkdown(stdout, url),
            content: content.slice(0, 12000),
            backend: 'agent-reach-cli',
        };
    } catch {
        // CLI-Subcommand kann je nach Version abweichen — still fail
        return null;
    }
}



/** Direct HTML Fetch with Chrome headers as fallback when external readers return 403. */
async function readViaDirectHtml(url: string): Promise<ReachReadResult | null> {
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent':
                    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
                'Accept-Language': 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7',
                'Cache-Control': 'no-cache',
            },
            signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) return null;
        const html = await res.text();
        const cleaned = toPlainText(html, 14000);
        if (cleaned.length < 120 || looksLikeJunkBody(cleaned)) return null;

        const titleMatch =
            html.match(/<meta[^>]*property="og:title"[^>]*content="([^"]+)"/i) ||
            html.match(/<title[^>]*>(.*?)<\/title>/i);
        const title = titleMatch ? titleMatch[1].replace(/<[^>]*>/g, '').trim() : extractTitleFromMarkdown(cleaned, url);

        return {
            url,
            title: title || 'Nachrichtenquelle',
            content: cleanReaderText(cleaned),
            backend: 'direct-html',
        };
    } catch {
        return null;
    }
}

/**
 * Liest eine beliebige URL mit Fallback-Kette:
 * 1) agent-reach CLI (wenn vorhanden)
 * 2) Jina Reader
 * 3) Direct HTML Reader
 */
export async function readAnyUrl(url: string): Promise<ReachReadResult | null> {
    if (!url || !/^https?:\/\//i.test(url)) return null;

    const order = (process.env.AGENT_REACH_ORDER || 'cli,jina,direct-html')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

    for (const backend of order) {
        let result: ReachReadResult | null = null;
        if (backend === 'cli' || backend === 'agent-reach' || backend === 'agent-reach-cli') {
            result = await readViaAgentReachCli(url);
        } else if (backend === 'jina') {
            result = await readViaJina(url);
        } else if (backend === 'direct-html' || backend === 'direct') {
            result = await readViaDirectHtml(url);
        }
        if (result?.content && result.content.length >= 120) {
            console.log(
                `[agent-reach] ✓ ${backend} → ${result.content.length} chars · ${url.substring(0, 80)}`
            );
            return result;
        }
    }

    // Explicit final attempt via direct-html if order didn't include it
    const finalFallback = await readViaDirectHtml(url);
    if (finalFallback?.content && finalFallback.content.length >= 120) {
        console.log(`[agent-reach] ✓ direct-html (fallback) → ${finalFallback.content.length} chars · ${url.substring(0, 80)}`);
        return finalFallback;
    }

    console.warn(`[agent-reach] alle Backends leer für ${url}`);
    return null;
}

export async function readAnyUrls(
    urls: string[],
    concurrency = 3
): Promise<ReachReadResult[]> {
    const unique = [...new Set(urls.filter((u) => /^https?:\/\//i.test(u)))];
    const out: ReachReadResult[] = [];
    for (let i = 0; i < unique.length; i += concurrency) {
        const batch = unique.slice(i, i + concurrency);
        const results = await Promise.all(batch.map((u) => readAnyUrl(u)));
        for (const r of results) if (r) out.push(r);
    }
    return out;
}
