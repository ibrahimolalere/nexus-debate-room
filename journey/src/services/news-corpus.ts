import { NEWS_SOURCES } from '@/config/news-sources';
import {
    buildStoryKeywordSet as buildKeywords,
    countSupportingSources,
    ensureCandidateSourceDiversity,
    expandWithCrossSourceCluster,
    expandWithRelatedTheme,
    filterArticlesForCategory,
    findSupplementalThemeArticle,
    MIN_CROSS_SOURCE_TOKEN_OVERLAP,
    MIN_RELEVANCE_SCORE,
    MIN_STORY_SOURCES,
    MIN_STORY_ARTICLES,
    pickBestArticles,
    rankArticlesByMetadata,
    rankRelatedArticles,
    rescoreEnrichedArticles,
    scoreCrossSourceRelatedness,
    scoreForCategory,
    type StoryKeywordSet,
} from '@/lib/article-relevance';

// Re-export für Intelligence-Layer (Vorabprüfung / algorithmische Subtopics)
export { expandWithCrossSourceCluster, MIN_STORY_SOURCES } from '@/lib/article-relevance';
import {
    expandTopicKeywords,
    expandSubtopicSynonyms,
    rawCategoryTerms,
    rawSubtopicTerms,
    DYNAMIC_TAGS,
    TOPIC_SYNONYMS,
    UEBERTHEMAS,
} from '@/lib/topic-taxonomy';
import { parseRssFeeds } from '@/services/feed-parser';
import { discoverAllArticles } from '@/services/article-discovery';
import { scrapeFullArticle } from '@/services/crawler';
import { parseSitemapQuick } from '@/services/sitemap-parser';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';

const FETCH_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

export interface CorpusArticle {
    title: string;
    teaser: string;
    sourceUrl: string;
    source: string;
    sourceName: string;
    category?: string;
    publishedAt?: string;
    imageUrl?: string;
}

export interface EnrichedArticle extends CorpusArticle {
    fullContent: string;
}

let cachedCorpus: { articles: CorpusArticle[]; builtAt: number } | null = null;
// Kürzer (vorher 30 Min) damit frisch gecrawlte Artikel schneller in die
// Selection für Bubbles/Subtopics einfließen.
const CORPUS_TTL_MS = 20 * 60 * 1000;

function slugFromUrl(url: string): string {
    try {
        return new URL(url).pathname.split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ') || '';
    } catch {
        return '';
    }
}

function articleHaystack(article: CorpusArticle): string {
    return `${article.title} ${article.teaser} ${article.category || ''} ${slugFromUrl(article.sourceUrl)}`.toLowerCase();
}

function prepareSearchTerms(raw: string[]): string[] {
    return expandTopicKeywords(normalizeKeywords(raw));
}

function prepareSubtopicSearchTerms(raw: string[]): string[] {
    return expandSubtopicSynonyms(normalizeKeywords(raw));
}

function decodeEntities(text: string): string {
    return text
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&auml;/g, 'ä')
        .replace(/&ouml;/g, 'ö')
        .replace(/&uuml;/g, 'ü')
        .replace(/&Auml;/g, 'Ä')
        .replace(/&Ouml;/g, 'Ö')
        .replace(/&Uuml;/g, 'Ü')
        .replace(/&szlig;/g, 'ß')
        .replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c)));
}

/** Entfernt HTML/Embeds (DLF-Audio-Buttons etc.) und normalisiert Whitespace. */
export function cleanPlainText(raw: string, maxLen = 0): string {
    if (!raw) return '';
    let t = String(raw);
    // Script/style/object/audio-Embeds komplett raus
    t = t.replace(/<(script|style|object|iframe|noscript|svg)[\s\S]*?<\/\1>/gi, ' ');
    t = t.replace(/<[^>]+>/g, ' ');
    t = decodeEntities(t);
    // Falls Entities wieder Tags ergeben (doppelt encodiert)
    t = t.replace(/<[^>]+>/g, ' ');
    t = t
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s*([|/·•])\s*/g, ' $1 ')
        .trim();
    // Typische Audio-Reste
    t = t
        .replace(/\bAudio abspielen\b/gi, '')
        .replace(/\bAnhören\b/gi, '')
        .replace(/\b\d{1,2}:\d{2}\s*Minuten?\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (maxLen > 0 && t.length > maxLen) {
        // Nie mitten im Satz schneiden (Vorspann/Teaser/Story-Text)
        const minKeep = Math.max(12, Math.floor(maxLen * 0.4));
        const window = t.slice(0, maxLen);
        let best = -1;
        for (let i = window.length - 1; i >= minKeep; i--) {
            const ch = window[i];
            if (ch === '.' || ch === '!' || ch === '?') {
                best = i;
                break;
            }
        }
        if (best >= minKeep) {
            t = window.slice(0, best + 1).trim();
        } else {
            const sp = window.lastIndexOf(' ');
            t = (sp >= minKeep ? window.slice(0, sp) : window).replace(/[,;:\-–—]\s*$/, '').trim();
        }
    }
    return t;
}

/** Schneller Corpus: RSS + Listing pro Quelle (parallel, ohne volle Sitemaps).
 *  Höheres Limit pro Quelle für breitere Abdeckung aller Portale. */
export async function buildQuickCorpus(maxPerSource = 100): Promise<CorpusArticle[]> {
    if (cachedCorpus && Date.now() - cachedCorpus.builtAt < CORPUS_TTL_MS) {
        return cachedCorpus.articles;
    }
    // Vercel: RSS-first (schnell) + Timeout pro Quelle — Listing/Sitemap lokal
    const vercel = process.env.VERCEL === '1';
    if (vercel && maxPerSource > 40) {
        maxPerSource = 40;
    }
    const sourceTimeoutMs = vercel ? 12_000 : 25_000;

    const perSource = await Promise.all(
        NEWS_SOURCES.map(async (source) => {
            try {
                return await Promise.race([
                    fetchSourceArticles(source, maxPerSource, {
                        skipSitemap: vercel,
                        skipListing: vercel,
                    }),
                    new Promise<CorpusArticle[]>((_, reject) =>
                        setTimeout(() => reject(new Error('source-timeout')), sourceTimeoutMs)
                    ),
                ]);
            } catch {
                console.warn(`[corpus] skip/timeout ${source.id}`);
                return [] as CorpusArticle[];
            }
        })
    );

    const all = perSource.flat();
    // Lokal-only Artikel heruntergewichten — nicht entfernen, aber hinten einsortieren
    const sorted = sortCorpusByRelevance(all);
    cachedCorpus = { articles: sorted, builtAt: Date.now() };
    console.log(`Corpus gesamt: ${sorted.length} Artikel aus ${NEWS_SOURCES.length} Quellen`);
    return sorted;
}

/** Lokale Begriffe — Artikel die NUR lokale Begriffe enthalten werden zurückgestuft. */
const LOCAL_TERMS = new Set([
    'franken', 'fränkisch', 'nürnberg', 'nürnberg', 'fürth', 'erlangen',
    'bamberg', 'bayreuth', 'coburg', 'forchheim', 'hof', 'kulmbach',
    'kronach', 'lichtenfels', 'wunsiedel', 'ansbach', 'roth',
    'amberg', 'weiden', 'regensburg', 'passau', 'landshut', 'straubing',
    'ingolstadt', 'würzburg', 'aschaffenburg', 'schweinfurt',
]);

/** Sortiert Corpus: nationale/internationale Artikel zuerst, lokal-only hinten. */
function sortCorpusByRelevance(articles: CorpusArticle[]): CorpusArticle[] {
    return [...articles].sort((a, b) => {
        const aLocal = isLocalOnlyArticle(a);
        const bLocal = isLocalOnlyArticle(b);
        if (aLocal && !bLocal) return 1;
        if (!aLocal && bLocal) return -1;
        return 0;
    });
}

/** Prüft ob ein Artikel NUR lokale Begriffe enthält (keine nationalen/internationalen Themen). */
function isLocalOnlyArticle(article: CorpusArticle): boolean {
    const title = article.title.toLowerCase();
    const haystack = `${title} ${slugFromUrl(article.sourceUrl)}`.toLowerCase();
    const hasLocal = [...LOCAL_TERMS].some((t) => haystack.includes(t));
    if (!hasLocal) return false;
    // Wenn der Artikel auch überregionale Begriffe enthält, ist er nicht rein lokal
    const nationalTerms = [
        'deutschland', 'bundes', 'europa', 'eu', 'regierung', 'bundestag',
        'bundeskanzler', 'minister', 'politik', 'wahlen', 'ukraine', 'russland',
        'usa', 'trump', 'china', 'klima', 'energie', 'inflation', 'wirtschaft',
        'corona', 'covid', 'pandemie', 'nato', 'gaza', 'israel',
    ];
    const hasNational = nationalTerms.some((t) => haystack.includes(t));
    return !hasNational;
}

async function fetchSourceArticles(
    source: (typeof NEWS_SOURCES)[0],
    maxPerSource: number,
    opts?: { skipSitemap?: boolean; skipListing?: boolean }
): Promise<CorpusArticle[]> {
    const items: CorpusArticle[] = [];
    const listingLimit = Math.max(maxPerSource - 10, maxPerSource * 0.7);
    const sitemapLimit = Math.ceil(maxPerSource * 0.5);

    const [feedItems, listingItems, sitemapItems] = await Promise.all([
        source.rssUrls?.length
            ? parseRssFeeds(source.rssUrls).then((feed) =>
                  feed.slice(0, maxPerSource).map((item) => ({
                      title: cleanPlainText(item.title, 200),
                      teaser: cleanPlainText(item.teaser || '', 300),
                      sourceUrl: item.url,
                      source: source.id,
                      sourceName: source.name,
                      publishedAt: item.publishedAt,
                      imageUrl: item.imageUrl,
                  }))
              )
            : Promise.resolve([] as CorpusArticle[]),
        source.listingUrls?.length && !opts?.skipListing
            ? scrapeListingHeadlines(source, Math.ceil(listingLimit))
            : Promise.resolve([] as CorpusArticle[]),
        source.sitemapUrls?.length && !opts?.skipSitemap
            ? scrapeSitemapHeadlines(source, sitemapLimit)
            : Promise.resolve([] as CorpusArticle[]),
    ]);

    items.push(...feedItems, ...listingItems, ...sitemapItems);

    const seen = new Set<string>();
    const unique = items.filter((i) => {
        if (seen.has(i.sourceUrl)) return false;
        seen.add(i.sourceUrl);
        return true;
    });

    console.log(`Corpus ${source.id}: ${unique.length} Artikel (RSS:${feedItems.length} Listing:${listingItems.length} Sitemap:${sitemapItems.length})`);
    return unique.slice(0, maxPerSource);
}

function extractListingImage(
    $: cheerio.CheerioAPI,
    linkEl: cheerio.Cheerio<AnyNode>,
    baseUrl: string
): string | null {
    const tryResolve = (src: string | undefined): string | null => {
        if (!src) return null;
        if (src.startsWith('data:') || src.startsWith('blob:')) return null;
        if (src.startsWith('//')) return `https:${src}`;
        if (src.startsWith('http://') || src.startsWith('https://')) return src;
        try {
            return new URL(src, baseUrl).href;
        } catch {
            return null;
        }
    };

    const extractFromImg = (img: cheerio.Cheerio<AnyNode>): string | null => {
        if (!img.length) return null;
        const src = img.attr('src')
            || img.attr('data-src')
            || img.attr('data-lazy-src')
            || img.attr('data-original')
            || img.attr('data-retina');
        const resolved = tryResolve(src);
        if (resolved) return resolved;
        const srcset = img.attr('srcset') || img.attr('data-srcset');
        if (srcset) {
            const bestSrc = pickBestFromSrcset(srcset);
            return tryResolve(bestSrc);
        }
        return null;
    };

    const imgInsideLink = linkEl.find('img').first();
    const fromLink = extractFromImg(imgInsideLink);
    if (fromLink) return fromLink;

    const container = linkEl.closest('article, .teaser, .entry, .card, li, .item');
    const imgInContainer = container.find('img, picture source').first();
    const fromContainer = extractFromImg(imgInContainer);
    if (fromContainer) return fromContainer;

    const containerBg = container.css('background-image');
    if (containerBg && containerBg !== 'none') {
        const bgMatch = containerBg.match(/url\(['"]?(.+?)['"]?\)/);
        if (bgMatch) return tryResolve(bgMatch[1]);
    }

    const picture = linkEl.find('picture source').first();
    if (picture.length) {
        const pSrcset = picture.attr('srcset');
        if (pSrcset) {
            const bestSrc = pickBestFromSrcset(pSrcset);
            return tryResolve(bestSrc);
        }
    }

    return null;
}

function pickBestFromSrcset(srcset: string): string | undefined {
    const entries = srcset.split(',').map((entry) => {
        const parts = entry.trim().split(/\s+/);
        const url = parts[0];
        let width = 0;
        if (parts[1]) {
            const wMatch = parts[1].match(/(\d+)w/);
            if (wMatch) width = parseInt(wMatch[1], 10);
        }
        return { url, width };
    }).filter((e) => e.url);
    if (entries.length === 0) return undefined;
    entries.sort((a, b) => b.width - a.width);
    return entries[0].url;
}

async function scrapeListingHeadlines(
    source: (typeof NEWS_SOURCES)[0],
    limit: number
): Promise<CorpusArticle[]> {
    const maxPages = source.maxListingPages || 8;
    const urls = source.listingUrls?.slice(0, maxPages) || [];
    const perPage = Math.ceil(limit / Math.max(urls.length, 1)) + 5;

    const pageResults = await Promise.all(
        urls.map(async (pageUrl) => {
            const results: CorpusArticle[] = [];
            try {
                const res = await fetch(pageUrl, { headers: FETCH_HEADERS });
                if (!res.ok) return results;
                const html = await res.text();
                const $ = cheerio.load(html);

                $('a[href]').each((_, el) => {
                    if (results.length >= perPage) return;
                    const href = $(el).attr('href') || '';
                    let absolute = '';
                    try {
                        absolute = new URL(href, source.baseUrl).href.split('#')[0];
                    } catch {
                        return;
                    }
                    if (!source.articleUrlPattern.test(absolute)) return;
                    if (source.excludeUrlPatterns.some((p) => p.test(absolute))) return;

                    let title = $(el).attr('title') || $(el).text().trim();
                    if (title.length < 12) {
                        title = $(el).closest('article').find('h2,h3').first().text().trim();
                    }
                    if (title.length < 12) return;

                    const imageUrl = extractListingImage($, $(el), source.baseUrl);
                    let teaser = $(el).closest('article, .teaser, .entry, .card, li, .item').find('p, .summary, .teaser-text, .description').first().text().trim();
                    if (teaser === title) teaser = '';

                    results.push({
                        title: cleanPlainText(title, 200),
                        teaser: cleanPlainText(teaser, 300),
                        sourceUrl: absolute,
                        source: source.id,
                        sourceName: source.name,
                        imageUrl: imageUrl || undefined,
                    });
                });
            } catch {
                // continue
            }
            return results;
        })
    );

    const seen = new Set<string>();
    const merged: CorpusArticle[] = [];
    for (const page of pageResults) {
        for (const item of page) {
            if (seen.has(item.sourceUrl)) continue;
            seen.add(item.sourceUrl);
            merged.push(item);
            if (merged.length >= limit) break;
        }
        if (merged.length >= limit) break;
    }

    return merged;
}

function titleFromUrl(url: string): string {
    try {
        const slug = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
        return decodeEntities(
            slug
                .replace(/\.html?$/i, '')
                .replace(/_\d+$/, '')
                .replace(/[-_]+/g, ' ')
                .trim()
        );
    } catch {
        return '';
    }
}

async function scrapeSitemapHeadlines(
    source: (typeof NEWS_SOURCES)[0],
    limit: number
): Promise<CorpusArticle[]> {
    if (!source.sitemapUrls?.length || limit <= 0) return [];

    const entries = await parseSitemapQuick(
        source.sitemapUrls,
        source.sitemapIncludePatterns,
        limit + 5,
        2
    );
    const results: CorpusArticle[] = [];

    for (const entry of entries) {
        if (results.length >= limit) break;
        if (!source.articleUrlPattern.test(entry.url)) continue;
        if (source.excludeUrlPatterns.some((p) => p.test(entry.url))) continue;

        const title = cleanPlainText(entry.title || titleFromUrl(entry.url), 200);
        if (title.length < 8) continue;

        results.push({
            title,
            teaser: '',
            sourceUrl: entry.url,
            source: source.id,
            sourceName: source.name,
            publishedAt: entry.publishedAt,
            imageUrl: entry.imageUrl || undefined,
        });
    }

    return results;
}

export function getCorpusSourceStats(corpus: CorpusArticle[]): Record<string, number> {
    const stats: Record<string, number> = {};
    for (const article of corpus) {
        stats[article.sourceName] = (stats[article.sourceName] || 0) + 1;
    }
    return stats;
}

/** Gleichmäßige Stichprobe: pro Quelle N Artikel — garantiert alle Quellen im LLM-Prompt.
 *  Höhere Limits für bessere Abdeckung aller 16 Portale. */
export function sampleCorpusBalanced(
    corpus: CorpusArticle[],
    perSource = 10,
    maxTotal = 80
): CorpusArticle[] {
    const bySource = new Map<string, CorpusArticle[]>();
    for (const article of corpus) {
        const list = bySource.get(article.source) || [];
        list.push(article);
        bySource.set(article.source, list);
    }

    const sampled: CorpusArticle[] = [];
    for (const source of NEWS_SOURCES) {
        const list = bySource.get(source.id) || [];
        sampled.push(...list.slice(0, perSource));
    }

    return sampled.slice(0, maxTotal);
}

export function getSampleCoverage(articles: CorpusArticle[]): Record<string, number> {
    return getCorpusSourceStats(articles);
}

/** Phase 1: Metadaten-Matching — schnell, ohne Volltext. */
export function pickArticleCandidates(
    corpus: CorpusArticle[],
    keywordSet: StoryKeywordSet,
    candidateLimit = 18
): CorpusArticle[] {
    return rankArticlesByMetadata(corpus, keywordSet, candidateLimit).map((x) => x.article);
}

/** Phase 2: Endauswahl nach Volltext-Re-Score. */
export function pickArticlesForStory(
    corpus: CorpusArticle[],
    keywordSet: StoryKeywordSet,
    maxArticles = 7
): CorpusArticle[] {
    const ranked = rankArticlesByMetadata(corpus, keywordSet, 25);
    return pickBestArticles(ranked, maxArticles, 2);
}

/** Kern- und Suchbegriffe für Story-Matching. */
export function buildStoryKeywordSet(
    subtopicTitle: string,
    subtopicDesc: string,
    subtopicTags: string[] = []
): StoryKeywordSet {
    return buildKeywords(subtopicTitle, subtopicDesc, subtopicTags, prepareSubtopicSearchTerms);
}

export interface SubtopicCorpusSupport {
    supported: boolean;
    matches: CorpusArticle[];
    imageUrl?: string;
    poolTagId?: string;
}

/** Prüft, ob ein vorgeschlagenes Unterthema tatsächlich auf passenden Artikeln im Korpus basiert.
 *  Mehrstufig:
 *   1. Strenges Keyword-Matching (Titel/Desc/Tags → distinctive Wörter)
 *   2. Breiteres Matching — Synonyme aus TOPIC_SYNONYMS, Pool-Keywords
 *   3. Tag-basiertes Matching wenn Tags aus DYNAMIC_TAGS stammen
 *   4. Optionaler Pool-Anker: wenn `poolTagId` gesetzt, MUSS Korpus zu diesem Tag
 *      mindestens 1 Artikel liefern — sonst wird das Subtopic abgelehnt.
 */
export function getSubtopicCorpusSupport(
    corpus: CorpusArticle[],
    subtopic: { title: string; desc: string; tags?: string[]; poolTagId?: string },
    minArticles = 1
): SubtopicCorpusSupport {
    if (corpus.length === 0) {
        return { supported: false, matches: [] };
    }
    const keywordSet = buildStoryKeywordSet(subtopic.title, subtopic.desc, subtopic.tags || []);

    // Spezialfall: Pool-Anker vorgegeben — Korpus MUSS zu diesem Tag liefern
    if (subtopic.poolTagId) {
        const poolTag = DYNAMIC_TAGS.find((t) => t.id === subtopic.poolTagId);
        if (poolTag) {
            const poolMatches = pickArticlesByPoolTag(corpus, poolTag, Math.max(minArticles, 3));
            if (poolMatches.length >= minArticles) {
                const imageUrl = poolMatches.find((a) => a.imageUrl)?.imageUrl;
                return { supported: true, matches: poolMatches, imageUrl, poolTagId: poolTag.id };
            }
            // Pool-Tag hat 0 Treffer → ablehnen
            return { supported: false, matches: [], poolTagId: poolTag.id };
        }
    }

    // 1. Strenges Keyword-Matching
    const matches = pickArticlesForStory(corpus, keywordSet, Math.max(minArticles, 3));
    if (matches.length >= minArticles) {
        const imageUrl = matches.find((a) => a.imageUrl)?.imageUrl;
        return { supported: true, matches, imageUrl };
    }

    // 2. Breiteres Matching: Synonyme + Pool-Keywords
    const broadTerms = buildBroadSearchTerms(subtopic.title, subtopic.desc, subtopic.tags || []);
    if (broadTerms.length > 0) {
        const broadMatches = pickArticlesForStory(corpus, {
            ...keywordSet,
            all: [...new Set([...keywordSet.all, ...broadTerms])],
            distinctive: [...new Set([...keywordSet.distinctive, ...broadTerms])],
        }, Math.max(minArticles, 3));
        if (broadMatches.length >= minArticles) {
            const imageUrl = broadMatches.find((a) => a.imageUrl)?.imageUrl;
            return { supported: true, matches: broadMatches, imageUrl };
        }
    }

    // 3. Tag-basiertes Matching: Subtopic-Tags → Pool-Tags → Korpus-Artikel
    if (subtopic.tags && subtopic.tags.length > 0) {
        const tagMatches = pickArticlesByPoolTags(corpus, subtopic.tags, Math.max(minArticles, 3));
        if (tagMatches.length >= minArticles) {
            const imageUrl = tagMatches.find((a) => a.imageUrl)?.imageUrl;
            return { supported: true, matches: tagMatches, imageUrl };
        }
    }

    return { supported: false, matches };
}

/** Nimmt die N neuesten Artikel aus dem Korpus (Fallback / Notnagel). */
export function takeFreshestArticles(
    corpus: CorpusArticle[],
    limit: number
): CorpusArticle[] {
    return [...corpus]
        .sort((a, b) => {
            const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
            const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
            return tb - ta;
        })
        .slice(0, limit);
}

/** Baut breitere Suchbegriffe — Synonyme und Wortstämme aus dem Topic-Taxonomy-Pool. */
function buildBroadSearchTerms(title: string, desc: string, tags: string[]): string[] {
    const text = `${title} ${desc} ${tags.join(' ')}`.toLowerCase();
    const extra = new Set<string>();

    // TOPIC_SYNONYMS-Extraktion
    for (const [key, syns] of Object.entries(TOPIC_SYNONYMS)) {
        if (text.includes(key) || syns.some((s) => text.includes(s))) {
            for (const s of syns) extra.add(s);
        }
    }

    // DYNAMIC_TAGS-Match: Wenn ein Tag-Pool-Keyword im Text vorkommt,
    // füge alle Keywords dieses Tags hinzu
    for (const tag of DYNAMIC_TAGS) {
        if (
            tag.keywords.some((kw) => text.includes(kw.toLowerCase())) ||
            text.includes(tag.label.toLowerCase())
        ) {
            for (const kw of tag.keywords) {
                if (kw.length >= 4) extra.add(kw.toLowerCase());
            }
        }
    }

    return [...extra].slice(0, 25);
}

/** Sucht Artikel, die zu einem/mehreren Tags aus dem jungen Pool passen. */
function pickArticlesByPoolTags(
    corpus: CorpusArticle[],
    tags: string[],
    limit: number
): CorpusArticle[] {
    const tagSet = new Set(tags.map((t) => t.toLowerCase()));

    // Finde passende DYNAMIC_TAGS-Einträge anhand der Tag-Labels
    const matchedPoolTags = DYNAMIC_TAGS.filter(
        (t) =>
            tagSet.has(t.label.toLowerCase()) ||
            tagSet.has(t.id.toLowerCase()) ||
            [...tagSet].some((t2) => t.label.toLowerCase().includes(t2) || t2.includes(t.label.toLowerCase()))
    );

    if (matchedPoolTags.length === 0) return [];

    // Sammle alle passenden Keywords aus den gematchten Pool-Tags
    const allKeywords = new Set<string>();
    for (const t of matchedPoolTags) {
        for (const kw of t.keywords) {
            if (kw.length >= 4) allKeywords.add(kw.toLowerCase());
        }
    }
    if (allKeywords.size === 0) return [];

    // Scanne Korpus
    const scored = scoreCorpusAgainstKeywords(corpus, allKeywords);
    scored.sort((a, b) => b.hits - a.hits);
    return scored.slice(0, limit).map((s) => s.article);
}

/** Sucht Artikel, die zu einem konkreten Pool-Tag passen — direkter Scan über Tag-Keywords. */
export function pickArticlesByPoolTag(
    corpus: CorpusArticle[],
    poolTag: {
        id: string;
        label: string;
        keywords: string[];
        excludeKeywords?: string[];
    },
    limit: number
): CorpusArticle[] {
    const allKeywords = new Set<string>();
    for (const kw of poolTag.keywords) {
        if (kw.length >= 3) allKeywords.add(kw.toLowerCase());
    }
    if (allKeywords.size === 0) return [];

    const scored = scoreCorpusAgainstKeywords(corpus, allKeywords);
    scored.sort((a, b) => b.hits - a.hits);

    // Exclude-Gate: Migration/Asyl darf z.B. nicht unter Low-Budget-Reisen landen
    const excludes = (poolTag.excludeKeywords || []).map((k) => k.toLowerCase());
    const filtered = scored.filter(({ article }) => {
        if (excludes.length === 0) return true;
        const hay = `${article.title} ${article.teaser || ''}`.toLowerCase();
        return !excludes.some((kw) => kw.length >= 3 && hay.includes(kw));
    });

    return filtered.slice(0, limit).map((s) => s.article);
}

/** Score-Funktion: scannt Korpus-Artikel gegen Keyword-Set, gibt Treffer mit Hit-Count zurück. */
function scoreCorpusAgainstKeywords(
    corpus: CorpusArticle[],
    keywords: Set<string>
): Array<{ article: CorpusArticle; hits: number; sources: Set<string> }> {
    const scored: Array<{ article: CorpusArticle; hits: number; sources: Set<string> }> = [];
    for (const article of corpus) {
        const title = article.title.toLowerCase();
        const teaser = (article.teaser || '').toLowerCase();
        const slug = (() => {
            try {
                return new URL(article.sourceUrl).pathname.split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ') || '';
            } catch {
                return '';
            }
        })();
        const hay = `${title} ${teaser} ${slug}`;

        let hits = 0;
        for (const kw of keywords) {
            if (kw.length <= 5) {
                const re = new RegExp(`(^|[^a-zäöüß0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-zäöüß0-9]|$)`, 'i');
                if (re.test(hay)) hits++;
            } else if (hay.includes(kw)) {
                hits++;
            }
        }
        if (hits > 0) {
            scored.push({ article, hits, sources: new Set([article.source]) });
        }
    }
    return scored;
}

/** Abwärtskompatibler Wrapper. */
export function subtopicHasCorpusSupport(
    corpus: CorpusArticle[],
    subtopic: { title: string; desc: string; tags?: string[] },
    minArticles = 1
): boolean {
    return getSubtopicCorpusSupport(corpus, subtopic, minArticles).supported;
}

/** Pre-Check: würde die Story-Pipeline eine multi-source Story finden?
 *  Journalistische Regel: feasible nur bei ≥ MIN_STORY_SOURCES Portalen,
 *  die denselben roten Faden tragen (Keyword-Match + Cross-Source-Cluster).
 *  Verhindert Einzelquellen-Stories und Halluzinations-Anker. */
export function wouldStoryGenerate(
    corpus: CorpusArticle[],
    subtopicTitle: string,
    subtopicDesc: string,
    subtopicTags: string[] = []
): { feasible: boolean; count: number; sources?: number; reason?: string } {
    if (corpus.length === 0) {
        return { feasible: false, count: 0, sources: 0, reason: 'Korpus leer' };
    }
    const keywordSet = buildStoryKeywordSet(subtopicTitle, subtopicDesc, subtopicTags);

    // 1. Strikte Metadata-Treffer + quellenübergreifendes Clustering
    const strictMatches = rankArticlesByMetadata(corpus, keywordSet, 20)
        .filter((item) => item.distinctiveHits >= 1 && item.titleHits >= 1);
    if (strictMatches.length >= 1) {
        const seeds = strictMatches.map((m) => m.article);
        const clustered = expandWithCrossSourceCluster(seeds, corpus, {
            minSharedTokens: MIN_CROSS_SOURCE_TOKEN_OVERLAP,
            minScore: 8,
            maxTotal: 20,
        });
        const pool = clustered.length > seeds.length ? clustered : seeds;
        const sourceCount = new Set(pool.map((a) => a.source)).size;
        if (sourceCount >= MIN_STORY_SOURCES && pool.length >= MIN_STORY_ARTICLES) {
            return { feasible: true, count: pool.length, sources: sourceCount };
        }
        // Noch Keyword-Diversität: mehrere Quellen mit demselben Keyword-Set
        const support = countSupportingSources(corpus, keywordSet, 30);
        if (support.sourceCount >= MIN_STORY_SOURCES) {
            return {
                feasible: true,
                count: support.articles.length,
                sources: support.sourceCount,
            };
        }
        return {
            feasible: false,
            count: pool.length,
            sources: sourceCount,
            reason: `Nur ${sourceCount} Quelle(n) — braucht ≥${MIN_STORY_SOURCES} Portale zum selben Faden`,
        };
    }

    // 2. Phrase-Match + Multi-Source
    if (keywordSet.phrases.length > 0) {
        const phraseMatches = rankArticlesByMetadata(corpus, keywordSet, 20)
            .filter((item) => item.phraseHits >= 1 && item.distinctiveHits >= 1);
        if (phraseMatches.length >= 1) {
            const seeds = phraseMatches.map((m) => m.article);
            const clustered = expandWithCrossSourceCluster(seeds, corpus);
            const pool = clustered.length > seeds.length ? clustered : seeds;
            const sourceCount = new Set(pool.map((a) => a.source)).size;
            if (sourceCount >= MIN_STORY_SOURCES) {
                return { feasible: true, count: pool.length, sources: sourceCount };
            }
        }
    }

    // 3. Substring-Fallback — nur multi-source
    const textNeedles = [
        subtopicTitle,
        subtopicDesc,
        ...subtopicTags,
    ]
        .join(' ')
        .toLowerCase()
        .split(/[\s,–/&+:()]+/)
        .filter((w) => w.length >= 6);
    if (textNeedles.length >= 2) {
        const needleHits = corpus.filter((a) => {
            const hay = `${a.title} ${a.teaser || ''}`.toLowerCase();
            return textNeedles.filter((n) => hay.includes(n)).length >= 2;
        });
        const sourceCount = new Set(needleHits.map((a) => a.source)).size;
        if (needleHits.length >= MIN_STORY_ARTICLES && sourceCount >= MIN_STORY_SOURCES) {
            return { feasible: true, count: needleHits.length, sources: sourceCount };
        }
    }

    return {
        feasible: false,
        count: 0,
        sources: 0,
        reason: 'Keine multi-source Korpus-Verankerung (mind. 2 Portale, ein roter Faden)',
    };
}

/** Liefert alle DYNAMIC_TAGS, die im aktuellen Korpus mindestens einen Artikel finden.
 *  Wird im Subtopic-Prompt mitgegeben, damit das LLM belastbare Pool-Anker wählt. */
export function getPoolTagsWithCorpusSupport(
    corpus: CorpusArticle[],
    limit = 12
): { tag: typeof DYNAMIC_TAGS[number]; count: number }[] {
    const result: { tag: typeof DYNAMIC_TAGS[number]; count: number }[] = [];
    for (const tag of DYNAMIC_TAGS) {
        const hits = pickArticlesByPoolTag(corpus, tag, 1);
        if (hits.length > 0) {
            // Exakter Count: scan erneut für genauere Trefferzahl
            const exact = pickArticlesByPoolTag(corpus, tag, 50);
            result.push({ tag, count: exact.length });
        }
    }
    result.sort((a, b) => b.count - a.count);
    return result.slice(0, limit);
}

/**
 * Zweiphasen-Flow: Metadaten → Cross-Source-Cluster (roter Faden) →
 * Volltext nur für Kandidaten → Re-Score.
 * Liefert nur Ergebnisse mit ≥ MIN_STORY_SOURCES Portalen.
 */
export async function pickAndEnrichArticlesForStory(
    corpus: CorpusArticle[],
    subtopicTitle: string,
    subtopicDesc: string,
    subtopicTags: string[] = [],
    maxArticles = 7,
    categoryTitle?: string
): Promise<{ enriched: EnrichedArticle[]; keywordSet: StoryKeywordSet }> {
    const keywordSet = buildStoryKeywordSet(subtopicTitle, subtopicDesc, subtopicTags);
    const expanded = categoryTitle
        ? expandWithRelatedTheme(keywordSet, categoryTitle)
        : keywordSet;

    // Größerer Kandidaten-Pool, damit Cross-Source-Clustering greifen kann
    const ranked = rankArticlesByMetadata(corpus, keywordSet, 40);
    let candidates = ranked.map((x) => x.article);

    // Kern: Journalistisches Clustering — was berichten andere Portale zum selben Vorgang?
    if (candidates.length > 0) {
        candidates = expandWithCrossSourceCluster(candidates, corpus, {
            minSharedTokens: MIN_CROSS_SOURCE_TOKEN_OVERLAP,
            minScore: 8,
            limitPerSeed: 5,
            maxTotal: 28,
        });
    }

    // Verwandte Keyword-Treffer (nur distinctive, kein reines Ressort-Füllen)
    if (categoryTitle) {
        const exclude = new Set(candidates.map((a) => a.sourceUrl));
        const related = rankRelatedArticles(corpus, expanded, exclude, 15).filter(
            (x) => x.distinctiveHits >= 2
        );
        candidates = [...candidates, ...related.map((x) => x.article)];
    }

    // Dedupe
    const seen = new Set<string>();
    candidates = candidates.filter((a) => {
        if (seen.has(a.sourceUrl)) return false;
        seen.add(a.sourceUrl);
        return true;
    });

    candidates = ensureCandidateSourceDiversity(candidates, corpus, expanded, MIN_STORY_SOURCES);

    // Nur noch Cross-Source zum Auffüllen der zweiten Quelle — kein Kategorie-Dump
    const usedSourcesAfter = new Set(candidates.map((a) => a.source));
    if (usedSourcesAfter.size < MIN_STORY_SOURCES && candidates.length > 0) {
        const more = expandWithCrossSourceCluster(candidates.slice(0, 8), corpus, {
            minSharedTokens: 1, // etwas lockerer, aber noch Token-gebunden
            minScore: 6,
            maxTotal: 30,
        });
        for (const a of more) {
            if (usedSourcesAfter.size >= MIN_STORY_SOURCES) break;
            if (usedSourcesAfter.has(a.source)) continue;
            candidates.push(a);
            usedSourcesAfter.add(a.source);
        }
    }

    // Letzter Notnagel: Supplemental Theme nur wenn Keyword-Overlap mit Subtopic
    if (usedSourcesAfter.size < MIN_STORY_SOURCES && categoryTitle) {
        const supplemental = findSupplementalThemeArticle(
            corpus,
            categoryTitle,
            new Set(candidates.map((a) => a.sourceUrl)),
            usedSourcesAfter
        );
        if (supplemental) {
            // Nur übernehmen, wenn Cross-Source-Relatedness zu einem Seed greift
            const seed = candidates[0];
            if (seed) {
                const { score, sharedTokens } = scoreCrossSourceRelatedness(seed, supplemental);
                if (sharedTokens.length >= 1 && score >= 6) {
                    candidates.push(supplemental);
                }
            }
        }
    }

    if (candidates.length === 0) {
        return { enriched: [], keywordSet };
    }

    // Briefing-Modus: auch mit 1 Portal weiter — Story ergänzt mit LLM/Web
    if (candidates.length === 0) {
        return { enriched: [], keywordSet };
    }
    if (new Set(candidates.map((a) => a.source)).size < MIN_STORY_SOURCES) {
        console.log(
            `[pickAndEnrich] "${subtopicTitle.substring(0, 60)}" — nur ${new Set(candidates.map((a) => a.source)).size} Portal(e), Briefing-Pfad`
        );
    }

    // Auf Vercel: deutlich weniger Scrapes — sonst knallt die Story-Pipeline in den Timeout
    const enrichCap =
        process.env.VERCEL === '1'
            ? Math.min(candidates.length, 6)
            : Math.min(candidates.length, 25);
    const enriched = await enrichArticlesForStory(candidates, enrichCap);
    const rescored = rescoreEnrichedArticles(enriched, expanded);
    const picked = pickBestArticles(rescored, maxArticles, 2, MIN_STORY_SOURCES, MIN_STORY_ARTICLES);

    const pickedUrls = new Set(picked.map((a) => a.sourceUrl));
    let finalEnriched = enriched.filter((a) => pickedUrls.has(a.sourceUrl));

    // Zweite Quelle aus angereicherten Cross-Source-Treffern nachziehen
    if (new Set(finalEnriched.map((a) => a.source)).size < MIN_STORY_SOURCES) {
        const topScore = Math.max(0, ...rescored.map((r) => r.score));
        const minFinalScore = Math.max(MIN_RELEVANCE_SCORE * 0.85, topScore * 0.4);
        for (const item of rescored) {
            if (new Set(finalEnriched.map((a) => a.source)).size >= MIN_STORY_SOURCES) break;
            if (finalEnriched.some((a) => a.source === item.article.source)) continue;
            if (item.score < minFinalScore) continue;
            if (item.distinctiveHits < 1 && item.phraseHits < 1) continue;
            const match = enriched.find((a) => a.sourceUrl === item.article.sourceUrl);
            if (match) {
                finalEnriched = [...finalEnriched, match];
            }
        }
    }

    // Cross-Source-Re-Check auf Enriched: Seeds gegen restliche enriched
    if (new Set(finalEnriched.map((a) => a.source)).size < MIN_STORY_SOURCES && finalEnriched.length > 0) {
        const seedArts = finalEnriched as CorpusArticle[];
        const poolArts = enriched as CorpusArticle[];
        const extra = expandWithCrossSourceCluster(seedArts, poolArts, {
            minSharedTokens: 1,
            minScore: 6,
            maxTotal: 12,
        });
        for (const a of extra) {
            if (new Set(finalEnriched.map((x) => x.source)).size >= MIN_STORY_SOURCES) break;
            if (finalEnriched.some((x) => x.sourceUrl === a.sourceUrl)) continue;
            const match = enriched.find((e) => e.sourceUrl === a.sourceUrl);
            if (match) finalEnriched = [...finalEnriched, match];
        }
    }

    // Weiches Gate: lieber dünnes Material als leere Story
    const finalSources = new Set(finalEnriched.map((a) => a.source)).size;
    if (finalEnriched.length === 0) {
        console.log(
            `[pickAndEnrich] "${subtopicTitle.substring(0, 60)}" — keine anreicherbaren Artikel`
        );
        return { enriched: [], keywordSet };
    }
    if (finalSources < MIN_STORY_SOURCES || finalEnriched.length < MIN_STORY_ARTICLES) {
        console.log(
            `[pickAndEnrich] "${subtopicTitle.substring(0, 60)}" — Briefing mit ${finalSources} Portal(en) / ${finalEnriched.length} Artikel`
        );
    }

    return { enriched: finalEnriched, keywordSet };
}

/** @deprecated Nutze buildStoryKeywordSet — liefert nur die erweiterten Suchbegriffe. */
export function buildStoryKeywords(
    subtopicTitle: string,
    subtopicDesc: string,
    subtopicTags: string[],
    _categoryTitle?: string
): string[] {
    return buildStoryKeywordSet(subtopicTitle, subtopicDesc, subtopicTags).all;
}

export function buildCategoryKeywords(
    categoryTitle: string,
    tags: string[] = [],
    desc?: string
): string[] {
    return prepareSearchTerms(rawCategoryTerms(categoryTitle, tags, desc));
}

function termMatches(hay: string, term: string): boolean {
    if (!term) return false;
    if (term.length <= 5) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(^|[^a-zäöüß0-9-])${escaped}([^a-zäöüß0-9-]|$)`, 'i');
        return re.test(hay);
    }
    return hay.includes(term);
}

function scoreArticleMatch(article: CorpusArticle, terms: string[]): number {
    if (terms.length === 0) return 0;
    const hay = articleHaystack(article);
    return terms.reduce((s, t) => s + (termMatches(hay, t) ? 1 : 0), 0);
}

function normalizeKeywords(keywords: string[]): string[] {
    const stop = new Set([
        'und', 'der', 'die', 'das', 'mit', 'von', 'für', 'aus', 'bei', 'nach',
        'über', 'ein', 'eine', 'einer', 'einem', 'den', 'dem', 'des', 'zum', 'zur',
        'wie', 'was', 'wer', 'warum', 'wird', 'sind', 'nicht', 'mehr', 'auch',
        'politik', 'recht', 'debatte', 'aktuell', 'daten', 'hintergrund', 'service',
        'innenpolitik', 'sozialreformen', 'demokratie', 'meinung', 'news',
    ]);
    const unique = new Set<string>();
    for (const raw of keywords) {
        const k = decodeEntities(raw).toLowerCase().trim();
        if (k.length >= 3 && !stop.has(k)) unique.add(k);
    }
    return [...unique];
}

export function filterCorpusByKeywords(
    corpus: CorpusArticle[],
    keywords: string[]
): CorpusArticle[] {
    const terms = prepareSearchTerms(keywords);
    if (terms.length === 0) return corpus.slice(0, 40);

    const scored = corpus.map((article) => ({
        article,
        score: scoreArticleMatch(article, terms),
    }));

    return scored
        .filter((s) => s.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((s) => s.article)
        .slice(0, 50);
}

export function filterCorpusForCategory(
    corpus: CorpusArticle[],
    categoryTitle: string,
    tags: string[] = [],
    desc?: string
): CorpusArticle[] {
    const terms = buildCategoryKeywords(categoryTitle, tags, desc);
    const filtered = filterArticlesForCategory(corpus, terms, 7, 200);
    if (filtered.length >= 6) return filtered;

    const softer = filterArticlesForCategory(corpus, terms, 5, 200);
    if (softer.length >= 4) return softer;

    return filtered.length > 0 ? filtered : corpus.slice(0, 100);
}

/** Corpus nach Überthemen clustern — MULTI-LABEL: Artikel können in mehreren Clustern sein.
 *  Ein Artikel über "EU-Energiepolitik" geht in sowohl "energie" als auch "europa". */
export function clusterCorpusByUeberthema(
    corpus: CorpusArticle[]
): Map<string, CorpusArticle[]> {
    const clusters = new Map<string, CorpusArticle[]>();

    for (const ue of UEBERTHEMAS) {
        clusters.set(ue.id, []);
    }
    clusters.set('sonstige', []);

    for (const article of corpus) {
        let addedToAny = false;

        // Multi-Label: Artikel zu ALLEN passenden Clustern hinzufügen
        const scores = UEBERTHEMAS.map((ue) => ({
            id: ue.id,
            score: scoreForCategory(article, [...ue.keywords]),
        }));

        // Starke Treffer (score >= 3) → in jeden passenden Cluster
        for (const { id, score } of scores) {
            if (score >= 3) {
                clusters.get(id)!.push(article);
                addedToAny = true;
            }
        }

        // Wenn kein starker Treffer: beste schwache Zuweisung (score >= 2)
        if (!addedToAny) {
            const sorted = scores.sort((a, b) => b.score - a.score);
            if (sorted[0] && sorted[0].score >= 2) {
                clusters.get(sorted[0].id)!.push(article);
                addedToAny = true;
            }
        }

        if (!addedToAny) {
            clusters.get('sonstige')!.push(article);
        }
    }

    return clusters;
}

/** Thematisch ausgewogene Stichprobe für Kategorie-LLM — statt rein zufällig pro Quelle.
 *  Höhere Limits für bessere Abdeckung aller 16 Portale. */
export function sampleCorpusForCategories(
    corpus: CorpusArticle[],
    perCluster = 6,
    maxTotal = 80
): CorpusArticle[] {
    const clusters = clusterCorpusByUeberthema(corpus);
    const sampled: CorpusArticle[] = [];
    const seen = new Set<string>();

    const sortedClusters = [...clusters.entries()]
        .filter(([id]) => id !== 'sonstige')
        .sort((a, b) => b[1].length - a[1].length);

    for (const [, articles] of sortedClusters) {
        const bySource = new Map<string, CorpusArticle[]>();
        for (const a of articles) {
            const list = bySource.get(a.source) || [];
            list.push(a);
            bySource.set(a.source, list);
        }

        let added = 0;
        for (const source of NEWS_SOURCES) {
            if (added >= perCluster) break;
            const list = bySource.get(source.id) || [];
            for (const article of list.slice(0, 2)) {
                if (seen.has(article.sourceUrl)) continue;
                seen.add(article.sourceUrl);
                sampled.push(article);
                added++;
                if (added >= perCluster) break;
            }
        }
    }

    if (sampled.length < maxTotal * 0.6) {
        const balanced = sampleCorpusBalanced(corpus, 4, maxTotal);
        for (const a of balanced) {
            if (seen.has(a.sourceUrl)) continue;
            seen.add(a.sourceUrl);
            sampled.push(a);
            if (sampled.length >= maxTotal) break;
        }
    }

    return sampled.slice(0, maxTotal);
}

export async function enrichArticlesForStory(
    articles: CorpusArticle[],
    maxArticles = 5
): Promise<EnrichedArticle[]> {
    const vercel = process.env.VERCEL === '1';
    const targets = articles.slice(0, maxArticles);

    // Vercel Hobby ~60s: kein Full-Scrape — Teaser aus dem warmen Korpus reichen für die Story-LLM
    if (vercel) {
        return targets
            .map((article) => {
                const fullContent = (article.teaser || article.title || '').trim();
                if (fullContent.length < 40) return null;
                return {
                    ...article,
                    fullContent: fullContent.slice(0, 900),
                } satisfies EnrichedArticle;
            })
            .filter((r): r is EnrichedArticle => r !== null);
    }

    const results = await Promise.all(
        targets.map(async (article) => {
            try {
                const full = await scrapeFullArticle(article.sourceUrl);
                if (!full?.fullContent || full.fullContent.length < 200) {
                    if (article.teaser && article.teaser.length > 80) {
                        return {
                            ...article,
                            imageUrl: full?.imageUrl || article.imageUrl,
                            fullContent: article.teaser,
                        } satisfies EnrichedArticle;
                    }
                    return null;
                }
                return {
                    ...article,
                    title: full.title || article.title,
                    teaser: full.teaser || article.teaser,
                    imageUrl: full.imageUrl || article.imageUrl,
                    fullContent: full.fullContent.substring(0, 2800),
                } satisfies EnrichedArticle;
            } catch {
                return article.teaser
                    ? { ...article, fullContent: article.teaser } satisfies EnrichedArticle
                    : null;
            }
        })
    );

    return results.filter((r): r is EnrichedArticle => r !== null);
}

export function corpusToLlmJson(articles: CorpusArticle[], maxArticles = 80): string {
    const slim = articles.slice(0, maxArticles).map((a) => ({
        title: a.title,
        source: a.sourceName,
        teaser: a.teaser?.substring(0, 100) || '',
    }));
    return JSON.stringify(slim);
}

export function clearCorpusCache(): void {
    cachedCorpus = null;
}

/** Vollständiger Discovery-Fallback (langsam). */
export async function buildFullCorpus(): Promise<CorpusArticle[]> {
    const discovered = await discoverAllArticles();
    return discovered.map((a) => ({
        title: cleanPlainText(a.title, 200),
        teaser: cleanPlainText(a.teaser, 300),
        sourceUrl: a.sourceUrl,
        source: a.source,
        sourceName: a.sourceName,
        category: a.category,
        publishedAt: a.publishedAt,
        imageUrl: a.imageUrl,
    }));
}
