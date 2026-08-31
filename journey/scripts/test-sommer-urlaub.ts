import { generateSubtopics } from '../src/services/nexus-intelligence';
import { clearCorpusCache } from '../src/services/news-corpus';

async function main() {
    clearCorpusCache();
    console.log("Testing generateSubtopics for Liebe & Beziehung...");
    try {
        const categoryId = 'liebe-beziehung';
        const categoryTitle = 'Liebe & Beziehung';
        const categoryDesc = 'Aktuelle Themen rund um Liebe & Beziehung';
        const tags = ['Liebe & Beziehung'];
        const tagId = 'liebe-beziehung'; // Hallucinated ID
        const result = await generateSubtopics(
            categoryId,
            categoryTitle,
            categoryDesc,
            tags,
            tagId
        );
        console.log("Success! Subtopics:", result.subtopics.length);
        console.dir(result.subtopics, { depth: null });
    } catch (e) {
        console.error("Error:", e);
    }
}

main();
