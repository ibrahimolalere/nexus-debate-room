/* -------------------------------------------------------------------------- */
/* Simulated content — lets the whole journey be walked without an LLM key.     */
/*                                                                              */
/* Without OPENROUTER_API_KEY the story and subtopic generators throw, the      */
/* pipeline falls back to empty defaults, and the journey looks broken even     */
/* though the server is healthy. This produces well-formed content of the same  */
/* shapes so every page — portal, category, story, story-entry, debate room —   */
/* can be tested end to end.                                                    */
/*                                                                              */
/* It switches itself off the moment a real key is present, so nothing has to   */
/* be undone later. Force it either way with NEXUS_MOCK=1 / NEXUS_MOCK=0.       */
/* -------------------------------------------------------------------------- */

import type { NexusSubtopic, StorySegments } from '@/services/nexus-intelligence';

export function useMockContent(): boolean {
    const flag = (process.env.NEXUS_MOCK || '').trim();
    if (flag === '1' || flag.toLowerCase() === 'true') return true;
    if (flag === '0' || flag.toLowerCase() === 'false') return false;
    const key = (process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY || '').trim();
    return key.length === 0;
}

/* A stable hash, so the same title always yields the same content. Testing a
   journey is much easier when a page does not reshuffle on every reload. */
function hash(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0);
}
function pick<T>(arr: T[], seed: number, offset = 0): T {
    return arr[(seed + offset) % arr.length];
}
function slug(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

/* -------------------------------------------------------------------------- */
/* Subtopics                                                                    */
/* -------------------------------------------------------------------------- */

const ANGLE_TEMPLATES: Array<{ t: string; d: string; tags: string[] }> = [
    {
        t: 'Wer trägt die Kosten?',
        d: 'Die Rechnung ist längst geschrieben — strittig ist nur, wer sie am Ende bezahlt.',
        tags: ['Verteilung', 'Kosten', 'Politik'],
    },
    {
        t: 'Was die Zahlen wirklich sagen',
        d: 'Dieselbe Statistik stützt beide Lager. Ein genauer Blick auf die Erhebung.',
        tags: ['Daten', 'Studien', 'Einordnung'],
    },
    {
        t: 'Der Blick aus den Kommunen',
        d: 'Beschlossen wird in Berlin, ausgebadet wird es vor Ort — mit sehr ungleichen Mitteln.',
        tags: ['Kommunen', 'Praxis', 'Verwaltung'],
    },
    {
        t: 'Was andere Länder anders machen',
        d: 'Drei europäische Nachbarn, drei Wege, drei sehr unterschiedliche Ergebnisse.',
        tags: ['Europa', 'Vergleich', 'Politik'],
    },
    {
        t: 'Die Generationenfrage',
        d: 'Wer heute entscheidet, lebt selten lange genug, um die Folgen zu tragen.',
        tags: ['Generationen', 'Zukunft', 'Gerechtigkeit'],
    },
    {
        t: 'Zwischen Anspruch und Umsetzung',
        d: 'Das Ziel ist unstrittig. Der Weg dorthin scheitert an sehr konkreten Details.',
        tags: ['Umsetzung', 'Recht', 'Bürokratie'],
    },
];

export function mockSubtopics(categoryTitle: string): { sub: string; subtopics: NexusSubtopic[] } {
    const seed = hash(categoryTitle);
    const count = 4 + (seed % 3);            /* 4–6, as the real generator returns */
    const subtopics: NexusSubtopic[] = [];
    for (let i = 0; i < count; i++) {
        const a = pick(ANGLE_TEMPLATES, seed, i * 2 + 1);
        subtopics.push({
            id: `${slug(categoryTitle)}-${i + 1}`,
            title: `${categoryTitle}: ${a.t}`,
            desc: a.d,
            tags: a.tags,
            relevance: 0.94 - i * 0.06,
            imageKeyword: a.tags[0].toLowerCase(),
            sourceAnchor: 'Simulierter Korpus — Testinhalt',
        });
    }
    return { sub: categoryTitle, subtopics };
}

/* -------------------------------------------------------------------------- */
/* Story                                                                        */
/* -------------------------------------------------------------------------- */

const OUTLETS = [
    { sourceName: 'tagesschau', url: 'https://www.tagesschau.de/' },
    { sourceName: 'ZEIT ONLINE', url: 'https://www.zeit.de/' },
    { sourceName: 'Süddeutsche Zeitung', url: 'https://www.sueddeutsche.de/' },
    { sourceName: 'Der Spiegel', url: 'https://www.spiegel.de/' },
    { sourceName: 'FAZ', url: 'https://www.faz.net/' },
];

export function mockStory(categoryTitle: string, subtopicTitle: string): {
    segments: StorySegments;
    sources: Array<{ title: string; url: string; sourceName: string }>;
    articlesUsed: number;
    sourcesUsed: number;
    coreKeywords: string[];
    matchedKeywords: string[];
} {
    const seed = hash(subtopicTitle + categoryTitle);
    const short = subtopicTitle.replace(/^.*?:\s*/, '');

    const sources = OUTLETS.slice(0, 3 + (seed % 3)).map((o, i) => ({
        title: `${short} — Analyse und Hintergrund (${i + 1})`,
        url: o.url,
        sourceName: o.sourceName,
    }));

    const segments: StorySegments = {
        news: {
            headline: short,
            imageKeyword: 'news',
            paras: [
                `Die Debatte um ${categoryTitle.toLowerCase()} hat diese Woche eine Wendung genommen, die kaum jemand so erwartet hatte. Was als technische Detailfrage begann, ist inzwischen zu einer Grundsatzdiskussion geworden — und die Fronten verlaufen quer durch die üblichen Lager.`,
                `Im Kern geht es um eine simple Frage mit unangenehmen Antworten: Wer entscheidet, und wer trägt die Folgen? Beide Seiten berufen sich auf dieselben Erhebungen und kommen zu gegensätzlichen Schlüssen.`,
                `Fachleute mahnen zur Vorsicht. Die Datenlage sei belastbar, die Interpretation jedoch stark davon abhängig, welchen Zeitraum man betrachte — ein Punkt, der in der öffentlichen Auseinandersetzung regelmäßig untergeht.`,
            ],
        },
        daten: {
            headline: 'Was die Zahlen zeigen',
            intro: 'Vier Kennziffern, die in der Diskussion immer wieder auftauchen — und was sie tatsächlich aussagen.',
            highlights: [
                { value: '63', unit: '%', trend: '+8', label: 'halten Regulierung für nötig', note: 'repräsentative Befragung' },
                { value: '2,4', unit: 'Mrd €', trend: '+12', label: 'geschätzte Umsetzungskosten' },
                { value: '17', unit: 'Monate', trend: '', label: 'durchschnittliche Verfahrensdauer' },
                { value: '41', unit: '%', trend: '-3', label: 'sehen sich gut informiert' },
            ],
            visuals: [
                {
                    type: 'bar',
                    title: 'Zustimmung nach Altersgruppe',
                    caption: 'Anteil, der eine verbindliche Regelung befürwortet',
                    source: 'Simulierte Erhebung — Testdaten',
                    isEstimate: true,
                    items: [
                        { label: '18–29', pct: 71 },
                        { label: '30–49', pct: 64 },
                        { label: '50–64', pct: 58, note: 'stärkste Bewegung seit 2023' },
                        { label: '65+', pct: 49 },
                    ],
                },
                {
                    type: 'versus',
                    title: 'Zwei Rechnungen, ein Gegenstand',
                    source: 'Simulierte Erhebung — Testdaten',
                    isEstimate: true,
                    left: { label: 'Schätzung Ministerium', value: '2,4', unit: 'Mrd €' },
                    right: { label: 'Schätzung Verbände', value: '5,1', unit: 'Mrd €' },
                },
                {
                    type: 'timeline',
                    title: 'Wie es dazu kam',
                    source: 'Simulierte Chronologie — Testdaten',
                    items: [
                        { date: '2021', label: 'Erster Entwurf', detail: 'im Ausschuss vertagt' },
                        { date: '2023', label: 'Gutachten', detail: 'widerspricht der Kostenschätzung' },
                        { date: '2025', label: 'Neuauflage', detail: 'mit engerem Geltungsbereich' },
                        { date: 'heute', label: 'Entscheidung steht aus' },
                    ],
                },
            ],
            sourceNote: 'Alle Werte sind simuliert und dienen ausschließlich dem Testen der Oberfläche.',
        },
        hintergrund: {
            headline: 'Wie wir hierher gekommen sind',
            chapters: [
                {
                    era: 'Die Vorgeschichte',
                    title: 'Ein Problem, das lange keines war',
                    text: 'Zwei Jahrzehnte lang galt die Frage als geklärt — nicht weil sie beantwortet war, sondern weil sie niemand stellte. Die Voraussetzungen änderten sich schneller als die Regeln, und irgendwann passte beides nicht mehr zusammen.',
                },
                {
                    era: 'Der Wendepunkt',
                    title: 'Als die Zahlen kippten',
                    text: 'Eine einzelne Erhebung veränderte den Ton der Debatte. Nicht weil ihre Ergebnisse überraschend waren, sondern weil sie zum ersten Mal eine Größenordnung nannten, die sich nicht mehr wegdiskutieren ließ.',
                },
                {
                    era: 'Heute',
                    title: 'Zwei Lager, dieselben Belege',
                    text: 'Was die Auseinandersetzung so zäh macht, ist nicht Unwissen. Beide Seiten kennen die Studienlage genau. Sie sind sich uneinig darüber, welches Risiko schwerer wiegt — und das ist keine Frage, die Daten allein entscheiden können.',
                },
            ],
            closingQuote: 'Am Ende ist es keine Frage der Fakten, sondern der Prioritäten — und darüber lässt sich nicht rechnen, nur streiten.',
        },
        service: {
            headline: 'Was das für dich bedeutet',
            paras: [
                'Für die meisten ändert sich kurzfristig wenig. Wer allerdings in den kommenden Monaten eine Entscheidung in diesem Bereich trifft, sollte die laufende Beratung im Blick behalten — Übergangsregelungen gelten erfahrungsgemäß nicht rückwirkend.',
                'Die wichtigste praktische Frage ist derzeit nicht, welche Regelung kommt, sondern wann sie greift. Genau hier ist die Rechtslage am unklarsten.',
            ],
            tips: [
                'Fristen prüfen — die meisten Übergangsregelungen laufen zum Jahresende aus',
                'Unterlagen vollständig halten; Nachforderungen sind der häufigste Verzögerungsgrund',
                'Bei Unsicherheit die kommunale Beratungsstelle nutzen, sie ist kostenfrei',
                'Keine übereilten Entscheidungen — die Beratung ist noch nicht abgeschlossen',
            ],
            author: 'Nexus Redaktion',
            date: new Date().toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' }),
            readTime: `${4 + (seed % 4)} Min. Lesezeit`,
        },
        debatte: {
            headline: 'Jetzt bist du dran',
            placeholderText: `Betritt den immersiven Debattenraum zu „${short}" — hier treffen alle Perspektiven aufeinander.`,
            status: 'ready',
        },
    };

    return {
        segments,
        sources,
        articlesUsed: 6 + (seed % 5),
        sourcesUsed: sources.length,
        coreKeywords: [categoryTitle, short].filter(Boolean),
        matchedKeywords: [categoryTitle],
    };
}

/* -------------------------------------------------------------------------- */
/* Briefing, assistant, chat                                                    */
/* -------------------------------------------------------------------------- */

export function mockBriefing(category: string): { briefing: string; bullets: string[] } {
    return {
        briefing: `In ${category} bewegt sich diese Woche vor allem eines: die Frage, wer die Kosten trägt. Drei Erhebungen liegen vor, sie widersprechen einander in der Größenordnung, nicht in der Richtung. Die Entscheidung steht noch aus.`,
        bullets: [
            'Die Datenlage ist belastbar, die Interpretation umstritten',
            'Kommunen tragen die Umsetzung, ohne über den Rahmen zu bestimmen',
            'Eine Entscheidung wird im Laufe des Quartals erwartet',
        ],
    };
}

export function mockAssist(text: string, mode: string): string {
    const t = text.trim();
    if (mode === 'shorten') return t.split(/(?<=[.!?])\s+/).slice(0, 1).join(' ') || t.slice(0, 140);
    if (mode === 'expand') return `${t} Dahinter steht eine Frage, die in der Diskussion oft übersprungen wird: Welches Risiko wiegt schwerer — und wer entscheidet das?`;
    if (mode === 'soften') return `Man könnte argumentieren, dass ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
    return t;
}

export function mockChat(message: string): string {
    return `Das ist ein simulierter Testinhalt — es ist kein Modell angebunden. Deine Nachricht lautete: „${message.slice(0, 120)}". Trage einen OPENROUTER_API_KEY in .env.local ein, um echte Antworten zu erhalten.`;
}
