# Debate room server

Comments, Nexus AI, rounds and moderation, for real people in a real room.

```bash
cd server
npm install            # optional — only needed for the AI features
node server.mjs
```

Then open **http://localhost:8788/join.html**, and from the room's link add
`&live=new`:

```
http://localhost:8788/grid.html?live=new&name=Ada&av=7
```

That creates a room and puts the URL's `?live=<roomId>` in the address bar.
Send that link to someone else and you are both in the same debate — their
cards arrive in your tunnel, and a threshold moves you both at once.

Without `?live=` nothing changes: the prototype runs exactly as before, on its
simulation. The server also serves the static files, so there is one process
and no CORS to configure.

---

## What needs an external API

**One service: the Anthropic API.** Nothing else in this server calls out.

| Feature | Needs Claude? | Without a key |
|---|---|---|
| Rooms, joining, presence | no | — |
| Comments, replies, likes | no | — |
| Rounds, timers, thresholds | no | — |
| Consensus, forks, the record | no | — |
| Moderation, reports, audit | no | — |
| Bridges (two sides, one point) | no | word-overlap, as the prototype did |
| **Nexus chat** | **yes** | a line saying it is offline |
| **Claim verification** | **yes** | no verdict, and the room says verification is unavailable |
| **Interest tags** | **yes** | falls back to the ~50-word dictionary |
| **Steelman judging** | **yes** | falls back to ≥8 words + a shared word |
| **Round-closing narration** | **yes** | a plain count |

Set it up:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npm install
node server.mjs        # logs: [nexus] live on claude-opus-5
```

`GET /api/health` reports which mode you are in.

Claim verification uses Claude's **server-side web search tool** — no second
API key, no search provider to sign up for; it is billed as part of the same
request. A verdict from a model's memory is an opinion, not a check.

The prototype's random verdict roll is deliberately **not** reproduced. With no
key, claims are labelled `none` and the room says verification is unavailable.
A made-up "debunked" on a real person's sentence is worse than no label.

---

## Endpoints

Participant calls take `Authorization: Bearer <token>` from the join response.

| | |
|---|---|
| `POST /api/rooms` | `{ topic }` → room |
| `GET /api/rooms` | list |
| `GET /api/rooms/:id` | full snapshot: room, participants, cards, ratings, notes |
| `POST /api/rooms/:id/join` | `{ name, avatar, stance }` → participant + **token** + snapshot |
| `GET /api/rooms/:id/stream` | SSE — `?token=` for presence, `Last-Event-ID` to replay |
| `POST /api/rooms/:id/cards` | `{ round, kind, text, sourceUrl?, replyTo?, steelman?, clientId }` |
| `POST /api/rooms/:id/cards/:cardId/like` | one per person |
| `POST /api/rooms/:id/cards/:cardId/report` | `{ reason }` |
| `POST /api/rooms/:id/skip` | skip this round |
| `POST /api/rooms/:id/advance` | cross the threshold — refused while the room is still waiting |
| `POST /api/rooms/:id/rating` | `{ agreement, acceptance, branch? }` |
| `POST /api/rooms/:id/close` | → the record |
| `GET /api/rooms/:id/record` | the document the room produced |
| `POST /api/rooms/:id/typing` | `{ typing }` |
| `GET /api/topics` · `GET /api/topics/:key/standing` | next topics, and points carried in |
| `POST /api/nexus/chat` | `{ message, segmentContext, history }` → `{ result }` |
| `GET /api/health` | |

Moderator only — `Authorization: Bearer $MODERATOR_KEY`:

| | |
|---|---|
| `DELETE /api/rooms/:id/cards/:cardId` | remove, with cascade |
| `POST /api/rooms/:id/cards/:cardId/restore` | put it back |
| `GET /api/rooms/:id/reports` | the queue |
| `GET /api/rooms/:id/audit` | every moderation act, including the automatic ones |

## Events (SSE)

`participant.joined` · `participant.left` · `participant.typing` ·
`card.created` · `card.updated` · `card.removed` · `round.changed` ·
`round.ready` · `round.progress` · `consensus.changed` · `fork.detected` ·
`rating.recorded` · `nexus.said` · `room.closed`

Every event carries a per-room sequence number. A client that drops reconnects
with `Last-Event-ID` and gets only what it missed. A reply that arrived before
its parent would leave the room drawing a line to nothing, so order is kept
rather than assumed.

---

## Decisions this makes

The requirements doc left three open. Here is what was built, and how to change
your mind.

- **Rounds are synchronised.** The room is in one round; `advance` is refused
  until everyone present has spoken or the timer expires, and the transition is
  broadcast to everybody at once. For per-reader pacing instead, drop the
  `everyoneIn` check in `room.advance` and stop broadcasting `round.changed`.
- **Claims are verified by a model with web search**, conservatively: a
  low-confidence "debunked" is downgraded to "contested" before it is published,
  and anything unfalsifiable comes back unlabelled. Every verdict lands in the
  audit log with its reason and confidence. Swap `ai.verifyClaim` for a human
  queue if you would rather a person decided.
- **Derived state is computed once, on the server** — tags, bridges, forks,
  unanswered points, consensus — then broadcast. Two browsers computing these
  independently is two different rooms.

## Limits enforced

240-char cards, 120-char sources, 200-char steelman, 160 cards per room, one
contribution per person per round, one like per person per card, 6 cards and 24
requests per person per minute. The 240 is not cosmetic: a bubble's size is
derived from its text length and the text is inscribed in the sphere.

Skipping a round is allowed. The gate holds a reply that has not earned its
steelman on the author's own side; it never refuses it.

## What is not production

- **Storage** is a JSON file rewritten on every change (`store.mjs`). Swap for
  Postgres; everything else goes through the accessors there.
- **Auth** is a bearer token handed out at join. Anyone can claim any name —
  the entry poll is where identity should be established.
- **The moderator key** is a single shared secret in an env var.
- **One process, in memory.** The SSE hub and rate limiter are per-process, so
  more than one instance needs a shared bus and store.
