/** Nexus — dynamische Jugend-Taxonomie
 *
 *  Startseite: VOLL DYNAMISCH aus dem jungen Themen-Pool (keine festen Ressorts).
 *  Fokus: Probleme & Alltagsthemen für 18–35 (Wohnen, Geld, Low-Budget-Reisen,
 *  Weltkonflikte im Alltag, Uni/Job, Mental Health …).
 *
 *  Pool-Cluster:
 *  - Alltag & Life | Unterwegs | Pop & Szene | Gesellschaft & Debatte
 *
 *  Pro Oberthema: 2–5 multi-source Unterthemen → Story aus vielen Portalen.
 */

// ═════════════════════════════════════════════════════════
//  4 FESTE ÜBERTHEMEN
// ═════════════════════════════════════════════════════════

export const UEBERTHEMAS = [
    {
        id: 'politik-welt',
        title: 'Politik & Welt',
        keywords: [
            'demokratie', 'rechtsstaat', 'grundgesetz', 'verfassung', 'wahl', 'wahlen',
            'parlament', 'opposition', 'koalition', 'regierung', 'partei', 'abgeordnete',
            'bundestag', 'bundestagswahl', 'landtagswahl', 'europawahl', 'kanzler', 'minister',
            'ministerpräsident', 'fraktion', 'gesetzentwurf', 'gesetzgebung', 'ausschuss',
            'ukraine', 'russland', 'usa', 'trump', 'china', 'israel', 'gaza', 'iran',
            'nato', 'selenskyj', 'putin', 'krieg', 'konflikt', 'außenpolitik', 'nahost',
            'syrien', 'türkei', 'frankreich', 'spanien', 'amerika',
            'nordkorea', 'südkorea', 'japan', 'indien', 'brasilien', 'afrika',
            'venezuela', 'kuba', 'kanada', 'australien', 'un', 'uno', 'sicherheitsrat',
            'sanktionen', 'waffenlieferung', 'waffenexport', 'g20', 'g7',
            'europa', 'europäisch', 'eu', 'brüssel', 'euro', 'binnenmarkt', 'schengen',
            'europäische union', 'kommission', 'eu-kommission', 'vonderleyen',
            'migration', 'flüchtling', 'asyl', 'integration', 'abschiebung', 'einwanderung',
            'aufenthalt', 'grenzkontrolle', 'zuwanderung', 'asylgesetz', 'geflüchtete',
            'sicherheit', 'polizei', 'justiz', 'gericht', 'urteil', 'strafe',
            'verfassungsschutz', 'extremismus', 'kriminalität', 'terror',
            'festnahme', 'ermittl', 'mord', 'rechtsextrem', 'islamismus',
            'beteiligung', 'bürgerbeteiligung', 'referendum', 'volksbegehren', 'petition',
            'abstimmung', 'partizipation', 'bürgerdialog', 'bürgerrat', 'protest',
            'demonstration', 'kundgebung',
            // Junge-Politik-Berührung
            'jugend', 'studierende', 'auszubildende', 'azubi', 'generationen', 'erstwähler', 'first vote',
        ],
    },
    {
        id: 'klima-umwelt',
        title: 'Klima & Umwelt',
        keywords: [
            'klima', 'klimawandel', 'umwelt', 'co2', 'emission', 'naturschutz', 'hitze',
            'dürre', 'nachhaltigkeit', 'ökologie', 'artensterben',
            'klimaschutz', 'klimaziel', 'pariser abkommen', 'klimagipfel', 'cop',
            'treibhausgas', 'co2-preis', 'klimaneutral', 'naturkatastrophe', 'überschwemmung',
            'hitzewelle', 'waldbrand', 'dürrekatastrophe', 'biodiversität', 'insektensterben',
            'plastik', 'müll', 'recycling', 'abfall',
            'energie', 'strom', 'gas', 'erneuerbar', 'windkraft', 'solar', 'atomkraft',
            'netzausbau', 'energiewende', 'photovoltaik', 'kraftwerk',
            'strompreis', 'energiekosten', 'heizung', 'wärmepumpe', 'gaspreis',
            'kohle', 'kohleausstieg', 'wasserstoff', 'biogas',
            'stromnetz', 'stromtrasse', 'förderung', 'subvention',
            'klimaprotest', 'letzte generation', 'aufkleber', 'aktivist', 'aufstand',
            'zero waste', 'müllvermeidung', 'plastikfrei', 'nachhaltig leben',
            'green tech', 'klimatech', 'saubere technologie',
            'unwetter', 'sturm', 'hochwasser', 'evakuiert', 'naturkatastrophe',
            'fridays for future', 'fossil', 'klimaklage', 'klimakleber',
        ],
    },
    {
        id: 'innovation-tech',
        title: 'Innovation & Tech',
        keywords: [
            'digitalisierung', 'digital', 'ki', 'künstliche intelligenz', 'cyber',
            'datenschutz', 'online', 'internet', 'algorithmus', 'plattform', 'software',
            'chatgpt', 'openai', 'deepseek', 'technologie', 'breitband', 'glasfaser',
            'smartphone', 'app', 'social media', 'meta', 'google', 'apple', 'microsoft',
            'amazon', 'tiktok', 'hacker', 'it-sicherheit', 'server', 'cloud', 'chip',
            'halbleiter', 'krypto', 'bitcoin', 'digitalminister',
            'startup', 'gründung', 'venture', 'investor', 'unicorn', 'scale-up',
            'innovation', 'forschung', 'entwicklung', 'patent',
            'mobilität', 'auto', 'e-auto', 'elektroauto', 'fahrrad', 'öpnv', 'bahn',
            'zug', ' autonom', 'selbstfahrend', 'carsharing', 'scooter',
            'new work', 'remote', 'homeoffice', 'teamwork', 'coworking',
            '4-tage-woche', 'flexibel arbeiten', 'digital nomad',
            'gaming', 'games', 'esports', 'videogame', 'console', 'playstation',
            'nintendo', 'xbox', 'steam', 'twitch',
            'creator', 'influencer', 'youtuber', 'content creator',
            'streamer', 'podcast', 'tiktok star',
            'netzkultur', 'meme', 'viral', 'trend', 'trending', 'fyp',
            // Junge Tech-Themen
            'prompt', 'chatbot', 'gpt', 'gemini', 'claude', 'midjourney', 'sora',
            'vr-brille', 'apple vision', 'metaverse', 'nft',
        ],
    },
    {
        id: 'gesellschaft',
        title: 'Gesellschaft',
        keywords: [
            'wohnen', 'miete', 'mieten', 'mietpreis', 'wohnungsmarkt', 'immobilie', 'wohnraum',
            'bauen', 'vermieter', 'mieter', 'wohnungsnot', 'eigentum', 'mietspiegel', 'wohnung',
            'mietendeckel', 'wohnungsbau', 'baugrundstück', 'wohnungsgesellschaft',
            'vermietung', 'neubau', 'sanierung', 'mietvertrag', 'mietstreit', 'obdachlos',
            'gesundheit', 'krankenhaus', 'arzt', 'pflege', 'medizin', 'gesundheitswesen',
            'krankenkasse', 'therapie', 'impfung', 'klinik', 'pflegekraft', 'pflegeheim',
            'cannabis', 'drogen', 'sucht', 'depression', 'psychotherapie', 'mental',
            'burnout', 'stress', 'angst', 'selbstfürsorge', 'resilienz',
            'bildung', 'schule', 'universität', 'studium', 'lehrkraft', 'bildungspolitik',
            'kita', 'ausbildung', 'schüler', 'lehrer', 'lehrermangel',
            'bafög', 'stipendium', 'hochschule', 'berufsschule',
            'wirtschaft', 'arbeit', 'arbeitsmarkt', 'konjunktur', 'industrie', 'unternehmen',
            'tarif', 'streik', 'insolvenz', 'inflation', 'börse',
            'gewerkschaft', 'verdi', 'ig metall', 'tarifvertrag', 'arbeitskampf',
            'arbeitslosigkeit', 'arbeitsagentur', 'bürgergeld', 'rente', 'rentenalter',
            'steuer', 'steuerreform', 'wirtschaftspolitik', 'rezession', 'wachstum',
            'export', 'handel', 'lieferkette', 'zins', 'ezb', 'inflationsrate',
            'geld', 'finanzen', 'investieren', 'aktien', 'kredit', 'verschuldung',
            'sport', 'fußball', 'fussball', 'bundesliga', 'wm', 'em', 'olympia',
            'tennis', 'formel 1', 'basketball', 'handball', 'eishockey', 'transfer',
            'dfb', 'dfb-pokal', 'champions league', 'nba', 'nfl', 'boxen',
            'panorama', 'unglück', 'rückruf', 'warnung', 'skandal',
            'film', 'musik', 'festival', 'konzert', 'schauspieler', 'sänger',
            'berlinale', 'oscars', 'grammys', 'prominente', 'royal', 'hochzeit',
            'buch', 'literatur', 'kunst', 'ausstellung', 'museum', 'theater',
            'comedy', 'satire', 'serie', 'netflix', 'streaming',
            'liebe', 'dating', 'beziehung', 'tinder', 'parship', 'partnersuche',
            'liebesleben', 'single', 'online-dating', 'freundschaft', 'freund',
            // Junge Gesellschaftsthemen
            'gen z', 'millennials', 'pride', 'lgbtq', 'queer', 'gendern',
            'food', 'rezept', 'ernährung', 'vegan', 'lieferservice', 'restaurant',
            'reisen', 'urlaub', 'fliegen', 'flug', 'hotel', 'hostel', 'airbnb', 'backpacking',
            'konzert', 'tour', 'festival', 'open air', 'roskilde', 'rock am ring', 'helene',
            'modetrend', 'streetwear', 'thrift', 'secondhand', 'vintage', 'outfit',
        ],
    },
    {
        id: 'wirtschaft-finanzen',
        title: 'Wirtschaft & Finanzen',
        keywords: [
            'wirtschaft', 'arbeit', 'arbeitsmarkt', 'konjunktur', 'industrie', 'unternehmen',
            'tarif', 'streik', 'insolvenz', 'inflation', 'börse',
            'gewerkschaft', 'verdi', 'ig metall', 'tarifvertrag', 'arbeitskampf',
            'arbeitslosigkeit', 'arbeitsagentur', 'bürgergeld', 'rente', 'rentenalter',
            'steuer', 'steuerreform', 'wirtschaftspolitik', 'rezession', 'wachstum',
            'export', 'handel', 'lieferkette', 'zins', 'ezb', 'inflationsrate',
            'geld', 'finanzen', 'investieren', 'aktien', 'kredit', 'verschuldung',
            'dax', 'goldpreis', 'eurokurs', 'bitcoin', 'kryptowährung',
            'mindestlohn', 'lohn', 'gehalt', 'sozialversicherung',
            'verbraucherpreise', 'energiepreise', 'tanken', 'spritpreise', 'heizkosten',
            'mietpreisbremse', 'kaufkraft', 'sparen', 'geldanlage', 'etf',
        ],
    },
    {
        id: 'sport-kultur',
        title: 'Sport & Kultur',
        keywords: [
            'sport', 'fußball', 'fussball', 'bundesliga', 'wm', 'em', 'olympia',
            'tennis', 'formel 1', 'basketball', 'handball', 'eishockey', 'transfer',
            'dfb', 'dfb-pokal', 'champions league', 'nba', 'nfl', 'boxen',
            'film', 'musik', 'festival', 'konzert', 'schauspieler', 'sänger',
            'berlinale', 'oscars', 'grammys', 'prominente', 'royal', 'hochzeit',
            'buch', 'literatur', 'kunst', 'ausstellung', 'museum', 'theater',
            'comedy', 'satire', 'serie', 'netflix', 'streaming',
            'album', 'charts', 'tournee', 'band', 'künstler', 'regisseur',
            'spielfilm', 'dokumentarfilm', 'premiere', 'bestseller',
        ],
    },
] as const;

// ═════════════════════════════════════════════════════════
//  JUNGER THEMEN-POOL (24 Themen in 4 Lebenswelten)
// ═════════════════════════════════════════════════════════

export type TagCluster = 'alltag-life' | 'unterwegs' | 'pop-szene' | 'gesellschaft-debatte';

export const CLUSTER_LABELS: Record<TagCluster, string> = {
    'alltag-life': 'Alltag & Life',
    'unterwegs': 'Unterwegs',
    'pop-szene': 'Pop & Szene',
    'gesellschaft-debatte': 'Gesellschaft & Debatte',
};

export const CLUSTER_ICONS: Record<TagCluster, string> = {
    'alltag-life': 'home-heart',
    'unterwegs': 'plane',
    'pop-szene': 'music',
    'gesellschaft-debatte': 'message-circle',
};

export const CLUSTER_COLORS: Record<TagCluster, string> = {
    'alltag-life': '#5ce0d0',
    'unterwegs': '#a5b4fc',
    'pop-szene': '#ffd166',
    'gesellschaft-debatte': '#ff7a90',
};

export interface DynamicTag {
    id: string;
    label: string;
    cluster: TagCluster;
    /** Keywords die Artikel matchen, die zu diesem Tag passen */
    keywords: string[];
    /** Welche festen Überthemen am besten passen */
    ueberthemaIds?: string[];
    /** Beschreibung für LLM — was das Thema konkret meint */
    description: string;
    /** Beispiel-Schlagzeilen die das LLM als Orientierung nutzt */
    exampleHeadlines: string[];
    /** Redaktionelle Absicht — worum es gehen DARF (für Prompts/Fit-Check) */
    intent?: string;
    /** Harte Ausschlüsse — Artikel/Unterthemen mit diesen Begriffen fliegen raus */
    excludeKeywords?: string[];
}

export const DYNAMIC_TAGS: DynamicTag[] = [
    // ── Cluster: Alltag & Life ──
    {
        id: 'wohnen-mieten',
        label: 'Wohnen & Mieten',
        cluster: 'alltag-life',
        keywords: ['wohnen', 'miete', 'mieten', 'mietpreis', 'mietsteigerung', 'mietwucher', 'nebenkosten', 'mietkaution', 'mietvertrag', 'mietendeckel', 'mietspiegel', 'vermieter', 'mieter', 'wg-zimmer', 'wg', 'wohngemeinschaft', 'erstwohnung', 'studentenwohnheim', 'wohnheim', 'wohnungsmarkt', 'wohnungssuche', 'immobilie', 'immobilien', 'eigentum', 'kaufpreis', 'baukosten', 'wohnungsbau', 'neubau', 'bauzinsen', 'balkon', 'altbau', 'sanierung', 'zwischenmiete'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Wohnungssuche, Mietkosten, WG-Castings, Erstwohnung, Mietwucher, Nebenkostenabrechnung, Wohngeld. Probleme junger Leute in Großstädten.',
        intent: 'Mieten, Wohnungssuche, WG, Nebenkosten — nicht Immobilien-Investor-Tipps für Reiche.',
        excludeKeywords: ['hotelbewertung', 'flugstreik', 'festival-lineup'],
        exampleHeadlines: [
            'Erstwohnung unter 600 Euro: Wo geht das noch?',
            'WG-Casting: Was Vermieter fragen dürfen — und was nicht',
            'Mietwucher-Atlas 2026: Diese Städte sind am härtesten',
        ],
    },
    {
        id: 'geld-finanzen',
        label: 'Geld & Finanzen',
        cluster: 'alltag-life',
        keywords: ['geld', 'finanzen', 'sparen', 'sparbuch', 'tagesgeld', 'festgeld', 'bafög', 'konto', 'gehalt', 'lohn', 'mindestlohn', 'rente', 'riester', 'mietkautionsversicherung', 'kredit', 'schulden', 'verschuldung', 'insolvenz', 'steuer', 'steuererklärung', 'krypto', 'bitcoin', 'ethereum', 'etf', 'aktien', 'dividende', 'börse', 'dax', 'wall street', 'geldanlage', 'investment', 'daytrading', 'nebenjob', 'werkstudent', 'minijob', 'midijob', 'steuerklasse'],
        ueberthemaIds: ['gesellschaft', 'politik-welt'],
        description: 'Erstes Konto, Steuererklärung für Studierende, BAföG, ETF-Sparen mit kleinem Budget, Crypto-Trends, Inflation beim Einkauf.',
        intent: 'Persönliche Finanzen junger Leute: Sparen, BAföG, Steuern, Inflation, Nebenjob.',
        excludeKeywords: ['transfer', 'bundesliga', 'torjäger'],
        exampleHeadlines: [
            'Steuererklärung für Studis: So holst du tausend Euro zurück',
            'Mit 50 Euro im Monat ETF-Sparen — funktioniert das?',
            'Bitcoin auf Rekordhoch: Lohnt sich der Einstieg jetzt noch?',
        ],
    },
    {
        id: 'mental-health',
        label: 'Mental Health',
        cluster: 'alltag-life',
        keywords: ['mental health', 'depression', 'angst', 'panik', 'panikattacke', 'burnout', 'stress', 'stresslevel', 'erschöpfung', 'schlafstörung', 'psychotherapie', 'therapie', 'psychologin', 'psychiater', 'seele', 'resilienz', 'selbstfürsorge', 'meditation', 'achtsamkeit', 'journaling', 'adhs', 'adhs erwachsene', 'social media burnout', 'doomscrolling', 'mental', 'wellbeing', 'wellness', 'selfcare'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Therapieplätze, ADHS bei Erwachsenen, Doomscrolling-Fatigue, Schlafprobleme, Resilienz, Offline-Detox.',
        exampleHeadlines: [
            'Therapieplatz-Wartezeit: Was Studis tun können',
            'ADHS bei Erwachsenen: Warum es so oft unerkannt bleibt',
            'Drei Tage ohne Smartphone: Mein Selbstversuch im Reset',
        ],
    },
    {
        id: 'uni-campus',
        label: 'Uni & Campus',
        cluster: 'alltag-life',
        keywords: ['uni', 'universität', 'hochschule', 'studium', 'studenten', 'studentin', 'erstsemester', 'semester', 'vorlesung', 'klausur', 'prüfung', 'hausarbeit', 'abschlussarbeit', 'master', 'bachelor', 'doktor', 'promotion', 'stipendium', 'bafög', 'studiengebühren', 'semesterbeitrag', 'wohnheim', 'mensa', 'campus', 'fachschaft', 'hochschulgruppen', 'erasmus', 'auslandssemester', 'praktikum', 'werkstudent', 'nebenjob', 'bewerbung', 'lebenslauf', 'vorstellungsgespräch', 'assessment center', 'entry level', 'berufseinstieg', 'absolvent', 'absolventen', 'azubi', 'ausbildung', 'duales studium', 'weiterbildung', 'studienabbruch', 'exmatrikulation', 'zulassungsbeschränkung', 'nc'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Studienstart, Klausurenphase, NC, Erasmus, Stipendien, Berufseinstieg, Werkstudentenjobs, Assessment-Center.',
        exampleHeadlines: [
            'Klausurenphase überleben: Die besten Lern-Tricks',
            'NC gestiegen: Diese Studiengänge sind jetzt noch voller',
            'Erasmus 2026: Diese Länder sind plötzlich günstig',
        ],
    },
    {
        id: 'liebe-beziehung',
        label: 'Liebe & Beziehung',
        cluster: 'alltag-life',
        keywords: ['liebe', 'dating', 'beziehung', 'partner', 'partnerschaft', 'single', 'verliebt', 'verlieben', 'trennung', 'scheidung', 'freundschaft', 'freundschaft+', 'freund', 'freundin', 'beste freundin', 'bff', 'love bombing', 'ghosting', 'situationship', 'tinder', 'bumble', 'hinge', 'grindr', 'online dating', 'dating-app', 'date', 'first date', 'kennenlernen', 'match', 'hookup', 'friends with benefits', 'langzeitbeziehung', 'toxische beziehung', 'narcissmus', 'toxische freundschaft', 'pride', 'lgbtq', 'queer', 'polyamorie', 'offene beziehung'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Dating-Apps, Beziehungsanfang, Trennung, Freundschaft, LGBTQ+, Situationship, Love Bombing, toxische Muster.',
        exampleHeadlines: [
            'Dating-Trend 2026: Warum alle wieder analog daten',
            'Love Bombing erkennen: 5 Warnsignale',
            'Beste Freunde für immer: Wie hält man Freundschaften als Erwachsener?',
        ],
    },
    {
        id: 'food-trends',
        label: 'Food & Trends',
        cluster: 'alltag-life',
        keywords: ['food', 'rezept', 'rezepte', 'kochen', 'backen', 'ernährung', 'vegan', 'vegetarisch', 'veganismus', 'bio', 'regional', 'saisonal', 'supermarkt', 'lebensmittel', 'preis', 'inflation essen', 'lieferservice', 'uber eats', 'lieferando', 'hellofresh', 'mensa', 'meal prep', 'mealprepp', 'airfryer', 'protein', 'high protein', 'low carb', 'keto', 'intervallfasten', 'sugar detox', 'fermentieren', 'fermentation', 'kombucha', 'kefir', 'smoothie bowl', 'oat milk', 'hafermilch', 'matcha', 'café', 'cafes', 'kaffee', 'specialty coffee', 'restaurant', 'sterneküche', 'street food', 'food trend'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Meal Prep, Airfryer-Rezepte, vegan/vegetarisch, Lieferservice-Drama, Café-Tipps, günstige Ernährung mit Inflation.',
        exampleHeadlines: [
            'Airfryer-Rezepte, die unter 5 Euro kosten',
            'Lieferando vs. Hellofresh: Was ist günstiger?',
            'Veganuary war gestern — diese Food-Trends kommen 2026',
        ],
    },

    // ── Cluster: Unterwegs ──
    {
        id: 'reisen-urlaub',
        label: 'Low-Budget Reisen',
        cluster: 'unterwegs',
        keywords: ['reisen', 'urlaub', 'ferien', 'semesterferien', 'sommerferien', 'flug', 'fliegen', 'flughafen', 'airline', 'lufthansa', 'ryanair', 'easyjet', 'eurowings', 'hotel', 'hostel', 'airbnb', 'booking', 'couchsurfing', 'backpacking', 'interrail', 'eurail', 'interrail-pass', 'rundreise', 'roadtrip', 'fernreise', 'pauschalreise', 'last minute', 'kreuzfahrt', 'camping', 'glamping', 'vanlife', 'workation', 'digital nomad', 'fernweh', 'reisebudget', 'low budget', 'billigflug', 'günstig reisen', 'budget trip', 'stadttrip', 'reiseziel', 'urlaubsziel', 'thailand', 'bali', 'mallorca', 'ibiza', 'griechenland', 'italien', 'kroatien', 'norwegen', 'island'],
        ueberthemaIds: ['gesellschaft', 'innovation-tech'],
        description: 'Low-Budget-Trips, Interrail, Billigflüge, Hostels, Backpacking, Workation — Reisen mit kleinem Geldbeutel.',
        intent:
            'Reisetipps, Preise, Ziele, Buchung, Mobilität im Urlaub — NICHT Migration, Flucht, Asyl oder Grenzpolitik.',
        excludeKeywords: [
            'migrant', 'migranten', 'flüchtling', 'flüchtlinge', 'geflüchtete', 'asyl', 'abschiebung',
            'ceuta', 'melilla', 'lampedusa', 'schlepper', 'schleuser', 'bootsflücht', 'mittelmeerflucht',
            'grenzübertritt', 'grenzschutz', 'pushback', 'asylbewerber', 'aufnahmezentrum',
        ],
        exampleHeadlines: [
            'Interrail-Routen unter 400 Euro',
            'Low-Budget Stadttrip: Wohin am Wochenende?',
            'Mallorca vs. Kroatien: Wo der Urlaub günstiger ist',
        ],
    },
    {
        id: 'welt-alltag',
        label: 'Welt im Alltag',
        cluster: 'gesellschaft-debatte',
        keywords: ['iran', 'teheran', 'israel', 'gaza', 'nahost', 'ukraine', 'russland', 'krieg', 'konflikt', 'sanktionen', 'ölpreis', 'benzinpreis', 'energiepreis', 'gaspreis', 'inflation krieg', 'wehrpflicht', 'wehrdienst', 'bundeswehr', 'einberufung', 'weltpolitik', 'außenpolitik', 'nato', 'atom', 'nuklear', 'escalation', 'eskalation', 'alltag krieg', 'angst vor krieg'],
        ueberthemaIds: ['politik-welt', 'gesellschaft'],
        description: 'Wie Weltkonflikte (Iran, Ukraine, Nahost) den Alltag junger Leute treffen: Preise, Energie, Wehrpflicht-Debatte, Stimmung.',
        intent:
            'Alltagsfolgen von Weltkonflikten (Preise, Energie, Wehrpflicht, Stimmung) — nicht reine Kriegsberichterstattung ohne Alltagsbezug.',
        excludeKeywords: ['rezept', 'Fußballergebnis', 'transfergerücht', 'casting'],
        exampleHeadlines: [
            'Iran-Konflikt: Warum Benzin und Flüge teurer werden',
            'Wehrpflicht-Debatte: Was junge Menschen jetzt wissen müssen',
            'Ukraine-Krieg und der Einkaufswagen: Was die Preise macht',
        ],
    },
    {
        id: 'mobilitaet',
        label: 'Mobilität & ÖPNV',
        cluster: 'unterwegs',
        keywords: ['mobilität', 'öpnv', 'bus', 'bahn', 'tram', 'straßenbahn', 'u-bahn', 's-bahn', 'nahverkehr', 'deutschlandticket', '49-euro-ticket', 'semesterticket', 'monatskarte', 'abo', 'auto', 'e-auto', 'elektroauto', 'tesla', 'verbrenner', 'verbrennerverbot', 'e-fuel', 'synthetische kraftstoffe', 'fahrrad', 'e-bike', 'pedelec', 'lastenrad', 'fahrradweg', 'radweg', 'carsharing', 'car2go', 'share now', 'miles', 'sixt share', 'scooter', 'e-scooter', 'lime', 'tier', 'voi', 'verkehrswende', 'autonomes fahren', 'selbstfahrend', 'fuelsave', 'sprit', 'tanken', 'tankstelle', 'ladesäule', 'ladesäulen', 'wallbox', 'pendeln', 'pendler', 'homeoffice', '9-euro-ticket'],
        ueberthemaIds: ['innovation-tech', 'klima-umwelt', 'politik-welt'],
        description: 'Deutschlandticket-Preiserhöhung, ÖPNV-Streiks, E-Scooter-Regeln, E-Auto-Förderung, Lastenrad, Pendleralltag.',
        exampleHeadlines: [
            'Deutschlandticket wird teurer: Welche Alternativen sich lohnen',
            'E-Scooter-Regeln 2026: Was neu ist',
            'Lastenrad statt Auto: Lohnt sich der Umstieg?',
        ],
    },
    {
        id: 'sport-fitness',
        label: 'Sport & Fitness',
        cluster: 'unterwegs',
        keywords: ['sport', 'fitness', 'gym', 'fitnessstudio', 'membership', 'ems', 'personal training', 'home workout', 'yoga', 'pilates', 'meditation', 'kraftsport', 'bodybuilding', 'calisthenics', 'running', 'joggen', 'marathon', 'halbe marathon', '5km', 'couch to 5k', 'fahrrad fahren', 'radfahren', 'schwimmen', 'klettern', 'bouldern', 'skaten', 'longboard', 'tischtennis', 'padel', 'pickleball', 'basketball', 'streetball', 'fußball', 'fussball', 'bundesliga', 'dfb', 'dfb-pokal', 'champions league', 'premier league', 'real madrid', 'fc bayern', 'bvb', 'lakers', 'nba', 'formel 1', 'f1', 'ferrari', 'red bull', 'verstappen', 'hamilton', 'tennis', 'olympia', 'paralympics', 'sport-psychologie'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Gym-Mythen, Couch-to-5K, Padelsport boomt, DFB, Formel 1, Olympia, neue Sportarten für junge Leute.',
        exampleHeadlines: [
            'Padel-Boom: Warum der Sport gerade alle begeistert',
            'Couch zu 5K: So fängt Laufen endlich an Spaß zu machen',
            'Gym-Mitgliedschaft kündigen: Das sind deine Rechte',
        ],
    },
    {
        id: 'konzerte-festivals',
        label: 'Konzerte & Festivals',
        cluster: 'unterwegs',
        keywords: ['konzert', 'konzerte', 'tour', 'tournee', 'live', 'live-musik', 'festival', 'festivals', 'open air', 'rock am ring', 'rock im park', 'hurricane', 'southside', 'parookaville', 'wacken', 'melodika', 'fusion', 'lollapalooza', 'coachella', 'glastonbury', 'helene fischer', 'taylor swift', 'beyoncé', 'olivia rodrigo', 'billie eilish', 'sza', 'bad bunny', 'k-pop', 'blackpink', 'bts', 'eintrittskarte', 'ticket', 'vorverkauf', 'restkarten', 'resale', 'viagogo', 'fan', 'fans', 'konzertkritik', 'album', 'streaming', 'spotify', 'playlist', 'neue musik', 'release', 'vinyl', 'schallplatte'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Festival-Lineups, Ticketpreise, Tour-Restkarten, neue Alben, Konzertkritiken, Vinyl-Trend.',
        exampleHeadlines: [
            'Helene-Fischer-Tour 2026: So bekommst du Restkarten',
            'Rock am Ring Lineup: Diese Acts lohnen sich',
            'Spotify-Wrap: Was Deutschland 2025 am meisten hörte',
        ],
    },
    {
        id: 'gaming',
        label: 'Gaming & Esports',
        cluster: 'unterwegs',
        keywords: ['gaming', 'games', 'videospiel', 'videospiele', 'gamer', 'gamergirl', 'esports', 'e-sport', 'league of legends', 'lol', 'valorant', 'cs2', 'counter-strike', 'dota', 'rocket league', 'fifa', 'ea fc', 'minecraft', 'fortnite', 'roblox', 'stardew', 'baldurs gate', 'elden ring', 'zelda', 'switch', 'playstation', 'ps5', 'xbox', 'nintendo', 'steam', 'steam deck', 'epic', 'epic games', 'gog', 'discord', 'twitch', 'streamer', 'streaming', 'speedrun', 'indie', 'roguelike', 'souls-like', 'metroidvania', 'open world', 'rpg', 'cheat', 'cheater', 'hacker', 'matchmaking', 'battle pass', 'battle royale', 'mobile game', 'genshin', 'wuthering waves'],
        ueberthemaIds: ['innovation-tech'],
        description: 'Neue Releases, Esports-Turniere, Game-Pass, Switch 2, Gaming-Studium, Streaming-Karriere.',
        exampleHeadlines: [
            'Switch 2: Lohnt sich der Kauf zum Release?',
            'League-of-Legdings-WM 2026: Diese Teams sind Favoriten',
            'Indie-Games-Hits, die du nicht verpassen darfst',
        ],
    },
    {
        id: 'fashion-mode',
        label: 'Fashion & Mode',
        cluster: 'unterwegs',
        keywords: ['mode', 'fashion', 'streetwear', 'thrift', 'secondhand', 'vintage', 'outfit', 'look', 'trends', 'hermes', 'louis vuitton', 'gucci', 'nike', 'adidas', 'puma', 'new balance', 'zara', 'h&m', 'shein', 'temu', 'amazon fashion', 'primark', 'about you', 'zalando', 'unternehmen mode', 'sneaker', 'drop', 'limited edition', 'hypebeast', 'hype', 'fair fashion', 'nachhaltige mode', 'mode-szene', 'streetstyle', 'outfit of the day', 'ootd', 'tiktok fashion', 'balletcore', 'mob wife', 'coastal grandmother'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Sneaker-Drops, Thrift-Tipps, Shein-Debatte, TikTok-Trends, Capsule Wardrobe, faire Mode.',
        exampleHeadlines: [
            'Sneaker-Drops im November: Diese Releases lohnen sich',
            'Thrift-Spotting: Wo du in Berlin die besten Vintages findest',
            'Shein unter Druck: Was die neue EU-Regel bedeutet',
        ],
    },

    // ── Cluster: Pop & Szene ──
    {
        id: 'creator-social',
        label: 'Creator & Social Media',
        cluster: 'pop-szene',
        keywords: ['creator', 'content creator', 'influencer', 'influencerin', 'tiktoker', 'tiktokerin', 'youtuber', 'youtuberin', 'instagrammer', 'streamer', 'twitch streamer', 'podcast', 'podcaster', 'spotify podcast', 'patreon', 'onlyfans', 'fansly', 'creator economy', 'monetarisierung', 'brand deal', 'sponsoring', 'verdienst', 'einkommen', 'lohnt sich', 'nische', 'nischen-podcast', 'followers', 'community', 'algorithmus', 'reach', 'viral', 'trending', 'fyp', 'for you page', 'engagement', 'reels', 'shorts', 'tiktok video', 'subreddit', 'reddit', 'discord server', 'telegram', 'whatsapp kanal', 'substack', 'newsletter', 'paid content'],
        ueberthemaIds: ['innovation-tech', 'gesellschaft'],
        description: 'Influencer-Debatte, Creator-Burnout, Onlyfans, TikTok-Algorithmus, Substack-Newsletter, Twitch-Karriere.',
        exampleHeadlines: [
            'Creator-Burnout: Warum viele aufhören',
            'Substack-Boom in Deutschland: Diese Newsletter lohnen sich',
            'TikTok-Algorithmus 2026: So funktioniert die FYP',
        ],
    },
    {
        id: 'viral-trends',
        label: 'Viral & Trends',
        cluster: 'pop-szene',
        keywords: ['viral', 'trending', 'trend', 'trends', 'hype', 'meme', 'memes', 'meme culture', 'challenge', 'tiktok challenge', 'viral video', 'geht viral', 'meme format', 'edit', 'aesthetic', 'soft girl', 'clean girl', 'tomato girl', 'mob wife', 'barbiecore', 'coastal grandmother', 'quiet luxury', 'coquette', 'tiktokcore', 'fyp', 'for you', 'pov', 'storytime', 'story time', 'get ready with me', 'grwm', 'day in my life', 'a day in the life', 'get to know me', 'grm'],
        ueberthemaIds: ['innovation-tech', 'gesellschaft'],
        description: 'Aktuelle TikTok-Trends, Memes, Aesthetic-Trends, viral gegangene Challenges.',
        exampleHeadlines: [
            'Tomato-Girl-Aesthetic: Warum alle plötzlich Rot tragen',
            'Diese TikTok-Audio-Trends dominieren 2026',
            'Meme-Recap November: Was gerade viral geht',
        ],
    },
    {
        id: 'streaming-serien',
        label: 'Streaming & Serien',
        cluster: 'pop-szene',
        keywords: ['serie', 'serien', 'film', 'filme', 'kino', 'kinostart', 'streaming', 'netflix', 'amazon prime', 'disney+', 'apple tv+', 'paramount+', 'hbo', 'max', 'hulu', 'sky', 'warner', 'spotify', 'apple music', 'youtube premium', 'neuerscheinung', 'staffel', 'season', 'finale', 'premiere', 'spoiler', 'review', 'rezension', 'kritik', 'oscar', 'berlinale', 'goldene kamera', 'bambi', 'echt', 'true crime', 'documentary', 'doku', 'animation', 'anime', 'manga', 'kdrama', 'reality tv', 'dating show', 'Bachelor', 'Bachelorette', 'Sommerhaus', 'Promi Big Brother', 'Ich bin ein Star'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Netflix-Neuerscheinungen, True-Crime-Hype, Berlinale, Kino, Reality-TV, Anime, K-Drama.',
        exampleHeadlines: [
            'Netflix-Neu im November: Die besten neuen Serien',
            'True-Crime-Hype: Diese Podcasts sind gerade mega',
            'Berlinale 2026: Deutsche Filme, die man gesehen haben muss',
        ],
    },
    {
        id: 'good-news',
        label: 'Good News',
        cluster: 'pop-szene',
        keywords: ['good news', 'positive nachrichten', 'erfolgsgeschichte', 'helden', 'ehrenamt', 'vereine', 'spende', 'spenden', 'spendenkampagne', 'crowdfunding', 'gemeinschaft', 'zusammenhalt', 'tierrettung', 'tierheim', 'klimaschutz-erfolg', 'durchbruch', 'medizinischer durchbruch', 'impfung', 'wiederentdeckt', 'vermisst', 'wiedergefunden', 'geburtstag', 'jubilaeum', 'jubiläum', 'besonderes', 'rührend', 'herzerwärmend', 'wholesome'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Positive Geschichten, Crowdfunding-Erfolge, Tierrettungen, medizinische Durchbrüche, Ehrenamt.',
        exampleHeadlines: [
            'Crowdfunding-Held: Dieser Student sammelte 100.000 Euro in 48h',
            'Vermisster Hund nach 3 Jahren wiedergefunden',
            'Klimaschutz-Erfolg: Europas Luft wird messbar sauberer',
        ],
    },
    {
        id: 'skandale-aufreger',
        label: 'Skandale & Aufreger',
        cluster: 'pop-szene',
        keywords: ['skandal', 'skandale', 'aufreger', 'aufreger der woche', 'krass', 'krasser vorfall', 'kontroverse', 'kontrovers', 'shitstorm', 'twitter-sturm', 'drama', 'promi-drama', 'trennung', 'trennung promi', 'affäre', 'liebesgerücht', 'cancelled', 'cancel culture', 'woke', 'shitpost', 'zoff', 'streit', 'eskalation', 'rücktritt', 'enthüllung', 'recherche', 'investigativ', 'schummel', 'betrug', 'abzocke', 'pleite', 'insolvenz'],
        ueberthemaIds: ['gesellschaft', 'politik-welt'],
        description: 'Promi-Skandale, Twitter-Dramen, Recherche-Enthüllungen, was die Timeline bewegt.',
        exampleHeadlines: [
            'Promi-Trennung des Monats: Was wirklich passiert ist',
            'Investigativ-Recherche: Das steckt hinter dem XY-Skandal',
            'Cancel-Culture-Debatte: Wenn Promis ums Comeback kämpfen',
        ],
    },
    {
        id: 'fyp-viral',
        label: 'FYP & Memes',
        cluster: 'pop-szene',
        keywords: ['fyp', 'for you', 'for you page', 'tiktok', 'reels', 'shorts', 'meme', 'memes', 'meme format', 'edit', 'trend audio', 'viral audio', 'tiktok sound', 'tiktok trend', 'challenge', 'duett', 'stitch', 'green screen'],
        ueberthemaIds: ['innovation-tech'],
        description: 'Aktuelle TikTok-Audios, Meme-Formate, FYP-Trends, was gerade auf Social Media viral geht.',
        exampleHeadlines: [
            'Diese TikTok-Audios gehen gerade viral',
            'Meme-Recap: Die besten Formate aus dem November',
            'FYP-Geheimnisse: So landet dein Clip auf der For You Page',
        ],
    },

    // ── Cluster: Gesellschaft & Debatte ──
    {
        id: 'klima-engagement',
        label: 'Klima & Engagement',
        cluster: 'gesellschaft-debatte',
        keywords: ['klima', 'klimawandel', 'klimaschutz', 'klimakrise', 'klimakatastrophe', 'co2', 'emission', 'energie', 'energiewende', 'windkraft', 'solar', 'photovoltaik', 'atomkraft', 'kernkraft', 'wärmepumpe', 'kohle', 'kohleausstieg', 'fridays for future', 'fff', 'letzte generation', 'luisa-neuhaus', 'klimakleber', 'klimaprotest', 'klimaaktivist', 'aktivist', 'klimaklage', 'klimaziel', 'pariser abkommen', 'cop', 'klimagipfel', 'nachhaltigkeit', 'sustainabilty', 'green deal', 'green tech', 'fairtrade', 'klimaneutral', 'co2-fußabdruck', 'footprint', 'fleischkonsum', 'fleisch', 'milch', 'käse', 'kakao', 'schokolade'],
        ueberthemaIds: ['klima-umwelt', 'politik-welt'],
        description: 'Klima-Proteste, Fridays for Future, Last Generation, Engagement, was bringen Boykotte wirklich?',
        exampleHeadlines: [
            'Letzte Generation: Warum kleben die wieder?',
            'Fleisch-Konsum in Deutschland: Diese Zahlen schockieren',
            'CO2-Fußabdruck: Was dein Flug wirklich bedeutet',
        ],
    },
    {
        id: 'ki-tools',
        label: 'KI & Tools',
        cluster: 'gesellschaft-debatte',
        keywords: ['ki', 'künstliche intelligenz', 'ai', 'openai', 'chatgpt', 'gpt-5', 'gpt-4', 'claude', 'gemini', 'deepseek', 'mistral', 'llama', 'meta ai', 'anthropic', 'perplexity', 'midjourney', 'sora', 'runway', 'suno', 'elevenlabs', 'prompt', 'prompt engineering', 'chatbot', 'ai act', 'ai regulation', 'deepfake', 'voice clone', 'training data', 'neuronales netz', 'maschinelles lernen', 'machine learning', 'transformer', 'gpu', 'nvidia', 'ai startup', 'ai tool', 'ai tools', 'copilot', 'github copilot', 'cursor', 'windsurf', 'productivity hack', 'study hack'],
        ueberthemaIds: ['innovation-tech'],
        description: 'ChatGPT, Claude, Gemini — welche KI für was? KI-Tools für Studium, AI Act, Deepfakes, neue Releases.',
        exampleHeadlines: [
            'ChatGPT vs. Claude vs. Gemini: Welche KI ist 2026 am besten?',
            'KI-Tools fürs Studium, die dir wirklich Zeit sparen',
            'Deepfake-Alarm: So erkennst du KI-Voice-Clones',
        ],
    },
    {
        id: 'politik-junge',
        label: 'Politik für Junge',
        cluster: 'gesellschaft-debatte',
        keywords: ['erstwähler', 'first vote', 'generation wählen', 'gen z wählt', 'wählen ab 16', 'wählen mit 16', 'bundestagswahl', 'landtagswahl', 'europawahl', 'btw', 'btw 2025', 'btw 2026', 'wahlomat', 'wahl-o-mat', 'partei', 'parteien', 'cdu', 'csu', 'spd', 'grüne', 'fdp', 'linke', 'bsw', 'volt', 'partei programm', 'koalition', 'ampel', 'schwarz-rot', 'jamaika', 'generationen', 'jungwähler', 'hochschulgruppen', 'studierendenparlament', 'stupa', 'asten', 'studierendenschaft', 'verfasste studierendenschaft', 'politische bildung', 'demokratie', 'demokratieförderung', 'rechtsextremismus', 'afd', 'afd-jugend', 'junge wähler', 'fridays for future', 'klimaprotest'],
        ueberthemaIds: ['politik-welt'],
        description: 'Wahl-O-Mat, Erstwähler-Tipps, Parteien-Check, Studierendenparlament, politisches Engagement Gen Z.',
        exampleHeadlines: [
            'BTW 2025: Was die Gen Z anders wählt',
            'Wahl-O-Mat erklärt: So liest du die Thesen richtig',
            'AfD-Jugend im Aufwind: Was junge Wählerinnen antreibt',
        ],
    },
    {
        id: 'gesellschaft-debatte',
        label: 'Debatte & Meinung',
        cluster: 'gesellschaft-debatte',
        keywords: ['debatte', 'diskurs', 'meinung', 'kommentar', 'kolumne', 'essay', 'position', 'contra', 'pro', 'contra-perspektive', 'gesellschaft', 'gesellschaftskritik', 'soziale ungerechtigkeit', 'gerechtigkeit', 'gleichberechtigung', 'feminismus', 'gendern', 'gendersprache', 'queer', 'pride', 'lgbtq', 'diskriminierung', 'rassismus', 'antirassismus', 'integration', 'migration', 'flüchtlinge', 'asyl', 'sicherheit', 'innere sicherheit', 'kriminalität', 'gewalt', 'ehe für alle', 'adoption', 'leihmutterschaft', 'sterbehilfe', 'organspende', 'cannabis-legalisierung', 'alkohol', 'rauchen', 'e-zigarette', 'social media jugend', 'tiktok-verbote', 'smartphone-verbote', 'schulverbot', 'bildungspolitik', 'bafög-reform', 'rente mit 70'],
        ueberthemaIds: ['politik-welt', 'gesellschaft'],
        description: 'Aktuelle gesellschaftliche Debatten — Gendern, Cannabis, Migration, Smartphone in Schulen, Feminismus.',
        exampleHeadlines: [
            'Cannabis-Legalisierung: Ein Jahr danach',
            'Smartphone-Verbot an Schulen: Was bringt das?',
            'Bafög-Reform: Was Studis jetzt wissen müssen',
        ],
    },
    {
        id: 'side-hustle',
        label: 'Side-Hustle & Start',
        cluster: 'gesellschaft-debatte',
        keywords: ['side hustle', 'nebenjob', 'werkstudent', 'freelance', 'freelancer', 'freiberuflich', 'selbstständig', 'gründung', 'startup', 'kleinunternehmen', 'kleinunternehmerregelung', 'küken', 'tiktoker', 'dropshipping', 'amazon fba', 'ebay', 'vinted', 'kleiderkreisel', 'mieten', 'vermieten', 'airbnb-vermietung', 'mitfahrgelegenheit', 'blablacar', 'app-einkommen', 'tiktok-shop', 'tiktok shop', 'instagram shopping', 'creator fund', 'passives einkommen', 'online-business', 'e-commerce', 'nische', 'kundengewinnung', 'steuern nebenjob', 'minijob-grenze', '450-euro', '520-euro'],
        ueberthemaIds: ['gesellschaft', 'innovation-tech'],
        description: 'Nebenverdienst, Freelance, Gründung, Dropshipping, Tiktok-Shop, Vermietung als Business.',
        exampleHeadlines: [
            'Side-Hustle-Ideen, die unter 500 Euro Startkapital funktionieren',
            'Vinted-Pro: So machst du das Verkaufen zum Business',
            'Steuern für Nebenjobs: Das musst du wissen',
        ],
    },
    {
        id: 'karriere-einstieg',
        label: 'Karriere & Einstieg',
        cluster: 'gesellschaft-debatte',
        keywords: ['karriere', 'berufseinstieg', 'erster job', 'absolvent', 'absolventin', 'masterabsolvent', 'bachelorabsolvent', 'praktikum', 'werkstudent', 'trainee', 'traineeprogramm', 'berufsausbildung', 'ausbildung', 'duales studium', 'studium und praxis', 'bewerbung', 'bewerbungsschreiben', 'anschreiben', 'lebenslauf', 'cv', 'vorstellungsgespräch', 'job interview', 'assessment center', 'ac', 'case interview', 'case study', 'consulting', 'investment banking', 'ib', 'mckinsey', 'bcg', 'bain', 'big four', 'pwc', 'kpmg', 'deloitte', 'ey', 'google', 'meta', 'amazon', 'microsoft', 'apple', 'netflix', 'spotify', 'tech karriere', 'bootcamp', 'code bootcamp', 'data science', 'data analyst', 'data engineer', 'machine learning engineer', 'frontend', 'backend', 'fullstack', 'devops', 'product manager', 'design', 'ux', 'ui'],
        ueberthemaIds: ['gesellschaft', 'innovation-tech'],
        description: 'Erster Job nach dem Studium, Bewerbung, Consulting, Tech-Karriere, Bootcamps, Gehaltsverhandlungen.',
        exampleHeadlines: [
            'Erstes Gehalt verhandeln: Diese Fehler machen alle',
            'Consulting vs. Tech: Was zahlt besser?',
            'Code-Bootcamp-Erfahrungen: Lohnt sich der Quereinstieg?',
        ],
    },
    {
        id: 'wellness-selfcare',
        label: 'Wellness & Self-Care',
        cluster: 'gesellschaft-debatte',
        keywords: ['wellness', 'selfcare', 'self care', 'self-care', 'achtsamkeit', 'meditation', 'headspace', 'calm', 'journaling', 'dankbarkeitstagebuch', 'digitaler deto', 'digital detox', 'smartphone-frei', 'fasten', 'intervallfasten', 'sauna', 'infrared', 'cold plunge', 'eisbaden', 'eisbad', 'wool bathing', 'forest bathing', 'wandern', 'yoga', 'pilates', 'breathwork', 'atmung', 'shower', 'cold shower', 'wechseldusche', 'schlaf', 'schlafhygiene', 'morning routine', 'abendroutine', 'nachtroutine', 'routine'],
        ueberthemaIds: ['gesellschaft'],
        description: 'Self-Care-Routinen, Digitaler Detox, Eisbaden, Journaling, Schlaf, Achtsamkeit.',
        exampleHeadlines: [
            'Eisbaden: Bringt das wirklich was?',
            'Digitaler Detox: 7 Tage ohne Smartphone — mein Tagebuch',
            'Morning-Routine-Hacks, die wirklich funktionieren',
        ],
    },
];

// ═════════════════════════════════════════════════════════
//  HILFSFUNCTIONEN
// ═════════════════════════════════════════════════════════

/** Synonyme für konkrete Unterthemen / Schlagzeilen.
 *  KEINE lokalen Begriffe (bayern/franken/nürnberg) — sonst Lokal-Fokus. */
export const TOPIC_SYNONYMS: Record<string, string[]> = {
    afd: ['afd', 'alternative für deutschland', 'rechtsaußen', 'landesparteitag'],
    verfassungsschutz: ['verfassungsschutz', 'bfv', 'bundesamt für verfassungsschutz', 'extremismus', 'beobachtung'],
    ukraine: ['ukraine', 'kiew', 'selenskyj', 'selensky'],
    russland: ['russland', 'moskau', 'putin', 'kreml'],
    israel: ['israel', 'gaza', 'nahost', 'palästina', 'hamas'],
    rente: ['rente', 'rentenreform', 'rentenalter', 'pension'],
    miete: ['miete', 'mietpreis', 'mietspiegel', 'mietendeckel'],
    wohneigentum: ['wohneigentum', 'eigentum', 'immobilien', 'immobilienpreise', 'eigenheim'],
    strom: ['strom', 'strompreis', 'stromnetz', 'energiekosten'],
    ki: ['ki', 'künstliche intelligenz', 'chatgpt', 'llm', 'maschinelles lernen'],
    eu: ['eu', 'europäische union', 'brüssel', 'kommission'],
    parteien: ['cdu', 'csu', 'spd', 'grüne', 'fdp', 'linke', 'bsw', 'freie wähler'],
    sachsen: ['sachsen-anhalt', 'sachsen'],
};

export const UEBERTHEMA_GUIDE = UEBERTHEMAS.map((u) => u.title).join(', ');

export function findUeberthema(categoryTitle: string) {
    const lower = categoryTitle.toLowerCase();
    return UEBERTHEMAS.find((u) => {
        const titleLower = u.title.toLowerCase();
        if (lower.includes(titleLower) || titleLower.includes(lower)) return true;
        return u.keywords.some((k) => lower.includes(k) || k.includes(lower));
    });
}

export function expandSubtopicSynonyms(terms: string[]): string[] {
    const out = new Set(terms);

    for (const [key, syns] of Object.entries(TOPIC_SYNONYMS)) {
        const keyHit = terms.some((t) => t === key || key.includes(t) || t.includes(key));
        const synHit = terms.some((t) => syns.some((s) => s === t || s.includes(t) || t.includes(s)));
        if (keyHit || synHit) syns.forEach((s) => out.add(s));
    }

    return [...out];
}

export function expandTopicKeywords(terms: string[]): string[] {
    const out = new Set(expandSubtopicSynonyms(terms));

    for (const ue of UEBERTHEMAS) {
        const hit =
            terms.some((t) => ue.title.toLowerCase().includes(t) || t.length > 4 && ue.title.toLowerCase().includes(t)) ||
            terms.some((t) => ue.keywords.some((k) => k === t || k.includes(t) || t.includes(k)));
        if (hit) ue.keywords.forEach((k) => out.add(k));
    }

    return [...out];
}

export function rawSubtopicTerms(
    subtopicTitle: string,
    subtopicDesc: string,
    subtopicTags: string[] = []
): string[] {
    return [
        ...subtopicTitle.split(/[\s,–/&+]+|\bund\b/gi),
        ...subtopicDesc.split(/[\s,–/&+]+/),
        ...subtopicTags,
    ];
}

export function rawCategoryTerms(categoryTitle: string, tags: string[] = [], desc?: string): string[] {
    const matched = findUeberthema(categoryTitle);
    return [
        ...categoryTitle.split(/[\s&/,-]+/),
        ...tags,
        ...(desc || '').split(/[\s,–/&+]+/),
        ...(matched?.keywords || []),
    ];
}

/** Findet den passenden dynamischen Tag anhand eines Titels/Textes. */
export function findDynamicTags(text: string): DynamicTag[] {
    const lower = text.toLowerCase();
    return DYNAMIC_TAGS.filter((tag) =>
        tag.keywords.some((kw) => lower.includes(kw))
    );
}

/** Pool-Tag aus tagId oder Kategorie-Titel auflösen (Label/ID-Match). */
export function resolvePoolTag(tagId?: string, categoryTitle?: string): DynamicTag | undefined {
    if (tagId) {
        const byId = DYNAMIC_TAGS.find((t) => t.id === tagId);
        if (byId) return byId;
    }
    if (!categoryTitle?.trim()) return undefined;
    const norm = (s: string) =>
        s
            .toLowerCase()
            .replace(/&/g, 'und')
            .replace(/[^a-zäöüß0-9]+/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    const ct = norm(categoryTitle);
    const exact = DYNAMIC_TAGS.find((t) => norm(t.label) === ct || t.id === tagId);
    if (exact) return exact;
    return DYNAMIC_TAGS.find(
        (t) =>
            ct.includes(norm(t.label)) ||
            norm(t.label).includes(ct) ||
            ct.replace(/\s/g, '-') === t.id ||
            t.id.includes(ct.replace(/\s/g, '-').slice(0, 12))
    );
}

/** Findet alle dynamischen Tags für einen Cluster. */
export function getTagsByCluster(cluster: TagCluster): DynamicTag[] {
    return DYNAMIC_TAGS.filter((t) => t.cluster === cluster);
}

/** Hilfsfunktion: Liste aller Pool-IDs für Prompt-Bau. */
export function getYoungTopicPoolOverview(): string {
    return DYNAMIC_TAGS.map(
        (t) =>
            `- [${t.cluster}] ${t.label} (id: ${t.id}): ${t.description}\n    Beispiel-Schlagzeilen: ${t.exampleHeadlines.join(' | ')}`
    ).join('\n');
}