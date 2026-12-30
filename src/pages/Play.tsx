import type { PublicRoomInfo } from '../../shared/types';
import { useEffect, useMemo, useState } from 'react';
import { colorOf } from '../../shared/cosmetics';
import { Btn, ColorDot, ConnectWait, Icon, Toggle, click, toggleCamera } from '../components/ui';
import { faceCam, faceStore } from '../lib/face';
import { mic } from '../lib/voice';
import { apiUrl, net, netStore, savedRoomCode, serverStore, wakeServer } from '../lib/net';
import { navigate, useRoute } from '../lib/router';
import { useScene } from '../lib/stage';
import { profileStore, settingsStore, useStore } from '../lib/store';
import type { SceneSpec } from '../three/Stage';

const AMBIENT_CAST: SceneSpec['actors'] = [
  { id: 'amb0', look: { color: 'tangerine', pattern: 'belly', hat: 'sprout', acc: 'backpack', face: 'classic' }, anim: 'dance' },
  { id: 'amb1', look: { color: 'lagoon', pattern: 'stripes', hat: 'headphones', acc: 'none', face: 'cheeky' }, anim: 'wave' },
  { id: 'amb2', look: { color: 'cherry', pattern: 'dots', hat: 'flower', acc: 'scarf', face: 'sleepy' }, anim: 'think' },
  { id: 'amb3', look: { color: 'cream', pattern: 'overalls', hat: 'party', acc: 'balloon', face: 'classic' }, anim: 'celebrate' },
];
export const AMBIENT: SceneSpec = { mode: 'ambient', actors: AMBIENT_CAST };

export function PlayMenu() {
  useScene(AMBIENT);
  const resume = savedRoomCode();
  return (
    <div className="mode-cards">
      <button className="panel mode-card" id="mode-online" onClick={() => { click(); navigate('/play/online'); }}>
        <span className="ico" style={{ background: 'var(--pink)', color: '#fff' }}>{Icon.globe}</span>
        <span className="col" style={{ gap: 6 }}>
          <h2>Play Online</h2>
          <span className="muted">Create a room, share the code, and bluff your friends from anywhere — with your live face on your Guy.</span>
          <span className="row wrap more"><span className="chip">3–15 players</span><span className="chip">Room codes</span><span className="chip">Live faces</span></span>
        </span>
      </button>
      <button className="panel mode-card" id="mode-offline" onClick={() => { click(); navigate('/play/offline'); }}>
        <span className="ico" style={{ background: 'var(--yellow)' }}>{Icon.phone}</span>
        <span className="col" style={{ gap: 6 }}>
          <h2>Play Offline</h2>
          <span className="muted">One device, everyone in the same room. Pass it round, peek at your secret role, then talk it out.</span>
          <span className="row wrap more"><span className="chip">Pass the device</span><span className="chip">No internet</span><span className="chip">No camera needed</span></span>
        </span>
      </button>
      {resume && (
        <div style={{ gridColumn: '1 / -1', textAlign: 'center' }}>
          <Btn color="mint" onClick={() => navigate(`/room/${resume}`)}>Rejoin room {resume}</Btn>
        </div>
      )}
    </div>
  );
}


function RoomGuy({ color }: { color: string }) {
  return <span aria-hidden="true" className="room-guy" style={{ backgroundColor: color }}><i /></span>;
}

export function OnlineSetup() {
  const { query } = useRoute();
  const profile = useStore(profileStore);
  const face = useStore(faceStore);
  const netState = useStore(netStore);
  const [tab, setTab] = useState<'home' | 'create' | 'join' | 'public'>(query.get('join') ? 'join' : 'home');
  const clearNetErr = () => { if (netStore.get().status === 'error') netStore.set({ status: 'idle', state: null, myId: null, skew: 0 }); };
  const switchTab = (next: 'home' | 'create' | 'join' | 'public') => { clearNetErr(); setTab(next); };
  const [code, setCode] = useState((query.get('join') ?? '').toUpperCase().slice(0, 5));
  const [busy, setBusy] = useState(false);
  /** the server says Play Now (public matchmaking) is open */
  const playNow = useStore(serverStore).matchmaking;
  const [rooms, setRooms] = useState<PublicRoomInfo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const camOn = face.state === 'on';
  useEffect(() => {
    void wakeServer();
    if (query.get('solo') === '1' && profileStore.get().name.trim()) {
      setBusy(true);
      net.connect('create', undefined, { listed: false, bots: 3 });
    }
    return clearNetErr;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (tab !== 'public' || busy) return;
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const response = await fetch(apiUrl('/api/rooms'), {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!data.enabled || !Array.isArray(data.rooms)) throw Error();
        if (!controller.signal.aborted) {
          // The server decides which rooms accept players, including mid-game arrivals and replaceable bots.
          setRooms(data.rooms);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(load, 5000);
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [tab, busy, refresh]);
  const c = colorOf(profile.look.color);

  const scene = useMemo<SceneSpec>(() => ({
    mode: 'solo', frame: { wide: [0.68, 0.57], tall: [0.5, 0.27] },
    actors: [{ id: 'me', look: profile.look, face: camOn ? 'local' : null, anim: 'idle' }],
  }), [profile.look, camOn]);
  useScene(scene);

  // once the server lets us in, move to the room
  useEffect(() => {
    if (!busy) return;
    if (netState.status === 'online' && netState.state) {
      settingsStore.set({ ...settingsStore.get(), camAuto: camOn });
      navigate(`/room/${netState.state.code}`);
    }
    if (netState.status === 'error') setBusy(false);
  }, [netState, busy, camOn]);

  const nameOk = profile.name.trim().length >= 1;
  const enter = (action: 'create' | 'join', listed = false, roomCode?: string, autoJoin = false) => {
    if (!nameOk || busy) return;
    if (listed) { faceCam.stop(); mic.stop(); }
    setBusy(true);
    net.connect(action, roomCode, { listed, autoJoin });
  };
  return (
    <div className="split">
      <form className={tab === 'public' ? 'panel side col room-picker' : 'panel glass side col'} onSubmit={e => {
        e.preventDefault();
        if (tab === 'join' && code.length === 5) enter('join', false, code);
      }}>
        <div className="row picker-title">
          {tab !== 'home' && <button type="button" className="icon-btn small" aria-label="Back" disabled={busy} onClick={() => switchTab('home')}>←</button>}
          <h2>{tab === 'home' ? 'Play Online' : tab === 'public' ? 'Public rooms' : tab === 'create' ? 'Create room' : 'Join with code'}</h2>
          {tab === 'public' && <button type="button" className="icon-btn small reload-rooms" aria-label="Refresh rooms" disabled={busy} onClick={() => setRefresh(n => n + 1)}>
            <svg key={refresh} width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6" /></svg>
          </button>}
        </div>
        {tab !== 'public' && <><div className="row">
          <ColorDot hex={c.hex} />
          <input id="name" className="text grow" aria-label="Display name" maxLength={14} value={profile.name} placeholder="Your name" autoComplete="nickname" onChange={e => profileStore.set({ ...profile, name: e.target.value.slice(0, 14) })} />
          {tab === 'home' && <Btn size="small" onClick={() => navigate('/characters?back=online')}>Style</Btn>}
        </div>
        {profile.name.length >= 14 && <small className="muted" style={{ fontSize: 11 }}>Max 14 characters</small>}</>}
        {tab === 'home' && <>
          {playNow && <Btn color="mint" size="big" block id="play-now" disabled={busy || !nameOk} onClick={() => { setRooms(null); setFailed(false); switchTab('public'); }}>Join a Public Room</Btn>}
          <div className="online-actions">
            <Btn color="pink" id="go" disabled={busy || !nameOk} onClick={() => switchTab('create')}>Create room</Btn>
            <Btn id="tab-join" disabled={busy} onClick={() => switchTab('join')}>Join with code</Btn>
          </div>
          <div className="mini-row"><span aria-live="polite">{face.loading ? 'Loading face tracking…' : camOn && face.mode === 'basic' ? 'Basic camera' : camOn && !face.tracking ? 'Centre your face' : 'Live face'}</span><Toggle on={camOn || face.state === 'starting'} onChange={(v) => void toggleCamera(v)} label="Live face camera" /></div>
        </>}
        {tab === 'public' && <>
          <div className="picker-info">
            <span aria-live="polite">{failed ? 'Offline' : rooms === null ? 'Searching…' : rooms.length === 1 ? '1 open room' : rooms.length + ' open rooms'}</span>
            <button type="button" disabled={busy} onClick={() => switchTab('home')} aria-label="Edit display name"><ColorDot hex={c.hex} />{profile.name} ✎</button>
          </div>
          <div className="room-list">
            {failed || !rooms?.length ? <div className="room-empty">
              <div className="room-party" aria-hidden="true"><RoomGuy color="#36daba" /><RoomGuy color="#ff529f" /><RoomGuy color="#ffd23f" /></div>
              <strong>{failed ? 'Couldn’t load rooms' : rooms ? 'Be the first to play!' : 'Finding players…'}</strong>
              <span>{failed ? 'Check your connection and tap refresh.' : rooms ? 'Start a room so others can join.' : 'Checking for open rooms.'}</span>
            </div> : rooms.map(room => (
              <div className="room-ticket" key={room.code}>
                <RoomGuy color={colorOf(room.color).hex} />
                <div className="room-host">
                  <strong>{room.host}’s room</strong>
                  <span className="room-status" data-status={room.status}>{room.status === 'playing' ? 'In game · Play next' : 'In lobby'}</span>
                  <span>{room.players}/{room.max} players{room.bots ? ` · 🤖 ${room.bots} AI Bot${room.bots === 1 ? '' : 's'}` : ''}</span>
                  <div className="seat-meter" aria-hidden="true"><i style={{width: 100 * room.players / room.max + '%'}} /></div>
                </div>
                <Btn size="small" color="yellow" id={'join-' + room.code} disabled={busy || !nameOk} onClick={() => enter('join', true, room.code)}>Join →</Btn>
              </div>
            ))}
          </div>
          <Btn color="mint" block id="public-create" disabled={busy || !nameOk} onClick={() => enter('create', true)}>＋ Create public room</Btn>
        </>}
        {tab === 'create' && <div className="col" style={{ gap: 10 }}>
          <div className="col" style={{ gap: 4 }}>
            <Btn id="vis-private" block disabled={busy || !nameOk} onClick={() => enter('create')}>🔒 Private room</Btn>
            <small className="muted" style={{ textAlign: 'center' }}>Invite-only — share your 5-letter code with friends.</small>
          </div>
          {playNow && (
            <div className="col" style={{ gap: 4 }}>
              <Btn color="blue" id="vis-public" block disabled={busy || !nameOk} onClick={() => enter('create', true)}>🌐 Public room</Btn>
              <small className="muted" style={{ textAlign: 'center' }}>Anyone can find and join this room from the public room list.</small>
            </div>
          )}
        </div>}
        {tab === 'join' && <>
          <label className="field">Room code<input id="code" className="text code" value={code} maxLength={5} placeholder="ABCDE" onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} /></label>
          <Btn id="go" type="submit" color="pink" disabled={busy || !nameOk || code.length !== 5}>Join room</Btn>
        </>}
        {busy && <ConnectWait text="Connecting…" />}
        {netState.status === 'error' && <p role="alert">{netState.error}</p>}
      </form>
    </div>
  );
}
