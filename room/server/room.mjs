/* The room: participants, comments, the round state machine, and moderation.

   Server-authoritative on purpose. In the prototype every browser owned its own
   round pointer and crossed thresholds alone, which cannot survive three real
   people — "2 of 3 in" and the closing vote both assume one room moving
   together. So the round lives here, transitions happen here, and clients are
   told. */

import * as store from './store.mjs';
import { publish } from './events.mjs';
import * as ai from './ai.mjs';
import { ROUNDS, ROUND_COUNT, LIMITS, STANCES, KINDS } from './lexicon.mjs';

const now = () => Date.now();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

class Refused extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const refuse = (status, message, extra) => { throw new Refused(status, message, extra); };
export { Refused };

/* ---- Rooms ------------------------------------------------------------- */

export function createRoom({ topic, createdBy = null }) {
  const clean = String(topic || '').trim().slice(0, 200);
  if (clean.length < 8) refuse(400, 'A topic needs to be a question of at least 8 characters.');
  const room = {
    id: store.id('room'),
    topic: clean,
    topicKey: clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60),
    createdAt: new Date().toISOString(),
    createdBy,
    closedAt: null,
    state: 'open',
    round: 0,
    roundEndsAt: ROUNDS[0].timer ? now() + ROUNDS[0].timer * 1000 : null,
    consensus: 20,
    participants: [],
    cards: [],
    ratings: {},
    fork: null,
    notes: [],
    record: null,
    seqCards: 0,
  };
  return store.putRoom(room);
}

export function getRoom(id) {
  const r = store.room(id);
  if (!r) refuse(404, 'No such room.');
  return r;
}

/* What a client needs to draw the room from cold — on join, and again after a
   reconnect it could not replay. */
export function snapshot(room) {
  return {
    room: {
      id: room.id, topic: room.topic, topicKey: room.topicKey,
      state: room.state, round: room.round, roundEndsAt: room.roundEndsAt,
      consensus: Math.round(room.consensus), fork: room.fork,
      rounds: ROUNDS.map((r) => ({ key: r.key, name: r.name, prompt: r.prompt, timer: r.timer })),
    },
    participants: room.participants.map(publicParticipant),
    cards: room.cards.filter((c) => !c.removed).map(publicCard),
    ratings: room.ratings,
    notes: room.notes.slice(-40),
    submitted: submittedMap(room),
  };
}

const publicParticipant = (p) => ({
  id: p.id, name: p.name, avatar: p.avatar, stance: p.stance,
  role: p.role, joinedAt: p.joinedAt, present: p.present !== false,
});

/* `removed` cards never leave the store — moderation has to be reversible and
   auditable — but they leave the wire. */
const publicCard = (c) => ({
  id: c.id, roomId: c.roomId, authorId: c.authorId, authorName: c.authorName,
  avatar: c.avatar, round: c.round, kind: c.kind, text: c.text, stance: c.stance,
  replyTo: c.replyTo, steelman: c.steelman, sourceUrl: c.sourceUrl,
  verdict: c.verdict, verdictReason: c.verdictReason, likes: c.likes,
  replies: c.replies, bridged: c.bridged, bridgedWith: c.bridgedWith,
  ignored: c.ignored, tags: c.tags, createdAt: c.createdAt,
});

function submittedMap(room) {
  const out = ROUNDS.map(() => ({}));
  for (const c of room.cards) {
    if (c.removed || c.kind === 'source') continue;
    out[c.round][c.authorId] = true;
  }
  for (const p of room.participants) {
    for (const i of p.skipped || []) out[i][p.id] = 'skipped';
  }
  return out;
}

/* ---- Joining ------------------------------------------------------------ */

export function join(room, { name, avatar, stance }) {
  const clean = String(name || '').trim().slice(0, 40);
  if (clean.length < 2) refuse(400, 'A name needs at least 2 characters.');
  const face = clamp(parseInt(avatar, 10) || 0, 0, LIMITS.avatars - 1);

  /* Stance comes from the entry poll, before the room opens — the room shows
     it and never asks. An unknown stance is neutral, not a prompt. */
  const side = STANCES.includes(stance) ? stance : 'neutral';

  const participant = {
    id: store.id('p'), name: clean, avatar: face, stance: side,
    role: 'participant', joinedAt: new Date().toISOString(),
    token: store.id('tok'), skipped: [], present: true, strikes: 0,
  };
  room.participants.push(participant);
  store.save();

  note(room, `${participant.name} joined the room.`);
  publish(room.id, 'participant.joined', publicParticipant(participant));
  return participant;
}

export function authenticate(room, token) {
  const p = room.participants.find((x) => x.token === token);
  if (!p) refuse(401, 'Not a participant in this room.');
  return p;
}

export function setPresence(room, participant, present) {
  participant.present = present;
  store.save();
  publish(room.id, present ? 'participant.joined' : 'participant.left',
    publicParticipant(participant));
}

export function typing(room, participant, isTyping) {
  publish(room.id, 'participant.typing', { id: participant.id, typing: !!isTyping });
}

/* ---- Comments ----------------------------------------------------------- */

/* Two budgets, not one. `card` is what a person may actually add to the room;
   `attempt` bounds everything they send including the rejects, so probing the
   validator is not free. Charging rejects to the posting budget looks right
   until a client with a bug — or a person mistyping a link — spends their turn
   without ever having said anything. */
const RATE = { windowMs: 60_000, attempt: 24, card: 6, like: 30 };

function rateCheck(room, participant, what) {
  const cutoff = now() - RATE.windowMs;
  participant.recent = (participant.recent || []).filter((r) => r.at > cutoff);
  const used = participant.recent.filter((r) => r.what === what).length;
  if (used >= RATE[what]) {
    refuse(429, what === 'attempt'
      ? 'Too many requests. Wait a moment.'
      : 'You are going faster than the room can read. Wait a moment.');
  }
  participant.recent.push({ at: now(), what });
}

export async function postCard(room, participant, body) {
  if (room.state !== 'open') refuse(409, 'This session is closed.');
  rateCheck(room, participant, 'attempt');

  /* Answered first, before anything that depends on room state. A retry of a
     request that already succeeded is the same contribution arriving twice —
     if the one-per-round rule sees it first it refuses the client's own card
     back to it, which is what a dropped response looks like from the client. */
  const idem = String(body.clientId || '').slice(0, 64);
  if (idem) {
    const dup = room.cards.find((c) => c.clientId === idem);
    if (dup) return { card: publicCard(dup), duplicate: true };
  }

  const round = clamp(parseInt(body.round, 10) || 0, 0, ROUND_COUNT - 1);
  if (round !== room.round) {
    refuse(409, `The room is in round ${room.round + 1}; that card is for round ${round + 1}.`,
      { round: room.round });
  }

  const text = String(body.text || '').trim();
  if (!text) refuse(400, 'Say something first.');
  /* Not cosmetic: a bubble's size is derived from its text length and the text
     is inscribed in the sphere, so over-long text breaks the geometry. */
  if (text.length > LIMITS.text) refuse(400, `Keep it to ${LIMITS.text} characters.`);

  const kind = KINDS.includes(body.kind) ? body.kind : 'comment';
  const sourceUrl = body.sourceUrl ? String(body.sourceUrl).trim().slice(0, LIMITS.sourceUrl) : null;
  if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) refuse(400, 'A source needs to be a http(s) link.');

  const live = room.cards.filter((c) => !c.removed);
  if (live.length >= LIMITS.cardsPerRoom) refuse(409, 'This room is full.');

  /* One contribution per person per round — the counter and the threshold both
     assume it. Replies and ratings are not contributions in that sense. */
  const already = live.some((c) => c.authorId === participant.id
    && c.round === round && !c.replyTo && c.kind !== 'rating' && c.kind !== 'source');
  if (already && !body.replyTo && kind !== 'rating') {
    refuse(409, 'You have already spoken this round. Reply to someone instead.');
  }

  let parent = null;
  if (body.replyTo) {
    parent = live.find((c) => c.id === body.replyTo);
    if (!parent) refuse(400, 'That card is not here any more.');
  }

  /* The steelman gate: answering across the divide costs a fair restatement
     first. A reply that has not earned it is not refused — it is held on the
     author's own side of the room, which the client renders. */
  let steelman = null;
  let held = false;
  if (parent && crossesDivide(participant.stance, parent.stance)) {
    const offered = String(body.steelman || '').trim().slice(0, LIMITS.steelman);
    if (offered) {
      const judged = await ai.judgeSteelman({ restatement: offered, target: parent.text });
      if (judged.accepted) steelman = offered;
      else held = true;
    } else {
      held = true;
    }
  }

  /* Charged only once the card is going to exist. */
  rateCheck(room, participant, 'card');

  const card = {
    id: store.id('c'),
    seq: ++room.seqCards,
    clientId: idem || null,
    roomId: room.id,
    authorId: participant.id,
    authorName: participant.name,
    avatar: participant.avatar,
    round, kind, text,
    stance: kind === 'solution' ? 'neutral' : participant.stance,
    replyTo: parent ? parent.id : null,
    steelman,
    held,
    sourceUrl,
    verdict: 0,
    verdictReason: null,
    likes: 1,
    replies: 0,
    bridged: false,
    bridgedWith: null,
    ignored: false,
    tags: [],
    removed: false,
    reports: [],
    createdAt: new Date().toISOString(),
  };
  room.cards.push(card);
  if (parent) parent.replies += 1;
  store.save();

  publish(room.id, 'card.created', publicCard(card));
  if (parent) publish(room.id, 'card.updated', { id: parent.id, replies: parent.replies });

  /* Everything below is derived state other people can see, so it is computed
     once here and broadcast — never in a browser, or two clients disagree
     about what the room contains. Off the request path: the card is already
     posted, these arrive when they arrive. */
  void enrich(room, card).catch((err) => console.error('[room] enrich:', err.message));

  return { card: publicCard(card), heldForSteelman: held };
}

const crossesDivide = (mine, theirs) =>
  (mine === 'agree' && theirs === 'disagree') || (mine === 'disagree' && theirs === 'agree');

async function enrich(room, card) {
  const tags = await ai.tagInterests(card.text);
  if (tags.length) {
    card.tags = tags;
    publish(room.id, 'card.updated', { id: card.id, tags });
  }

  const partner = ai.findBridge(card, room.cards);
  if (partner && !partner.bridged) {
    card.bridged = partner.bridged = true;
    card.bridgedWith = partner.id;
    partner.bridgedWith = card.id;
    bumpConsensus(room, 4);
    note(room, `${card.authorName} and ${partner.authorName} made the same point from opposite sides.`);
    publish(room.id, 'card.updated', { id: card.id, bridged: true, bridgedWith: partner.id });
    publish(room.id, 'card.updated', { id: partner.id, bridged: true, bridgedWith: card.id });
  }

  if (card.kind === 'comment' && room.round === 1) {
    const v = await ai.verifyClaim({ text: card.text, sourceUrl: card.sourceUrl, topic: room.topic });
    card.verdict = v.verdict;
    card.verdictReason = v.reason;
    store.audit({ roomId: room.id, action: 'verdict', cardId: card.id, by: 'nexus',
      verdict: v.verdict, reason: v.reason, confidence: v.confidence, checked: v.checked });
    publish(room.id, 'card.updated', { id: card.id, verdict: v.verdict, verdictReason: v.reason });
    if (v.reason) note(room, `“${card.text.slice(0, 48)}…” — ${v.reason}`);
  }
  store.save();
}

export function likeCard(room, participant, cardId) {
  rateCheck(room, participant, 'like');
  const card = room.cards.find((c) => c.id === cardId && !c.removed);
  if (!card) refuse(404, 'No such card.');
  if (card.authorId === participant.id) refuse(400, 'You cannot back your own card.');

  card.likedBy = card.likedBy || [];
  if (card.likedBy.includes(participant.id)) refuse(409, 'Already backed.');
  card.likedBy.push(participant.id);
  card.likes += 1;

  /* Support converging on a solution moves the room. One like per person, or
     the number is a measure of enthusiasm for clicking. */
  if (card.kind === 'solution' && card.likes === 3) {
    bumpConsensus(room, 6);
    note(room, `Support is converging on: “${card.text.slice(0, 48)}…”`);
  }
  store.save();
  publish(room.id, 'card.updated', { id: card.id, likes: card.likes });
  checkForFork(room);
  return publicCard(card);
}

/* ---- Rounds -------------------------------------------------------------- */

export function everyoneIn(room) {
  const sub = submittedMap(room)[room.round];
  return room.participants.filter((p) => p.present !== false)
    .every((p) => sub[p.id]);
}

export function skipRound(room, participant) {
  if (!participant.skipped.includes(room.round)) participant.skipped.push(room.round);
  store.save();
  publish(room.id, 'round.progress', { submitted: submittedMap(room)[room.round] });
  return maybeAdvance(room);
}

/* Advance when the room is ready, not when one person is. */
export async function advance(room, { force = false, by = null } = {}) {
  if (room.state !== 'open') refuse(409, 'This session is closed.');
  if (!force && !everyoneIn(room) && !timerExpired(room)) {
    refuse(409, 'The room is still waiting on people.', { submitted: submittedMap(room)[room.round] });
  }
  return closeRoundAndAdvance(room, by);
}

const timerExpired = (room) => !!room.roundEndsAt && now() >= room.roundEndsAt;

export function maybeAdvance(room) {
  if (room.state === 'open' && everyoneIn(room)) {
    publish(room.id, 'round.ready', { round: room.round });
  }
  return { round: room.round };
}

async function closeRoundAndAdvance(room, by) {
  const closing = room.round;

  /* Unanswered points are marked as the round closes — a card nobody replied
     to, backed, or bridged with. */
  const inRound = room.cards.filter((c) => c.round === closing && !c.removed
    && c.kind !== 'rating' && c.kind !== 'source');
  const orphans = inRound.filter((c) => c.replies === 0 && c.likes <= 1 && !c.bridged);
  for (const c of orphans) {
    c.ignored = true;
    publish(room.id, 'card.updated', { id: c.id, ignored: true });
  }

  const line = await ai.narrateRoundClose({
    round: closing,
    roundName: ROUNDS[closing].name,
    cards: inRound,
    orphanAuthors: [...new Set(orphans.map((c) => c.authorName))],
  });
  note(room, line);

  if (closing >= ROUND_COUNT - 1) return closeSession(room, by);

  room.round = closing + 1;
  const next = ROUNDS[room.round];
  room.roundEndsAt = next.timer ? now() + next.timer * 1000 : null;
  store.save();

  publish(room.id, 'round.changed', {
    round: room.round, endsAt: room.roundEndsAt,
    name: next.name, prompt: next.prompt,
  });
  store.audit({ roomId: room.id, action: 'round.advance', from: closing, to: room.round, by });
  return { round: room.round, endsAt: room.roundEndsAt };
}

/* A timed round closes itself. Checked on a tick rather than a per-room timer
   so a restart cannot leave a room stuck behind an expired clock. */
export async function tick() {
  for (const room of Object.values(store.rooms())) {
    if (room.state !== 'open') continue;
    if (!timerExpired(room)) continue;
    try { await closeRoundAndAdvance(room, 'timer'); } catch (err) {
      console.error('[room] timer advance:', err.message);
    }
  }
}

/* ---- Round five: rating, acceptance, the fork ---------------------------- */

export function rate(room, participant, { agreement, acceptance, branch }) {
  if (room.state !== 'open') refuse(409, 'This session is closed.');
  const value = clamp(parseInt(agreement, 10), 0, 100);
  if (!Number.isFinite(value)) refuse(400, 'Agreement is a number from 0 to 100.');

  const clean = {};
  for (const [cardId, answer] of Object.entries(acceptance || {})) {
    if (!['no', 'reluctantly', 'yes'].includes(answer)) continue;
    if (!room.cards.some((c) => c.id === cardId && c.kind === 'solution' && !c.removed)) continue;
    clean[cardId] = answer;
  }

  room.ratings[participant.id] = {
    participantId: participant.id, agreement: value,
    acceptance: clean, branch: branch || null,
    at: new Date().toISOString(),
  };
  setConsensus(room, average(Object.values(room.ratings).map((r) => r.agreement)));
  store.save();

  publish(room.id, 'rating.recorded', { participantId: participant.id, agreement: value });
  publish(room.id, 'round.progress', { submitted: submittedMap(room)[room.round] });
  maybeAdvance(room);
  return room.ratings[participant.id];
}

const average = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 20);

function setConsensus(room, value) {
  room.consensus = clamp(value, 0, 100);
  publish(room.id, 'consensus.changed', { value: Math.round(room.consensus) });
}
const bumpConsensus = (room, d) => setConsensus(room, room.consensus + d);

function checkForFork(room) {
  if (room.fork) return;
  const holding = room.cards.filter((c) => c.kind === 'solution' && !c.removed && c.likes >= 3);
  if (holding.length < 2) return;
  room.fork = { a: holding[0].id, b: holding[1].id };
  note(room, 'Two solutions are holding support. The room has split.');
  store.save();
  publish(room.id, 'fork.detected', room.fork);
}

/* ---- Closing ------------------------------------------------------------- */

export function closeSession(room, by = null) {
  room.state = 'closed';
  room.closedAt = new Date().toISOString();
  room.roundEndsAt = null;
  room.record = buildRecord(room);
  store.save();
  store.audit({ roomId: room.id, action: 'room.close', by });
  publish(room.id, 'room.closed', { record: room.record, consensus: Math.round(room.consensus) });
  return room.record;
}

/* The document the room produced. Generated once, server-side, and addressable
   — it is the thing worth linking to from outside. */
export function buildRecord(room) {
  const live = room.cards.filter((c) => !c.removed);
  const acceptance = {};
  for (const r of Object.values(room.ratings)) {
    for (const [cardId, answer] of Object.entries(r.acceptance || {})) {
      acceptance[cardId] = acceptance[cardId] || { yes: 0, reluctantly: 0, no: 0 };
      acceptance[cardId][answer] += 1;
    }
  }
  const solutionText = (id) => (live.find((c) => c.id === id) || {}).text || '';

  return {
    roomId: room.id,
    topic: room.topic,
    closedAt: room.closedAt,
    participants: room.participants.map((p) => ({ name: p.name, stance: p.stance })),
    consensus: Math.round(room.consensus),
    agreed: live.filter((c) => c.bridged).map((c) => c.text),
    couldLiveWith: Object.entries(acceptance)
      .filter(([, tally]) => tally.yes + tally.reluctantly > tally.no)
      .map(([cardId, tally]) => ({
        text: solutionText(cardId), accepted: tally.yes, reluctantly: tally.reluctantly, rejected: tally.no,
      })),
    unresolved: room.fork
      ? [solutionText(room.fork.a), solutionText(room.fork.b)]
      : live.filter((c) => c.ignored).map((c) => c.text),
    claimsThatHeld: live.filter((c) => c.verdict === 1 || c.sourceUrl)
      .map((c) => ({ text: c.text, sourceUrl: c.sourceUrl, verdict: c.verdict })),
    unanswered: live.filter((c) => c.ignored).map((c) => ({ text: c.text, author: c.authorName })),
    closing: 'This record was produced by the people in the room. Unresolved is a finding, not a failure.',
  };
}

/* What survives into the next room on this topic: points that were answered,
   sourced, bridged or backed, and were not left hanging. Everything else is an
   archive, and an archive is not a starting position. */
export function standingPoints(topicKey, limit = 5) {
  const out = [];
  for (const room of Object.values(store.rooms())) {
    if (room.topicKey !== topicKey || room.state !== 'closed') continue;
    for (const c of room.cards) {
      if (c.removed || c.ignored) continue;
      if (!['comment', 'solution'].includes(c.kind)) continue;
      if (!(c.replies > 0 || c.bridged || c.sourceUrl || c.likes > 2)) continue;
      out.push({
        text: c.text, author: c.authorName, avatar: c.avatar, stance: c.stance,
        round: c.round, replies: c.replies, likes: c.likes, bridged: c.bridged,
        sourceUrl: c.sourceUrl, from: room.id,
      });
    }
  }
  return out
    .sort((a, b) => (b.replies * 2 + b.likes + (b.bridged ? 4 : 0))
      - (a.replies * 2 + a.likes + (a.bridged ? 4 : 0)))
    .slice(0, limit);
}

/* ---- Moderation ---------------------------------------------------------- */

export function reportCard(room, participant, cardId, reason) {
  const card = room.cards.find((c) => c.id === cardId && !c.removed);
  if (!card) refuse(404, 'No such card.');
  const why = String(reason || '').slice(0, 200);
  card.reports.push({ by: participant.id, reason: why, at: new Date().toISOString() });
  store.audit({ roomId: room.id, action: 'report', cardId, by: participant.id, reason: why });
  store.save();
  /* Not broadcast. A report is between the reporter and the moderators;
     announcing it turns reporting into a public act against a person. */
  return { reported: true, reports: card.reports.length };
}

/* Removal is reversible and leaves the shape of what was said behind, because
   replies to a card that vanishes entirely become answers to nothing. */
export function removeCard(room, cardId, { by, reason }) {
  const card = room.cards.find((c) => c.id === cardId);
  if (!card) refuse(404, 'No such card.');
  card.removed = true;
  card.removedReason = String(reason || '').slice(0, 200);

  const children = room.cards.filter((c) => c.replyTo === cardId && !c.removed);
  for (const child of children) {
    child.replyTo = null;
    child.orphanedByRemoval = true;
    publish(room.id, 'card.updated', { id: child.id, replyTo: null, orphanedByRemoval: true });
  }
  if (card.bridgedWith) {
    const partner = room.cards.find((c) => c.id === card.bridgedWith);
    if (partner) {
      partner.bridged = false;
      partner.bridgedWith = null;
      publish(room.id, 'card.updated', { id: partner.id, bridged: false });
    }
  }
  /* A record generated before a removal would still quote it. */
  if (room.record) room.record = buildRecord(room);

  store.audit({ roomId: room.id, action: 'remove', cardId, by, reason: card.removedReason });
  store.save();
  publish(room.id, 'card.removed', { id: cardId });
  return { removed: true, orphaned: children.length };
}

export function restoreCard(room, cardId, { by }) {
  const card = room.cards.find((c) => c.id === cardId);
  if (!card) refuse(404, 'No such card.');
  card.removed = false;
  store.audit({ roomId: room.id, action: 'restore', cardId, by });
  store.save();
  publish(room.id, 'card.created', publicCard(card));
  return { restored: true };
}

/* ---- Notes --------------------------------------------------------------- */

export function note(room, text) {
  const entry = { at: new Date().toISOString(), round: room.round, text };
  room.notes.push(entry);
  if (room.notes.length > 200) room.notes.shift();
  store.save();
  publish(room.id, 'nexus.said', entry);
  return entry;
}

export { ROUNDS, ROUND_COUNT, LIMITS, publicCard, publicParticipant, submittedMap };
