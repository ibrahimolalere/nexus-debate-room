import { buildQuickCorpus, filterCorpusForCategory } from '../src/services/news-corpus';

async function main() {
    const corpus = await buildQuickCorpus();
    const hits = filterCorpusForCategory(corpus, 'Liebe & Beziehung', ['Liebe & Beziehung'], 'Aktuelle Themen rund um Liebe & Beziehung');
    console.log(`Hits without poolTag: ${hits.length}`);
}
main().catch(console.error);
