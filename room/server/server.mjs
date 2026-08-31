/* HTTP: the API, the event stream, and the prototype itself.

   One process serves both, so there is no CORS to configure and no second
   terminal to run — open http://localhost:8788/join.html and the room is live.
   Node's own http module; the only dependency in the project is the Anthropic
   SDK, and even that is optional (see ai.mjs). */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as store from './store.mjs';
import { subscribe, publish } from './events.mjs';
import * as room from './room.mjs';
import * as ai from './ai.mjs';
import { ROUNDS } from './lexicon.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.resolve(HERE, '..');          /* the prototype's folder */
const PORT = Number(process.env.PORT || 8788);

store.load();

/* ---- plumbing ------------------------------------------------------------ */

const json = (res, status, body) => {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  });
  res.end(payload);
};

async function readBody(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new room.Refused(413, 'That is too much text.');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new room.Refused(400, 'Body must be JSON.'); }
}

const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();

/* A participant token identifies the person; a separate moderator key
   identifies whoever may remove things. Neither is a real auth system — see
   BACKEND.md §4. */
const MODERATOR_KEY = process.env.MODERATOR_KEY || null;
const isModerator = (req) => !!MODERATOR_KEY && bearer(req) === MODERATOR_KEY;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8',
};

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/join.html' : pathname;
  const file = path.join(PUBLIC, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(PUBLIC)) return json(res, 403, { error: 'No.' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'Not found.' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

/* ---- routes -------------------------------------------------------------- */

const routes = [
  /* Rooms */
  ['POST', /^\/api\/rooms$/, async (req, res) => {
    const body = await readBody(req);
    const r = room.createRoom({ topic: body.topic });
    json(res, 201, { room: room.snapshot(r).room });
  }],

  ['GET', /^\/api\/rooms$/, async (req, res) => {
    json(res, 200, {
      rooms: Object.values(store.rooms()).map((r) => ({
        id: r.id, topic: r.topic, state: r.state, round: r.round,
        participants: r.participants.length, consensus: Math.round(r.consensus),
      })),
    });
  }],

  ['GET', /^\/api\/rooms\/([^/]+)$/, async (req, res, [id]) => {
    json(res, 200, room.snapshot(room.getRoom(id)));
  }],

  ['POST', /^\/api\/rooms\/([^/]+)\/join$/, async (req, res, [id]) => {
    const r = room.getRoom(id);
    const body = await readBody(req);
    const p = room.join(r, body);
    /* The token is returned once, to this caller only. */
    json(res, 201, { participant: room.publicParticipant(p), token: p.token, ...room.snapshot(r) });
  }],

  /* Comments */
  ['POST', /^\/api\/rooms\/([^/]+)\/cards$/, async (req, res, [id]) => {
    const r = room.getRoom(id);
    const p = room.authenticate(r, bearer(req));
    const body = await readBody(req);
    const out = await room.postCard(r, p, body);
    room.maybeAdvance(r);
    json(res, out.duplicate ? 200 : 201, out);
  }],

  ['POST', /^\/api\/rooms\/([^/]+)\/cards\/([^/]+)\/like$/, async (req, res, [id, cardId]) => {
    const r = room.getRoom(id);
    const p = room.authenticate(r, bearer(req));
    json(res, 200, { card: room.likeCard(r, p, cardId) });
  }],

  ['POST', /^\/api\/rooms\/([^/]+)\/cards\/([^/]+)\/report$/, async (req, res, [id, cardId]) => {
    const r = room.getRoom(id);
    const p = room.authenticate(r, bearer(req));
    const body = await readBody(req);
    json(res, 200, room.reportCard(r, p, cardId, body.reason));
  }],

  /* Rounds */
  ['POST', /^\/api\/rooms\/([^/]+)\/skip$/, async (req, res, [id]) => {
    const r = room.getRoom(id);
    const p = room.authenticate(r, bearer(req));
    json(res, 200, room.skipRound(r, p));
  }],

  ['POST', /^\/api\/rooms\/([^/]+)\/advance$/, async (req, res, [id]) => {
    const r = room.getRoom(id);
    const p = room.authenticate(r, bearer(req));
    const body = await readBody(req);
    json(res, 200, await room.advance(r, { force: !!body.force && isModerator(req), by: p.id }));
  }],

  ['POST', /^\/api\/rooms\/([^/]+)\/rating$/, async (req, res, [id]) => {
    const r = room.getRoom(id);
    const p = room.authenticate(r, bearer(req));
    json(res, 200, { rating: room.rate(r, p, await readBody(req)) });
  }],

  ['POST', /^\/api\/rooms\/([^/]+)\/close$/, async (req, res, [id]) => {
    const r = room.getRoom(id);
    const p = room.authenticate(r, bearer(req));
    json(res, 200, { record: room.closeSession(r, p.id) });
  }],

  ['GET', /^\/api\/rooms\/([^/]+)\/record$/, async (req, res, [id]) => {
    const r = room.getRoom(id);
    json(res, 200, { record: r.record || room.buildRecord(r) });
  }],

  ['POST', /^\/api\/rooms\/([^/]+)\/typing$/, async (req, res, [id]) => {
    const r = room.getRoom(id);
    const p = room.authenticate(r, bearer(req));
    const body = await readBody(req);
    room.typing(r, p, body.typing);
    json(res, 200, { ok: true });
  }],

  /* Topics and what carries between rooms */
  ['GET', /^\/api\/topics$/, async (req, res) => {
    json(res, 200, {
      topics: [
        'Should social media be age-restricted?',
        'Is remote work better for society?',
        'Should cities ban private cars?',
      ],
    });
  }],

  ['GET', /^\/api\/topics\/([^/]+)\/standing$/, async (req, res, [key]) => {
    json(res, 200, { standing: room.standingPoints(key) });
  }],

  /* Nexus */
  ['POST', /^\/api\/nexus\/chat$/, async (req, res) => {
    const body = await readBody(req);
    const result = await ai.chat({
      message: String(body.message || '').slice(0, 500),
      segmentContext: String(body.segmentContext || '').slice(0, 8000),
      history: Array.isArray(body.history) ? body.history.slice(-6) : [],
    });
    json(res, 200, { result });
  }],

  /* Moderation — everything here needs MODERATOR_KEY */
  ['DELETE', /^\/api\/rooms\/([^/]+)\/cards\/([^/]+)$/, async (req, res, [id, cardId]) => {
    if (!isModerator(req)) return json(res, 403, { error: 'Moderator key required.' });
    const r = room.getRoom(id);
    const body = await readBody(req).catch(() => ({}));
    json(res, 200, room.removeCard(r, cardId, { by: 'moderator', reason: body.reason }));
  }],

  ['POST', /^\/api\/rooms\/([^/]+)\/cards\/([^/]+)\/restore$/, async (req, res, [id, cardId]) => {
    if (!isModerator(req)) return json(res, 403, { error: 'Moderator key required.' });
    json(res, 200, room.restoreCard(room.getRoom(id), cardId, { by: 'moderator' }));
  }],

  ['GET', /^\/api\/rooms\/([^/]+)\/reports$/, async (req, res, [id]) => {
    if (!isModerator(req)) return json(res, 403, { error: 'Moderator key required.' });
    const r = room.getRoom(id);
    json(res, 200, {
      reported: r.cards.filter((c) => c.reports.length)
        .map((c) => ({ ...room.publicCard(c), removed: c.removed, reports: c.reports })),
    });
  }],

  ['GET', /^\/api\/rooms\/([^/]+)\/audit$/, async (req, res, [id]) => {
    if (!isModerator(req)) return json(res, 403, { error: 'Moderator key required.' });
    json(res, 200, { audit: store.auditLog(id) });
  }],

  /* Health, and what the AI is actually doing */
  ['GET', /^\/api\/health$/, async (req, res) => {
    json(res, 200, {
      ok: true,
      nexus: (await ai.available()) ? 'live' : 'heuristic (no ANTHROPIC_API_KEY)',
      rooms: Object.keys(store.rooms()).length,
      rounds: ROUNDS.map((r) => r.key),
    });
  }],
];

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;

  if (req.method === 'OPTIONS') return json(res, 204, {});

  /* The event stream is a GET that never ends, so it sits outside the table. */
  const stream = pathname.match(/^\/api\/rooms\/([^/]+)\/stream$/);
  if (stream && req.method === 'GET') {
    try {
      const r = room.getRoom(stream[1]);
      const token = url.searchParams.get('token');
      const p = token ? r.participants.find((x) => x.token === token) : null;
      subscribe(r.id, res, req.headers['last-event-id'] || url.searchParams.get('lastEventId'));
      if (p) {
        room.setPresence(r, p, true);
        res.on('close', () => room.setPresence(r, p, false));
      }
    } catch (err) {
      json(res, err.status || 500, { error: err.message });
    }
    return;
  }

  for (const [method, pattern, handler] of routes) {
    if (req.method !== method) continue;
    const m = pathname.match(pattern);
    if (!m) continue;
    try {
      return await handler(req, res, m.slice(1).map(decodeURIComponent));
    } catch (err) {
      if (err instanceof room.Refused) return json(res, err.status, { error: err.message, ...err.extra });
      console.error('[api]', req.method, pathname, err);
      return json(res, 500, { error: 'Something went wrong on our side.' });
    }
  }

  if (req.method === 'GET') return serveStatic(req, res, pathname);
  json(res, 404, { error: 'No such endpoint.' });
});

/* Timed rounds close themselves. One tick for every room beats a timer per
   room: a restart cannot leave a room stranded behind an expired clock. */
setInterval(() => { room.tick().catch(() => {}); }, 1000);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { store.flush(); process.exit(0); });
}

server.listen(PORT, () => {
  console.log(`Debate room server  →  http://localhost:${PORT}/join.html`);
  console.log(`API                 →  http://localhost:${PORT}/api/health`);
  ai.available().then((live) => {
    if (!live) {
      console.log('Nexus               →  heuristics only. Set ANTHROPIC_API_KEY');
      console.log('                       and `npm install` for verification,');
      console.log('                       tagging, steelman judging and chat.');
    }
  });
});
