/* Nexus — everything in the room that needs a language model.

   Five jobs, and only the first is a chatbot:

     chat            answering the reader in the transcript
     verifyClaim     verified / contested / debunked, with a reason
     tagInterests    what a contribution is reaching for
     judgeSteelman   has this reply fairly restated the other side?
     narrate         the line Nexus says when a round closes

   THE ONLY EXTERNAL DEPENDENCY IN THIS SERVER IS HERE. Everything else runs
   offline. Set ANTHROPIC_API_KEY and install the SDK to turn these on; without
   it each falls back to the heuristic the prototype already used, so the room
   still works and says plainly that verification is unavailable rather than
   inventing a verdict. The prototype's random verdict roll is not reproduced:
   a made-up "debunked" on a real person's sentence is worse than no label.

   Model: claude-opus-5, adaptive thinking on by default. Claim verification
   uses the server-side web search tool, because a verdict from a model's
   memory is an opinion, not a check. */

import { INTEREST_DICTIONARY, BRIDGE_STOP, STEELMAN_MIN_WORDS } from './lexicon.mjs';

const MODEL = process.env.NEXUS_MODEL || 'claude-opus-5';

let client = null;
let initialised = false;

async function getClient() {
  if (initialised) return client;
  initialised = true;
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn('[nexus] ANTHROPIC_API_KEY not set — running on heuristics.');
    return null;
  }
  try {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    client = new Anthropic();
    console.log(`[nexus] live on ${MODEL}`);
  } catch {
    console.warn('[nexus] @anthropic-ai/sdk not installed — run npm install.');
    client = null;
  }
  return client;
}

export async function available() { return !!(await getClient()); }

const textOf = (msg) => msg.content
  .filter((b) => b.type === 'text').map((b) => b.text).join('').trim();

/* Structured answers come back through a strict tool rather than by asking for
   JSON in prose, so the shape is guaranteed and there is nothing to parse out
   of a sentence. */
async function callTool({ system, prompt, tool, tools = [], maxTokens = 2000 }) {
  const c = await getClient();
  if (!c) return null;
  const res = await c.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: prompt }],
    tools: [...tools, { ...tool, strict: true }],
  });
  const use = res.content.find((b) => b.type === 'tool_use' && b.name === tool.name);
  return use ? use.input : null;
}

/* ---- 1. Chat -------------------------------------------------------------
   Answers the reader inside the room's own transcript. It is following a live
   debate, so it is told to describe the room rather than take a side in it. */

export async function chat({ message, segmentContext, history = [] }) {
  const c = await getClient();
  if (!c) return localReply(message, segmentContext);

  const res = await c.messages.create({
    model: MODEL,
    max_tokens: 1000,
    system:
      'You are Nexus, the assistant inside a structured debate room. You are '
      + 'following one debate as it happens and answering the people in it.\n\n'
      + 'Be brief — two or three sentences, no lists, no headings. This is '
      + 'spoken into a live transcript beside people\'s own contributions.\n\n'
      + 'Describe the room; do not join it. You may summarise what has been '
      + 'said, name which argument is best supported and why, and point out '
      + 'what nobody has raised. Do not say who is winning, do not characterise '
      + 'people rather than their arguments, and do not settle a contested '
      + 'question of value on the room\'s behalf. If asked to, say that is the '
      + 'room\'s to decide and offer what would help them decide it.',
    messages: [
      ...history.slice(-6).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || ''),
      })),
      { role: 'user', content: `${segmentContext || ''}\n\nQuestion: ${message}` },
    ],
  });
  return textOf(res) || localReply(message, segmentContext);
}

function localReply(message, ctx) {
  return 'I am running without a model right now, so I can describe the room '
    + 'but not reason about it. ' + (ctx ? String(ctx).split('\n')[0] : '');
}

/* ---- 2. Claim verification ----------------------------------------------
   Attaching "debunked" to a named person's sentence is a moderation act, so
   this one is deliberately conservative: it may return `contested` or
   `unverifiable`, and it is told that "I could not check this" is a better
   answer than a guess. */

const VERDICT = { none: 0, verified: 1, contested: 2, debunked: 3 };

export async function verifyClaim({ text, sourceUrl, topic }) {
  const c = await getClient();
  if (!c) {
    return { verdict: VERDICT.none, reason: 'Verification is unavailable — no fact-checking service is configured.', checked: false };
  }

  const input = await callTool({
    system:
      'You verify factual claims made in a public debate. Search before you '
      + 'answer. Judge only the factual content, never the person and never '
      + 'the politics of the position.\n\n'
      + 'verified: supported by what you found. contested: credible sources '
      + 'disagree, or it is true only under conditions the claim omits. '
      + 'debunked: what you found contradicts it — use this only when the '
      + 'evidence is clear. unverifiable: a prediction, a value judgement, or '
      + 'something you could not check.\n\n'
      + 'Prefer unverifiable to a guess. Most claims in a debate are partly '
      + 'true and belong in contested.',
    prompt: `Debate topic: ${topic}\n\nClaim: "${text}"`
      + (sourceUrl ? `\n\nThe author offered this source: ${sourceUrl}` : '\n\nThe author offered no source.'),
    tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 4 }],
    maxTokens: 4000,
    tool: {
      name: 'record_verdict',
      description: 'Record the verdict on this claim.',
      input_schema: {
        type: 'object',
        properties: {
          verdict: { type: 'string', enum: ['verified', 'contested', 'debunked', 'unverifiable'] },
          reason: { type: 'string', description: 'One sentence, plain language, addressed to the room.' },
          confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        },
        required: ['verdict', 'reason', 'confidence'],
        additionalProperties: false,
      },
    },
  });

  if (!input) return { verdict: VERDICT.none, reason: 'Could not be checked.', checked: false };

  /* A low-confidence debunk is downgraded rather than published. The room
     shows this label next to somebody's name. */
  let verdict = VERDICT[input.verdict] ?? VERDICT.none;
  if (input.verdict === 'unverifiable') verdict = VERDICT.none;
  if (verdict === VERDICT.debunked && input.confidence === 'low') verdict = VERDICT.contested;

  return { verdict, reason: input.reason, confidence: input.confidence, checked: true };
}

/* ---- 3. Interest tags ----------------------------------------------------
   These decide where a card sits and which cards merge, so every client must
   get the same answer — which is the whole reason they are computed here and
   not in the browser. */

export async function tagInterests(text) {
  const c = await getClient();
  if (!c) return heuristicTags(text);

  const input = await callTool({
    system: 'You label what a contribution to a debate is reaching for — the '
      + 'value underneath the argument, not its topic. Use one or two labels, '
      + 'lowercase, from this fixed set only: fairness, safety, freedom, trust, '
      + 'cost, speed, care, community, future, innovation, wellbeing, '
      + 'regulation, evidence. Return an empty list if none fit.',
    prompt: text,
    maxTokens: 500,
    tool: {
      name: 'record_tags',
      description: 'Record the interests this contribution reaches for.',
      input_schema: {
        type: 'object',
        properties: { tags: { type: 'array', items: { type: 'string' } } },
        required: ['tags'],
        additionalProperties: false,
      },
    },
  });
  const allowed = new Set(INTEREST_DICTIONARY.map(([, tag]) => tag));
  const tags = (input?.tags || []).filter((t) => allowed.has(t)).slice(0, 2);
  return tags.length ? tags : heuristicTags(text);
}

function heuristicTags(text) {
  const t = ' ' + text.toLowerCase() + ' ';
  const out = [];
  for (const [needle, tag] of INTEREST_DICTIONARY) {
    if (t.includes(needle) && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, 2);
}

/* ---- 4. The steelman gate ------------------------------------------------
   Answering across the divide costs a restatement first. Whether one sentence
   fairly represents another is a language judgement; the prototype approximated
   it with a word count and an overlap test, which passes "you said cost cost
   cost" and fails an accurate paraphrase that happens to share no vocabulary. */

export async function judgeSteelman({ restatement, target }) {
  const c = await getClient();
  if (!c) return heuristicSteelman(restatement, target);

  const input = await callTool({
    system: 'Someone must restate an opponent\'s argument fairly before they '
      + 'are allowed to answer it. Accept a restatement that an opponent would '
      + 'recognise as their point put at its strongest — a paraphrase in the '
      + 'reader\'s own words is exactly right, and shared vocabulary is not '
      + 'required. Reject a caricature, a dismissal, a restatement of their own '
      + 'view instead, or something too vague to be about this argument. Be '
      + 'generous: the purpose is to make people read each other, not to set '
      + 'an exam.',
    prompt: `Their argument: "${target}"\n\nThe restatement offered: "${restatement}"`,
    maxTokens: 700,
    tool: {
      name: 'record_judgement',
      description: 'Judge whether the restatement is fair.',
      input_schema: {
        type: 'object',
        properties: {
          accepted: { type: 'boolean' },
          reason: { type: 'string', description: 'One short sentence to the writer. If rejected, say what is missing.' },
        },
        required: ['accepted', 'reason'],
        additionalProperties: false,
      },
    },
  });
  if (!input) return heuristicSteelman(restatement, target);
  return { accepted: !!input.accepted, reason: input.reason };
}

function significantWords(text) {
  return new Set(String(text).toLowerCase().replace(/[^a-zäöüß\s]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 4 && !BRIDGE_STOP.has(w)));
}

function heuristicSteelman(restatement, target) {
  const words = String(restatement).trim().split(/\s+/).filter(Boolean).length;
  if (words < STEELMAN_MIN_WORDS) {
    return { accepted: false, reason: `A little more — ${STEELMAN_MIN_WORDS - words} more words.` };
  }
  const theirs = significantWords(target);
  const echoes = [...theirs].some((w) => restatement.toLowerCase().includes(w));
  return echoes
    ? { accepted: true, reason: 'Accepted — your reply can cross the divide.' }
    : { accepted: false, reason: 'Closer — use something they actually said.' };
}

/* Bridges stay deterministic on purpose: two people making the same point is a
   claim the room makes visibly, and it should not change between runs or cost
   a model call per card. The model is a better judge of paraphrase, so this is
   the obvious next thing to move — see README. */
export function findBridge(fresh, cards) {
  const opposite = fresh.stance === 'agree' ? 'disagree'
    : fresh.stance === 'disagree' ? 'agree' : null;
  if (!opposite) return null;
  const mine = significantWords(fresh.text);
  if (mine.size < 3) return null;

  let best = null, bestScore = 0;
  for (const other of cards) {
    if (other.id === fresh.id || other.removed) continue;
    if (other.stance !== opposite || other.round !== fresh.round) continue;
    const theirs = significantWords(other.text);
    if (theirs.size < 3) continue;
    let shared = 0;
    mine.forEach((w) => { if (theirs.has(w)) shared++; });
    const score = shared / Math.max(3, Math.min(mine.size, theirs.size));
    if (score > bestScore) { bestScore = score; best = other; }
  }
  return bestScore >= 0.34 ? best : null;
}

/* ---- 5. Narration --------------------------------------------------------
   What Nexus says when a round closes. It names who went unanswered, so the
   wording is moderation-sensitive: it reports, it does not blame. */

export async function narrateRoundClose({ round, roundName, cards, orphanAuthors }) {
  const c = await getClient();
  const counts = `${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`;
  if (!c) {
    return `${roundName} — done · ${counts}.`
      + (orphanAuthors.length ? ` ${orphanAuthors.length} point${orphanAuthors.length === 1 ? '' : 's'} went unanswered.` : '');
  }
  const res = await c.messages.create({
    model: MODEL,
    max_tokens: 400,
    system: 'You close a round of a structured debate in one or two sentences '
      + 'for the room\'s transcript. Report what the round produced. If points '
      + 'went unanswered, say so plainly and name whose — as a fact about the '
      + 'room\'s attention, never as a criticism of the people who did not '
      + 'reply. No praise, no encouragement, no exclamation marks.',
    messages: [{
      role: 'user',
      content: `Round: ${roundName}\nContributions:\n`
        + cards.map((b) => `- ${b.authorName}: ${b.text}`).join('\n')
        + (orphanAuthors.length ? `\n\nUnanswered, from: ${orphanAuthors.join(', ')}` : '\n\nEverything was engaged with.'),
    }],
  });
  return textOf(res) || `${roundName} — done · ${counts}.`;
}

export { VERDICT };
