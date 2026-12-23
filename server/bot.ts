import { cleanText, clueGivesAwayWord, hintFor } from '../shared/words.ts';

export interface BotClueCtx {
  botName: string;
  role: 'crew' | 'imposter';
  word: string | null;
  category: string;
  cluesSoFar: { name: string; text: string }[];
}

export interface BotChatCtx {
  botName: string;
  role: 'crew' | 'imposter';
  word: string | null;
  category: string;
  clues: { name: string; text: string }[];
  recentChat: { name: string; text: string }[];
}

export interface BotVoteCtx {
  botId: string;
  botName: string;
  role: 'crew' | 'imposter';
  imposterIds: Set<string>;
  word: string | null;
  category: string;
  candidates: { id: string; name: string; clues: string[] }[];
}

const BOT_NAMES = [
  'Mochi', 'Waffles', 'Pickle', 'Noodle', 'Bubbles', 'Sprinkle',
  'Peanut', 'Kiwi', 'Biscuit', 'Taco', 'Pebble', 'Ziggy',
  'Sunny', 'Coco', 'Bean', 'Pip',
];

export function pickBotName(taken: Set<string>): string {
  const free = BOT_NAMES.filter((n) => !taken.has(n.toLowerCase()));
  if (free.length) return free[Math.floor(Math.random() * free.length)];
  let i = 1;
  while (taken.has(`player ${i}`)) i++;
  return `Player ${i}`;
}

const CATEGORY_BLUFFS: Record<string, string[]> = {
  Food: ['tasty', 'warm', 'plate', 'dinner', 'snack', 'fresh', 'crispy', 'yummy'],
  Fruits: ['sweet', 'juicy', 'fresh', 'ripe', 'summer', 'smoothie', 'market', 'seed'],
  Drinks: ['cold', 'cup', 'sip', 'refreshing', 'ice', 'glass', 'morning', 'cafe'],
  Animals: ['wild', 'zoo', 'fast', 'furry', 'nature', 'cute', 'habitat', 'tail'],
  Pets: ['cute', 'home', 'fluffy', 'friendly', 'playful', 'collar', 'treat', 'nap'],
  Places: ['crowded', 'visit', 'trip', 'loud', 'map', 'weekend', 'building', 'ticket'],
  Countries: ['travel', 'flag', 'flight', 'culture', 'famous', 'map', 'vacation', 'food'],
  Landmarks: ['tourist', 'photo', 'famous', 'huge', 'visit', 'history', 'trip', 'view'],
  Things: ['useful', 'everyday', 'handy', 'pocket', 'table', 'store', 'cheap', 'gift'],
  Tech: ['screen', 'charge', 'modern', 'smart', 'app', 'button', 'wifi', 'update'],
  Clothes: ['wear', 'comfy', 'style', 'closet', 'outfit', 'fabric', 'winter', 'fit'],
  Activities: ['fun', 'weekend', 'hobby', 'outside', 'friends', 'energy', 'practice', 'time'],
  Sports: ['team', 'match', 'win', 'score', 'sweat', 'coach', 'field', 'training'],
  Jobs: ['work', 'uniform', 'busy', 'shift', 'skill', 'office', 'help', 'career'],
  Nature: ['outside', 'earth', 'scenic', 'wild', 'sky', 'calm', 'huge', 'weather'],
  'Party Time': ['celebrate', 'fun', 'music', 'friends', 'night', 'loud', 'cake', 'dance'],
  Vehicles: ['ride', 'wheels', 'fast', 'travel', 'road', 'engine', 'trip', 'drive'],
  'At Home': ['cozy', 'room', 'daily', 'inside', 'house', 'chore', 'family', 'corner'],
  School: ['class', 'study', 'desk', 'bell', 'teacher', 'grade', 'morning', 'bag'],
  Body: ['human', 'move', 'sense', 'health', 'inside', 'doctor', 'skin', 'part'],
  Music: ['sound', 'rhythm', 'loud', 'band', 'stage', 'listen', 'tune', 'beat'],
  Fantasy: ['magic', 'story', 'myth', 'movie', 'power', 'dream', 'legend', 'book'],
  Feelings: ['mood', 'heart', 'mind', 'strong', 'moment', 'face', 'inside', 'vibe'],
  Weather: ['sky', 'outside', 'forecast', 'cloud', 'season', 'wind', 'air', 'storm'],
  Space: ['night', 'far', 'universe', 'dark', 'science', 'sky', 'huge', 'star'],
};
const GENERIC_BLUFFS = ['classic', 'vibe', 'popular', 'normal', 'easy', 'random', 'everyday', 'solid'];

async function callGemini(prompt: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.9, maxOutputTokens: 60 },
        }),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? null;
  } catch {
    return null;
  }
}

function formatClue(raw: string, secretWord: string | null): string | null {
  const one = cleanText(raw, 24).split(/\s+/)[0]?.replace(/^["'`.,!?]+|["'`.,!?]+$/g, '');
  if (!one || one.length < 2) return null;
  if (secretWord && clueGivesAwayWord(one, secretWord)) return null;
  return Math.random() < 0.8 ? one.toLowerCase() : one;
}

/** Generates a human-like 1-word clue for a bot. */
export async function generateBotClue(ctx: BotClueCtx): Promise<string> {
  const used = new Set(ctx.cluesSoFar.map((c) => c.text.toLowerCase()));
  const history = ctx.cluesSoFar.map((c) => `${c.name}: "${c.text}"`).join(', ') || 'none yet';

  const prompt = ctx.role === 'crew'
    ? `You are playing a social deduction word game as "${ctx.botName}". The secret word is "${ctx.word}" (category: ${ctx.category}). Clues said so far: ${history}. Reply with ONLY ONE casual lowercase word (no spaces, no punctuation, do not say "${ctx.word}" or repeat earlier clues) that hints at the word without making it too obvious to the imposter.`
    : `You are the IMPOSTER in a social deduction word game as "${ctx.botName}". You do NOT know the secret word — you only know the category is "${ctx.category}". Clues said so far: ${history}. Blend in! Reply with ONLY ONE casual lowercase word (no spaces, no punctuation, do not repeat earlier clues) that fits the category and earlier clues.`;

  const ai = await callGemini(prompt);
  if (ai) {
    const cleaned = formatClue(ai, ctx.role === 'crew' ? ctx.word : null);
    if (cleaned && !used.has(cleaned.toLowerCase())) return cleaned;
  }

  // $0 smart local fallback
  const pool: string[] = [];
  if (ctx.role === 'crew' && ctx.word) {
    const h = hintFor(ctx.word);
    if (h) pool.push(...h.split(/\s+/));
  }
  pool.push(...(CATEGORY_BLUFFS[ctx.category] ?? []), ...GENERIC_BLUFFS);
  const valid = pool
    .map((w) => formatClue(w, ctx.role === 'crew' ? ctx.word : null))
    .filter((w): w is string => !!w && !used.has(w.toLowerCase()));

  return valid[Math.floor(Math.random() * valid.length)] ?? 'vibe';
}

/** Generates optional casual table-talk + emote during discussion. */
export async function generateBotChat(ctx: BotChatCtx): Promise<{ text: string; emote?: string } | null> {
  const clueSummary = ctx.clues.map((c) => `${c.name}: ${c.text}`).join(' | ');
  const chatSummary = ctx.recentChat.slice(-4).map((c) => `${c.name}: ${c.text}`).join(' | ') || 'none';

  const prompt = `You are "${ctx.botName}" in a casual party word game (${ctx.role === 'crew' ? `secret word "${ctx.word}"` : `IMPOSTER, category "${ctx.category}"`}). Clues: ${clueSummary}. Recent chat: ${chatSummary}. Write ONE very short, natural lowercase chat message (max 9 words, like a real friend texting in Discord, e.g. "wait why did mochi say that" or "lowkey sus ngl"). Never say the secret word. Output only the message text.`;

  const ai = await callGemini(prompt);
  if (ai) {
    const line = cleanText(ai.replace(/^["']|["']$/g, ''), 90);
    if (line && (!ctx.word || !clueGivesAwayWord(line, ctx.word))) {
      return { text: line, emote: Math.random() < 0.45 ? (ctx.role === 'imposter' ? 'innocent' : 'hmm') : undefined };
    }
  }

  // $0 smart local fallback referencing a real player
  const others = ctx.clues.filter((c) => c.name !== ctx.botName);
  const pick = others[Math.floor(Math.random() * others.length)];
  if (!pick) return null;

  const lines = ctx.role === 'imposter'
    ? [
        `wait ${pick.name}'s clue was kinda vague ngl`,
        `idk ${pick.name} seems a little quiet`,
        `bro i swear mine makes sense lol`,
        `hmm ${pick.text}?? interesting`,
      ]
    : [
        `wait why did ${pick.name} say "${pick.text}"??`,
        `${pick.name} lowkey sus for "${pick.text}"`,
        `okay ${pick.name}'s clue actually makes sense`,
        `who is bluffing here 👀`,
      ];
  return {
    text: lines[Math.floor(Math.random() * lines.length)],
    emote: Math.random() < 0.5 ? (ctx.role === 'imposter' ? 'innocent' : 'hmm') : undefined,
  };
}

/** Picks a smart, clue-aware vote target for a bot. */
export async function generateBotVote(ctx: BotVoteCtx): Promise<string | null> {
  if (!ctx.candidates.length) return null;
  const summary = ctx.candidates.map((c) => `${c.name} (id:${c.id}): [${c.clues.join(', ')}]`).join('; ');

  const prompt = ctx.role === 'crew'
    ? `You are "${ctx.botName}" voting in Imposter Guys. Secret word: "${ctx.word}" (${ctx.category}). Candidates: ${summary}. Pick the id of the player most likely to be the imposter based on weak/off-topic clues. Reply with ONLY the exact id.`
    : `You are the IMPOSTER "${ctx.botName}" trying to blend in. Category: "${ctx.category}". Candidates: ${summary}. Pick the id of a non-imposter player to vote for so you blend in. Reply with ONLY the exact id.`;

  const ai = await callGemini(prompt);
  if (ai) {
    const match = ctx.candidates.find((c) => ai.includes(c.id));
    if (match) return match.id;
  }

  // $0 smart local fallback:
  if (ctx.role === 'imposter') {
    const crew = ctx.candidates.filter((c) => !ctx.imposterIds.has(c.id));
    const pool = crew.length ? crew : ctx.candidates;
    return pool[Math.floor(Math.random() * pool.length)].id;
  }

  // Crew bot: prefer candidates whose clues look generic/bluff-like (with randomness)
  const bluffs = new Set([...(CATEGORY_BLUFFS[ctx.category] ?? []), ...GENERIC_BLUFFS]);
  const scored = ctx.candidates.map((c) => {
    const susScore = c.clues.reduce((s, cl) => s + (bluffs.has(cl.toLowerCase()) || cl === '…' ? 2 : 0), 0) + Math.random() * 1.6;
    return { id: c.id, susScore };
  });
  scored.sort((a, b) => b.susScore - a.susScore);
  return scored[0].id;
}
