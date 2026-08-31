/* Realtime, as Server-Sent Events.

   SSE rather than WebSocket, deliberately. The room is a broadcast: cards land,
   verdicts resolve, people type, consensus moves — almost all of it flows
   server → client, and the client's own writes are ordinary POSTs. SSE gives
   that with no dependency, no handshake code, no ping/pong, and reconnection is
   already in the browser's EventSource.

   Every event carries a per-room sequence number, and the last few hundred are
   kept so a client that drops can ask for what it missed with Last-Event-ID.
   Ordering matters more than latency here: a reply that arrives before the card
   it answers leaves the room drawing a line to nothing. */

const channels = new Map();   /* roomId -> { seq, backlog[], clients:Set } */

const REPLAY = 400;

function channel(roomId) {
  if (!channels.has(roomId)) {
    channels.set(roomId, { seq: 0, backlog: [], clients: new Set() });
  }
  return channels.get(roomId);
}

export function subscribe(roomId, res, lastEventId) {
  const ch = channel(roomId);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
    /* Proxies that buffer will hold the whole stream until it ends, which
       looks exactly like a server that never sends anything. */
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');

  /* Only replay for a client that says where it got to. Number(null) is 0, not
     NaN, so testing isFinite alone replayed the entire backlog to every fresh
     subscriber — who had just been handed the same history in their join
     snapshot, and so saw the room's opening twice. */
  const from = lastEventId === undefined || lastEventId === null || lastEventId === ''
    ? null : Number(lastEventId);
  if (from !== null && Number.isFinite(from)) {
    for (const e of ch.backlog) if (e.seq > from) res.write(frame(e));
  }

  ch.clients.add(res);

  const keepAlive = setInterval(() => {
    /* A comment line keeps the connection open through idle proxies without
       being delivered to the page as an event. */
    try { res.write(': keep-alive\n\n'); } catch { /* closed below */ }
  }, 25000);

  const drop = () => {
    clearInterval(keepAlive);
    ch.clients.delete(res);
  };
  res.on('close', drop);
  res.on('error', drop);
  return drop;
}

function frame(e) {
  return `id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`;
}

export function publish(roomId, type, data) {
  const ch = channel(roomId);
  const e = { seq: ++ch.seq, type, data };
  ch.backlog.push(e);
  if (ch.backlog.length > REPLAY) ch.backlog.shift();
  for (const res of ch.clients) {
    try { res.write(frame(e)); } catch { ch.clients.delete(res); }
  }
  return e.seq;
}

export const listenerCount = (roomId) => channel(roomId).clients.size;
