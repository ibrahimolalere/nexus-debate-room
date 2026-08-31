import { buildQuickCorpus, pickArticlesByPoolTag } from '../src/services/news-corpus';
import { DYNAMIC_TAGS } from '../src/lib/topic-taxonomy';

async function main() {
    const corpus = await buildQuickCorpus();
    const tag = DYNAMIC_TAGS.find(t => t.id === 'liebe-beziehung');
    if (tag) {
        const hits = pickArticlesByPoolTag(corpus, tag, 120);
        console.log(`Hits for liebe-beziehung: ${hits.length}`);
    }
}
main().catch(console.error);
