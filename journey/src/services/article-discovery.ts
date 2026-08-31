import * as cheerio from 'cheerio';
import { NEWS_SOURCES, NewsSourceConfig } from '@/config/news-sources';
import { parseRssFeeds } from '@/services/feed-parser';
import {
    extractLinksFromHtml,
    findPaginationUrls,
    parseSitemaps,
    SitemapEntry,
} from '@/services/sitemap-parser';

const FETCH_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

export interface DiscoveredArticle {
    title: string;
    teaser: string;
    imageUrl: string;
    sourceUrl: string;
    source: string;
    sourceName: string;
    category?: string;
    publishedAt?: string;
}


export async function discoverAllArticles(
    sourceIds?: string[]
): Promise<DiscoveredArticle[]> {
    const sources = sourceIds
        ? NEWS_SOURCES.filter((s) => sourceIds.includes(s.id))
        : NEWS_SOURCES;

    const allArticles: DiscoveredArticle[] = [];

    for (const source of sources) {
        console.log(`\n=== Discovering articles from ${source.name} ===`);
        try {
            const articles = await discoverFromSource(source);
            console.log(`→ ${source.name}: ${articles.length} articles found`);
            allArticles.push(...articles);
        } catch (error) {
            console.error(`Discovery failed for ${source.name}:`, error);
        }
    }

    return deduplicateArticles(allArticles);
}

async function discoverFromSource(source: NewsSourceConfig): Promise<DiscoveredArticle[]> {
    const discovered = new Map<string, DiscoveredArticle>();

    for (const method of source.discoveryMethods) {
        let entries: Array<{
            url: string;
            title?: string;
            teaser?: string;
            publishedAt?: string;
            imageUrl?: string;
        }> = [];

        switch (method) {
            case 'sitemap':
                entries = await discoverViaSitemap(source);
                break;
            case 'rss':
                entries = await discoverViaRss(source);
                break;
            case 'listing':
                entries = await discoverViaListing(source);
                break;
        }

        for (const entry of entries) {
            if (!isValidArticleUrl(entry.url, source)) continue;

            const normalized = normalizeUrl(entry.url);
            if (discovered.has(normalized)) continue;

            discovered.set(normalized, {
                title: entry.title || extractTitleFromUrl(entry.url),
                teaser: entry.teaser || '',
                imageUrl: entry.imageUrl || '',
                sourceUrl: normalized,
                source: source.id,
                sourceName: source.name,
                category: extractCategoryFromUrl(normalized, source),
                publishedAt: entry.publishedAt,
            });
        }
    }

    return [...discovered.values()];
}

async function discoverViaSitemap(source: NewsSourceConfig): Promise<SitemapEntry[]> {
    const sitemapUrls = source.sitemapUrls || [];
    if (sitemapUrls.length === 0) return [];
    return parseSitemaps(sitemapUrls, source.sitemapIncludePatterns);
}

async function discoverViaRss(source: NewsSourceConfig): Promise<
    Array<{ url: string; title?: string; teaser?: string; publishedAt?: string; imageUrl?: string }>
> {
    const rssUrls = source.rssUrls || [];
    if (rssUrls.length === 0) return [];
    return parseRssFeeds(rssUrls);
}

async function discoverViaListing(source: NewsSourceConfig): Promise<
    Array<{ url: string; title?: string; imageUrl?: string; publishedAt?: string }>
> {
    const listingUrls = source.listingUrls || [];
    if (listingUrls.length === 0) return [];

    const articles: Array<{ url: string; title?: string; imageUrl?: string; publishedAt?: string }> = [];
    const visitedPages = new Set<string>();

    for (const listingUrl of listingUrls) {
        const pagesToVisit = [listingUrl];
        const maxPages = source.maxListingPages || 5;

        while (pagesToVisit.length > 0 && visitedPages.size < maxPages) {
            const pageUrl = pagesToVisit.shift()!;
            if (visitedPages.has(pageUrl)) continue;
            visitedPages.add(pageUrl);

            const html = await fetchHtml(pageUrl);
            if (!html) continue;

            const pageArticles = parseArticlesFromListingHtml(html, source);
            articles.push(...pageArticles);

            const nextPages = findPaginationUrls(html, pageUrl, maxPages);
            for (const next of nextPages) {
                if (!visitedPages.has(next)) pagesToVisit.push(next);
            }
        }
    }

    return articles;
}

function parseArticlesFromListingHtml(
    html: string,
    source: NewsSourceConfig
): Array<{ url: string; title?: string; imageUrl?: string; publishedAt?: string }> {
    const articles: Array<{ url: string; title?: string; imageUrl?: string; publishedAt?: string }> = [];
    const $ = cheerio.load(html);

    $('a[href]').each((_, element) => {
        const link = $(element);
        let href = link.attr('href') || '';

        try {
            href = new URL(href, source.baseUrl).href.split('#')[0];
        } catch {
            return;
        }

        if (!isValidArticleUrl(href, source)) return;

        let title = link.attr('title') || link.text().trim();
        if (!title || title.length < 10) {
            const container = link.closest('article, .teaser, .entry, .card, li');
            const heading = container.find('h2, h3, h4').first().text().trim();
            if (heading.length >= 10) title = heading;
        }
        if (!title || title.length < 10) return;

        let imageUrl = '';
        const img = link.find('img').first();
        if (img.length) {
            imageUrl = img.attr('src') || img.attr('data-src') || img.attr('data-lazy-src') || img.attr('data-original') || '';
            if (!imageUrl || imageUrl.startsWith('data:')) {
                const srcset = img.attr('srcset') || img.attr('data-srcset');
                if (srcset) {
                    imageUrl = pickLargestFromSrcset(srcset);
                }
            }
        } else {
            const containerImg = link.closest('article, .teaser, .entry').find('img').first();
            imageUrl = containerImg.attr('src') || containerImg.attr('data-src') || containerImg.attr('data-lazy-src') || containerImg.attr('data-original') || '';
            if (!imageUrl || imageUrl.startsWith('data:')) {
                const srcset = containerImg.attr('srcset') || containerImg.attr('data-srcset');
                if (srcset) {
                    imageUrl = pickLargestFromSrcset(srcset);
                }
            }
        }
        if (imageUrl?.startsWith('/')) {
            imageUrl = new URL(imageUrl, source.baseUrl).href;
        } else if (imageUrl?.startsWith('//')) {
            imageUrl = `https:${imageUrl}`;
        }

        let publishedAt: string | undefined;
        const container = link.closest('article, .teaser, .entry, time');
        const timeTag = container.find('time').first();
        if (timeTag.length) {
            publishedAt = timeTag.attr('datetime') || timeTag.text().trim();
        }

        articles.push({ url: href, title, imageUrl, publishedAt });
    });

    return articles;
}

function pickLargestFromSrcset(srcset: string): string {
    const entries = srcset.split(',').map((entry) => {
        const parts = entry.trim().split(/\s+/);
        const url = parts[0];
        let width = 0;
        if (parts[1]) {
            const wMatch = parts[1].match(/(\d+)w/);
            if (wMatch) width = parseInt(wMatch[1], 10);
        }
        return { url, width };
    }).filter((e) => e.url && !e.url.startsWith('data:'));
    if (entries.length === 0) return '';
    entries.sort((a, b) => b.width - a.width);
    return entries[0].url;
}

function isValidArticleUrl(url: string, source: NewsSourceConfig): boolean {
    if (!source.articleUrlPattern.test(url)) return false;
    return !source.excludeUrlPatterns.some((pattern) => pattern.test(url));
}

function normalizeUrl(url: string): string {
    try {
        const parsed = new URL(url);
        parsed.hash = '';
        return parsed.href;
    } catch {
        return url;
    }
}

function deduplicateArticles(articles: DiscoveredArticle[]): DiscoveredArticle[] {
    const map = new Map<string, DiscoveredArticle>();
    for (const article of articles) {
        const key = normalizeUrl(article.sourceUrl);
        if (!map.has(key)) {
            map.set(key, { ...article, sourceUrl: key });
        }
    }
    return [...map.values()];
}

function extractTitleFromUrl(url: string): string {
    try {
        const path = new URL(url).pathname;
        const slug = path.split('/').filter(Boolean).pop() || '';
        return slug
            .replace(/-art-\d+$/, '')
            .replace(/,art\d+$/, '')
            .replace(/-\d+\.\d+$/, '')
            .replace(/_id_\d+$/, '')
            .replace(/-\d+$/, '')
            .replace(/[_-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());
    } catch {
        return 'Artikel';
    }
}

function extractCategoryFromUrl(url: string, source: NewsSourceConfig): string {
    try {
        const path = new URL(url).pathname.toLowerCase();
        const segments = path.split('/').filter(Boolean);

        const categoryMap: Record<string, string> = {
            politik: 'Politik',
            wirtschaft: 'Wirtschaft',
            sport: 'Sport',
            kultur: 'Kultur',
            panorama: 'Panorama',
            digital: 'Digital',
            gesundheit: 'Gesundheit',
            ratgeber: 'Ratgeber',
            news: 'News',
            inland: 'Inland',
            ausland: 'Ausland',
            finanzen: 'Finanzen',
            wissen: 'Wissen',
            immobilien: 'Immobilien',
            reisen: 'Reisen',
            deutschland: 'Deutschland',
            welt: 'Welt',
            blaulicht: 'Blaulicht',
            unterhaltung: 'Unterhaltung',
            magazine: 'Nachrichten',
        };

        for (const segment of segments) {
            if (categoryMap[segment]) return categoryMap[segment];
        }

        return source.name;
    } catch {
        return source.name;
    }
}

async function fetchHtml(url: string): Promise<string | null> {
    try {
        const res = await fetch(url, { headers: FETCH_HEADERS });
        if (!res.ok) return null;
        return await res.text();
    } catch {
        return null;
    }
}

export function getDiscoveryStats(articles: DiscoveredArticle[]): Record<string, number> {
    const stats: Record<string, number> = {};
    for (const article of articles) {
        stats[article.source] = (stats[article.source] || 0) + 1;
    }
    return stats;
}

// Backward-compatible alias
export const scrapeHomepage = discoverAllArticles;
