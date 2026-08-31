import { buildQuickCorpus, clusterCorpusByUeberthema, clearCorpusCache } from '../src/services/news-corpus';
import { UEBERTHEMAS } from '../src/lib/topic-taxonomy';

async function main() {
    clearCorpusCache();
    const corpus = await buildQuickCorpus();
    const clusters = clusterCorpusByUeberthema(corpus);
    console.log('Corpus:', corpus.length);
    for (const ue of UEBERTHEMAS) {
        const n = clusters.get(ue.id)?.length || 0;
        if (n > 0) console.log(`  ${ue.title}: ${n}`);
    }
    console.log('  Sonstige:', clusters.get('sonstige')?.length || 0);
}

main();
