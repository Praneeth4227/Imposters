import { useEffect, useState } from 'react';
import { ACCS, COLORS, FACES, HATS, PATTERNS, colorOf, isUnlocked } from '../../shared/cosmetics';
import type { LeaderRow } from '../../shared/types';
import { Btn, CameraRow, ColorDot, Toggle, click } from '../components/ui';
import { navigate } from '../lib/router';
import { useScene } from '../lib/stage';
import { profileStore, settingsStore, toast, useStore } from '../lib/store';
import { apiUrl } from '../lib/net';
import { AMBIENT } from './Play';

function LegalFooter() {
  return (
    <footer className="legal-footer" aria-label="Legal">
      <a href="/privacy" onClick={(e) => { e.preventDefault(); click(); navigate('/privacy'); }}>Privacy Policy</a>
      <span aria-hidden="true">·</span>
      <a href="/terms" onClick={(e) => { e.preventDefault(); click(); navigate('/terms'); }}>Terms of Use</a>
      <span aria-hidden="true">·</span>
      <a href="/how" onClick={(e) => { e.preventDefault(); click(); navigate('/how'); }}>How to Play</a>
    </footer>
  );
}

export function HowTo() {
  useScene(AMBIENT);
  const steps: [string, string][] = [
    ['Get your secret', 'Crewmates see the same secret word. Imposters have to bluff without it.'],
    ['Give a clue', 'Take turns giving a one-word clue. Be clear enough for your crew, vague enough that the imposter learns nothing.'],
    ['Talk it out', 'Who sounded unsure? Whose clue fits anything? Discuss, accuse, defend — and watch those faces closely.'],
    ['Vote', 'Each player secretly votes for one suspect. Votes are revealed all at once.'],
    ['The reveal', 'Each imposter needs more votes than any crewmate to get caught. The crew wins by catching every imposter.'],
  ];
  return (
    <div className="page scroll" style={{ animation: 'none' }}>
      <div className="content">
        <h1 className="page-title">How to Play</h1>
        <div className="grid c2">
          {steps.map(([t, d], i) => (
            <div className="panel glass row" key={t} style={{ alignItems: 'flex-start', gap: 14 }}>
              <span className="step-n">{i + 1}</span>
              <div><h3>{t}</h3><p className="muted" style={{ marginTop: 4 }}>{d}</p></div>
            </div>
          ))}
          <div className="panel glass col" style={{ background: 'var(--yellow)' }}>
            <h3>Scoring</h3>
            <div className="list">
              <div className="li"><span className="pts">+2</span><span>to the <b>imposter</b> for escaping the vote</span></div>
              <div className="li"><span className="pts">+1</span><span>to every <b>crewmate</b> who voted for an imposter when the crew wins</span></div>
              <div className="li"><span className="pts">+0</span><span>for an imposter who gets caught</span></div>
            </div>
          </div>
        </div>
        <div className="grid c2">
          <div className="panel glass col">
            <h3>Two ways to play</h3>
            <p className="muted"><b>Online:</b> one player creates a room and shares the 5-letter code (3–15 players), or add smart <b>AI Bots</b> to play solo right away! If you join while a round is running you'll watch until the next one starts.</p>
            <p className="muted">In <b>Pass &amp; Play</b>, 3–10 friends share one device. Groups of 3–5 get one imposter and groups of 6–10 get two. Pass it around, hold the button to peek at your role, then give clues out loud.</p>
            <div className="row wrap"><Btn color="pink" onClick={() => navigate('/play/online')}>Play Online</Btn><Btn color="yellow" onClick={() => navigate('/play/offline')}>Pass &amp; Play</Btn></div>
          </div>
          <div className="panel glass col">
            <h3>Your face, your rules</h3>
            <p className="muted">Turn on <b>Live face</b> and your real face is cut out of the camera picture on your own device and worn by your Guy. Only that cut-out face is sent — directly to the players in your room — and nothing is ever recorded or stored.</p>
            <p className="muted">Prefer not to? Leave the camera off and your Guy wears a cartoon face instead. You can switch at any time.</p>
          </div>
        </div>
        <div className="panel glass col">
          <h3>Tips for sneaky Guys</h3>
          <p className="muted">Imposter: listen to the first clues before committing, echo the vibe, and never go first if you can help it. Crew: a clue that is too obvious hands the word to the imposter — and you can't use the word itself.</p>
        </div>
        <LegalFooter />
      </div>
    </div>
  );
}

export function Leaderboard() {
  useScene(AMBIENT);
  const profile = useStore(profileStore);
  const [tab, setTab] = useState<'global' | 'local'>('global');
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [err, setErr] = useState(false);
  // online rankings are switched off on the server until they can be stored durably and fairly
  const [enabled, setEnabled] = useState(true);
  const load = () => {
    setRows(null);
    setErr(false);
    fetch(apiUrl('/api/leaderboard')).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((d) => { setEnabled(d.enabled !== false); setRows(d.rows ?? []); }).catch(() => setErr(true));
  };
  useEffect(load, []);
  const local = Object.entries(profile.local).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.points - a.points || b.wins - a.wins);

  return (
    <div className="page scroll" style={{ animation: 'none' }}>
      <div className="content" style={{ maxWidth: 720 }}>
        <h1 className="page-title">Leaderboard</h1>
        <div className="panel glass col">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'global'} className={tab === 'global' ? 'on' : ''} onClick={() => { click(); setTab('global'); }}>Online · everyone</button>
            <button role="tab" aria-selected={tab === 'local'} className={tab === 'local' ? 'on' : ''} onClick={() => { click(); setTab('local'); }}>Pass &amp; Play</button>
          </div>
          {tab === 'global' && (
            err ? <div className="empty"><b>Can't reach the leaderboard</b>You seem to be offline.<div style={{ marginTop: 12 }}><Btn size="small" onClick={load}>Try again</Btn></div></div>
              : !rows ? <div className="empty"><div className="spinner" /></div>
                : !enabled ? <div className="empty" data-testid="leaderboard-off"><b>Online rankings are coming soon</b>We'll switch them on once scores can be kept safely and fairly. Your own stats are on your Profile, and Pass &amp; Play scores are in the other tab.</div>
                : !rows.length ? <div className="empty"><b>No scores yet</b>Be the first — play a round online.<div style={{ marginTop: 12 }}><Btn color="pink" onClick={() => navigate('/play/online')}>Play Online</Btn></div></div>
                  : (
                    <div className="list">
                      {rows.map((r, i) => (
                        <div className="li" key={i}>
                          <span className={`rank r${i + 1}`}>{i + 1}</span><ColorDot hex={colorOf(r.look.color).hex} />
                          <span className="grow"><b>{r.name}</b><div className="muted" style={{ fontSize: 12 }}>{r.rounds} round{r.rounds === 1 ? '' : 's'} · {r.wins} win{r.wins === 1 ? '' : 's'} · {r.imposterRounds ? Math.round((r.escapes / r.imposterRounds) * 100) : 0}% escapes</div></span>
                          <span className="pts">{r.points}</span>
                        </div>
                      ))}
                    </div>
                  )
          )}
          {tab === 'local' && (!local.length
            ? <div className="empty"><b>No Pass &amp; Play games yet</b>Play a round on this device to see scores here.<div style={{ marginTop: 12 }}><Btn color="yellow" onClick={() => navigate('/play/offline')}>Pass &amp; Play</Btn></div></div>
            : (
              <div className="list">
                {local.map((r, i) => (
                  <div className="li" key={r.name}>
                    <span className={`rank r${i + 1}`}>{i + 1}</span><ColorDot hex={colorOf(r.look.color).hex} />
                    <span className="grow"><b>{r.name}</b><div className="muted" style={{ fontSize: 12 }}>{r.rounds} round{r.rounds === 1 ? '' : 's'} · {r.wins} win{r.wins === 1 ? '' : 's'}</div></span>
                    <span className="pts">{r.points}</span>
                  </div>
                ))}
              </div>
            ))}
        </div>
        <LegalFooter />
      </div>
    </div>
  );
}

export function ProfilePage() {
  useScene(AMBIENT);
  const p = useStore(profileStore);
  const s = p.stats;
  const all = [...COLORS, ...PATTERNS, ...HATS, ...ACCS, ...FACES];
  const locked = all.filter((i) => !isUnlocked(i, s));
  const rate = s.imposterRounds ? `${Math.round((s.escapes / s.imposterRounds) * 100)}%` : '—';
  const invite = async () => {
    const url = `${location.origin}/`;
    try {
      if (navigator.share) await navigator.share({ title: 'IMPOSTER GUYS', text: 'Come bluff with me on IMPOSTER GUYS!', url });
      else { await navigator.clipboard.writeText(url); toast('Game link copied — send it to a friend!', 'good'); }
    } catch { /* cancelled */ }
  };
  return (
    <div className="page scroll" style={{ animation: 'none' }}>
      <div className="content">
        <h1 className="page-title">Profile</h1>
        <div className="grid c2">
          <div className="panel glass col">
            <label className="field">Username
              <input className="text" maxLength={14} value={p.name} onChange={(e) => profileStore.set({ ...p, name: e.target.value.slice(0, 14) })} />
            </label>
            <div className="row wrap">
              <ColorDot hex={colorOf(p.look.color).hex} /><span className="grow muted">{colorOf(p.look.color).name} Guy · saved on this device</span>
            </div>
            <div className="row wrap">
              <Btn color="purple" onClick={() => navigate('/characters')}>Customise</Btn>
              <Btn onClick={() => void invite()}>Invite a friend</Btn>
            </div>
          </div>
          <div className="panel glass">
            <div className="grid c3" style={{ gap: 10 }}>
              <div className="stat"><b>{s.rounds}</b><span>{s.rounds === 1 ? 'Round' : 'Rounds'}</span></div>
              <div className="stat"><b>{s.wins}</b><span>{s.wins === 1 ? 'Win' : 'Wins'}</span></div>
              <div className="stat"><b>{s.losses}</b><span>{s.losses === 1 ? 'Loss' : 'Losses'}</span></div>
              <div className="stat"><b>{s.points}</b><span>{s.points === 1 ? 'Point' : 'Points'}</span></div>
              <div className="stat"><b>{rate}</b><span>Escape rate</span></div>
              <div className="stat"><b>{s.catches}</b><span>{s.catches === 1 ? 'Imposter caught' : 'Imposters caught'}</span></div>
            </div>
          </div>
        </div>
        <div className="grid c2">
          <div className="panel glass col">
            <h3>Recent games</h3>
            {!p.history.length ? <div className="empty"><b>Nothing here yet</b>Your last games will appear here.</div> : (
              <div className="list">
                {p.history.slice(0, 8).map((g, i) => (
                  <div className="li" key={i}>
                    <span className={`chip ${g.me ? (g.me.won ? 'mint' : 'pink') : ''}`}>{g.me ? (g.me.won ? 'Won' : 'Lost') : 'Hosted'}</span>
                    <span className="grow"><b>{g.word}</b><div className="muted" style={{ fontSize: 12 }}>{g.mode === 'offline' ? 'Pass & Play' : 'Online'} · {g.imposter} · {g.imposterCount && g.imposterCount > 1 ? `${g.caughtCount} of ${g.imposterCount} imposters caught` : g.caught ? 'Imposter caught' : 'Imposter escaped'}</div></span>
                    {g.me && <span className="pts">+{g.me.points}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="panel glass col">
            <h3>Next unlocks</h3>
            {!locked.length ? <div className="empty"><b>Everything unlocked!</b>You absolute legend.</div> : (
              <div className="list">
                {locked.slice(0, 5).map((it) => (
                  <div className="li" key={it.id + it.name}><span className="grow"><b>{it.name}</b></span><span className="chip">{it.unlock!.label}</span></div>
                ))}
              </div>
            )}
          </div>
        </div>
        <LegalFooter />
      </div>
    </div>
  );
}

export function SettingsPage() {
  useScene(AMBIENT);
  const s = useStore(settingsStore);
  const set = (patch: Partial<typeof s>) => settingsStore.set({ ...s, ...patch });
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="page scroll" style={{ animation: 'none' }}>
      <div className="content" style={{ maxWidth: 640 }}>
        <h1 className="page-title">Settings</h1>
        <div className="panel glass">
          <h3>Sound</h3>
          <div className="switch"><span>Sound effects</span><Toggle on={s.sfx} onChange={(v) => set({ sfx: v })} label="Sound effects" /></div>
          <div className="switch"><span>Music</span><Toggle on={s.music} onChange={(v) => set({ music: v })} label="Music" /></div>
          <div className="switch"><span>Volume</span><input type="range" min={0} max={1} step={0.05} value={s.volume} aria-label="Volume" onChange={(e) => set({ volume: Number(e.target.value) })} /></div>
        </div>
        <div className="panel glass col">
          <h3>Camera</h3>
          <CameraRow />
          <div className="switch"><span>Turn live face on automatically when I enter a room<div className="muted" style={{ fontSize: 12 }}>Your browser will still ask for permission the first time.</div></span><Toggle on={s.camAuto} onChange={(v) => set({ camAuto: v })} label="Auto camera" /></div>
        </div>
        <div className="panel glass">
          <h3>Graphics</h3>
          <div className="switch"><span>Quality<div className="muted" style={{ fontSize: 12 }}>Low turns off shadows and high-resolution rendering for older devices.</div></span>
            <div className="tabs" style={{ minWidth: 210 }}>
              {(['low', 'auto', 'high'] as const).map((q) => <button key={q} className={s.quality === q ? 'on' : ''} onClick={() => { click(); set({ quality: q }); }}>{q[0].toUpperCase() + q.slice(1)}</button>)}
            </div>
          </div>
          <div className="switch"><span>Reduce motion</span><Toggle on={s.reducedMotion} onChange={(v) => set({ reducedMotion: v })} label="Reduce motion" /></div>
        </div>
        <div className="panel glass col">
          <h3>Data &amp; Legal</h3>
          <p className="muted">Your profile, stats and unlocks live only in this browser.</p>
          <div className="row wrap">
            {!confirm ? <Btn onClick={() => setConfirm(true)}>Reset my profile…</Btn> : (
              <>
                <Btn color="pink" onClick={() => { localStorage.removeItem('ig.profile'); location.href = '/'; }}>Yes, erase everything</Btn>
                <Btn onClick={() => setConfirm(false)}>Cancel</Btn>
              </>
            )}
            <Btn size="small" onClick={() => navigate('/privacy')}>Privacy Policy</Btn>
            <Btn size="small" onClick={() => navigate('/terms')}>Terms of Use</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  useScene(AMBIENT);
  return (
    <div className="page scroll" style={{ animation: 'none' }}>
      <div className="content" style={{ maxWidth: 720 }}>
        <h1 className="page-title">Privacy Policy</h1>
        <p className="muted">Last updated: December 2026</p>
        <div className="panel glass col">
          <h3>Camera &amp; Live Face</h3>
          <p className="muted">When you enable <b>Live face</b>, face tracking runs locally in your browser. Only the cut-out face texture is sent peer-to-peer to players in your current room. Nothing is recorded or stored on our servers.</p>
        </div>
        <div className="panel glass col">
          <h3>Microphone, Voice &amp; Peer-to-Peer Connections</h3>
          <p className="muted">Voice chat streams directly between players in your room over WebRTC. Because WebRTC is peer-to-peer, your network IP address may be visible to other players in the same room (unless a relay server is used). If you use speech-to-text for clues, your browser handles recognition using its built-in speech service. You can mute or type clues at any time.</p>
        </div>
        <div className="panel glass col">
          <h3>Local Storage &amp; Game Rooms</h3>
          <p className="muted">Your display name, character look, settings, and Pass &amp; Play stats are stored locally in your browser (<code>localStorage</code>). Online room state is temporary and cleared when a room empties. If you report someone, we store the room code, time, both players’ display names and room identifiers, the reason, any note you add and up to five recent chat messages from the reported player. The default report retention period is 30 days.</p>
        </div>
        <div className="panel glass col">
          <h3>AI bots and game activity</h3>
          <p className="muted">In games with bots, word associations can come from Datamuse. When enabled, Google Gemini or Groq can receive game words, player names, clues and recent chat to generate bot responses. Avoid sharing personal details in names, clues and chat.</p>
          <p className="muted">We use Vercel Analytics for site traffic. For online games we count starts, finishes, seats occupied by people and bots, and total playing time by day and game mode. These game totals contain no player names, messages or device identifiers.</p>
        </div>
        <div className="panel glass col">
          <h3>Age &amp; Contact</h3>
          <p className="muted">Public online rooms with voice and camera are intended for players aged 13 and older (or with parental supervision). For privacy questions, data inquiries, or report removal requests, contact <a href="mailto:support@imposterguys.com"><b>support@imposterguys.com</b></a>.</p>
        </div>
        <div><Btn onClick={() => navigate('/')}>Back home</Btn></div>
      </div>
    </div>
  );
}

export function TermsPage() {
  useScene(AMBIENT);
  return (
    <div className="page scroll" style={{ animation: 'none' }}>
      <div className="content" style={{ maxWidth: 720 }}>
        <h1 className="page-title">Terms of Use</h1>
        <p className="muted">Last updated: December 2026</p>
        <div className="panel glass col">
          <h3>Play Fair &amp; Be Kind</h3>
          <p className="muted">Imposter Guys is a free party game for friends and public lobbies. Keep names, clues, chat messages, and camera feeds appropriate for all players. Harassment, hate speech, cheating, or inappropriate camera use may result in being muted, kicked, or blocked from public rooms.</p>
        </div>
        <div className="panel glass col">
          <h3>Age &amp; Safety</h3>
          <p className="muted">By joining public voice or camera lobbies, you confirm you are at least 13 years old (or playing with a parent or guardian). You can mute, block, or report any player directly from the room.</p>
        </div>
        <div className="panel glass col">
          <h3>Availability &amp; Contact</h3>
          <p className="muted">The game is provided as-is without warranty. Features and public rooms may be updated or restarted at any time. Questions or feedback? Email <a href="mailto:support@imposterguys.com"><b>support@imposterguys.com</b></a>.</p>
        </div>
        <div><Btn onClick={() => navigate('/')}>Back home</Btn></div>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  useScene(AMBIENT);
  return (
    <div className="page scroll" style={{ animation: 'none' }}>
      <div className="content" style={{ maxWidth: 540, margin: 'auto' }}>
        <div className="panel glass col center">
          <h1 className="page-title" style={{ margin: 0 }}>404</h1>
          <h2>Page not found</h2>
          <p className="muted">That room or page doesn’t exist — maybe there’s a typo in the link.</p>
          <div className="row wrap" style={{ justifyContent: 'center', marginTop: 6 }}>
            <Btn color="pink" onClick={() => navigate('/play')}>Play a game</Btn>
            <Btn onClick={() => navigate('/')}>Back home</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
