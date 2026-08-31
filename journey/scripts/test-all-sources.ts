import 'dotenv/config';
import { discoverAllArticles } from '@/services/article-discovery';
import { scrapeFullArticle } from '@/services/crawler';
import { NEWS_SOURCES } from '@/config/news-sources';

async function testSource(sourceId: string) {
    const config = NEWS_SOURCES.find((s) => s.id === sourceId);
    if (!config) return { sourceId, ok: false, error: 'Unknown source' };

    console.log(`\n--- ${config.name} (${sourceId}) ---`);

    const discovered = await discoverAllArticles([sourceId]);
    if (discovered.length === 0) {
        return { sourceId, name: config.name, ok: false, error: 'Keine Artikel-URLs gefunden' };
    }

    // Test up to 5 candidates until one yields content
    const candidates = discovered.slice(0, 5);
    for (const candidate of candidates) {
        console.log(`  Versuche: ${candidate.sourceUrl}`);
        const article = await scrapeFullArticle(candidate.sourceUrl);

        if (article && article.fullContent.length >= 200) {
            const paragraphs = article.fullContent.split('\n\n').filter(Boolean).length;
            console.log(`  ✓ OK — ${article.fullContent.length} Zeichen, ${paragraphs} Absätze`);
            console.log(`  Titel: ${article.title.substring(0, 80)}`);
            return {
                sourceId,
                name: config.name,
                ok: true,
                url: candidate.sourceUrl,
                title: article.title,
                chars: article.fullContent.length,
                paragraphs,
                teaser: article.teaser?.substring(0, 100),
                preview: article.fullContent.substring(0, 200).replace(/\n/g, ' '),
            };
        }

        console.log(`  ✗ Zu kurz oder leer (${article?.fullContent.length ?? 0} Zeichen)`);
    }

    return {
        sourceId,
        name: config.name,
        ok: false,
        error: 'Kein Artikel mit ausreichend Inhalt',
        tried: candidates.map((c) => c.sourceUrl),
    };
}

async function main() {
    const sourceIds = NEWS_SOURCES.map((s) => s.id);
    console.log('Teste Volltext-Extraktion für alle Quellen...\n');

    const results = [];
    for (const id of sourceIds) {
        results.push(await testSource(id));
    }

    console.log('\n\n========== ZUSAMMENFASSUNG ==========\n');
    const ok = results.filter((r) => r.ok);
    const fail = results.filter((r) => !r.ok);

    for (const r of results) {
        if (r.ok) {
            console.log(`✓ ${r.name}: ${r.chars} Zeichen — ${r.title?.substring(0, 60)}`);
        } else {
            console.log(`✗ ${r.name}: ${r.error}`);
        }
    }

    console.log(`\nErgebnis: ${ok.length}/${results.length} Quellen OK`);
    if (fail.length > 0) {
        console.log('\nFehlgeschlagene Quellen:');
        for (const r of fail) {
            console.log(`  - ${r.name}: ${r.error}`);
            if (r.tried) r.tried.forEach((u: string) => console.log(`      ${u}`));
        }
        process.exit(1);
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
