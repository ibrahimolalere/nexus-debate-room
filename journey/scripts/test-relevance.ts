/**
 * Test: Relevanz-Matching für Story-Quellen
 * npx tsx scripts/test-relevance.ts
 */
import 'dotenv/config';
import { buildQuickCorpus, buildStoryKeywordSet, pickArticleCandidates, clearCorpusCache } from '../src/services/news-corpus';
import { rankArticlesByMetadata } from '../src/lib/article-relevance';

async function main() {
    clearCorpusCache();
    console.log('Baue Corpus...');
    const corpus = await buildQuickCorpus();
    console.log(`Corpus: ${corpus.length} Artikel\n`);

    const subtopicTitle = 'Hier können Sie sich als Normalverdiener eine Wohnung kaufen';
    const subtopicDesc =
        'FOCUS online nennt konkrete Regionen, in denen Normalverdiener noch Wohneigentum erwerben können.';
    const subtopicTags = ['Wohneigentum', 'Normalverdiener', 'Immobilienpreise'];

    const keywordSet = buildStoryKeywordSet(subtopicTitle, subtopicDesc, subtopicTags);
    console.log('Distinctive Keywords:', keywordSet.distinctive);
    console.log('Phrases:', keywordSet.phrases);
    console.log('');

    const ranked = rankArticlesByMetadata(corpus, keywordSet, 15);
    console.log('Top 15 Metadaten-Matches:');
    for (const item of ranked) {
        console.log(
            `  [${item.score.toFixed(1)}] d:${item.distinctiveHits} t:${item.titleHits} | ${item.article.sourceName}: ${item.article.title.substring(0, 70)}`
        );
    }

    const candidates = pickArticleCandidates(corpus, keywordSet, 10);
    console.log(`\nKandidaten für Volltext: ${candidates.length}`);

    const badTitles = [
        'Lifehack bei Sommerhitze: Pflanzen können Wohnung und Garten kühlen',
        'Wetterdienst verzeichnet zunehmende Waldbrandgefahr',
        'Tomaten lagern',
        'tagesschau24 im Livestream',
        'Graham ist tot',
    ];

    console.log('\nFalsch-positive Check:');
    for (const bad of badTitles) {
        const found = ranked.find((r) => r.article.title.includes(bad.substring(0, 20)));
        console.log(`  ${found ? '❌ MATCH' : '✅ gefiltert'}: ${bad.substring(0, 50)}`);
    }
}

main().catch(console.error);
