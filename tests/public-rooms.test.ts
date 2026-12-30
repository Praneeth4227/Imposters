/**
 * Public room list: rooms created as public appear in /api/rooms and anyone can join them;
 * private rooms never appear; nothing is listed while public play (MATCHMAKING_ENABLED) is off.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { WebSocket } from 'ws';
import type { PublicRoomInfo, ServerMsg } from '../shared/types.ts';
import { createGameServer, type GameServer } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';

const look = { color: 'sky', pattern: 'plain', hat: 'none', acc: 'none', face: 'classic' };
const servers: GameServer[] = [];
const sockets: WebSocket[] = [];
after(async () => { for (const s of sockets) s.terminate(); for (const g of servers) await g.close(); });

async function server(env: Record<string, string>) {
  const g = createGameServer(loadConfig({ DATA_DIR: mkdtempSync(join(tmpdir(), 'ig-pr-')), STATIC_DIR: mkdtempSync(join(tmpdir(), 'ig-pr-st-')), ROOM_CREATES_PER_WINDOW: '100', ...env } as NodeJS.ProcessEnv));
  servers.push(g);
  return await g.listen(0);
}
let n = 0;
function client(port: number, name: string) {
  const token = `pr-token-${++n}-${Math.random().toString(36).slice(2)}-xxxxxxxxxxxx`;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const inbox: ServerMsg[] = [];
  ws.on('message', (d) => inbox.push(JSON.parse(String(d))));
  ws.on('error', () => {});
  sockets.push(ws);
  const opened = new Promise<void>((ok) => ws.once('open', () => ok()));
  return {
    async hello(action: 'create' | 'join', extra: Record<string, unknown> = {}) {
      await opened;
      ws.send(JSON.stringify({ t: 'hello', action, token, profile: `prof-${token}`, name, look, ...extra }));
      const t0 = Date.now();
      for (;;) {
        const m = inbox.find((x) => x.t === 'welcome' || x.t === 'error');
        if (m) return m as Extract<ServerMsg, { t: 'welcome' | 'error' }>;
        if (Date.now() - t0 > 3000) throw new Error('no answer');
        await new Promise((r) => setTimeout(r, 15));
      }
    },
  };
}
const list = async (port: number) => (await (await fetch(`http://127.0.0.1:${port}/api/rooms`)).json()) as { enabled: boolean; rooms: PublicRoomInfo[] };

test('public rooms are listed and joinable; private rooms are never listed', async () => {
  const port = await server({ MATCHMAKING_ENABLED: '1' });
  const pub = await client(port, 'Hosty').hello('create', { listed: true });
  const priv = await client(port, 'Secret').hello('create');
  assert.equal(pub.t, 'welcome'); assert.equal(priv.t, 'welcome');
  const l = await list(port);
  assert.equal(l.enabled, true);
  assert.deepEqual(l.rooms.map((r) => r.code), [pub.t === 'welcome' && pub.code]);
  assert.equal(l.rooms[0].host, 'Hosty');
  assert.equal(l.rooms[0].players, 1);
  assert.equal(l.rooms[0].status, 'lobby');
  // a stranger joins from the list by its code
  const joined = await client(port, 'Stranger').hello('join', { code: l.rooms[0].code });
  assert.equal(joined.t, 'welcome');
  assert.equal((await list(port)).rooms[0].players, 2);
});

test('with public play off, public creation is rejected and private creation still works', async () => {
  const port = await server({});
  const r = await client(port, 'Quiet').hello('create', { listed: true });
  assert.equal(r.t, 'error');
  assert.equal(r.code, 'mm-off');
  const privateRoom = await client(port, 'Private').hello('create');
  assert.equal(privateRoom.t, 'welcome');
  const l = await list(port);
  assert.equal(l.enabled, false);
  assert.deepEqual(l.rooms, []);
});

test('public autojoin fills free seats before replacing bots, then hides a full human lobby', async () => {
  const port = await server({ MATCHMAKING_ENABLED: '1', MAX_CONNECTIONS_PER_IP: '30' });
  const host = await client(port, 'Host').hello('create', { listed: true, bots: 2 });
  assert.equal(host.t, 'welcome');
  for (let i = 0; i < 14; i++) {
    const guest = await client(port, 'Guest' + i).hello('create', { listed: true, autoJoin: true });
    assert.equal(guest.t, 'welcome');
    assert.equal(guest.code, host.code);
    const rooms = (await list(port)).rooms;
    if (i === 13) assert.equal(rooms.length, 0);
    else {
      assert.equal(rooms[0].players, Math.min(15, i + 4));
      assert.equal(rooms[0].bots, i === 12 ? 1 : 2);
    }
  }
});
