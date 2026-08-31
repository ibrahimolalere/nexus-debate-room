# Backend requirements — comments, Nexus AI, rounds, moderation

**Built — see `server/`.** This document was the specification; the server in
`server/` implements it. `server/README.md` has the endpoints, the events, the
decisions taken where this doc left a choice open, and what is not production
yet. What follows is still the requirement, so the two can be read against each
other.

Function names refer to `grid.html`; the client runs against the server with
`?live=new` and keeps its simulation without it.

---

## 1. Comments

The unit of everything in the room. One card = one contribution.

### Store

- `id` — stable and global; permalinks point at it (`?session=…&card=…`)
- `roomId`, `authorId`, `round` (0–4), `createdAt`
- `kind` — comment · solution · rating · source · standing
- `text` — **≤ 240 chars**
- `stance` — agree · neutral · disagree
- `replyTo` — card id or null
- `steelman` — the restatement accepted before a reply crossed the divide, ≤ 200
- `sourceUrl` — ≤ 120, nullable
- `verdict` — 0 none · 1 verified · 2 contested · 3 debunked
- `likes`, `replies` — counts; `replies` is denormalised and drives a card's weight
- `bridged`, `ignored`, `tags` — all server-computed, see §2

### Endpoints

- `POST /rooms/:id/cards` — `{ round, kind, text, stance, replyTo?, sourceUrl?, steelman?, clientId }`
- `POST /cards/:id/like`
- `GET /rooms/:id/cards` — full history for a joining or reconnecting client

### Rules

- Reject text over 240 chars. Load-bearing: a bubble's size is derived from its
  text length and the text is inscribed in the sphere — longer text breaks the
  geometry, it does not just overflow.
- 160 cards per room maximum. Beyond it the client silently drops them.
- One card per person per round; likes are currently unbounded.
- `clientId` is an idempotency key. The client renders its own card immediately
  and flies the camera to it, so the echo back must reconcile rather than
  duplicate.
- Never send positions. Where a card sits is computed client-side from stance,
  round and tags.
- Order matters more than latency: a reply arriving before its parent leaves a
  dangling link the client draws a line to. Sequence-number events per room.

### The steelman gate

Answering someone across the divide requires restating their point first. Today
the client accepts a restatement on a heuristic: **≥ 8 words**, and it must
contain at least one word longer than 4 characters taken from the target card
(`buildSteelmanField`, `significantWords`). A reply that has not earned it is
held on the author's own side of the room rather than being refused.

This is a judgement about whether one sentence fairly represents another, which
is a language task, not a word count — it belongs on the server, and probably in
the model (§2). Keep the behaviour on failure: hold the reply, never refuse it.

---

## 2. Nexus AI

### Already specified — build this as-is

- `POST /api/nexus/chat` → `{ message, segmentContext, history[] }` returns
  `{ result }` as plain text
- `history` is capped at the last 6 turns by the client
- `segmentContext` is assembled client-side and already carries: topic, round
  number and name, round prompt, consensus percentage, and the last 6 lines said
  in the room
- The client also sends `topic` and `round` as separate fields
- A 404 or network failure falls back to a canned local reply — currently in
  German while the room is English. Pick one.

### It must answer these

The three prompts the client offers, so they need to work well:

- "Summarise this round"
- "Which argument is strongest?"
- "What's missing from the debate?"

### It must also produce these — all faked today

These are room mechanics, not chat. Each is currently a local heuristic, and
each affects what **everyone** sees, so it has to be computed once on the server
or two browsers show different rooms.

- **Claim verdicts** — currently a random roll (sourced 72/21/7,
  unsourced 42/43/15). Async: the client renders `none` and updates in place.
- **Interest tags** — currently substring matching against a ~50-word list
  (`INTEREST_DICTIONARY`). Drives where a card sits and which cards merge.
- **Bridges** — "two sides made the same point". Currently word overlap between
  opposite-stance cards in the same round (`findViolentAgreement`).
- **Forks** — the room splitting. Currently: any two solutions with ≥ 3 likes.
- **Unanswered points** — at round close, any card with no replies, ≤ 1 like and
  no bridge is marked ignored (`markOrphans`). Nexus then names the authors
  aloud, so the wording is a moderation-sensitive output, not a log line.
- **Steelman judgement** — see §1.
- **The running record** — Nexus narrates the session (`addNote`) and the room's
  closing document is assembled from it.
- **Room composition** — "3 people in this room. 1 disagreed with you at the
  entry poll. Nobody under 30 has spoken yet."

### Requirements

- Determinism where it is shared: the same room must resolve to the same tags,
  bridges and verdicts for every participant. Compute once, broadcast, store.
- Latency: verdicts and tags are async and can take seconds. Chat replies are
  read while the room waits — stream if you can.
- Failure: the room must stay usable with the model down. Today it degrades to a
  canned line; keep an explicit degraded state rather than an error.
- Cost: tags, bridges and verdicts fire on every card. Batch per round or cache
  by text hash.
- Language: one language for the room, the assistant and the fallbacks.
- Safety: Nexus's output is shown as an authority inside a debate. Decide what
  it must refuse — adjudicating contested political facts, characterising
  people rather than arguments, naming who is "losing".

---

## 3. Rounds

### The state machine

- Exactly 5, fixed keys: `position, facts, interests, solutions, consensus`
- Prompts, in order: State your position · Share your evidence · Why does this
  matter to you? · What could work for everyone? · Where do we land?
- Timers: **60s / — / 120s / — / 60s**. Rounds 2 and 4 are untimed.
- Per round, per person: submitted / skipped. Drives the "2 of 3 in" counter.
- `unlockedThrough` — going back is never gated, only going on.

### Server owns

- `round`, `roundEndsAt`, who has submitted, and the transition itself
- `consensus` — currently the mean of the participants' round-5 sliders
- The fork, once detected, and which branch each person walked

### Decisions

- **Are rounds synchronised?** Today each browser owns its own round pointer and
  crosses thresholds alone. Recommend synchronised — thresholds, "2 of 3 in" and
  the closing vote all assume one room moving together.
- **What does a timer expiry do?** Today: writes a note, refreshes the gate, and
  nothing else. It does not force an advance. Decide whether time closes a round.
- **Late joiners and reconnects** — a client needs the full card history plus
  current round state to rebuild the room. Design the replay before the socket.

### Round 5 is different

- No text composer: an agreement slider (0–100) plus an acceptance answer per
  solution — `no` / `reluctantly` / `yes`
- Acceptance is deliberately a different question from agreement and the more
  useful one: a proposal nobody loves and everybody can accept is a result
- Closing the session produces the record document, stored and addressable

### Do not

- Make submission mandatory. Skipping a round is explicitly allowed and the
  record says so.

---

## 4. Moderation

Nothing exists today. This is the largest gap and it is not only a policy
question — three of the room's mechanics are already moderation acts.

### Already moderation, whether or not it is called that

- **Verdict labels.** "Debunked" is attached to a named person's sentence, and
  an unsourced claim visibly sinks below the flight path. Decide who adjudicates:
  automated with a confidence threshold, a human queue, or the room's own
  judgement rather than an authority's.
- **The steelman gate.** Pre-publication civility: a reply across the divide is
  held until it restates the other side. Keep it as a hold, never a refusal.
- **Naming the unanswered.** Nexus says whose points went unanswered, by name.

### Needs building

- Report a card — from the card itself, with a reason
- Remove a card, and decide the cascade: what happens to replies to it, to a
  bridge built on it, to a standing point already carried into another room, and
  to the closing record if it was already generated
- Moderator role and queue, with an audit log of who labelled or removed what
- Appeal path for a verdict or a removal
- Author identity is unverified — anyone can claim any name and any face

### Rate limits and abuse

- One card per person per round is the natural bound
- Likes are unbounded and **move consensus directly**: a solution reaching three
  supporters adds 6 points. Trivially gameable as it stands.
- Forks trigger on two solutions with 3 likes each — also gameable

### Data protection

- The closing record names participants and quotes them
- Standing points carry names and faces into **later rooms on the same topic**
- Decide retention for rooms, records and standing points, and how a deletion
  request propagates to rooms that already inherited a point

---

## Not covered here

Assumed to exist, specified elsewhere: identity and join, room creation, the
entry poll that sets a person's stance before the room opens, the topic
catalogue, and cross-room standing points.

## Running the prototype

```
cd tunnel-scene && python3 -m http.server 8777
open http://127.0.0.1:8777/join.html
```

`grid.html?sim=1` plays a whole session in about two minutes and shows every
state these four subsystems have to support — verdicts, the steelman gate, the
fork, the acceptance vote and the closing record. `?sim=solo` leaves your seat
to you. Needs network access: Three.js loads from unpkg.
