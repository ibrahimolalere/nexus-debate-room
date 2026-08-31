import { scrapeFullArticle } from '@/services/crawler';

const SAMPLES: Record<string, { name: string; url: string }> = {
    infranken: {
        name: 'inFranken.de',
        url: 'https://www.infranken.de/lk/bamberg/einkaufen/tankpreise-im-raum-bamberg-hier-ist-es-heute-am-billigsten-art-6347944',
    },
    nordbayern: {
        name: 'nordbayern.de',
        url: 'https://www.nordbayern.de/nuernberg/solidaritat-statt-sozialabbau-demo-in-nurnberg-gegen-reformpaket-der-bundesregierung-1.15194753',
    },
    utopia: {
        name: 'utopia.de',
        url: 'https://utopia.de/news/homophobe-werbung-snickers_254884/',
    },
    gmx: {
        name: 'GMX Nachrichten',
        url: 'https://www.gmx.net/magazine/sport/fussball/wm/fussballer-wm-loecher-stutzen-38150528',
    },
    tagesschau: {
        name: 'tagesschau.de',
        url: 'https://www.tagesschau.de/ausland/asien/iran-krieg-verhandlungen-102.html',
    },
    zdfheute: {
        name: 'ZDFheute',
        url: 'https://www.zdfheute.de/politik/ausland/iran-chamenei-rache-usa-israel-bestattung-100.html',
    },
    focus: {
        name: 'FOCUS online',
        url: 'https://www.focus.de/politik/ausland/vier-russland-mythen-die-europa-teuer-bezahlen-koennte_e8e1667b-464c-4ff4-8610-cc2c6be0977c.html',
    },
};

async function main() {
    console.log('Schnelltest: Volltext pro Quelle (1 Artikel, ohne Sitemap-Discovery)\n');

    const results = [];
    for (const [id, sample] of Object.entries(SAMPLES)) {
        process.stdout.write(`${sample.name} ... `);
        const article = await scrapeFullArticle(sample.url);

        if (article && article.fullContent.length >= 200) {
            const paras = article.fullContent.split('\n\n').filter(Boolean).length;
            console.log(`✓ ${article.fullContent.length} Zeichen, ${paras} Absätze`);
            results.push({ id, name: sample.name, ok: true, chars: article.fullContent.length, title: article.title });
        } else {
            console.log(`✗ fehlgeschlagen (${article?.fullContent.length ?? 0} Zeichen)`);
            results.push({ id, name: sample.name, ok: false, chars: article?.fullContent.length ?? 0 });
        }
    }

    const ok = results.filter((r) => r.ok).length;
    console.log(`\nErgebnis: ${ok}/${results.length} Quellen liefern Volltext\n`);

    for (const r of results) {
        if (r.ok) console.log(`  ✓ ${r.name}: ${r.title?.substring(0, 70)}`);
        else console.log(`  ✗ ${r.name}`);
    }
}

main();
