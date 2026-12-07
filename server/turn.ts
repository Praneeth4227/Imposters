import { createHmac, randomBytes } from 'node:crypto';
import type { RTCIceServerLike } from '../shared/types.ts';
import type { ServerConfig } from './config.ts';

/**
 * ICE servers for one player, handed out only after they have joined a room.
 *
 * With TURN_SECRET + TURN_URLS the server mints short-lived TURN credentials using the
 * standard TURN REST scheme (coturn `use-auth-secret`, and compatible with most managed TURN
 * services): username = "<expiry>:<random>", credential = base64(HMAC-SHA1(secret, username)).
 * The secret never leaves the server and credentials stop working after TURN_TTL_SECONDS.
 */
/**
 * Cloudflare Realtime TURN: with CF_TURN_KEY_ID + CF_TURN_API_TOKEN the server asks Cloudflare for
 * credentials (valid 24 h) and renews them every 12 h. The API token never leaves the server.
 */
let cloudflareIce: RTCIceServerLike[] = [];
export async function refreshCloudflareTurn(cf: ServerConfig['turn']['cloudflare']): Promise<void> {
  if (!cf.keyId || !cf.token) return;
  const base = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(cf.keyId)}/credentials`;
  const ask = (path: string) => fetch(`${base}/${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${cf.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ttl: 86400 }),
    signal: AbortSignal.timeout(10_000),
  });
  try {
    let r = await ask('generate-ice-servers');
    if (r.status === 404) r = await ask('generate'); // older API path
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const body = (await r.json()) as { iceServers?: RTCIceServerLike | RTCIceServerLike[] };
    const list = Array.isArray(body.iceServers) ? body.iceServers : body.iceServers ? [body.iceServers] : [];
    // browsers may refuse TURN on port 53; drop those addresses
    cloudflareIce = list
      .map((s) => ({ ...s, urls: ([] as string[]).concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) }))
      .filter((s) => s.urls.length);
    console.log(`Cloudflare TURN ready (${cloudflareIce.length} server entries)`);
  } catch (e) {
    console.error('Cloudflare TURN credentials failed:', (e as Error).message);
  }
}
export function startCloudflareTurn(cf: ServerConfig['turn']['cloudflare']): void {
  if (!cf.keyId || !cf.token) return;
  void refreshCloudflareTurn(cf);
  setInterval(() => void refreshCloudflareTurn(cf), 12 * 3600 * 1000).unref();
}

export function iceServersFor(cfg: ServerConfig['turn'], now = Date.now()): RTCIceServerLike[] {
  if (cfg.iceJson) {
    try { return JSON.parse(cfg.iceJson) as RTCIceServerLike[]; } catch { console.error('ICE_SERVERS is not valid JSON; ignoring it'); }
  }
  const list: RTCIceServerLike[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, ...cloudflareIce];
  if (cfg.secret && cfg.urls.length) {
    const expiry = Math.floor(now / 1000) + cfg.ttlSeconds;
    const username = `${expiry}:${randomBytes(6).toString('hex')}`;
    const credential = createHmac('sha1', cfg.secret).update(username).digest('base64');
    list.push({ urls: cfg.urls, username, credential });
  } else if (cfg.staticUrl) {
    list.push({ urls: cfg.staticUrl, username: cfg.staticUser, credential: cfg.staticPass });
  }
  return list;
}
