# Nexus — the debate room, and the journey it opens from

Two halves of one prototype.

| | |
|---|---|
| `room/` | The debate room: a 3D corridor where the geometry of the space carries the argument, plus the Node backend behind it. |
| `journey/` | The Nexus journey — portal, categories, stories — a Next.js app whose story pages open the room. |

The room is self-contained and runs from a file. The journey is where a reader
meets it: a story with a *Debatte* block links to `/nexus/debate-room`, which
carries the topic in and offers the way back out.

## Run the room on its own

```bash
cd room
python3 -m http.server 8777
open http://127.0.0.1:8777/join.html
```

`grid.html?sim=1` plays a whole session by itself in about two minutes.
`?sim=solo` leaves your seat to you and lists what there is to find.

## Run the room with a backend — real people, one room

```bash
cd room/server
npm install                  # only needed for the AI features
node server.mjs              # serves the API and the room on :8788
open "http://localhost:8788/grid.html?live=new&name=Ada&av=7&stance=agree"
```

Send the resulting `?live=<roomId>` link to someone else and you are both in
the same debate. Cards arrive in each other's tunnels and a threshold moves you
both at once. See `room/server/README.md` for the endpoints, the events, and
what is not production yet.

**The one external service is the Anthropic API** — for Nexus's replies, claim
verification, interest tags, steelman judging and the round-closing narration.
Without `ANTHROPIC_API_KEY` every one of those falls back to a heuristic and the
room says so rather than inventing a verdict.

## Run the joined thing

```bash
cd journey
npm install
npm run dev
open http://localhost:3000/nexus
```

`next.config.ts` redirects `/nexus/debate-room` to the room in
`public/nexus/tunnel/`, passing the story's `topic` and `from` through. That
redirect is the single place the target room is swapped.

The journey's own content comes from `/api/nexus/*`, which needs
`OPENROUTER_API_KEY` in `journey/.env.local`. Without it the app serves its own
simulated content — enough to walk the whole journey.

## Documents

- `room/BACKEND.md` — what the room needs from a backend, and what the client
  still fakes. Written as a handover.
- `room/server/README.md` — the API as built, the decisions taken where the
  requirements left a choice open, and an honest list of what is not production.
- `room/README.md` — how the room works, and why it is built the way it is.

## Ownership

`journey/` is Jimmy's prototype, included here so the two halves build and run
together. Its own history is not carried over.

`room/server/data/` is ignored on purpose: it holds live room state including
participant tokens.
