import { buildQuickCorpus } from '../src/services/news-corpus';
import { generateSubtopics } from '../src/services/nexus-intelligence';

async function main() {
    try {
        const result = await generateSubtopics(
            'liebe-beziehung',
            'Liebe & Beziehung',
            'Aktuelle Themen rund um Liebe & Beziehung',
            ['Liebe & Beziehung'],
            'liebe-beziehung:1' // Simulate the exact tagId from the user
        );
        console.log(`Success! Subtopics: ${result.subtopics.length}`);
    } catch (e) {
        console.error("Error generating subtopics:", e.message);
    }
}
main().catch(console.error);
