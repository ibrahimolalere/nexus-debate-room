/**
 * Bubble images for the hub start page.
 *
 * Policy:
 * 1. Images are FIXED per tag id — never change on "Neu mischen" for the same topic.
 * 2. Primary: stable thematic stock (Unsplash) — always works, no regen.
 * 3. Optional AI (FLUX): only if already cached for that tag id.
 *    New AI generation only when BUBBLE_AI_IMAGES=1 and cache miss (one-time).
 *
 * Why not always AI via /api/nexus/bubble-img?
 * Those files live on local disk/tmp and 404 after deploy → bubbles show title only.
 */

import { promises as fs } from 'fs';
import path from 'path';
import { getNexusCacheDir } from '@/lib/nexus-cache-dir';
import { resolveOpenRouterImageModel } from '@/lib/openrouter-constants';
import { openrouterImage } from '@/lib/openrouter-reel';
import { resolveBubbleImage } from '@/lib/topic-images';
import type { BubbleResult } from '@/lib/dynamic-bubbles';

const IMAGE_DIR = () => path.join(getNexusCacheDir(), 'bubble-images');
const CACHE_VERSION = 'v2';

/** Symbolische Bild-Prompts pro Tag — klar, ikonisch, für runde Bubbles */
const SYMBOLIC_PROMPTS: Record<string, string> = {
    'wohnen-mieten':
        'symbolic still life for a news app: house keys on a rental contract and a small apartment door, housing shortage concept, soft sky-blue and violet glass aesthetic, centered object, clean gradient background, no text, no logos, photorealistic',
    'geld-finanzen':
        'symbolic still life: open wallet with euro notes and coins, young adult finances concept, soft blue-violet lighting, centered, clean gradient background, no text, no logos, photorealistic',
    'mental-health':
        'symbolic still life: calm hands holding a glowing soft orb of light, mental health and self-care concept, gentle pastel blue and lavender, centered, clean gradient background, no text, no logos, photorealistic',
    'uni-campus':
        'symbolic still life: open notebook, pen and university backpack on a desk, student campus life, soft daylight, centered, clean gradient background, no text, no logos, photorealistic',
    'liebe-beziehung':
        'symbolic still life: two interlocking rings and a small heart-shaped locket, love and relationships, warm soft light, centered, clean gradient background, no text, no logos, photorealistic',
    'food-trends':
        'symbolic still life: colorful healthy bowl with fresh ingredients and chopsticks, food trends for young people, bright soft light, centered, clean gradient background, no text, no logos, photorealistic',
    'reisen-urlaub':
        'symbolic still life for budget travel: open vintage suitcase with a backpack, passport and a simple wallet with few coins, low-budget trip concept, soft travel blue and sand tones, centered product-style photo, clean gradient background, no text, no logos, photorealistic',
    'welt-alltag':
        'symbolic still life: small globe next to a smartphone showing news, world events in everyday life, soft blue lighting, centered, clean gradient background, no text, no logos, photorealistic',
    mobilitaet:
        'symbolic still life: modern tram ticket, bicycle helmet and keys to a shared e-scooter, urban mobility concept, soft city blue, centered, clean gradient background, no text, no logos, photorealistic',
    'sport-fitness':
        'symbolic still life: running shoes, water bottle and fitness tracker, sport and fitness, energetic light, centered, clean gradient background, no text, no logos, photorealistic',
    'konzerte-festivals':
        'symbolic still life: concert ticket stub and glowing stage wristband, live music festival mood, purple and cyan lights, centered, clean gradient background, no text, no logos, photorealistic',
    gaming:
        'symbolic still life: game controller and headset on a dark desk with neon edge light, gaming esports, centered, clean gradient background, no text, no logos, photorealistic',
    'fashion-mode':
        'symbolic still life: stylish sneakers and sunglasses on a fabric swatch, youth fashion, soft studio light, centered, clean gradient background, no text, no logos, photorealistic',
    'creator-social':
        'symbolic still life: smartphone on a mini tripod with a ring light, content creator setup, soft pink-violet light, centered, clean gradient background, no text, no logos, photorealistic',
    'viral-trends':
        'symbolic still life: smartphone with colorful abstract social feed glow, viral trends concept, playful neon, centered, clean gradient background, no text, no logos, photorealistic',
    'streaming-serien':
        'symbolic still life: remote control and popcorn bowl in front of a soft TV glow, streaming series night, cozy violet light, centered, clean gradient background, no text, no logos, photorealistic',
    'good-news':
        'symbolic still life: sunflower and a small bright paper plane, hopeful good news, warm golden light, centered, clean gradient background, no text, no logos, photorealistic',
    'skandale-aufreger':
        'symbolic still life: crumpled newspaper and a magnifying glass, media scandal concept, dramatic soft light, centered, clean gradient background, no text, no logos, photorealistic',
    'fyp-viral':
        'symbolic still life: phone with abstract meme stickers and confetti, FYP viral culture, playful colors, centered, clean gradient background, no text, no logos, photorealistic',
    'klima-engagement':
        'symbolic still life: green seedling in a glass jar and a recycled tote bag, climate engagement, fresh natural light, centered, clean gradient background, no text, no logos, photorealistic',
    'ki-tools':
        'symbolic still life: glowing neural network orb hovering above a laptop keyboard, AI tools concept, cyan and violet tech light, centered, clean gradient background, no text, no logos, photorealistic',
    'politik-junge':
        'symbolic still life: ballot paper, pen and a small EU flag pin, youth politics, civic soft light, centered, clean gradient background, no text, no logos, photorealistic',
    'gesellschaft-debatte':
        'symbolic still life: two microphones facing each other on a round table, public debate concept, soft studio light, centered, clean gradient background, no text, no logos, photorealistic',
    'side-hustle':
        'symbolic still life: laptop, coffee cup and a small stack of coins, side hustle startup grind, warm desk light, centered, clean gradient background, no text, no logos, photorealistic',
    'karriere-einstieg':
        'symbolic still life: neat resume folder, pen and house plant on a desk, first job career entry, clean professional light, centered, clean gradient background, no text, no logos, photorealistic',
    'wellness-selfcare':
        'symbolic still life: candle, herbal tea cup and folded towel, wellness self-care, soft spa light, centered, clean gradient background, no text, no logos, photorealistic',
};

const LABEL_PROMPT_HINTS: Array<[RegExp, string]> = [
    [/low.?budget|günstig|sparen.*reise|reise.*sparen|backpack/i,
        'budget travel: open suitcase, backpack and a wallet with little money'],
    [/wohn|miete|wg/i, 'house keys and rental contract'],
    [/geld|finanz|gehalt|inflation/i, 'open wallet with euro coins'],
    [/ki|chatgpt|tool|tech/i, 'glowing AI orb above a laptop'],
    [/konzert|festival|musik/i, 'concert ticket and festival wristband'],
    [/sport|fitness/i, 'running shoes and water bottle'],
    [/uni|campus|studium/i, 'notebook and student backpack'],
    [/liebe|beziehung|dating/i, 'two rings and a heart locket'],
    [/klima|umwelt/i, 'green seedling in glass jar'],
    [/stream|serie|netflix/i, 'remote control and popcorn'],
    [/mobilität|öpnv|bahn|bus/i, 'transit ticket and bicycle helmet'],
];

export function buildBubbleImagePrompt(id: string, label: string, reason = ''): string {
    const base =
        SYMBOLIC_PROMPTS[id] ||
        (() => {
            const hay = `${label} ${reason}`;
            for (const [re, hint] of LABEL_PROMPT_HINTS) {
                if (re.test(hay)) {
                    return `symbolic still life for a news app bubble about "${label}": ${hint}, soft blue-violet glass aesthetic, centered object, clean gradient background, no text, no logos, photorealistic`;
                }
            }
            return `symbolic still life icon for a youth news topic "${label}": one clear central object that represents the theme, soft blue-violet glass aesthetic, centered, clean gradient background, no text, no logos, photorealistic`;
        })();

    return `${base}. Square composition, subject fills center for a circular crop, high detail, no watermark.`;
}

interface CachedBubbleImage {
    v: string;
    id: string;
    label: string;
    prompt: string;
    dataUrl: string;
    createdAt: string;
}

function cachePath(id: string): string {
    const safe = id.replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
    return path.join(IMAGE_DIR(), `${CACHE_VERSION}-${safe}.json`);
}

/** Fixed symbolic stock URL — stable for the same tag id forever. */
export function fixedBubbleImageUrl(id: string, label: string, reason = ''): string {
    return resolveBubbleImage({
        id,
        label,
        reason,
        seed: id,
    });
}

async function readCachedDataUrl(id: string): Promise<string | null> {
    try {
        const raw = await fs.readFile(cachePath(id), 'utf-8');
        const parsed = JSON.parse(raw) as CachedBubbleImage;
        if (parsed.v !== CACHE_VERSION || !parsed.dataUrl || parsed.id !== id) return null;
        return parsed.dataUrl;
    } catch {
        return null;
    }
}

async function writeCached(entry: CachedBubbleImage): Promise<void> {
    await fs.mkdir(IMAGE_DIR(), { recursive: true });
    await fs.writeFile(cachePath(entry.id), JSON.stringify(entry), 'utf-8');
}

function aiImagesEnabled(): boolean {
    const v = (process.env.BUBBLE_AI_IMAGES || '').trim().toLowerCase();
    return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

/**
 * Resolve permanent image for a bubble.
 * - Prefer existing AI cache (served as https stock if API file missing on other hosts)
 * - Default: fixed thematic stock (always works)
 * - Optional one-time AI gen when BUBBLE_AI_IMAGES=1
 */
export async function resolvePermanentBubbleImage(opts: {
    id: string;
    label: string;
    reason?: string;
    usedUrls?: Set<string>;
}): Promise<string> {
    const fixed = fixedBubbleImageUrl(opts.id, opts.label, opts.reason || '');

    // Use cached AI only if we can serve it as a real data/http URL that the client can load.
    // We embed nothing huge in the bubbles JSON — return fixed stock for reliability.
    // AI cache is kept for the bubble-img API when browsing locally with cache present.
    const cached = await readCachedDataUrl(opts.id);
    if (cached?.startsWith('http')) {
        opts.usedUrls?.add(cached);
        return cached;
    }
    // If AI cache exists as data URL, prefer fixed public Unsplash so deploy/other machines work.
    // Locally the optional bubble-img route still serves AI if someone hits it directly.

    if (aiImagesEnabled() && !cached) {
        // One-time generation in background path — await here only when explicitly enabled
        try {
            if (process.env.OPENROUTER_API_KEY) {
                const prompt = buildBubbleImagePrompt(opts.id, opts.label, opts.reason || '');
                const dataUrl = await openrouterImage(prompt, resolveOpenRouterImageModel());
                if (dataUrl && (dataUrl.startsWith('data:image') || dataUrl.startsWith('http'))) {
                    await writeCached({
                        v: CACHE_VERSION,
                        id: opts.id,
                        label: opts.label,
                        prompt,
                        dataUrl,
                        createdAt: new Date().toISOString(),
                    }).catch(() => undefined);
                    // Still return fixed stock for the API payload so clients never depend on local files
                }
            }
        } catch (err) {
            console.warn(`[bubble-ai-images] optional AI gen failed for ${opts.id}:`, err);
        }
    }

    opts.usedUrls?.add(fixed);
    return fixed;
}

/** Enrich bubbles with permanent thematic images (fixed per tag, no regen). */
export async function enrichBubblesWithAiImages(
    bubbles: BubbleResult[]
): Promise<BubbleResult[]> {
    const usedUrls = new Set<string>();
    const results = await Promise.all(
        bubbles.map(async (b) => {
            const imageUrl = await resolvePermanentBubbleImage({
                id: b.id,
                label: b.label,
                reason: b.reason,
                usedUrls,
            });
            return { ...b, imageUrl };
        })
    );
    return results;
}

/** @deprecated name kept for callers — resolves permanent image */
export async function getOrCreateBubbleAiImage(opts: {
    id: string;
    label: string;
    reason?: string;
    usedUrls?: Set<string>;
}): Promise<string> {
    return resolvePermanentBubbleImage(opts);
}
