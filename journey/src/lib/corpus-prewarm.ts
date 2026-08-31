import { buildQuickCorpus } from '@/services/news-corpus';

let started = false;

/** Corpus im Hintergrund vorladen, damit der erste LLM-Call schneller startet. */
export function prewarmCorpus(): void {
    if (started) return;
    started = true;
    buildQuickCorpus().catch((err) => console.warn('Corpus prewarm:', err));
}
