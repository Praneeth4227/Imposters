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
  Food: ['tasty', 'warm', 'plate', 'dinner', 'snack', 'fresh', 'crispy', 'kitchen', 'lunch', 'sauce', 'bite', 'savory'],
  Fruits: ['sweet', 'juicy', 'fresh', 'ripe', 'summer', 'smoothie', 'orchard', 'seed', 'peel', 'tangy', 'bowl', 'salad'],
  Drinks: ['cold', 'cup', 'sip', 'refreshing', 'ice', 'glass', 'morning', 'cafe', 'straw', 'pour', 'bottle', 'thirst'],
  Animals: ['wild', 'zoo', 'fast', 'furry', 'nature', 'cute', 'habitat', 'tail', 'forest', 'claws', 'paws', 'herd'],
  Pets: ['cute', 'home', 'fluffy', 'friendly', 'playful', 'collar', 'treat', 'nap', 'couch', 'leash', 'adopt', 'belly'],
  Places: ['crowded', 'visit', 'trip', 'loud', 'map', 'weekend', 'building', 'ticket', 'entrance', 'tour', 'lights', 'local'],
  Countries: ['travel', 'flag', 'flight', 'culture', 'famous', 'map', 'vacation', 'passport', 'border', 'capital', 'coast', 'city'],
  Landmarks: ['tourist', 'photo', 'famous', 'huge', 'visit', 'history', 'trip', 'view', 'statue', 'crowd', 'stone', 'skyline'],
  Things: ['useful', 'pocket', 'table', 'store', 'gift', 'handle', 'plastic', 'metal', 'shelf', 'drawer', 'heavy', 'shiny'],
  Tech: ['screen', 'charge', 'modern', 'smart', 'app', 'button', 'wifi', 'update', 'cable', 'digital', 'battery', 'click'],
  Clothes: ['wear', 'comfy', 'style', 'closet', 'outfit', 'fabric', 'winter', 'fit', 'pocket', 'cotton', 'zipper', 'laundry'],
  Activities: ['fun', 'weekend', 'hobby', 'outside', 'friends', 'energy', 'practice', 'evening', 'group', 'laugh', 'sweat', 'skill'],
  Sports: ['team', 'match', 'win', 'score', 'sweat', 'coach', 'field', 'training', 'trophy', 'stadium', 'whistle', 'league'],
  Jobs: ['work', 'uniform', 'busy', 'shift', 'skill', 'office', 'help', 'career', 'salary', 'boss', 'badge', 'tools'],
  Nature: ['outside', 'earth', 'scenic', 'wild', 'sky', 'calm', 'huge', 'breeze', 'trail', 'green', 'horizon', 'sunlight'],
  'Party Time': ['celebrate', 'fun', 'music', 'friends', 'night', 'loud', 'cake', 'dance', 'lights', 'cheers', 'snacks', 'invite'],
  Vehicles: ['ride', 'wheels', 'fast', 'travel', 'road', 'engine', 'trip', 'drive', 'traffic', 'seat', 'brake', 'highway'],
  'At Home': ['cozy', 'room', 'daily', 'inside', 'house', 'chore', 'family', 'corner', 'floor', 'window', 'morning', 'clean'],
  School: ['class', 'study', 'desk', 'bell', 'teacher', 'grade', 'morning', 'bag', 'quiz', 'hallway', 'books', 'notes'],
  Body: ['human', 'move', 'sense', 'health', 'inside', 'doctor', 'skin', 'muscle', 'bone', 'pulse', 'joint', 'mirror'],
  Music: ['sound', 'rhythm', 'loud', 'band', 'stage', 'listen', 'tune', 'beat', 'song', 'melody', 'speaker', 'notes'],
  Fantasy: ['magic', 'story', 'myth', 'movie', 'power', 'dream', 'legend', 'book', 'spell', 'realm', 'castle', 'glow'],
  Feelings: ['mood', 'heart', 'mind', 'strong', 'moment', 'face', 'inside', 'emotion', 'smile', 'tears', 'chest', 'reaction'],
  Weather: ['sky', 'outside', 'forecast', 'cloud', 'season', 'wind', 'air', 'storm', 'jacket', 'umbrella', 'drop', 'horizon'],
  Space: ['night', 'far', 'universe', 'dark', 'science', 'sky', 'huge', 'star', 'orbit', 'gravity', 'telescope', 'void'],
};

/** In-memory cache of free Datamuse word associations so each word is fetched at most once. */
const assocCache = new Map<string, string[]>();

async function fetchAssociations(seed: string): Promise<string[]> {
  const key = seed.toLowerCase().trim();
  if (!key) return [];
  const hit = assocCache.get(key);
  if (hit) return hit;
  try {
    const res = await fetch(`https://api.datamuse.com/words?ml=${encodeURIComponent(key)}&max=28`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { word?: string }[];
    const words = data
      .map((d) => (d.word ?? '').trim())
      .filter((w) => /^[a-z]{3,16}$/i.test(w) && w.toLowerCase() !== key);
    if (words.length) assocCache.set(key, words);
    return words;
  } catch {
    return [];
  }
}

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
  return Math.random() < 0.85 ? one.toLowerCase() : one;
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

  // Zero-key smart association engine (Datamuse + curated hints)
  const pool: string[] = [];
  if (ctx.role === 'crew' && ctx.word) {
    const h = hintFor(ctx.word);
    if (h) pool.push(...h.split(/\s+/));
    const assoc = await fetchAssociations(ctx.word);
    // Skip the top 2 most obvious synonyms sometimes so clues feel clever, not textbook
    pool.push(...assoc.slice(1, 20), ...assoc.slice(0, 2));
  } else {
    // Imposter: if humans/others already gave clues, associate from the first clue to blend in!
    const anchor = ctx.cluesSoFar[0]?.text;
    if (anchor && anchor !== '…') {
      const echo = await fetchAssociations(anchor);
      pool.push(...echo.slice(0, 12));
    }
    pool.push(...(CATEGORY_BLUFFS[ctx.category] ?? []));
  }

  const valid = pool
    .map((w) => formatClue(w, ctx.role === 'crew' ? ctx.word : null))
    .filter((w): w is string => !!w && !used.has(w.toLowerCase()));

  if (valid.length) return valid[Math.floor(Math.random() * Math.min(valid.length, 8))];
  const catFallback = (CATEGORY_BLUFFS[ctx.category] ?? ['classic', 'weekend', 'favorite', 'simple'])
    .filter((w) => !used.has(w.toLowerCase()));
  return catFallback[Math.floor(Math.random() * catFallback.length)] ?? 'classic';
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

  const others = ctx.clues.filter((c) => c.name !== ctx.botName);
  const pick = others[Math.floor(Math.random() * others.length)];
  if (!pick) return null;

  const bluffs = new Set(CATEGORY_BLUFFS[ctx.category] ?? []);
  const looksVague = bluffs.has(pick.text.toLowerCase()) || pick.text === '…';

  const lines = ctx.role === 'imposter'
    ? [
        `wait ${pick.name}'s clue was kinda vague ngl`,
        `idk ${pick.name} seems a little sus`,
        `bro mine literally fits, why are u looking at me`,
        `hmm "${pick.text}"?? interesting choice`,
      ]
    : looksVague
      ? [
          `wait why did ${pick.name} say "${pick.text}"??`,
          `${pick.name} lowkey sus for "${pick.text}" 👀`,
          `"${pick.text}" feels like a total guess ${pick.name}`,
        ]
      : [
          `who is bluffing here 👀`,
          `wait "${pick.text}" from ${pick.name} is actually solid`,
          `one of us is definitely guessing rn`,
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

  if (ctx.role === 'imposter') {
    const crew = ctx.candidates.filter((c) => !ctx.imposterIds.has(c.id));
    const pool = crew.length ? crew : ctx.candidates;
    return pool[Math.floor(Math.random() * pool.length)].id;
  }

  // Crew bot: compare candidates against known word associations so off-topic/vague clues stand out
  const wordAssoc = ctx.word ? new Set((await fetchAssociations(ctx.word)).map((w) => w.toLowerCase())) : new Set<string>();
  const hintWords = ctx.word ? new Set(hintFor(ctx.word).toLowerCase().split(/\s+/)) : new Set<string>();
  const bluffs = new Set(CATEGORY_BLUFFS[ctx.category] ?? []);

  const scored = ctx.candidates.map((c) => {
    let susScore = Math.random() * 1.4;
    for (const cl of c.clues) {
      const low = cl.toLowerCase();
      if (cl === '…' || bluffs.has(low)) susScore += 2.2;
      else if (wordAssoc.has(low) || hintWords.has(low)) susScore -= 1.2;
    }
    return { id: c.id, susScore };
  });
  scored.sort((a, b) => b.susScore - a.susScore);
  return scored[0].id;
}
