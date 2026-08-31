import { UEBERTHEMAS } from '@/lib/topic-taxonomy';
import {
    clusterCorpusByUeberthema,
    CorpusArticle,
    getCorpusSourceStats,
    sampleCorpusBalanced,
} from '@/services/news-corpus';
import { NEWS_SOURCES } from '@/config/news-sources';

export interface DerivedCategory {
    id: string;
    title: string;
    desc: string;
    relevance: number;
    tags: string[];
    articleCount: number;
    topSources: string[];
    sampleTitles: string[];
}

const THEME_DESCRIPTIONS: Record<string, string> = {
    'politik-welt': 'Demokratie, Wahlen, internationale Politik, Europa, Migration und Sicherheit.',
    'klima-umwelt': 'Klimawandel, Energiewende, Umweltschutz, Nachhaltigkeit und Extremwetter.',
    'innovation-tech': 'KI, Digitalisierung, Startups, Mobilität, Gaming und Creator Economy.',
    gesellschaft: 'Wohnen, Gesundheit, Bildung, Gesellschaft, Mental Health und Alltagsthemen.',
    'wirtschaft-finanzen': 'Wirtschaft, Börse, Tarife, Inflation, Steuern, Rente, Geldanlage und Konjunktur.',
    'sport-kultur': 'Bundesliga, EM/WM, Olympische Spiele, Kino, Musik, Literatur und Kunst.',
};

/** Wie viele Überthemen sollen pro Aufruf auf der Hauptseite gezeigt werden.
 *  Aus dem 6er-Pool rotieren wir 4 — gesteuert durch Tageszeit + Korpus-Dichte,
 *  damit sich die Startseite bei jedem Refresh leicht verändert. */
const DISPLAY_CATEGORY_COUNT = 4;
/** Seed-Zeitfenster in Minuten: alle X Minuten wechselt der Rotations-Seed,
 *  sodass die Hauptseite über den Tag hinweg unterschiedliche Kombinationen zeigt. */
const ROTATION_WINDOW_MINUTES = 180;

function topSourcesFromArticles(articles: CorpusArticle[], limit = 3): string[] {
    const counts = new Map<string, number>();
    for (const a of articles) {
        counts.set(a.sourceName, (counts.get(a.sourceName) || 0) + 1);
    }
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([name]) => name);
}

/** Sample-Titel aus verschiedenen Quellen für Diversität — nicht nur die ersten 5. */
function getDiverseSampleTitles(articles: CorpusArticle[], limit = 5): string[] {
    const bySource = new Map<string, CorpusArticle[]>();
    for (const a of articles) {
        const list = bySource.get(a.source) || [];
        list.push(a);
        bySource.set(a.source, list);
    }
    // Abwechselnd Titel aus verschiedenen Quellen wählen
    const result: string[] = [];
    const sources = [...bySource.keys()];
    let idx = 0;
    while (result.length < limit) {
        let added = false;
        for (const source of sources) {
            if (result.length >= limit) break;
            const list = bySource.get(source)!;
            if (idx < list.length) {
                result.push(list[idx].title);
                added = true;
            }
        }
        if (!added) break;
        idx++;
    }
    return result;
}

function tagsFromArticles(articles: CorpusArticle[], fallback: string[]): string[] {
    const words = new Map<string, number>();
    const stop = new Set(['und', 'der', 'die', 'das', 'mit', 'von', 'für', 'nach', 'bei', 'sich', 'nicht', 'mehr', 'auch', 'wird', 'sind', 'eine', 'einem', 'einer', 'den', 'dem', 'des', 'aus', 'über', 'wie', 'was', 'wer',
        // Lokale Begriffe nicht als Tag verwenden
        'franken', 'nürnberg', 'nürnberg', 'bamberg', 'bayreuth', 'coburg', 'forchheim', 'hof', 'kulmbach',
        'ansbach', 'roth', 'kronach', 'lichtenfels', 'wunsiedel', 'erlangen', 'fürth', 'würzburg',
    ]);

    for (const a of articles.slice(0, 20)) {
        for (const w of a.title.toLowerCase().split(/[\s,–/&:()]+/)) {
            const clean = w.replace(/[^a-zäöüß0-9-]/g, '');
            if (clean.length >= 5 && !stop.has(clean)) {
                words.set(clean, (words.get(clean) || 0) + 1);
            }
        }
    }

    const fromTitles = [...words.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));

    return fromTitles.length >= 2 ? fromTitles : fallback.slice(0, 3);
}

function buildDesc(ueId: string, articles: CorpusArticle[]): string {
    const base = THEME_DESCRIPTIONS[ueId] || 'Aktuelle Meldungen und Debatten in den deutschen Medien.';
    const sample = articles[0]?.title;
    if (sample && sample.length < 90) {
        return `${base} Aktuell u.a.: „${sample.replace(/"/g, '')}".`;
    }
    return base;
}

function relevanceScore(count: number, corpusSize: number, rank: number, sourceDiversity = 1): number {
    const share = count / Math.max(corpusSize, 1);
    const base = Math.round(55 + share * 260);
    // Quellen-Diversität belohnen: mehr Quellen = relevanter
    const diversityBonus = Math.min(10, sourceDiversity * 2);
    return Math.min(98, Math.max(62, base - rank * 2 + diversityBonus));
}

/** Algorithmische Überthemen-Ableitung — liefert die ROTIERENDE 4 aus einem 6er-Pool,
 *  sortiert nach Korpus-Relevanz + Quellen-Diversität.
 *
 *  Rotation:
 *  - Jeder Cluster bekommt einen Korpus-Relevanz-Score (Artikelanzahl + Quellen-Diversität)
 *  - Ein Seed-Fenster (3h) bestimmt einen Rotations-Offset
 *  - Die Top-Cluster werden genommen und im Rotations-Offset zyklisch verschoben
 *  - So bekommt jede Hauptseiten-Anfrage eine andere Reihenfolge/Kombination,
 *    aber immer die 4 inhaltlich relevantesten Themen. */
export function deriveCategoriesFromCorpus(
    corpus: CorpusArticle[]
): DerivedCategory[] {
    const clusters = clusterCorpusByUeberthema(corpus);
    const corpusSize = corpus.length;

    // Alle 6 Überthemen scoren — alphabetische Grundreihenfolge falls Korpus leer
    const scored = UEBERTHEMAS.map((ue) => {
        const articles = clusters.get(ue.id) || [];
        const topSources = topSourcesFromArticles(articles);
        const sourceDiversity = topSources.length;
        // Score kombiniert Artikelanteil + Quellen-Diversität + leichte Random-Komponente
        const share = articles.length / Math.max(corpusSize, 1);
        const raw = share * 100 + sourceDiversity * 3 + (Math.random() * 2 - 1);
        return {
            ue,
            articles,
            topSources,
            sourceDiversity,
            score: raw,
        };
    });

    // Sortieren nach Score (Korpus-Relevanz)
    const sorted = scored.sort((a, b) => b.score - a.score);

    // Rotation: basierend auf Tageszeit-Fenster die Top-Kategorien zyklisch verschieben
    const rotationOffset = getRotationOffset();
    const top = sorted.slice(0, DISPLAY_CATEGORY_COUNT);
    const rotated = [
        ...top.slice(rotationOffset),
        ...top.slice(0, rotationOffset),
    ];

    return rotated.map(({ ue, articles, topSources, sourceDiversity }, rank) => {
        const sampleTitles = getDiverseSampleTitles(articles, 5);
        return {
            id: ue.id,
            title: ue.title,
            desc: buildDesc(ue.id, articles),
            relevance: relevanceScore(articles.length, corpusSize, rank, sourceDiversity),
            tags: tagsFromArticles(articles, [...ue.keywords].slice(0, 3)),
            articleCount: articles.length,
            topSources,
            sampleTitles,
        };
    });
}

/** Berechnet den Rotations-Offset basierend auf einem Tageszeit-Fenster.
 *  3h-Fenster × 3 mögliche Offsets = alle 3h neue Kombination, max. 3h stabil. */
function getRotationOffset(): number {
    const now = new Date();
    const minutesSinceMidnight = now.getHours() * 60 + now.getMinutes();
    const windowIndex = Math.floor(minutesSinceMidnight / ROTATION_WINDOW_MINUTES);
    return windowIndex % DISPLAY_CATEGORY_COUNT;
}

/** Größere, quellen-balancierte Stichprobe für LLM — alle Quellen, mehr Artikel.
 *  Da es immer genau 4 Kategorien gibt, nehmen wir bis zu 8 pro Quelle pro Kategorie. */
export function getCategorySampleForLlm(corpus: CorpusArticle[], maxTotal = 96): CorpusArticle[] {
    const clusters = clusterCorpusByUeberthema(corpus);
    const derived = deriveCategoriesFromCorpus(corpus);
    const sampled: CorpusArticle[] = [];
    const seen = new Set<string>();

    // Pro Kategorie: bis zu 8 pro Quelle, garantiert alle Quellen pro Kategorie wenn möglich
    for (const cat of derived) {
        const articles = clusters.get(cat.id) || [];
        const bySource = new Map<string, CorpusArticle[]>();
        for (const a of articles) {
            const list = bySource.get(a.source) || [];
            list.push(a);
            bySource.set(a.source, list);
        }

        let added = 0;
        for (const source of NEWS_SOURCES) {
            if (added >= 8) break;
            for (const a of (bySource.get(source.id) || []).slice(0, 2)) {
                if (seen.has(a.sourceUrl)) continue;
                seen.add(a.sourceUrl);
                sampled.push(a);
                added++;
            }
        }
    }

    // Fallback: auffüllen mit quellen-balancierter Stichprobe
    if (sampled.length < maxTotal * 0.5) {
        for (const a of sampleCorpusBalanced(corpus, 8, maxTotal)) {
            if (seen.has(a.sourceUrl)) continue;
            seen.add(a.sourceUrl);
            sampled.push(a);
            if (sampled.length >= maxTotal) break;
        }
    }

    return sampled.slice(0, maxTotal);
}

export { getCorpusSourceStats };
