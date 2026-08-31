import { NextRequest, NextResponse } from 'next/server';
import { openrouterChat, openrouterVisionChat, type VisionContentPart } from '@/lib/openrouter-reel';
import { REEL_SYSTEM_PROMPT } from './prompt';
import { synthesizeSpeech } from '@/lib/tts';
import { durableRead, durableWrite } from '@/lib/durable-cache';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const MIN_CONTENT_CHARS = 120;

interface SlideData {
    type: 'intro' | 'fact' | 'quote' | 'stat' | 'conclusion';
    emoji: string;
    headline: string;
    body: string;
    accent: string;
    bigNumber?: string;
    sourceSentence?: string;
    /** English stock subject shared across the reel (e.g. "elephant") */
    visualSubject?: string;
    mediaType?: 'video' | 'image';
    videoSearchQuery: string;
    videoSearchFallback?: string[];
    voiceOverText: string;
    videoUrl?: string;
    imageUrl?: string;
    audioUrl?: string;
}

interface SourcingResult {
    mediaType: 'video' | 'image';
    videoUrl?: string;
    imageUrl?: string;
    score: number;
    relevance: number;
    matchRatio: number;
    query: string;
    source: 'pixabay' | 'pexels';
    /** Thumbnail for the single batched vision check */
    previewUrl?: string;
    /** Alternative still to swap in when vision rejects the pick */
    backup?: SourcingResult;
}

interface MediaCandidate {
    score: number;
    relevance: number;
    matchRatio: number;
    type: 'video' | 'image';
    url: string;
    source: 'pixabay' | 'pexels';
    previewUrl?: string;
}

const ABSTRACT_QUERY_WORDS = new Set([
    'politics', 'economy', 'inflation', 'reform', 'crisis', 'news', 'abstract',
    'business', 'success', 'freedom', 'conflict', 'government', 'law', 'democracy',
    'policy', 'growth', 'advantage', 'competition', 'subsidy', 'concept',
    'regulation', 'decision', 'agreement', 'statement', 'analysis',
    'germany', 'german', 'europe', 'european', 'official', 'important',
    'hearing', 'communication', 'anatomy', 'research', 'ability', 'abilities',
    'information', 'debate', 'risk', 'climate', 'science', 'study', 'theory',
    'process', 'habitat', 'scenery', 'landscape', 'nature',
]);

const STOP_WORDS = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'under',
    'a', 'an', 'of', 'to', 'in', 'on', 'at', 'by', 'or', 'as', 'is', 'are',
    'closeup', 'close', 'up', 'shot', 'view', 'slow', 'motion',
]);

/** German title → English stock subject hints */
const DE_VISUAL_HINTS: Record<string, string> = {
    elefant: 'elephant',
    elefanten: 'elephant',
    wal: 'whale',
    wale: 'whale',
    buckelwal: 'whale',
    mond: 'moon',
    vollmond: 'moon',
    sonne: 'sun',
    sonnenfinsternis: 'eclipse',
    planet: 'planet',
    wolf: 'wolf',
    wölfe: 'wolf',
    luchs: 'lynx',
    vogel: 'bird',
    vögel: 'bird',
    fledermaus: 'bat',
    fledermäuse: 'bat',
    rakete: 'rocket',
    impfstoff: 'vaccine',
    impfung: 'vaccine',
    vulkan: 'volcano',
    erde: 'earth',
    weltraum: 'space',
    teleskop: 'telescope',
    dinosaurier: 'dinosaur',
    mumie: 'mummy',
    pyramide: 'pyramid',
};

/** Stock platforms often tag synonyms — expand match surface. */
const SYNONYM_GROUPS: string[][] = [
    ['key', 'keys', 'lock', 'door', 'apartment', 'house', 'rental', 'home'],
    ['coin', 'coins', 'money', 'cash', 'euro', 'currency', 'wallet', 'finance'],
    ['cart', 'shopping', 'grocery', 'supermarket', 'market', 'store'],
    ['gas', 'fuel', 'petrol', 'pump', 'station'],
    ['gavel', 'court', 'courthouse', 'judge', 'justice', 'law'],
    ['handcuff', 'handcuffs', 'police', 'arrest', 'crime'],
    ['stethoscope', 'doctor', 'hospital', 'medical', 'clinic', 'nurse', 'patient'],
    ['ambulance', 'emergency', 'siren', 'paramedic'],
    ['turbine', 'wind', 'windmill', 'energy', 'renewable'],
    ['solar', 'panel', 'panels', 'photovoltaic', 'eclipse', 'sun'],
    ['flood', 'water', 'rain', 'storm', 'disaster'],
    ['fire', 'smoke', 'forest', 'wildfire', 'burn'],
    ['laptop', 'keyboard', 'typing', 'computer', 'office', 'code', 'coding'],
    ['server', 'data', 'center', 'datacenter', 'technology'],
    ['smartphone', 'phone', 'mobile', 'screen', 'scroll'],
    ['microphone', 'press', 'conference', 'media', 'interview'],
    ['parliament', 'capitol', 'government', 'building', 'politics'],
    ['handshake', 'deal', 'agreement', 'business'],
    ['ballot', 'vote', 'voting', 'election', 'box'],
    ['factory', 'worker', 'industry', 'manufacturing', 'assembly'],
    ['train', 'platform', 'station', 'railway', 'subway'],
    ['protest', 'picket', 'crowd', 'demonstration', 'rally'],
    ['classroom', 'school', 'student', 'students', 'teacher', 'education', 'chalk'],
    ['stadium', 'soccer', 'football', 'sport', 'match', 'crowd'],
    ['traffic', 'highway', 'car', 'cars', 'road', 'city'],
    ['airport', 'plane', 'aircraft', 'terminal', 'flight'],
    ['receipt', 'bill', 'invoice', 'payment'],
    ['moving', 'boxes', 'cardboard', 'relocation'],
    ['hunt', 'hunting', 'hunter', 'deer', 'rifle', 'forest', 'wildlife', 'bow'],
    ['boat', 'ship', 'vessel', 'yacht', 'harbor', 'port', 'cargo'],
    ['farm', 'farmer', 'field', 'tractor', 'agriculture', 'harvest'],
    ['elephant', 'elephants', 'tusks', 'trunk', 'safari', 'savanna', 'wildlife'],
    ['whale', 'whales', 'orca', 'dolphin', 'ocean', 'marine'],
    ['moon', 'lunar', 'fullmoon', 'night', 'crater'],
    ['wolf', 'wolves', 'canine', 'wildlife'],
    ['rocket', 'spacex', 'space', 'launch', 'satellite'],
    ['vaccine', 'vaccination', 'syringe', 'injection', 'medical'],
    ['sound', 'wave', 'waves', 'ripple', 'ripples', 'vibration', 'vibrations', 'seismic', 'frequency'],
];

const SYNONYM_LOOKUP = (() => {
    const map = new Map<string, Set<string>>();
    for (const group of SYNONYM_GROUPS) {
        const set = new Set(group);
        for (const w of group) map.set(w, set);
    }
    return map;
})();

function normalizeQuery(query: string): string {
    return query
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Keep the blue pill to short real stats only — drop labels/slogans. */
function sanitizeBigNumber(raw?: string): string {
    if (!raw) return '';
    const value = String(raw).trim();
    if (!value) return '';

    if (!/\d/.test(value)) return '';
    if (value.length > 12) return '';

    const letterChars = (value.match(/[A-Za-zÄÖÜäöü]/g) || []).length;
    const digitChars = (value.match(/\d/g) || []).length;
    if (letterChars >= 4 && letterChars > digitChars) return '';

    const allowed =
        /^[+\-−]?\d{1,3}([.,]\d{1,3})?\s?(%|€|\$|Mio\.?|Mrd\.?|M|Bn\.?)?$/i.test(value) ||
        /^\d{1,2}\s?[:/]\s?\d{1,2}$/.test(value) ||
        /^\d{1,3}\s?(von|\/)\s?\d{1,3}$/i.test(value) ||
        /^\d{4}$/.test(value) ||
        /^\d{1,3}([.,]\d{3})+(\s?(€|\$|Mio\.?|Mrd\.?))?$/i.test(value);

    return allowed ? value : '';
}

const PLANT_FALSE_POSITIVE = new Set([
    'plant', 'plants', 'leaf', 'leaves', 'flower', 'garden', 'botanical',
    'colocasia', 'alocasia', 'caladium', 'houseplant', 'foliage',
]);

function metaLooksLikePlantFalsePositive(meta: string, query: string): boolean {
    const q = normalizeQuery(query);
    // "elephant ear" is a plant cultivar — reject plant-tagged hits
    if (!(q.includes('elephant') && q.includes('ear'))) return false;
    const tokens = new Set(tokenizeForMatch(meta));
    return [...PLANT_FALSE_POSITIVE].some((w) => tokens.has(w) || meta.toLowerCase().includes(w));
}

/** Stock platforms index "elephant ear" as a houseplant. */
function normalizeAmbiguousQuery(query: string): string {
    const n = normalizeQuery(query);
    if (n === 'elephant ear' || n === 'elephant ears') return 'elephant closeup';
    return n;
}

function isWeakQuery(query: string): boolean {
    const words = normalizeQuery(query).split(' ').filter(Boolean);
    if (words.length === 0) return true;
    if (words.every((w) => ABSTRACT_QUERY_WORDS.has(w) || STOP_WORDS.has(w))) return true;
    // "elephant communication" / "animal anatomy" — concrete + pure abstraction
    const meaningful = words.filter((w) => !STOP_WORDS.has(w));
    if (
        meaningful.length >= 2 &&
        meaningful.slice(1).every((w) => ABSTRACT_QUERY_WORDS.has(w))
    ) {
        return true;
    }
    return false;
}

/** Soft hero subject for fallbacks — never rewrite good symbolic queries. */
function detectVisualSubject(title: string, slides: SlideData[]): string | null {
    const counts = new Map<string, number>();

    const bump = (raw: string, weight = 1) => {
        const n = normalizeQuery(raw);
        if (!n || n.length < 3) return;
        if (ABSTRACT_QUERY_WORDS.has(n) || STOP_WORDS.has(n)) return;
        counts.set(n, (counts.get(n) || 0) + weight);
    };

    for (const slide of slides) {
        if (slide.visualSubject) bump(slide.visualSubject, 5);
        const primary = normalizeQuery(slide.videoSearchQuery || '');
        const first = primary.split(' ')[0];
        if (first) bump(first, 2);
    }

    for (const t of tokenizeForMatch(title)) {
        const mapped = DE_VISUAL_HINTS[t];
        if (mapped) bump(mapped, 8);
    }

    let best: string | null = null;
    let bestScore = 0;
    for (const [word, score] of counts) {
        if (score > bestScore) {
            best = word;
            bestScore = score;
        }
    }
    return best;
}

/**
 * Keep symbolic queries (sound waves, water ripples) intact.
 * Only replace truly weak queries; always append hero as last-resort fallback.
 */
function enrichSlideQueries(slide: SlideData, heroSubject: string | null): SlideData {
    const hero = heroSubject ? normalizeQuery(heroSubject) : '';
    let primary = normalizeQuery(slide.videoSearchQuery || '');
    if (!primary || isWeakQuery(primary)) {
        primary = hero || primary;
    }

    const rawFallbacks = Array.isArray(slide.videoSearchFallback)
        ? slide.videoSearchFallback.map((q) => normalizeQuery(q)).filter(Boolean)
        : [];
    const extras = hero ? [`${hero} closeup`, hero] : [];

    const seen = new Set<string>(primary ? [primary] : []);
    const fallbacks: string[] = [];
    for (const q of [...rawFallbacks, ...extras]) {
        if (!q || seen.has(q) || isWeakQuery(q)) continue;
        seen.add(q);
        fallbacks.push(q);
        if (fallbacks.length >= 3) break;
    }

    return {
        ...slide,
        visualSubject: hero || slide.visualSubject,
        videoSearchQuery: primary,
        videoSearchFallback: fallbacks,
    };
}

function tokenizeForMatch(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9äöüß\s-]/gi, ' ')
        .split(/[\s/_-]+/)
        .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function wordMatchesMeta(word: string, meta: string, metaTokens: Set<string>): 'exact' | 'soft' | 'synonym' | 'none' {
    if (ABSTRACT_QUERY_WORDS.has(word)) return 'none';
    if (metaTokens.has(word) || meta.includes(word)) return 'exact';

    const soft = [...metaTokens].some(
        (t) =>
            t === word ||
            t.startsWith(word) ||
            word.startsWith(t) ||
            (word.length > 4 && t.includes(word.slice(0, -1))),
    );
    if (soft) return 'soft';

    const syns = SYNONYM_LOOKUP.get(word);
    if (syns) {
        for (const s of syns) {
            if (s === word) continue;
            if (metaTokens.has(s) || meta.includes(s)) return 'synonym';
        }
    }
    return 'none';
}

interface RelevanceScore {
    relevance: number;
    matchRatio: number;
}

/** Pure topical relevance — ignore orientation/duration here. */
function scoreRelevance(metadataText: string, query: string, slideText: string): RelevanceScore {
    let relevance = 0;
    const meta = metadataText.toLowerCase();
    const metaTokens = new Set(tokenizeForMatch(metadataText));
    const queryWords = normalizeQuery(query).split(' ').filter((w) => w.length > 1 && !STOP_WORDS.has(w));
    const textWords = tokenizeForMatch(slideText);

    if (!metadataText.trim()) {
        return { relevance: -1, matchRatio: 0 };
    }

    let matchedCount = 0;
    for (const word of queryWords) {
        if (ABSTRACT_QUERY_WORDS.has(word)) {
            relevance -= 2;
            continue;
        }
        const m = wordMatchesMeta(word, meta, metaTokens);
        if (m === 'exact') {
            relevance += 6;
            matchedCount += 1;
        } else if (m === 'synonym') {
            relevance += 4.2;
            matchedCount += 0.85;
        } else if (m === 'soft') {
            relevance += 2.2;
            matchedCount += 0.55;
        } else {
            relevance -= 1.2;
        }
    }

    const phrase = normalizeQuery(query);
    if (phrase.length > 4 && meta.includes(phrase)) {
        relevance += 4;
    }

    const matchRatio = queryWords.length > 0 ? matchedCount / queryWords.length : 0;
    if (matchRatio >= 1) relevance += 4;
    else if (matchRatio >= 0.5) relevance += 1.5;
    else if (queryWords.length > 1 && matchRatio === 0) relevance -= 4;

    for (const word of textWords.slice(0, 6)) {
        if (ABSTRACT_QUERY_WORDS.has(word)) continue;
        const m = wordMatchesMeta(word, meta, metaTokens);
        if (m === 'exact' || m === 'synonym') relevance += 0.25;
    }

    return { relevance, matchRatio };
}

function scoreOrientation(width?: number, height?: number): number {
    if (!width || !height) return 0;
    if (height > width * 1.15) return 1.2;
    if (Math.abs(height - width) / Math.max(width, height) < 0.12) return 0.2;
    return -0.3;
}

function scoreDuration(duration?: number): number {
    if (duration == null) return 0;
    if (duration >= 4 && duration <= 18) return 0.8;
    if (duration > 18 && duration <= 30) return 0.25;
    if (duration < 3) return -0.5;
    return -0.6;
}

function pickPexelsVideoUrl(videoFiles: Array<{
    file_type?: string;
    link?: string;
    width?: number;
    height?: number;
    quality?: string;
}>): string | null {
    const mp4s = (videoFiles || []).filter((f) => f.file_type === 'video/mp4' && f.link);
    if (mp4s.length === 0) return null;

    const ranked = mp4s
        .map((f) => {
            let s = 0;
            if ((f.height || 0) > (f.width || 0)) s += 12;
            if (f.quality === 'hd') s += 4;
            if (f.quality === 'sd') s += 1;
            const w = f.width || 0;
            if (w >= 540 && w <= 1080) s += 3;
            else if (w > 1080 && w <= 1920) s += 1;
            else if (w > 0 && w < 400) s -= 2;
            return { f, s };
        })
        .sort((a, b) => b.s - a.s);

    return ranked[0]?.f.link || null;
}

async function fetchPixabayVideos(query: string, apiKey: string): Promise<any[]> {
    try {
        const url = `https://pixabay.com/api/videos/?key=${apiKey}&q=${encodeURIComponent(query)}&per_page=10&safesearch=true`;
        const res = await fetch(url);
        if (!res.ok) return [];
        const data = await res.json();
        return data.hits || [];
    } catch (e) {
        console.error('[Reel Sourcing] Pixabay videos failed:', e);
        return [];
    }
}

async function fetchPixabayImages(query: string, apiKey: string): Promise<any[]> {
    try {
        const url = `https://pixabay.com/api/?key=${apiKey}&q=${encodeURIComponent(query)}&image_type=photo&per_page=8&safesearch=true`;
        const res = await fetch(url);
        if (!res.ok) return [];
        const data = await res.json();
        return data.hits || [];
    } catch (e) {
        console.error('[Reel Sourcing] Pixabay images failed:', e);
        return [];
    }
}

async function fetchPexelsVideos(query: string, apiKey: string): Promise<any[]> {
    try {
        const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=8`;
        const res = await fetch(url, { headers: { Authorization: apiKey } });
        if (!res.ok) return [];
        const data = await res.json();
        return data.videos || [];
    } catch (e) {
        console.error('[Reel Sourcing] Pexels videos failed:', e);
        return [];
    }
}

async function fetchPexelsImages(query: string, apiKey: string): Promise<any[]> {
    try {
        const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=8`;
        const res = await fetch(url, { headers: { Authorization: apiKey } });
        if (!res.ok) return [];
        const data = await res.json();
        return data.photos || [];
    } catch (e) {
        console.error('[Reel Sourcing] Pexels images failed:', e);
        return [];
    }
}

/** Extract searchable text from a Pexels video URL slug (often descriptive). */
function pexelsVideoMetaText(video: any): string {
    const slug = String(video?.url || '')
        .replace(/^https?:\/\/(www\.)?pexels\.com\/video\//i, '')
        .replace(/\/?\d+\/?$/, '')
        .replace(/[-_/]+/g, ' ');
    const tags = Array.isArray(video?.tags) ? video.tags.join(' ') : '';
    return `${slug} ${tags}`.trim();
}

function toSourcingResult(c: MediaCandidate, query: string): SourcingResult {
    return c.type === 'video'
        ? {
              mediaType: 'video',
              videoUrl: c.url,
              score: c.score,
              relevance: c.relevance,
              matchRatio: c.matchRatio,
              query,
              source: c.source,
              previewUrl: c.previewUrl,
          }
        : {
              mediaType: 'image',
              imageUrl: c.url,
              score: c.score,
              relevance: c.relevance,
              matchRatio: c.matchRatio,
              query,
              source: c.source,
              previewUrl: c.previewUrl || c.url,
          };
}

function scoreStockHit(
    meta: string,
    query: string,
    slideText: string,
    rankIndex: number,
): { relevance: number; matchRatio: number; hasRealMeta: boolean } {
    const trimmed = (meta || '').trim();
    if (!trimmed) return { relevance: -2, matchRatio: 0, hasRealMeta: false };
    const { relevance: rawRel, matchRatio } = scoreRelevance(trimmed, query, slideText);
    return {
        relevance: rawRel + Math.max(0, 0.8 - rankIndex * 0.08),
        matchRatio,
        hasRealMeta: true,
    };
}

/** One stock search (Pixabay + optional Pexels). Fast metadata ranking only. */
async function searchOnce(
    query: string,
    slideText: string,
    pixabayKey: string,
    pexelsKey: string | undefined,
    usedUrls: Set<string>,
): Promise<{ query: string; bestVideo: MediaCandidate | null; bestImage: MediaCandidate | null } | null> {
    try {
        const cleanQuery = normalizeAmbiguousQuery(query);
        if (!cleanQuery || isWeakQuery(cleanQuery)) return null;

        const fetches: Promise<any>[] = [
            fetchPixabayVideos(cleanQuery, pixabayKey),
            fetchPixabayImages(cleanQuery, pixabayKey),
        ];
        if (pexelsKey) {
            fetches.push(fetchPexelsVideos(cleanQuery, pexelsKey));
            fetches.push(fetchPexelsImages(cleanQuery, pexelsKey));
        }
        const results = await Promise.all(fetches);
        const pixabayVideos = results[0] as any[];
        const pixabayImages = results[1] as any[];
        const pexelsVideos = (pexelsKey ? results[2] : []) as any[];
        const pexelsImages = (pexelsKey ? results[3] : []) as any[];

        const videos: MediaCandidate[] = [];
        const images: MediaCandidate[] = [];

        const push = (
            pool: MediaCandidate[],
            type: 'video' | 'image',
            meta: string,
            url: string | undefined,
            source: 'pixabay' | 'pexels',
            quality: number,
            rankIndex: number,
            previewUrl?: string,
        ) => {
            if (!url || usedUrls.has(url)) return;
            if (metaLooksLikePlantFalsePositive(meta, cleanQuery)) return;
            const { relevance, matchRatio, hasRealMeta } = scoreStockHit(
                meta,
                cleanQuery,
                slideText,
                rankIndex,
            );
            if (!hasRealMeta || matchRatio < 0.5 || relevance < 4.5) return;
            pool.push({
                score: relevance + quality * 0.25 + (type === 'image' ? 0.4 : 0),
                relevance,
                matchRatio,
                type,
                url,
                source,
                previewUrl,
            });
        };

        pixabayVideos.forEach((hit, i) => {
            const streams = hit.videos;
            if (!streams) return;
            const mp4Url =
                streams.medium?.url || streams.large?.url || streams.small?.url || streams.tiny?.url;
            let quality = scoreDuration(hit.duration);
            if (streams.medium?.width && streams.medium?.height) {
                quality += scoreOrientation(streams.medium.width, streams.medium.height);
            }
            const thumb =
                streams.medium?.thumbnail ||
                streams.small?.thumbnail ||
                streams.tiny?.thumbnail ||
                (hit.picture_id ? `https://i.vimeocdn.com/video/${hit.picture_id}_640x360.jpg` : undefined);
            push(videos, 'video', hit.tags || '', mp4Url, 'pixabay', quality, i, thumb);
        });

        pixabayImages.forEach((hit, i) => {
            push(
                images,
                'image',
                hit.tags || '',
                hit.largeImageURL || hit.webformatURL,
                'pixabay',
                scoreOrientation(hit.imageWidth, hit.imageHeight),
                i,
                hit.webformatURL,
            );
        });

        pexelsVideos.forEach((video, i) => {
            push(
                videos,
                'video',
                pexelsVideoMetaText(video),
                pickPexelsVideoUrl(video.video_files || []) || '',
                'pexels',
                scoreOrientation(video.width, video.height) + scoreDuration(video.duration),
                i,
                video.image,
            );
        });

        pexelsImages.forEach((photo, i) => {
            const alt = photo.alt || '';
            const slugMeta = String(photo.url || '')
                .replace(/^https?:\/\/(www\.)?pexels\.com\/photo\//i, '')
                .replace(/\/?\d+\/?$/, '')
                .replace(/[-_/]+/g, ' ');
            push(
                images,
                'image',
                alt.trim() || slugMeta,
                photo.src?.large2x || photo.src?.large || photo.src?.original,
                'pexels',
                scoreOrientation(photo.width, photo.height),
                i,
                photo.src?.medium || photo.src?.large,
            );
        });

        videos.sort((a, b) => b.relevance - a.relevance || b.matchRatio - a.matchRatio);
        images.sort((a, b) => b.relevance - a.relevance || b.matchRatio - a.matchRatio);

        console.log(
            `[Reel Sourcing] "${cleanQuery}": v=${videos.length} i=${images.length}` +
                (videos[0] ? ` topV=${videos[0].relevance.toFixed(1)}/${videos[0].matchRatio.toFixed(2)}` : '') +
                (images[0] ? ` topI=${images[0].relevance.toFixed(1)}/${images[0].matchRatio.toFixed(2)}` : ''),
        );

        return {
            query: cleanQuery,
            bestVideo: videos[0] || null,
            bestImage: images[0] || null,
        };
    } catch (err) {
        console.error('[Reel Sourcing] searchOnce failed:', err);
        return null;
    }
}

function buildQueryCandidates(slide: SlideData): string[] {
    const raw = [
        slide.videoSearchQuery || '',
        ...(Array.isArray(slide.videoSearchFallback) ? slide.videoSearchFallback.slice(0, 3) : []),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const q of raw) {
        const n = normalizeAmbiguousQuery(q);
        if (!n || isWeakQuery(n) || seen.has(n)) continue;
        seen.add(n);
        out.push(n);
    }
    return out.slice(0, 4);
}

/**
 * Lean picker: max 3 queries, metadata only (no Vision LLM).
 * Good video → take it; else good image; else next query.
 */
async function resolveSlideMedia(
    slide: SlideData,
    _category: string | null | undefined,
    pixabayKey: string,
    pexelsKey: string | undefined,
    usedUrls: Set<string>,
): Promise<SourcingResult | null> {
    const slideText = [slide.headline, slide.body, slide.sourceSentence, slide.voiceOverText]
        .filter(Boolean)
        .join(' ');
    const queries = buildQueryCandidates(slide);
    if (queries.length === 0) return null;

    let fallbackImage: SourcingResult | null = null;
    let fallbackVideo: SourcingResult | null = null;

    for (const query of queries) {
        const hit = await searchOnce(query, slideText, pixabayKey, pexelsKey, usedUrls);
        if (!hit) continue;

        const { bestVideo, bestImage } = hit;

        // Clear video match — keep same-query still as backup for the vision check
        if (bestVideo && bestVideo.relevance >= 6.5 && bestVideo.matchRatio >= 0.6) {
            const picked = toSourcingResult(bestVideo, query);
            if (bestImage && bestImage.relevance >= 5) {
                picked.backup = toSourcingResult(bestImage, query);
            } else if (fallbackImage) {
                picked.backup = fallbackImage;
            }
            usedUrls.add(picked.videoUrl!);
            console.log(`[Reel Sourcing] ✓ video "${query}"`);
            return picked;
        }
        // Otherwise clear symbolic still
        if (bestImage && bestImage.relevance >= 5.5 && bestImage.matchRatio >= 0.55) {
            const picked = toSourcingResult(bestImage, query);
            if (fallbackImage && fallbackImage.imageUrl !== picked.imageUrl) {
                picked.backup = fallbackImage;
            }
            usedUrls.add(picked.imageUrl!);
            console.log(`[Reel Sourcing] ✓ image "${query}"`);
            return picked;
        }

        if (bestImage && bestImage.relevance >= 4.5) {
            const cand = toSourcingResult(bestImage, query);
            if (!fallbackImage || cand.relevance > fallbackImage.relevance) fallbackImage = cand;
        }
        if (bestVideo && bestVideo.relevance >= 5) {
            const cand = toSourcingResult(bestVideo, query);
            if (!fallbackVideo || cand.relevance > fallbackVideo.relevance) fallbackVideo = cand;
        }
    }

    const picked = fallbackImage || fallbackVideo;
    if (picked) {
        if (picked.mediaType === 'video' && fallbackImage) picked.backup = fallbackImage;
        const url = picked.videoUrl || picked.imageUrl;
        if (url) usedUrls.add(url);
        console.log(`[Reel Sourcing] fallback ${picked.mediaType} via "${picked.query}"`);
    }
    return picked;
}

/**
 * ONE batched vision call for the whole reel: judges all preview thumbnails
 * at once (gpt-4o-mini, cheap) and returns a fit score 0-10 per slide index.
 * Returns an empty map on any failure so metadata picks stay untouched.
 */
async function visionBatchCheck(
    items: Array<{ index: number; topic: string; previewUrl: string }>,
): Promise<Map<number, number>> {
    const scores = new Map<number, number>();
    if (items.length === 0) return scores;

    try {
        const intro = [
            'Du prüfst B-Roll für ein Nachrichten-Reel (Direktmotiv ODER klares Symbolbild).',
            'Zu jedem nummerierten Bild bekommst du das Slide-Thema.',
            'Score 0-10 für thematische Passung:',
            '- 8-10: Motiv oder Symbol ist sofort verständlich zum Thema (z.B. Elefant zum Elefanten-Artikel, Schallwellen/Wellenmuster zu Vibrationen)',
            '- 5-7: noch vertretbar, aber schwach',
            '- 0-4: themenfremd, verwirrend oder nur generische Landschaft ohne Bezug',
            'Symbolbilder sind OK, wenn der Bezug klar ist. Generische Natur ohne Sinnbild → niedrig.',
            'Antworte NUR mit einem JSON-Array, z. B. [{"i":1,"score":8},{"i":2,"score":3}].',
            '',
            ...items.map((it, pos) => `Bild ${pos + 1}: Thema "${it.topic}"`),
        ].join('\n');

        const content: VisionContentPart[] = [{ type: 'text', text: intro }];
        for (const it of items) {
            content.push({ type: 'image_url', image_url: { url: it.previewUrl } });
        }

        const data = await openrouterVisionChat(content, {
            model: 'openai/gpt-4o-mini',
            temperature: 0,
            maxTokens: 300,
        });
        const raw = (data.choices?.[0]?.message?.content || '').trim();
        const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
        const parsed = JSON.parse(jsonText);
        if (!Array.isArray(parsed)) return scores;

        for (const entry of parsed) {
            const pos = Number(entry?.i) - 1;
            const score = Number(entry?.score);
            if (Number.isFinite(pos) && Number.isFinite(score) && items[pos]) {
                scores.set(items[pos].index, Math.max(0, Math.min(10, score)));
            }
        }
        console.log(
            `[Reel Vision] Batch check: ${[...scores.entries()].map(([i, s]) => `slide${i + 1}=${s}`).join(' ')}`,
        );
    } catch (err) {
        console.warn('[Reel Vision] Batch check failed, keeping metadata picks:', err);
    }
    return scores;
}


export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const storyId = typeof body.storyId === 'string' ? body.storyId.trim() : '';
        const regenerate = Boolean(body.regenerate);
        const segments = body.segments;

        if (!storyId || !segments) {
            return NextResponse.json({ error: 'storyId and segments are required' }, { status: 400 });
        }

        const cacheKey = `reel-v2-${storyId}`;

        // 2. Return cached if available (unless regenerate is requested)
        if (!regenerate) {
            try {
                const cached = await durableRead<SlideData[]>(cacheKey, 7 * 24 * 60 * 60 * 1000); // 7 days
                if (cached && Array.isArray(cached) && cached.length > 0) {
                    return NextResponse.json({
                        slides: cached,
                        cached: true,
                    });
                }
            } catch (e) {
                console.error('[Reel] Failed to parse cached slides:', e);
            }
        }

        const fullContent = [
            segments.news?.headline,
            ...(segments.news?.paras || []),
            segments.daten?.headline,
            segments.daten?.intro,
            segments.hintergrund?.headline,
            ...(segments.hintergrund?.chapters || []).map((c: any) => c.text),
            segments.service?.headline,
            ...(segments.service?.paras || []),
        ].filter(Boolean).join('\n\n');

        console.log(`[Reel] Generating for ${storyId}...`);
        
        // 4. Generate slides via LLM
        let parsedConfig: { slides: SlideData[] };
        try {
            const rawConfig = await openrouterChat(
                [
                    { role: 'system', content: REEL_SYSTEM_PROMPT },
                    {
                        role: 'user',
                        content: `Erstelle ein Reel aus folgendem Story-Material:\n\n${fullContent.slice(0, 14000)}`,
                    },
                ],
                'anthropic/claude-3.5-sonnet:beta',
                0.35,
                3000
            );

            // parse JSON
            const jsonStart = rawConfig.indexOf('{');
            const jsonEnd = rawConfig.lastIndexOf('}') + 1;
            if (jsonStart < 0 || jsonEnd <= 0) throw new Error('No JSON found in LLM response');
            parsedConfig = JSON.parse(rawConfig.slice(jsonStart, jsonEnd));
            if (!parsedConfig.slides || !Array.isArray(parsedConfig.slides)) {
                throw new Error('Invalid JSON structure');
            }
        } catch (llmErr) {
            console.error('[Reel] LLM Generation failed:', llmErr);
            return NextResponse.json({ error: 'Reel script generation failed' }, { status: 500 });
        }

        const slides = parsedConfig.slides;
        console.log(`[Reel] LLM created ${slides.length} slides.`);

        // 5. Parallel sourcing (Audio + Media)
        const pixabayApiKey = process.env.PIXABAY_API_KEY || '34157972-e66ae6a767db51e2647a11b1e';
        const pexelsApiKey = process.env.PEXELS_API_KEY || '';

        console.log('[Reel] Starting parallel TTS and Visual sourcing...');

        // 5a. TTS Audio
        const audioPromises = slides.map(async (slide, index) => {
            if (!slide.voiceOverText) return undefined;
            try {
                const base64Audio = await synthesizeSpeech(slide.voiceOverText, {
                    speed: 1.2,
                });
                if (!base64Audio) return undefined;
                return `data:audio/mp3;base64,${base64Audio}`;
            } catch (ttsErr) {
                console.error(`[Reel TTS] Slide ${index + 1} failed:`, ttsErr);
                return undefined;
            }
        });
        const audioUrls = await Promise.all(audioPromises);

        // 5b. Visuals
        const usedUrls = new Set<string>();
        const sourcingResults: (SourcingResult | null)[] = [];
        for (let index = 0; index < slides.length; index++) {
            const slide = slides[index];
            console.log(
                `[Reel] Sourcing slide ${index + 1}: "${slide.videoSearchQuery}"` +
                    (slide.videoSearchFallback?.length
                        ? ` / fallbacks: ${slide.videoSearchFallback.join(' | ')}`
                        : ''),
            );
            const result = await resolveSlideMedia(
                slide,
                "News",
                pixabayApiKey,
                pexelsApiKey,
                usedUrls,
            );
            if (result) {
                console.log(
                    `[Reel] Slide ${index + 1} media via ${result.source} "${result.query}" (${result.mediaType}, score=${result.score.toFixed(1)}, rel=${result.relevance.toFixed(1)})`,
                );
            } else {
                console.warn(`[Reel] Slide ${index + 1}: no relevant media found`);
            }
            sourcingResults.push(result);
        }

        // 5c. ONE batched vision check over all preview thumbnails
        const visionItems = sourcingResults
            .map((result, index) =>
                result?.previewUrl
                    ? {
                          index,
                          topic: [slides[index].headline, slides[index].body].filter(Boolean).join(' — ').slice(0, 160),
                          previewUrl: result.previewUrl,
                      }
                    : null,
            )
            .filter((x): x is { index: number; topic: string; previewUrl: string } => x !== null);

        const visionScores = await visionBatchCheck(visionItems);
        const VISION_MIN_SCORE = 6;
        for (const [index, score] of visionScores) {
            const result = sourcingResults[index];
            if (!result || score >= VISION_MIN_SCORE) continue;
            if (result.backup) {
                console.log(
                    `[Reel Vision] Slide ${index + 1}: pick rejected (score ${score}) → swap to backup ${result.backup.mediaType} "${result.backup.query}"`,
                );
                sourcingResults[index] = result.backup;
            } else if (score < 4) {
                console.log(
                    `[Reel Vision] Slide ${index + 1}: pick rejected (score ${score}) — no backup, dropping media`,
                );
                sourcingResults[index] = null;
            } else {
                console.log(`[Reel Vision] Slide ${index + 1}: pick weak (score ${score}) but no backup — keeping it`);
            }
        }

        const slidesWithMedia: SlideData[] = slides.map((slide, index) => {
            const result = sourcingResults[index];
            return {
                ...slide,
                mediaType: result?.mediaType ?? 'video',
                videoUrl: result?.mediaType === 'video' ? result.videoUrl : undefined,
                imageUrl: result?.mediaType === 'image' ? result.imageUrl : undefined,
                audioUrl: audioUrls[index],
            };
        });

        const successVideos = slidesWithMedia.filter((s) => s.videoUrl).length;
        const successImages = slidesWithMedia.filter((s) => s.imageUrl).length;
        const successAudios = slidesWithMedia.filter((s) => s.audioUrl).length;
        console.log(
            `[Reel] Phase 2 complete. Video: ${successVideos}/${slides.length}, Image: ${successImages}/${slides.length}, Audio: ${successAudios}/${slides.length}`,
        );

        // 6. Cache
        await durableWrite(cacheKey, slidesWithMedia, 7 * 24 * 60 * 60 * 1000);

        return NextResponse.json({
            slides: slidesWithMedia,
            cached: false,
        });
    } catch (error) {
        console.error('[Reel] Generation error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
