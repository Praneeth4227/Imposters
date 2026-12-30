// Pass & Play adjusting at the 5/6 boundary, then a split result and a full crew win.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL, args: ['--enable-unsafe-swiftshader'] });
try {
  const p = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  await p.goto((process.env.BASE ?? 'http://localhost:8787') + '/play/offline');
  await p.waitForSelector('#offline-start');
  await p.context().setOffline(true);
  const count = async n => assert.equal(await p.getByTestId('offline-count').textContent(), n + ' players · ' + (n < 6 ? '1 imposter' : '2 imposters'));
  for (let n = 3; n <= 6; n++) {
    if (n > 3) await p.click('#add-player');
    await count(n);
  }
  await p.getByLabel('Remove player 6').click();
  await count(5);
  let size = 5;
  for (const n of [6, 10]) {
    while (size < n) {
      await p.click('#add-player');
      await count(++size);
    }
    const names = Array.from({ length: n }, (_, i) => 'P' + n + '-' + i);
    for (const [i, name] of names.entries()) await p.getByLabel('Player ' + (i + 1) + ' name', { exact: true }).fill(name);
    await p.click('#offline-start');
    const imps = [], crew = [], words = new Set();
    const who = () => p.locator('.cover .who').innerText();
    for (let i = 0; i < n; i++) {
      const name = await who();
      await p.click('#im-here');
      const card = p.getByTestId('role-card');
      await card.focus();
      await p.keyboard.down('Enter');
      await card.locator('.word').waitFor();
      if (await card.getByTestId('secret-word').count()) {
        words.add(await card.getByTestId('secret-word').innerText());
        crew.push(name);
      } else {
        assert.equal(await card.locator('.word').innerText(), 'IMPOSTER');
        imps.push(name);
      }
      await p.keyboard.up('Enter');
      await p.click('#hide-pass');
    }
    assert.equal(words.size, 1);
    assert.equal(new Set(imps).size, 2);
    assert.equal(crew.length, n - 2);
    for (let i = 0; i < n; i++) await p.click('#next-clue');
    await p.click('#vote-now');
    for (let i = 0; i < n; i++) {
      const voter = await who();
      await p.click('#im-here');
      const target = imps.includes(voter) ? crew[imps.indexOf(voter)] : imps[n === 6 ? 0 : crew.indexOf(voter) % 2];
      await p.locator('[data-vote="' + target + '"]').click();
      await p.click('#lock-vote');
    }
    assert.equal(await p.getByTestId('result-title').innerText(), n === 6 ? 'The imposters win!' : 'The crew wins!');
    assert.deepEqual((await p.getByTestId('imposter-name').allTextContents()).sort(), [...imps].sort());
    const profile = await p.evaluate(() => JSON.parse(localStorage.getItem('ig.profile')));
    assert.equal(profile.history[0].caughtCount, n === 6 ? 1 : 2);
    for (const name of names) {
      const won = n === 6 ? name === imps[1] : crew.includes(name);
      assert.equal(profile.local[name].wins, Number(won));
      assert.equal(profile.local[name].points, won ? (n === 6 ? 2 : 1) : 0);
    }
    console.log(n, 'players, two roles, shared word, results and device scores passed');
    await p.getByText('Change players', { exact: true }).click();
  }
} finally {
  await browser.close();
}
