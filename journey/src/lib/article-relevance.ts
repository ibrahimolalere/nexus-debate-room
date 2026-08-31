import { NEWS_SOURCES } from '@/config/news-sources';
import { TOPIC_SYNONYMS, findUeberthema } from '@/lib/topic-taxonomy';
import type { CorpusArticle, EnrichedArticle } from '@/services/news-corpus';

/** Journalistische Mindestanforderung: Stories & Unterthemen brauchen
 *  Belege aus mindestens zwei verschiedenen Portalen, die denselben roten Faden tragen. */
export const MIN_STORY_SOURCES = 2;
export const MIN_STORY_ARTICLES = 2;
export const MIN_RELEVANCE_SCORE = 12;
/** Mindest-Overlap für quellenübergreifendes Story-Clustering (geteilte Story-Tokens). */
export const MIN_CROSS_SOURCE_TOKEN_OVERLAP = 2;

const STOP_WORDS = new Set([
    'und', 'der', 'die', 'das', 'mit', 'von', 'für', 'aus', 'bei', 'nach',
    'über', 'ein', 'eine', 'einer', 'einem', 'den', 'dem', 'des', 'zum', 'zur',
    'wie', 'was', 'wer', 'warum', 'wird', 'sind', 'nicht', 'mehr', 'auch',
    'politik', 'recht', 'debatte', 'aktuell', 'daten', 'hintergrund', 'service',
    'innenpolitik', 'sozialreformen', 'demokratie', 'meinung', 'news',
    'hier', 'können', 'kann', 'sie', 'sich', 'als', 'noch', 'denen', 'konkrete',
    'thema', 'ist', 'zentral', 'online', 'nennt', 'haben', 'hat', 'war', 'wurde',
    'beim', 'sehr', 'nur', 'schon', 'diese', 'dieser', 'dieses', 'oder', 'aber',
    'wenn', 'dass', 'weil', 'durch', 'unter', 'gegen', 'ohne', 'immer', 'heute',
    'neu', 'neue', 'neuer', 'neues', 'alle', 'jede', 'jeden', 'gibt', 'gibt\'s',
    'jetzt', 'dabei', 'damit', 'dann', 'doch', 'schon', 'mal', 'ganz', 'ganze',
    'tipps', 'tipp', 'ratgeber', 'livestream', 'live', 'stream', 'video',
]);

/** Generische Begriffe — allein nicht ausreichend für Relevanz. */
const GENERIC_TERMS = new Set([
    'wohnung', 'wohnen', 'haus', 'stadt', 'land', 'deutschland', 'politik',
    'regierung', 'menschen', 'jahr', 'jahre', 'tag', 'tage', 'woche', 'news',
    'meldung', 'bericht', 'artikel', 'focus', 'zdf', 'gmx', 'kaufen', 'kauf',
    'verkauf', 'markt', 'preis', 'preise', 'steigen', 'sinken', 'neue', 'neuer',
    'sommer', 'garten', 'winter', 'herbst', 'frühling', 'fruehling',
    'monat', 'monate', 'debatte', 'debatten', 'experten', 'warnung', 'warnen',
    'könnte', 'könnten', 'besonders', 'schlimm', 'macht', 'gibt', 'sollen',
    'wollen', 'neueste', 'aktuell', 'heute', 'morgen', 'gestern', 'erklärt',
    'sagt', 'weiter', 'immer', 'schon', 'erst', 'bereits', 'neues',
]);

export interface StoryKeywordSet {
    core: string[];
    all: string[];
    phrases: string[];
    distinctive: string[];
}

export interface ArticleRelevanceScore {
    article: CorpusArticle;
    score: number;
    titleHits: number;
    coreHits: number;
    phraseHits: number;
    distinctiveHits: number;
}

const TITLE_WEIGHT = 5;
const TEASER_WEIGHT = 2;
const CONTENT_WEIGHT = 1;
const PHRASE_BONUS = 8;
const DISTINCTIVE_BONUS = 4;
const MIN_DISTINCTIVE_HITS = 1;

function decodeEntities(text: string): string {
    return text
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&auml;/g, 'ä')
        .replace(/&ouml;/g, 'ö')
        .replace(/&uuml;/g, 'ü')
        .replace(/&szlig;/g, 'ß')
        .replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c)));
}

export function normalizeSearchTerms(keywords: string[], strict = false): string[] {
    const unique = new Set<string>();
    for (const raw of keywords) {
        const k = decodeEntities(raw).toLowerCase().trim().replace(/[.:;!?„"»«]/g, '');
        if (k.length < 3) continue;
        if (STOP_WORDS.has(k)) continue;
        if (strict && k.length < 5 && !Object.keys(TOPIC_SYNONYMS).includes(k)) continue;
        unique.add(k);
    }
    return [...unique];
}

function slugFromUrl(url: string): string {
    try {
        return new URL(url).pathname.split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ') || '';
    } catch {
        return '';
    }
}

function termMatches(hay: string, term: string): boolean {
    if (!term) return false;
    if (term.length <= 5) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(^|[^a-zäöüß0-9-])${escaped}([^a-zäöüß0-9-]|$)`, 'i');
        return re.test(hay);
    }
    return hay.includes(term);
}

function isDistinctiveTerm(term: string): boolean {
    if (term.length >= 8) return true;
    if (Object.keys(TOPIC_SYNONYMS).includes(term)) return true;
    if (GENERIC_TERMS.has(term)) return false;
    return term.length >= 6;
}

function extractPhrases(title: string): string[] {
    const normalized = decodeEntities(title).toLowerCase();
    const phrases: string[] = [];

    // Zahlen-Kontext: "113 regionen", "21,4 prozent"
    const numberPhrases = normalized.match(/\d+[\d.,]*\s+(?:deutsche[nr]?|regionen|prozent|euro|mrd|millionen|milliarden)\b/g);
    if (numberPhrases) phrases.push(...numberPhrases.map((p) => p.trim()));

    // Zusammengesetzte Wörter / Eigennamen aus Titel
    const words = normalizeSearchTerms(title.split(/[\s,–/&+:()]+|\bund\b/gi), true);
    for (let i = 0; i < words.length - 1; i++) {
        const bigram = `${words[i]} ${words[i + 1]}`;
        if (bigram.length >= 10) phrases.push(bigram);
    }

    // Einzelwörter >= 10 Zeichen als Phrase
    for (const w of words) {
        if (w.length >= 10) phrases.push(w);
    }

    return [...new Set(phrases)];
}

export function buildStoryKeywordSet(
    subtopicTitle: string,
    subtopicDesc: string,
    subtopicTags: string[] = [],
    expandFn: (terms: string[]) => string[]
): StoryKeywordSet {
    const titleTerms = normalizeSearchTerms(
        subtopicTitle.split(/[\s,–/&+:()]+|\bund\b/gi),
        true
    );
    const descTerms = normalizeSearchTerms(subtopicDesc.split(/[\s,–/&+:()]+/));
    const tagTerms = normalizeSearchTerms(subtopicTags);

    const core = titleTerms.filter(isDistinctiveTerm);
    const distinctive = [...new Set([...core, ...tagTerms.filter(isDistinctiveTerm)])];
    const phrases = extractPhrases(subtopicTitle);

    const rawAll = [...titleTerms, ...descTerms, ...tagTerms];
    const all = expandFn(normalizeSearchTerms(rawAll));

    return { core, all, phrases, distinctive };
}

function scoreInField(hay: string, terms: string[], weight: number): number {
    return terms.reduce((s, t) => s + (termMatches(hay, t) ? weight : 0), 0);
}

export function scoreArticleRelevance(
    article: CorpusArticle,
    keywords: StoryKeywordSet,
    fullContent?: string
): ArticleRelevanceScore {
    const titleHay = article.title.toLowerCase();
    const teaserHay = (article.teaser || '').toLowerCase();
    const slugHay = slugFromUrl(article.sourceUrl).toLowerCase();
    const contentHay = (fullContent || '').toLowerCase().substring(0, 1500);

    let score = 0;
    let titleHits = 0;
    let coreHits = 0;
    let phraseHits = 0;
    let distinctiveHits = 0;

    for (const term of keywords.distinctive) {
        if (termMatches(titleHay, term)) {
            score += TITLE_WEIGHT + DISTINCTIVE_BONUS;
            titleHits++;
            coreHits++;
            distinctiveHits++;
        } else if (termMatches(teaserHay, term) || termMatches(slugHay, term)) {
            score += TEASER_WEIGHT + DISTINCTIVE_BONUS;
            coreHits++;
            distinctiveHits++;
        } else if (fullContent && termMatches(contentHay, term)) {
            score += CONTENT_WEIGHT;
            coreHits++;
            distinctiveHits++;
        }
    }

    for (const term of keywords.core) {
        if (keywords.distinctive.includes(term)) continue;
        if (termMatches(titleHay, term)) {
            score += TITLE_WEIGHT;
            titleHits++;
            coreHits++;
        } else if (termMatches(teaserHay, term) || termMatches(slugHay, term)) {
            score += TEASER_WEIGHT;
            coreHits++;
        } else if (fullContent && termMatches(contentHay, term)) {
            score += CONTENT_WEIGHT;
            coreHits++;
        }
    }

    for (const term of keywords.all) {
        if (keywords.core.includes(term) || keywords.distinctive.includes(term)) continue;
        if (GENERIC_TERMS.has(term)) continue;
        if (termMatches(titleHay, term)) {
            score += TITLE_WEIGHT * 0.5;
            titleHits++;
        } else if (termMatches(teaserHay, term) || termMatches(slugHay, term)) {
            score += TEASER_WEIGHT * 0.5;
        }
    }

    for (const phrase of keywords.phrases) {
        const hay = `${titleHay} ${teaserHay} ${slugHay} ${contentHay || ''}`;
        if (hay.includes(phrase)) {
            score += PHRASE_BONUS;
            phraseHits++;
        }
    }

    return { article, score, titleHits, coreHits, phraseHits, distinctiveHits };
}

function passesRelevanceThreshold(item: ArticleRelevanceScore): boolean {
    if (item.distinctiveHits >= 2) return item.score >= MIN_RELEVANCE_SCORE * 0.7;
    if (item.phraseHits >= 1 && item.distinctiveHits >= 1) {
        return item.score >= MIN_RELEVANCE_SCORE;
    }
    if (item.distinctiveHits >= MIN_DISTINCTIVE_HITS && item.titleHits >= 1) {
        return item.score >= MIN_RELEVANCE_SCORE;
    }
    if (item.distinctiveHits >= MIN_DISTINCTIVE_HITS && item.coreHits >= 2) {
        return item.score >= MIN_RELEVANCE_SCORE * 0.85;
    }
    return false;
}

/** Tier 2: verwandtes Überthema — weiterhin echte thematische Nähe nötig. */
function passesSoftThreshold(item: ArticleRelevanceScore): boolean {
    if (passesRelevanceThreshold(item)) return true;
    if (item.titleHits >= 2 && item.distinctiveHits >= 2 && item.score >= 14) return true;
    if (item.phraseHits >= 1 && item.distinctiveHits >= 2 && item.score >= 12) return true;
    return false;
}

/** Phase 1: Schnelles Matching nur auf Metadaten (Titel, Teaser, Slug). */
export function rankArticlesByMetadata(
    corpus: CorpusArticle[],
    keywords: StoryKeywordSet,
    limit = 20
): ArticleRelevanceScore[] {
    return corpus
        .map((article) => scoreArticleRelevance(article, keywords))
        .filter(passesRelevanceThreshold)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
}

// ═════════════════════════════════════════════════════════
//  JOURNALISTISCHES STORY-CLUSTERING (quellenübergreifend)
// ═════════════════════════════════════════════════════════
//
//  Idee: Ein Redakteur bündelt Meldungen, die denselben roten Faden haben —
//  gleiche Akteure, Orte, Zahlen, Ereignisse — aus VERSCHIEDENEN Portalen.
//  Kein „zweites Thema aus demselben Ressort", sondern: dieselbe Geschichte,
//  zweiter Blickwinkel.

/** Extrahiert story-spezifische Tokens (Eigennamen, Zahlen, Bigrams) aus Titel+Teaser. */
export function extractStoryTokens(article: CorpusArticle): string[] {
    const raw = decodeEntities(`${article.title} ${article.teaser || ''}`).toLowerCase();
    const tokens = new Set<string>();

    // Zahlen + Kontext: "2026", "21,4%", "850 euro"
    for (const m of raw.matchAll(/\d+[\d.,]*%?/g)) {
        if (m[0].length >= 2) tokens.add(m[0]);
    }
    for (const m of raw.matchAll(/\d+[\d.,]*\s*(?:euro|€|prozent|%|mrd|mio|millionen|milliarden|jahre?|tote|opfer)/gi)) {
        tokens.add(m[0].replace(/\s+/g, ' ').trim());
    }

    const words = normalizeSearchTerms(raw.split(/[\s,–/&+:()„"»«]+|\bund\b/gi), true)
        .filter((w) => !GENERIC_TERMS.has(w) && !STOP_WORDS.has(w));

    for (const w of words) {
        // Eigennamen / lange Begriffe tragen den roten Faden
        if (w.length >= 5) tokens.add(w);
    }

    // Bigrams aus distinktiven Wörtern (z.B. "deutschlandticket teurer", "iran angriff")
    for (let i = 0; i < words.length - 1; i++) {
        if (words[i].length < 4 || words[i + 1].length < 4) continue;
        if (GENERIC_TERMS.has(words[i]) && GENERIC_TERMS.has(words[i + 1])) continue;
        const bigram = `${words[i]} ${words[i + 1]}`;
        if (bigram.length >= 10) tokens.add(bigram);
    }

    return [...tokens];
}

function articleTextHaystack(article: CorpusArticle): string {
    return decodeEntities(
        `${article.title} ${article.teaser || ''} ${slugFromUrl(article.sourceUrl)}`
    ).toLowerCase();
}

/** Score: wie stark hängt candidate am selben roten Faden wie seed? */
export function scoreCrossSourceRelatedness(
    seed: CorpusArticle,
    candidate: CorpusArticle
): { score: number; sharedTokens: string[] } {
    if (seed.sourceUrl === candidate.sourceUrl) {
        return { score: 0, sharedTokens: [] };
    }

    const seedTokens = extractStoryTokens(seed);
    if (seedTokens.length === 0) return { score: 0, sharedTokens: [] };

    const hay = articleTextHaystack(candidate);
    const shared: string[] = [];
    let score = 0;

    for (const token of seedTokens) {
        if (token.length <= 2) continue;
        const hit = token.includes(' ')
            ? hay.includes(token)
            : termMatches(hay, token);
        if (!hit) continue;
        shared.push(token);
        // Zahlen & Bigrams sind stärkere Story-Anker
        if (/\d/.test(token)) score += 6;
        else if (token.includes(' ')) score += 5;
        else if (token.length >= 8) score += 3;
        else score += 2;
    }

    // Bonus wenn Titel-Wörter stark überlappen
    const seedTitleWords = new Set(
        normalizeSearchTerms(seed.title.split(/[\s,–/&+:()]+/), true)
            .filter((w) => w.length >= 5 && !GENERIC_TERMS.has(w))
    );
    const candTitleWords = normalizeSearchTerms(candidate.title.split(/[\s,–/&+:()]+/), true);
    let titleOverlap = 0;
    for (const w of candTitleWords) {
        if (seedTitleWords.has(w)) titleOverlap++;
    }
    if (titleOverlap >= 2) score += titleOverlap * 4;

    return { score, sharedTokens: shared };
}

export interface CrossSourceMatch {
    article: CorpusArticle;
    score: number;
    sharedTokens: string[];
    seedUrl: string;
}

/**
 * Expandiert Seed-Artikel um quellenfremde, thematisch verwandte Meldungen.
 * Journalisten-Logik: „Was berichten die anderen Portale zum gleichen Vorgang?"
 */
export function expandWithCrossSourceCluster(
    seeds: CorpusArticle[],
    corpus: CorpusArticle[],
    options?: {
        minSharedTokens?: number;
        minScore?: number;
        limitPerSeed?: number;
        maxTotal?: number;
    }
): CorpusArticle[] {
    const minShared = options?.minSharedTokens ?? MIN_CROSS_SOURCE_TOKEN_OVERLAP;
    const minScore = options?.minScore ?? 8;
    const limitPerSeed = options?.limitPerSeed ?? 5;
    const maxTotal = options?.maxTotal ?? 20;

    const result: CorpusArticle[] = [];
    const seen = new Set<string>();
    const seedSources = new Set(seeds.map((s) => s.source));

    for (const seed of seeds) {
        if (!seen.has(seed.sourceUrl)) {
            seen.add(seed.sourceUrl);
            result.push(seed);
        }
    }

    const matches: CrossSourceMatch[] = [];
    for (const seed of seeds.slice(0, 8)) {
        const perSeed: CrossSourceMatch[] = [];
        for (const candidate of corpus) {
            if (candidate.source === seed.source) continue; // andere Quelle
            if (seen.has(candidate.sourceUrl)) continue;
            const { score, sharedTokens } = scoreCrossSourceRelatedness(seed, candidate);
            if (sharedTokens.length < minShared) continue;
            if (score < minScore) continue;
            perSeed.push({ article: candidate, score, sharedTokens, seedUrl: seed.sourceUrl });
        }
        perSeed.sort((a, b) => b.score - a.score);
        matches.push(...perSeed.slice(0, limitPerSeed));
    }

    matches.sort((a, b) => b.score - a.score);
    for (const m of matches) {
        if (result.length >= maxTotal) break;
        if (seen.has(m.article.sourceUrl)) continue;
        seen.add(m.article.sourceUrl);
        result.push(m.article);
        seedSources.add(m.article.source);
    }

    return result;
}

/**
 * Zählt, aus wie vielen Quellen der Korpus Belege für ein Keyword-Set liefert
 * (nach Metadata-Ranking + Cross-Source-Expansion).
 */
export function countSupportingSources(
    corpus: CorpusArticle[],
    keywords: StoryKeywordSet,
    candidateLimit = 25
): { articles: CorpusArticle[]; sourceCount: number; sources: string[] } {
    const ranked = rankArticlesByMetadata(corpus, keywords, candidateLimit);
    const seeds = ranked.map((r) => r.article);
    if (seeds.length === 0) {
        return { articles: [], sourceCount: 0, sources: [] };
    }
    const clustered = expandWithCrossSourceCluster(seeds, corpus, {
        minSharedTokens: MIN_CROSS_SOURCE_TOKEN_OVERLAP,
        minScore: 8,
        maxTotal: 24,
    });
    // Falls Clustering nichts hinzufügt: immerhin die ranked Seeds (ggf. schon multi-source)
    const articles = clustered.length > seeds.length ? clustered : seeds;
    const sourceSet = new Set(articles.map((a) => a.source));
    return { articles, sourceCount: sourceSet.size, sources: [...sourceSet] };
}

/** Phase 2: Endauswahl — mindestens minSources verschiedene Medien wenn verfügbar. */
export function pickBestArticles(
    scored: ArticleRelevanceScore[],
    maxArticles = 7,
    maxPerSource = 2,
    minSources = MIN_STORY_SOURCES,
    minArticles = MIN_STORY_ARTICLES
): CorpusArticle[] {
    if (scored.length === 0) return [];

    const picked: CorpusArticle[] = [];
    const sourceCount = new Map<string, number>();
    const seen = new Set<string>();
    const topScore = scored[0]?.score || 0;

    const tryPick = (item: ArticleRelevanceScore, relaxScore = false) => {
        if (picked.length >= maxArticles) return false;
        if (seen.has(item.article.sourceUrl)) return false;

        const count = sourceCount.get(item.article.source) || 0;
        if (count >= maxPerSource) return false;

        if (!relaxScore) {
            if (count > 0 && item.score < topScore * 0.5) return false;
            if (item.score < topScore * 0.35) return false;
        } else if (!passesRelevanceThreshold(item)) {
            return false;
        }

        seen.add(item.article.sourceUrl);
        sourceCount.set(item.article.source, count + 1);
        picked.push(item.article);
        return true;
    };

    for (const item of scored) {
        tryPick(item, false);
    }

    const uniqueSources = () => new Set(picked.map((a) => a.source)).size;

    if (uniqueSources() < minSources || picked.length < minArticles) {
        // Suche nur nach neuen Quellen — strikt: Mindestens 50% vom Top-Score,
        // damit keine thematisch fremden Artikel reinkommen.
        const minScoreForNewSource = Math.max(MIN_RELEVANCE_SCORE, topScore * 0.5);
        for (const item of scored) {
            if (uniqueSources() >= minSources && picked.length >= minArticles) break;
            const isNewSource = !sourceCount.has(item.article.source);
            if (isNewSource && item.score >= minScoreForNewSource) tryPick(item, true);
        }
    }

    if (picked.length < minArticles) {
        for (const item of scored) {
            if (picked.length >= minArticles) break;
            tryPick(item, true);
        }
    }

    return picked;
}

/** Re-Score nach Volltext-Anreicherung — echte inhaltliche Relevanz erforderlich. */
export function rescoreEnrichedArticles(
    enriched: EnrichedArticle[],
    keywords: StoryKeywordSet
): ArticleRelevanceScore[] {
    return enriched
        .map((article) =>
            scoreArticleRelevance(article, keywords, article.fullContent)
        )
        .filter((item) => passesRelevanceThreshold(item) || hasContentEvidence(item, keywords))
        .sort((a, b) => b.score - a.score);
}

/** Zusätzliche Inhaltsprüfung: Artikel muss Kernthema im Volltext mehrfach greifen. */
function hasContentEvidence(
    item: ArticleRelevanceScore,
    keywords: StoryKeywordSet
): boolean {
    if (item.distinctiveHits >= 2 && item.score >= 10) return true;
    if (item.phraseHits >= 1 && item.distinctiveHits >= 1 && item.score >= 10) return true;
    return false;
}

/** Tier 3: Überthema-Keyword im Titel — für zweite Quelle aus anderem Portal. */
export function findSupplementalThemeArticle(
    corpus: CorpusArticle[],
    categoryTitle: string,
    excludeUrls: Set<string>,
    excludeSources: Set<string>
): CorpusArticle | null {
    const ue = findUeberthema(categoryTitle);
    if (!ue) return null;

    // Nur lange, eindeutige Stems — keine kurzen/generischen
    const stems = new Set<string>();
    for (const k of ue.keywords) {
        if (GENERIC_TERMS.has(k)) continue;
        if (k.length < 5) continue;
        stems.add(k);
    }

    let best: { article: CorpusArticle; hits: number; longHits: number } | null = null;

    for (const article of corpus) {
        if (excludeUrls.has(article.sourceUrl)) continue;
        if (excludeSources.has(article.source)) continue;

        const title = article.title.toLowerCase();
        const teaser = (article.teaser || '').toLowerCase();
        const slug = slugFromUrl(article.sourceUrl).toLowerCase();
        const combined = `${title} ${teaser} ${slug}`;

        let hits = 0;
        let longHits = 0;
        for (const stem of stems) {
            if (combined.includes(stem)) {
                hits++;
                if (stem.length >= 8) longHits++;
            }
        }
        if (hits < 2 || longHits < 1) continue;

        if (!best || longHits > best.longHits || (longHits === best.longHits && hits > best.hits)) {
            best = { article, hits, longHits };
        }
    }

    return best?.article || null;
}

/** Erweitert Keywords mit verwandten Überthema-Begriffen — nur für Soft-Fallback. */
export function expandWithRelatedTheme(
    keywordSet: StoryKeywordSet,
    categoryHint?: string
): StoryKeywordSet {
    const ue = categoryHint ? findUeberthema(categoryHint) : undefined;
    if (!ue) return keywordSet;

    const relatedTerms = ue.keywords.filter((k) => !GENERIC_TERMS.has(k) && k.length >= 6);
    return {
        ...keywordSet,
        all: [...new Set([...keywordSet.all, ...relatedTerms])],
    };
}

/** Soft-Fallback: verwandte Artikel aus demselben Überthema. */
export function rankRelatedArticles(
    corpus: CorpusArticle[],
    keywordSet: StoryKeywordSet,
    excludeUrls: Set<string>,
    limit = 10,
    excludeSources: Set<string> = new Set()
): ArticleRelevanceScore[] {
    return corpus
        .filter((a) => !excludeUrls.has(a.sourceUrl) && !excludeSources.has(a.source))
        .map((article) => scoreArticleRelevance(article, keywordSet))
        .filter(passesSoftThreshold)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
}

/** Stellt sicher, dass Kandidaten aus mindestens N verschiedenen Quellen stammen.
 *  Priorität 1: Cross-Source-Cluster (derselbe rote Faden).
 *  Priorität 2: Keyword-Treffer mit harter Score-Schwelle.
 *  Kein „irgendein Artikel aus dem Ressort" — lieber weniger als themenfremd. */
export function ensureCandidateSourceDiversity(
    candidates: CorpusArticle[],
    corpus: CorpusArticle[],
    keywordSet: StoryKeywordSet,
    minSources = MIN_STORY_SOURCES
): CorpusArticle[] {
    let result = [...candidates];
    const seenUrls = new Set(result.map((a) => a.sourceUrl));
    const usedSources = new Set(result.map((a) => a.source));

    if (usedSources.size >= minSources) return result;

    // 1) Journalistisches Clustering: verwandte Meldungen aus anderen Portalen
    const seeds = result.slice(0, 6);
    const clustered = expandWithCrossSourceCluster(seeds, corpus, {
        minSharedTokens: MIN_CROSS_SOURCE_TOKEN_OVERLAP,
        minScore: 8,
        maxTotal: 18,
    });
    for (const article of clustered) {
        if (usedSources.size >= minSources && result.length >= MIN_STORY_ARTICLES) break;
        if (seenUrls.has(article.sourceUrl)) continue;
        result.push(article);
        seenUrls.add(article.sourceUrl);
        usedSources.add(article.source);
    }

    if (usedSources.size >= minSources) return result;

    // 2) Keyword-Diversität mit strenger Schwelle
    const existingScores = result
        .map((a) => scoreArticleRelevance(a, keywordSet))
        .filter(passesRelevanceThreshold)
        .map((s) => s.score);
    const topScore = Math.max(0, ...existingScores);
    const minScoreForNew = Math.max(MIN_RELEVANCE_SCORE, topScore * 0.5);

    for (const source of NEWS_SOURCES) {
        if (usedSources.size >= minSources) break;
        if (usedSources.has(source.id)) continue;

        const best = corpus
            .filter((a) => a.source === source.id && !seenUrls.has(a.sourceUrl))
            .map((a) => scoreArticleRelevance(a, keywordSet))
            .filter(
                (item) =>
                    passesRelevanceThreshold(item) && item.score >= minScoreForNew
            )
            .sort((a, b) => b.score - a.score)[0];

        if (best) {
            result.push(best.article);
            seenUrls.add(best.article.sourceUrl);
            usedSources.add(best.article.source);
        }
    }

    // 3) Soft-Related nur wenn Score wirklich mitzieht (kein thematischer Lückenfüller)
    if (usedSources.size < minSources) {
        const supplemental = rankRelatedArticles(
            corpus,
            keywordSet,
            seenUrls,
            8,
            usedSources
        ).filter((item) => item.score >= minScoreForNew && item.distinctiveHits >= 2);
        for (const item of supplemental) {
            if (usedSources.size >= minSources) break;
            if (usedSources.has(item.article.source)) continue;
            result.push(item.article);
            seenUrls.add(item.article.sourceUrl);
            usedSources.add(item.article.source);
        }
    }

    return result;
}

/** Kategorie-Filter: gewichtetes Scoring für Überthemen. */
export function scoreForCategory(
    article: CorpusArticle,
    terms: string[]
): number {
    const titleHay = article.title.toLowerCase();
    const teaserHay = (article.teaser || '').toLowerCase();
    const slugHay = slugFromUrl(article.sourceUrl).toLowerCase();

    let score = 0;
    for (const term of terms) {
        if (GENERIC_TERMS.has(term) && term.length < 8) {
            if (termMatches(titleHay, term)) score += 1;
            continue;
        }
        if (termMatches(titleHay, term)) score += TITLE_WEIGHT;
        else if (termMatches(teaserHay, term)) score += TEASER_WEIGHT;
        else if (termMatches(slugHay, term)) score += 1;
    }
    return score;
}

export function filterArticlesForCategory(
    corpus: CorpusArticle[],
    terms: string[],
    minScore = 6,
    limit = 50
): CorpusArticle[] {
    if (terms.length === 0) return corpus.slice(0, 40);

    return corpus
        .map((article) => ({ article, score: scoreForCategory(article, terms) }))
        .filter((x) => x.score >= minScore)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.article)
        .slice(0, limit);
}
