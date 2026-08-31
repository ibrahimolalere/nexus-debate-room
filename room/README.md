# Nexus Journey

A 3D debate room where the geometry of the space carries the argument. Three
self-contained HTML files, no build step, no bundler, no package install — open
any of them directly in a browser.

## The pages

| File | What it is |
|---|---|
| `join.html` | **Join page.** Name and face, asked once. Start here. |
| `grid.html` | **The debate room.** A scanning grid corridor you fly through. |
| `session.html` | **Guided session.** The 5-round structure as a conventional stepped UI. |

`grid.html` links out to `session.html` from the top bar.

There was a second tunnel — a Wave prototype over a particle sea — and the two
swapped via a pill in the top-right corner. It is gone, along with the switch
and the room chooser on the join page: one room, one way in.

## The idea

Depth is the debate's timeline. The tunnel is divided into five zones, one per
round — Positionieren, Fakten, Interessen, Lösungen, Konsens — so scrolling
forward advances the conversation and scrolling back revisits it. The flight is
continuous: rounds are zones you pass through, never doors that block you.

Two more spatial rules do the rest of the work:

- **Lateral position = stance.** Agree anchors left, disagree right, neutral and
  shared solutions near the centre. The two sides face each other across the room
  and visibly close the gap as consensus rises.
- **Proximity = relatedness.** Each theme (fairness, safety, cost, regulation…)
  owns a fixed patch of the room derived from a hash of its name, so arguments
  reaching for the same concept cluster together and hold the same screen
  position round after round.

Bubble size is set by comment length (240 character cap), with the text block
inscribed in the sphere so it can never spill past the rim. New bubbles sample
up to 320 candidate positions and take the least-crowded one, so nothing hides
behind anything else as you fly past.

## Feeling the travel

Depth is the debate's timeline, so the flight has to read as a flight. For a
long time it did not, and the reason was that nothing in the frame moved
relative to anything else. The corridor is a full-screen raymarch, and its grid
was sampled straight off the ray's hit point with no travel term — the ray
struck the same plane at the same place whatever the scroll was doing, and the
only thing that ever moved was a scan band. The walls were painted on.

They stream now. The grid pattern slides along the corridor's depth axis with
scroll, so the walls go past; which UV component carries depth depends on which
plane the ray hit — floor and ceiling are sampled `xz`, the side walls `zy`.
It is driven by scroll and not by the clock, so the walls stop the moment you
do. The lines were lifted from `#2F293A` to `#4A4257` at the same time: optic
flow you cannot see is not flow, and at the old value there was almost nothing
lit enough to watch slide.

Two things that came and went in the course of finding that out, both removed:
a third-person body — an orb carrying the reader's face, flying ahead of the
lens on their own side of the corridor — and a run of marks along the floor to
be passed. The body is what exposed the painted-on walls, by being the second
object in frame that provably never moved.

## The topic hangs in the room

The debate's title used to be centred DOM text drawn over the corridor and
faded out by scroll. It sat exactly on the vanishing point, had no surface of
its own, and shared its typography with nothing else in the room — so it read
as an object floating in the tunnel, which is a fair reading of a thing that
was pretending to be somewhere it was not. The same topic also lives
permanently in the top-left corner, so it was a duplicate as well.

It is a plate now, hung across the mouth of the corridor at a fixed depth, six
units in — real geometry in the same scene as the cards. It does not fade on a
timer or follow the camera: you fly up to it, it grows the way anything you
approach grows, and it passes overhead as you enter the first round. Scroll
back and it is still there, because things that exist in a place stay in that
place.

Two details do most of the separating. It is deliberately **not** a billboard —
every card in this room turns to face you, which is part of what makes them
cards, and this holds its angle while you look around it. And it carries two
hairline rules the width of the plate: standing still, bare text still reads as
text laid over a picture, and what makes a sign an object is that it has edges.
Rules rather than a border, because a bordered rounded box is what every card
here already is.

The only concession to the lens is the last two units, where it stops being
readable and starts being a texture clipping through your face, so it fades out
just before it reaches you.

**The doorway is kept clear.** Round one's first column of cards used to land
about three units in *front* of the sign, so the room's title and its opening
arguments arrived as one pile and you met somebody's position before you had
read what the debate was about. Round one now gives up the front 39% of its
depth to the sign, and takes two columns instead of three across what is left
— three columns squeezed into half a round would sit three units apart, under
the five this corridor was lengthened to get and near the two-and-a-bit where
one card stops reading clearly in front of another. Two columns land 5.0 apart,
which is the pacing the rest of the tunnel has, with 3.4 units of empty
corridor behind the sign. The margin is derived from where the sign hangs
rather than typed in, so moving one moves the other.

## Joining

`join.html` asks for a name (2 characters minimum) and one of 15 faces, then
opens the room. It is asked **once** — not on every room.

Identity travels two ways, deliberately. The URL is the source of truth
(`?name=…&av=…`), which is what carries you into a new room when you pop a
topic at the end of the tunnel and into the other prototype via the corner
switch. `localStorage` is the fallback for a fresh tab, wrapped in try/catch
because a page opened straight off disk can have storage disabled — in that
case the URL alone still does the job. A room with neither redirects to
`join.html?next=<itself>`, so you land back where you were heading.

The faces come from a licensed flat-illustration set, sliced out of the source
sheet into 15 discs and inlined as base64 data URIs so the prototypes stay
single-file with no external assets to lose. Each tile is masked to its disc
while keeping hair that overhangs it, then quantised to 48 colours — the art is
flat, so nothing visible is lost and the whole set costs about 120 KB. Each
avatar's dominant clothing colour is sampled at build time for the places that
need one colour rather than a picture.

Your face and name then follow you through the room: on the identity chip in
the panel, beside every line you post in chat, and — in the closing round —
as the orb itself, with your agreement percentage floating above it.

## Two ways in without a second person

The room is built for three people and there is no backend, so both of these
put the other two in the room for you. They differ in whose hands are on the
composer.

### `grid.html?sim=solo` — you play your seat

You join through `join.html` as yourself and the room runs around you. Nova and
Jamal speak on their own; nothing types, posts or crosses a threshold for you,
and the session ends when you close it.

Three things it adds to a plain session:

- **An arrival.** The three of you come in one at a time, so the room starts as
  a room with people in it rather than a prompt over an empty corridor.
- **A held voice.** Both participants used to speak within seven seconds of
  every prompt whatever you did, which talks over you and then leaves you in
  silence. One speaks before you to open the round; the second waits until you
  have had your turn, or about twenty-six seconds, whichever comes first.
- **A list of what there is to find.** Most of this room is invisible until
  something tells you it is there — a card only offers a reply once you open
  it, the reply only asks for a restatement when it crosses the divide, a claim
  without a source sinks, two sides making the same point grow a bridge. The
  panel lists fourteen of these and ticks each one off as you find it, reading
  state the room already keeps. Nothing is enforced and skipping the lot is a
  valid way through; if you stall with the round open, it names one you have
  not tried.

### `grid.html?sim=1` — it plays itself

The same room, entry to finale, in about two minutes: three people arrive,
speak in all five rounds, cross every threshold and close the session. The
third seat is Mara L., cast so the room holds three named people rather than
two and an audience; a `?name=…&av=…` in the URL still overrides her.

The panel holds pause, skip a round, playback speed and take over. Reaching for
the wheel pauses it too and hands the room back — from that point it behaves
exactly like a session you had driven yourself.

### Both

They drive the room through the room's own controls rather than writing state
directly, so what runs is the room working and anything that breaks under them
is broken for a person too. Two bugs surfaced this way and are fixed:
`passGate()` landed the reader exactly on a round seam, where
`floor(0.6 / 0.2)` is 2 rather than 3 and the room would keep showing the round
you had just left; and the closing button reads whichever round it is pressed
in, so pressing it while a freshly posted rating card was still pulling the
camera backwards advanced the session instead of ending it.

Both hold while the tab is in the background, because the room does: its camera
is the page scroll, and a backgrounded tab stops delivering scroll frames.

## One panel

The room used to have two. The panel on the left held the round, the live
transcript, the composer and the button forward; the Nexus assistant held its
own transcript, its own text field, and its own button for crossing a
threshold. That is two of everything a reader needs exactly one of — and
nothing on either field said which one a sentence belonged in.

They are one surface now:

- **One transcript.** Nexus speaks into the room's own feed, in the round it
  spoke in, marked by its colour and a rule down the margin rather than by
  living somewhere else on the screen. Questions put to it appear there too,
  so the record reads in order.
- **One field.** A switch beside the composer says who is listening: the room,
  or Nexus. Aimed at Nexus it offers the suggestions that used to be chips
  inside the dialog, because a blank field pointed at an AI is a hard thing to
  start.
- **One way on.** The threshold used to raise a second button — *Enter
  Evidence* beside the panel's *Next · Evidence*, the same act twice, under a
  comment in this file claiming "one way to move on, not two". Now Nexus
  announces the hand-off in the transcript and the panel's own button crosses,
  wearing the round's accent while a threshold is holding you.

The orb keeps its corner. It is Nexus's face, not a door to a second panel:
pressing it opens the room's panel with the composer already aimed at Nexus.

A threshold also introduces itself **once**. Scrolling back over one and
forward again re-opened the gate and appended the hand-off each time, which is
how the panel could end up holding three identical notices.

## Posting does not travel backwards

Posting brings the camera far enough back to see the card you just made. The
floor on that used to be `roundStartScroll(b.round) - 0.04` — explicitly
*before* the round begins. A card in a round's first column sits about eight
units past that round's seam, and backing off eight units to look at it put the
camera over the seam, so posting the first card of a round reported you in the
round you had just left. The closing round had it worst: rating the room parked
the camera back in Solutions, and the last button reads whichever round it is
pressed in, so it advanced the session instead of ending it.

Both ends of that move are now held a hair inside the card's own round — a hair
for the same reason `passGate` lands a hair inside one, since
`scrollToRoundIndex` divides and `floor(0.6 / 0.2)` is 2.

## Getting to the conversation

The transcript, the composer and the way forward all live in one panel, and that
panel closes. It used to sit on the left and reopen from a 40-pixel tab on the
edge of the screen reading CHAT — a fine place for something you already know is
there, and a bad one for everything else. People did not find it.

The orb in the bottom-right corner opens it now, and it is the only thing that
does; the panel's own chevron closes it. The orb is the one element in this room
that is always visible, always in the same place, and already understood to be
the thing that talks.

**The panel opens where you pressed.** It rises from the orb on the right and
folds back down into it, rather than appearing on the far side of the screen —
a click in one corner that produces a panel in the opposite one makes the reader
hunt for what their own action did, and it put the conversation as far as it
could get from the thing announcing it. It stops short of the orb at the bottom,
so the orb stays pressable while the panel is open. The simulation's own panel
moved to the left to make room; two panels on the same edge is one too many.

It carries the two signals a closed conversation needs:

- **A count.** How many lines have been said since you last had it open. A dot
  says something happened; a number says whether it is worth stopping for.
- **The last line, floated above the orb** for a few seconds — who said it, in
  their own colour, and the first ninety characters. That is the difference
  between a notification and an interruption: you can tell whether it was
  addressed to you without opening anything. Clicking it opens the panel.

Pressing the orb used to open the panel *and* aim the composer at Nexus. That
was the wrong default once Nexus moved into the room's own transcript — the
control you press to read what people are saying should not put you in a mode
for talking to the AI. The ● NEXUS switch beside the composer is what does
that.

## Interaction

- **Scroll** — travel through the rounds
- **Click a bubble** — pulls it to the camera and blurs everything behind it
- **Side panel** — round prompt, who has responded, the composer; collapses to a
  handle on the left edge
- **Notes panel** — Nexus's running record, top right

Stance is not asked for in the room; it comes from the entry poll and is shown
as a read-only chip.

## The topics at the end could not be read

The three bubbles waiting at the end of the tunnel carried their titles in
black on black, so they looked like empty rings. The cause was fog: the scene
runs `Fog(black, 0, 15)`, and the chamber sits about seventeen units from the
camera — past the far plane, where anything the fog touches is fogged out
entirely. The shells survived because they are raw `ShaderMaterial` and never
asked the fog anything; their labels are `SpriteMaterial`, which asks by
default. A glyph showed only where it happened to cross the bright rim of its
own bubble, which reads as text that is not there rather than text that is
unlit. The labels now set `fog: false`, for the same reason the bubble ignores
it: a label belongs to the object it is written on.

Wrapping also breaks at a hyphen the word already has before breaking inside
one — `age-restricted?` cut by character gave `age-restricte / d?`, which reads
as a typo rather than a wrap.

## Credits

Ported shaders, adapted from React components into this Three.js scene rather
than embedded (no React, no `ogl`, no `postprocessing`, no `face-api.js`):

- **Orb** (React Bits) — the comment bubbles. Its disc-space `uv` is fed from the
  view-space normal so the 2D effect maps onto real 3D spheres.
- **GridScan** (React Bits) — the corridor in `grid.html`. Rendered to an
  offscreen target and composited beneath the room.

Built on Three.js r0.143.0, loaded from unpkg via an ES-module importmap.

## Note

Nexus, the participants and their contributions are simulated client-side —
there is no backend, no model calls and no persistence. Reloading resets the room.
