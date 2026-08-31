/**
 * Plain-Text-Bereinigung für Web-/Artikel-Material und Story-Segmente.
 * Verhindert sichtbare HTML-/Nav-Snippets in der UX.
 */

const NAV_JUNK_RE =
    /\b(zur startseite|heise\+|anmelden|registrieren|newsletter|cookie(?:s)?|datenschutz|impressum|alle magazine|dunkles schema|push-nachrichten|menü schließen|skip to content|jetzt abonnieren|werbung|anzeige|facebook|twitter|whatsapp|email|print|teilen|drucken|zum inhalt springen|benachrichtigung|pfeil nach|merkliste|aufklappen|kommentare|abspielen|pause|wiederholen|lesedauer|schriftgröße|suche öffnen|hauptnavigation|nebennavigation|fußzeile|player:?\s*audio)\b/i;

const UI_CONCAT_RE =
    /(?:zum inhalt springen|benachrichtigung|pfeil nach (?:links|rechts)|merkliste|aufklappen|kommentare|abspielen|pause|wiederholen|lesedauer|schriftgröße|vorheriger artikel|nächster artikel|hauptnavigation|nebennavigation|fußzeile|player:?\s*audio|modell für musterung)+/gi;

const HOMEPAGE_TITLE_RE =
    /^(aktuell(e)? nachrichten|startseite|home|news|nachrichten online|faz\.net|spiegel online|tagesschau)\b/i;

export function decodeBasicEntities(text: string): string {
    return String(text || '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#(\d+);/g, (_, n) => {
            try {
                return String.fromCharCode(Number(n));
            } catch {
                return ' ';
            }
        })
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
            try {
                return String.fromCharCode(parseInt(h, 16));
            } catch {
                return ' ';
            }
        });
}

/**
 * Kürzt Text nie mitten im Satz (wenn möglich).
 * 1) Letztes Satzende (.!?) im Fenster
 * 2) sonst Wortgrenze
 * 3) erst dann harter Cut
 * Für sehr kurze Felder (maxLen < 40) nur Wortgrenze — keine Satzlogik.
 */
export function truncateAtBoundary(
    text: string,
    maxLen: number,
    opts?: { preferSentence?: boolean }
): string {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t || maxLen <= 0 || t.length <= maxLen) return t;

    // Sentence-aware ab 40 Zeichen; darunter z.B. Labels/Einheiten
    const preferSentence = opts?.preferSentence !== false && maxLen >= 40;
    const window = t.slice(0, maxLen);
    const minKeep = Math.max(8, Math.floor(maxLen * 0.35));

    if (preferSentence) {
        // Satzende inkl. optionaler Anführungszeichen danach
        let best = -1;
        for (let i = window.length - 1; i >= minKeep; i--) {
            const ch = window[i];
            if (ch === '.' || ch === '!' || ch === '?') {
                // Vermeide Abkürzungen wie "u.a." grob: Punkt nach 1 Buchstaben
                const prev = window[i - 1] || '';
                const prev2 = window[i - 2] || '';
                if (ch === '.' && /[a-zäöü]/i.test(prev) && (prev2 === ' ' || prev2 === '' || prev2 === '.')) {
                    // single-letter abbrev — skip
                    continue;
                }
                best = i;
                break;
            }
        }
        if (best >= minKeep) {
            let end = best + 1;
            while (end < window.length && /["'»”’)]/.test(window[end])) end++;
            return window.slice(0, end).trim();
        }
    }

    const sp = window.lastIndexOf(' ');
    if (sp >= Math.min(minKeep, maxLen - 1)) {
        return window.slice(0, sp).replace(/[,;:\-–—]\s*$/, '').trim();
    }
    return window.trim();
}

/** Unvollständige Enden abschneiden → nur komplette Sätze behalten. */
export function ensureCompleteSentences(text: string): string {
    if (!text || text.length < 20) return text;
    let trimmed = text.trim();
    // Schließende Anführungszeichen nach Satzzeichen ok
    if (/[.!?]["'»”’)]*$/.test(trimmed)) return trimmed;

    const lastPunct = Math.max(
        trimmed.lastIndexOf('.'),
        trimmed.lastIndexOf('!'),
        trimmed.lastIndexOf('?')
    );
    if (lastPunct >= 15) {
        let end = lastPunct + 1;
        while (end < trimmed.length && /["'»”’)]/.test(trimmed[end])) end++;
        return trimmed.slice(0, end).trim();
    }
    // Kein Satzende → nicht mitten im Wort/Satz stehen lassen
    return truncateAtBoundary(trimmed, Math.min(trimmed.length, 400), { preferSentence: false });
}

/** HTML/Markdown-Chrome → lesbarer Fließtext. */
export function toPlainText(raw: string, maxLen = 4000): string {
    let t = decodeBasicEntities(String(raw || ''));
    t = t
        .replace(/<header[\s\S]*?<\/header>/gi, ' ')
        .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
        .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
        .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<\/?(br|p|div|li|h[1-6]|tr|section|article)[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^\s*[-*•]\s+/gm, '')
        .replace(/\|/g, ' ')
        .replace(/\\\./g, '.')
        .replace(/Stand:\s*\d{1,2}\.\d{1,2}\.\d{4}(?:\s*•\s*\d{1,2}:\d{2}\s*Uhr)?/gi, ' ')
        .replace(/\b(?:Bildautor|Fotocredit|Foto|Bild|Credit|Quelle|Autor):\s*[^.\n;,]+/gi, ' ')
        .replace(/\b(?:picture alliance|dpa|afp|sid|reuters|epd|kna)\b/gi, ' ')
        .replace(UI_CONCAT_RE, ' ')
        .replace(/\b(facebook|twitter|whatsapp|email|print|share|teilen|drucken|zum inhalt springen|benachrichtigung|pfeil nach (?:links|rechts)|merkliste|aufklappen|kommentare|abspielen|pause|wiederholen|hauptnavigation|nebennavigation|fußzeile|player:?\s*audio)\b/gi, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
    if (maxLen > 0 && t.length > maxLen) {
        t = truncateAtBoundary(t, maxLen, { preferSentence: maxLen >= 40 });
        if (maxLen >= 40) t = ensureCompleteSentences(t);
    }
    return t;
}

/** Typische Portal-Navigation / Cookie-Chrome statt Artikelkörper. */
export function looksLikeJunkBody(text: string): boolean {
    const plain = toPlainText(text, 2000);
    if (plain.length < 80) return true;
    const lower = plain.toLowerCase();
    const navHits = (lower.match(NAV_JUNK_RE) || []).length;
    if (navHits >= 6) return true;

    const lines = plain.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 8) {
        const short = lines.filter((l) => l.length < 42).length;
        if (short / lines.length >= 0.85) return true;
    }

    // Wenig echte Sätze, viel Menü
    const sentences = plain.split(/[.!?]/).filter((s) => s.trim().length > 40);
    if (sentences.length === 0 && navHits >= 4) return true;
    return false;
}

export function isWeakPageTitle(title: string): boolean {
    const t = toPlainText(title, 200).trim();
    if (t.length < 12) return true;
    if (HOMEPAGE_TITLE_RE.test(t)) return true;
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(t)) return true;
    return false;
}

/** Ersten brauchbaren Fließtext-Ausschnitt (vollständige Sätze, kein Menü/Nav-Müll). */
export function extractReadableSnippet(raw: string, maxLen = 800): string {
    const plain = toPlainText(raw, 8000);
    if (!plain || looksLikeJunkBody(plain)) {
        const best = plain
            .split(/\n+/)
            .map((l) => l.trim())
            .filter((l) => l.length >= 50 && /[.!?,]/.test(l) && !NAV_JUNK_RE.test(l))
            .sort((a, b) => b.length - a.length)[0];
        if (!best) return '';
        return best.length > maxLen ? `${best.slice(0, maxLen).replace(/\s+\S*$/, '')}.` : best;
    }

    const sentences = plain
        .replace(/\s+/g, ' ')
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 25 && !NAV_JUNK_RE.test(s));

    if (sentences.length === 0) {
        const fallback = plain.replace(/\s+/g, ' ');
        return fallback.length > maxLen ? `${fallback.slice(0, maxLen).replace(/\s+\S*$/, '')}.` : fallback;
    }

    let out = '';
    for (const s of sentences) {
        if ((out + ' ' + s).trim().length > maxLen && out.length >= 100) break;
        out = (out ? `${out} ${s}` : s).trim();
    }

    // Stelle sicher, dass der Text sauber mit Satzzeichen endet
    if (!/[.!?]$/.test(out)) {
        const lastDot = out.lastIndexOf('.');
        if (lastDot > 50) {
            out = out.slice(0, lastDot + 1);
        } else {
            out += '.';
        }
    }
    return out;
}

export function cleanTitle(title: string): string {
    return toPlainText(title, 160)
        .replace(/\s*[|–—-]\s*(heise online|FAZ\.NET|SPIEGEL|ZEIT ONLINE|tagesschau\.de|consumo\.ch.*|Yahoo.*|Euronews|ADAC|ADAC.*|fvw.*|BR24).*$/i, '')
        .replace(/\s*[|–—-]\s*[a-z0-9.-]+\.[a-z]{2,}.*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Rekursive Säuberung von Story-Segmenten vor Auslieferung/Cache. */
export function sanitizeStorySegments<T>(data: T): T {
    if (!data) return data;

    const cleanStr = (s: string, keyName?: string): string => {
        if (typeof s !== 'string') return s;
        // Keep URLs intact
        if (/^https?:\/\//i.test(s.trim())) return s.trim();

        const cleaned = s
            .replace(/```(?:json)?/gi, '')
            .replace(/EXAKTES JSON-ANTWORT-SCHEMA[\s\S]*$/gi, '')
            .replace(/<[^>]+>/g, ' ') // Complete HTML tag stripping
            .replace(/Stand:\s*\d{1,2}\.\d{1,2}\.\d{4}(?:\s*•\s*\d{1,2}:\d{2}\s*Uhr)?/gi, ' ')
            .replace(/\b(?:Bildautor|Fotocredit|Foto|Bild|Credit|Quelle|Autor):\s*[^.\n;,]+/gi, ' ')
            .replace(/\b(?:picture alliance|dpa|afp|sid|reuters|epd|kna)\b/gi, ' ')
            .replace(/(?:Hauptnavigation|Nebennavigation|Inhalt|Fußzeile|Player:?\s*audio|Modell für Musterung|Zum Inhalt springen|Benachrichtigung|Pfeil nach links|Pfeil nach rechts|Merkliste|Aufklappen|Kommentare|Abspielen|Pause|Wiederholen)+/gi, ' ')
            .replace(/\b(zum inhalt springen|benachrichtigung|pfeil nach (?:links|rechts)|merkliste|aufklappen|kommentare|abspielen|pause|wiederholen|lesedauer|schriftgröße|facebook|twitter|whatsapp|email|print|teilen|drucken|hauptnavigation|nebennavigation|fußzeile|player:?\s*audio)\b/gi, ' ')
            .replace(/^[a-z0-9.-]+\.[a-z]{2,}\s*:\s*/i, '')
            .replace(/\b(tagesschau\.de|BR24|spiegel\.de|faz\.net|zeit\.de)\b/gi, '')
            .replace(/#\s*/g, '')
            .replace(/\\\./g, '.')
            .replace(/\s+/g, ' ')
            .trim();

        // Fließtext-Felder: nie mitten im Satz enden
        if (keyName && /text|paras|desc|intro|closingQuote|overview|teaser|pitch|summary|headline|note|label/i.test(keyName)) {
            return ensureCompleteSentences(cleaned);
        }
        return cleaned;
    };

    const walk = (val: unknown, keyName?: string): unknown => {
        if (typeof val === 'string') {
            if (keyName && /url|src|href|image|avatar/i.test(keyName)) {
                return val.trim();
            }
            return cleanStr(val, keyName);
        }
        if (Array.isArray(val)) {
            if (keyName === 'chapters') {
                return val.slice(0, 3).map((v) => walk(v, keyName));
            }
            return val.map((v) => walk(v, keyName));
        }
        if (val && typeof val === 'object') {
            const res: Record<string, unknown> = {};
            for (const k of Object.keys(val)) {
                res[k] = walk((val as Record<string, unknown>)[k], k);
            }
            return res;
        }
        return val;
    };

    return walk(data) as T;
}
