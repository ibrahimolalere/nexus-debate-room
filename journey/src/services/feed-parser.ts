import * as cheerio from 'cheerio';

const FETCH_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

export interface FeedEntry {
    url: string;
    title: string;
    teaser?: string;
    publishedAt?: string;
    imageUrl?: string;
}

export async function parseRssFeed(url: string, retries = 1): Promise<FeedEntry[]> {
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const res = await fetch(url, {
                headers: FETCH_HEADERS,
                signal: AbortSignal.timeout(20_000),
            });
            if (!res.ok) {
                console.warn(`RSS fetch failed (${res.status}): ${url}`);
                return [];
            }

            const xml = await res.text();
            const entries: FeedEntry[] = [];

            if (/<rss/i.test(xml) || /<feed/i.test(xml)) {
                const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
                let match: RegExpExecArray | null;

                while ((match = itemRegex.exec(xml)) !== null) {
                    const block = match[1];
                    const link = extractTag(block, 'link');
                    const title = extractTag(block, 'title');
                    if (!link || !title) continue;

                    const description = extractTag(block, 'description');
                    const pubDate = extractTag(block, 'pubDate') || extractTag(block, 'dc:date');
                    const imageUrl = extractEnclosureImage(block);

                    entries.push({
                        url: link.trim(),
                        title: stripHtml(decodeEntities(title.trim())).substring(0, 200),
                        teaser: description
                            ? stripHtml(decodeEntities(description)).substring(0, 300)
                            : undefined,
                        publishedAt: pubDate?.trim(),
                        imageUrl,
                    });
                }
            }

            console.log(`RSS ${url}: ${entries.length} entries`);
            return entries;
        } catch (error) {
            if (attempt < retries) {
                await new Promise((r) => setTimeout(r, 800));
                continue;
            }
            console.warn(`RSS parse error for ${url}:`, error);
            return [];
        }
    }
    return [];
}

export async function parseRssFeeds(urls: string[]): Promise<FeedEntry[]> {
    const all: FeedEntry[] = [];
    for (const url of urls) {
        all.push(...(await parseRssFeed(url)));
    }
    return all;
}

function extractTag(block: string, tag: string): string | undefined {
    const cdataMatch = block.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, 'i'));
    if (cdataMatch) return cdataMatch[1];

    const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    return match?.[1];
}

function extractEnclosureImage(block: string): string | undefined {
    const enclosureMatch = block.match(/<enclosure[^>]+url="([^"]+)"[^>]*type="image\//i);
    if (enclosureMatch && !isTrackerUrl(enclosureMatch[1])) return enclosureMatch[1];

    const genericEnclosure = block.match(/<enclosure[^>]+url="([^"]+)"/i);
    const url = genericEnclosure?.[1];
    if (url && /\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(url) && !isTrackerUrl(url)) return url;

    const mediaContent = block.match(/<media:content[^>]+url="([^"]+)"[^>]*type="image\//i)
        || block.match(/<media:content[^>]+type="image\/[^"]+"[^>]+url="([^"]+)"/i)
        || block.match(/<media:content[^>]+url="([^"]+)"/i);
    if (mediaContent && !isTrackerUrl(mediaContent[1])) return mediaContent[1];

    const mediaThumb = block.match(/<media:thumbnail[^>]+url="([^"]+)"/i);
    if (mediaThumb && !isTrackerUrl(mediaThumb[1])) return mediaThumb[1];

    const imageTagMatch = block.match(/<image:url>([^<]+)<\/image:url>/i)
        || block.match(/<image:loc>([^<]+)<\/image:loc>/i);
    if (imageTagMatch && !isTrackerUrl(imageTagMatch[1])) return imageTagMatch[1].trim();

    return extractFirstImageFromHtml(block);
}

function isTrackerUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return lower.includes('pixel') || lower.includes('tracking') || lower.includes('spacer')
        || lower.includes('1x1') || lower.includes('blank.gif') || lower.startsWith('data:');
}

function extractFirstImageFromHtml(block: string): string | undefined {
    const imgPatterns = [
        /<img[^>]+src="([^"]+)"/i,
        /<img[^>]+data-src="([^"]+)"/i,
        /<img[^>]+data-lazy-src="([^"]+)"/i,
        /<img[^>]+data-original="([^"]+)"/i,
    ];

    for (const pattern of imgPatterns) {
        const imgMatch = block.match(pattern);
        if (imgMatch) {
            const src = imgMatch[1].trim();
            if (/\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(src) || src.startsWith('http')) {
                if (!isTrackerUrl(src)) return src;
            }
        }
    }
    return undefined;
}

function stripHtml(html: string): string {
    if (!html) return '';
    let t = String(html);
    t = t.replace(/<(script|style|object|iframe|noscript|svg)[\s\S]*?<\/\1>/gi, ' ');
    t = t.replace(/<[^>]+>/g, ' ');
    try {
        t = cheerio.load(`<body>${t}</body>`)('body').text();
    } catch {
        // regex-only fallback
    }
    return t
        .replace(/\bAudio abspielen\b/gi, '')
        .replace(/\bAnhören\b/gi, '')
        .replace(/\b\d{1,2}:\d{2}\s*Minuten?\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function decodeEntities(text: string): string {
    return text
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}
