/**
 * Story-Daten: extrahiert Quellzahlen und baut ein schlankes, erzählerisches
 * daten-Segment (Highlights + wenige sinnvolle Visuals) — keine Fake-Charts.
 *
 * Qualitätsregeln:
 * - Keine UI-/Copyright-/Datums-Müllzahlen
 * - Lesbare Labels (Satzfragmente / Rollen), kein Stopwort-Wortsalat
 * - % nur als Bar, wenn sie wie Anteile wirken; sonst Versus Ist/Ziel
 */

export type SourceFact = {
    value: string;
    unit: string;
    label: string;
    context: string;
    source: string;
    role?: FactRole;
    /** article = Story-Quellen, context = Web/Studien-Ergänzung */
    origin?: 'article' | 'context';
};

type FactRole = 'actual' | 'target' | 'ceiling' | 'share' | 'other';

type ArticleLike = {
    title?: string;
    source?: string;
    sourceName?: string;
    content?: string;
    fullContent?: string;
};

/** Units that usually signal real journalistic figures */
const UNIT_HINT =
    '(?:%|Prozent|Prozentpunkte?|€|Euro|Dollar|\\$|Mio\\.?|Mrd\\.?|Millionen|Milliarden|Mrd|Mio|Personen|Soldaten|Menschen|Haushalte|Betroffene|Tote|Verletzte|Flüchtlinge|km|kg|t|ha|m²|m2)';

const NUMBER =
    '(?:\\d{1,3}(?:[.\\s]\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?|\\d+)';

const FACT_RE = new RegExp(`(${NUMBER})\\s*(${UNIT_HINT})\\b`, 'gi');

const SKIP_YEAR = /^(19|20)\d{2}$/;

/** Context / chrome that is never a story fact */
const JUNK_CONTEXT =
    /urheberrecht|artikel\s*anh[oö]ren|cookie|newsletter|anzeige|werbung|datenschutz|impressum|abonnieren|teilen\s*sie|javascript|browser|mehr\s*lesen|lesen\s*sie\s*mehr|weiterlesen|zur\s*startseite|alle\s*rechte|hinzufügen|podcast|abspielen|minuten\s*(lesen|audio)?|wkzo\.com|subscribe|sign\s*up|click\s*here|©|alle bilder|bildrechte/i;

const JUNK_LABEL =
    /urheberrecht|artikel\s*anh|cookie|newsletter|anzeige|datenschutz|impressum|javascript|lesen\s*sie|nein\.?$|undefined|n\/a|kennzahl|datenpunkt/i;

const HL_COLORS = ['#0284c7', '#6d28d9', '#0d9488', '#b45309', '#be123c', '#4338ca'];

function cleanText(s: string): string {
    return String(s || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&[a-z]+;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function parseNumeric(value: string): number | null {
    const raw = String(value || '').trim();
    // German: 3.200 = 3200, 3,2 = 3.2
    if (/\d\.\d{3}/.test(raw) && !/,\d/.test(raw)) {
        const n = parseFloat(raw.replace(/\./g, ''));
        return Number.isFinite(n) ? n : null;
    }
    const n = parseFloat(raw.replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
}

function normalizeUnit(u: string): string {
    const t = String(u || '').toLowerCase().trim();
    if (!t) return '';
    if (/%|prozentpunkt|prozent/.test(t)) return '%';
    if (/€|euro/.test(t)) return '€';
    if (/\$|dollar|usd/.test(t)) return '$';
    if (/mio|million/.test(t)) return 'Mio.';
    if (/mrd|milliard/.test(t)) return 'Mrd.';
    if (/person|mensch|betroffen|soldat|haushalt|tote|verletzte|flüchtling/.test(t)) {
        return 'Personen';
    }
    if (/^km$/i.test(t)) return 'km';
    if (/^kg$/i.test(t)) return 'kg';
    return t.slice(0, 16);
}

/** Full sentence (or clause) around a match index. */
function sentenceAround(text: string, index: number, len: number): string {
    const breakAt = (dir: -1 | 1, from: number) => {
        const marks = ['.', '!', '?', ';', '\n'];
        if (dir < 0) {
            let best = 0;
            for (const m of marks) {
                const i = text.lastIndexOf(m, from);
                if (i > best) best = i + 1;
            }
            return best;
        }
        let best = text.length;
        for (const m of marks) {
            const i = text.indexOf(m, from);
            if (i !== -1 && i < best) best = i + 1;
        }
        return best;
    };
    const start = breakAt(-1, Math.max(0, index - 1));
    const end = breakAt(1, index + len);
    return cleanText(text.slice(start, end)).slice(0, 240);
}

function detectRole(context: string, value: string, unit: string): FactRole {
    const c = context.toLowerCase();
    const n = parseNumeric(value);
    if (unit === '%' && n === 100 && /unrealistisch|nicht erreichbar|unmöglich|theoretisch|niemals|nie erreichen/.test(c)) {
        return 'ceiling';
    }
    if (/ziel|sollwert|soll-?wert|vorgesehen|anstreben|angestrebt|planen|geplant|bis\s*20\d{2}|vorgabe|marke von/.test(c)) {
        return 'target';
    }
    if (/anteil|quote\b|davon|verteilung|zusammensetzung/.test(c)) return 'share';
    if (
        /nur\s+\d|lediglich|jedoch|aktuell|betrug|erreicht|waren|sind\s+\d|im\s+(ersten|zweiten)|halbjahr|quartal|ist\s+bei|lagen?\s+bei|pünktlich|gemessen/.test(
            c
        )
    ) {
        return 'actual';
    }
    return 'other';
}

const ROLE_PREFIX: Record<FactRole, string> = {
    actual: 'Ist',
    target: 'Ziel',
    ceiling: 'Theoretisch',
    share: 'Anteil',
    other: '',
};

/**
 * Build a human-readable label from the sentence — keep grammar, don't bag-of-words.
 */
function labelFromContext(context: string, value: string, unit: string, role: FactRole): string {
    let s = cleanText(context)
        .replace(/^[„"'\s]+/, '')
        .replace(/[„"']+/g, '');

    // Drop leading title fragments glued with "?." or ". "
    // e.g. "Headline?. Nur 60 Prozent …" → "Nur 60 Prozent …"
    const qSplit = s.split(/\?\.\s+/);
    if (qSplit.length > 1) s = qSplit[qSplit.length - 1];
    const parts = s.split(/\.\s+/).filter(Boolean);
    if (parts.length > 1) {
        const withNum = parts.find((p) => p.includes(value)) || parts[parts.length - 1];
        s = withNum;
    }

    // Normalize unit display in sentence
    s = s
        .replace(/\s+/g, ' ')
        .replace(/\bProzent\b/gi, '%')
        .trim();

    // Remove trailing source noise
    s = s.replace(/\s*[\(\[]?(Quelle|Foto|Bild):.*$/i, '').trim();

    // Prefer compact role label for actual/target/ceiling (clearer than long sentences)
    if (role === 'target' || role === 'ceiling' || role === 'actual') {
        const compact = compactRoleLabel(s, value, unit, role);
        if (compact) return compact;
    }

    // Shorten long sentences: keep from start if number is early, else window around number
    if (s.length > 90) {
        const idx = s.indexOf(value);
        if (idx > 50) {
            const start = Math.max(0, s.lastIndexOf(' ', Math.max(0, idx - 35)) + 1);
            s = (start > 0 ? '…' : '') + s.slice(start);
        }
        if (s.length > 90) {
            const cut = s.lastIndexOf(' ', 88);
            s = s.slice(0, cut > 40 ? cut : 88).trim() + '…';
        }
    }

    // Capitalize
    if (s && /^[a-zäöü]/.test(s)) s = s.charAt(0).toUpperCase() + s.slice(1);
    return s.slice(0, 96) || `${value}${unit ? ` ${unit}` : ''}`;
}

function compactRoleLabel(context: string, value: string, unit: string, role: FactRole): string {
    const c = context.toLowerCase();
    // Domain keywords
    let topic = '';
    if (/pünktlich/.test(c)) topic = 'Pünktlichkeit';
    else if (/verspät/.test(c)) topic = 'Verspätungen';
    else if (/arbeitslos/.test(c)) topic = 'Arbeitslosigkeit';
    else if (/inflation|preissteigerung/.test(c)) topic = 'Inflation';
    else if (/zustimmung|umfrage/.test(c)) topic = 'Zustimmung';
    else if (/wahl|stimme/.test(c)) topic = 'Stimmenanteil';
    else if (/wachstum|bip|gdp/.test(c)) topic = 'Wachstum';
    else if (/flüchtling|asyl/.test(c)) topic = 'Geflüchtete';
    else if (/tote|gestorben|opfer/.test(c)) topic = 'Opfer';
    else if (/verletz/.test(c)) topic = 'Verletzte';
    else if (/fahrgast|passagier/.test(c)) topic = 'Fahrgäste';
    else if (/bonus|manager/.test(c)) topic = 'Manager-Boni';

    const scope =
        (/fernverkehr/.test(c) && 'Fernverkehr') ||
        (/nahverkehr|regional/.test(c) && 'Nahverkehr') ||
        (/deutschland|bundesweit/.test(c) && 'bundesweit') ||
        (/europa|eu\b/.test(c) && 'EU') ||
        '';

    const when =
        (/erste[ns]?\s*halbjahr|1\.\s*halbjahr|\bh1\b/.test(c) && '1. Halbjahr') ||
        (/zweite[ns]?\s*halbjahr|2\.\s*halbjahr|\bh2\b/.test(c) && '2. Halbjahr') ||
        (/bis\s*(20\d{2})/.exec(c)?.[1] && `bis ${/bis\s*(20\d{2})/.exec(c)?.[1]}`) ||
        '';

    // Fallback topic from org/domain if no keyword hit
    if (!topic) {
        if (/bahn|deutsche\s*bahn|\bdb\b/.test(c)) topic = 'Bahn';
        else if (/ziel der/.test(c) && role === 'target') topic = 'Zielmarke';
    }

    if (role === 'target') {
        if (topic) return [topic + ' — Ziel', scope, when].filter(Boolean).join(', ').slice(0, 72);
        return ['Zielwert', scope, when].filter(Boolean).join(', ').slice(0, 72);
    }
    if (role === 'actual') {
        if (topic) return [topic + ' — Ist', scope, when].filter(Boolean).join(', ').slice(0, 72);
        return ['Ist-Wert', scope, when].filter(Boolean).join(', ').slice(0, 72);
    }
    if (role === 'ceiling') {
        if (topic) return `${topic} — 100 % unrealistisch`.slice(0, 72);
        return '100 % — laut Quelle unrealistisch';
    }
    if (topic) {
        return [topic, scope, when].filter(Boolean).join(', ').slice(0, 72);
    }
    return '';
}

function isDateNoise(body: string, index: number, value: string, unit: string): boolean {
    if (unit) return false;
    // 04.08.2024 or 4.8.24 around match
    const window = body.slice(Math.max(0, index - 2), index + value.length + 8);
    if (/\d{1,2}\.\d{1,2}(\.\d{2,4})?/.test(window)) return true;
    if (/\d{1,2}\/\d{1,2}(\/\d{2,4})?/.test(window)) return true;
    return false;
}

function isJunkFact(value: string, unit: string, context: string, label: string): boolean {
    if (JUNK_CONTEXT.test(context) || JUNK_LABEL.test(label) || JUNK_LABEL.test(context)) return true;
    if (SKIP_YEAR.test(value) && !unit) return true;

    const n = parseNumeric(value);
    if (n === null) return true;

    // Require a real unit for almost everything (FACT_RE already requires unit)
    const u = normalizeUnit(unit);
    if (!u) return true;

    // Leading-zero percentages like "08 %" from OCR/UI are usually noise
    if (u === '%' && /^0\d+$/.test(value.replace(',', ''))) return true;

    // Tiny bare-looking percentages without journalistic framing
    if (u === '%' && n > 100) return true;

    // Context too short or only the number
    if (context.replace(value, '').replace(unit, '').trim().length < 12) return true;

    // Rhetorical / negation without substance: "08 Prozent? Nein."
    if (/\?\s*nein/i.test(context) && context.length < 40) return true;

    // Label still empty/garbage
    if (!label || label.length < 8) return true;
    if (JUNK_LABEL.test(label)) return true;

    // Word-salad detector: too many Capitalized tokens with no verbs/connectors and very short words ratio
    const words = label.split(/\s+/);
    if (words.length >= 6) {
        const stop = words.filter((w) =>
            /^(der|die|das|und|oder|von|im|in|bei|mit|nur|bis|ist|sind|als|auf|für|an|zu)$/i.test(w)
        ).length;
        // bag-of-nouns from old algorithm often has 0 stopwords
        if (stop === 0 && !/[—–,:]|Ist|Ziel|Anteil/.test(label) && words.every((w) => w.length > 2)) {
            // still allow compact role labels with — 
            if (!/—/.test(label) && words.length > 5) return true;
        }
    }

    return false;
}

function factQuality(f: SourceFact): number {
    let s = 0;
    if (f.unit) s += 4;
    if (f.unit === '%') s += 3;
    if (f.unit === '€' || f.unit === '$' || f.unit === 'Mio.' || f.unit === 'Mrd.') s += 3;
    if (f.unit === 'Personen') s += 2;
    if (f.role === 'actual') s += 4;
    if (f.role === 'target') s += 3;
    if (f.role === 'ceiling') s += 1; // keep but lower than actual/target
    if (f.role === 'share') s += 3;
    if (f.label.includes('—')) s += 2;
    if (f.context.length > 40 && f.context.length < 200) s += 2;
    if (JUNK_CONTEXT.test(f.context)) s -= 20;
    // Prefer mid-range story numbers over extremes without role
    const n = parseNumeric(f.value);
    if (f.unit === '%' && n !== null && n > 0 && n < 100) s += 1;
    if (f.unit === '%' && n === 100 && f.role !== 'ceiling') s -= 2;
    // Longer readable labels
    if (f.label.length >= 16 && f.label.length <= 80) s += 2;
    return s;
}

/** Zieht konkrete Zahlen mit Kontext aus den Story-Quellen. */
export function extractNumericFacts(articles: ArticleLike[], limit = 10): SourceFact[] {
    const seen = new Set<string>();
    const facts: SourceFact[] = [];

    for (const a of articles) {
        const source = cleanText(a.sourceName || a.source || 'Quelle').slice(0, 48);
        // Prefer body over title to avoid headline pollution in sentenceAround
        const bodyOnly = cleanText(a.fullContent || a.content || '');
        const title = cleanText(a.title || '');
        const body = bodyOnly.length >= 40 ? bodyOnly : cleanText(`${title}. ${bodyOnly}`);
        if (body.length < 40) continue;

        FACT_RE.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = FACT_RE.exec(body)) !== null && facts.length < limit * 5) {
            const value = m[1].replace(/\s/g, '');
            const unitRaw = (m[2] || '').trim();
            const unit = normalizeUnit(unitRaw);
            if (!unit) continue;
            if (isDateNoise(body, m.index, value, unit)) continue;

            const context = sentenceAround(body, m.index, m[0].length);
            if (context.length < 20) continue;
            if (JUNK_CONTEXT.test(context)) continue;

            const role = detectRole(context, value, unit);
            const label = labelFromContext(context, value, unit, role);

            if (isJunkFact(value, unit, context, label)) continue;

            // De-dupe by value+unit+role (same 60% actual once)
            const key = `${value}|${unit}|${role}|${source}`.toLowerCase();
            if (seen.has(key)) continue;
            // Also skip same value+unit with weaker label
            const dupKey = `${value}|${unit}`;
            const existing = facts.find((f) => `${f.value}|${f.unit}` === dupKey);
            if (existing) {
                const candidate: SourceFact = { value, unit, label, context, source, role };
                if (factQuality(candidate) > factQuality(existing)) {
                    Object.assign(existing, candidate);
                }
                continue;
            }
            seen.add(key);

            facts.push({ value, unit, label, context, source, role });
        }
    }

    facts.sort((a, b) => factQuality(b) - factQuality(a));
    return facts.slice(0, limit);
}

/** Merge article facts with web/study context facts (article wins on same value+unit). */
export function mergeSourceFacts(
    primary: SourceFact[],
    secondary: SourceFact[],
    limit = 12
): SourceFact[] {
    const out: SourceFact[] = primary.map((f) => ({
        ...f,
        origin: f.origin || 'article',
    }));
    const keys = new Set(out.map((f) => `${f.value}|${normalizeUnit(f.unit)}`.toLowerCase()));
    for (const f of secondary) {
        const key = `${f.value}|${normalizeUnit(f.unit)}`.toLowerCase();
        if (keys.has(key)) continue;
        out.push({ ...f, origin: f.origin || 'context' });
        keys.add(key);
        if (out.length >= limit) break;
    }
    return out.slice(0, limit);
}

export function formatFactsForPrompt(facts: SourceFact[]): string {
    if (!facts.length) {
        return `EXTRAHIERTE ZAHLEN: Noch keine Zahlen gefunden.
Für daten: nutze belegte Zahlen aus Artikeln ODER aus Kontext-Studien/Web (mit Quelle).
KEINE erfundenen Prozente, KEINE Fake-Diagramme. Wenn gar nichts: ehrliches intro.`;
    }

    const lines = facts.map((f, i) => {
        const role = f.role && f.role !== 'other' ? ` [${f.role}]` : '';
        const origin = f.origin === 'context' ? ' [Kontext/Studie]' : '';
        return `${i + 1}. ${f.value}${f.unit ? ` ${f.unit}` : ''}${role}${origin} — „${f.label}" — Kontext: ${f.context} (${f.source})`;
    });
    return `EXTRAHIERTE ZAHLEN (PFLICHT-Basis für daten — Artikel + ggf. Web/Studien):
${lines.join('\n')}
REGELN für daten:
- daten MUSS Zahlen zeigen (mind. 2 highlights). Nutze diese Liste — inkl. [Kontext/Studie]-Einträge.
- Jedes highlight: value+unit aus dieser Liste, label = kurze klare Aussage (nicht Wortsalat), note = Quellenname.
- versus: nur Ist vs Ziel (gleiche Einheit), z.B. 60 % Ist gegen 70 % Ziel.
- bar/donut: NUR wenn Werte echte Anteile einer Verteilung sind (Summe ≈ 100).
- table: max 4 Zeilen, Labels verständlich, Quelle nennen.
- VERBOTEN: gauge, radar, area, erfundene Zeitreihen, UI-Zahlen.
- intro: 1–2 Sätze, was die Zahlen für die Story bedeuten. sourceNote: Quellen nennen.`;
}

type Highlight = {
    value: string;
    unit: string;
    trend?: string;
    label: string;
    note?: string;
    color?: string;
};

type Visual = Record<string, unknown> & { type?: string; title?: string; color?: string };

function normalizeType(t: unknown): string {
    return String(t || '')
        .toLowerCase()
        .replace(/[_-]/g, '');
}

const BANNED_VISUAL_TYPES = new Set([
    'gauge',
    'meter',
    'radar',
    'spider',
    'area',
    'sparkline',
    'proportional',
]);

function cleanLabel(s: string, value?: string): string {
    let t = cleanText(s);
    if (!t || t.length < 3) return '';
    if (value && (t === value || t === `${value}`)) return '';
    if (/^\d+([.,]\d+)?%?$/.test(t)) return '';
    if (JUNK_LABEL.test(t)) return '';
    if (/kennzahl|datenpunkt|wert|n\/a|undefined/i.test(t)) return '';
    // Fix truncated mid-word from older pipelines
    t = t.replace(/\s+[a-zäöü]{1,2}$/i, '').trim();
    return t.slice(0, 90);
}

function labelLooksReadable(label: string): boolean {
    const t = cleanText(label);
    if (t.length < 8 || t.length > 100) return false;
    if (JUNK_LABEL.test(t)) return false;
    // Reject pure bag-of-words (5+ tokens, no punctuation/role dash, no function words)
    const words = t.split(/\s+/);
    if (words.length >= 6 && !/[—–,:().]/.test(t)) {
        const func = words.filter((w) =>
            /^(der|die|das|und|oder|von|im|in|bei|mit|nur|bis|ist|sind|als|auf|für|an|zu|—|ist|ziel|anteil)$/i.test(
                w
            )
        ).length;
        if (func === 0) return false;
    }
    return true;
}

function highlightIsStrong(h: Highlight): boolean {
    const val = String(h.value || '').trim();
    const label = cleanLabel(h.label || '', val);
    if (!val || val.length > 24) return false;
    if (!label || label.length < 6) return false;
    if (!labelLooksReadable(label)) return false;
    if (!h.unit && /^\d{1,2}$/.test(val)) return false;
    if (JUNK_LABEL.test(label) || JUNK_CONTEXT.test(label)) return false;
    return true;
}

function visualIsUsable(v: Visual): boolean {
    const t = normalizeType(v.type);
    if (!t || BANNED_VISUAL_TYPES.has(t)) return false;

    if (['callout', 'bigstat', 'number', 'kpi', 'bignumber'].includes(t)) {
        return Boolean(v.bigNumber || v.value);
    }
    if (t === 'versus' || t === 'statpair' || t === 'pair' || t === 'delta') {
        const left = (v.left || v.a) as { value?: string; unit?: string; label?: string } | undefined;
        const right = (v.right || v.b) as { value?: string; unit?: string; label?: string } | undefined;
        if (!left?.value || !right?.value) return false;
        const u1 = normalizeUnit(String(left.unit || ''));
        const u2 = normalizeUnit(String(right.unit || ''));
        if (u1 && u2 && u1 !== u2) return false;
        if (left.label && !labelLooksReadable(String(left.label)) && String(left.label).length > 20) {
            return false;
        }
        return true;
    }
    if (t === 'comparison') return Boolean(v.value && v.analogy);
    if (t === 'ranking') {
        const items = v.items as Array<{ label?: string }> | undefined;
        return Array.isArray(items) && items.length >= 2 && items.every((it) => it.label);
    }
    if (t === 'table' || t === 'matrix') {
        const rows = (v.rows || v.items) as unknown[] | undefined;
        return Array.isArray(rows) && rows.length >= 1;
    }
    if (t === 'bar' || t === 'donut' || t === 'pie') {
        const items = v.items as Array<{ pct?: number; label?: string }> | undefined;
        if (!Array.isArray(items) || items.length < 2) return false;
        const pcts = items.map((it) => Number(it.pct));
        if (pcts.some((p) => !Number.isFinite(p) || p < 0 || p > 100)) return false;
        if (t === 'donut' || t === 'pie') {
            const sum = pcts.reduce((a, b) => a + b, 0);
            if (sum < 85 || sum > 115) return false;
        }
        // Bar of mixed KPIs is OK only with readable labels
        return items.every((it) => cleanLabel(String(it.label || '')) && labelLooksReadable(String(it.label)));
    }
    if (Array.isArray(v.items)) return (v.items as unknown[]).length > 0;
    return false;
}

function factsToHighlights(facts: SourceFact[]): Highlight[] {
    const ranked = [...facts].sort((a, b) => factQuality(b) - factQuality(a));
    const out: Highlight[] = [];
    for (const f of ranked) {
        if (out.length >= 4) break;
        // Prefer actual/target over ceiling when filling
        if (f.role === 'ceiling' && out.length >= 2) continue;
        const h: Highlight = {
            value: f.value,
            unit: f.unit,
            label: f.label,
            note: f.source,
            color: HL_COLORS[out.length % HL_COLORS.length],
        };
        if (highlightIsStrong(h)) out.push(h);
    }
    return out;
}

type FactRow = {
    value: string;
    unit: string;
    label: string;
    context: string;
    source: string;
    num: number | null;
    role?: FactRole;
};

function toFactRows(facts: SourceFact[], highlights: Highlight[]): FactRow[] {
    if (facts.length) {
        return facts.map((f) => ({
            value: f.value,
            unit: f.unit,
            label: f.label,
            context: f.context,
            source: f.source,
            num: parseNumeric(f.value),
            role: f.role,
        }));
    }
    return highlights.map((h) => ({
        value: h.value,
        unit: h.unit,
        label: h.label,
        context: h.label,
        source: h.note || 'Quelle',
        num: parseNumeric(h.value),
        role: detectRole(h.label, h.value, h.unit),
    }));
}

/**
 * Percentages that form a real distribution (sum ~100) → bar/donut OK.
 * Otherwise mixed KPIs (Ist/Ziel/Ceiling) must NOT be sold as "Anteile".
 */
function looksLikeDistribution(items: FactRow[]): boolean {
    if (items.length < 2) return false;
    if (!items.every((r) => r.unit === '%' && r.num !== null && r.num >= 0 && r.num <= 100)) {
        return false;
    }
    const sum = items.reduce((a, r) => a + (r.num as number), 0);
    if (sum >= 85 && sum <= 115) return true;
    // All explicitly share role
    if (items.every((r) => r.role === 'share')) return true;
    return false;
}

function pickActualTargetPair(rows: FactRow[]): { actual: FactRow; target: FactRow } | null {
    const actuals = rows.filter((r) => r.role === 'actual' && r.unit === '%');
    const targets = rows.filter((r) => r.role === 'target' && r.unit === '%');
    if (actuals.length && targets.length) {
        return { actual: actuals[0], target: targets[0] };
    }
    // Fallback: two % with different values, prefer lower as actual if one has "ziel" in label
    const pcts = rows.filter((r) => r.unit === '%' && r.num !== null && r.role !== 'ceiling');
    if (pcts.length >= 2) {
        const t = pcts.find((r) => r.role === 'target' || /ziel/i.test(r.label));
        const a = pcts.find((r) => r !== t && (r.role === 'actual' || /ist|pünktlich|nur/i.test(r.label)));
        if (a && t) return { actual: a, target: t };
    }
    return null;
}

/**
 * Deterministic story visuals from real facts only.
 */
function buildStoryVisuals(
    highlights: Highlight[],
    facts: SourceFact[],
    subtopicTitle: string
): Visual[] {
    const pool = highlights.length ? highlights : factsToHighlights(facts);
    const rows = toFactRows(
        facts.filter((f) => factQuality(f) >= 4),
        pool
    ).filter((r) => labelLooksReadable(r.label) || r.role === 'actual' || r.role === 'target');

    if (!pool.length && !rows.length) return [];

    const visuals: Visual[] = [];
    const usedTypes = new Set<string>();
    const push = (v: Visual) => {
        const t = normalizeType(v.type);
        if (usedTypes.has(t) || visuals.length >= 3) return;
        usedTypes.add(t);
        visuals.push(v);
    };

    // Prefer actual over first pool item for callout
    const actualRow = rows.find((r) => r.role === 'actual') || rows[0];
    const top =
        pool.find(
            (h) =>
                actualRow &&
                h.value === actualRow.value &&
                normalizeUnit(h.unit) === normalizeUnit(actualRow.unit)
        ) ||
        pool[0] || {
            value: actualRow?.value || '',
            unit: actualRow?.unit || '',
            label: actualRow?.label || '',
            note: actualRow?.source || '',
        };

    if (top.value) {
        push({
            type: 'callout',
            title: 'Leitkennzahl der Story',
            bigNumber: top.value,
            unit: top.unit || '',
            context: top.label,
            source: top.note || actualRow?.source || 'Quellen',
            color: HL_COLORS[0],
            featured: true,
        });
    }

    // Prefer Ist vs Ziel versus over dumping all % into a bar
    const pair = pickActualTargetPair(rows);
    if (pair) {
        const labelFor = (row: FactRow) => {
            const hl = pool.find(
                (h) =>
                    h.value === row.value &&
                    normalizeUnit(h.unit) === normalizeUnit(row.unit) &&
                    labelLooksReadable(h.label)
            );
            return (hl?.label || row.label).slice(0, 48);
        };
        push({
            type: 'versus',
            title: 'Ist vs. Ziel',
            left: {
                label: labelFor(pair.actual),
                value: pair.actual.value,
                unit: pair.actual.unit || '%',
            },
            right: {
                label: labelFor(pair.target),
                value: pair.target.value,
                unit: pair.target.unit || '%',
            },
            source: `${pair.actual.source} · ${pair.target.source}`,
            color: HL_COLORS[1],
        });
    } else {
        const pctRows = rows.filter(
            (r) => r.unit === '%' && r.num !== null && r.role !== 'ceiling' && labelLooksReadable(r.label)
        );
        if (looksLikeDistribution(pctRows)) {
            push({
                type: 'bar',
                title: 'Anteile',
                caption: 'Verteilung laut Quellen',
                items: pctRows.slice(0, 5).map((r) => ({
                    label: r.label.slice(0, 48),
                    pct: Math.round(r.num as number),
                    note: r.source,
                })),
                source: [...new Set(pctRows.map((r) => r.source))].slice(0, 3).join(' · '),
                color: HL_COLORS[1],
            });
        } else {
            // Same unit ranking only for non-% or clear comparable magnitudes (not mixed roles)
            const byUnit = new Map<string, FactRow[]>();
            for (const r of rows) {
                if (!r.unit || r.role === 'ceiling') continue;
                if (!labelLooksReadable(r.label)) continue;
                const list = byUnit.get(r.unit) || [];
                if (list.some((x) => x.value === r.value)) continue;
                list.push(r);
                byUnit.set(r.unit, list);
            }
            let best: FactRow[] | null = null;
            let bestUnit = '';
            for (const [u, list] of byUnit) {
                if (list.length >= 3 && list.length > (best?.length || 0)) {
                    best = list;
                    bestUnit = u;
                }
            }
            if (best && bestUnit !== '%') {
                const sorted = [...best].sort((a, b) => (b.num ?? 0) - (a.num ?? 0)).slice(0, 5);
                push({
                    type: 'ranking',
                    title: `Vergleich (${bestUnit})`,
                    caption: 'Gleiche Einheit, belegte Werte',
                    items: sorted.map((r, idx) => ({
                        rank: idx + 1,
                        label: r.label.slice(0, 48),
                        value: r.value,
                        unit: bestUnit,
                    })),
                    source: [...new Set(sorted.map((r) => r.source))].slice(0, 3).join(' · '),
                    color: HL_COLORS[1],
                });
            } else if (pctRows.length >= 2 && !pair) {
                // Two comparable % KPIs without clear roles → versus top two by quality
                const [a, b] = pctRows;
                push({
                    type: 'versus',
                    title: 'Im Vergleich',
                    left: { label: a.label.slice(0, 48), value: a.value, unit: a.unit },
                    right: { label: b.label.slice(0, 48), value: b.value, unit: b.unit },
                    source: `${a.source} · ${b.source}`,
                    color: HL_COLORS[1],
                });
            }
        }
    }

    // Evidence table: max 4 clean rows; prefer actual/target; ceiling last; use best labels
    const tableRows = [...rows]
        .filter((r) => labelLooksReadable(r.label) || r.role === 'actual' || r.role === 'target')
        .sort((a, b) => {
            const rank = (r: FactRow) =>
                r.role === 'actual' ? 0 : r.role === 'target' ? 1 : r.role === 'ceiling' ? 3 : 2;
            return rank(a) - rank(b);
        })
        .slice(0, 4);

    if (tableRows.length >= 1) {
        push({
            type: 'table',
            title: 'Belegte Kennzahlen',
            columns: [
                { key: 'label', label: 'Aussage' },
                { key: 'value', label: 'Wert' },
                { key: 'source', label: 'Quelle' },
            ],
            rows: tableRows.map((f) => {
                const hl = pool.find(
                    (h) =>
                        h.value === f.value &&
                        normalizeUnit(h.unit) === normalizeUnit(f.unit) &&
                        labelLooksReadable(h.label)
                );
                return {
                    label: (hl?.label || f.label).slice(0, 72),
                    value: `${f.value}${f.unit ? ` ${f.unit}` : ''}`,
                    source: f.source,
                };
            }),
            color: HL_COLORS[2],
        });
    }

    return visuals.slice(0, 3);
}

function buildIntro(facts: SourceFact[], highlights: Highlight[], subtopicTitle: string): string {
    const actual = facts.find((f) => f.role === 'actual') || facts[0];
    const target = facts.find((f) => f.role === 'target');
    if (actual && target && actual.unit === target.unit) {
        return `Die Zahlen zur Story „${subtopicTitle.slice(0, 48)}“: ${actual.value} ${actual.unit} (${actual.label.replace(/—/g, '–')}) stehen ${target.value} ${target.unit} Ziel gegenüber. Quelle: ${actual.source}.`;
    }
    if (actual) {
        const core =
            actual.context.length > 30 && actual.context.length < 180
                ? actual.context
                : actual.label;
        return `${core}${/[.!?]$/.test(core) ? '' : '.'} Quelle: ${actual.source}.`.slice(0, 320);
    }
    if (highlights[0]) {
        const h = highlights[0];
        return `Im Fokus steht ${h.value}${h.unit ? ` ${h.unit}` : ''} — ${h.label}.`;
    }
    return `Zu „${subtopicTitle.slice(0, 48)}“ liegen in den Quellen keine belastbaren Kennzahlen vor.`;
}

/**
 * Prefer high-quality LLM labels when they match extracted values;
 * never reintroduce junk facts.
 */
function mergeHighlights(llm: Highlight[], facts: SourceFact[]): Highlight[] {
    const out: Highlight[] = [];
    const used = new Set<string>();

    for (const h of llm) {
        if (!highlightIsStrong(h)) continue;
        const key = `${h.value}|${normalizeUnit(h.unit)}`;
        if (used.has(key)) continue;
        // If we have a fact with same value, prefer longer readable LLM label but keep source
        const fact = facts.find(
            (f) => f.value === h.value && normalizeUnit(f.unit) === normalizeUnit(h.unit)
        );
        out.push({
            ...h,
            unit: normalizeUnit(h.unit) || h.unit,
            label: cleanLabel(h.label, h.value) || h.label,
            note: h.note || fact?.source,
            color: h.color || HL_COLORS[out.length % HL_COLORS.length],
        });
        used.add(key);
        if (out.length >= 4) break;
    }

    for (const h of factsToHighlights(facts)) {
        if (out.length >= 4) break;
        const key = `${h.value}|${normalizeUnit(h.unit)}`;
        if (used.has(key)) continue;
        out.push(h);
        used.add(key);
    }

    return out;
}

/** Normalisiert & ergänzt das daten-Segment aus echten Fakten — keine Fake-Diagramme. */
export function enrichDatenSegment(
    daten: {
        headline?: string;
        intro?: string;
        highlights?: Highlight[];
        visuals?: Visual[];
        sourceNote?: string;
        stats?: Highlight[];
        bars?: Array<{ label: string; pct: number }>;
        chartTitle?: string;
        imageKeyword?: string;
        img?: string;
    },
    facts: SourceFact[],
    subtopicTitle: string
) {
    const llmHighlights: Highlight[] = [...(daten.highlights || daten.stats || [])]
        .map(
            (h): Highlight => ({
                value: String(h?.value ?? '').trim(),
                unit: normalizeUnit(String(h?.unit || '')),
                label: cleanLabel(String(h?.label || ''), String(h?.value || '')),
                note: h?.note ? String(h.note) : undefined,
                trend: h?.trend,
                color: h?.color,
            })
        )
        .filter(highlightIsStrong);

    let highlights = mergeHighlights(llmHighlights, facts);

    // If LLM labels are good but facts empty, keep LLM; if both empty, stay empty
    if (!highlights.length && facts.length) {
        highlights = factsToHighlights(facts);
    }

    const storyViz = buildStoryVisuals(highlights, facts, subtopicTitle);

    // LLM visuals: only keep versus/callout/table with readable labels; drop bad bars
    const llmVisuals = [...(daten.visuals || [])]
        .filter(visualIsUsable)
        .filter((v) => {
            const t = normalizeType(v.type);
            if (t === 'bar' || t === 'donut' || t === 'pie') {
                const items = (v.items || []) as FactRow[];
                // Don't accept LLM bars that aren't distributions unless labels are excellent
                const asRows = (Array.isArray(v.items) ? v.items : []).map((it: any) => ({
                    value: String(it.pct ?? it.value ?? ''),
                    unit: '%',
                    label: String(it.label || ''),
                    context: String(it.label || ''),
                    source: '',
                    num: Number(it.pct),
                    role: 'share' as FactRole,
                }));
                return looksLikeDistribution(asRows) || asRows.every((r) => labelLooksReadable(r.label));
            }
            return true;
        });

    // Only accept legacy bars if they look like a real distribution
    if (
        Array.isArray(daten.bars) &&
        daten.bars.length >= 2 &&
        daten.bars.every((b) => b && b.label && Number(b.pct) >= 0 && Number(b.pct) <= 100)
    ) {
        const sum = daten.bars.reduce((a, b) => a + Number(b.pct), 0);
        if (sum >= 85 && sum <= 115) {
            llmVisuals.push({
                type: 'bar',
                title: daten.chartTitle || 'Verteilung (Quellen)',
                items: daten.bars,
                color: HL_COLORS[3],
            });
        }
    }

    let visuals: Visual[] = [];
    const typeTaken = new Set<string>();
    const take = (v: Visual) => {
        const t = normalizeType(v.type);
        if (!t || typeTaken.has(t) || visuals.length >= 3) return;
        if (!visualIsUsable(v)) return;
        typeTaken.add(t);
        visuals.push(v);
    };

    // Story first (correct combinations), then carefully vetted LLM
    for (const v of storyViz) take(v);
    for (const v of llmVisuals) take(v);

    if (!visuals.length && (highlights[0] || facts[0])) {
        const h = highlights[0];
        const f = facts[0];
        visuals = [
            {
                type: 'callout',
                title: 'Leitkennzahl der Story',
                bigNumber: h?.value || f?.value || '—',
                unit: h?.unit || f?.unit || '',
                context: h?.label || f?.label || f?.context || subtopicTitle,
                source: h?.note || f?.source || 'Quellen',
                color: HL_COLORS[0],
                featured: true,
            },
        ];
    }

    visuals.sort((a, b) => {
        const score = (v: Visual) => {
            const t = normalizeType(v.type);
            if (t === 'callout' || t === 'bigstat') return 0;
            if (t === 'versus' || t === 'statpair') return 1;
            if (t === 'ranking' || t === 'bar') return 2;
            if (t === 'table') return 3;
            return 4;
        };
        return score(a) - score(b);
    });
    visuals = visuals.slice(0, 3).map((v, i) => ({
        ...v,
        featured: i === 0,
        color: v.color || HL_COLORS[i % HL_COLORS.length],
        skin: normalizeType(v.type),
    }));

    const coloredHighlights = highlights.slice(0, 4).map((h, i) => ({
        ...h,
        color: h.color || HL_COLORS[i % HL_COLORS.length],
    }));

    const sources = [
        ...new Set([
            ...facts.map((f) => f.source),
            ...coloredHighlights.map((h) => h.note || '').filter(Boolean),
        ]),
    ].filter(Boolean);

    const hasContext = facts.some((f) => f.origin === 'context');
    const sourceNote =
        daten.sourceNote && !/synthetisch/i.test(daten.sourceNote) && !/keine belastbaren/i.test(daten.sourceNote)
            ? daten.sourceNote
            : sources.length
              ? hasContext
                  ? `Kennzahlen aus Story-Quellen und Kontext (Web/Studien): ${sources.slice(0, 4).join(', ')}.`
                  : `Belegte Kennzahlen aus: ${sources.slice(0, 4).join(', ')}.`
              : 'Keine belastbaren Quellenzahlen — Darstellungen bewusst zurückhaltend.';

    // Prefer LLM intro only if it doesn't look like nonsense and is long enough
    const llmIntro = cleanText(daten.intro || '');
    const intro =
        llmIntro.length > 40 && !JUNK_CONTEXT.test(llmIntro)
            ? llmIntro
            : buildIntro(facts, coloredHighlights, subtopicTitle);

    return {
        ...daten,
        headline:
            daten.headline && !/daten\s*&\s*fakten|überblick/i.test(daten.headline)
                ? daten.headline.slice(0, 90)
                : `Was die Zahlen zur Story sagen`,
        intro: intro.slice(0, 420),
        highlights: coloredHighlights,
        visuals,
        sourceNote: sourceNote.slice(0, 280),
    };
}
