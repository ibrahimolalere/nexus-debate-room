import { discoverAllArticles } from '@/services/article-discovery';
import { scrapeFullArticle } from '@/services/crawler';

async function main() {
    console.log('Testing Live Article Discovery & Fulltext Scraper...\n');
    const articles = await discoverAllArticles();
    console.log(`Discovered ${articles.length} live articles from configured sources.\n`);

    const bySource: Record<string, typeof articles> = {};
    for (const a of articles) {
        const src = a.sourceName || a.source || 'unknown';
        if (!bySource[src]) bySource[src] = [];
        bySource[src].push(a);
    }

    for (const [sourceName, items] of Object.entries(bySource)) {
        console.log(`Source "${sourceName}": discovered ${items.length} articles`);
        const sample = items[0];
        if (sample) {
            console.log(`  Scraping sample: "${sample.title.slice(0, 60)}" (${sample.sourceUrl})`);
            const full = await scrapeFullArticle(sample.sourceUrl);
            if (full && full.fullContent.length >= 200) {
                console.log(`  ✓ SUCCESS: ${full.fullContent.length} chars, author: "${full.authorName || 'N/A'}"\n`);
            } else {
                console.log(`  ✗ FAILED: ${full?.fullContent?.length ?? 0} chars\n`);
            }
        }
    }
}

main().catch(console.error);
