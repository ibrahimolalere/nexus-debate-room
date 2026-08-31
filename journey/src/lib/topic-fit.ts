/**
 * Topical-Fit-Gates: Unterthemen/Material müssen logisch zum Oberthema passen —
 * nicht nur Stichwort-Zufall (z.B. Ceuta/Migration ≠ Low-Budget-Reisen).
 */

import type { DynamicTag } from '@/lib/topic-taxonomy';

export function articleHaystack(title: string, teaser?: string, url?: string): string {
    let slug = '';
    if (url) {
        try {
            slug =
                new URL(url).pathname
                    .split('/')
                    .filter(Boolean)
                    .pop()
                    ?.replace(/[-_]+/g, ' ') || '';
        } catch {
            slug = '';
        }
    }
    return `${title} ${teaser || ''} ${slug}`.toLowerCase();
}

/** Artikel, die hart zum Pool-Tag ausgeschlossen sind. */
export function articleHitsExclude(
    title: string,
    teaser: string | undefined,
    url: string | undefined,
    excludeKeywords?: string[]
): boolean {
    if (!excludeKeywords?.length) return false;
    const hay = articleHaystack(title, teaser, url);
    return excludeKeywords.some((kw) => kw.length >= 3 && hay.includes(kw.toLowerCase()));
}

/**
 * Harte Heuristik: Exclude-Treffer (Ceuta/Migration unter Reisen etc.).
 */
export function subtopicLooksOffParent(
    title: string,
    desc: string,
    tags: string[] | undefined,
    poolTag?: DynamicTag | null
): { off: boolean; reason?: string } {
    if (!poolTag?.excludeKeywords?.length) return { off: false };
    const hay = `${title} ${desc} ${(tags || []).join(' ')}`.toLowerCase();
    const excludeHits = poolTag.excludeKeywords.filter(
        (kw) => kw.length >= 3 && hay.includes(kw.toLowerCase())
    );
    if (excludeHits.length > 0) {
        return {
            off: true,
            reason: `Exclude-Treffer (${excludeHits.slice(0, 3).join(', ')}) — passt nicht zu "${poolTag.label}"`,
        };
    }
    return { off: false };
}

/** Mindestens ein positives Keyword/Label-Wort zum Pool-Tag. */
export function subtopicFitsParent(
    title: string,
    desc: string,
    tags: string[] | undefined,
    poolTag?: DynamicTag | null
): { ok: boolean; reason?: string } {
    if (!poolTag) return { ok: true };

    const off = subtopicLooksOffParent(title, desc, tags, poolTag);
    if (off.off) return { ok: false, reason: off.reason };

    const hay = `${title} ${desc} ${(tags || []).join(' ')}`.toLowerCase();
    const labelNorm = poolTag.label.toLowerCase();
    const labelParts = labelNorm.split(/[^a-zäöüß0-9]+/i).filter((w) => w.length >= 4);
    const candidates = [
        ...labelParts,
        ...poolTag.keywords.filter((k) => k.length >= 4),
    ];
    if (candidates.some((k) => hay.includes(k.toLowerCase()))) return { ok: true };

    // Tags tragen oft das Ressort-Label auch ohne Keyword im Titel
    const tagBlob = (tags || []).join(' ').toLowerCase();
    if (
        tagBlob.includes(labelNorm) ||
        labelParts.some((p) => tagBlob.includes(p)) ||
        tagBlob.includes(poolTag.id.replace(/-/g, ' '))
    ) {
        return { ok: true };
    }

    // Synonyme: ≥2 längere Titelwörter stecken in Intent/Beschreibung
    const descHay = `${poolTag.description} ${poolTag.intent || ''}`.toLowerCase();
    const titleWords = title
        .toLowerCase()
        .split(/[^a-zäöüß0-9]+/i)
        .filter((w) => w.length >= 5);
    if (titleWords.filter((w) => descHay.includes(w)).length >= 2) return { ok: true };

    return {
        ok: false,
        reason: `Kein thematischer Bezug zu „${poolTag.label}" (Keywords fehlen)`,
    };
}

/** Web-/Artikel-Treffer thematisch zum Pool filtern. */
export function materialFitsPool(
    title: string,
    teaser: string | undefined,
    url: string | undefined,
    poolTag?: DynamicTag | null
): boolean {
    if (!poolTag) return true;
    if (articleHitsExclude(title, teaser, url, poolTag.excludeKeywords)) return false;
    const hay = articleHaystack(title, teaser, url);
    const labelParts = poolTag.label
        .toLowerCase()
        .split(/[^a-zäöüß0-9]+/i)
        .filter((w) => w.length >= 4);
    const keys = [...labelParts, ...poolTag.keywords.filter((k) => k.length >= 4)];
    return keys.some((k) => hay.includes(k.toLowerCase()));
}
