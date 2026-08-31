/**
 * Hub-Editorial — redaktionelle Logik für die Startseite.
 *
 * Persona: 18–35, europabegeistert, will informiert sein, Trends + Alltagsdruck
 * (Wohnungsnot, Geld, Uni, Einstieg). Kein reiner Agentur-Ticker.
 *
 * Regeln:
 * - Pitch und Bild kommen IMMER vom selben Artikel
 * - Keine doppelten Titel / URLs / Bilder auf der Startseite
 * - Headline muss zur Zielgruppe passen (Youth-Score)
 */

import type { DynamicTag, TagCluster } from '@/lib/topic-taxonomy';
import type { CorpusArticle } from '@/services/news-corpus';
import {
    imageQualityScore,
    normalizeArticleImage,
    pickBestArticleImage,
} from '@/lib/article-images';

/** Redaktionelle Priorität pro Pool-Tag (1.0 = neutral). IDs = topic-taxonomy. */
export const HUB_TAG_PRIORITY: Record<string, number> = {
    'wohnen-mieten': 1.75,
    'geld-finanzen': 1.5,
    'uni-campus': 1.45,
    'karriere-einstieg': 1.45,
    'mental-health': 1.35,
    'side-hustle': 1.3,
    'wellness-selfcare': 1.15,
    'politik-junge': 1.55,
    'klima-engagement': 1.45,
    'gesellschaft-debatte': 1.25,
    'skandale-aufreger': 1.1,
    'ki-tools': 1.45,
    'creator-social': 1.25,
    'viral-trends': 1.2,
    'fyp-viral': 1.15,
    'gaming': 1.15,
    'fashion-mode': 1.15,
    'konzerte-festivals': 1.3,
    'streaming-serien': 1.15,
    'reisen-urlaub': 1.35,
    'mobilitaet': 1.45,
    'liebe-beziehung': 1.4,
    'food-trends': 1.15,
    'sport-fitness': 1.2,
    'good-news': 1.2,
};

const CLUSTER_WEIGHT: Record<TagCluster, number> = {
    'alltag-life': 1.25,
    'gesellschaft-debatte': 1.2,
    'unterwegs': 1.15,
    'pop-szene': 1.1,
};

/** Themen, die junge Leute JETZT angehen */
const YOUTH_HOOK_RE =
    /\b(miete|mieten|wohnung|wohnungsnot|wg|nebenkosten|bafög|bafoeg|studien|student|uni\b|campus|azubi|ausbildung|praktikum|berufseinstieg|gehalt|mindestlohn|inflation|deutschlandticket|öpnv|erasmus|interrail|gen z|gen-z|tiktok|instagram|creator|ki\b|chatgpt|openai|dating|tinder|bumble|beziehung|liebe|sex\b|queer|lgbt|mental|therapie|burnout|festival|konzert|gaming|esports|side.?hustle|minijob|werkstudent|karriere|bewerbung|nc\b|klausur|stipendium|e.?scooter|carsharing|klima|fridays|demo\b|wahl|erstwähler|eu\b|europa|schengen|reise|urlaub|hostel|airbnb|umwelt|nachhaltig)\b/i;

/** Institutional / Hard-News ohne Jugend-Anschluss — stark abwerten */
const BORING_ADULT_RE =
    /\b(kabinett|ministerpräsident|bundeskanzler|bundeswehr|bundesrat|aktienindex|dax.?schluss|bilanzen?|hauptversammlung|tarifabschluss|tarifverhandlung|landwirtschaftsminister|naftogaz|tanker|fregatte|bundesregierung versagt|emissionshandel|co2.?kosten spalten|frontex|schmuggler|öl.?preis|oel.?preis|preisdeckel|drohnen.?deal|selenskyj|selensky|gedenktag|opfer der klimakrise|ministerernennung|kabinettsumbildung)\b/i;

/** Europa mit Jugend-Anschluss (positiv) vs. reiner EU-Apparat */
const EUROPE_YOUTH_RE =
    /\b(erasmus|interrail|eurail|workation|eu.?job|eu.?praktikum|auslandssemester|schengen.?reise|interrail.?pass|europa.?reisen|city.?trip|hostel|ryanair|easyjet|eurowings|gen z in europa)\b/i;

const EUROPE_RE =
    /\b(eu|europa|europäisch|europaeisch|brüssel|bruessel|erasmus|interrail|eurail|schengen|eu-kommission|vonderleyen|von der leyen|binnenmarkt|eurozone)\b/i;

const LIFE_PRESSURE_RE =
    /\b(miete|mieten|wohnung|wohnungsnot|wg|nebenkosten|bafög|bafoeg|inflation|gehalt|mindestlohn|studienplatz|klausur|berufseinstieg|ausbildung|azubi|praktikum|nebenjob|energiepreis|deutschlandticket)\b/i;

const TREND_RE =
    /\b(trend|viral|tiktok|ki\b|chatgpt|ai\b|creator|gen z|gen-z|hype|influencer|openai|gaming|esports)\b/i;

export interface HubCandidate {
    tag: DynamicTag;
    matchingArticles: CorpusArticle[];
    distinctSources: Set<string>;
    count: number;
}

export interface PitchPick {
    pitch: string;
    imageUrl?: string;
    imageTitle?: string;
    sourceUrl?: string;
    /** Fingerprint for dedup */
    key: string;
}

export interface DedupPool {
    titles: Set<string>;
    urls: Set<string>;
    images: Set<string>;
    /** Soft fingerprints (shared keywords) against near-duplicate stories */
    fingerprints: Set<string>;
}

export function createDedupPool(): DedupPool {
    return { titles: new Set(), urls: new Set(), images: new Set(), fingerprints: new Set() };
}

function normTitle(t: string): string {
    return t
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/[^\p{L}\p{N}\s]/gu, '')
        .trim()
        .substring(0, 90);
}

/** Coarse story fingerprint: top content words — catches near-duplicates (DE+EN same story). */
function storyFingerprint(t: string): string {
    const stop = new Set([
        'der', 'die', 'das', 'und', 'oder', 'mit', 'von', 'für', 'fur', 'the', 'and', 'for',
        'its', 'of', 'in', 'im', 'am', 'an', 'auf', 'aus', 'zu', 'zum', 'zur', 'ein', 'eine',
        'ist', 'sich', 'dem', 'den', 'des', 'a', 'to', 'how', 'what', 'warum', 'was', 'wie',
    ]);
    const words = normTitle(t)
        .split(/\s+/)
        .filter((w) => w.length > 3 && !stop.has(w))
        .slice(0, 5)
        .sort();
    return words.join('|');
}

function normUrl(u: string): string {
    try {
        const x = new URL(u);
        return (x.origin + x.pathname).replace(/\/$/, '').toLowerCase();
    } catch {
        return (u || '').split('?')[0].toLowerCase();
    }
}

function validImage(url?: string): string | undefined {
    return normalizeArticleImage(url);
}

/** Wie stark spricht die Headline junge Leute an? */
export function youthHeadlineScore(
    article: CorpusArticle,
    tagKeywords: string[] = []
): number {
    const title = (article.title || '').replace(/\s+/g, ' ').trim();
    const teaser = (article.teaser || '').replace(/\s+/g, ' ').trim();
    const hay = `${title} ${teaser}`.toLowerCase();

    let score = 0;

    // Keyword-Hits im Titel zählen stärker als im Teaser
    let kwTitle = 0;
    let kwAny = 0;
    for (const kw of tagKeywords) {
        const k = kw.toLowerCase();
        if (!k || k.length < 3) continue;
        if (title.toLowerCase().includes(k)) kwTitle += 1;
        else if (hay.includes(k)) kwAny += 1;
    }
    score += kwTitle * 4 + Math.min(kwAny, 3) * 1.5;

    if (YOUTH_HOOK_RE.test(title)) score += 6;
    else if (YOUTH_HOOK_RE.test(teaser)) score += 2.5;

    if (LIFE_PRESSURE_RE.test(title)) score += 4;
    // Europa nur stark, wenn Jugend-Hook (Erasmus/Reisen) — nicht Frontex/Kommission
    if (EUROPE_YOUTH_RE.test(title)) score += 4;
    else if (EUROPE_RE.test(title) && YOUTH_HOOK_RE.test(title)) score += 2;
    else if (EUROPE_RE.test(title)) score += 0.3;

    if (TREND_RE.test(title)) score += 3;

    const img = normalizeArticleImage(article.imageUrl);
    if (img) score += 1.5 + Math.min(8, imageQualityScore(img) / 5);

    // Reine Amts-/Börsen-/Kriegs-Ticker ohne Youth-Hook abwerten
    if (BORING_ADULT_RE.test(title)) {
        score -= YOUTH_HOOK_RE.test(title) ? 2 : 8;
    }
    // Ukraine-Krieg / Öl / Militär ohne persönlichen Alltagsbezug
    if (/\b(ukraine|krieg|bombard|rakete|panzer|nato.?gipfel)\b/i.test(title) && !YOUTH_HOOK_RE.test(title)) {
        score -= 5;
    }

    // Sehr kurze oder Müll-Titel
    if (title.length < 18) score -= 2;
    if (/^hintergrund\b/i.test(title)) score -= 4;

    return score;
}

export function europeSignal(articles: CorpusArticle[]): number {
    let hits = 0;
    for (const a of articles.slice(0, 24)) {
        if (EUROPE_RE.test(`${a.title} ${a.teaser || ''}`)) hits += 1;
    }
    return 1 + Math.min(0.35, hits * 0.07);
}

export function lifePressureSignal(articles: CorpusArticle[]): number {
    let hits = 0;
    for (const a of articles.slice(0, 24)) {
        if (LIFE_PRESSURE_RE.test(`${a.title} ${a.teaser || ''}`)) hits += 1;
    }
    return 1 + Math.min(0.3, hits * 0.06);
}

export function trendSignal(articles: CorpusArticle[]): number {
    let hits = 0;
    for (const a of articles.slice(0, 20)) {
        if (TREND_RE.test(`${a.title} ${a.teaser || ''}`)) hits += 1;
    }
    return 1 + Math.min(0.2, hits * 0.05);
}

/** Anteil der Artikel mit Youth-Hook — dünne/irrelevante Tags absenken */
export function youthCorpusSignal(articles: CorpusArticle[]): number {
    if (!articles.length) return 0.6;
    let hits = 0;
    for (const a of articles.slice(0, 30)) {
        if (youthHeadlineScore(a) >= 4) hits += 1;
    }
    const ratio = hits / Math.min(articles.length, 30);
    // 0% youth → 0.55, 40%+ → ~1.25
    return 0.55 + Math.min(0.7, ratio * 1.4);
}

export function scoreHubCandidate(c: HubCandidate, jitter = 0.15): number {
    const base = c.distinctSources.size * 12 + Math.min(c.count, 40);
    const tagW = HUB_TAG_PRIORITY[c.tag.id] ?? 1.0;
    const clusterW = CLUSTER_WEIGHT[c.tag.cluster] ?? 1.0;
    const eu = europeSignal(c.matchingArticles);
    const life = lifePressureSignal(c.matchingArticles);
    const trend = trendSignal(c.matchingArticles);
    const youth = youthCorpusSignal(c.matchingArticles);
    const noise = 1 + (Math.random() * 2 - 1) * jitter;
    return base * tagW * clusterW * eu * life * trend * youth * noise;
}

export function rankHubCandidates(
    candidates: HubCandidate[],
    opts: { forceRefresh?: boolean } = {}
): HubCandidate[] {
    const jitter = opts.forceRefresh ? 0.28 : 0.12;
    return [...candidates]
        .map((c) => ({ c, score: scoreHubCandidate(c, jitter) }))
        .sort((a, b) => b.score - a.score)
        .map((x) => x.c);
}

/**
 * Wählt EINEN Artikel als Pitch — Bild und Headline immer vom selben Artikel.
 * Respektiert Dedup-Pool (Titel/URL/Bild).
 */
export function pickStoryPitch(
    articles: CorpusArticle[],
    fallbackLabel: string,
    opts: {
        dedup?: DedupPool;
        tagKeywords?: string[];
        /** Mindest-Youth-Score; darunter nur als letzter Fallback */
        minYouth?: number;
    } = {}
): PitchPick {
    const dedup = opts.dedup;
    const keywords = opts.tagKeywords || [];
    const minYouth = opts.minYouth ?? 4;

    // Prefer youth score, then image quality (sharp covers over logos/thumbs)
    const scored = articles
        .map((a) => ({
            a,
            s:
                youthHeadlineScore(a, keywords) +
                Math.max(0, imageQualityScore(normalizeArticleImage(a.imageUrl)) / 8),
        }))
        .sort((x, y) => y.s - x.s);

    const tryPick = (list: typeof scored, requireYouth: boolean): PitchPick | null => {
        for (const { a, s } of list) {
            if (requireYouth && s < minYouth) continue;
            const title = (a.title || '').replace(/\s+/g, ' ').trim();
            if (!title || title.length < 12) continue;
            const tKey = normTitle(title);
            const fp = storyFingerprint(title);
            const uKey = a.sourceUrl ? normUrl(a.sourceUrl) : '';
            const img = validImage(a.imageUrl);

            if (dedup) {
                if (tKey && dedup.titles.has(tKey)) continue;
                if (fp && dedup.fingerprints.has(fp)) continue;
                if (uKey && dedup.urls.has(uKey)) continue;
                if (img && dedup.images.has(img)) continue;
            }

            // Bevorzuge Artikel MIT Bild; wenn keines da, erst später
            if (!img) continue;

            return {
                pitch: title.substring(0, 110),
                imageUrl: img,
                imageTitle: title.substring(0, 140),
                sourceUrl: a.sourceUrl,
                key: tKey,
            };
        }
        // Zweiter Durchlauf: ohne Bild, aber youth-tauglich
        for (const { a, s } of list) {
            if (requireYouth && s < minYouth) continue;
            const title = (a.title || '').replace(/\s+/g, ' ').trim();
            if (!title || title.length < 12) continue;
            const tKey = normTitle(title);
            const fp = storyFingerprint(title);
            const uKey = a.sourceUrl ? normUrl(a.sourceUrl) : '';
            if (dedup) {
                if (tKey && dedup.titles.has(tKey)) continue;
                if (fp && dedup.fingerprints.has(fp)) continue;
                if (uKey && dedup.urls.has(uKey)) continue;
            }
            return {
                pitch: title.substring(0, 110),
                imageTitle: title.substring(0, 140),
                sourceUrl: a.sourceUrl,
                key: tKey,
            };
        }
        return null;
    };

    let pick = tryPick(scored, true);
    if (!pick) pick = tryPick(scored, false);

    if (!pick) {
        return { pitch: fallbackLabel, key: normTitle(fallbackLabel) };
    }

    // In Dedup-Pool eintragen
    if (dedup) {
        if (pick.key) dedup.titles.add(pick.key);
        const fp = storyFingerprint(pick.pitch);
        if (fp) dedup.fingerprints.add(fp);
        if (pick.sourceUrl) dedup.urls.add(normUrl(pick.sourceUrl));
        if (pick.imageUrl) dedup.images.add(pick.imageUrl);
    }

    return pick;
}

/**
 * Bild strikt zur Pitch-Headline: sucht den Artikel, dessen Titel den Pitch trägt.
 * Kein „irgendein Bild aus dem Tag“.
 */
export function imageForPitch(
    articles: CorpusArticle[],
    pitch: string,
    dedup?: DedupPool
): { imageUrl?: string; imageTitle?: string } {
    const p = normTitle(pitch);
    if (!p) return {};

    // 1) Titel match + best quality image
    const core = p.substring(0, 40);
    const titleMatched = articles.filter((a) => {
        const t = normTitle(a.title || '');
        return t.includes(core) || core.includes(t.substring(0, 30));
    });
    const fromTitle = pickBestArticleImage(
        titleMatched.filter((a) => {
            const img = validImage(a.imageUrl);
            return img && !(dedup?.images.has(img));
        })
    );
    if (fromTitle.imageUrl) {
        if (dedup) dedup.images.add(fromTitle.imageUrl);
        return fromTitle;
    }

    // 2) Keyword overlap + quality
    const pitchWords = p.split(/\s+/).filter((w) => w.length > 4).slice(0, 6);
    const scored = articles
        .map((a) => {
            const img = validImage(a.imageUrl);
            if (!img || dedup?.images.has(img)) return null;
            const t = normTitle(a.title || '');
            const hits = pitchWords.filter((w) => t.includes(w)).length;
            return { a, img, hits, q: imageQualityScore(img) };
        })
        .filter(Boolean) as Array<{ a: CorpusArticle; img: string; hits: number; q: number }>;
    scored.sort((x, y) => y.hits * 10 + y.q - (x.hits * 10 + x.q));
    if (scored[0] && scored[0].hits >= 2) {
        if (dedup) dedup.images.add(scored[0].img);
        return {
            imageUrl: scored[0].img,
            imageTitle: (scored[0].a.title || '').replace(/\s+/g, ' ').trim().substring(0, 140),
        };
    }

    return {};
}

/** System-Prompt: Chefredaktion Startseite — journalistisch, ausgewogen, jung + EU */
export const HUB_CURATION_SYSTEM_PROMPT = `Du bist Chefredakteur:in von Nexus und denkst wie eine junge Magazin-Redaktion (kein Agentur-Ticker, kein Boomer-Politikfeed).

ZIELGRUPPE
18–35 in DE/Europa: europafreundlich, EU-interessiert, umweltbewusst, will INFORMIERT sein.
Interessen-Mix (alle gleichwertig relevant):
• Umwelt & Klima (Alltag, Engagement, Energie, Mobilität)
• Trends (KI, Creator, Pop, Viral, Tech)
• Politik & Europa (was junge Leute betrifft, Demokratie, EU, Rechte)
• Freizeit (Reisen, Festivals, Sport, Streaming, Food)
• Liebe, Sex, Beziehung, Dating, Queer-Leben
• Alltagsdruck (Wohnen/Mieten, Geld, Uni, Karriere, Mental Health)

REDAKTIONELLE AUSGEWOGENHEIT (Pflicht-Mix für die Auswahl)
Wähle EXAKT 5 Themen so, dass die Startseite wie eine gute Zeitung wirkt:
1) mind. 1 Umwelt/Klima ODER nachhaltige Mobilität
2) mind. 1 Politik/Europa/junge Demokratie (mit Jugend-Bezug)
3) mind. 1 Trend/Pop/Tech/Creator
4) mind. 1 Freizeit ODER Liebe/Sex/Beziehung
5) mind. 1 Alltagsdruck (Wohnen, Geld, Uni, Karriere, Mental Health, Side-Hustle)
Cluster-Mix: möglichst alle 4 Cluster (alltag-life, unterwegs, pop-szene, gesellschaft-debatte) abdecken.

WAS AUF DIE STARTSEITE DARF
- Themen, bei denen ein 25-Jähriger denkt: „Das betrifft mich / meine Freunde.“
- Nur mit echten Belegen aus den gelieferten Schlagzeilen — nichts erfinden.
- Europabezug und Umwelt-Anschluss bevorzugen, WENN Belege da sind.

WAS VERBOTEN IST
- Reine Kabinetts-/Börsen-/Militär-/Amts-Ticker ohne Lebenswelt-Bezug
- Doppelte oder austauschbare Themen
- Clickbait ohne Substanz
- Nur ein Themenblock (z. B. 5× Politik)

FORMULIERUNG
- customLabel: max. 28 Zeichen, magazinig, Du-Perspektive ok
- reason: 1–2 Sätze — WARUM das HEUTE für 18–35 zählt
- evidenceTitles: 1–3 ECHTE Titel aus den Belegen

Antworte NUR mit validem JSON im verlangten Schema.`;
