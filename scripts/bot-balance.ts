// Run with node --import tsx scripts/bot-balance.ts [games per size] [sizes] [seed].
// Synthetic tables only. No rooms, player data, provider calls or production traffic.
import { generateBotChat, generateBotClue, generateBotVote, safeTableClue, type BotPersonality } from '../server/bot.ts';
import { autoImposterCount } from '../shared/types.ts';
import { hintFor, shuffle, WORD_BANK } from '../shared/words.ts';
import { scoreRound } from '../shared/scoring.ts';

const bank = Object.entries(WORD_BANK).flatMap(([category, words]) => words.map(word => ({ word, category })));
const names = 'Mochi Ziggy Alex Zara Dev Sam Tia Coco Ada Asha Toby Max Nia Jay Ben'.split(' ');
const personalities: BotPersonality[] = ['aggressive', 'quiet', 'joker'];
function random(state: number) {
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

export async function simulate(n: number, trial: number, { seed = 4289, laps = 2, hints = 1, silent = false } = {}) {
  const scenario = random(seed + 7919 * trial + n * 67);
  const { word, category } = bank[Math.floor(scenario() * bank.length)];
  const playerIds = names.slice(0, n);
  const order = shuffle(playerIds, scenario);
  const imposterIds = shuffle(playerIds, scenario).slice(0, autoImposterCount(n));
  const speakers = shuffle(playerIds, scenario);
  const voters = shuffle(playerIds, scenario);
  const seats = playerIds.map(id => {
    const crew = !imposterIds.includes(id);
    return {
      botName: id, botId: id, personality: personalities[Math.floor(scenario() * 3)],
      role: crew ? 'crew' as const : 'imposter' as const, imposterCount: imposterIds.length, clueRounds: laps,
      word: crew ? word : null, category: crew || hints ? category : null, hint: !crew && hints === 2 ? hintFor(word) : null,
      allowLLM: false, rand: random(Math.floor(scenario() * 2 ** 32)),
    };
  });
  const seat = (id: string) => seats[playerIds.indexOf(id)];
  const clues: { name: string; text: string }[] = [];
  let fallbacks = 0;
  for (let lap = 0; lap < laps; lap++) for (const name of order) {
    const clue = await generateBotClue({ ...seat(name), cluesSoFar: clues });
    const text = safeTableClue(clue, word, clues.map(c => c.text), seat(name).rand);
    if (!text) fallbacks++;
    clues.push({ name, text: text || '…' });
  }
  const recentChat: typeof clues = [];
  const usedLines = new Set<string>();
  for (const name of speakers) {
    const bot = seat(name);
    if (recentChat.length === 8 || silent) break;
    if (bot.rand() < (bot.personality === 'quiet' ? 0.55 : 0.22)) continue;
    const line = await generateBotChat({ ...bot, clues, recentChat, usedLines });
    if (line) recentChat.push({ name, text: line.text });
  }
  const candidates = order.map(id => ({ id, name: id, clues: clues.filter(c => c.name === id).map(c => c.text) }));
  const votes: Record<string, string> = {};
  let flips = 0;
  for (const name of voters) {
    const choice = generateBotVote({ ...seat(name), candidates: candidates.filter(c => c.id !== name), recentChat, allowChatFlip: flips < 2 });
    if (!choice || choice.targetId === name) throw Error('Missing vote or self vote');
    if (choice.flippedByChat) flips++;
    votes[name] = choice.targetId;
  }
  const result = scoreRound({ word, category, playerIds, imposterIds, votes });
  const crewIds = playerIds.filter(id => !imposterIds.includes(id));
  return {
    win: Number(result.caught), accuracy: crewIds.filter(id => imposterIds.includes(votes[id])).length / crewIds.length,
    missed: Number(imposterIds.some(id => !result.tally[id])), fallbacks,
  };
}

if (import.meta.main) {
  const games = Number(process.argv[2] ?? 150);
  const sizes = (process.argv[3] ?? '3,4,5,6,7,8,9,10,11,12,13,14,15').split(',').map(Number);
  const seed = Number(process.argv[4] ?? 4289);
  const laps = Number(process.env.LAPS ?? 2);
  const hints = Number(process.env.HINTS ?? 1);
  const silent = process.env.SILENT === '1';
  if (!Number.isInteger(games) || games < 1 || sizes.some(n => !Number.isInteger(n) || n < 3 || n > names.length) ||
    !Number.isInteger(laps) || laps < 1 || laps > 10 || ![0, 1, 2].includes(hints)) throw Error('Invalid game count or room settings');
  for (const n of sizes) {
    let wins = 0, accuracy = 0, missed = 0, fallbacks = 0;
    for (let trial = 0; trial < games; trial++) {
      const r = await simulate(n, trial, { seed, laps, hints, silent });
      wins += r.win; accuracy += r.accuracy; missed += r.missed; fallbacks += r.fallbacks;
    }
    const percent = (v: number) => (100 * v / games).toFixed(1) + '%';
    console.log(n, 'players | crew wins', percent(wins), '| crew vote accuracy', percent(accuracy), '| unvoted imposter', percent(missed), '| missed clues', fallbacks);
  }
}
