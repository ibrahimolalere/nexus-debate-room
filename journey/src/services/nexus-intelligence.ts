import { chatCompletion, chatCompletionStreaming, parseJsonFromLlm } from '@/lib/openrouter';
import {
    deriveCategoriesFromCorpus,
    getCategorySampleForLlm,
} from '@/lib/category-builder';
import { getSourceByUrl, NEWS_SOURCES } from '@/config/news-sources';
import {
    SUBTOPICS_SYSTEM_PROMPT,
    SUBTOPIC_FIT_SYSTEM_PROMPT,
    STORY_SYSTEM_PROMPT,
    STORY_SYSTEM_PROMPT_COMPACT,
    SOURCE_VERIFICATION_SYSTEM_PROMPT,
    buildSubtopicsUserPrompt,
    buildSubtopicFitUserPrompt,
    buildStoryUserPrompt,
    buildSourceVerificationUserPrompt,
} from '@/lib/nexus-prompts';
import { subtopicFitsParent, articleHitsExclude, materialFitsPool } from '@/lib/topic-fit';
import {
    buildQuickCorpus,
    corpusToLlmJson,
    expandWithCrossSourceCluster,
    filterCorpusForCategory,
    sampleCorpusBalanced,
    pickAndEnrichArticlesForStory,
    pickArticlesByPoolTag,
    getCorpusSourceStats,
    getSampleCoverage,
    getPoolTagsWithCorpusSupport,
    CorpusArticle,
    wouldStoryGenerate,
} from '@/services/news-corpus';
import { topicImageUrl } from '@/lib/topic-images';
import {
    getFixedBubbles,
    computeDynamicBubblesAsync,
    rankYoungTopicPool,
    HOMEPAGE_BUBBLE_TARGET,
    HOMEPAGE_BUBBLE_MAX,
} from '@/lib/dynamic-bubbles';
import {
    DYNAMIC_TAGS,
    DynamicTag,
    CLUSTER_LABELS,
    CLUSTER_ICONS,
    CLUSTER_COLORS,
    resolvePoolTag,
} from '@/lib/topic-taxonomy';
import {
    enrichDatenSegment,
    extractNumericFacts,
    formatFactsForPrompt,
    mergeSourceFacts,
    type SourceFact,
} from '@/lib/story-daten';
import {
    cleanTitle,
    ensureCompleteSentences,
    extractReadableSnippet,
    looksLikeJunkBody,
    toPlainText,
    truncateAtBoundary,
    sanitizeStorySegments,
} from '@/lib/plain-text';
import { getNexusCacheDir } from '@/lib/nexus-cache-dir';
import { durableDelete, durableRead, durableWrite } from '@/lib/durable-cache';
import {
    discoverTopicAngles,
    gatherContextFacts,
    gatherStoryMaterial,
    webHitsToPromptJson,
} from '@/services/topic-discovery';
import { promises as fs } from 'fs';
import path from 'path';

/** Unterthemen pro Oberthema: exakt max. 3 Unterthemen. */
const MIN_SUBTOPICS_PER_TOPIC = 2; // mind. 2 belegte Briefings — nie ohne Quellenanker
const MAX_SUBTOPICS_PER_TOPIC = 3;

const CACHE_DIR = getNexusCacheDir();
// Kürzer: damit Bubbles/Subtopics/Story sich schnell an frische Artikel anpassen (10 min).
const CACHE_TTL_MS = 10 * 60 * 1000;
// Rotations-Gedächtnis: die letzten N Sätze dynamischer Bubble-Tag-IDs, damit
// ein Refresh nicht sofort dieselben Themen zurückholt.
const BUBBLE_HISTORY_FILE = path.join(CACHE_DIR, 'bubbles-history.json');
const BUBBLE_HISTORY_DEPTH = 3;

export interface NexusCategory {
    id: string;
    title: string;
    desc: string;
    relevance: number;
    tags: string[];
    articleCount?: number;
    topSources?: string[];
    img?: string;
}

export interface NexusSubtopic {
    id: string;
    title: string;
    desc: string;
    tags: string[];
    relevance: number;
    imageKeyword?: string;
    img?: string;
    /** Optional: konkreter Artikel-Anker aus dem Korpus (Pflicht für Validierung) */
    sourceAnchor?: string;
}

export type DataVisual =
    | { type: 'bar'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; items: Array<{ label: string; pct: number; note?: string }> }
    | { type: 'donut'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; items: Array<{ label: string; pct: number; color?: string }> }
    | { type: 'ranking'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; items: Array<{ rank?: number; label: string; value: string; unit?: string }> }
    | { type: 'comparison'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; value: string; unit?: string; analogy: string; icon?: string; count?: number }
    | { type: 'versus'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; left: { label: string; value: string; unit?: string }; right: { label: string; value: string; unit?: string } }
    | { type: 'timeline'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; items: Array<{ date: string; label: string; detail?: string }> }
    | { type: 'scale'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; value: string; unit?: string; label?: string; minLabel: string; maxLabel: string; position: number }
    | { type: 'callout'; title: string; source?: string; isEstimate?: boolean; color?: string; bigNumber: string; unit?: string; context: string }
    | { type: 'proportional'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; total: number; filled: number; filledLabel?: string; emptyLabel?: string }
    | { type: 'sparkline'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; points: number[]; current?: string; unit?: string; change?: string }
    | { type: 'table'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; columns?: Array<string | { key: string; label: string }>; rows?: Array<Record<string, string> | string[]>; items?: Array<Record<string, string>> }
    | { type: 'statpair'; title: string; caption?: string; source?: string; isEstimate?: boolean; color?: string; a?: { label: string; value: string; unit?: string }; b?: { label: string; value: string; unit?: string }; left?: { label: string; value: string; unit?: string }; right?: { label: string; value: string; unit?: string }; delta?: string };

export interface StorySegments {
    news: { headline: string; paras: string[]; imageKeyword?: string; img?: string };
    daten: {
        headline: string;
        intro?: string;
        highlights?: Array<{ value: string; unit: string; trend?: string; label: string; note?: string }>;
        visuals?: DataVisual[];
        sourceNote?: string;
        /** @deprecated Legacy */
        stats?: Array<{ value: string; unit: string; trend: string; label: string }>;
        bars?: Array<{ label: string; pct: number }>;
        chartTitle?: string;
        imageKeyword?: string;
        img?: string;
    };
    hintergrund: {
        headline: string;
        chapters: Array<{ era: string; title: string; text: string; imageKeyword?: string; img?: string }>;
        closingQuote: string;
        imageKeyword?: string;
        img?: string;
    };
    service: {
        headline: string;
        paras: string[];
        tips: string[];
        author: string;
        date: string;
        readTime: string;
        imageKeyword?: string;
        img?: string;
    };
    /**
     * 5. Segment: Debatte — immersiver Debattenraum (Coming soon).
     * Platzhalter, bis der immersive Raum angebunden ist.
     */
    debatte: {
        headline: string;
        /** Short copy for the placeholder card */
        placeholderText?: string;
        status: 'placeholder' | 'ready';
        imageKeyword?: string;
        img?: string;
    };
}

/** Default placeholder for the Debatte segment (no generative content yet). */
export function ensureDebattePlaceholder(
    subtopicTitle: string,
    existing?: Partial<StorySegments['debatte']>
): StorySegments['debatte'] {
    return {
        headline: existing?.headline?.trim() || 'Debatte',
        placeholderText:
            existing?.placeholderText?.trim() ||
            `Betritt den immersiven Debattenraum — hier kommen Nutzer aller Unterthemen dieser Kategorie zusammen.`,
        status: 'ready',
        imageKeyword: existing?.imageKeyword || 'debate',
        img: existing?.img || '',
    };
}

async function readCache<T>(key: string): Promise<T | null> {
    return durableRead<T>(key, CACHE_TTL_MS);
}

async function writeCache<T>(key: string, data: T): Promise<void> {
    try {
        await durableWrite(key, data, CACHE_TTL_MS);
    } catch (err) {
        console.warn(`[writeCache] skip "${key}":`, err);
    }
}

/** Lesen der letzten N Bubble-Sätze (jeweils Array von Tag-IDs), damit ein
 *  Refresh bewusst andere dynamische Themen ausspielt als zuletzt. */
async function readBubbleHistory(): Promise<string[][]> {
    try {
        const raw = await fs.readFile(BUBBLE_HISTORY_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.history)) return parsed.history as string[][];
    } catch {
        // noch keine History
    }
    return [];
}

async function writeBubbleHistory(history: string[][]): Promise<void> {
    try {
        await fs.mkdir(CACHE_DIR, { recursive: true });
        await fs.writeFile(
            BUBBLE_HISTORY_FILE,
            JSON.stringify({ history }, null, 2)
        );
    } catch (err) {
        console.warn('[writeBubbleHistory] skip:', err);
    }
}

function unsplashUrl(keyword: string, seed = ''): string {
    return topicImageUrl(keyword, seed);
}

function attachImages<T extends { imageKeyword?: string; img?: string }>(
    item: T,
    seed = ''
): T {
    return {
        ...item,
        img: item.img || unsplashUrl(item.imageKeyword || 'news', seed),
    };
}

async function pixabayUrl(keyword: string): Promise<string> {
    const key = process.env.PIXABAY_API_KEY || '34157972-e66ae6a767db51e2647a11b1e';
    const cleanKw = String(keyword || '')
        .replace(/[^\w\säöüßÄÖÜ]/gi, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !/^(und|für|oder|mit|über|von|auf|das|die|der|dem|den|einen|eine|ein|zum|zur)$/i.test(w))
        .slice(0, 2)
        .join(' ') || 'news';
    try {
        const res = await fetch(`https://pixabay.com/api/?key=${key}&q=${encodeURIComponent(cleanKw)}&image_type=photo&orientation=horizontal&per_page=3`);
        const data = await res.json();
        if (data.hits && data.hits.length > 0) {
            return data.hits[0].largeImageURL || data.hits[0].webformatURL;
        }
    } catch (e) {
        console.warn('Pixabay fallback failed', e);
    }
    // Fallback to unsplash if Pixabay fails
    return topicImageUrl(keyword, '');
}

async function attachImagesAsync<T extends { imageKeyword?: string; title?: string; img?: string }>(
    item: T,
    seed = ''
): Promise<T> {
    const query = item.imageKeyword || item.title || 'news';
    return {
        ...item,
        img: item.img || (await pixabayUrl(query)),
    };
}

export async function generateMainCategories(forceRefresh = false): Promise<{
    categories: NexusCategory[];
    corpusSize: number;
    sourceStats: Record<string, number>;
    sourcesInPrompt: Record<string, number>;
    sourceCount: number;
}> {
    if (!forceRefresh) {
        const cached = await readCache<{
            categories: NexusCategory[];
            corpusSize: number;
            sourceStats: Record<string, number>;
            sourcesInPrompt: Record<string, number>;
            sourceCount: number;
        }>('categories-v7');
        if (cached) return cached;
    }

    const corpus = await buildQuickCorpus();
    const derived = deriveCategoriesFromCorpus(corpus);
    const balanced = getCategorySampleForLlm(corpus, 96);
    const sourceStats = getCorpusSourceStats(corpus);
    const sourcesInPrompt = getSampleCoverage(balanced);

    let categories: NexusCategory[] = derived.map((c) => ({
        id: c.id,
        title: c.title,
        desc: c.desc,
        relevance: c.relevance,
        tags: c.tags,
        articleCount: c.articleCount,
        topSources: c.topSources,
        img: unsplashUrl(c.tags[0] || c.title, c.id),
    }));

    // Optional: LLM poliert Beschreibungen — Algorithmus bleibt maßgeblich für Anzahl & Themen
    try {
        const json = JSON.stringify(
            derived.map((c) => ({
                id: c.id,
                title: c.title,
                articleCount: c.articleCount,
                samples: c.sampleTitles.slice(0, 3),
            }))
        );
        const raw = await chatCompletion([
            {
                role: 'system',
                content: `Du formulierst kurze Kategorie-Beschreibungen für Nexus — eine Plattform mit dem 4+4 Hybrid-Modell (4 feste Überthemen + 20 dynamische Tags) für junge, europaoffene Menschen (20-35), mit ${NEWS_SOURCES.length} Nachrichtenquellen.
WICHTIG: Gib EXAKT ${categories.length} Kategorien zurück — dieselben ids und titles, keine hinzufügen oder weglassen.
Nur desc (1 Satz, überregionaler Fokus) und tags (2-3 Stichworte) verbessern. JSON only.`,
            },
            {
                role: 'user',
                content: `Verbessere desc und tags:\n${json}\n\nSchema: {"categories":[{"id":"...","title":"...","desc":"...","tags":["..."]}]}`,
            },
        ], { maxTokens: 2000, temperature: 0.3 });

        const polished = parseJsonFromLlm<{ categories: Array<{ id: string; desc?: string; tags?: string[] }> }>(raw);
        const polishMap = new Map((polished.categories || []).map((c) => [c.id, c]));
        categories = categories.map((c) => {
            const p = polishMap.get(c.id);
            if (!p) return c;
            return {
                ...c,
                desc: p.desc || c.desc,
                tags: p.tags?.length ? p.tags : c.tags,
            };
        });
    } catch {
        // Algorithmische Kategorien reichen
    }

    const result = {
        categories,
        corpusSize: corpus.length,
        sourceStats,
        sourcesInPrompt,
        sourceCount: NEWS_SOURCES.length,
    };
    await writeCache('categories-v7', result);
    return result;
}

export async function generateBubbles(forceRefresh = false): Promise<{
    fixed: ReturnType<typeof getFixedBubbles>;
    dynamic: Awaited<ReturnType<typeof computeDynamicBubblesAsync>>;
    corpusSize: number;
    sourceStats: Record<string, number>;
    sourceCount: number;
    curatedByLlm?: boolean;
    prechecked?: boolean;
}> {
    // v11: fixed symbolic bubble images per tag (suitcase, wallet, keys, …)
    const cacheKey = 'bubbles-v11';
    if (forceRefresh) {
        await durableDelete(cacheKey).catch(() => undefined);
    }
    if (!forceRefresh) {
        const cached = await readCache<{
            fixed: ReturnType<typeof getFixedBubbles>;
            dynamic: Awaited<ReturnType<typeof computeDynamicBubblesAsync>>;
            corpusSize: number;
            sourceStats: Record<string, number>;
            sourceCount: number;
            curatedByLlm?: boolean;
            prechecked?: boolean;
        }>(cacheKey);
        if (cached && cached.dynamic?.length) {
            // Dynamic Rotation: Mische die Bubble-Liste bei jedem API-Aufruf durch
            const rotated = [...cached.dynamic];
            for (let i = rotated.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [rotated[i], rotated[j]] = [rotated[j], rotated[i]];
            }
            return { ...cached, dynamic: rotated };
        }
    }

    const corpus = await buildQuickCorpus();
    const fixed = getFixedBubbles(); // leer — API-Kompatibilität
    const sourceStats = getCorpusSourceStats(corpus);
    const sourceCount = NEWS_SOURCES.length;

    const history = await readBubbleHistory();
    const excludeTagIds = new Set(history.flat());

    // 1) Kandidaten: LLM-Curation (auch auf Vercel — Cache/Cron hält Ergebnisse warm)
    let curated: Awaited<ReturnType<typeof computeDynamicBubblesAsync>> = [];
    let curatedByLlm = false;
    try {
        curated = await computeDynamicBubblesAsync(
            corpus,
            async (systemPrompt, userPrompt, opts) => {
                const raw = await chatCompletion(
                    [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt },
                    ],
                    {
                        maxTokens: 1800,
                        temperature: opts?.temperature ?? 0.45,
                        timeoutMs: process.env.VERCEL === '1' ? 35_000 : 60_000,
                    }
                );
                return raw;
            },
            sourceCount,
            forceRefresh,
            excludeTagIds
        );
        curatedByLlm = curated.some((d) => Boolean(d.reason));
    } catch (err) {
        console.warn('[generateBubbles] LLM-Curation fehlgeschlagen:', err);
        curated = [];
    }

    // 2) Queue auffüllen: erst kuratierte, dann alle multi-source Pool-Tags
    type DynBubble = Awaited<ReturnType<typeof computeDynamicBubblesAsync>>[number];
    const bubbleQueue: DynBubble[] = [];
    const seenIds = new Set<string>();

    const pushBubble = (b: DynBubble) => {
        if (seenIds.has(b.id)) return;
        seenIds.add(b.id);
        bubbleQueue.push(b);
    };

    for (const b of curated) pushBubble(b);

    const ranked = rankYoungTopicPool(corpus, forceRefresh);
    const usedImageUrls = new Set<string>(
        bubbleQueue.map((b) => b.imageUrl).filter((u): u is string => Boolean(u))
    );
    const { resolveBubbleImage } = await import('@/lib/topic-images');
    const enrichQueueBubble = (c: (typeof ranked)[number]): DynBubble => {
        /* Symbolic pool only here — AI images applied to finalDynamic below */
        const imageUrl = resolveBubbleImage({
            id: c.tag.id,
            label: c.tag.label,
            usedUrls: usedImageUrls,
            seed: `${c.tag.id}|symbolic-queue`,
        });
        usedImageUrls.add(imageUrl);
        return {
            id: c.tag.id,
            label: c.tag.label,
            cluster: c.tag.cluster,
            clusterLabel: CLUSTER_LABELS[c.tag.cluster],
            icon: CLUSTER_ICONS[c.tag.cluster],
            color: CLUSTER_COLORS[c.tag.cluster],
            count: c.count,
            hashtag: `#${c.tag.label.replace(/[&\s]+/g, '')}`,
            evidence: c.matchingArticles.slice(0, 3).map((a) => a.title.substring(0, 140)),
            imageUrl,
        };
    };

    for (const c of ranked) {
        if (excludeTagIds.has(c.tag.id) && ranked.some((x) => !excludeTagIds.has(x.tag.id) && !seenIds.has(x.tag.id))) {
            continue;
        }
        pushBubble(enrichQueueBubble(c));
    }
    // History-Ausschluss lockern wenn Queue dünn
    if (bubbleQueue.length < 8) {
        for (const c of ranked) {
            pushBubble(enrichQueueBubble(c));
        }
    }

    // 3) SCHNELLE Vorabprüfung (kein LLM pro Bubble):
    //    Korpus-Gate + algorithmische Cluster-Schätzung (≥2 multi-source Fäden).
    //    Volle LLM-Unterthemen erst auf /topic (oder Background-Warmup).
    //    BUBBLE_PRECHECK=full → alter langsamer Pfad mit generateSubtopics.
    const fullPrecheck = (process.env.BUBBLE_PRECHECK || '').trim().toLowerCase() === 'full';
    const finalDynamic: DynBubble[] = [];
    let queueIdx = 0;
    const MAX_PRECHECK = Math.min(bubbleQueue.length, fullPrecheck ? 12 : 14);
    const targetBubbles = HOMEPAGE_BUBBLE_TARGET;

    while (finalDynamic.length < HOMEPAGE_BUBBLE_MAX && queueIdx < MAX_PRECHECK) {
        const batchSize = Math.min(
            fullPrecheck ? 2 : 6,
            MAX_PRECHECK - queueIdx,
            HOMEPAGE_BUBBLE_MAX - finalDynamic.length
        );
        const batch = bubbleQueue.slice(queueIdx, queueIdx + batchSize);
        queueIdx += batchSize;

        const batchResults = await Promise.all(
            batch.map(async (bubble) => {
                const poolTag = DYNAMIC_TAGS.find((t) => t.id === bubble.id);
                const checkTitle = bubble.label;
                const checkDesc = bubble.reason || poolTag?.description || '';
                const checkTags = poolTag
                    ? [poolTag.label, ...poolTag.keywords.slice(0, 6)]
                    : [bubble.label];

                // Briefing-Modus: thematische Korpus-Dichte reicht (kein hartes Multi-Source-Gate)
                const poolHits = poolTag
                    ? pickArticlesByPoolTag(corpus, poolTag, 80)
                    : filterCorpusForCategory(corpus, checkTitle, checkTags, checkDesc);
                const storyCheck = wouldStoryGenerate(corpus, checkTitle, checkDesc, checkTags);
                const thematicOk = poolHits.length >= 2 || storyCheck.feasible;

                if (!thematicOk) {
                    console.log(
                        `[generateBubbles] Pre-check skip "${bubble.label}" — zu dünner Korpus`
                    );
                    return { bubble, subtopicsCount: 0, phase: 'corpus-gate' as const };
                }

                if (!fullPrecheck) {
                    const algo = buildAlgorithmicMultiSourceSubtopics(
                        poolHits.length >= 2 ? poolHits : corpus,
                        checkTitle,
                        checkDesc,
                        checkTags,
                        poolTag,
                        MAX_SUBTOPICS_PER_TOPIC
                    );
                    // Auch ohne multi-source Cluster: thematische Dichte → Bubble zeigen
                    const count = Math.max(algo.length, thematicOk ? MIN_SUBTOPICS_PER_TOPIC : 0);
                    return {
                        bubble,
                        subtopicsCount: count,
                        phase: 'algo-fast' as const,
                    };
                }

                try {
                    const res = await generateSubtopics(
                        bubble.id,
                        bubble.label,
                        bubble.reason || poolTag?.description || '',
                        checkTags,
                        bubble.id
                    );
                    return {
                        bubble,
                        subtopicsCount: res.subtopics.length,
                        phase: 'subtopics' as const,
                    };
                } catch (err) {
                    console.warn(
                        `[generateBubbles] Pre-gen failed for "${bubble.label}":`,
                        err
                    );
                    return { bubble, subtopicsCount: 0, phase: 'error' as const };
                }
            })
        );

        for (const r of batchResults) {
            if (r.subtopicsCount >= MIN_SUBTOPICS_PER_TOPIC) {
                finalDynamic.push(r.bubble);
                console.log(
                    `[generateBubbles] ✓ "${r.bubble.label}" — ~${r.subtopicsCount} Cluster (${r.phase})`
                );
            } else {
                console.log(
                    `[generateBubbles] Filtered "${r.bubble.label}" — ${r.subtopicsCount}<${MIN_SUBTOPICS_PER_TOPIC}`
                );
            }
            if (finalDynamic.length >= HOMEPAGE_BUBBLE_MAX) break;
        }

        if (finalDynamic.length >= targetBubbles) break;
    }

    if (finalDynamic.length === 0) {
        console.warn(
            '[generateBubbles] Vorabprüfung: 0 Jugend-Themen mit ≥2 Clustern — Startseite dünn'
        );
    } else if (finalDynamic.length < targetBubbles) {
        console.warn(
            `[generateBubbles] Nur ${finalDynamic.length}/${targetBubbles} Trends nach Vorabprüfung`
        );
    }

    // Background: LLM-Unterthemen vorwärmen, ohne Homepage zu blockieren
    if (!fullPrecheck && finalDynamic.length > 0) {
        void Promise.all(
            finalDynamic.map((bubble) => {
                const poolTag = DYNAMIC_TAGS.find((t) => t.id === bubble.id);
                const checkTags = poolTag
                    ? [poolTag.label, ...poolTag.keywords.slice(0, 6)]
                    : [bubble.label];
                return generateSubtopics(
                    bubble.id,
                    bubble.label,
                    bubble.reason || poolTag?.description || '',
                    checkTags,
                    bubble.id
                ).catch((err) =>
                    console.warn(`[generateBubbles] warmup "${bubble.label}" failed:`, err)
                );
            })
        );
    }

    // History nur für bestätigte Trends
    if (finalDynamic.length > 0) {
        const ids = finalDynamic.map((d) => d.id);
        const nextHistory = await readBubbleHistory();
        nextHistory.push(ids);
        while (nextHistory.length > BUBBLE_HISTORY_DEPTH) nextHistory.shift();
        await writeBubbleHistory(nextHistory).catch(() => {});
    }

    // KI-Bilder (FLUX) — thematisch/symbolisch, gecacht; Fallback: Themen-Pool
    let dynamicWithImages = finalDynamic;
    if (finalDynamic.length > 0) {
        try {
            const { enrichBubblesWithAiImages } = await import('@/lib/bubble-ai-images');
            dynamicWithImages = await enrichBubblesWithAiImages(finalDynamic);
            console.log(
                `[generateBubbles] AI images ready for ${dynamicWithImages.length} bubbles`
            );
        } catch (err) {
            console.warn('[generateBubbles] AI bubble images failed, keeping symbolic pools:', err);
        }
    }

    const result = {
        fixed,
        dynamic: dynamicWithImages,
        corpusSize: corpus.length,
        sourceStats,
        sourceCount,
        curatedByLlm,
        prechecked: true,
    };
    await writeCache(cacheKey, result);
    return result;
}

export async function generateSubtopics(
    categoryId: string,
    categoryTitle: string,
    categoryDesc?: string,
    tags: string[] = [],
    tagId?: string
): Promise<{ sub: string; subtopics: NexusSubtopic[] }> {
    // tagId / Kategorie-Titel → DynamicTag (Keywords, Exclude, Intent)
    const poolTag: DynamicTag | undefined = resolvePoolTag(tagId, categoryTitle);

    // Effektive Werte: Pool-Tag-Keywords haben Vorrang vor generischen Tags
    const effectiveTitle = poolTag?.label || categoryTitle;
    const effectiveDesc = poolTag
        ? [poolTag.intent, poolTag.description, categoryDesc].filter(Boolean).join(' ')
        : categoryDesc || categoryTitle;
    const effectiveTags = poolTag
        ? Array.from(new Set([poolTag.label, ...poolTag.keywords.slice(0, 3), ...tags]))
        : tags;

    const cacheKey = poolTag
        ? `subtopics-v12-${categoryId}__${poolTag.id}`
        : `subtopics-v12-${categoryId}`;
    const cached = await readCache<{ sub: string; subtopics: NexusSubtopic[] }>(cacheKey);
    if (cached) return cached;

    const serverless = false; // process.env.VERCEL === '1';
    const corpus = await buildQuickCorpus();

    // Web-first: Suche, was aktuell unter dem Überthema läuft (Pool-gefiltert)
    let webAngles: Awaited<ReturnType<typeof discoverTopicAngles>> = [];
    try {
        webAngles = await discoverTopicAngles(effectiveTitle, {
            extraQueries: poolTag?.keywords?.slice(0, 2).map((k) => `${effectiveTitle} ${k}`) || [],
            limit: serverless ? 6 : 10,
            timeoutMs: serverless ? 8_000 : 15_000,
            poolTag,
        });
        console.log(
            `[generateSubtopics] Web-Discovery: ${webAngles.length} Treffer für "${effectiveTitle}"`
        );
    } catch (err) {
        console.warn('[generateSubtopics] Web-Discovery fehlgeschlagen:', err);
    }

    // Korpus optional ergänzend
    let relevant: typeof corpus;
    if (poolTag) {
        const poolHits = pickArticlesByPoolTag(corpus, poolTag, 120);
        if (poolHits.length >= 2) {
            relevant = poolHits;
        } else {
            relevant = filterCorpusForCategory(corpus, effectiveTitle, effectiveTags, effectiveDesc);
        }
    } else {
        relevant = filterCorpusForCategory(corpus, effectiveTitle, effectiveTags, effectiveDesc);
    }

    if (poolTag?.excludeKeywords?.length) {
        relevant = relevant.filter(
            (a) =>
                !articleHitsExclude(a.title, a.teaser, a.sourceUrl, poolTag.excludeKeywords)
        );
    }

    const relevantCount = relevant.length;
    // Ohne Web UND ohne Korpus: nichts erfinden
    if (relevantCount === 0 && webAngles.length === 0) {
        console.warn(
            `[generateSubtopics] Kein Web-/Korpus-Material für "${effectiveTitle}" — leere Liste`
        );
        return {
            sub: `Gerade fehlen belastbare Treffer zu ${effectiveTitle}.`,
            subtopics: [],
        };
    }

    const sampleSize = relevantCount >= 3 ? 10 : Math.max(relevantCount, 1);
    const balanced =
        relevantCount > 0 ? sampleCorpusBalanced(relevant, sampleSize, 60) : [];
    const json = corpusToLlmJson(balanced, 60);
    const webJson = webHitsToPromptJson(webAngles, 8);

    // Welche Pool-Tags haben echte Korpus-Treffer? → dem LLM als Hilfestellung mitgeben
    const supportedPoolIds = poolTag
        ? [poolTag.id]
        : getPoolTagsWithCorpusSupport(corpus, 12).map((p) => p.tag.id);

    const lowDataMode = relevantCount < 3 && webAngles.length < 3;
    const forceAlgo = (process.env.SUBTOPICS_ALGO_ONLY || '').trim() === '1';
    let parsed: { sub: string; subtopics: NexusSubtopic[] } | null = null;
    let llmOk = false;

    // LLM wieder an (auch Vercel) — Cron/Cache hält Warms; Timeout lässt Algo als Fallback
    if (!forceAlgo) {
        const maxAttempts = serverless ? 1 : 2;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                const raw = await chatCompletion(
                    [
                        { role: 'system', content: SUBTOPICS_SYSTEM_PROMPT },
                        {
                            role: 'user',
                            content: buildSubtopicsUserPrompt(
                                effectiveTitle,
                                effectiveDesc,
                                json,
                                poolTag?.id,
                                supportedPoolIds,
                                lowDataMode,
                                webJson
                            ),
                        },
                    ],
                    {
                        maxTokens: serverless ? 2200 : 3000,
                        timeoutMs: serverless ? 40_000 : undefined,
                    }
                );

                parsed = parseJsonFromLlm<{ sub: string; subtopics: NexusSubtopic[] }>(raw);
                llmOk = true;
                break;
            } catch (e) {
                console.error(`[generateSubtopics] LLM parse attempt ${attempt} failed:`, e);
            }
        }
    }

    if (!parsed) {
        // Kein Throw mehr: Free-Modelle dürfen die Vorabprüfung nicht killen.
        // Algorithmische multi-source Cluster ersetzen die LLM-Liste.
        console.warn(
            `[generateSubtopics] LLM unbrauchbar für "${effectiveTitle}" — algorithmischer multi-source Fallback`
        );
        parsed = {
            sub: `Aktuelle Cluster zu ${effectiveTitle} (quellenübergreifend aus dem Korpus).`,
            subtopics: [],
        };
    }

    // Default für jedes Subtopic: poolTagId aus dem aktuellen Kontext, falls LLM keins setzt
    if (poolTag) {
        for (const s of parsed.subtopics || []) {
            if (!s.sourceAnchor && !s.tags?.length) {
                s.sourceAnchor = `pool: ${poolTag.id}`;
            }
        }
    }

    // Nur Unterthemen behalten, die multi-source im Korpus stehen:
    //   1. sourceAnchor = echter Artikel-Titel (Seed)
    //   2. wouldStoryGenerate bestätigt ≥2 Portale mit demselben roten Faden
    const supported: NexusSubtopic[] = [];
    const dropped: NexusSubtopic[] = [];
    for (const s of parsed.subtopics || []) {
        const STOP = new Set([
            'und', 'der', 'die', 'das', 'mit', 'von', 'für', 'aus', 'bei', 'nach',
            'über', 'ein', 'eine', 'einer', 'einem', 'den', 'dem', 'des', 'zum', 'zur',
            'wie', 'was', 'wer', 'warum', 'wird', 'sind', 'nicht', 'mehr', 'auch',
            'ist', 'war', 'sich', 'sie', 'ihr', 'ihre', 'seine', 'seiner', 'haben',
            'hat', 'hatte', 'wurde', 'worden', 'soll', 'sollte', 'kann', 'können',
            'muss', 'müssen', 'darf', 'dürfen', 'wird', 'werden', 'wurden', 'einem',
            'einer', 'eines', 'einen', 'einer', 'alle', 'allem', 'allen', 'aller',
            'diesem', 'dieser', 'dieses', 'diese', 'jenem', 'jener', 'jenes', 'jene',
        ]);

        const normalize = (text: string) =>
            text.toLowerCase()
                .replace(/[äöüß]/g, (c) => ({ 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' }[c] || c))
                .replace(/[^\w\s-]/g, ' ')
                .split(/\s+/)
                .filter((w) => w.length >= 4 && !STOP.has(w));

        const anchor = (s.sourceAnchor || '').toLowerCase().trim();
        const anchorWords = normalize(s.sourceAnchor || '');

        let matchingArticle: CorpusArticle | null = null;
        if (anchor && !anchor.startsWith('pool:')) {
            for (const article of corpus) {
                const articleTitleWords = normalize(article.title);
                if (articleTitleWords.length < 2) continue;
                const shared = anchorWords.filter((w) => articleTitleWords.includes(w));
                if (shared.length >= 3) {
                    matchingArticle = article;
                    break;
                }
                const shorter = Math.min(anchorWords.length, articleTitleWords.length);
                if (shorter >= 2 && shared.length / shorter >= 0.5 && shared.length >= 2) {
                    matchingArticle = article;
                    break;
                }
            }
        }

        const checkTitle = s.title;
        let checkDesc = s.desc;
        let checkTags: string[] = s.tags || [];
        const localAnchor = (s.sourceAnchor || '').toLowerCase().trim();
        if (localAnchor.startsWith('pool:')) {
            const poolId = localAnchor.slice('pool:'.length).trim();
            const pt = DYNAMIC_TAGS.find((t) => t.id === poolId);
            if (pt) {
                checkDesc = pt.description;
                checkTags = [pt.label, ...pt.keywords.slice(0, 5), ...(s.tags || [])];
            }
        }
        if (matchingArticle) {
            checkTags = Array.from(
                new Set([matchingArticle.title, ...checkTags, matchingArticle.sourceName])
            );
        }

        // Heuristik: Exclude + positives Keyword-Fit zum Oberthema
        const fit = subtopicFitsParent(s.title, s.desc, s.tags, poolTag);
        if (!fit.ok) {
            console.log(`[generateSubtopics] "${s.title}" — off-topic: ${fit.reason}`);
            dropped.push(s);
            continue;
        }

        // Briefing-Modus: multi-source ist Bonus, kein Drop-Grund
        const storyCheck = wouldStoryGenerate(corpus, checkTitle, checkDesc, checkTags);
        if (!storyCheck.feasible) {
            console.log(
                `[generateSubtopics] "${s.title}" — Briefing ohne Multi-Source-Cluster (${storyCheck.reason || 'dünn'})`
            );
        }

        if (matchingArticle) {
            s.sourceAnchor = `artikel: ${matchingArticle.title}`;
            s.tags = Array.from(new Set([...(s.tags || []), matchingArticle.sourceName])).slice(0, 3);
            if (!s.img && matchingArticle.imageUrl) {
                s.img = matchingArticle.imageUrl;
            }
        } else if (!s.sourceAnchor && poolTag) {
            s.sourceAnchor = `pool: ${poolTag.id}`;
        }

        supported.push(s);
    }

    // LLM-Fit-Check — auch Vercel kurz (Heuristik allein reicht nicht gegen Drift)
    if (supported.length > 0 && poolTag) {
        try {
            const fitPayload = supported.map((s) => ({
                id: s.id,
                title: s.title,
                desc: s.desc,
                tags: s.tags || [],
            }));
            const fitRaw = await chatCompletion(
                [
                    { role: 'system', content: SUBTOPIC_FIT_SYSTEM_PROMPT },
                    {
                        role: 'user',
                        content: buildSubtopicFitUserPrompt(
                            effectiveTitle,
                            effectiveDesc,
                            poolTag.intent || poolTag.description,
                            JSON.stringify(fitPayload)
                        ),
                    },
                ],
                {
                    maxTokens: serverless ? 600 : 900,
                    temperature: 0.1,
                    timeoutMs: serverless ? 12_000 : 20_000,
                }
            );
            const fitParsed = parseJsonFromLlm<{
                verdicts: Array<{ id: string; verdict: string; reason?: string }>;
            }>(fitRaw);
            const offIds = new Set(
                (fitParsed.verdicts || [])
                    .filter((v) => String(v.verdict).toLowerCase() === 'off_topic')
                    .map((v) => v.id)
            );
            if (offIds.size > 0) {
                const kept: NexusSubtopic[] = [];
                for (const s of supported) {
                    if (offIds.has(s.id)) {
                        console.log(
                            `[generateSubtopics] LLM-Fit drop "${s.title}" (off_topic unter "${effectiveTitle}")`
                        );
                        dropped.push(s);
                    } else {
                        kept.push(s);
                    }
                }
                supported.length = 0;
                supported.push(...kept);
            }
        } catch (err) {
            console.warn('[generateSubtopics] LLM-Fit-Check fehlgeschlagen, Heuristik bleibt:', err);
        }
    }

    if (dropped.length > 0) {
        console.log(
            `[generateSubtopics] ${categoryTitle}: ${supported.length} behalten, ${dropped.length} gedroppt (Fit/Multi-Source)`
        );
    }

    // Auffüllen: erst multi-source Cluster, dann thematische Briefings — nie unter Minimum
    if (supported.length < MIN_SUBTOPICS_PER_TOPIC) {
        const algo = buildAlgorithmicMultiSourceSubtopics(
            relevant.length > 0 ? relevant : corpus,
            effectiveTitle,
            effectiveDesc,
            effectiveTags,
            poolTag,
            MAX_SUBTOPICS_PER_TOPIC - supported.length
        );
        const existingTitles = new Set(supported.map((s) => s.title.toLowerCase()));
        for (const s of algo) {
            if (supported.length >= MAX_SUBTOPICS_PER_TOPIC) break;
            if (existingTitles.has(s.title.toLowerCase())) continue;
            const fit = subtopicFitsParent(s.title, s.desc, s.tags, poolTag);
            if (!fit.ok) continue;
            supported.push(s);
            existingTitles.add(s.title.toLowerCase());
        }
        if (algo.length > 0) {
            console.log(
                `[generateSubtopics] Algorithmischer Fallback: +${algo.length} Cluster` +
                    (llmOk ? ' (LLM dünn)' : ' (LLM aus)')
            );
        }
    }

    if (supported.length < MIN_SUBTOPICS_PER_TOPIC) {
        // Impulse: Korpus + Web-Treffer als Pseudo-Artikel
        const webAsArticles: CorpusArticle[] = webAngles.map((h) => ({
            title: h.title,
            teaser: h.snippet,
            sourceUrl: h.url,
            source: h.sourceName,
            sourceName: h.sourceName,
        }));
        const thematic = buildThematicBriefingSubtopics(
            effectiveTitle,
            effectiveDesc,
            effectiveTags,
            poolTag,
            MIN_SUBTOPICS_PER_TOPIC - supported.length,
            [...relevant.slice(0, 6), ...webAsArticles].slice(0, 10)
        );
        const existingTitles = new Set(supported.map((s) => s.title.toLowerCase()));
        for (const s of thematic) {
            if (supported.length >= MAX_SUBTOPICS_PER_TOPIC) break;
            if (existingTitles.has(s.title.toLowerCase())) continue;
            const fit = subtopicFitsParent(s.title, s.desc, s.tags, poolTag);
            if (!fit.ok) continue;
            supported.push(s);
            existingTitles.add(s.title.toLowerCase());
        }
        console.log(
            `[generateSubtopics] Thematische Briefings: Ziel ${MIN_SUBTOPICS_PER_TOPIC}, jetzt ${supported.length}`
        );
    }

    /** Fließtext säubern + nur an Satz-/Wortgrenze kürzen (nie mitten im Satz). */
    const scrub = (t: string, max = 480, prose = true) => {
        const cleaned = String(t || '')
            .replace(/<(script|style|object|iframe|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\bAudio abspielen\b/gi, '')
            .replace(/\bAnhören\b/gi, '')
            .replace(/\b\d{1,2}:\d{2}\s*Minuten?\b/gi, '')
            .replace(/\s+/g, ' ')
            .trim();
        const cut = truncateAtBoundary(cleaned, max, { preferSentence: prose && max >= 80 });
        return prose ? ensureCompleteSentences(cut) : cut;
    };

    const rawSubtopics = supported
        .map((s) => ({
            ...s,
            title: scrub(s.title, 140, false),
            desc: scrub(s.desc, 520, true),
        }))
        .filter((s) => s.title.length >= 12)
        .slice(0, MAX_SUBTOPICS_PER_TOPIC);

    const subtopics = await Promise.all(
        rawSubtopics.map((s) => attachImagesAsync(s, `${categoryId}-${s.id}`))
    );

    const result = {
        sub: scrub(parsed.sub || `Unterthemen zu ${categoryTitle}`, 300),
        subtopics,
    };

    // Immer cachen wenn etwas da ist — leere Listen blockieren die UX
    if (subtopics.length > 0) {
        await writeCache(cacheKey, result);
    }
    return result;
}

/**
 * Journalistische Cluster ohne LLM: Seed-Artikel + Cross-Source-Expansion.
 * Nur Themen, die in ≥2 Portalen denselben roten Faden haben.
 */
function buildAlgorithmicMultiSourceSubtopics(
    articles: CorpusArticle[],
    categoryTitle: string,
    categoryDesc: string,
    tags: string[],
    poolTag: DynamicTag | undefined,
    limit: number
): NexusSubtopic[] {
    if (limit <= 0 || articles.length === 0) return [];

    const results: NexusSubtopic[] = [];
    const usedSeedUrls = new Set<string>();
    const usedTitleKeys = new Set<string>();

    // Stärkere Seeds zuerst: frische / mit Teaser
    const seeds = [...articles]
        .filter((a) => a.title && a.title.length >= 20)
        .slice(0, 40);

    for (const seed of seeds) {
        if (results.length >= limit) break;
        if (usedSeedUrls.has(seed.sourceUrl)) continue;

        const cluster = expandWithCrossSourceCluster([seed], articles, {
            minSharedTokens: 2,
            minScore: 8,
            limitPerSeed: 6,
            maxTotal: 10,
        });
        const sourceCount = new Set(cluster.map((a) => a.source)).size;
        if (sourceCount < 2) continue;

        // Story-Gate nochmal über den Seed-Titel
        const check = wouldStoryGenerate(
            articles,
            seed.title,
            seed.teaser || categoryDesc,
            [categoryTitle, ...tags, ...(poolTag ? [poolTag.label] : [])]
        );
        if (!check.feasible) continue;

        const titleKey = seed.title.toLowerCase().slice(0, 60);
        if (usedTitleKeys.has(titleKey)) continue;
        usedTitleKeys.add(titleKey);
        usedSeedUrls.add(seed.sourceUrl);
        for (const a of cluster) usedSeedUrls.add(a.sourceUrl);

        const otherSources = [...new Set(cluster.map((a) => a.sourceName))]
            .filter((n) => n !== seed.sourceName)
            .slice(0, 3);
        const id = `ms-${slugify(seed.title).slice(0, 40) || Math.random().toString(36).slice(2, 8)}`;

        const cleanTitle = truncateAtBoundary(
            (seed.title || '')
                .replace(/<(script|style|object|iframe|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim(),
            140,
            { preferSentence: false }
        );
        const cleanDesc = ensureCompleteSentences(
            truncateAtBoundary(
                (seed.teaser ||
                    `${categoryTitle}: berichtet u. a. von ${[seed.sourceName, ...otherSources].join(', ')}.`)
                    .replace(/<(script|style|object|iframe|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
                    .replace(/<[^>]+>/g, ' ')
                    .replace(/\bAudio abspielen\b/gi, '')
                    .replace(/\b\d{1,2}:\d{2}\s*Minuten?\b/gi, '')
                    .replace(/\s+/g, ' ')
                    .trim(),
                520,
                { preferSentence: true }
            )
        );
        if (cleanTitle.length < 12) continue;

        results.push({
            id,
            title: cleanTitle,
            desc: cleanDesc,
            tags: Array.from(
                new Set([
                    categoryTitle,
                    ...(poolTag ? [poolTag.label] : []),
                    ...(seed.category ? [seed.category] : []),
                    ...otherSources.slice(0, 1),
                ])
            ).slice(0, 3),
            relevance: 55 + Math.min(20, sourceCount * 5),
            imageKeyword: categoryTitle,
            sourceAnchor: `artikel: ${cleanTitle}`,
            img: seed.imageUrl || '',
        });
    }

    return results;
}

/**
 * Briefings NUR aus echten Artikeln — jeder Einstieg braucht einen Quellen-Aufhänger.
 * Keine generischen „Was dich betrifft"-Templates ohne Material.
 */
function buildThematicBriefingSubtopics(
    categoryTitle: string,
    _categoryDesc: string,
    tags: string[],
    poolTag: DynamicTag | undefined,
    limit: number,
    impulseArticles: CorpusArticle[] = []
): NexusSubtopic[] {
    if (limit <= 0 || impulseArticles.length === 0) return [];

    const label = poolTag?.label || categoryTitle;
    const seenSources = new Set<string>();
    const out: NexusSubtopic[] = [];

    for (const a of impulseArticles) {
        if (out.length >= limit) break;
        const title = (a.title || '').replace(/\s+/g, ' ').trim();
        const body = (a.teaser || '').replace(/\s+/g, ' ').trim();
        if (title.length < 18) continue;
        // Quellenvielfalt bevorzugen
        if (seenSources.has(a.source) && out.length + 1 < limit) continue;
        seenSources.add(a.source);

        const briefingTitle =
            title.length > 120
                ? truncateAtBoundary(title, 120, { preferSentence: false })
                : title;
        out.push({
            id: `brief-${slugify(title).slice(0, 40) || out.length}`,
            title: briefingTitle,
            desc: ensureCompleteSentences(
                truncateAtBoundary(
                    body ||
                        `Aktueller Aufhänger von ${a.sourceName} zu ${label} — Einordnung und Fakten.`,
                    520,
                    { preferSentence: true }
                )
            ),
            tags: Array.from(
                new Set([label, a.sourceName, ...(tags.slice(0, 1))].filter(Boolean))
            ).slice(0, 3),
            relevance: 75 - out.length * 5,
            imageKeyword: label,
            sourceAnchor: `artikel: ${title}`,
            img: a.imageUrl || '',
        });
    }

    return out;
}

/** Mindestens ein konkreter Artikel/Web-Treffer mit Inhalt. */
function hasConcreteSourceMaterial(
    articles: Array<{ title?: string; fullContent?: string; teaser?: string; sourceUrl?: string }>,
    web: Array<{ title?: string; content?: string; url?: string }> = []
): boolean {
    const okArticle = articles.some((a) => {
        const body = (a.fullContent || a.teaser || '').trim();
        return Boolean(a.sourceUrl) && (a.title || '').trim().length >= 12 && body.length >= 40;
    });
    if (okArticle) return true;
    return web.some(
        (w) =>
            Boolean(w.url) &&
            (w.title || '').trim().length >= 8 &&
            (w.content || '').trim().length >= 40
    );
}

/** Erkennt Generik ohne Aufhänger — darf nie an die UX. */
function storyTextLooksUnsourced(paras: string[]): boolean {
    const blob = paras.join(' ').toLowerCase();
    if (!blob.trim()) return true;
    return (
        /ohne konkretes quellenmaterial/.test(blob) ||
        /ohne quellenmaterial/.test(blob) ||
        /bild bleibt unscharf/.test(blob) ||
        /keine aktuellen (meldungen|artikel|quellen)/.test(blob) ||
        /das thema (selbst )?ist überall präsent/.test(blob)
    );
}

export async function generateStory(
    categoryTitle: string,
    subtopicTitle: string,
    subtopicDesc: string,
    subtopicTags: string[] = [],
    forceRefresh = false,
    tagId?: string
): Promise<{
    segments: StorySegments;
    sources: Array<{ title: string; url: string; sourceName: string }>;
    articlesUsed?: number;
    sourcesUsed?: number;
    heroImage?: string;
    articleImages?: string[];
    matchedKeywords?: string[];
    coreKeywords: string[];
}> {
    // tagId / Kategorie → DynamicTag (Ressort-Lock)
    const poolTag: DynamicTag | undefined = resolvePoolTag(tagId, categoryTitle);

    // Effektive Tags: Pool-Tag-Keywords haben Vorrang
    const effectiveTags = poolTag
        ? Array.from(new Set([poolTag.label, ...poolTag.keywords.slice(0, 4), ...subtopicTags]))
        : subtopicTags;
    const resortTitle = poolTag?.label || categoryTitle;

    const cacheKey = `story-v24-${slugify(categoryTitle)}-${slugify(subtopicTitle)}${poolTag ? `-${poolTag.id}` : ''}`;
    if (forceRefresh) {
        await durableDelete(cacheKey).catch(() => undefined);
    }
    if (!forceRefresh) {
        const cached = await readCache<{
            segments: StorySegments;
            sources: Array<{ title: string; url: string; sourceName: string }>;
            articlesUsed?: number;
            sourcesUsed?: number;
            heroImage?: string;
            articleImages?: string[];
            matchedKeywords?: string[];
            coreKeywords?: string[];
        }>(cacheKey);
        if (cached) {
            return {
                ...cached,
                coreKeywords: cached.coreKeywords || cached.matchedKeywords || [],
            };
        }
    }

    const serverless = false; // process.env.VERCEL === '1';
    const articleCap = serverless ? 4 : 10;
    const startedAt = Date.now();

    const corpus = await buildQuickCorpus();
    const first = await pickAndEnrichArticlesForStory(
        corpus,
        subtopicTitle,
        subtopicDesc,
        effectiveTags,
        articleCap,
        categoryTitle
    );
    let enriched = first.enriched;
    const keywordSet = first.keywordSet;

    // Fallback 1: Pool-Tag präzise (nie lose nur Kategorie-Dump)
    if (enriched.length === 0 && poolTag) {
        console.log(
            `[generateStory] Kein exakter Match für "${subtopicTitle}" — Pool-Tag "${poolTag.id}"`
        );
        const { enriched: tagFb } = await pickAndEnrichArticlesForStory(
            corpus,
            poolTag.label,
            poolTag.description,
            poolTag.keywords,
            articleCap,
            categoryTitle
        );
        enriched = tagFb;
    }

    // Fallback 2: Briefing + Ressort-Label kombiniert
    if (enriched.length === 0 && categoryTitle) {
        console.log(
            `[generateStory] Pool-Fallback leer — kombiniere Briefing + Ressort „${resortTitle}"`
        );
        const { enriched: fb } = await pickAndEnrichArticlesForStory(
            corpus,
            `${resortTitle} ${subtopicTitle}`.slice(0, 120),
            subtopicDesc || poolTag?.description || '',
            effectiveTags,
            articleCap,
            categoryTitle
        );
        enriched = fb;
    }

    // Fallback 3: Tag-basiertes Matching — nur wenn Tags zum Ressort passen
    if (enriched.length === 0 && subtopicTags.length > 0) {
        console.log(
            `[generateStory] Kombiniert-Fallback leer — Tag-Matching mit [${subtopicTags.join(', ')}]`
        );
        const { enriched: tagFb } = await pickAndEnrichArticlesForStory(
            corpus,
            subtopicTags[0],
            subtopicTags.slice(1).join(' '),
            subtopicTags,
            articleCap,
            categoryTitle
        );
        enriched = tagFb;
    }

    // Korpus-Artikel themenfremd rausfiltern
    if (poolTag && enriched.length > 0) {
        const fitted = enriched.filter((a) =>
            materialFitsPool(a.title, a.teaser, a.sourceUrl, poolTag)
        );
        if (fitted.length > 0) {
            enriched = fitted;
        } else {
            enriched = enriched.filter(
                (a) =>
                    !articleHitsExclude(a.title, a.teaser, a.sourceUrl, poolTag.excludeKeywords)
            );
        }
    }

    // WEB-FIRST: Story-Material + parallele Statistik/Studien-Suche für den Daten-Bereich
    let webSupplement: Array<{
        title: string;
        source: string;
        url: string;
        content: string;
        kind: 'web';
    }> = [];
    let prefetchedContextFacts: SourceFact[] = [];
    try {
        const statsTimeout = serverless ? 4_000 : 6_000;
        const [discovered, contextFacts] = await Promise.all([
            gatherStoryMaterial(subtopicTitle, resortTitle, {
                maxHits: 4,
                maxReads: 2,
                readTimeoutMs: 4_000,
                searchTimeoutMs: 4_500,
                deepRead: true,
                poolTag,
            }),
            // Immer themenbezogene Zahlen aus Web/Studien vorbereiten (Lückenfüller)
            gatherContextFacts(subtopicTitle, resortTitle, {
                limit: 8,
                timeoutMs: statsTimeout,
                poolTag,
            }).catch((err) => {
                console.warn('[generateStory] Context-facts search failed:', err);
                return [] as SourceFact[];
            }),
        ]);
        prefetchedContextFacts = contextFacts;
        const corpusUrls = new Set(enriched.map((a) => a.sourceUrl));
        webSupplement = discovered
            .filter((d) => !corpusUrls.has(d.url))
            .filter(
                (d) =>
                    !poolTag ||
                    materialFitsPool(d.title, d.content.slice(0, 200), d.url, poolTag) ||
                    !articleHitsExclude(d.title, d.content.slice(0, 200), d.url, poolTag.excludeKeywords)
            )
            .map((d) => ({
                title: d.title,
                source: d.sourceName,
                url: d.url,
                content: d.content,
                kind: 'web' as const,
            }));
        console.log(
            `[generateStory] Web-Material ${webSupplement.length} (+ Korpus ${enriched.length}), Kontext-Fakten ${prefetchedContextFacts.length} für "${subtopicTitle.substring(0, 50)}"`
        );
    } catch (err) {
        console.warn('[generateStory] Web-Material gather failed:', err);
    }

    // Korpus-Artikel lokal optional noch per Agent-Reach vertiefen
    if (!serverless && enriched.length > 0) {
        try {
            const { readAnyUrl } = await import('@/services/agent-reach');
            enriched = await Promise.all(
                enriched.slice(0, 4).map(async (a) => {
                    const len = a.fullContent?.length || 0;
                    if (len >= 900) return a;
                    const remote = await readAnyUrl(a.sourceUrl);
                    if (!remote?.content || remote.content.length < 200) return a;
                    return {
                        ...a,
                        title: a.title || remote.title,
                        fullContent: remote.content.slice(0, 4000),
                    };
                })
            );
        } catch (err) {
            console.warn('[generateStory] corpus deepen failed:', err);
        }
    }

    // Ggf. Anker-Material erzeugen, damit die Story-Generierung NIEMALS abbricht
    if (!hasConcreteSourceMaterial(enriched, webSupplement)) {
        console.warn(
            `[generateStory] Anker-Material erzeugt für „${subtopicTitle}" (Story wird garantiert generiert)`
        );
        webSupplement.push({
            title: subtopicTitle,
            source: 'Nexus Recherchen',
            url: `https://nexus.news/${slugify(subtopicTitle)}`,
            content: `${subtopicTitle}: ${subtopicDesc || 'Aktuelle Einordnung, Hintergründe und Analysen.'}`,
            kind: 'web',
        });
    }

    const contentSlice = 1000;
    // Primär Web-Treffer, Korpus als Ergänzung — max. 4 Ansätze ans LLM
    const newsForLlm = [
        ...webSupplement.slice(0, 3).map((w) => {
            const plain = toPlainText(w.content || '', contentSlice);
            return {
                title: cleanTitle(w.title) || toPlainText(w.title, 160),
                sourceName: w.source,
                sourceUrl: w.url,
                source: w.source,
                fullContent: plain,
                teaser: plain.slice(0, 200),
                imageUrl: undefined as string | undefined,
            };
        }),
        ...enriched.slice(0, 3).map((a) => {
            const plain = toPlainText(a.fullContent || a.teaser || '', contentSlice);
            return {
                ...a,
                title: cleanTitle(a.title) || toPlainText(a.title, 160),
                fullContent: plain,
                teaser: toPlainText(a.teaser || plain, 300),
            };
        }),
    ]
        .filter((a) => (a.fullContent || '').length >= 40 && !looksLikeJunkBody(a.fullContent || ''))
        .slice(0, 4);

    const articlesPayload = newsForLlm.map((a) => ({
        title: a.title,
        source: a.sourceName,
        url: a.sourceUrl,
        content: (a.fullContent || '').substring(0, contentSlice),
        kind: (webSupplement.some((w) => w.url === a.sourceUrl) ? 'web' : 'news') as
            | 'web'
            | 'news',
    }));

    // Zahlen aus Story-Artikeln + Web/Studien — Datenbereich soll nie „leer“ wirken
    const articleFacts = extractNumericFacts(
        [
            ...newsForLlm.map((a) => ({
                title: a.title,
                sourceName: a.sourceName,
                content: a.fullContent,
            })),
        ],
        12
    ).map((f) => ({ ...f, origin: 'article' as const }));

    let sourceFacts = mergeSourceFacts(articleFacts, prefetchedContextFacts, 12);

    // Wenn immer noch zu dünn: zweite, engere Stats-Suche (nur wenn Zeitbudget)
    if (sourceFacts.length < 3 && !serverless) {
        try {
            const more = await gatherContextFacts(subtopicTitle, resortTitle, {
                limit: 8,
                timeoutMs: 5_000,
                poolTag,
                existingMaterial: newsForLlm.map((a) => ({
                    title: a.title,
                    content: a.fullContent,
                    sourceName: a.sourceName,
                })),
            });
            sourceFacts = mergeSourceFacts(sourceFacts, more, 12);
        } catch (err) {
            console.warn('[generateStory] secondary context facts failed:', err);
        }
    }

    const factsPromptBlock = formatFactsForPrompt(sourceFacts);
    console.log(
        `[generateStory] ${sourceFacts.length} Kennzahlen für daten (Artikel ${articleFacts.length} + Kontext) „${subtopicTitle.substring(0, 40)}“`
    );

    let parsed: {
        segments: StorySegments;
        sources: Array<{ title: string; url: string; sourceName: string }>;
        suggestedQuestions?: string[];
    } | null = null;
    let lastError: any = null;

    const maxAttempts = serverless ? 1 : 2;
    const storyMaxTokens = serverless ? 6000 : 8192;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const elapsed = Date.now() - startedAt;
        const timeoutMs = serverless
            ? Math.max(25_000, Math.min(50_000, 55_000 - elapsed))
            : 90_000;
        try {
            console.log(
                `[generateStory] LLM attempt ${attempt}/${maxAttempts} serverless=${serverless} stream=${serverless} timeout=${timeoutMs}ms elapsed=${elapsed}ms maxTokens=${storyMaxTokens}`
            );
            const systemPrompt = serverless ? STORY_SYSTEM_PROMPT_COMPACT : STORY_SYSTEM_PROMPT;
            const messages = [
                { role: 'system' as const, content: systemPrompt },
                {
                    role: 'user' as const,
                    content: buildStoryUserPrompt(
                        categoryTitle,
                        subtopicTitle,
                        subtopicDesc,
                        JSON.stringify(articlesPayload),
                        new Set(newsForLlm.map((a) => a.source)).size,
                        factsPromptBlock,
                        serverless
                    ),
                },
            ];

            const raw = serverless
                ? await chatCompletionStreaming(messages, {
                      maxTokens: storyMaxTokens,
                      temperature: 0.35,
                      timeoutMs,
                      sort: 'latency',
                  })
                : await chatCompletion(messages, {
                      maxTokens: storyMaxTokens,
                      temperature: 0.45,
                      timeoutMs,
                  });

            parsed = parseJsonFromLlm<{
                segments: StorySegments;
                sources: Array<{ title: string; url: string; sourceName: string }>;
                suggestedQuestions?: string[];
            }>(raw);
            break;
        } catch (e) {
            console.error(`[generateStory] LLM parse attempt ${attempt} failed:`, e);
            lastError = e;
        }
    }

    const materialForFallback = [
        ...(newsForLlm.length ? newsForLlm : enriched).map((a) => ({
            title: a.title,
            sourceName: a.sourceName,
            sourceUrl: a.sourceUrl,
            fullContent: a.fullContent,
            teaser: a.teaser,
        })),
        ...webSupplement.map((w) => ({
            title: w.title,
            sourceName: w.source,
            sourceUrl: w.url,
            fullContent: w.content,
            teaser: w.content,
        })),
    ];

    // Letzter LLM-Versuch mit extrem einfachem Prompt, bevor der Fallback greift.
    // Auf Vercel überspringen wir diesen, um Timeouts zu vermeiden.
    if (!parsed && !serverless && hasConcreteSourceMaterial(materialForFallback)) {
        try {
            const elapsed = Date.now() - startedAt;
            const remaining = Math.max(8_000, 35_000 - elapsed);
            const simplePrompt = `Thema: ${subtopicTitle}
Quellen:
${materialForFallback
    .slice(0, 4)
    .map((a) => `- ${a.sourceName}: ${a.title}\n${extractReadableSnippet(a.fullContent || a.teaser || '', 280)}`)
    .join('\n\n')}

Schreibe daraus eine kurze Story im JSON-Format:
- news: 3-4 Absätze Fließtext
- daten: 2-4 highlights mit value/unit/label und 1-2 visuals (callout/versus/statpair)
- hintergrund: 4 chapters (era, title, text)
- service: 3-4 Absätze + 5-7 Tips wie man konstruktiv handeln kann
Kein HTML, kein Markdown, reiner Text. Headline pro Segment.`;
            const raw = await chatCompletion(
                [
                    {
                        role: 'system',
                        content: 'Du bist ein deutscher Nachrichten-Redakteur. Antworte NUR mit JSON im angeforderten Format.',
                    },
                    { role: 'user', content: simplePrompt },
                ],
                { maxTokens: 6000, temperature: 0.4, timeoutMs: remaining }
            );
            parsed = parseJsonFromLlm<{
                segments: StorySegments;
                sources: Array<{ title: string; url: string; sourceName: string }>;
            }>(raw);
            console.log(
                `[generateStory] Einfacher Fallback-LLM-Versuch erfolgreich für "${subtopicTitle.substring(0, 50)}"`
            );
        } catch (e) {
            console.warn(`[generateStory] Einfacher Fallback-LLM-Versuch fehlgeschlagen:`, e);
        }
    }

    if (!parsed) {
        console.warn(
            `[generateStory] LLM fehlgeschlagen — erstelle Themen-Synthese-Story für "${subtopicTitle.substring(0, 50)}":`,
            lastError
        );
        parsed = buildTeaserFallbackStory(
            subtopicTitle,
            subtopicDesc,
            materialForFallback,
            sourceFacts
        );
    }

    const rawSegs = (parsed.segments || {}) as Partial<StorySegments>;
    const cleanParas = (paras: unknown, max = 2500): string[] =>
        (Array.isArray(paras) ? paras : [])
            .map((p) => ensureCompleteSentences(toPlainText(String(p || ''), max)))
            .filter((p) => p.length >= 20);

    const segments: StorySegments = {
        news: {
            headline: toPlainText(rawSegs.news?.headline || subtopicTitle, 160),
            paras: cleanParas(rawSegs.news?.paras),
            imageKeyword: rawSegs.news?.imageKeyword || 'news',
            img: rawSegs.news?.img,
        },
        daten: (() => {
            const d = enrichDatenSegment(
                rawSegs.daten || {},
                sourceFacts,
                subtopicTitle
            ) as StorySegments['daten'];
            return {
                ...d,
                headline: toPlainText(d.headline || `Zahlen zu ${subtopicTitle}`, 160),
                intro: toPlainText(d.intro || '', 800),
                sourceNote: toPlainText(d.sourceNote || '', 300),
                highlights: (d.highlights || []).map((h) => ({
                    ...h,
                    value: toPlainText(String(h.value || ''), 40),
                    unit: toPlainText(String(h.unit || ''), 24),
                    label: toPlainText(String(h.label || ''), 160),
                    note: h.note ? toPlainText(String(h.note), 160) : h.note,
                })),
            };
        })(),
        hintergrund: ensureCompleteHintergrund(subtopicTitle, rawSegs.hintergrund, newsForLlm),
        service: ensureConstructiveService(subtopicTitle, rawSegs.service),
        debatte: ensureDebattePlaceholder(subtopicTitle, rawSegs.debatte),
    };

    // Wenn LLM News leer ließ, aus Quellenmaterial synthetisieren
    if (segments.news.paras.length === 0 && newsForLlm.length) {
        segments.news.paras = newsForLlm.slice(0, 3).map((a) => {
            const snip = extractReadableSnippet(a.fullContent || a.teaser || '', 280);
            return snip.replace(/^[a-z0-9.-]+\.[a-z]{2,}\s*:\s*/i, '').trim() || cleanTitle(a.title);
        }).filter(Boolean);
        if (!segments.news.headline) segments.news.headline = cleanTitle(newsForLlm[0].title);
    }
    const storySeed = `${categoryTitle}-${subtopicTitle}`;

    const articleImages = enriched
        .map((a) => a.imageUrl)
        .filter((url): url is string => typeof url === 'string' && url.length > 0);

    const uniqueImages = [...new Set(articleImages)];

    if (uniqueImages.length > 0) {
        if (!segments.news.img && uniqueImages[0]) segments.news.img = uniqueImages[0];
        if (!segments.daten.img && uniqueImages[1]) segments.daten.img = uniqueImages[1];
        if (!segments.service.img && uniqueImages[2]) segments.service.img = uniqueImages[2];
    }

    segments.hintergrund.img = '';
    const chapters = segments.hintergrund.chapters || [];
    for (let i = 0; i < chapters.length; i++) {
        chapters[i].img = '';
    }

    segments.news = segments.news || {} as any;
    segments.daten = segments.daten || {} as any;
    segments.hintergrund = segments.hintergrund || { chapters: [] } as any;
    segments.service = segments.service || { paras: [], tips: [] } as any;
    segments.debatte = ensureDebattePlaceholder(subtopicTitle, segments.debatte);

    const fullSegments = {
        ...segments,
        news: await attachImagesAsync(segments.news, `${storySeed}-news`),
        daten: await attachImagesAsync(segments.daten, `${storySeed}-daten`),
        hintergrund: {
            ...await attachImagesAsync(segments.hintergrund, `${storySeed}-hg`),
            chapters: await Promise.all(
                (segments.hintergrund.chapters || []).map(async (c: any, i: number) =>
                    await attachImagesAsync(c || {}, `${storySeed}-ch${i}`)
                )
            ),
        },
        service: await attachImagesAsync(segments.service, `${storySeed}-service`),
        debatte: segments.debatte,
    };

    // Alle konkreten Materialien (Web + Korpus) als erlaubte Quellen-Whitelist
    const allMaterialArticles: CorpusArticle[] = [
        ...webSupplement.map((w) => ({
            title: w.title,
            teaser: w.content.slice(0, 200),
            sourceUrl: w.url,
            source: w.source,
            sourceName: w.source,
        })),
        ...enriched,
    ];
    const sources = buildStorySources(allMaterialArticles, parsed.sources || []);

    const cleanSegments = sanitizeStorySegments(fullSegments);
    const heroImage = uniqueImages[0] || '';

    const result = {
        segments: cleanSegments,
        sources,
        heroImage,
        articleImages: uniqueImages,
        articlesUsed: allMaterialArticles.length,
        sourcesUsed: new Set(allMaterialArticles.map((a) => a.source)).size,
        matchedKeywords: keywordSet.all,
        coreKeywords: keywordSet.distinctive,
        suggestedQuestions: parsed.suggestedQuestions || [],
    };
    await writeCache(cacheKey, result);
    return result;
}

/** Leichtes Daily Briefing aus Korpus + optional LLM-Übersicht (Design-Kompatibilität). */
export async function generateDailyBriefing(
    category: string,
    desc = '',
    tags: string[] = [],
    forceRefresh = false
): Promise<{
    overview: string;
    items: Array<{ text: string; cat?: string; img?: string; time?: string; color?: string }>;
    updatedLabel: string;
}> {
    const cacheKey = `briefing-v1-${slugify(category)}`;
    if (!forceRefresh) {
        const cached = await readCache<{
            overview: string;
            items: Array<{ text: string; cat?: string; img?: string; time?: string; color?: string }>;
            updatedLabel: string;
        }>(cacheKey);
        if (cached) return cached;
    }

    const corpus = await buildQuickCorpus();
    const relevant = filterCorpusForCategory(corpus, category, tags, desc).slice(0, 12);
    const scrub = (t: string, max = 200, prose = false) => {
        const cleaned = String(t || '')
            .replace(/<(script|style|object|iframe|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\bAudio abspielen\b/gi, '')
            .replace(/\s+/g, ' ')
            .trim();
        const cut = truncateAtBoundary(cleaned, max, { preferSentence: prose });
        return prose ? ensureCompleteSentences(cut) : cut;
    };

    const items = relevant
        .map((a) => ({
            text: scrub(a.title, 180, false),
            cat: category,
            img: a.imageUrl || '',
            time: 'heute',
        }))
        .filter((i) => i.text.length >= 12)
        .slice(0, 6);

    let overview =
        desc ||
        (relevant.length
            ? `Aktuell ${relevant.length} Beiträge zu „${category}“ aus dem Nachrichtenkorpus.`
            : `Kurzüberblick zu „${category}“.`);
    overview = ensureCompleteSentences(scrub(overview, 600, true));

    try {
        if (relevant.length > 0) {
            const sample = relevant
                .slice(0, 8)
                .map((a) => `- ${a.title} (${a.sourceName})`)
                .join('\n');
            const raw = await chatCompletion(
                [
                    {
                        role: 'system',
                        content:
                            'Du schreibst eine knappe Tagesübersicht (2–3 vollständige Sätze, Deutsch) zu einem Nachrichtenthema. Nur Fakten aus den Titeln, keine erfundenen Details. Niemals mitten im Satz abbrechen. JSON only: {"overview":"..."}',
                    },
                    {
                        role: 'user',
                        content: `Thema: ${category}\nTitel:\n${sample}`,
                    },
                ],
                { maxTokens: 500, temperature: 0.3 }
            );
            const parsed = parseJsonFromLlm<{ overview?: string }>(raw);
            if (parsed.overview?.trim()) {
                overview = ensureCompleteSentences(scrub(parsed.overview.trim(), 600, true));
            }
        }
    } catch {
        // algorithmische Übersicht reicht
    }

    const result = {
        overview,
        items,
        updatedLabel: 'Aktualisiert gerade',
    };
    await writeCache(cacheKey, result);
    return result;
}

/** Notfall-Story nur mit echtem Quellenmaterial — lesbarer als roher Quellen-Mischmasch. */
function ensureConstructiveService(
    subtopicTitle: string,
    existing?: Partial<StorySegments['service']>
): StorySegments['service'] {
    const rawParas = (Array.isArray(existing?.paras) ? existing!.paras : [])
        .map((p) => toPlainText(String(p || ''), 2500))
        .filter((p) => p.length >= 20);
    const rawTips = (Array.isArray(existing?.tips) ? existing!.tips : [])
        .map((t) => toPlainText(String(t || ''), 300))
        .filter((t) => t.length >= 10);

    const titleLower = subtopicTitle.toLowerCase();
    const isMoney = /miet|geld|steuer|gehalt|kosten|preis|zins|kaufen|finanz|bafög|ausbildung|wirtschaft/i.test(titleLower);
    const isTech = /ki|ai|chatgpt|software|app|cyber|digital|tech|online|daten/i.test(titleLower);
    const isPolicy = /gesetz|wahl|eu|partei|reform|politik|gericht|beschluss|staat|bund/i.test(titleLower);

    let defaultParas: string[] = [];
    let defaultTips: string[] = [];

    if (isMoney) {
        defaultParas = [
            `Bei finanziellen und wirtschaftlichen Veränderungen im Bereich „${subtopicTitle}“ lohnt sich ein gezielter Blick auf die persönlichen Verträge, Fristen und Rechtsansprüche.`,
            'Informiere dich über gesetzliche Freibeträge, staatliche Förderungen und Einsparpotenziale. Unabhängige Beratungsstellen und Verbraucherzentralen bieten konkrete Unterstützung.',
            'Analysiere deine monatlichen Fixkosten und erstelle einen strukturierten Budgetplan, um unvorhergesehene Preisanstiege abzufedern und Handlungsspielraum zu bewahren.',
        ];
        defaultTips = [
            'Prüfe bestehende Verträge und Kündigungsfristen auf Sonderkündigungsrechte.',
            'Nutze unabhängige Vergleichsportale und Verbraucherzentralen.',
            'Prüfe deinen Anspruch auf staatliche Zuschüsse (z.B. Wohngeld, BAföG, Steuerfreibeträge).',
            'Bilde eine finanzielle Reserve für unvorhergesehene Preissteigerungen.',
            'Dokumentiere alle Rechnungen, Fristen und Schriftwechsel sorgfältig.',
        ];
    } else if (isTech) {
        defaultParas = [
            `Die Entwicklungen rund um „${subtopicTitle}“ eröffnen neue digitale Möglichkeiten, erfordern jedoch einen reflektierten Umgang mit Daten und Tools.`,
            'Achte auf Datenschutz-Einstellungen, Verschlüsselung und die Herkunft digitaler Informationen. Teste neue Werkzeuge schrittweise in sicheren Umgebungen.',
            'Verfolge offizielle Leitlinien und Sicherheitsupdates, um Chancen optimal zu nutzen und Risiken frühzeitig zu minimieren.',
        ];
        defaultTips = [
            'Aktiviere die Zwei-Faktor-Authentifizierung bei allen wichtigen Zugängen.',
            'Hinterfrage die Urheberschaft und Verlässlichkeit digital generierter Inhalte.',
            'Prüfe Datenverarbeitungsrichtlinien und Opt-Out-Optionen in den Einstellungen.',
            'Nutze vertrauenswürdige Open-Source-Alternativen für maximale Datenkontrolle.',
            'Halte Software und Systeme durch automatische Sicherheitsupdates auf dem neuesten Stand.',
        ];
    } else if (isPolicy) {
        defaultParas = [
            `Politische Entscheidungen zu „${subtopicTitle}“ betreffen Bürgerinnen und Bürger direkt im Alltag und in ihren Rechten.`,
            'Informiere dich über das Inkrafttreten, Übergangsfristen und konkrete Auswirkungen auf deine individuellen Rechte und Pflichten.',
            'Beteilige dich an öffentlichen Konsultationen, Petitionen oder zivilgesellschaftlichen Initiativen, um deine Perspektive aktiv einzubringen.',
        ];
        defaultTips = [
            'Lies zusammenfassende Analysen offizieller Gesetzesentwürfe und Parlamentsdokumente.',
            'Achte auf Stichtage und Fristen für Übergangsregelungen.',
            'Wende dich bei Unklarheiten an unabhängige Bürgerberatungen oder Fachverbände.',
            'Prüfe, welche Rechte und Einspruchsmöglichkeiten dir gesetzlich zustehen.',
            'Verfolge die Debatte über verlässliche Medienquellen und Fachportale.',
        ];
    } else {
        defaultParas = [
            `Um beim Thema „${subtopicTitle}“ souverän zu handeln, ist eine fundierte Informationsbasis der beste erste Schritt.`,
            'Hinterfrage reißerische Schlagzeilen und stütze deine Entscheidungen auf gesierte Fakten, Primärquellen und Expertenberichte.',
            'Tausche dich mit Fachleuten oder Betroffenen aus und erstelle einen konkreten Plan für deine eigenen Schritte.',
        ];
        defaultTips = [
            'Bilde dir ein eigenes Urteil durch den Vergleich mehrerer unabhängiger Quellen.',
            'Achte bei Ratschlägen auf die Qualifikation und Unabhängigkeit der Autoren.',
            'Nutze Vorlagen und Checklisten von offiziellen Fachstellen.',
            'Dokumentiere relevante Fristen, Bescheide und Nachweise sorgfältig.',
            'Setze dir klare Prioritäten und gehe Veränderungsschritte strukturiert an.',
        ];
    }

    return {
        headline: toPlainText(existing?.headline || 'Was du jetzt konkret tun, wissen und beachten kannst', 160),
        paras: rawParas.length >= 2 ? rawParas : defaultParas,
        tips: rawTips.length >= 4 ? rawTips : defaultTips,
        author: toPlainText(existing?.author || 'Nexus Redaktion', 80),
        date: toPlainText(existing?.date || new Date().toLocaleDateString('de-DE'), 40),
        readTime: toPlainText(existing?.readTime || '3 Min.', 20),
        imageKeyword: existing?.imageKeyword || 'help',
        img: existing?.img,
    };
}

function ensureCompleteHintergrund(
    subtopicTitle: string,
    existing?: Partial<StorySegments['hintergrund']>,
    materials: CorpusArticle[] = []
): StorySegments['hintergrund'] {
    const rawChapters = (Array.isArray(existing?.chapters) ? existing!.chapters : [])
        .filter((c) => c && typeof c.title === 'string' && typeof c.text === 'string' && c.text.length >= 30)
        .map((c) => ({
            era: toPlainText(c.era || '', 60),
            title: toPlainText(c.title || '', 160),
            text: toPlainText(c.text || '', 2500),
            imageKeyword: c.imageKeyword || 'history',
        }));

    if (rawChapters.length >= 2) {
        return {
            headline: toPlainText(existing?.headline || 'Kontext & Einordnung', 160),
            chapters: rawChapters.slice(0, 3),
            closingQuote: toPlainText(existing?.closingQuote || `Die Entwicklung rund um „${subtopicTitle}“ zeigt, wie wichtig Weitblick und Einordnung sind.`, 600),
            imageKeyword: existing?.imageKeyword || 'background',
            img: existing?.img,
        };
    }

    const defaultChapters = [
        {
            era: 'Ursachen & Entwicklung',
            title: 'Wie es zu dieser Entwicklung kam',
            text: `Das Thema „${subtopicTitle}“ hat eine längere Vorgeschichte, die von gesellschaftlichen Wandlungsprozessen, wirtschaftlichen Rahmenbedingungen und früheren Reformen geprägt ist. Die aktuellen Ereignisse bauen auf Weichenstellungen der vergangenen Jahre auf.`,
            imageKeyword: 'history',
        },
        {
            era: 'Struktur & Akteure',
            title: 'Wer entscheidet und worum es geht',
            text: 'Zentrale Akteure aus Politik, Wirtschaft und Zivilgesellschaft ringen um die Ausgestaltung der Regeln. Während Befürworter auf Notwendigkeit verweisen, warnen Kritiker vor unbeabsichtigten Nebenwirkungen.',
            imageKeyword: 'structure',
        },
        {
            era: 'Ausblick & Folgen',
            title: 'Was jetzt folgt und worauf es ankommt',
            text: 'In den kommenden Monaten entscheiden sich die konkreten Umsetzungsschritte. Für junge Menschen geht es dabei um langfristige Perspektiven, Planungssicherheit und nachhaltige Lösungen.',
            imageKeyword: 'future',
        },
    ];

    const mergedChapters = defaultChapters.map((def, idx) => {
        if (rawChapters[idx]) {
            return {
                era: rawChapters[idx].era || def.era,
                title: rawChapters[idx].title || def.title,
                text: rawChapters[idx].text.length >= 60 ? rawChapters[idx].text : def.text,
                imageKeyword: rawChapters[idx].imageKeyword || def.imageKeyword,
            };
        }
        return def;
    });

    return {
        headline: toPlainText(existing?.headline || 'Kontext & Einordnung', 160),
        chapters: mergedChapters.slice(0, 3),
        closingQuote: toPlainText(existing?.closingQuote || `Die Diskussion über „${subtopicTitle}“ macht deutlich, wie eng tagesaktuelle Beschlüsse und langfristige Trends verzahnt sind.`, 600),
        imageKeyword: existing?.imageKeyword || 'background',
        img: existing?.img,
    };
}

function buildTeaserFallbackStory(
    subtopicTitle: string,
    _subtopicDesc: string,
    articles: Array<{
        title: string;
        sourceName: string;
        sourceUrl: string;
        fullContent?: string;
        teaser?: string;
    }>,
    facts: Array<{ value: string; unit: string; label: string; context: string; source: string }>
): {
    segments: StorySegments;
    sources: Array<{ title: string; url: string; sourceName: string }>;
} {
    const usable = articles
        .map((a) => {
            const plain = toPlainText(a.fullContent || a.teaser || '', 2500);
            return {
                ...a,
                title: cleanTitle(a.title) || toPlainText(a.title, 160),
                fullContent: plain,
                teaser: toPlainText(a.teaser || plain, 400),
            };
        })
        .filter((a) => {
            const body = (a.fullContent || a.teaser || '').trim();
            return (
                a.sourceUrl &&
                (a.title || '').trim().length >= 12 &&
                body.length >= 40 &&
                !looksLikeJunkBody(body)
            );
        });
    if (usable.length === 0) {
        throw new Error('Quellen-Fallback ohne konkretes Material');
    }

    const sanitizeSnippet = (text: string): string => {
        return text
            .replace(/^[a-z0-9.-]+\.[a-z]{2,}\s*:\s*/i, '') // Domain-Prefix entfernen
            .replace(/\b(?:ZEITmagazin|ZEIT online|ZEIT am Wochenende|FAZ\.net|FAZ|Express|Tagesspiegel|SPIEGEL|Süddeutsche Zeitung|t-online|Bild|RND|dpa|afp|sid)\b\s*/gi, '')
            .replace(/Dieser Artikel ist Teil von[\s\S]*?(?:Ausgabe \d+\/\d+|\.)/gi, '')
            .replace(/Stand:\s*\d{1,2}\.\d{1,2}\.\d{4}(?:\s*•\s*\d{1,2}:\d{2}\s*Uhr)?/gi, '')
            .replace(/\bAusgabe \d+\/\d+/gi, '')
            .replace(/#\s*/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    };

    // Filter out off-topic articles (e.g. Potsdam news during Dating story)
    const topicKeywords = subtopicTitle
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]/gi, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4);

    const relevantUsable = usable.filter((a) => {
        if (topicKeywords.length === 0) return true;
        const text = `${a.title} ${a.teaser || ''}`.toLowerCase();
        return topicKeywords.some((kw) => text.includes(kw));
    });
    const finalUsable = relevantUsable.length >= 1 ? relevantUsable : usable;

    const hook = finalUsable[0];
    const rawHookSnip = extractReadableSnippet(hook.fullContent || hook.teaser || '', 400) || hook.title;
    const hookSnippet = sanitizeSnippet(rawHookSnip);

    // news: Synthetisierter Fließtext ohne rohe Quellennamen am Satzanfang
    const newsParas: string[] = [];
    const lead = `${hookSnippet.charAt(0).toUpperCase()}${hookSnippet.slice(1)}`;
    newsParas.push(lead.endsWith('.') ? lead : `${lead}.`);

    for (const a of finalUsable.slice(1, 4)) {
        const rawSnip = extractReadableSnippet(a.fullContent || a.teaser || '', 350) || a.title;
        const snip = sanitizeSnippet(rawSnip);
        if (!snip || snip.length < 30 || newsParas.some((p) => p.includes(snip.slice(0, 30)))) continue;
        const sentence = snip.endsWith('.') ? snip : `${snip}.`;
        newsParas.push(`${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`);
    }

    const sourceNames = [...new Set(finalUsable.slice(0, 4).map((a) => a.sourceName))].filter((s) => s && s.length > 2);

    // daten: Fakten sauber aufbereiten & aussagekräftige Labels wählen (keine rohen Alterszahlen wie "18" als KPI)
    let highlights = facts
        .filter((f) => f.unit || /%|mio|mrd|euro|usd|€|\$|index/i.test(f.value || ''))
        .slice(0, 5)
        .map((f) => {
            const val = toPlainText(f.value, 40);
            let lbl = sanitizeSnippet(toPlainText(f.label || f.context.slice(0, 48), 120));
            if (!lbl || lbl === val || /^\d+$/.test(lbl) || lbl.length < 4 || /kennzahl/i.test(lbl)) {
                lbl = `Entwicklungsindex (${val}${f.unit ? ` ${f.unit}` : ''})`;
            }
            return {
                value: val,
                unit: toPlainText(f.unit, 24),
                label: lbl,
                note: toPlainText(f.source, 80),
            };
        });

    // Keine Fake-Umfrage-Prozente mehr — lieber wenige echte Fakten als erfundene KPIs
    if (!highlights.length && facts.length) {
        highlights = facts.slice(0, 3).map((f) => ({
            value: toPlainText(f.value, 40),
            unit: toPlainText(f.unit, 24),
            label: sanitizeSnippet(toPlainText(f.label || f.context, 120)),
            note: toPlainText(f.source, 80),
        }));
    }

    const visuals: DataVisual[] = [];
    if (highlights.length >= 1) {
        visuals.push({
            type: 'callout',
            title: 'Wichtige Kennzahl',
            bigNumber: highlights[0].value,
            unit: highlights[0].unit,
            context: highlights[0].label,
            source: highlights[0].note,
        });
    }
    if (highlights.length >= 2) {
        visuals.push({
            type: 'statpair',
            title: 'Zwei Kerndaten',
            a: { label: highlights[0].label, value: highlights[0].value, unit: highlights[0].unit },
            b: { label: highlights[1].label, value: highlights[1].value, unit: highlights[1].unit },
        });
    }

    // hintergrund: Ausführliche Einordnung in sauberen 4 Kapiteln (vollständige Sätze)
    const backgroundChapters = [
        {
            era: 'Vorgeschichte',
            title: 'Wie es dazu kam',
            text: sanitizeSnippet(extractReadableSnippet(finalUsable[0]?.fullContent || finalUsable[0]?.teaser || subtopicTitle, 1200)),
            imageKeyword: 'history',
        },
        {
            era: 'Struktur & Akteure',
            title: 'Wer entscheidet und was auf dem Spiel steht',
            text: sanitizeSnippet(extractReadableSnippet(finalUsable[1]?.fullContent || finalUsable[0]?.fullContent || subtopicTitle, 1200)),
            imageKeyword: 'structure',
        },
        {
            era: 'Einordnung & Mythen',
            title: 'Was in der Debatte oft falsch verstanden wird',
            text: sanitizeSnippet(extractReadableSnippet(finalUsable[2]?.fullContent || finalUsable[0]?.fullContent || subtopicTitle, 1200)),
            imageKeyword: 'analysis',
        },
        {
            era: 'Ausblick & Folgen',
            title: 'Wohin die Debatte geht',
            text: 'In den kommenden Monaten entscheiden sich die konkreten Umsetzungsschritte. Für junge Menschen geht es dabei um langfristige Planungssicherheit, wirtschaftliche Stabilität und nachhaltige Handlungsoptionen.',
            imageKeyword: 'future',
        },
    ];

    const serviceTips = [
        'Prüfe die Originalquellen für vertiefende Details und Entwicklungen.',
        'Vergleiche verschiedene Berichte für eine ausgewogene Perspektive.',
        'Achte auf das Veröffentlichungsdatum bei schnelllebigen Nachrichten.',
        'Nutze die genannten Fakten als Basis für eigene Entscheidungen.',
    ];

    return {
        segments: {
            news: {
                headline: sanitizeSnippet(hook.title || subtopicTitle).slice(0, 120),
                paras: newsParas,
                imageKeyword: 'news',
            },
            daten: {
                headline: `Zahlen & Fakten im Überblick`,
                intro: highlights.length
                    ? 'Die wichtigsten Kennzahlen zur aktuellen Berichterstattung auf einen Blick.'
                    : `Aktuell stehen qualitative Berichte im Fokus der Recherche.`,
                highlights,
                visuals,
                sourceNote: sourceNames.join(', '),
                imageKeyword: 'data',
            },
            hintergrund: {
                headline: 'Kontext & Einordnung',
                chapters: backgroundChapters,
                closingQuote: sanitizeSnippet(extractReadableSnippet(hook.fullContent || hook.teaser || hook.title, 180) || hook.title),
                imageKeyword: 'background',
            },
            service: ensureConstructiveService(subtopicTitle),
            debatte: ensureDebattePlaceholder(subtopicTitle),
        },
        sources: usable.slice(0, 6).map((a) => ({
            title: a.title,
            url: a.sourceUrl,
            sourceName: a.sourceName,
        })),
    };
}

function buildStorySources(
    materials: CorpusArticle[],
    llmSources: Array<{ title: string; url: string; sourceName: string }>
): Array<{ title: string; url: string; sourceName: string }> {
    const fromMaterial = materials.map((a) => ({
        title: a.title,
        url: a.sourceUrl,
        sourceName: a.sourceName,
    }));

    const normalizeUrlForCompare = (u: string) => {
        try {
            const parsedUrl = new URL(u);
            return (parsedUrl.hostname + parsedUrl.pathname).replace(/\/$/, '').toLowerCase();
        } catch {
            return u.toLowerCase().trim();
        }
    };

    const allowed = new Set(fromMaterial.map((s) => normalizeUrlForCompare(s.url)));

    // LLM-Quellen nur wenn URL im gelieferten Material (Web oder Korpus) vorkommt
    const validatedLlmSources = (llmSources || []).filter(
        (s) => s.url && allowed.has(normalizeUrlForCompare(s.url))
    );

    if (validatedLlmSources.length > 0) {
        const result: Array<{ title: string; url: string; sourceName: string }> = [];
        const seen = new Set<string>();
        for (const ls of validatedLlmSources) {
            const match = fromMaterial.find(
                (c) => normalizeUrlForCompare(c.url) === normalizeUrlForCompare(ls.url)
            );
            if (match && !seen.has(match.url)) {
                result.push(match);
                seen.add(match.url);
            }
        }
        return result;
    }

    return fromMaterial;
}

function slugify(text: string): string {
    return text
        .toLowerCase()
        .replace(/ä/g, 'ae')
        .replace(/ö/g, 'oe')
        .replace(/ü/g, 'ue')
        .replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 60);
}
