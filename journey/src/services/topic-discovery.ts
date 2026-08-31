/**
 * Web-first Discovery für Nexus-Briefings.
 * Unterthemen & Stories stützen sich auf Suche + Agent-Reach — nicht nur den News-Korpus.
 */

import { searchWeb, type WebSearchHit } from '@/services/web-search';
import { articleHitsExclude, materialFitsPool } from '@/lib/topic-fit';
import type { DynamicTag } from '@/lib/topic-taxonomy';
import {
    cleanTitle,
    extractReadableSnippet,
    isWeakPageTitle,
    looksLikeJunkBody,
    toPlainText,
} from '@/lib/plain-text';
import {
    extractNumericFacts,
    type SourceFact,
} from '@/lib/story-daten';

export type DiscoveredMaterial = {
    title: string;
    url: string;
    sourceName: string;
    content: string;
    kind: 'web' | 'news';
};

function hostnameOf(url: string): string {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return 'web';
    }
}

/** Web-Treffer thematisch zum Pool filtern (Exclude hart, Keywords soft). */
function filterHitsForPool(hits: WebSearchHit[], poolTag?: DynamicTag | null): WebSearchHit[] {
    if (!poolTag) return hits;
    const noExclude = hits.filter(
        (h) => !articleHitsExclude(h.title, h.snippet, h.url, poolTag.excludeKeywords)
    );
    const withFit = noExclude.filter((h) => materialFitsPool(h.title, h.snippet, h.url, poolTag));
    // Soft: wenn Keyword-Filter alles killt (kurze Snippets), behalte Exclude-gefilterte
    return withFit.length >= 2 ? withFit : noExclude;
}

/** Schnelle SERP-Suche zu einem Oberthema — Impulse für Unterthemen. */
export async function discoverTopicAngles(
    topicLabel: string,
    opts?: {
        extraQueries?: string[];
        limit?: number;
        timeoutMs?: number;
        poolTag?: DynamicTag | null;
    }
): Promise<WebSearchHit[]> {
    const limit = opts?.limit ?? 8;
    const timeoutMs = opts?.timeoutMs ?? 10_000;
    const year = new Date().getFullYear();
    const queries = [
        `${topicLabel} ${year} tagesaktuell Debatte News`,
        `${topicLabel} Studie science org statistik ${year}`,
        `${topicLabel} gesellschaftliche Auswirkungen Trend`,
        ...(opts?.extraQueries || []),
    ].slice(0, 3);

    const batches = await Promise.all(
        queries.map((q) =>
            Promise.race([
                searchWeb(q, Math.ceil(limit / queries.length) + 1),
                new Promise<WebSearchHit[]>((r) => setTimeout(() => r([]), timeoutMs)),
            ])
        )
    );

    const seen = new Set<string>();
    const hits: WebSearchHit[] = [];
    for (const batch of batches) {
        for (const h of batch) {
            if (seen.has(h.url)) continue;
            seen.add(h.url);
            hits.push(h);
            if (hits.length >= limit * 2) break;
        }
        if (hits.length >= limit * 2) break;
    }
    return filterHitsForPool(hits, opts?.poolTag).slice(0, limit);
}

/**
 * Lädt konkretes Material für eine Story: Websuche + optional Agent-Reach Fulltext.
 * Korpus-Artikel können zusätzlich gemerged werden (caller).
 */
export async function gatherStoryMaterial(
    briefingTitle: string,
    categoryLabel: string,
    opts?: {
        maxHits?: number;
        maxReads?: number;
        readTimeoutMs?: number;
        searchTimeoutMs?: number;
        deepRead?: boolean;
        poolTag?: DynamicTag | null;
    }
): Promise<DiscoveredMaterial[]> {
    const maxHits = opts?.maxHits ?? 4;
    const maxReads = opts?.maxReads ?? 2;
    const readTimeoutMs = opts?.readTimeoutMs ?? 4_000;
    const searchTimeoutMs = opts?.searchTimeoutMs ?? 4_500;
    const deepRead = opts?.deepRead !== false;
    const poolTag = opts?.poolTag;

    const year = new Date().getFullYear();
    const month = new Date().getMonth() + 1;
    // Kategorie zuerst im Query — plus "aktuell" + Jahr/Monat für tagesaktuelle News
    const query = `${categoryLabel}: ${briefingTitle} aktuell ${month}/${year} News`.slice(0, 140);
    const rawHits = await Promise.race([
        searchWeb(query, maxHits + 3),
        new Promise<WebSearchHit[]>((r) => setTimeout(() => r([]), searchTimeoutMs)),
    ]);
    const hits = [...rawHits];

    if (hits.length === 0) {
        // Zweiter Versuch: Briefing + Kategorie-Label + aktuell
        const fallbackQ = `${briefingTitle} ${categoryLabel} aktuell ${year}`.slice(0, 120);
        const more = await Promise.race([
            searchWeb(fallbackQ, maxHits + 2),
            new Promise<WebSearchHit[]>((r) => setTimeout(() => r([]), searchTimeoutMs)),
        ]);
        hits.push(...more);
    }

    const unique = filterHitsForPool(
        [...new Map(hits.map((h) => [h.url, h])).values()],
        poolTag
    )
        .filter((h) => !isWeakPageTitle(h.title))
        .slice(0, maxHits);
    if (unique.length === 0) return [];

    const asMaterial = (title: string, url: string, sourceName: string, raw: string) => {
        const content = extractReadableSnippet(raw, 900) || toPlainText(raw, 800);
        return {
            title: cleanTitle(title) || title.slice(0, 120),
            url,
            sourceName,
            content,
            kind: 'web' as const,
        };
    };

    if (!deepRead) {
        return unique
            .map((h) =>
                asMaterial(h.title, h.url, h.sourceName || hostnameOf(h.url), h.snippet || h.title)
            )
            .filter((m) => m.content.length >= 40 && !looksLikeJunkBody(m.content));
    }

    const { readAnyUrl } = await import('@/services/agent-reach');
    const toRead = unique.slice(0, maxReads);
    const rest = unique.slice(maxReads);

    const read = await Promise.all(
        toRead.map(async (h) => {
            const fallbackRaw = h.snippet || h.title;
            try {
                const remote = await Promise.race([
                    readAnyUrl(h.url),
                    new Promise<null>((r) => setTimeout(() => r(null), readTimeoutMs)),
                ]);
                const remoteBody = (remote?.content || '').trim();
                const useRemote = remoteBody.length >= 120 && !looksLikeJunkBody(remoteBody);
                return asMaterial(
                    useRemote ? remote?.title || h.title : h.title,
                    h.url,
                    h.sourceName || hostnameOf(h.url),
                    useRemote ? remoteBody : fallbackRaw
                );
            } catch {
                return asMaterial(h.title, h.url, h.sourceName || hostnameOf(h.url), fallbackRaw);
            }
        })
    );

    const snippetOnly = rest.map((h) =>
        asMaterial(h.title, h.url, h.sourceName || hostnameOf(h.url), h.snippet || h.title)
    );

    return [...read, ...snippetOnly].filter(
        (m) => m.content.length >= 40 && !looksLikeJunkBody(m.content)
    );
}

export function webHitsToPromptJson(hits: WebSearchHit[], max = 8): string {
    return JSON.stringify(
        hits.slice(0, max).map((h) => ({
            title: h.title,
            source: h.sourceName,
            url: h.url,
            teaser: h.snippet?.slice(0, 180) || '',
        }))
    );
}

/**
 * Sucht themenbezogene Statistiken/Studien im Web und extrahiert Kennzahlen.
 * Lückenfüller für den Daten-Bereich, wenn Artikel zu wenig Zahlen liefern.
 * Keine erfundenen Werte — nur was in Snippets/Texten steht.
 */
export async function gatherContextFacts(
    briefingTitle: string,
    categoryLabel: string,
    opts?: {
        limit?: number;
        timeoutMs?: number;
        poolTag?: DynamicTag | null;
        /** optional: bereits geladenes Web-Material mitverwenden */
        existingMaterial?: Array<{ title?: string; content?: string; sourceName?: string; source?: string }>;
    }
): Promise<SourceFact[]> {
    const limit = opts?.limit ?? 8;
    const timeoutMs = opts?.timeoutMs ?? 5_500;
    const year = new Date().getFullYear();
    const topic = cleanTitle(briefingTitle) || briefingTitle;
    const cat = cleanTitle(categoryLabel) || categoryLabel;

    const queries = [
        `${topic} Statistik Zahlen Studie ${year}`,
        `${topic} Prozent Daten Deutschland ${year}`,
        `${cat} ${topic.split(/[:–—|]/)[0].trim()} Statistik ${year}`.slice(0, 120),
    ].slice(0, 3);

    const searchBatches = await Promise.all(
        queries.map((q) =>
            Promise.race([
                searchWeb(q, 5),
                new Promise<WebSearchHit[]>((r) => setTimeout(() => r([]), timeoutMs)),
            ])
        )
    );

    const seenUrl = new Set<string>();
    const hits: WebSearchHit[] = [];
    for (const batch of searchBatches) {
        for (const h of batch) {
            if (!h.url || seenUrl.has(h.url)) continue;
            if (isWeakPageTitle(h.title)) continue;
            seenUrl.add(h.url);
            hits.push(h);
            if (hits.length >= 10) break;
        }
        if (hits.length >= 10) break;
    }

    const filtered = filterHitsForPool(hits, opts?.poolTag).slice(0, 8);

    // Prefer domains that often publish real stats
    const rankHost = (url: string) => {
        try {
            const h = new URL(url).hostname.replace(/^www\./, '');
            if (/\.gov|\.bund\.de|destatis|eurostat|who\.int|oecd|worldbank|un\.org|bundesbank|bundesamt|statistik/i.test(h)) {
                return 0;
            }
            if (/\.edu|fraunhofer|max-planck|uni-|forschung|studie|science|nature\.com|pewresearch/i.test(h)) {
                return 1;
            }
            if (/tagesschau|spiegel|zeit|faz|sueddeutsche|dw\.com|bbc|reuters|statista/i.test(h)) {
                return 2;
            }
            return 3;
        } catch {
            return 4;
        }
    };
    filtered.sort((a, b) => rankHost(a.url) - rankHost(b.url));

    // Optional: deep-read top 2 for denser numbers (short timeout)
    let deepBodies: Array<{ title: string; content: string; sourceName: string }> = [];
    try {
        const { readAnyUrl } = await import('@/services/agent-reach');
        const top = filtered.slice(0, 2);
        deepBodies = (
            await Promise.all(
                top.map(async (h) => {
                    try {
                        const remote = await Promise.race([
                            readAnyUrl(h.url),
                            new Promise<null>((r) => setTimeout(() => r(null), 3_500)),
                        ]);
                        const body = (remote?.content || '').trim();
                        if (body.length >= 200 && !looksLikeJunkBody(body)) {
                            return {
                                title: remote?.title || h.title,
                                content: body.slice(0, 2500),
                                sourceName: h.sourceName || hostnameOf(h.url),
                            };
                        }
                    } catch {
                        /* use snippet */
                    }
                    return {
                        title: h.title,
                        content: h.snippet || h.title,
                        sourceName: h.sourceName || hostnameOf(h.url),
                    };
                })
            )
        ).filter(Boolean);
    } catch {
        deepBodies = filtered.slice(0, 4).map((h) => ({
            title: h.title,
            content: h.snippet || h.title,
            sourceName: h.sourceName || hostnameOf(h.url),
        }));
    }

    const restSnippets = filtered.slice(deepBodies.length).map((h) => ({
        title: h.title,
        content: h.snippet || h.title,
        sourceName: h.sourceName || hostnameOf(h.url),
    }));

    const existing = (opts?.existingMaterial || []).map((m) => ({
        title: m.title || '',
        content: m.content || '',
        sourceName: m.sourceName || m.source || 'Web',
    }));

    const articles = [...deepBodies, ...restSnippets, ...existing]
        .filter((a) => (a.content || '').length >= 30)
        .map((a) => ({
            title: a.title,
            sourceName: `Web/Studie · ${a.sourceName}`,
            content: a.content,
        }));

    const facts = extractNumericFacts(articles, limit).map((f) => ({
        ...f,
        origin: 'context' as const,
        // Ensure source is clearly external context
        source: f.source.startsWith('Web/') ? f.source : `Web/Studie · ${f.source}`,
    }));

    return facts.slice(0, limit);
}
