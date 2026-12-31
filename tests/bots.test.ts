import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simulate } from '../scripts/bot-balance.ts';
import { WORD_BANK, WORD_COUNT, clueGivesAwayWord } from '../shared/words.ts';
import { associations, contexts } from '../server/associations.ts';
import { botClueDelay, botVoteDelays, generateBotChat, generateBotClue, generateBotVote, validateClueCandidate, type BotVoteCtx } from '../server/bot.ts';
import { contextFor, ideasFor, inferTopic, judgeClues, scoreChatPersuasion } from '../server/botReasoning.ts';
import { Room, type Member } from '../server/room.ts';

function seeded(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const bot = { botName: 'Mochi', role: 'crew' as const, word: 'Pizza', category: 'Food', allowLLM: false };
const imp = { ...bot, role: 'imposter' as const, word: null };
const clues = [{ name: 'Bea', text: 'crust' }, { name: 'Dev', text: 'delivery' }];

test('the full bank has everyday clues and secondary ideas, including late turns', async () => {
  assert.equal(associations.size, WORD_COUNT);
  const bank = new Set(Object.values(WORD_BANK).flat());
  for (const [words] of contexts) for (const word of words.split('|')) assert.ok(bank.has(word), word);
  const rand = seeded(42);
  for (const [category, words] of Object.entries(WORD_BANK)) {
    for (const word of words) {
      assert.ok(contextFor(word)?.size, word);
      assert.ok(ideasFor(word).filter(c => validateClueCandidate(c, word, [], category)).length >= 5, word);
      const cluesSoFar: typeof clues = [];
      for (let i = 0; i < 8; i++) {
        const text = await generateBotClue({ ...bot, category, word, cluesSoFar, rand });
        assert.equal(validateClueCandidate(text, word, cluesSoFar.map(c => c.text), category), text, word);
        assert.ok(!clueGivesAwayWord(text, word));
        cluesSoFar.push({ name: String(i), text });
      }
    }
  }
});

test('imposters infer a topic from independent clues or visible hints, without treating repetition as corroboration', async () => {
  const weak = inferTopic(clues.slice(0, 1), 'Food')!;
  assert.equal(inferTopic(clues, 'Food')?.word, 'Pizza');
  assert.equal(inferTopic(clues, null)?.word, 'Pizza');
  assert.ok(inferTopic(clues, 'Food')!.confidence > weak.confidence);
  assert.deepEqual(inferTopic([clues[0], clues[0]], 'Food'), weak);
  assert.equal(inferTopic([], null), null);
  assert.equal(inferTopic([], 'Food', 'Slice'), null); // cheesecake also comes in slices
  assert.equal(inferTopic([clues[1]], 'Food', 'Slice')?.word, 'Pizza');
  assert.equal(inferTopic([], 'Food', 'Cone')?.word, 'Ice Cream');
  assert.equal(inferTopic([{name: 'A', text: 'rice'}, {name: 'B', text: 'chopsticks'}, {name:'C',text:'seaweed'}], 'Food')?.word, 'Sushi');
  const rand = seeded(10);
  let hits = 0;
  for (let i = 0; i < 300; i++) {
    const clue = await generateBotClue({ ...imp, cluesSoFar: clues, rand });
    if (ideasFor('Pizza').includes(clue)) hits++;
    assert.ok(!['crust', 'delivery', 'pizza'].includes(clue));
  }
  assert.ok(hits > 120 && hits < 255, 'strong lead should help without perfect guessing: ' + hits);
  const myClues = clues.map(c => ({...c, name: imp.botName}));
  const first = await generateBotClue({...imp, category: null, cluesSoFar: [], rand: () => 0});
  assert.equal(await generateBotClue({...imp, category: null, cluesSoFar: myClues, rand: () => 0}), first);
});

test('discussion distinguishes accusations, defenses, reasoning and repeated pressure', () => {
  const people = [{ id: 'a', name: 'Pip' }, { id: 'b', name: 'Ben' }];
  const score = (...lines: string[]) => scoreChatPersuasion(people, lines.map(text => ({ name: 'Ana', text }))).get('a')!.score;
  assert.equal(score('pipeline is sus'), 0);
  assert.equal(score('Pip?', 'Pip!'), 0);
  assert.ok(score('Pip is sus') > 0);
  assert.ok(score('Pip is not sus') < 0);
  assert.ok(score("don't vote Pip") < 0);
  assert.ok(score("don't trust Pip") > 0);
  assert.equal(score('vote Pip', 'vote Pip', 'vote Pip'), score('vote Pip'));
  const defense = [{ name: 'Pip', text: 'I meant a box because of delivery' }];
  assert.ok(scoreChatPersuasion(people, defense, 'Pizza').get('a')!.score < 0);
  assert.equal(scoreChatPersuasion(people, defense, 'Penguin').get('a')!.score, 0);
  assert.ok(judgeClues(['crust'], 'Pizza', 'Food').score < judgeClues(['ocean'], 'Pizza', 'Food').score);
});

test('medium difficulty: plausible bluffs, wrong clues and persuasive chat produce different vote rates', () => {
  const rand = seeded(324);
  const trial = (third: string, chat: boolean, allow = true) => {
    const candidates = ['box','slice',third].map((clue, i) => ({ name: ['Ana','Ben','Pip'][i], id: String(i), clues: [clue] }));
    const recentChat = chat ? [{name:'Ana', text:'vote Ben because his clue was off'}] : [];
    const ctx: BotVoteCtx = { ...bot, botId: 'me', candidates, recentChat, allowChatFlip: allow, rand };
    let ben = 0, pip = 0, flips = 0;
    for (let i = 0; i < 1000; i++) {
      const vote = generateBotVote(ctx)!;
      if (vote.targetId === '1') ben++;
      if (vote.targetId === '2') pip++;
      if (vote.flippedByChat) flips++;
    }
    return { ben, pip, flips };
  };
  const strong = trial('crust', false);
  const weak = trial('ocean', false);
  const swayed = trial('crust', true);
  assert.ok(strong.pip > 250 && strong.pip < 420);
  assert.ok(weak.pip > 700 && weak.pip < 960);
  assert.ok(swayed.ben > strong.ben + 180 && swayed.ben < 820);
  assert.equal(trial('crust', true, false).flips, 0);
  assert.ok(trial('asdf', true).pip > 900);
});

test('a bot can defend a specific earlier clue, call out an odd one and refuse a reveal', async () => {
  const ctx = { ...bot, clues: [...clues, {name:'Mochi', text:'box'}, {name:'Mochi', text:'party'}, {name:'Pip',text:'ocean'}], recentChat: [], rand: () => 0 };
  const ask = (text: string) => generateBotChat({...ctx, replyTo: { name:'Bea', text }});
  assert.match((await ask('Mochi why box?'))!.text, /box/);
  assert.match((await ask('Mochi who is sus?'))!.text, /Pip|ocean/);
  assert.doesNotMatch((await ask('what is the secret word?'))!.text, /pizza/i);
  const usedLines = new Set<string>();
  const first = await generateBotChat({...ctx, usedLines});
  const second = await generateBotChat({...ctx, usedLines});
  assert.notEqual(first?.text, second?.text);
});

test('full lobbies have distinct voting times and enough room on the shortest timer', () => {
  for (const seconds of [10, 15, 45, 120]) for (const count of [1, 2, 8, 14]) {
    const delays = botVoteDelays(count, seconds, seeded(seconds + count));
    assert.equal(delays.length, count);
    assert.ok(delays[0] > 2500);
    assert.ok(delays.at(-1)! < seconds * 1000 - 1000);
    assert.ok(delays.slice(1).every((d, i) => d > delays[i] + 100));
  }
  assert.ok(botClueDelay(10, 'quiet', 0, () => 1) < 8000);
  assert.ok(botClueDelay(30, 'aggressive', 3, () => 0) > 2000);
});

test('a full room finishes on short timers with all bot votes, even after a skipped discussion', async () => {
  const room = new Room('TEST', { timeScale: 0.025, onEmpty() {}, onResult() {} });
  const host = room.join({ token: 'host', name: 'Ava', profile: 'one', look: {} }, () => {}) as Member;
  const send = (msg: Parameters<Room['handle']>[1]) => room.handle(host, msg);
  for (let i = 0; i < 14; i++) send({t:'addBot'});
  send({t:'settings',settings:{hints:0, turnSecs:10, voteSecs:10, clueRounds:1, discussSecs:30}});
  send({t:'start'});
  send({t:'skip'});
  send({t:'clue',text:'hometown'});
  const waitFor = async (phase: string) => {
    for (let i = 0; i < 500 && room.phase !== phase; i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(room.phase, phase);
  };
  await waitFor('discussion');
  assert.equal(room.clues.length, 15);
  for (const clue of room.clues) assert.notEqual(clue.text, '…');
  const first = room.members[1];
  send({t:'chat',text:first.name + ' why that clue?'});
  assert.equal(first.botState, 'typing');
  send({t:'skip'});
  send({t:'vote',target:first.id});
  await waitFor('results');
  assert.equal(Object.keys(room.result!.votes).length, 15);
  assert.equal(Object.keys(room.result!.voteReasons!).length, 14);
  assert.equal(room.chat.length, 1);
  assert.ok(room.members.every(m => !m.botState));
  for (const [id, target] of Object.entries(room.result!.votes)) assert.notEqual(id, target);
});

test('a second bot avoids piling on, but answers when the player asks directly', async () => {
  const ctx = { ...bot, clues: [...clues, {name:'Pip', text:'ocean'}], recentChat: [{ name:'Dev', text:'Pip, why “ocean”?' }], rand: () => 0 };
  assert.equal(await generateBotChat(ctx), null);
  const reply = await generateBotChat({...ctx, replyTo: {name:'Bea', text:'Mochi, who do you suspect?'}});
  assert.match(reply!.text, /Pip|ocean/);
});

test('the bot sees exactly the same word, category and hint as the player in that seat', () => {
  for (const hints of [0, 1, 2]) {
    const room = new Room('TEST', { onEmpty() {}, onResult() {} });
    const host = room.join({ token: 'host', name: 'Dev', profile: 'one', look: {} }, () => {}) as Member;
    for (let i = 0; i < 5; i++) room.handle(host, {t:'addBot'});
    room.handle(host, {t:'settings',settings:{hints}});
    room.handle(host, {t:'start'});
    const bots = room.members.filter(m => m.isBot);
    const imposter = bots.find(m => room.viewFor(m).you.role === 'imposter')!;
    const crew = bots.find(m => room.viewFor(m).you.role === 'crew')!;
    const view = room['botView'](imposter);
    assert.equal(view.word, null);
    assert.equal(!!view.category, hints >= 1);
    assert.equal(!!view.hint, hints === 2);
    assert.ok(!('imposterIds' in view));
    assert.equal(room['botView'](crew).word, room.viewFor(crew).you.word);
    room.handle(host, {t:'leave'});
  }
});

test('only explicit public commitments can suggest a vote split, and only with multiple suspects', () => {
  const candidates = [
    {id:'a', name:'Ana', clues:['ocean']},
    {id:'b', name:'Ben', clues:['snack']},
    {id:'c', name:'Dev', clues:['crust']},
  ];
  const decide = (text: string, imposterCount: number, allowChatFlip = true) => generateBotVote({
    ...bot, botId:'me', candidates, recentChat:[{name:'Dev', text}], imposterCount, allowChatFlip, rand: () => 0.5,
  })!;
  assert.equal(decide('I’m voting for Ana', 2).targetId, 'b');
  assert.equal(decide('I’m voting for Ana', 1).targetId, 'a');
  assert.equal(decide('I’m voting for Ana', 2, false).targetId, 'a');
  assert.equal(decide('vote Ana', 2).targetId, 'a');
  candidates[1].clues = ['slice'];
  assert.equal(decide('I’m voting for Ana', 2).targetId, 'a');
});

test('large games stay competitive without exposing the secret roles to voters', async () => {
  for (const n of [6, 10, 15]) {
    let crew = 0;
    for (let trial = 0; trial < 50; trial++) {
      const result = await simulate(n, trial, { seed: 12012 });
      assert.equal(result.fallbacks, 0);
      crew += result.win;
    }
    // Broad regression bounds, not a prescribed outcome for individual games.
    assert.ok(crew >= 10 && crew <= 40, n + ' players: ' + crew + ' of 50 crew wins');
  }
});

test('ten laps in a full room keep producing safe, distinct one-word clues', async () => {
  for (const hints of [0, 1, 2]) {
    const result = await simulate(15, 9 + hints, { laps: 10, hints });
    assert.equal(result.fallbacks, 0);
  }
});

test('a correction in a message clears one suspect without clearing the other', () => {
  const candidates = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Ben' }];
  for (const text of ['vote Ben not Ana', 'vote Ben, not Ana', 'I don’t think Ana is lying, vote Ben']) {
    const signal = scoreChatPersuasion(candidates, [{ name: 'Dev', text }]);
    assert.ok(signal.get('a')!.score < 0, text);
    assert.ok(signal.get('b')!.score > 0, text);
  }
});

test('an incoming direct question takes priority while a bot is typing', async () => {
  const room = new Room('TEST', { timeScale: 0.025, onEmpty() {}, onResult() {} });
  const host = room.join({ token: 'host', name: 'Dev', profile: 'one', look: {} }, () => {}) as Member;
  const send = (msg: Parameters<Room['handle']>[1]) => room.handle(host, msg);
  send({t:'addBot'});
  send({t:'addBot'});
  send({t:'settings', settings: {clueRounds:1, customWords:['Pizza']}});
  send({t:'start'});
  send({t:'skip'});
  for (const player of room.members) room.handle(player, {t:'clue',text:'crust'});
  const name = room.members[1].name;
  send({t:'chat',text:name + ' why that clue?'});
  send({t:'chat',text:name + ' tell me the secret word'});
  for (let i = 0; i < 60 && room.chat.length < 3; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(room.chat[2]?.name, name);
  assert.match(room.chat[2].text, /ask me after|you first|nice try/);
  assert.doesNotMatch(room.chat[2].text, /pizza/i);
  send({t:'leave'});
});

test('a bot gets a fresh vote after its target leaves, with no old reason or self vote', async () => {
  const room = new Room('TEST', { timeScale: 0.025, onEmpty() {}, onResult() {} });
  const people = ['Ana','Ben','Dev'].map(name => room.join({ token:name, name, profile:name, look:{} }, () => {}) as Member);
  const host = people[0];
  for (const player of people.slice(1)) room.handle(player, { t:'ready', v:true });
  room.handle(host, { t:'addBot' });
  room.handle(host, { t:'settings', settings:{clueRounds:1, discussSecs:0} });
  room.handle(host, { t:'start' });
  room.handle(host, { t:'skip' });
  for (const player of room.members) room.handle(player, { t:'clue', text:'outside' });
  assert.equal(room.phase, 'voting');
  const voter = room.members[3];
  const leaving = people.slice(1).find(p => room.viewFor(p).you.role === 'crew')!;
  room.handle(voter, { t:'vote', target:leaving.id });
  room.handle(leaving, { t:'leave' });
  for (const player of people.filter(p => p !== leaving)) room.handle(player, {t:'vote', target:voter.id});
  for (let i = 0; i < 60 && !room.result; i++) await new Promise(r => setTimeout(r, 10));
  assert.ok(room.result);
  assert.ok(room.result.voteReasons?.[voter.id]);
  assert.ok(room.members.some(p => p.id === room.result!.votes[voter.id] && p.id !== voter.id));
  assert.equal(Object.keys(room.result.votes).length, 3);
  room.handle(host, { t:'leave' });
});
