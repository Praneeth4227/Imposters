import { hintFor, WORD_BANK } from '../shared/words.ts';
import { associations, contexts } from './associations.ts';

export const CATEGORY_BLUFFS: Record<string, string[]> = {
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


export interface Statement { name: string; text: string }
const key = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const topics = new Map<string, { word: string; category: string; ideas: string[] }>();
const reverse = new Map<string, Set<string>>();
for (const [category, words] of Object.entries(WORD_BANK)) {
  for (const word of words) {
    const ideas = [...new Set(((associations.get(word) ?? '') + ' ' + hintFor(word)).toLowerCase().split(/\s+/).filter(Boolean))];
    topics.set(key(word), { word, category, ideas });
    for (const idea of ideas) {
      if (!reverse.has(idea)) reverse.set(idea, new Set());
      reverse.get(idea)!.add(word);
    }
  }
}

export const ideasFor = (word: string | null) => word ? topics.get(key(word))?.ideas ?? [] : [];

const indirect = new Map<string, Set<string>>();
for (const [words, ideas] of contexts) {
  for (const word of words.split('|')) {
    const pool = indirect.get(key(word)) ?? new Set<string>();
    for (const clue of ideas.split(' ')) pool.add(clue);
    indirect.set(key(word), pool);
  }
}

export const contextFor = (word: string | null) => word ? indirect.get(key(word)) : undefined;

function related(text: string) {
  const clue = key(text);
  return reverse.get(clue) ?? reverse.get(clue.replace(/s$/, '')) ?? reverse.get(clue + 's');
}

// For long tables, follow a clue one more step. For example a word about
// the beach can lead from "waves" to surfing. Prefer connections supported
// by several different ideas. Only built-in topics enter this cache.
const extended = new Map<string, string[]>();
export function widerIdeas(topic: string | null): string[] {
  const known = topic && topics.get(key(topic));
  if (!known) return [];
  const cached = extended.get(known.word);
  if (cached) return cached;
  const weights = new Map<string, number>();
  for (const clue of [...known.ideas, ...(contextFor(topic) ?? [])]) {
    const links = related(clue);
    if (!links) continue;
    const weight = (known.ideas.includes(clue) ? 1 : 0.24) / Math.sqrt(links.size);
    for (const word of links) {
      if (word === known.word) continue;
      weights.set(word, (weights.get(word) ?? 0) + weight);
    }
  }
  const scores = new Map<string, number>();
  for (const [word, weight] of weights) {
    const peer = topics.get(key(word))!;
    const strength = weight * (peer.category === known.category ? 1.5 : 1);
    for (const clue of peer.ideas) {
      if (known.ideas.includes(clue) || contextFor(topic)?.has(clue)) continue;
      scores.set(clue, (scores.get(clue) ?? 0) + strength);
    }
  }
  const ranked = [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!);
  extended.set(known.word, ranked);
  return ranked;
}

/** Infer a likely topic using only visible evidence. Common clues carry less weight.
 * Repeating a clue or hearing it from the same person is weaker than independent support. */
export function inferTopic(clues: Statement[], category: string | null, hint?: string | null) {
  const scores = new Map<string, { score: number; speakers: Set<string> }>();
  const seen = new Set<string>();
  const evidence = hint ? [{ name: '', text: hint }, ...clues] : clues;
  for (const { name, text } of evidence) {
    const clue = key(text);
    if (!clue || seen.has(clue)) continue;
    seen.add(clue);
    const matches = [...(related(text) ?? [])].filter(word => !category || category === 'Custom' || topics.get(key(word))?.category === category);
    for (const word of matches) {
      const row = scores.get(word) ?? { score: 0, speakers: new Set<string>() };
      const strength = name ? 1 / Math.sqrt(matches.length) : 1.25;
      row.score += strength * (row.speakers.has(name) ? 0.45 : 1);
      row.speakers.add(name);
      scores.set(word, row);
    }
  }
  const ranked = [...scores].sort((a, b) => b[1].score - a[1].score);
  if (!ranked.length) return null;
  const [word, best] = ranked[0];
  const margin = best.score - (ranked[1]?.[1].score ?? 0);
  if (best.score < 0.45 || margin < 0.08) return null;
  return { word, confidence: Math.min(0.74, best.score * 0.23 + margin * 0.13 + (best.speakers.size > 1 ? 0.1 : 0)) };
}

/** Missing evidence isn't proof of a bluff. In particular an unusual spelling,
 * short clue or a clue outside the English vocabulary can still be legitimate. */
export function judgeClues(clues: string[], topic: string | null, category: string | null, players = 1) {
  const broad = category ? CATEGORY_BLUFFS[category] : undefined;
  const known = topic ? topics.get(key(topic)) : undefined;
  const seen = new Set<string>();
  let sum = 0;
  let worst = -Infinity;
  let example = '';
  let reason = 'unclear';
  for (const [lap, text] of clues.entries()) {
    const clue = key(text);
    let points = -0.12;
    let why = 'unclear';
    const links = related(text);
    if (text === '…' || !text.trim()) { points = 1.35; why = 'skipped'; }
    else if (/^(.)\1{2,}$|^(asdf|qwerty|idk|xyz|hmm)+$/i.test(text)) { points = 2.15; why = 'noise'; }
    else if (clue && seen.has(clue)) { points = 1; why = 'repeat'; }
    else if (known && links?.has(known.word)) { points = -0.6; why = 'fits'; }
    // After two crowded laps, even a crewmate has to reach for associations.
    else if (lap * players >= 20 && (contextFor(topic)?.has(clue) || widerIdeas(topic).slice(0, 3 * lap * players).includes(clue))) {
      points = -0.1; why = 'plausible';
    }
    else if (broad?.includes(clue)) { points = contextFor(topic)?.has(clue) ? 0.15 : 0.45; why = 'broad'; }
    else if (contextFor(topic)?.has(clue)) { points = -0.15; why = 'plausible'; }
    else if (known && (links || topics.has(clue))) {
      const same = topics.get(clue)?.category === known.category ||
        [...(links ?? [])].some(w => topics.get(key(w))?.category === known.category);
      points = same ? 0 : 0.78;
      why = same ? 'unclear' : 'odd';
    }
    seen.add(clue);
    sum += points;
    if (points > worst) { worst = points; example = text; reason = why; }
  }
  // A later good clue helps but doesn't completely erase a glaring first one.
  const score = clues.length ? sum / Math.sqrt(clues.length) + 0.22 * Math.max(0, worst - sum / clues.length) : 0;
  return { score, example, reason };
}

// Match whole names, including punctuation in a player's name. "Pip" isn't "pipeline".
export function mentions(text: string, name: string) {
  if (!name) return false;
  const literal = name.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  return new RegExp('(?:^|[^\\p{L}\\p{N}_])' + literal + '(?=$|[^\\p{L}\\p{N}_])', 'iu').test(text);
}

/** A player gets one opinion per suspect. Repeating it cannot buy more influence. */
export function scoreChatPersuasion(candidates: { id: string; name: string }[], recentChat: Statement[], topic?: string | null) {
  const scores = new Map<string, { score: number }>();
  const ideas = ideasFor(topic ?? null);
  const lines = recentChat.slice(-20).map(({name, text}) => {
    const line = text.toLowerCase().replace(/’/g, "'");
    // Separate a change of target without splitting “Ana is not sus”.
    const clauses = line.split(/[,;.!?]|\b(?:but|instead|whereas|rather than)\b/).flatMap(part => {
      const contrast = part.match(/^(.+?)\s+not\s+(.+)$/);
      if (!contrast || !candidates.some(c => mentions(contrast[1], c.name)) ||
        !candidates.some(c => mentions(contrast[2], c.name))) return [part.trim()];
      return [contrast[1].trim(), 'not ' + contrast[2].trim()];
    });
    return { name, line, clauses };
  });
  for (const c of candidates) {
    const opinions = new Map<string, number>();
    for (const { name, line, clauses } of lines) {
      if (name === c.name) {
        if (/\b(because|meant|means|think of|like|goes with|reminds|kyunki)\b/.test(line)
          && line.split(/[^a-z]+/).some(w => ideas.includes(w))) opinions.set(name, -0.55);
        continue;
      }
      for (const clause of clauses) {
        if (!mentions(clause, c.name)) continue;
        const negative = /\b(?:do not|don't|dont|never)\s+vote\b|\b(?:isn't|isnt|not|no)\s+(?:an? |the )?(?:imp(?:ost[eo]r)?|sus|lying|fake|bluffing)\b|\b(?:innocent|safe|crew|makes sense|solid|trust)\b/;
        const suspect = /\b(?:sus|suspicious|imp(?:ost[eo]r)?|vot(?:e|ing)|leaning|anyone else thinking|who's got|bluff(?:ing)?|lying|fake|jhoot|irrelevant|off|weird|wrong|odd|random|unrelated|doesn'?t fit)\b/;
        if (/\b(?:played it safe|not (?:safe|crew|innocent)|(?:don't|dont|do not) trust)\b/.test(clause)) opinions.set(name, 0.62);
        else if (negative.test(clause) || /^not\s+/.test(clause) ||
          /\b(?:don't|dont|do not)\s+(?:think|believe|suspect)\b/.test(clause)) opinions.set(name, -0.55);
        else if (suspect.test(clause)) opinions.set(name, /\b(because|said|clue|why|kyunki)\b/.test(line) ? 0.95 : 0.62);
      }
    }
    const sum = [...opinions.values()].reduce((a, b) => a + b, 0);
    scores.set(c.id, { score: Math.max(-0.95, Math.min(1.3, sum)) });
  }
  return scores;
}
