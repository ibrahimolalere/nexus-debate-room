# Nexus Journey

KI-kuratierte Nachrichten — **Main-Topic Journey** ohne Subtopics.

UI-Basis: [ibrahimolalere/nexus `entry-and-story-page`](https://github.com/ibrahimolalere/nexus/tree/entry-and-story-page)  
Backend: Crawler, Corpus, Bubbles, Daily Briefing, Story-API (aus nexus-news).

## Journey

1. **Hub** `/nexus/nexus.html` — Themen-Bubbles aus dem Korpus  
2. **Topic** `/nexus/topic.html` — Daily Briefing (Kurzübersicht) + CTA  
3. **Story** `/nexus/story-entry.html` — News / Daten / Kontext / Service zum Maintopic

## Starten

```bash
npm install
npm run dev
```

Browser: **http://localhost:3000/nexus/nexus.html**

## Env

`.env.local`:

```
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=deepseek/deepseek-v4-pro
```

## API

| Endpoint | Zweck |
|----------|--------|
| `GET /api/nexus/bubbles` | Hub-Themen (fixed + dynamic) |
| `GET /api/nexus/briefing?category=…` | Daily Briefing: `overview` + `items` |
| `GET /api/nexus/story?category=…` | Story zum Maintopic (optional `title`/`desc` als Pitch) |

Subtopics-Route existiert noch, wird in dieser Journey nicht genutzt.
