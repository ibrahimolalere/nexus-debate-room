import { generateSubtopics } from '../src/services/nexus-intelligence';
import { clearCorpusCache } from '../src/services/news-corpus';

async function main() {
    clearCorpusCache();
    console.log("Testing generateSubtopics for a random tag...");
    try {
        const result = await generateSubtopics(
            'reisen-urlaub', 
            'Urlaub & Reisen', 
            'Urlaub und Reisen', 
            ['Urlaub', 'Sommer', 'Reise'], 
            'reisen-urlaub' // Note: This should be an actual ID from DYNAMIC_TAGS
        );
        console.log("Success! Subtopics:", result.subtopics.length);
        console.dir(result.subtopics, { depth: null });
    } catch (e) {
        console.error("Error:", e);
    }
}

main();
