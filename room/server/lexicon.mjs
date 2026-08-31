/* Word lists and round definitions, lifted verbatim from grid.html.

   They live here because the server now owns the decisions they drive — tags
   place a card and merge it with its relatives, the stop list decides what
   counts as two people making the same point, and the rounds are the state
   machine. The client keeps its copies for rendering; these are the ones that
   are authoritative. If you change a tag here, change it there. */

export const INTEREST_DICTIONARY = [
  ['fair', 'fairness'], ['equal', 'fairness'], ['justice', 'fairness'], ['deserve', 'fairness'], ['right', 'fairness'],
  ['safe', 'safety'], ['risk', 'safety'], ['harm', 'safety'], ['hurt', 'safety'], ['danger', 'safety'],
  ['freedom', 'freedom'], ['choice', 'freedom'], ['control', 'freedom'], ['liberty', 'freedom'],
  ['trust', 'trust'], ['honest', 'trust'], ['transparen', 'trust'],
  ['cost', 'cost'], ['money', 'cost'], ['afford', 'cost'], ['expensive', 'cost'],
  ['fast', 'speed'], ['quick', 'speed'], ['urgent', 'speed'], ['delay', 'speed'], ['wait', 'speed'],
  ['slow', 'care'], ['careful', 'care'], ['right', 'care'],
  ['communit', 'community'], ['famil', 'community'], ['people', 'community'],
  ['future', 'future'], ['kids', 'future'], ['generation', 'future'],
  ['innovat', 'innovation'], ['progress', 'innovation'], ['technolog', 'innovation'], ['tech ', 'innovation'],
  ['health', 'wellbeing'], ['wellbeing', 'wellbeing'], ['mental', 'wellbeing'],
  ['regulat', 'regulation'], ['rule', 'regulation'], ['law', 'regulation'], ['govern', 'regulation'],
  ['oversight', 'regulation'], ['guardrail', 'regulation'], ['polic', 'regulation'],
  ['bias', 'fairness'], ['inequal', 'fairness'],
  ['public', 'community'], ['vote', 'community'], ['society', 'community'],
  ['evidence', 'evidence'], ['stud', 'evidence'], ['data', 'evidence'], ['research', 'evidence'],
  ['proof', 'evidence'], ['source', 'evidence'],
];

export const BRIDGE_STOP = new Set(['that','this','with','from','have','they','their','there','which',
  'about','would','could','should','because','people','really','being','other','more','than',
  'what','when','some','just','like','make','made','also','into','over','only','even','much']);

export const STEELMAN_MIN_WORDS = 8;

/* The five rounds. `timer` is seconds; 0 means the round is untimed. */
export const ROUNDS = [
  { key: 'position',  name: 'Positions', prompt: 'State your position.',                          hint: 'Opposing views anchor to opposite walls.', accent: '#ff9db8', radius: 2.05, timer: 60,  energy: 'structured' },
  { key: 'facts',     name: 'Evidence',        prompt: 'Share your evidence. What supports your view?',  hint: 'Nexus verifies each claim as it lands.',   accent: '#ffd166', radius: 1.75, timer: 0,   energy: 'structured' },
  { key: 'interests', name: 'Interests',    prompt: 'Why does this matter to you?',                   hint: 'Shared interests drift together and merge.', accent: '#8fe6a8', radius: 1.35, timer: 120, energy: 'reflective' },
  { key: 'solutions', name: 'Solutions',      prompt: 'What could work for everyone?',                  hint: 'Solutions form at the tunnel’s centre.',   accent: '#5ecfd6', radius: 0.90, timer: 0,   energy: 'collaborative' },
  { key: 'consensus', name: 'Consensus',       prompt: 'Where do we land?',                              hint: 'Everything converges on the centreline.',  accent: '#8ce0b0', radius: 0.50, timer: 60,  energy: 'optimistic' },
];

export const ROUND_COUNT = ROUNDS.length;

/* Caps the client's geometry depends on — see BACKEND.md §1. */
export const LIMITS = {
  text: 240,
  sourceUrl: 120,
  steelman: 200,
  cardsPerRoom: 160,
  avatars: 15,
};

export const STANCES = ['agree', 'neutral', 'disagree'];
export const KINDS = ['comment', 'solution', 'rating', 'source', 'standing'];
