// Run against a fresh local server with MATCHMAKING_ENABLED=1.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = 'http://localhost:' + (process.env.PORT || 8787);
const browser = await chromium.launch({channel: process.env.CHROME_CHANNEL, args: ['--enable-unsafe-swiftshader']});
async function player(name) {
  const page = await browser.newPage({viewport: {width: 360, height: 740}});
  page.setDefaultTimeout(18000);
  await page.goto(base + '/play/online');
  await page.fill('#name', name);
  return page;
}
async function waitUntilEmpty() {
  for (let i = 0; i < 30; i++) {
    if ((await rooms()).length === 0) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.fail('Room should close when only bots remain');
}
async function rooms() {
  return (await (await fetch(base + '/api/rooms')).json()).rooms;
}
try {
  const host = await player('Host');
  const guest = await player('Guest');
  await host.click('#go');
  await host.click('#vis-public');
  await host.click('#add-bot');
  await host.click('#add-bot');
  await guest.click('#play-now');
  await guest.waitForSelector('.room-status[data-status=lobby]');
  await host.click('#start');
  await guest.waitForSelector('.room-status[data-status=playing]');
  assert.equal(await guest.locator('.room-ticket').count(), 1);
  console.log('Lobby stayed visible after the game started');
  await guest.click('.room-ticket button');
  await guest.waitForSelector('[data-testid=waiting-room]');
  console.log('Late arrival reached waiting room');
  await host.click('#leave');
  await host.getByText('Yes, leave', {exact: true}).click();
  await guest.waitForSelector('#add-bot');
  assert.equal((await rooms())[0].host, 'Guest');
  console.log('Second human took over the room');
  await guest.click('#leave');
  await guest.waitForURL('**/play');
  await waitUntilEmpty();
  console.log('Last human left and room with bots closed');
  await host.goto(base + '/play/online');
  await host.click('#go');
  await host.click('#vis-public');
  await host.click('#add-bot');
  await host.click('#add-bot');
  await host.click('#start');
  await host.waitForSelector('[data-testid=role-card]');
  assert.equal((await rooms())[0].status, 'playing');
  await host.click('#leave');
  await host.getByText('Yes, leave', {exact: true}).click();
  await waitUntilEmpty();
  console.log('Sole human left mid-game and the room closed');
} finally {
  await browser.close();
}
