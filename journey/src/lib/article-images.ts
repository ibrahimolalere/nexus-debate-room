/**
 * Article image helpers — normalize, upgrade thumbnails, reject junk/logos.
 * Used by crawler, corpus listings, feeds, hub pitches, story covers.
 */

const JUNK_RE =
    /(?:logo|favicon|apple-touch|apple-logo|sprite|pixel|tracking|spacer|1x1|blank\.gif|avatar|badge|icon[_-]?|social[_-]?share|placeholder|default[_-]?image|gravatar|emoji|btn[_-]|button)/i;

const TINY_DIM_RE = /(?:[_/~-]|^)(?:\d{1,2}x\d{1,2}|\d{2,3}x\d{2,3})(?:[_./?]|$)/i;

/** Prefer mid-large widths; avoid broken ultra-tiny descriptors. */
export function pickBestFromSrcset(srcset: string): string {
    const entries = srcset
        .split(',')
        .map((entry) => {
            const parts = entry.trim().split(/\s+/);
            const url = (parts[0] || '').trim();
            let width = 0;
            const dens = parts[1] || '';
            const wMatch = dens.match(/(\d+)w/i);
            const dMatch = dens.match(/([\d.]+)x/i);
            if (wMatch) width = parseInt(wMatch[1], 10);
            else if (dMatch) width = Math.round(parseFloat(dMatch[1]) * 800);
            return { url, width };
        })
        .filter((e) => e.url && !e.url.startsWith('data:') && !e.url.includes(')&'));

    if (!entries.length) return '';

    // Prefer ~900–2000px (sharp on mobile/desktop without odd CDN edge cases)
    const scored = entries.map((e) => {
        let score = e.width || 400;
        if (e.width > 0 && e.width < 280) score -= 800;
        if (e.width >= 900 && e.width <= 2200) score += 400;
        if (e.width > 2800) score -= 100; // sometimes broken "4000w" placeholders
        return { ...e, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].url;
}

export function resolveImageUrl(src: string, baseUrl = ''): string {
    const raw = (src || '').trim().replace(/&amp;/g, '&');
    if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return '';
    try {
        if (raw.startsWith('//')) return `https:${raw}`;
        if (/^https?:\/\//i.test(raw)) return raw;
        if (baseUrl) return new URL(raw, baseUrl).href;
    } catch {
        return '';
    }
    return '';
}

export function isJunkImageUrl(url: string): boolean {
    if (!url || !/^https?:\/\//i.test(url)) return true;
    if (url.includes(')&') || url.includes('(') && url.includes(')&hash')) return true;
    if (JUNK_RE.test(url)) return true;
    // very small explicit dims often logos
    if (/[/~_-](?:16|24|32|48|64|96|120|128|150|180|200)x(?:16|24|32|48|64|96|120|128|150|180|200)(?:[./?]|$)/i.test(url)) {
        return true;
    }
    return false;
}

/**
 * Upgrade common thumbnail URL patterns used by DE/EU news CDNs.
 * Goal: sharper covers on 9:16 / 16:9 tiles.
 */
export function upgradeImageUrl(url: string): string {
    if (!url) return '';
    let u = url.trim();

    // WordPress / generic size suffix: image-300x200.jpg → image.jpg
    u = u.replace(/-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp|gif))(?:\?.*)?$/i, '$1');

    // Euronews-style: /320x180_cmsv2_ → /1920x1080_cmsv2_
    u = u.replace(/\/(\d{2,4})x(\d{2,4})_/g, (_m, w, h) => {
        const ww = parseInt(w, 10);
        const hh = parseInt(h, 10);
        if (ww < 900 || hh < 500) return '/1920x1080_';
        return `/${w}x${h}_`;
    });

    // ZDF / ARD style: ~314x314 → ~1920x1080
    u = u.replace(/~(\d{2,4})x(\d{2,4})/g, (_m, w, h) => {
        const ww = parseInt(w, 10);
        if (ww < 900) return '~1920x1080';
        return `~${w}x${h}`;
    });

    // Query params width/w/height
    u = u.replace(/([?&])(w|width|h|height|maxwidth|maxheight)=\d+/gi, (m, sep, key) => {
        const k = key.toLowerCase();
        if (k === 'w' || k === 'width' || k === 'maxwidth') return `${sep}${key}=1600`;
        if (k === 'h' || k === 'height' || k === 'maxheight') return `${sep}${key}=1200`;
        return m;
    });

    // Focus / Autodelivery often use size tokens in path — bump common small ones
    u = u.replace(/\/(\d{2,3})x(\d{2,3})\//g, (m, w, h) => {
        if (parseInt(w, 10) < 600) return '/1600x900/';
        return m;
    });

    // Nordbayern / similar contentid thumbs sometimes have width= in query already handled

    // Remove format=thumb / resize=small style
    u = u.replace(/([?&])(format|resize|size)=(thumb|small|preview|teaser)/gi, '$1$2=large');

    return u;
}

/** Full pipeline: resolve → upgrade → junk-filter */
export function normalizeArticleImage(src?: string, baseUrl = ''): string | undefined {
    if (!src) return undefined;
    let url = resolveImageUrl(src, baseUrl);
    if (!url) return undefined;
    url = upgradeImageUrl(url);
    if (isJunkImageUrl(url)) return undefined;
    // Prefer https
    if (url.startsWith('http://')) url = 'https://' + url.slice(7);
    return url;
}

/** Score image URL quality for ranking (higher = better for covers). */
export function imageQualityScore(url?: string): number {
    if (!url) return 0;
    if (isJunkImageUrl(url)) return -100;
    let s = 10;
    // larger declared dims better
    const dim = url.match(/(\d{3,4})x(\d{3,4})/);
    if (dim) {
        const w = parseInt(dim[1], 10);
        if (w >= 1200) s += 20;
        else if (w >= 800) s += 12;
        else if (w >= 400) s += 4;
        else s -= 15;
    }
    if (/1920|1600|1280|1200|1080/i.test(url)) s += 8;
    if (/320x180|150x|thumb|small|teaser|preview/i.test(url)) s -= 12;
    if (/\.(jpe?g|webp)(\?|$)/i.test(url)) s += 3;
    if (/\.svg(\?|$)/i.test(url)) s -= 20;
    return s;
}

/**
 * Extract image candidates from an <img>-like attribute bag + optional srcset.
 */
export function imageFromImgAttrs(
    attrs: {
        src?: string;
        'data-src'?: string;
        'data-lazy-src'?: string;
        'data-original'?: string;
        'data-srcset'?: string;
        srcset?: string;
        'data-retina'?: string;
    },
    baseUrl = ''
): string | undefined {
    const srcset = attrs.srcset || attrs['data-srcset'];
    if (srcset) {
        const best = pickBestFromSrcset(srcset);
        const n = normalizeArticleImage(best, baseUrl);
        if (n) return n;
    }
    for (const key of ['data-src', 'data-lazy-src', 'data-original', 'data-retina', 'src'] as const) {
        const n = normalizeArticleImage(attrs[key], baseUrl);
        if (n) return n;
    }
    return undefined;
}

/** Prefer article with best usable cover image among matches. */
export function pickBestArticleImage(
    articles: Array<{ imageUrl?: string; title?: string }>
): { imageUrl?: string; imageTitle?: string } {
    let best: { imageUrl: string; imageTitle: string; score: number } | null = null;
    for (const a of articles) {
        const url = normalizeArticleImage(a.imageUrl);
        if (!url) continue;
        const score = imageQualityScore(url);
        if (!best || score > best.score) {
            best = {
                imageUrl: url,
                imageTitle: (a.title || '').substring(0, 140),
                score,
            };
        }
    }
    if (!best || best.score < 0) return {};
    return { imageUrl: best.imageUrl, imageTitle: best.imageTitle };
}
