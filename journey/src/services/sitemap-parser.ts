import * as cheerio from 'cheerio';

const FETCH_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

export interface SitemapEntry {
    url: string;
    title?: string;
    publishedAt?: string;
    imageUrl?: string;
}

async function fetchXml(url: string): Promise<string | null> {
    try {
        const res = await fetch(url, { headers: FETCH_HEADERS });
        if (!res.ok) {
            console.warn(`Sitemap fetch failed (${res.status}): ${url}`);
            return null;
        }
        return await res.text();
    } catch (error) {
        console.warn(`Sitemap fetch error for ${url}:`, error);
        return null;
    }
}

function extractLocTags(xml: string): string[] {
    const urls: string[] = [];
    const locRegex = /<loc>\s*([^<]+)\s*<\/loc>/gi;
    let match: RegExpExecArray | null;
    while ((match = locRegex.exec(xml)) !== null) {
        urls.push(match[1].trim());
    }
    return urls;
}

function extractLocEntriesWithImages(xml: string): SitemapEntry[] {
    const entries: SitemapEntry[] = [];
    const urlBlocks = xml.split(/<url>/i).slice(1);

    for (const block of urlBlocks) {
        const locMatch = block.match(/<loc>\s*([^<]+)\s*<\/loc>/i);
        if (!locMatch) continue;
        const imageUrl = extractImageFromBlock(block);
        entries.push({
            url: locMatch[1].trim(),
            imageUrl,
        });
    }

    return entries;
}

function extractImageFromBlock(block: string): string | undefined {
    const imageLocMatch = block.match(/<image:loc>\s*([^<]+)\s*<\/image:loc>/i);
    if (imageLocMatch) return imageLocMatch[1].trim();
    return undefined;
}

function extractNewsEntries(xml: string): SitemapEntry[] {
    const entries: SitemapEntry[] = [];
    const urlBlocks = xml.split(/<url>/i).slice(1);

    for (const block of urlBlocks) {
        const locMatch = block.match(/<loc>\s*([^<]+)\s*<\/loc>/i);
        if (!locMatch) continue;

        const titleMatch = block.match(/<news:title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/news:title>/is);
        const dateMatch = block.match(/<news:publication_date>([^<]+)<\/news:publication_date>/i);
        const imageUrl = extractImageFromBlock(block);

        entries.push({
            url: locMatch[1].trim(),
            title: titleMatch?.[1]?.trim(),
            publishedAt: dateMatch?.[1]?.trim(),
            imageUrl,
        });
    }

    return entries;
}

function isSitemapIndex(xml: string): boolean {
    return /<sitemapindex/i.test(xml);
}

export async function parseSitemap(
    url: string,
    includePatterns?: RegExp[],
    visited = new Set<string>()
): Promise<SitemapEntry[]> {
    if (visited.has(url)) return [];
    visited.add(url);

    const xml = await fetchXml(url);
    if (!xml) return [];

    if (isSitemapIndex(xml)) {
        const childSitemaps = extractLocTags(xml);
        const filtered = includePatterns?.length
            ? childSitemaps.filter((child) => includePatterns.some((p) => p.test(child)))
            : childSitemaps;

        const results: SitemapEntry[] = [];
        for (const childUrl of filtered) {
            const childEntries = await parseSitemap(childUrl, includePatterns, visited);
            results.push(...childEntries);
        }
        return results;
    }

    if (xml.includes('<news:news>')) {
        return extractNewsEntries(xml);
    }

    return extractLocEntriesWithImages(xml);
}

export async function parseSitemaps(
    urls: string[],
    includePatterns?: RegExp[]
): Promise<SitemapEntry[]> {
    const allEntries: SitemapEntry[] = [];
    for (const url of urls) {
        console.log(`Parsing sitemap: ${url}`);
        const entries = await parseSitemap(url, includePatterns);
        console.log(`  → ${entries.length} URLs`);
        allEntries.push(...entries);
    }
    return allEntries;
}

/** Schneller Sitemap-Modus: nur wenige Child-Sitemaps, begrenzte Einträge. */
export async function parseSitemapQuick(
    urls: string[],
    includePatterns?: RegExp[],
    maxEntries = 40,
    maxChildSitemaps = 2
): Promise<SitemapEntry[]> {
    const entries: SitemapEntry[] = [];

    for (const rootUrl of urls) {
        if (entries.length >= maxEntries) break;

        const xml = await fetchXml(rootUrl);
        if (!xml) continue;

        if (isSitemapIndex(xml)) {
            const children = extractLocTags(xml)
                .filter((child) =>
                    includePatterns?.length
                        ? includePatterns.some((p) => p.test(child))
                        : true
                )
                .slice(0, maxChildSitemaps);

            for (const childUrl of children) {
                if (entries.length >= maxEntries) break;
                const childXml = await fetchXml(childUrl);
                if (!childXml) continue;

                const batch = childXml.includes('<news:news>')
                    ? extractNewsEntries(childXml)
                    : extractLocEntriesWithImages(childXml);

                entries.push(...batch.slice(0, maxEntries - entries.length));
            }
            continue;
        }

        const batch = xml.includes('<news:news>')
            ? extractNewsEntries(xml)
            : extractLocEntriesWithImages(xml);
        entries.push(...batch.slice(0, maxEntries - entries.length));
    }

    return entries;
}

export async function discoverSitemapUrlsFromRobots(baseUrl: string): Promise<string[]> {
    try {
        const res = await fetch(`${baseUrl}/robots.txt`, { headers: FETCH_HEADERS });
        if (!res.ok) return [];
        const text = await res.text();
        return text
            .split('\n')
            .filter((line) => /^sitemap:/i.test(line))
            .map((line) => line.replace(/^sitemap:\s*/i, '').trim());
    } catch {
        return [];
    }
}

export function extractLinksFromHtml(html: string, baseUrl: string): string[] {
    const $ = cheerio.load(html);
    const links = new Set<string>();

    $('a[href]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

        try {
            const absolute = new URL(href, baseUrl).href;
            links.add(absolute.split('#')[0]);
        } catch {
            // ignore invalid URLs
        }
    });

    return [...links];
}

export function findPaginationUrls(html: string, currentUrl: string, maxPages: number): string[] {
    const $ = cheerio.load(html);
    const pages = new Set<string>([currentUrl]);

    $('a[href]').each((_, el) => {
        const href = $(el).attr('href') || '';
        const text = $(el).text().trim().toLowerCase();
        const rel = $(el).attr('rel') || '';

        const isPagination =
            rel === 'next' ||
            /^(weiter|nächste?|mehr|»|›|next)$/i.test(text) ||
            /[?&](page|seite|p)=\d+/i.test(href) ||
            /\/page\/\d+/i.test(href);

        if (!isPagination) return;

        try {
            const absolute = new URL(href, currentUrl).href.split('#')[0];
            pages.add(absolute);
        } catch {
            // ignore
        }
    });

    return [...pages].slice(0, maxPages);
}
