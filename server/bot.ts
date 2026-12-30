import { cleanText, clueGivesAwayWord, hintFor } from '../shared/words.ts';

export type BotPersonality = 'aggressive' | 'quiet' | 'joker';

export interface BotClueCtx {
  botName: string;
  personality?: BotPersonality;
  role: 'crew' | 'imposter';
  word: string | null;
  /** Used strictly as a post-generation safety filter so even imposter bots never output the secret word. */
  forbiddenWord?: string | null;
  category: string;
  cluesSoFar: { name: string; text: string }[];
  allowLLM?: boolean;
}

export interface BotChatCtx {
  botName: string;
  personality?: BotPersonality;
  role: 'crew' | 'imposter';
  word: string | null;
  category: string;
  clues: { name: string; text: string }[];
  recentChat: { name: string; text: string }[];
  usedLines?: Set<string>;
  replyTo?: { name: string; text: string };
  allowLLM?: boolean;
}

export interface BotVoteCtx {
  botId: string;
  botName: string;
  personality?: BotPersonality;
  role: 'crew' | 'imposter';
  imposterIds: Set<string>;
  word: string | null;
  category: string;
  candidates: { id: string; name: string; clues: string[] }[];
  recentChat: { name: string; text: string }[];
  usedReasons?: Set<string>;
  allowChatFlip?: boolean;
  allowLLM?: boolean;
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

export function pickPersonality(): BotPersonality {
  const list: BotPersonality[] = ['aggressive', 'quiet', 'joker'];
  return list[Math.floor(Math.random() * list.length)];
}

/** Profanity / slurs never allowed in bot clues or chat. */
const PROFANITY = new Set([
  'bastard', 'fuck', 'fucking', 'shit', 'shitty', 'bitch', 'asshole', 'dick', 'cock',
  'pussy', 'cunt', 'slut', 'whore', 'damn', 'crap', 'wtf', 'stfu', 'idiot', 'moron',
  'retard', 'retarded', 'fag', 'nigger', 'nigga', 'suck', 'hell', 'ass', 'boobs', 'porn',
]);

function isGibberishClue(cl: string): boolean {
  const low = cl.toLowerCase();
  if (cl === '…' || low.length < 3) return true;
  if (/(.)\1{2,}/.test(low)) return true; // repeated letters like vvvvvvvv
  if (!/[aeiouy]/.test(low)) return true; // no vowels
  return false;
}
export function hasProfanity(text: string): boolean {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.some((w) => PROFANITY.has(w) || [...PROFANITY].some((p) => p.length >= 4 && w.includes(p)));
}

/** Archaic, overly obscure, or banned robotic words that should never be used as bot clues. */
const BANNED_WORDS = new Set([
  'cookroom', 'mamma', 'temporale', 'medicane', 'cenotaph', 'campanile', 'belsize',
  'flakelet', 'festino', 'festy', 'culina', 'refectory', 'scullery', 'gastronomy',
  'poaching', 'leger', 'random', 'normal', 'easy', 'popular', 'everyday', 'solid',
  'vibe', 'classic', 'thing', 'stuff', 'something', 'anything', 'nothing',
]);

/** Common synonym clusters that should never co-occur as separate clues in the same game. */
const SYNONYM_GROUPS: string[][] = [
  ['smile', 'grin', 'smirk', 'beam'],
  ['picture', 'photograph', 'photo', 'image', 'snap', 'pic'],
  ['empty', 'hollow', 'blank', 'vacant'],
  ['hungry', 'starved', 'starving', 'craving', 'famished'],
  ['big', 'large', 'huge', 'giant', 'enormous'],
  ['small', 'tiny', 'little', 'mini'],
  ['fast', 'quick', 'rapid', 'speedy'],
  ['scared', 'afraid', 'fear', 'frightened'],
  ['happy', 'glad', 'joy', 'cheerful'],
  ['sad', 'unhappy', 'upset', 'gloomy'],
  ['cold', 'chilly', 'freezing', 'icy'],
  ['hot', 'warm', 'burning', 'boiling'],
  ['loud', 'noisy', 'blaring'],
  ['quiet', 'silent', 'calm', 'hush'],
  ['dark', 'night', 'shadow', 'dim'],
  ['light', 'bright', 'glow', 'shine'],
  ['evening', 'dusk', 'sunset', 'twilight'],
  ['dream', 'sleep', 'slumber', 'nap'],
];

const SYNONYM_MAP = new Map<string, number>();
SYNONYM_GROUPS.forEach((group, idx) => {
  for (const w of group) SYNONYM_MAP.set(w, idx);
});

const CATEGORY_BLUFFS: Record<string, string[]> = {
  Food: ['hungry', 'dinner', 'plate', 'kitchen', 'lunch', 'snack', 'share', 'menu', 'table', 'waiting'],
  Fruits: ['sweet', 'juicy', 'summer', 'bowl', 'market', 'fresh', 'green', 'tree', 'morning', 'snack'],
  Drinks: ['cold', 'cup', 'morning', 'cafe', 'ice', 'glass', 'thirst', 'break', 'table', 'pour'],
  Animals: ['wild', 'forest', 'fast', 'nature', 'zoo', 'night', 'trail', 'quiet', 'flock', 'tracks'],
  Pets: ['home', 'couch', 'walk', 'nap', 'friend', 'treat', 'floor', 'door', 'morning', 'yard'],
  Places: ['weekend', 'crowded', 'ticket', 'trip', 'map', 'visit', 'loud', 'line', 'city', 'late'],
  Countries: ['flight', 'map', 'travel', 'flag', 'trip', 'coast', 'summer', 'visit', 'border', 'city'],
  Landmarks: ['camera', 'crowd', 'famous', 'trip', 'view', 'stone', 'skyline', 'old', 'tall', 'tour'],
  Things: ['pocket', 'table', 'drawer', 'handy', 'store', 'gift', 'daily', 'shelf', 'bag', 'desk'],
  Tech: ['charge', 'battery', 'desk', 'update', 'wifi', 'click', 'pocket', 'night', 'work', 'glare'],
  Clothes: ['closet', 'mirror', 'winter', 'comfy', 'outfit', 'laundry', 'pocket', 'shop', 'fit', 'fold'],
  Activities: ['weekend', 'friends', 'outside', 'laugh', 'evening', 'energy', 'fun', 'group', 'park', 'music'],
  Sports: ['team', 'crowd', 'sweat', 'coach', 'field', 'trophy', 'whistle', 'practice', 'sunday', 'rival'],
  Jobs: ['office', 'morning', 'busy', 'shift', 'uniform', 'team', 'help', 'work', 'desk', 'coffee'],
  Nature: ['outside', 'breeze', 'trail', 'green', 'calm', 'sunlight', 'quiet', 'earth', 'view', 'camp'],
  'Party Time': ['music', 'friends', 'night', 'loud', 'cake', 'dance', 'lights', 'cheers', 'invite', 'fun'],
  Vehicles: ['journey', 'window', 'ticket', 'late', 'suitcase', 'map', 'rush', 'fare', 'mirror', 'depart'],
  'At Home': ['cozy', 'morning', 'family', 'room', 'floor', 'window', 'clean', 'couch', 'night', 'door'],
  School: ['morning', 'desk', 'bell', 'study', 'bag', 'quiz', 'hallway', 'notes', 'break', 'exam'],
  Body: ['mirror', 'move', 'doctor', 'health', 'pain', 'sleep', 'run', 'hand', 'strong', 'breathe'],
  Music: ['stage', 'loud', 'band', 'rhythm', 'listen', 'song', 'beat', 'crowd', 'night', 'dance'],
  Fantasy: ['story', 'magic', 'dream', 'movie', 'child', 'castle', 'night', 'legend', 'book', 'wonder'],
  Feelings: ['heart', 'face', 'moment', 'smile', 'quiet', 'mood', 'mind', 'tears', 'sudden', 'deep'],
  Weather: ['jacket', 'outside', 'cloud', 'wind', 'storm', 'season', 'cold', 'umbrella', 'morning', 'cancel'],
  Space: ['night', 'dark', 'far', 'science', 'quiet', 'earth', 'dream', 'moon', 'float', 'silent'],
};

/** Direct domain features/definitions to reject so clues stay indirect and thoughtful. */
const DOMAIN_BLOCKLIST: Record<string, Set<string>> = {
  Vehicles: new Set(['seat', 'road', 'wheels', 'wheel', 'traffic', 'station', 'horn', 'drive', 'engine', 'brake', 'highway', 'tire', 'tires', 'steering', 'pedal', 'vehicle']),
  Food: new Set(['eat', 'eating', 'taste', 'bite', 'chew', 'swallow', 'food', 'dish', 'meal']),
  Fruits: new Set(['fruit', 'eat', 'eating', 'taste', 'peel', 'seed', 'seeds', 'juice']),
  Drinks: new Set(['drink', 'drinking', 'liquid', 'sip', 'beverage']),
  Animals: new Set(['fur', 'tail', 'paws', 'legs', 'ears', 'eyes', 'animal', 'claws', 'wings', 'wild']),
  Pets: new Set(['pet', 'fur', 'tail', 'paws', 'collar', 'leash', 'animal']),
  Clothes: new Set(['wear', 'wearing', 'fabric', 'cloth', 'sleeve', 'collar', 'button', 'zipper', 'clothes']),
  Music: new Set(['sound', 'hear', 'note', 'notes', 'instrument', 'music', 'audio']),
  Tech: new Set(['screen', 'device', 'button', 'electronic', 'digital', 'wire', 'cable', 'tech']),
  Sports: new Set(['ball', 'game', 'play', 'playing', 'score', 'point', 'win', 'match', 'sport']),
  Jobs: new Set(['pool', 'rescue', 'swim', 'hospital', 'kitchen', 'classroom', 'job', 'work', 'career']),
  Weather: new Set(['sky', 'air', 'weather', 'climate', 'temperature', 'forecast']),
  Space: new Set(['planet', 'star', 'galaxy', 'universe', 'cosmos', 'space', 'orbit']),
  Body: new Set(['body', 'organ', 'skin', 'bone', 'muscle', 'blood']),
};

/** Lightweight English stemmer to catch plurals and derivational variants (cook/cookery, festivity/festino, hungry/hungrier). */
export function stemWord(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z]/g, '');
  for (const suf of ['keepers', 'keeper', 'ings', 'ing', 'ers', 'ies', 'ied', 'ier', 'iest', 'ivity', 'ity', 'ery', 'ino', 'ed', 'es', 'er', 'ly', 's', 'y']) {
    if (w.length > suf.length + 2 && w.endsWith(suf)) {
      w = w.slice(0, -suf.length);
      break;
    }
  }
  return w;
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}

export function isTooSimilar(aRaw: string, bRaw: string): boolean {
  const a = aRaw.toLowerCase().replace(/[^a-z0-9]/g, '');
  const b = bRaw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!a || !b) return false;
  if (a === b) return true;
  if (stemWord(a) === stemWord(b)) return true;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) return true;
  const maxDist = Math.min(a.length, b.length) >= 7 ? 3 : 2;
  return levenshtein(a, b) <= maxDist;
}

export function areSemanticallyDuplicate(aRaw: string, bRaw: string): boolean {
  if (isTooSimilar(aRaw, bRaw)) return true;
  const a = aRaw.toLowerCase().replace(/[^a-z]/g, '');
  const b = bRaw.toLowerCase().replace(/[^a-z]/g, '');
  const ga = SYNONYM_MAP.get(a) ?? SYNONYM_MAP.get(stemWord(a));
  const gb = SYNONYM_MAP.get(b) ?? SYNONYM_MAP.get(stemWord(b));
  return ga !== undefined && ga === gb;
}

export function isCommonClueWord(w: string): boolean {
  const low = w.toLowerCase();
  if (!/^[a-z]{3,10}$/.test(low)) return false;
  if (BANNED_WORDS.has(low) || hasProfanity(low)) return false;
  return true;
}

/** In-memory cache of free Datamuse word associations with frequency filtering (f >= 2.0) and synonym rejection. */
const assocCache = new Map<string, string[]>();

async function fetchAssociations(seed: string): Promise<string[]> {
  const key = seed.toLowerCase().trim();
  if (!key) return [];
  const hit = assocCache.get(key);
  if (hit) return hit;
  try {
    const res = await fetch(`https://api.datamuse.com/words?ml=${encodeURIComponent(key)}&md=f&max=40`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { word?: string; tags?: string[] }[];
    const words = data
      .filter((d) => {
        const w = (d.word ?? '').trim().toLowerCase();
        if (!isCommonClueWord(w) || areSemanticallyDuplicate(w, key)) return false;
        if (d.tags?.includes('syn')) return false; // reject direct synonyms (Hungry->craving/starved, Smile->grin)
        const fTag = d.tags?.find((t) => t.startsWith('f:'));
        const freq = fTag ? parseFloat(fTag.slice(2)) : 0;
        return freq >= 2.5;
      })
      .map((d) => d.word!.trim().toLowerCase());
    if (words.length) assocCache.set(key, words);
    return words;
  } catch {
    return [];
  }
}

/** Calls whichever free LLM key is configured on the server (Gemini Flash-Lite / Flash or Groq Llama 3.1). */
async function callFreeLLM(prompt: string): Promise<string | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    for (const model of ['gemini-2.5-flash-lite', 'gemini-2.0-flash']) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            signal: AbortSignal.timeout(4000),
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.85, maxOutputTokens: 75 },
            }),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) return text;
        } else {
          console.warn(`[bot] Gemini ${model} HTTP ${res.status}`);
        }
      } catch { /* try next */ }
    }
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${groqKey}` },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.85,
          max_tokens: 75,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return text;
      }
    } catch { /* fall through */ }
  }

  return null;
}

export function validateClueCandidate(raw: string, secretWord: string | null, usedClues: string[], category?: string): string | null {
  const one = cleanText(raw, 24).split(/\s+/)[0]?.replace(/^["'`.,!?]+|["'`.,!?]+$/g, '').toLowerCase();
  if (!one || !isCommonClueWord(one)) return null;
  if (category && DOMAIN_BLOCKLIST[category]?.has(one)) return null;
  if (secretWord) {
    if (clueGivesAwayWord(one, secretWord) || areSemanticallyDuplicate(one, secretWord)) return null;
  }
  for (const prev of usedClues) {
    if (areSemanticallyDuplicate(one, prev)) return null;
  }
  return one;
}

/** Ensures bots never leak their role, secret word, or category, and never use profanity in chat. */
export function safeBotChat(line: string, secretWord: string | null): string | null {
  const cleaned = cleanText(line.replace(/^["']|["']$/g, ''), 110);
  if (!cleaned || hasProfanity(cleaned)) return null;
  const low = cleaned.toLowerCase();
  if (secretWord && (clueGivesAwayWord(cleaned, secretWord) || low.includes(stemWord(secretWord)))) return null;
  if (/(my word is|secret word is|i am the imposter|i'm the imposter|im the imposter|the category is)/i.test(low)) return null;
  return cleaned;
}

/** Generates a thoughtful, indirect, common-vocabulary 1-word clue for a bot. */
export async function generateBotClue(ctx: BotClueCtx): Promise<string> {
  const usedClues = ctx.cluesSoFar.map((c) => c.text);
  const guardWord = ctx.forbiddenWord ?? ctx.word;
  const history = ctx.cluesSoFar.map((c) => `${c.name}: "${c.text}"`).join(', ') || 'none yet';

  const prompt = ctx.role === 'crew'
    ? `You are playing Imposter Guys as "${ctx.botName}". Secret word: "${ctx.word}" (category: ${ctx.category}). Clues so far: ${history}.
Rule: Give a thoughtful indirect association a smart human would say — connected, but not a definition, synonym, or direct physical/domain feature.
Examples: House->family, Thunder->cloud, Librarian->silence, Kitchen->hungry, Hungry->fridge/empty/waiting, Vehicles->journey/window/ticket/late.
REJECT direct synonyms (Hungry->craving/starved, Smile->grin) and direct domain features (Vehicles->seat/road/wheels/traffic/station/horn).
Reply with ONLY ONE common everyday lowercase English word (3-10 letters, no spaces, never "${ctx.word}" or any synonym/stem of previous clues).`
    : ctx.cluesSoFar.length === 0
      ? `You are the IMPOSTER in Imposter Guys as "${ctx.botName}". You are going FIRST (no clues yet) and only know the category is "${ctx.category}". Reply with ONLY ONE common everyday lowercase English word (3-10 letters, no spaces) that fits "${ctx.category}" indirectly (e.g. Vehicles->journey/window/ticket/late, not road/wheels).`
      : `You are the IMPOSTER in Imposter Guys as "${ctx.botName}". You only know the category is "${ctx.category}". Clues so far: ${history}. Deduce the likely topic from the clues and give ONE common everyday lowercase English word (3-10 letters, no spaces, not obscure, not a direct domain feature like road/wheels, not a synonym/duplicate of previous clues) in the same similarity band to blend in.`;

  if (ctx.allowLLM !== false) {
    const ai = await callFreeLLM(prompt);
    if (ai) {
      const cleaned = validateClueCandidate(ai, guardWord, usedClues, ctx.category);
      if (cleaned) return cleaned;
    }
  }

  // Zero-key smart association engine (Datamuse indirect associations + curated hints)
  const pool: string[] = [];
  if (ctx.role === 'crew' && ctx.word) {
    const assoc = await fetchAssociations(ctx.word);
    pool.push(...assoc.slice(2, 20), ...assoc.slice(0, 2));
    const h = hintFor(ctx.word);
    if (h) pool.push(...h.split(/\s+/));
  } else {
    const anchors = ctx.cluesSoFar.map((c) => c.text).filter((t) => t && t !== '…').slice(0, 3);
    if (anchors.length) {
      const lists = await Promise.all(anchors.map((a) => fetchAssociations(a)));
      const counts = new Map<string, number>();
      for (const list of lists) for (const w of list) counts.set(w, (counts.get(w) ?? 0) + 1);
      const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);
      pool.push(...ranked.slice(1, 16));
    }
    pool.push(...(CATEGORY_BLUFFS[ctx.category] ?? []));
  }

  const valid = pool
    .map((w) => validateClueCandidate(w, guardWord, usedClues, ctx.category))
    .filter((w): w is string => !!w);

  if (valid.length) return valid[Math.floor(Math.random() * Math.min(valid.length, 6))];
  const catFallback = (CATEGORY_BLUFFS[ctx.category] ?? ['morning', 'weekend', 'story', 'crowd', 'family', 'quiet'])
    .map((w) => validateClueCandidate(w, guardWord, usedClues, ctx.category))
    .filter((w): w is string => !!w);
  return catFallback[Math.floor(Math.random() * catFallback.length)] ?? 'evening';
}

const PERSONALITY_TONE: Record<BotPersonality, string> = {
  aggressive: 'bold, sharp, quick to call out weak clues',
  quiet: 'brief, observant, only speaks when something stands out',
  joker: 'playful, witty, light teasing',
};

/** Generates contextual, non-repetitive Table Talk + emote (understands Hinglish & direct questions). */
export async function generateBotChat(ctx: BotChatCtx): Promise<{ text: string; emote?: string } | null> {
  const clueSummary = ctx.clues.map((c) => `${c.name}: ${c.text}`).join(' | ');
  const chatSummary = ctx.recentChat.slice(-6).map((c) => `${c.name}: ${c.text}`).join(' | ') || 'none';
  const tone = PERSONALITY_TONE[ctx.personality ?? 'joker'];

  const prompt = ctx.replyTo
    ? `You are "${ctx.botName}" (${tone}) in Imposter Guys (${ctx.role === 'crew' ? `secret word "${ctx.word}"` : `IMPOSTER, category "${ctx.category}"`}).
Clues: ${clueSummary}. Chat so far: ${chatSummary}.
"${ctx.replyTo.name}" just said: "${ctx.replyTo.text}".
Rules:
- Reply directly to them in 1 short casual message (max 12 words).
- If they asked you to explain your clue, defend how it connects without saying the secret word.
- If they wrote in Hinglish/Indian English (e.g. bhai, yaar, pakka, jhoot, kyun, bata), understand it and reply naturally (light Hinglish allowed).
- NEVER reveal the secret word, your role, or the category. Never use profanity.
- Do NOT praise clues you plan to vote against.`
    : `You are "${ctx.botName}" (${tone}) in Imposter Guys (${ctx.role === 'crew' ? `secret word "${ctx.word}"` : `IMPOSTER, category "${ctx.category}"`}).
Clues: ${clueSummary}. Chat so far: ${chatSummary}.
Write 1 fresh, specific, casual chat message (max 11 words) reacting to the actual clues or chat. Be honestly suspicious of weak clues. NEVER repeat earlier chat lines, never use profanity, and NEVER reveal the secret word or your role.`;

  if (ctx.allowLLM !== false) {
    const ai = await callFreeLLM(prompt);
    if (ai) {
      const safe = safeBotChat(ai, ctx.word);
      if (safe && !ctx.usedLines?.has(safe.toLowerCase())) {
        ctx.usedLines?.add(safe.toLowerCase());
        return { text: safe, emote: Math.random() < 0.45 ? (ctx.role === 'imposter' ? 'innocent' : 'hmm') : undefined };
      }
    }
  }

  const pickFresh = (options: string[]): string | null => {
    const fresh = options.filter((o) => !ctx.usedLines?.has(o.toLowerCase()));
    if (!fresh.length) return null;
    const chosen = fresh[Math.floor(Math.random() * fresh.length)];
    ctx.usedLines?.add(chosen.toLowerCase());
    return chosen;
  };

  if (ctx.replyTo) {
    const msg = ctx.replyTo.text.toLowerCase();
    const sender = ctx.replyTo.name;
    const hinglish = /\b(bhai|yaar|pakka|jhoot|kyun|kya|bata|bol|hai|haan|nahi|sach)\b/.test(msg);
    if (/(tell me|what is|bata|reveal).*(word|secret|category)|word kya/i.test(msg)) {
      const dodge = pickFresh([
        hinglish ? `haha nice try ${sender}, word nahi bataunga` : `nice try ${sender}, not leaking the word lol`,
        `bro ${sender} really asked for the word 😭`,
        `${sender} trying to speedrun the round huh`,
      ]);
      return dodge ? { text: dodge, emote: 'laugh' } : null;
    }
    const mentionedMe = msg.includes(ctx.botName.toLowerCase());
    const myClue = ctx.clues.find((c) => c.name === ctx.botName)?.text ?? 'mine';
    if (mentionedMe || /explain/.test(msg)) {
      const def = pickFresh(
        hinglish
          ? [`arre ${sender} mera "${myClue}" bilkul fit hai, dhyaan se soch`, `bhai ${sender} main crew hoon pakka, "${myClue}" connects`]
          : [`${sender} think about "${myClue}" for a sec, it connects`, `not me ${sender}! "${myClue}" fits if you think indirectly`, `${sender}, my clue "${myClue}" connects indirectly — trust`],
      );
      return def ? { text: def, emote: 'innocent' } : null;
    }
    const accused = ctx.clues.find((c) => c.name !== ctx.botName && msg.includes(c.name.toLowerCase()));
    if (accused) {
      const reply = pickFresh(
        hinglish
          ? [`haan ${sender}, ${accused.name} ka "${accused.text}" thoda ajeeb tha`, `wait ${sender} sach mein ${accused.name} lag raha hai?`]
          : [`fair point ${sender}, "${accused.text}" from ${accused.name} was shaky`, `hmm ${sender}, ${accused.name} is definitely on my radar now`, `wait ${sender} why ${accused.name} though?`],
      );
      return reply ? { text: reply, emote: 'hmm' } : null;
    }
    if (/^(hi|hey|yo|sup|hello|namaste)\b/.test(msg)) {
      const hi = pickFresh([`hey ${sender}! ready to catch the bluffer?`, `yo ${sender}, who looks sus to you?`]);
      return hi ? { text: hi, emote: 'wave' } : null;
    }
    const weirdest = ctx.clues.find((c) => c.name !== ctx.botName && isGibberishClue(c.text));
    if (/(who|imposter|imp|sus|bluff|think|guess)/i.test(msg)) {
      const target = weirdest ?? ctx.clues.find((c) => c.name !== ctx.botName && c.name !== sender);
      const ans = target ? pickFresh([
        `honestly ${sender}, "${target.text}" from ${target.name} looks super sus`,
        `ngl ${sender}, i'm leaning towards ${target.name} right now`,
      ]) : null;
      return ans ? { text: ans, emote: 'hmm' } : null;
    }
    const senderClue = ctx.clues.find((c) => c.name === sender);
    const general = pickFresh([
      senderClue && isGibberishClue(senderClue.text)
        ? `bro ${sender} what even was "${senderClue.text}" 💀`
        : `wait ${sender}, explain your clue first then`,
      `idk ${sender}, someone here is definitely bluffing`,
      `haha ${sender} sounds like something an imposter would say`,
    ]);
    return general ? { text: general, emote: 'hmm' } : null;
  }

  const others = ctx.clues.filter((c) => c.name !== ctx.botName);
  const gibberish = others.find((c) => isGibberishClue(c.text));
  const bluffs = new Set(CATEGORY_BLUFFS[ctx.category] ?? []);
  const vague = others.find((c) => bluffs.has(c.text.toLowerCase()));
  const pick = gibberish ?? vague ?? others[Math.floor(Math.random() * others.length)];
  if (!pick) return null;

  const looksOff = isGibberishClue(pick.text) || bluffs.has(pick.text.toLowerCase());
  const pool = isGibberishClue(pick.text)
    ? [
        `uhh ${pick.name} what is "${pick.text}" lol`,
        `${pick.name} really typed "${pick.text}" and thought we wouldn't notice`,
        `bro ${pick.name} "${pick.text}" is a straight giveaway 💀`,
      ]
    : looksOff
      ? [
          `${pick.name} can you explain "${pick.text}"?`,
          `idk "${pick.text}" from ${pick.name} feels stretched`,
          `${pick.name} why "${pick.text}" though?`,
        ]
      : [
          `everyone's clues are close this round, hard read`,
          `${pick.name} played "${pick.text}" safe, watching closely`,
          `honestly two people look equally sus right now`,
        ];
  const line = pickFresh(pool);
  return line ? { text: line, emote: looksOff ? 'hmm' : undefined } : null;
}

/** Extracts capped chat accusations/persuasion signals per candidate name (max +1.3). */
export function scoreChatPersuasion(
  candidates: { id: string; name: string }[],
  recentChat: { name: string; text: string }[],
): Map<string, { score: number; reason?: string }> {
  const map = new Map<string, { score: number; reason?: string }>();
  for (const c of candidates) map.set(c.id, { score: 0 });
  const accuseRe = /\b(sus|imposter|imp|vote|bluff|lying|fake|jhoot|pakka|irrelevant|off|weird)\b/i;
  const defendRe = /\b(innocent|crew|makes sense|solid|trust|not)\b/i;

  for (const line of recentChat) {
    const low = line.text.toLowerCase();
    for (const c of candidates) {
      if (line.name === c.name) continue;
      if (!low.includes(c.name.toLowerCase())) continue;
      const entry = map.get(c.id)!;
      if (accuseRe.test(low)) {
        entry.score = Math.min(1.3, entry.score + 0.65);
        entry.reason = 'swayed by table talk';
      } else if (defendRe.test(low)) {
        entry.score = Math.max(-0.6, entry.score - 0.4);
      } else {
        entry.score = Math.min(1.3, entry.score + 0.2);
      }
    }
  }
  return map;
}

function pickUniqueReason(candidates: string[], usedReasons?: Set<string>): string {
  const fresh = candidates.find((r) => !usedReasons?.has(r.toLowerCase()));
  const chosen = fresh ?? candidates[0];
  usedReasons?.add(chosen.toLowerCase());
  return chosen;
}

/** Picks a smart, capped-persuadable vote target + non-repetitive human-readable reason. */
export async function generateBotVote(ctx: BotVoteCtx): Promise<{ targetId: string; reason: string; flippedByChat?: boolean } | null> {
  if (!ctx.candidates.length) return null;
  const summary = ctx.candidates.map((c) => `${c.name} (id:${c.id}): [${c.clues.join(', ')}]`).join('; ');
  const chatSummary = ctx.recentChat.slice(-8).map((c) => `${c.name}: ${c.text}`).join(' | ') || 'none';

  const prompt = ctx.role === 'crew'
    ? `You are "${ctx.botName}" voting in Imposter Guys. Secret word: "${ctx.word}" (${ctx.category}). Candidates: ${summary}. Chat: ${chatSummary}.
Compare each candidate's clues against "${ctx.word}". Clue evidence matters most; only let chat sway you if two candidates are equally close.
Reply with JSON only: {"id":"<candidate_id>","reason":"<unique short 4-7 word reason>"}`
    : `You are the IMPOSTER "${ctx.botName}" trying to blend in. Category: "${ctx.category}". Candidates: ${summary}. Chat: ${chatSummary}.
Pick a non-imposter candidate who looks plausible to vote for.
Reply with JSON only: {"id":"<candidate_id>","reason":"<unique short 4-7 word reason>"}`;

  if (ctx.allowLLM !== false) {
    const ai = await callFreeLLM(prompt);
    if (ai) {
      const match = ctx.candidates.find((c) => ai.includes(c.id));
      if (match) {
        let reason = pickUniqueReason([`${match.name}'s clues felt off`, `suspected ${match.name}'s wording`, `weakest connection to word`], ctx.usedReasons);
        try {
          const j = JSON.parse(ai.replace(/```json|```/g, '').trim()) as { reason?: string };
          if (j.reason && !ctx.usedReasons?.has(j.reason.toLowerCase())) {
            reason = cleanText(j.reason, 48);
            ctx.usedReasons?.add(reason.toLowerCase());
          }
        } catch { /* ignore */ }
        return { targetId: match.id, reason };
      }
    }
  }

  if (ctx.role === 'imposter') {
    const crew = ctx.candidates.filter((c) => !ctx.imposterIds.has(c.id));
    const pool = crew.length ? crew : ctx.candidates;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const reason = pickUniqueReason([
      pick.clues[0] ? `'${pick.clues[0]}' felt off` : 'quiet in discussion',
      `gut feeling on ${pick.name}`,
      `${pick.name} played it too safe`,
    ], ctx.usedReasons);
    return { targetId: pick.id, reason };
  }

  const wordAssoc = ctx.word ? new Set((await fetchAssociations(ctx.word)).map((w) => w.toLowerCase())) : new Set<string>();
  const hintWords = ctx.word ? new Set(hintFor(ctx.word).toLowerCase().split(/\s+/)) : new Set<string>();
  const bluffs = new Set(CATEGORY_BLUFFS[ctx.category] ?? []);
  const chatSignals = scoreChatPersuasion(ctx.candidates, ctx.recentChat);

  const scored = ctx.candidates.map((c) => {
    let clueScore = Math.random() * 1.8;
    let clueReason = `${c.name} seemed unsure`;
    for (const cl of c.clues) {
      const low = cl.toLowerCase();
      if (isGibberishClue(cl)) { clueScore += 4.5; clueReason = `'${cl}' made no sense`; }
      else if (bluffs.has(low)) { clueScore += 2.0; clueReason = `'${cl}' was too vague`; }
      else if (wordAssoc.has(low) || hintWords.has(low)) { clueScore -= 1.8; }
      else if (wordAssoc.size > 0) { clueScore += 1.5; clueReason = `'${cl}' didn't fit`; }
    }
    const chat = chatSignals.get(c.id);
    const chatBoost = chat ? chat.score : 0;
    return { id: c.id, name: c.name, clueScore, totalScore: clueScore + chatBoost, clueReason, chatBoost };
  });

  const byClue = [...scored].sort((a, b) => b.clueScore - a.clueScore);
  const byTotal = [...scored].sort((a, b) => b.totalScore - a.totalScore);

  // Only allow chat persuasion to flip the vote when clue evidence is close AND flip cap allows it
  const clueGap = byClue.length >= 2 ? byClue[0].clueScore - byClue[1].clueScore : 99;
  const chatFlipped = byTotal[0].id !== byClue[0].id;
  if (chatFlipped && (!ctx.allowChatFlip || clueGap >= 1.8)) {
    const reason = pickUniqueReason([byClue[0].clueReason, `${byClue[0].name}'s clue was weakest`], ctx.usedReasons);
    return { targetId: byClue[0].id, reason, flippedByChat: false };
  }

  if (chatFlipped) {
    const reason = pickUniqueReason([
      `swayed by chat on ${byTotal[0].name}`,
      `table talk pointed at ${byTotal[0].name}`,
    ], ctx.usedReasons);
    return { targetId: byTotal[0].id, reason, flippedByChat: true };
  }

  // Human error rate & per-bot variance when evidence is close/weak
  if (byClue.length >= 2 && clueGap < 1.6 && Math.random() < 0.32) {
    const reason = pickUniqueReason([byClue[1].clueReason, `toss-up between clues`], ctx.usedReasons);
    return { targetId: byClue[1].id, reason };
  }
  const reason = pickUniqueReason([byClue[0].clueReason, `weakest link in round`], ctx.usedReasons);
  return { targetId: byClue[0].id, reason };
}
