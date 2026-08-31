/**
 * Dynamic-Bubbles — voll dynamische Startseite (Jugend-Problemthemen).
 *
 * Algorithmus-Hybrid:
 * 1. Algorithmische Vor-Auswahl: Pool-Tags mit multi-source Belegen (Problemthemen geboostet).
 * 2. LLM-Curation: wählt die relevantesten Alltagsthemen für 18–35
 *    (Wohnen, Geld, Reisen low-budget, Weltkonflikte im Alltag, …).
 * 3. Fallback: algorithmische Top-N, wenn LLM ausfällt.
 *
 * Keine festen Ressort-Bubbles mehr — nur dynamische Pool-Themen.
 */

/** Zielanzahl dynamischer Startseiten-Themen. */
export const HOMEPAGE_BUBBLE_TARGET = 6;
export const HOMEPAGE_BUBBLE_MAX = 8;

/** Problem-first Tags — bekommen Ranking-Boost + Prompt-Priorität. */
export const YOUTH_PROBLEM_TAG_IDS = new Set([
    'wohnen-mieten',
    'geld-finanzen',
    'reisen-urlaub',
    'mobilitaet',
    'uni-campus',
    'mental-health',
    'welt-alltag',
    'politik-junge',
    'klima-engagement',
    'side-hustle',
    'karriere-einstieg',
    'ki-tools',
    'gesellschaft-debatte',
    'liebe-beziehung',
    'food-trends',
]);

import {
    DYNAMIC_TAGS,
    CLUSTER_LABELS,
    CLUSTER_ICONS,
    CLUSTER_COLORS,
    TagCluster,
    DynamicTag,
} from '@/lib/topic-taxonomy';
import type { CorpusArticle } from '@/services/news-corpus';
import { resolveBubbleImage } from '@/lib/topic-images';

export interface BubbleResult {
    id: string;
    label: string;
    cluster: TagCluster;
    clusterLabel: string;
    icon: string;
    color: string;
    count: number;
    /** Hashtag für Frontend-Darstellung */
    hashtag: string;
    /** LLM-Begründung — warum ist das jetzt relevant für junge Leute? */
    reason?: string;
    /** Beispiel-Artikel-Titel die das Thema stützen */
    evidence: string[];
    /** Thematisch passendes Vorschaubild (Artikel oder Themen-Pool) */
    imageUrl?: string;
}

/**
 * Temporary thematic image for early bubble construction.
 * Final homepage bubbles get AI images in generateBubbles (enrichBubblesWithAiImages).
 * Do NOT prefer random article photos — they often mismatch the topic.
 */
function withBubbleImage(
    bubble: BubbleResult,
    _articles: CorpusArticle[] = [],
    _tag?: DynamicTag,
    usedUrls?: Set<string>
): BubbleResult {
    const imageUrl = resolveBubbleImage({
        id: bubble.id,
        label: bubble.label,
        reason: bubble.reason,
        preferredUrl: bubble.imageUrl,
        usedUrls,
        seed: `${bubble.id}|${bubble.label}|symbolic`,
    });
    usedUrls?.add(imageUrl);
    return { ...bubble, imageUrl };
}

interface TagCandidate {
    tag: DynamicTag;
    matchingArticles: CorpusArticle[];
    distinctSources: Set<string>;
    count: number;
}

function slugFromUrl(url: string): string {
    try {
        return new URL(url).pathname.split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ') || '';
    } catch {
        return '';
    }
}

function articleHaystack(article: CorpusArticle): string {
    const contentSnippet =
        'fullContent' in article && typeof (article as { fullContent?: string }).fullContent === 'string'
            ? String((article as { fullContent?: string }).fullContent).substring(0, 600)
            : '';
    return `${article.title} ${article.teaser} ${article.category || ''} ${slugFromUrl(article.sourceUrl)} ${contentSnippet}`.toLowerCase();
}

/** Findet alle Artikel, die zu einem Tag passen (Keyword-Match). */
function findMatchingArticles(tag: DynamicTag, corpus: CorpusArticle[]): CorpusArticle[] {
    const matches: CorpusArticle[] = [];
    for (const article of corpus) {
        const hay = articleHaystack(article);
        const hitCount = tag.keywords.reduce(
            (sum, kw) => sum + (hay.includes(kw.toLowerCase()) ? 1 : 0),
            0
        );
        if (hitCount >= 1) {
            matches.push(article);
        }
    }
    return matches;
}

/**
 * Phase 1: Algorithmische Vor-Auswahl — pro Tag im jungen Pool die passenden
 * Artikel finden und Quellen-Diversität zählen.
 *
 * Bei forceRefresh wird die Kandidaten-Reihenfolge mit Zufall durchmischt
 * (gewichtet nach Quellen-Diversität + Count), damit das LLM nicht immer
 * dieselbe Auswahl trifft.
 */
export function rankYoungTopicPool(corpus: CorpusArticle[], forceRefresh = false): TagCandidate[] {
    const candidates: TagCandidate[] = [];

    for (const tag of DYNAMIC_TAGS) {
        const matchingArticles = findMatchingArticles(tag, corpus);
        if (matchingArticles.length < 3) continue;
        const distinctSources = new Set(matchingArticles.map((a) => a.source));
        // Journalistische Regel: Trend-Bubbles brauchen Belege aus ≥2 Portalen
        if (distinctSources.size < 2) continue;
        candidates.push({
            tag,
            matchingArticles,
            distinctSources,
            count: matchingArticles.length,
        });
    }

    const problemBoost = (id: string) => (YOUTH_PROBLEM_TAG_IDS.has(id) ? 18 : 0);

    if (!forceRefresh) {
        // Leichter Jitter — Problemthemen (Wohnen, Geld, Welt im Alltag …) vorne
        return candidates.sort((a, b) => {
            const scoreA =
                a.distinctSources.size * 10 + a.count + problemBoost(a.tag.id) + Math.random() * 0.5;
            const scoreB =
                b.distinctSources.size * 10 + b.count + problemBoost(b.tag.id) + Math.random() * 0.5;
            return scoreB - scoreA;
        });
    }

    // Gewichteter Score mit Random + Problem-Boost
    return candidates
        .map((c) => ({
            candidate: c,
            score:
                (c.distinctSources.size * 10 + c.count + problemBoost(c.tag.id)) *
                (0.75 + Math.random() * 0.5),
        }))
        .sort((a, b) => b.score - a.score)
        .map((x) => x.candidate);
}

/** Baut einen kompakten Schlagzeilen-Haystack pro Tag für das LLM. */
function buildCandidateSummaries(candidates: TagCandidate[], perTag = 5): string {
    return candidates
        .map((c) => {
            const sample = c.matchingArticles
                .slice(0, perTag)
                .map(
                    (a) =>
                        `      - [${a.sourceName}] ${a.title.substring(0, 110)}`
                )
                .join('\n');
            return `[${c.tag.cluster}] ${c.tag.label} (id: ${c.tag.id})
   Pool-Beschreibung: ${c.tag.description}
   ${c.count} Artikel matchen, aus ${c.distinctSources.size} verschiedenen Quellen
   Beispiel-Schlagzeilen aus den Quellen:
${sample}`;
        })
        .join('\n\n');
}

/** System-Prompt für die LLM-Curation. */
export const BUBBLES_CURATION_SYSTEM_PROMPT = `Du bist der Trend-Curator von Nexus — einer Nachrichten-Plattform für junge, europaoffene Menschen (18-35). Du denkst wie ein Nachrichtenredakteur: Trends brauchen Belege aus mehreren Portalen, nicht nur eine Einzelmeldung.

Deine Aufgabe: Wähle aus dem JUNGEN-POOL die ${HOMEPAGE_BUBBLE_TARGET} Bubbles, die HEUTE am stärksten junge Leute in ihrem Alltag umtreiben.

PRIORITÄT — PROBLEME & ALLTAGSTHEMEN (vor Pop/Viral):
1. Wohnungsnot / Mieten / WG
2. Finanzen & Geld (Inflation, BAföG, Sparen, Nebenjob)
3. Low-Budget Reisen / günstige Mobilität
4. Weltkonflikte im Alltag (Iran, Ukraine, Nahost → Preise, Energie, Wehrpflicht, Stimmung)
5. Uni/Job-Einstieg, Mental Health, Klima im Alltag, Side-Hustles, Politik für Junge
- Pop/Viral/Gaming/Fashion nur, wenn sie heute klar stärker belegt sind als Problemthemen.

PRINZIPIEN:
- Jede Bubble muss sich für junge Leute SPÜRBAR anfühlen — nicht abstraktes Ressort, sondern „trifft meinen Alltag".
- Quellenbreite zählt: mehrere Portale = höhere Relevanz.
- Keine Bubbles ohne Belege. Reason mit Weltwissen schärfen (Semesterstart, Energiepreise, Reisezeit …).

CLUSTER:
- alltag-life | unterwegs | pop-szene | gesellschaft-debatte

REGELN:
- EXAKT ${HOMEPAGE_BUBBLE_TARGET} Bubbles zurückgeben
- Mindestens 3 verschiedene Cluster
- Pro Bubble: tagId, customLabel (optional, max 28 Zeichen, gerne problemnah z.B. „Wohnungsnot"), reason (1–2 Sätze), evidenceTitles (1–3)
- Antworte AUSSCHLIESSLICH mit validem JSON.`;

/** Baut den User-Prompt mit dem Haystack.
 *  Bei forceRefresh: zusätzliche Aufforderung, andere Themen als beim letzten Mal zu wählen.
 *  excludeTagIds: Tag-IDs die zuletzt ausgespielt wurden und beim Refresh
 *  bewusst übersprungen werden sollen. */
export function buildBubblesCurationUserPrompt(
    candidates: TagCandidate[],
    sourceCount: number,
    corpusSize: number,
    forceRefresh = false,
    excludeTagIds: Set<string> = new Set()
): string {
    const top = candidates.slice(0, 16);
    const summaries = buildCandidateSummaries(top, 4);

    const rotatedOut = excludeTagIds.size > 0
        ? `\nNICHT MEHR WÄHLEN — zuletzt auf der Startseite: ${[...excludeTagIds].join(', ')}.\nWähle ${HOMEPAGE_BUBBLE_TARGET} ANDERE Tag-IDs aus den Kandidaten.\n`
        : '';

    const refreshHint = forceRefresh
        ? `\nROTATION: Andere Bubbles als zuletzt — Quellenbreite & Alltagstreffer behalten.\n${rotatedOut}`
        : '';

    return `Gesamtbestand: ${corpusSize} Artikel aus ${sourceCount} Nachrichtenquellen.
Top-Kandidaten (Problemthemen geboostet, multi-source belegt):
${refreshHint}
${summaries}

WICHTIG:
- Wähle EXAKT ${HOMEPAGE_BUBBLE_TARGET} Bubbles für 18–35, die HEUTE im Alltag spürbar sind.
- Priorisiere: Wohnungsnot, Geld/Finanzen, Low-Budget-Trip, Weltkonflikte im Alltag, Uni/Job, Mental Health.
- Pop/Viral nur wenn klar stärker belegt als Problemthemen.
- Bevorzuge viele verschiedene Portale pro Thema.
${forceRefresh ? '- Nicht immer dieselben Top-Tags — rotieren, solange Belege reichen.' : ''}

Antwort-Schema:
{
  "bubbles": [
    {
      "tagId": "wohnen-mieten",
      "customLabel": "Wohnungsnot",
      "reason": "Mieten und WG-Suche dominieren den Alltag — mehrere Portale berichten parallel über Preise und Wohnungsmangel.",
      "evidenceTitles": ["Erstwohnung unter 600 Euro: Wo geht das?", "Mietwucher-Atlas 2026"]
    }
  ]
}`;
}

/** Formt die rohen LLM-Bubbles in BubbleResult um. */
function toBubbleFromCuration(
    tagId: string,
    customLabel: string | undefined,
    reason: string | undefined,
    evidenceTitles: string[] | undefined,
    candidate: TagCandidate | undefined,
    usedUrls?: Set<string>
): BubbleResult | null {
    const tag = DYNAMIC_TAGS.find((t) => t.id === tagId);
    if (!tag) return null;
    return withBubbleImage(
        {
            id: tag.id,
            label: customLabel?.substring(0, 40) || tag.label,
            cluster: tag.cluster,
            clusterLabel: CLUSTER_LABELS[tag.cluster],
            icon: CLUSTER_ICONS[tag.cluster],
            color: CLUSTER_COLORS[tag.cluster],
            count: candidate?.count || 0,
            hashtag: `#${tag.label.replace(/[&\s]+/g, '')}`,
            reason: reason?.substring(0, 240),
            evidence: (evidenceTitles || []).slice(0, 3).map((t) => t.substring(0, 140)),
        },
        candidate?.matchingArticles || [],
        tag,
        usedUrls
    );
}

/**
 * Berechnet die Top-4 dynamischen Bubbles (synchroner Algorithmus-Fallback).
 * LLM-Version: siehe computeDynamicBubblesAsync.
 */
export function computeDynamicBubbles(corpus: CorpusArticle[]): BubbleResult[] {
    const ranked = rankYoungTopicPool(corpus);
    const usedUrls = new Set<string>();
    if (ranked.length === 0) {
        return DYNAMIC_TAGS.slice(0, HOMEPAGE_BUBBLE_TARGET).map((tag) =>
            withBubbleImage(
                {
                    id: tag.id,
                    label: tag.label,
                    cluster: tag.cluster,
                    clusterLabel: CLUSTER_LABELS[tag.cluster],
                    icon: CLUSTER_ICONS[tag.cluster],
                    color: CLUSTER_COLORS[tag.cluster],
                    count: 0,
                    hashtag: `#${tag.label.replace(/[&\s]+/g, '')}`,
                    evidence: [],
                },
                [],
                tag,
                usedUrls
            )
        );
    }
    return fallbackBubblesFromCandidates(ranked);
}

function fallbackBubblesFromCandidates(ranked: TagCandidate[]): BubbleResult[] {
    // Algorithmischer Fallback: Top-N mit max 2 pro Cluster, mind. 3 Cluster
    const selected: TagCandidate[] = [];
    const clusterCount: Record<string, number> = {};
    const usedClusters = new Set<TagCluster>();
    const target = HOMEPAGE_BUBBLE_TARGET;
    const usedUrls = new Set<string>();

    for (const c of ranked) {
        if (selected.length >= target) break;
        if (!usedClusters.has(c.tag.cluster)) {
            selected.push(c);
            clusterCount[c.tag.cluster] = 1;
            usedClusters.add(c.tag.cluster);
        }
    }
    for (const c of ranked) {
        if (selected.length >= target) break;
        if (selected.includes(c)) continue;
        const cc = clusterCount[c.tag.cluster] || 0;
        if (cc >= 2) continue;
        selected.push(c);
        clusterCount[c.tag.cluster] = cc + 1;
    }
    for (const c of ranked) {
        if (selected.length >= target) break;
        if (selected.includes(c)) continue;
        selected.push(c);
    }

    return selected.slice(0, target).map((c) =>
        withBubbleImage(
            {
                id: c.tag.id,
                label: c.tag.label,
                cluster: c.tag.cluster,
                clusterLabel: CLUSTER_LABELS[c.tag.cluster],
                icon: CLUSTER_ICONS[c.tag.cluster],
                color: CLUSTER_COLORS[c.tag.cluster],
                count: c.count,
                hashtag: `#${c.tag.label.replace(/[&\s]+/g, '')}`,
                evidence: c.matchingArticles.slice(0, 3).map((a) => a.title.substring(0, 140)),
            },
            c.matchingArticles,
            c.tag,
            usedUrls
        )
    );
}

/** Async-Variante — wird vom Service genutzt.
 *  forceRefresh: randomisiert die Kandidaten-Reihenfolge und ermöglicht
 *  Rotation der dynamischen Bubbles zwischen Aufrufen.
 *  excludeTagIds: bei Refresh ausgeschlossene Tag-IDs (zuletzt ausgespielt);
 *  bildet den Pool so um, dass sichtbar ANDERE Themen gewählt werden. */
export async function computeDynamicBubblesAsync(
    corpus: CorpusArticle[],
    llmCurate: (
        systemPrompt: string,
        userPrompt: string,
        opts?: { temperature?: number }
    ) => Promise<string>,
    sourceCount: number,
    forceRefresh = false,
    excludeTagIds: Set<string> = new Set()
): Promise<BubbleResult[]> {
    const allRanked = rankYoungTopicPool(corpus, forceRefresh);

    if (allRanked.length === 0) {
        // Korpus dünn — keine Pool-Tags mit Belegen. Wir zeigen trotzdem die
        // thematisch passendsten Pool-Tags (mit count=0), damit die UI nie leer
        // bleibt, aber wir mischen sie anhand des verbleibenden Korpus durch.
        const usedUrls = new Set<string>();
        return DYNAMIC_TAGS.slice(0, 12)
            .filter((t) => !excludeTagIds.has(t.id))
            .concat(DYNAMIC_TAGS.filter((t) => excludeTagIds.has(t.id)))
            .slice(0, HOMEPAGE_BUBBLE_TARGET)
            .map((tag) =>
                withBubbleImage(
                    {
                        id: tag.id,
                        label: tag.label,
                        cluster: tag.cluster,
                        clusterLabel: CLUSTER_LABELS[tag.cluster],
                        icon: CLUSTER_ICONS[tag.cluster],
                        color: CLUSTER_COLORS[tag.cluster],
                        count: 0,
                        hashtag: `#${tag.label.replace(/[&\s]+/g, '')}`,
                        evidence: [],
                    },
                    [],
                    tag,
                    usedUrls
                )
            );
    }

    // Rotation: frische Tags bevorzugen — Zielanzahl steht über History
    let ranked = allRanked;
    if (excludeTagIds.size > 0) {
        const fresh = allRanked.filter((c) => !excludeTagIds.has(c.tag.id));
        ranked = fresh.length >= HOMEPAGE_BUBBLE_TARGET ? fresh : allRanked;
    }

    try {
        // Bei Refresh: mehr Kandidaten (16 statt 8) + höhere Temperature, damit
        // das LLM eine breitere Auswahl sieht und auch seltenere Themen greift.
        const top = forceRefresh ? ranked.slice(0, 16) : ranked.slice(0, 8);
        const userPrompt = buildBubblesCurationUserPrompt(top, sourceCount, corpus.length, forceRefresh, excludeTagIds);
        const raw = await llmCurate(BUBBLES_CURATION_SYSTEM_PROMPT, userPrompt, {
            temperature: forceRefresh ? 0.8 : 0.45,
        });

        const jsonStart = raw.indexOf('{');
        const jsonEnd = raw.lastIndexOf('}');
        if (jsonStart === -1 || jsonEnd === -1) {
            throw new Error('Kein JSON in LLM-Antwort');
        }
        const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1)) as {
            bubbles: Array<{
                tagId: string;
                customLabel?: string;
                reason?: string;
                evidenceTitles?: string[];
            }>;
        };

        if (!parsed.bubbles || !Array.isArray(parsed.bubbles) || parsed.bubbles.length === 0) {
            throw new Error('Leere Bubbles-Liste');
        }

        // Map: tagId → Candidate (nur über die sichtbare Auswahl)
        const candidateMap = new Map(ranked.map((c) => [c.tag.id, c]));
        const results: BubbleResult[] = [];
        const seen = new Set<string>();
        const usedClusters = new Set<TagCluster>();
        const usedUrls = new Set<string>();

        const target = HOMEPAGE_BUBBLE_TARGET;
        for (const b of parsed.bubbles) {
            if (results.length >= target) break;
            if (seen.has(b.tagId)) continue;
            if (excludeTagIds.has(b.tagId) && ranked.some((c) => !excludeTagIds.has(c.tag.id) && !seen.has(c.tag.id))) {
                continue;
            }
            const tag = DYNAMIC_TAGS.find((t) => t.id === b.tagId);
            if (!tag) continue;
            const candidate = candidateMap.get(b.tagId);
            if (!candidate) continue;
            seen.add(b.tagId);
            usedClusters.add(tag.cluster);
            const result = toBubbleFromCuration(
                b.tagId,
                b.customLabel,
                b.reason,
                b.evidenceTitles,
                candidate,
                usedUrls
            );
            if (result) results.push(result);
        }

        if (results.length < target) {
            for (const c of ranked) {
                if (results.length >= target) break;
                if (seen.has(c.tag.id)) continue;
                seen.add(c.tag.id);
                const filled = toBubbleFromCuration(c.tag.id, undefined, undefined, undefined, c, usedUrls);
                if (filled) results.push(filled);
            }
        }

        const finalClusters = new Set(results.map((r) => r.cluster));
        if (finalClusters.size < 3) {
            for (const c of ranked) {
                if (results.length >= target) break;
                if (seen.has(c.tag.id)) continue;
                if (finalClusters.has(c.tag.cluster)) continue;
                seen.add(c.tag.id);
                finalClusters.add(c.tag.cluster);
                const filled = toBubbleFromCuration(c.tag.id, undefined, undefined, undefined, c, usedUrls);
                if (filled) results.push(filled);
            }
        }

        if (results.length < target) {
            for (const c of allRanked) {
                if (results.length >= target) break;
                if (seen.has(c.tag.id)) continue;
                seen.add(c.tag.id);
                const filled = toBubbleFromCuration(c.tag.id, undefined, undefined, undefined, c, usedUrls);
                if (filled) results.push(filled);
            }
        }

        return results.slice(0, HOMEPAGE_BUBBLE_MAX);
    } catch (err) {
        console.warn('[computeDynamicBubblesAsync] LLM-Curation fehlgeschlagen, Fallback:', err);
        return fallbackBubblesFromCandidates(ranked);
    }
}

/** Früher: feste Ressort-Bubbles. Startseite ist jetzt voll dynamisch. */
export function getFixedBubbles(): Array<{ id: string; label: string; type: 'fixed' }> {
    return [];
}
