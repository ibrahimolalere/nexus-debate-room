export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        const { prewarmCorpus } = await import('@/lib/corpus-prewarm');
        prewarmCorpus();
    }
}
