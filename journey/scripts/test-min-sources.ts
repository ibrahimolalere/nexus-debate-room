import { clearCorpusCache, buildQuickCorpus, pickAndEnrichArticlesForStory } from '../src/services/news-corpus';

async function main() {
    clearCorpusCache();
    const corpus = await buildQuickCorpus();

    const tests = [
        {
            category: 'Wohnen',
            title: 'Hier können Sie sich als Normalverdiener eine Wohnung kaufen',
            desc: 'FOCUS online nennt konkrete Regionen, in denen Normalverdiener noch Wohneigentum erwerben können.',
            tags: ['Wohneigentum', 'Normalverdiener', 'Immobilienpreise'],
        },
        {
            category: 'International',
            title: 'Trump: Haben Iran letzte Nacht hart getroffen',
            desc: 'US-Präsident Trump meldet neue Angriffe auf den Iran.',
            tags: ['Trump', 'Iran', 'USA'],
        },
    ];

    for (const t of tests) {
        console.log(`\n=== ${t.title.substring(0, 50)}... ===`);
        const { enriched } = await pickAndEnrichArticlesForStory(
            corpus,
            t.title,
            t.desc,
            t.tags,
            7,
            t.category
        );
        const sources = new Set(enriched.map((a) => a.sourceName));
        console.log(`Artikel: ${enriched.length}, Quellen: ${sources.size}`);
        for (const a of enriched) {
            console.log(`  [${a.sourceName}] ${a.title.substring(0, 70)}`);
        }
        console.log(sources.size >= 2 ? '✅ Min. 2 Quellen (multi-source OK)' : '❌ Verworfen / unter 2 Quellen (Gate greift)');
    }
}

main().catch(console.error);
