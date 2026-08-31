const fs = require('fs');

async function main() {
    const fetchHeaders = {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    };
    const url = 'https://www.tagesschau.de/inland/innenpolitik/ampel-koalition-100.html';
    const res = await fetch(url, { headers: fetchHeaders });
    const html = await res.text();
    
    // We can just regex for og:image
    const ogMatch = html.match(/<meta[^>]*property="og:image"[^>]*content="([^"]+)"/i)
        || html.match(/<meta[^>]*content="([^"]+)"[^>]*property="og:image"/i);
    
    console.log('ogMatch:', ogMatch ? ogMatch[1] : 'none');
}

main();
