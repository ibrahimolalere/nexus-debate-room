import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import { getSourceByUrl } from '@/config/news-sources';
import {
    discoverAllArticles,
    DiscoveredArticle,
} from '@/services/article-discovery';

const FETCH_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

export interface ScrapedArticle {
    title: string;
    teaser: string;
    imageUrl: string;
    sourceUrl: string;
    source?: string;
    sourceName?: string;
    category?: string;
    authorName?: string;
    authorImageUrl?: string;
    publishedAt?: string;
}

export interface FullArticle extends ScrapedArticle {
    fullContent: string;
}

/** Discover articles from all configured news sources. */
export async function scrapeHomepage(sourceIds?: string[]): Promise<ScrapedArticle[]> {
    const discovered = await discoverAllArticles(sourceIds);
    return discovered.map(toScrapedArticle);
}

/** primary (default): Agent-Reach Reader bevorzugen. */
function agentReachMode(): 'smart' | 'prefer' | 'primary' | 'fallback' {
    const raw = (process.env.AGENT_REACH_MODE || 'primary').trim().toLowerCase();
    if (raw === 'smart' || raw === 'prefer' || raw === 'primary' || raw === 'fallback') return raw;
    return 'primary';
}

/** Cookie-/Bot-/Paywall-Seiten, die als „Artikel“ durchrutschen würden. */
function looksBlockedOrJunk(text: string, html?: string | null): boolean {
    const sample = `${text || ''}\n${html || ''}`.toLowerCase();
    if (!sample.trim()) return true;
    return (
        /just a moment|attention required|access denied|permission denied/.test(sample) ||
        /cloudflare|cf-browser-verification|captcha|hcaptcha|recaptcha/.test(sample) ||
        /enable (?:javascript|cookies)|bitte (?:javascript|cookies) aktivieren/.test(sample) ||
        /are you a robot|verify you are human|bot detection/.test(sample) ||
        /subscribe to (?:continue|read)|paywall|premium content|jetzt abonnieren/.test(sample) ||
        /datenschutz.*einwilligung|consent.*cookie|cookie[- ]?(?:banner|einstellungen)/.test(sample)
    );
}

async function readViaAgentReach(url: string) {
    const { readAnyUrl } = await import('@/services/agent-reach');
    return readAnyUrl(url);
}

export async function scrapeFullArticle(url: string): Promise<FullArticle | null> {
    const mode = agentReachMode();
    try {
        const source = getSourceByUrl(url);
        // Parallel nur bei prefer/primary — smart/fallback erst HTML (spart Jina-Latenz)
        const wantReachEarly = mode === 'prefer' || mode === 'primary';

        const [html, reachEarly] = await Promise.all([
            fetchHtml(url),
            wantReachEarly
                ? readViaAgentReach(url).catch((err) => {
                      console.warn('[scrapeFullArticle] agent-reach parallel failed:', err);
                      return null;
                  })
                : Promise.resolve(null),
        ]);

        let title = '';
        let authorName: string | undefined;
        let authorImageUrl: string | undefined;
        let publishedAt: string | undefined;
        let category = extractCategoryFromUrl(url);
        let imageUrl = '';
        let teaser = '';
        let fullContent = '';

        if (html) {
            title = extractTitle(html);
            authorName = extractAuthor(html, source?.defaultAuthor);
            authorImageUrl = extractAuthorImage(html, url) || undefined;
            publishedAt = extractPublishedDate(html);
            imageUrl = extractMainImage(html, url);
            teaser = extractTeaser(html);
            fullContent = cleanJunkContent(extractBodyFromHtml(html, source?.bodySelectors));
        }

        const htmlBlocked = looksBlockedOrJunk(fullContent, html);
        if (htmlBlocked) fullContent = '';

        let reach = reachEarly;
        const needReach =
            mode === 'fallback'
                ? fullContent.length < 200
                : mode === 'smart'
                  ? !fullContent || fullContent.length < 400 || htmlBlocked
                  : !fullContent ||
                    fullContent.length < 400 ||
                    htmlBlocked ||
                    (!reach && mode === 'prefer');
        if ((!reach || (reach.content?.length || 0) < 200) && needReach) {
            try {
                reach = await readViaAgentReach(url);
            } catch (err) {
                console.warn('[scrapeFullArticle] agent-reach fallback failed:', err);
            }
        }

        if (reach?.content && reach.content.length >= 200) {
            const reachContent = cleanJunkContent(reach.content);
            const reachOk = reachContent.length >= 200 && !looksBlockedOrJunk(reachContent);
            if (reachOk) {
                const preferReach =
                    mode === 'primary' ||
                    !fullContent ||
                    htmlBlocked ||
                    fullContent.length < 400 ||
                    reachContent.length > fullContent.length * 1.15;
                if (preferReach) {
                    fullContent = reachContent;
                    if (!title || title.length < 8) title = reach.title;
                    if (!teaser) teaser = fullContent.slice(0, 220);
                    console.log(
                        `[scrapeFullArticle] agent-reach (${reach.backend}, mode=${mode}) → ${fullContent.length} chars · ${url.substring(0, 80)}`
                    );
                }
            }
        }

        if (fullContent.length < 200) {
            console.log(
                `Content too short (${fullContent.length} chars) for ${title || url} (${url})`
            );
            return null;
        }

        return {
            title: title || source?.name || 'Artikel',
            teaser,
            imageUrl,
            sourceUrl: url,
            source: source?.id,
            sourceName: source?.name,
            category,
            fullContent,
            authorName,
            authorImageUrl,
            publishedAt,
        };
    } catch (error) {
        console.error('Full article scrape error:', error);
        try {
            const remote = await readViaAgentReach(url);
            if (remote?.content && remote.content.length >= 200) {
                const source = getSourceByUrl(url);
                return {
                    title: remote.title,
                    teaser: remote.content.slice(0, 220),
                    imageUrl: '',
                    sourceUrl: url,
                    source: source?.id,
                    sourceName: source?.name,
                    category: extractCategoryFromUrl(url),
                    fullContent: cleanJunkContent(remote.content),
                };
            }
        } catch {
            // ignore
        }
        return null;
    }
}

function toScrapedArticle(article: DiscoveredArticle): ScrapedArticle {
    return {
        title: article.title,
        teaser: article.teaser,
        imageUrl: article.imageUrl,
        sourceUrl: article.sourceUrl,
        source: article.source,
        sourceName: article.sourceName,
        category: article.category,
        publishedAt: article.publishedAt,
    };
}

function extractBodyFromHtml(html: string, selectors?: string[]): string {
    const $ = cheerio.load(html);
    $('script, style, nav, footer, header, aside, .ad-container, .ob-widget, .social-sharing, .meta-data, .related-articles, .comments, .cookie-banner').remove();

    const bodySelectors = selectors?.length
        ? selectors
        : ['[itemprop="articleBody"]', '.article-body', '.id-Article-body', '.story-text', 'article', 'main'];

    let bestContent = '';

    for (const selector of bodySelectors) {
        const matches = $(selector);
        if (!matches.length) continue;

        const textParts: string[] = [];
        matches.each((_, container) => {
            collectTextParts($, $(container), textParts);
        });

        const content = textParts.length > 0
            ? textParts.join('\n\n')
            : matches.first().text().trim();

        if (content.length > bestContent.length) {
            bestContent = content;
        }
    }

    return bestContent;
}

function collectTextParts(
    $: cheerio.CheerioAPI,
    container: cheerio.Cheerio<AnyNode>,
    textParts: string[]
): void {
    container.find('p, h2, h3').each((_, el) => {
        const $el = $(el);
        const text = $el.text().trim();
        if (!text) return;

        const tagName = el.tagName?.toLowerCase() || (el as AnyNode as { name?: string }).name?.toLowerCase();
        if (tagName === 'h2') textParts.push(`## ${text}`);
        else if (tagName === 'h3') textParts.push(`### ${text}`);
        else textParts.push(text);
    });
}

function extractTitle(html: string): string {
    const ogMatch = html.match(/<meta[^>]*property="og:title"[^>]*content="([^"]+)"/i);
    if (ogMatch) return decodeEntities(ogMatch[1]);

    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1Match) return h1Match[1].replace(/<[^>]*>/g, '').trim();

    return '';
}

function extractAuthor(html: string, fallback = 'Redaktion'): string {
    const metaMatch = html.match(/<meta[^>]*name="author"[^>]*content="([^"]+)"/i);
    if (metaMatch) return metaMatch[1].trim();

    const $ = cheerio.load(html);
    const authorElement = $('.author-name, .article-author, [rel="author"], .byline a').first();
    if (authorElement.length) return authorElement.text().trim() || fallback;

    return fallback;
}

function extractAuthorImage(html: string, baseUrl: string): string | null {
    const $ = cheerio.load(html);
    const authorImg = $('.author-image img, .article-author img, .byline img, [rel="author"] img').first();
    if (!authorImg.length) return null;

    let src = authorImg.attr('src') || '';
    if (src.startsWith('/')) {
        try {
            src = new URL(src, baseUrl).href;
        } catch {
            return null;
        }
    }
    return src || null;
}

function extractPublishedDate(html: string): string {
    const metaMatch = html.match(/<meta[^>]*property="article:published_time"[^>]*content="([^"]+)"/i);
    if (metaMatch) return metaMatch[1];

    const modifiedMatch = html.match(/<meta[^>]*property="article:modified_time"[^>]*content="([^"]+)"/i);
    if (modifiedMatch) return modifiedMatch[1];

    return new Date().toISOString();
}

function extractMainImage(html: string, baseUrl = ''): string {
    const ogMatch = html.match(/<meta[^>]*property="og:image"[^>]*content="([^"]+)"/i)
        || html.match(/<meta[^>]*content="([^"]+)"[^>]*property="og:image"/i);
    const ogSecureMatch = html.match(/<meta[^>]*property="og:image:secure_url"[^>]*content="([^"]+)"/i)
        || html.match(/<meta[^>]*content="([^"]+)"[^>]*property="og:image:secure_url"/i);
    if (ogMatch) return resolveUrl(ogMatch[1], baseUrl);
    if (ogSecureMatch) return resolveUrl(ogSecureMatch[1], baseUrl);

    const twitterMatch = html.match(/<meta[^>]*name="twitter:image"[^>]*content="([^"]+)"/i)
        || html.match(/<meta[^>]*content="([^"]+)"[^>]*name="twitter:image"/i)
        || html.match(/<meta[^>]*name="twitter:image:src"[^>]*content="([^"]+)"/i)
        || html.match(/<meta[^>]*content="([^"]+)"[^>]*name="twitter:image:src"/i);
    if (twitterMatch) return resolveUrl(twitterMatch[1], baseUrl);

    const imageSrcMatch = html.match(/<link[^>]*rel="image_src"[^>]*href="([^"]+)"/i)
        || html.match(/<link[^>]*href="([^"]+)"[^>]*rel="image_src"/i);
    if (imageSrcMatch) return resolveUrl(imageSrcMatch[1], baseUrl);

    try {
        const articleImageMatch = html.match(/"@type"\s*:\s*"Article"[\s\S]*?"image"\s*:\s*"([^"]+)"/i)
            || html.match(/"@type"\s*:\s*"NewsArticle"[\s\S]*?"image"\s*:\s*"([^"]+)"/i)
            || html.match(/"@type"\s*:\s*"Article"[\s\S]*?"image"\s*:\s*{[^}]*"url"\s*:\s*"([^"]+)"/i);
        if (articleImageMatch) return resolveUrl(articleImageMatch[1], baseUrl);
    } catch {
        // ignore
    }

    try {
        const imageMatch = html.match(/"@type"\s*:\s*"ImageObject"[\s\S]*?"url"\s*:\s*"([^"]+)"/i)
            || html.match(/"@type"\s*:\s*"ImageObject"[\s\S]*?"contentUrl"\s*:\s*"([^"]+)"/i);
        if (imageMatch) return resolveUrl(imageMatch[1], baseUrl);
    } catch {
        // ignore
    }

    const $ = cheerio.load(html);

    const figureImg = $('[itemprop="articleBody"] figure img, article figure img, .article-body img, .id-Article-body img, [class*="article"] figure img').first();
    if (figureImg.length) {
        const src = figureImg.attr('src')
            || figureImg.attr('data-src')
            || figureImg.attr('data-lazy-src')
            || figureImg.attr('data-original')
            || figureImg.attr('data-srcset');
        if (src && !src.startsWith('data:')) {
            return resolveUrl(src, baseUrl);
        }
        const srcset = figureImg.attr('srcset') || figureImg.attr('data-srcset');
        if (srcset) {
            const bestSrc = pickBestFromSrcset(srcset);
            if (bestSrc) return resolveUrl(bestSrc, baseUrl);
        }
    }

    const pictureSource = $('article picture source[type^="image"]').first();
    if (pictureSource.length) {
        const pSrcset = pictureSource.attr('srcset');
        if (pSrcset) {
            const bestSrc = pickBestFromSrcset(pSrcset);
            if (bestSrc) return resolveUrl(bestSrc, baseUrl);
        }
    }

    const noscriptImg = $('noscript img').first();
    if (noscriptImg.length) {
        const src = noscriptImg.attr('src');
        if (src && !src.startsWith('data:')) return resolveUrl(src, baseUrl);
    }

    const firstH1 = $('h1').first();
    if (firstH1.length) {
        const candidate = firstH1
            .nextAll()
            .find('img')
            .add(firstH1.siblings().find('img'))
            .filter((_, el) => {
                const width = $(el).attr('width');
                const height = $(el).attr('height');
                if (width) {
                    const w = parseInt(width, 10);
                    if (!isNaN(w) && w < 120) return false;
                }
                if (height) {
                    const h = parseInt(height, 10);
                    if (!isNaN(h) && h < 120) return false;
                }
                const src = $(el).attr('src') || '';
                if (src.startsWith('data:') || src.includes('tracking') || src.includes('pixel') || src.includes('spacer')) return false;
                return true;
            })
            .first();
        if (candidate.length) {
            const src = candidate.attr('src')
                || candidate.attr('data-src')
                || candidate.attr('data-lazy-src')
                || candidate.attr('data-original');
            if (src && !src.startsWith('data:')) return resolveUrl(src, baseUrl);
            const srcset = candidate.attr('srcset') || candidate.attr('data-srcset');
            if (srcset) {
                const bestSrc = pickBestFromSrcset(srcset);
                if (bestSrc) return resolveUrl(bestSrc, baseUrl);
            }
        }
    }

    const heroImg = $('.hero img, .article-hero img, .lead-image img, [class*="hero"] img').first();
    if (heroImg.length) {
        const src = heroImg.attr('src') || heroImg.attr('data-src');
        if (src && !src.startsWith('data:')) return resolveUrl(src, baseUrl);
    }

    return '';
}

function pickBestFromSrcset(srcset: string): string | null {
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
    if (entries.length === 0) return null;
    entries.sort((a, b) => b.width - a.width);
    return entries[0].url;
}

function resolveUrl(src: string, baseUrl: string): string {
    if (!src) return '';
    if (src.startsWith('http://') || src.startsWith('https://')) return src;
    if (src.startsWith('//')) return `https:${src}`;
    if (src.startsWith('/') && baseUrl) {
        try {
            return new URL(src, baseUrl).href;
        } catch {
            return src;
        }
    }
    if (baseUrl) {
        try {
            return new URL(src, baseUrl).href;
        } catch {
            return src;
        }
    }
    return src;
}

function extractTeaser(html: string): string {
    const ogMatch = html.match(/<meta[^>]*property="og:description"[^>]*content="([^"]+)"/i);
    if (ogMatch && ogMatch[1].trim()) return decodeEntities(ogMatch[1]).substring(0, 300);

    const descMatch = html.match(/<meta[^>]*name="description"[^>]*content="([^"]+)"/i);
    if (descMatch && descMatch[1].trim()) return decodeEntities(descMatch[1]).substring(0, 300);
    
    try {
        const $ = cheerio.load(html);
        const firstP = $('article p, main p, .article-body p').first().text().trim();
        if (firstP) return firstP.substring(0, 300);
    } catch {
        // ignore
    }

    return '';
}

function extractCategoryFromUrl(url: string): string {
    try {
        const path = new URL(url).pathname.toLowerCase();
        const segments = path.split('/').filter(Boolean);

        const map: Record<string, string> = {
            politik: 'Politik',
            wirtschaft: 'Wirtschaft',
            sport: 'Sport',
            kultur: 'Kultur',
            ratgeber: 'Ratgeber',
            deutschland: 'Deutschland',
            welt: 'Welt',
            inland: 'Inland',
            ausland: 'Ausland',
            finanzen: 'Finanzen',
            panorama: 'Panorama',
            digital: 'Digital',
            gesundheit: 'Gesundheit',
            news: 'News',
            magazine: 'Nachrichten',
        };

        for (const segment of segments) {
            if (map[segment]) return map[segment];
        }
    } catch {
        // ignore
    }
    return 'News';
}

function cleanJunkContent(content: string): string {
    return content
        .replace(/Kommentare\s*\(\d+\)[\s\S]*?$/is, '')
        .replace(/Keine Kommentare gefunden[\s\S]*?$/is, '')
        .replace(/Schreiben Sie einen Kommentar[\s\S]*?$/is, '')
        .replace(/Wie wir künstliche Intelligenz einsetzen[\s\S]*?$/is, '')
        .replace(/Hinweis zum Einsatz künstlicher Intelligenz[\s\S]*?$/is, '')
        .replace(/Dieser Artikel wurde mit Hilfe von KI erstellt[\s\S]*?$/is, '')
        .replace(/Mehr zum Thema[\s\S]*?$/is, '')
        .replace(/Lesen Sie auch[\s\S]*?$/is, '')
        .replace(/Folgen Sie uns[\s\S]*?$/is, '')
        .replace(/Bildergalerie[\s\S]*?$/is, '')
        .replace(/Vorschaubild:.*$/im, '')
        .replace(/Copyright:.*$/im, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function decodeEntities(text: string): string {
    return text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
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

export function generateSlug(title: string): string {
    return title
        .toLowerCase()
        .replace(/ä/g, 'ae')
        .replace(/ö/g, 'oe')
        .replace(/ü/g, 'ue')
        .replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 80);
}

export { discoverAllArticles, getDiscoveryStats } from '@/services/article-discovery';
