/**
 * Bubble / card images — FIXED symbolic photo per topic id.
 * One clear symbol object per theme (suitcase, wallet, keys, …), not generic news stock.
 */

/** One carefully chosen Unsplash id per dynamic tag / überthema. */
export const TAG_SYMBOL_PHOTO: Record<string, string> = {
    // ── Alltag ──
    'wohnen-mieten': 'photo-1582139329536-e7284fece509', // house keys
    'geld-finanzen': 'photo-1621504450181-5d356f61d307', // open wallet cash
    'mental-health': 'photo-1506126613408-eca07ce68773', // meditation calm
    'uni-campus': 'photo-1523050854058-8df90110c9f1', // graduation / campus
    'liebe-beziehung': 'photo-1518199266791-5375a83190b7', // hands heart love
    'food-trends': 'photo-1546069901-ba9599a7e63c', // colorful food bowl
    // ── Unterwegs ──
    'reisen-urlaub': 'photo-1565026057447-bc90a3dceb87', // open suitcase packing
    'welt-alltag': 'photo-1526778548025-fa2f459cd5c1', // globe / world
    mobilitaet: 'photo-1474487548417-781cb71495f3', // train / transit
    // ── Pop & Szene ──
    'sport-fitness': 'photo-1542291026-7eec264c27ff', // running shoes
    'konzerte-festivals': 'photo-1470229722913-7c0e2dbbafd3', // concert crowd stage
    gaming: 'photo-1542751371-adc38448a05e', // game controller
    'fashion-mode': 'photo-1483985988355-763728e1935b', // fashion shopping
    'creator-social': 'photo-1611162616475-46b635cb6868', // phone social
    'viral-trends': 'photo-1611162618071-b39a2ec055fb', // smartphone social
    'streaming-serien': 'photo-1522869635100-9f4c5e86aa37', // TV / streaming
    'good-news': 'photo-1492684223066-81342ee5ff30', // confetti celebration
    'skandale-aufreger': 'photo-1504711434969-e33886168f5c', // newspaper stack
    'fyp-viral': 'photo-1611162616305-c69b3fa7fbe0', // phone content
    // ── Gesellschaft & Debatte ──
    'klima-engagement': 'photo-1542601906990-b4d3fb778b09', // hands plant seedling
    'ki-tools': 'photo-1677442136019-21780ecad995', // AI abstract tech
    'politik-junge': 'photo-1541872703-74c5e44368f9', // ballot / democracy
    'gesellschaft-debatte': 'photo-1475721027785-f74eccf877e2', // microphones debate
    'side-hustle': 'photo-1499750310107-5fef28a66643', // laptop coffee work
    'karriere-einstieg': 'photo-1486312338219-ce68d2c6f44d', // laptop desk career
    'wellness-selfcare': 'photo-1540555700478-4be289fbecef', // spa wellness
    // ── Fixed überthemen (legacy) ──
    'politik-welt': 'photo-1529107386315-d1ae38e129c0',
    'klima-umwelt': 'photo-1542601906990-b4d3fb778b09',
    'innovation-tech': 'photo-1677442136019-21780ecad995',
    gesellschaft: 'photo-1529156069898-49953e39b3ac',
    'wirtschaft-finanzen': 'photo-1621504450181-5d356f61d307',
    'kultur-medien': 'photo-1470229722913-7c0e2dbbafd3',
    'wissenschaft-zukunft': 'photo-1451187580459-43490279c0fa',
    'popkultur-trends': 'photo-1611162618071-b39a2ec055fb',
    'sport-kultur': 'photo-1542291026-7eec264c27ff',
};

/** Keyword → symbol photo when no tag id match */
const KEYWORD_SYMBOLS: Array<[RegExp, string]> = [
    [/wohn|miete|wg|immobil|schlüssel/i, 'photo-1582139329536-e7284fece509'],
    [/geld|finanz|börse|wallet|sparen|gehalt|inflation/i, 'photo-1621504450181-5d356f61d307'],
    [/low.?budget|reise|urlaub|koffer|suitcase|backpack|trip/i, 'photo-1565026057447-bc90a3dceb87'],
    [/mental|burnout|therapie|meditation|stress/i, 'photo-1506126613408-eca07ce68773'],
    [/uni|studium|campus|semester|klausur/i, 'photo-1523050854058-8df90110c9f1'],
    [/liebe|beziehung|dating|herz|partner/i, 'photo-1518199266791-5375a83190b7'],
    [/food|essen|rezept|vegan|kochen/i, 'photo-1546069901-ba9599a7e63c'],
    [/öpnv|bahn|bus|zug|mobilität|verkehr|e-?auto/i, 'photo-1474487548417-781cb71495f3'],
    [/sport|fitness|gym|laufen|schuhe/i, 'photo-1542291026-7eec264c27ff'],
    [/konzert|festival|musik|bühne/i, 'photo-1470229722913-7c0e2dbbafd3'],
    [/gaming|esport|controller|playstation/i, 'photo-1542751371-adc38448a05e'],
    [/fashion|mode|outfit|kleidung/i, 'photo-1483985988355-763728e1935b'],
    [/creator|influencer|youtub|tiktok|social/i, 'photo-1611162616475-46b635cb6868'],
    [/stream|netflix|serie|tv/i, 'photo-1522869635100-9f4c5e86aa37'],
    [/klima|umwelt|pflanze|nachhaltig|co2/i, 'photo-1542601906990-b4d3fb778b09'],
    [/\bki\b|chatgpt|tech|software|digital|ai/i, 'photo-1677442136019-21780ecad995'],
    [/wahl|partei|politik|bundestag|demokratie/i, 'photo-1541872703-74c5e44368f9'],
    [/debatte|meinung|mikrofon|diskurs/i, 'photo-1475721027785-f74eccf877e2'],
    [/job|karriere|bewerbung|praktikum|laptop/i, 'photo-1486312338219-ce68d2c6f44d'],
    [/side.?hustle|startup|nebenjob/i, 'photo-1499750310107-5fef28a66643'],
    [/wellness|self.?care|spa|yoga/i, 'photo-1540555700478-4be289fbecef'],
    [/welt|globe|krieg|konflikt|ukraine|gaza/i, 'photo-1526778548025-fa2f459cd5c1'],
    [/skandal|zeitung|news|presse/i, 'photo-1504711434969-e33886168f5c'],
    [/viral|meme|fyp/i, 'photo-1611162618071-b39a2ec055fb'],
];

const DEFAULT_PHOTO = 'photo-1504711434969-e33886168f5c'; // newspaper — neutral news

function unsplashUrl(photoId: string, w = 1000): string {
    const id = photoId.startsWith('photo-') ? photoId : `photo-${photoId}`;
    return `https://images.unsplash.com/${id}?w=${w}&q=80&fit=crop&auto=format`;
}

export function resolveTopicPoolKey(id = '', label = '', extra = ''): string {
    if (TAG_SYMBOL_PHOTO[id]) return id;
    const hay = `${id} ${label} ${extra}`;
    for (const [re] of KEYWORD_SYMBOLS) {
        if (re.test(hay)) return 'keyword';
    }
    return 'default';
}

/** Resolve the single fixed symbol photo id for a topic. */
export function resolveSymbolPhotoId(id = '', label = '', extra = ''): string {
    if (id && TAG_SYMBOL_PHOTO[id]) return TAG_SYMBOL_PHOTO[id];
    const hay = `${id} ${label} ${extra}`;
    for (const [re, photo] of KEYWORD_SYMBOLS) {
        if (re.test(hay)) return photo;
    }
    return DEFAULT_PHOTO;
}

export function topicImageUrl(keyword: string, seed = ''): string {
    return unsplashUrl(resolveSymbolPhotoId('', keyword, seed));
}

/**
 * Fixed thematic image for a bubble — same tag id → always same symbol.
 * preferredUrl only accepted if stable https and not a broken local AI path.
 */
export function resolveBubbleImage(opts: {
    id?: string;
    label?: string;
    reason?: string;
    preferredUrl?: string;
    usedUrls?: Set<string>;
    seed?: string;
}): string {
    const preferred = (opts.preferredUrl || '').trim();
    if (
        preferred &&
        preferred.startsWith('https://') &&
        !preferred.includes('hero-bg') &&
        !preferred.includes('placeholder') &&
        !preferred.includes('/api/nexus/bubble-img') &&
        !opts.usedUrls?.has(preferred)
    ) {
        // Only keep preferred if it's already one of our symbol photos or clearly thematic stock
        if (preferred.includes('images.unsplash.com')) {
            return preferred;
        }
    }

    const photoId = resolveSymbolPhotoId(
        opts.id || '',
        opts.label || '',
        opts.reason || opts.seed || ''
    );
    const url = unsplashUrl(photoId);

    // Uniqueness: if this exact URL is taken, try keyword variants from same theme family
    if (opts.usedUrls?.has(url)) {
        const alts = Object.values(TAG_SYMBOL_PHOTO).filter((p) => p !== photoId);
        for (const alt of alts) {
            const u = unsplashUrl(alt);
            if (!opts.usedUrls.has(u)) return u;
        }
    }
    return url;
}

/**
 * Pick best article image only when title clearly matches keywords
 * (strict — avoids random news photos on hub bubbles).
 */
export function pickBestArticleImage(
    articles: Array<{ title?: string; teaser?: string; imageUrl?: string }>,
    keywords: string[] = [],
    label = ''
): string | undefined {
    const kws = keywords.map((k) => k.toLowerCase()).filter((k) => k.length > 2);
    const labelParts = label
        .toLowerCase()
        .split(/[\s&/,]+/)
        .filter((w) => w.length > 3);

    let best: { url: string; score: number } | null = null;
    for (const a of articles) {
        const url = (a.imageUrl || '').trim();
        if (!url || !/^https?:\/\//i.test(url)) continue;
        if (/logo|favicon|sprite|1x1|pixel|placeholder|avatar|badge/i.test(url)) continue;

        const hay = `${a.title || ''} ${a.teaser || ''}`.toLowerCase();
        let score = 0;
        for (const kw of kws) {
            if (hay.includes(kw)) score += 3;
        }
        for (const p of labelParts) {
            if (hay.includes(p)) score += 2;
        }
        // Require a real thematic hit — don't pick random article art
        if (score < 4) continue;
        if (!best || score > best.score) best = { url, score };
    }
    return best?.url;
}
