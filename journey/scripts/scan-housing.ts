import { buildQuickCorpus } from '../src/services/news-corpus';

async function main() {
    const corpus = await buildQuickCorpus();
    const terms = ['wohn', 'miet', 'immobil', 'eigentum', 'normalverdiener', 'finanzier', 'kauf', 'bauen'];
    const hits = corpus.filter((a) => {
        const h = (a.title + ' ' + a.teaser).toLowerCase();
        return terms.some((t) => h.includes(t));
    });
    console.log('Wohn-relevante Artikel im Corpus:', hits.length);
    for (const a of hits) {
        console.log(`  [${a.sourceName}] ${a.title}`);
    }
}

main();
