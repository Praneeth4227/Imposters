import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickWord, WORD_BANK, WORD_COUNT } from '../shared/words.ts';

test('all categories alternate through the last word and across cycle boundaries', () => {
  let seed = 123;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (const rand of [random, () => 0, () => 0.999999]) {
    const used = new Set<string>();
    let last = '';
    for (let cycle = 0; cycle < 3; cycle++) {
      const seen = new Set<string>();
      for (let i = 0; i < WORD_COUNT; i++) {
        const { word, category } = pickWord(used, rand, last);
        assert.notEqual(category, last);
        assert.ok(WORD_BANK[category].includes(word));
        assert.ok(!seen.has(word));
        seen.add(word);
        last = category;
      }
    }
  }
});

test('fixed categories respect the chosen theme and exhaust their own words', () => {
  for (const [category, words] of Object.entries(WORD_BANK)) {
    const used = new Set<string>();
    for (const _ of words) assert.equal(pickWord(used, () => 0, category, category).category, category);
    assert.deepEqual(used, new Set(words));
    assert.equal(pickWord(used, () => 0, category, category).category, category);
    assert.equal(used.size, 1);
  }
});

test('old saves with only a single category left keep their remaining words', () => {
  const tail = WORD_BANK.Food.slice(-2);
  const used = new Set(Object.values(WORD_BANK).flat().filter(w => !tail.includes(w)));
  const first = pickWord(used, () => 0, 'Food');
  assert.notEqual(first.category, 'Food');
  assert.equal(pickWord(used, () => 0, first.category).word, tail[0]);
  const next = pickWord(used, () => 0, 'Food');
  assert.notEqual(next.category, 'Food');
  assert.notEqual(first.word, next.word);
  assert.equal(pickWord(used, () => 0, next.category).word, tail[1]);
});
