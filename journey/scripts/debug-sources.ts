import { clearCorpusCache, buildQuickCorpus, buildStoryKeywordSet, filterCorpusForCategory } from '../src/services/news-corpus';
import {
    expandWithRelatedTheme,
    rankArticlesByMetadata,
    rankRelatedArticles,
    ensureCandidateSourceDiversity,
    scoreArticleRelevance,
} from '../src/lib/article-relevance';

async function main() {
    clearCorpusCache();
    const corpus = await buildQuickCorpus();
    const title = 'Hier können Sie sich als Normalverdiener eine Wohnung kaufen';
    const desc = 'FOCUS online nennt konkrete Regionen, in denen Normalverdiener noch Wohneigentum erwerben können.';
    const tags = ['Wohneigentum', 'Normalverdiener'];
    const category = 'Wohnen';

    const keywordSet = buildStoryKeywordSet(title, desc, tags);
    const expanded = expandWithRelatedTheme(keywordSet, category);

    console.log('Expanded keywords sample:', expanded.all.slice(0, 15));

    const strict = rankArticlesByMetadata(corpus, keywordSet, 5);
    console.log('\nStrict:', strict.length);
    for (const s of strict) console.log(' ', s.score, s.article.sourceName, s.article.title.substring(0, 60));

    const exclude = new Set(strict.map((s) => s.article.sourceUrl));
    const related = rankRelatedArticles(corpus, expanded, exclude, 10);
    console.log('\nRelated (expanded):', related.length);
    for (const s of related.slice(0, 8)) {
        console.log(' ', s.score, s.titleHits, s.distinctiveHits, s.article.sourceName, s.article.title.substring(0, 60));
    }

    const catPool = filterCorpusForCategory(corpus, category, tags, desc);
    console.log('\nCategory pool:', catPool.length);
    for (const a of catPool.slice(0, 8)) {
        const sc = scoreArticleRelevance(a, expanded);
        console.log(' ', sc.score, sc.titleHits, a.sourceName, a.title.substring(0, 60));
    }

    let candidates = strict.map((s) => s.article);
    candidates = ensureCandidateSourceDiversity(candidates, corpus, expanded, 2);
    console.log('\nAfter diversity:', candidates.length, 'sources:', new Set(candidates.map((c) => c.sourceName)).size);
    for (const c of candidates) console.log(' ', c.sourceName, c.title.substring(0, 60));
}

main();
