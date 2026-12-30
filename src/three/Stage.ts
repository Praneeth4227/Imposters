import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { colorOf } from '../../shared/cosmetics';
import type { Look } from '../../shared/types';
import { faceCam } from '../lib/face';
import { settingsStore } from '../lib/store';
import { Character, toy, type Anim, type FaceSource } from './Character';
import { Show } from './Show';
import type { Shot } from '../components/Verdict';
import { World } from './World';

export interface ActorSpec {
  id: string;
  look: Look;
  name?: string;
  /** small badge in front of the name (HOST, READY, YOU…) */
  tag?: string;
  tagKind?: 'gold' | 'good' | 'pink' | 'muted';
  bubble?: string | null;
  anim?: Anim;
  /** 'local' = this device's processed camera, MediaStream = a remote player's packed face stream */
  face?: 'local' | MediaStream | null;
  dim?: boolean;
  glow?: boolean;
  glowColor?: string;
  rank?: number;
  /** turn towards this other actor (used when votes are revealed) */
  faceTo?: string | null;
}
export interface SceneSpec {
  mode: 'home' | 'solo' | 'ring' | 'ambient';
  actors: ActorSpec[];
  namesBelow?: boolean;
  focus?: string | null;
  /** where the scene centre sits on screen (0..1), for wide and tall viewports */
  frame?: { wide: [number, number]; tall: [number, number] };
  zoom?: number;
  wideZoom?: number;
  shot?: Shot;
  voting?: boolean;
  /** tall screens, home: the free strip of screen (0..1 from the top) the crew must fit inside */
  box?: { top: number; bottom: number };
  onTap?: (id: string) => void;
}

interface Slot { x: number; y: number; z: number; yaw: number; scale: number }
interface Actor {
  spec: ActorSpec;
  ch: Character;
  slot: Slot;
  pos: THREE.Vector3;
  yaw: number;
  label: HTMLDivElement;
  hit: THREE.Mesh;
  podium: THREE.Group | null;
  video: HTMLVideoElement | null;
  videoTex: THREE.Texture | null;
  /** copies each remote video frame onto a canvas (same colour path as your own face) */
  copyFrame: (() => void) | null;
  stream: MediaStream | null;
  react: { anim: Anim; until: number } | null;
}

const FOV = 34;
const TAN = Math.tan((FOV / 2) * (Math.PI / 180));
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

/** Owns the single WebGL canvas that lives behind every page and directs cast + camera. */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
  private world = new World();
  private actors = new Map<string, Actor>();
  private spec: SceneSpec = { mode: 'ambient', actors: [] };
  private modeSince = 0;
  private clock = new THREE.Timer();
  private t = 0;
  private w = 1;
  private h = 1;
  private camPos = new THREE.Vector3(0, 3, 12);
  private camTarget = new THREE.Vector3(0, 1, 0);
  private goalPos = new THREE.Vector3(0, 3, 12);
  private goalTarget = new THREE.Vector3(0, 1, 0);
  private frameNow = new THREE.Vector2(0.5, 0.5);
  private localTex: THREE.CanvasTexture;
  private localVersion = -1;
  private localSource: FaceSource;
  private pointer = new THREE.Vector2(0, 0);
  private soloYaw = 0;
  private soloVel = 0;
  private drag: { x: number; y: number; t: number; moved: boolean } | null = null;
  private podiumPool: THREE.Group[] = [];
  private beamAlphaTex: THREE.CanvasTexture | null = null;
  private sun: THREE.DirectionalLight;
  private show: Show;
  private raf = 0;
  private trickIndex = 0;
  private motionPref = matchMedia('(prefers-reduced-motion: reduce)');
  private get reduced() { return settingsStore.get().reducedMotion || this.motionPref.matches; }
  private snapped = false;
  private hitGeo = new THREE.CapsuleGeometry(0.55, 0.8, 4, 8);
  private hitMat = new THREE.MeshBasicMaterial({ visible: false });
  private unsub: () => void;
  /** sound hook, set by the app */
  onBoing: () => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private labels: HTMLDivElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.08;

    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.34;
    pm.dispose();
    this.scene.fog = new THREE.Fog('#ffd6ec', 45, 150);
    this.scene.add(this.world.group);

    const fill=new THREE.HemisphereLight('#d9f0ff', '#ffb8d8', 0.85);
    this.scene.add(fill);
    const sun = (this.sun = new THREE.DirectionalLight('#fff1dc', 3.1));
    sun.position.set(7, 9, 5);
    sun.castShadow = true;
    const mobileAuto = settingsStore.get().quality === 'auto' && matchMedia('(pointer: coarse)').matches;
    const shadowSize = mobileAuto ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.left = -9;
    sun.shadow.camera.right = 9;
    sun.shadow.camera.top = 9;
    sun.shadow.camera.bottom = -9;
    sun.shadow.camera.far = 40;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 5;
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight('#c0ebff', 2.1);
    rim.position.set(-6, 4, -6);
    this.scene.add(rim);
    this.show=new Show(this.scene,sun,fill,this.world.night);

    this.localTex = new THREE.CanvasTexture(faceCam.canvas);
    this.localTex.colorSpace = THREE.SRGBColorSpace;
    this.localSource = { kind: 'packed', texture: this.localTex, ready: () => faceCam.on };

    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVis);
    this.unsub = settingsStore.subscribe(() => this.resize());
    this.resize();
    (window as unknown as { __stage?: Stage }).__stage = this;
    this.loop();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.unsub();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVis);
    for (const a of this.actors.values()) this.dropActor(a);
    this.actors.clear();
    this.renderer.dispose();
  }

  // ---------------------------------------------------------------- public API

  apply(spec: SceneSpec) {
    if (spec.mode !== this.spec.mode) this.modeSince = this.t;
    if (spec.shot && !this.spec.shot) for (const a of this.actors.values()) a.react=null;
    const settled = this.spec.mode === 'ring' && spec.mode === 'ring' && this.t - this.modeSince > 0.6;
    this.spec = spec;
    const seen = new Set<string>();
    const slots = this.layout(spec.mode, spec.actors.length);
    spec.actors.forEach((s, i) => {
      seen.add(s.id);
      let a = this.actors.get(s.id);
      const slot = slots[i];
      if (!a) {
        const ch = new Character(s.look);
        const label = document.createElement('div');
        label.className = 'tag';
        label.innerHTML = '<div class="bubble"></div><div class="pill"><span class="badge"></span><span class="nm"></span></div>';
        this.labels.appendChild(label);
        const hit = new THREE.Mesh(this.hitGeo, this.hitMat);
        hit.position.y = 0.95;
        hit.userData.id = s.id;
        ch.root.add(hit);
        a = { spec: s, ch, slot, pos: new THREE.Vector3(slot.x, slot.y, slot.z), yaw: slot.yaw, label, hit, podium: null, video: null, videoTex: null, copyFrame: null, stream: null, react: null };
        if (settled) { // walk in from the back of the island
          a.pos.set(slot.x * 1.5, slot.y, -5.2);
        }
        ch.root.position.copy(a.pos);
        ch.root.rotation.set(0,a.yaw,0);
        this.scene.add(ch.root);
        this.actors.set(s.id, a);
        ch.root.scale.setScalar(0.01);
      } else if (!this.snapped) {
        a.pos.set(slot.x, slot.y, slot.z);
        a.ch.root.position.copy(a.pos);
      }
      a.slot = slot;
      const prev = a.spec;
      a.spec = s;
      if (JSON.stringify(prev.look) !== JSON.stringify(s.look) || prev === s) a.ch.setLook(s.look);
      this.bindFace(a);
      this.paintLabel(a);
    });
    for (const [id, a] of this.actors) if (!seen.has(id)) { this.dropActor(a); this.actors.delete(id); }
    this.assignPodiums();
    this.setCameraGoal();
    if (!this.snapped && spec.mode !== 'ambient' && spec.actors.length) {
      // first real scene: start composed instead of flying in from nowhere
      this.snapped = true;
      this.camPos.copy(this.goalPos).add(new THREE.Vector3(0, 0.6, 2.5));
      this.camTarget.copy(this.goalTarget);
      const fr = spec.frame ? (this.tall ? spec.frame.tall : spec.frame.wide) : [0.5, 0.5];
      this.frameNow.set(fr[0], fr[1]);
    }
  }

  /** One-off reaction (emotes, taps, events). */
  react(id: string, anim: Anim, secs = 1.6) {
    const a = this.actors.get(id);
    if (!a) return;
    const lines: Partial<Record<Anim,string>>={shock:'?!',laugh:'HA HA!',innocent:'Who, me?',sus:'Hmm…',nervous:'Gulp!',wave:'Hey!',facepalm:'Bruh…'};
    if (lines[anim] && !this.reduced && !this.spec.shot) {
      const pop=document.createElement('span');
      pop.className='reaction '+anim;
      pop.textContent=lines[anim]!;
      a.label.querySelector('.reaction')?.remove();
      a.label.appendChild(pop);
    }
    a.react = { anim, until: this.t + secs };
    a.ch.hop(anim === 'spin' ? 2.95 : 2.2, anim === 'spin');
  }
  hop(id: string) { this.actors.get(id)?.ch.hop(); }
  confetti(id?: string) {
    if (this.reduced) return;
    const a = id ? this.actors.get(id) : undefined;
    this.world.burst(a ? a.pos.clone() : new THREE.Vector3(0, 0.5, 0));
  }
  resetSoloYaw() { this.soloYaw = 0; this.soloVel = 0; }

  // ---------------------------------------------------------------- internals

  private get aspect() { return this.w / this.h; }
  private get tall() { return this.spec.mode === 'home' || this.spec.mode === 'solo' ? this.w <= 760 : this.aspect < 0.85; }

  private layout(mode: SceneSpec['mode'], n: number): Slot[] {
    const out: Slot[] = [];
    if (mode === 'solo') return Array.from({ length: n }, () => ({ x: 0, y: 0.22, z: 0.6, yaw: 0, scale: 1.2 }));
    if (mode === 'home') {
      for (let i = 0; i < n; i++) {
        const side = i === 0 ? 0 : i === 1 ? -1 : 1;
        out.push({ x: side * (this.tall ? 1.08 : 1.31), y: 0, z: i ? -0.38 : 0.8, yaw: -side * .16, scale: i ? 1.02 : 1.28 });
      }
      return out;
    }
    if (mode === 'ambient') {
      for (let i = 0; i < n; i++) {
        const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.5;
        out.push({ x: Math.sin(a) * 2.6, y: 0, z: Math.cos(a) * 2.2, yaw: a + Math.PI, scale: 1 });
      }
      return out;
    }
    // ring: an arc open towards the camera (wide) or stacked rows on stepped podiums (tall)
    if (this.spec.actors.some(a => a.rank !== undefined)) {
      const ordered = [...this.spec.actors].sort((a, b) => (a.rank ?? n) - (b.rank ?? n));
      const positions = Array.from({ length: n }, (_, i) => i - (n - 1) / 2).sort((a, b) => Math.abs(a) - Math.abs(b));
      return this.spec.actors.map(a => ({
        x: positions[ordered.indexOf(a)] * 1.55, y: 0.22 + Math.max(0, 4 - (a.rank ?? n)) * 0.55,
        z: 0, yaw: 0, scale: 1
      }));
    }
    if (!this.tall && n <= 5) {
      // kept inside the props round the rim, so nobody stands inside a windmill or a lollipop
      const R = 3.5;
      const step = Math.min(0.44, 2.2 / Math.max(1, n - 1));
      for (let i = 0; i < n; i++) {
        const a = (i - (n - 1) / 2) * step;
        const x = Math.sin(a) * R * 1.05;
        const z = -Math.cos(a) * R + R * 0.78;
        out.push({ x, y: 0.22, z, yaw: Math.atan2(-x * 0.55, 6 - z), scale: 1 });
      }
    } else {
      const perRow = this.perRow(n);
      const rows = Math.ceil(n / perRow);
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, n - row * perRow);
        const col = i - row * perRow;
        // back rows stand clearly higher (stepped podiums) so their heads and names show above the front row
        const x = (col - (inRow - 1) / 2) * (this.tall ? 1.18 : 1.78);
        out.push({ x, y: 0.22 + row * (this.tall ? 2.25 : 2.15), z: 0.9 - row * 1.0 + (rows - 1) * 0.4, yaw: -x * 0.06, scale: 1 });
      }
    }
    return out;
  }

  /** How many Guys stand side by side: 5-6 per row on desktop, 5 per row on phones (max 3 rows). */
  private perRow(n: number) {
    if (!this.tall) return n <= 5 ? n : n <= 10 ? Math.ceil(n / 2) : Math.min(6, Math.ceil(n / 3));
    return n <= 3 ? n : n <= 8 ? Math.ceil(n / 2) : 5;
  }

  private setCameraGoal() {
    const { mode } = this.spec;
    const zoom = (!this.tall ? this.spec.wideZoom : undefined) ?? this.spec.zoom ?? 1;
    const fit = (halfW: number, minDist: number) => Math.max(minDist, halfW / (TAN * this.aspect));
    if (mode === 'home') {
      let d = this.tall ? fit(1.62, 5.2) : fit(4.0, 7.3);
      const box = this.tall ? this.spec.box : undefined;
      if (box) {
        // the front Guy stands ~d away and is ~2.35 units tall with a hat: step back until it fits the strip
        const px = Math.max(60, (box.bottom - box.top) * this.h);
        d = Math.max(fit(1.52, 4.0), (2.45 * this.h) / (2 * TAN * px));
      }
      this.goalPos.set(0, this.tall ? 1.95 : 2.25, d * zoom + (this.tall ? 0.35 : 0.8));
      this.goalTarget.set(0, this.tall ? 1.08 : 1.2, 0);
    } else if (mode === 'solo') {
      const d = this.tall ? fit(1.25, 4.8) : 5.0;
      this.goalPos.set(0, 1.5, d * zoom + 0.6);
      this.goalTarget.set(0, 1.12, 0.6);
    } else if (mode === 'ring') {
      let halfW = 1.4, top = 2.2, zBack = 0;
      const wPad = this.tall ? 0.62 : 0.85;
      for (const a of this.actors.values()) { halfW = Math.max(halfW, Math.abs(a.slot.x) + wPad); top = Math.max(top, a.slot.y + 2.25); zBack = Math.min(zBack, a.slot.z); }
      const n = this.actors.size;
      const rows = Math.ceil(n / this.perRow(n));
      const baseMin = this.tall
        ? (n <= 5 ? 5.1 : n <= 8 ? 5.8 : n <= 12 ? 6.6 : 7.4)
        : (n <= 5 ? 4.9 : n <= 8 ? 6.2 : n <= 12 ? 7.4 : 8.6);
      const d = Math.max(top / (2 * TAN * (this.tall ? 0.72 : 0.62)), fit(halfW, baseMin)) * zoom * (1 + 0.05 * (rows - 1));
      this.goalPos.set(0, (this.tall ? 2.1 : 2.5) + top * 0.24, d + (this.tall ? 0.35 : 0.9));
      this.goalTarget.set(0, top * 0.42, zBack * 0.35);
      const box = this.spec.box;
      if (rows > 1 && box) {
        const span = Math.max(0.24, box.bottom - box.top);
        const pitch = this.tall ? 0.18 + (rows - 2) * 0.04 : 0.16 + (rows - 2) * 0.04;
        const distance = Math.max(fit(halfW, baseMin * 0.88), (top + 0.1) / (2 * TAN * span)) * zoom;
        this.goalTarget.set(0, top / 2, 0);
        this.goalPos.set(0, top / 2 + distance * Math.sin(pitch), (this.tall ? 0.8 : 1.3) + distance * Math.cos(pitch));
      }
      const f = this.spec.focus ? this.actors.get(this.spec.focus) : null;
      if (f && !this.tall && n <= 5 && !this.reduced) {
        this.goalTarget.lerp(new THREE.Vector3(f.slot.x, f.slot.y + 1, f.slot.z), 0.19);
        this.goalPos.lerp(new THREE.Vector3(f.slot.x, f.slot.y + 1.6, f.slot.z + 5), 0.12);
      }
    }
  }

  private bindFace(a: Actor) {
    const f = a.spec.face;
    if (f === 'local') {
      this.releaseVideo(a);
      a.ch.setFaceSource(this.localSource);
    } else if (f && typeof f === 'object') {
      if (a.stream !== f) {
        this.releaseVideo(a);
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.autoplay = true;
        v.setAttribute('playsinline', '');
        v.style.cssText = 'position:fixed;width:1px;height:1px;pointer-events:none;opacity:0';
        document.body.appendChild(v);
        v.srcObject = f;
        const resume = () => { if (v.srcObject && v.paused) void v.play().catch(() => {}); };
        v.onloadedmetadata = resume;
        v.oncanplay = resume;
        v.play().catch(() => {});
        // Remote faces go through a 2D canvas, exactly like your own face does. Uploading the
        // <video> straight to WebGL washes the colours out in some browsers (notably Safari).
        const cv = document.createElement('canvas');
        cv.width = 2;
        cv.height = 1;
        const cx = cv.getContext('2d')!;
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        let last = -1;
        a.copyFrame = () => {
          if (v.readyState < 2 || !v.videoWidth) return;
          const t = v.currentTime;
          if (t === last) return;
          last = t;
          if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) {
            cv.width = v.videoWidth;
            cv.height = v.videoHeight;
            tex.dispose(); // size changed: the GPU texture must be recreated
          }
          cx.drawImage(v, 0, 0);
          tex.needsUpdate = true;
        };
        a.video = v;
        a.videoTex = tex;
        a.stream = f;
        a.ch.setFaceSource({ kind: 'packed', texture: tex, ready: () => v.readyState >= 2 && v.videoWidth > 0 });
      }
    } else {
      this.releaseVideo(a);
      a.ch.setFaceSource(null);
    }
  }
  private releaseVideo(a: Actor) {
    if (a.video) { a.video.srcObject = null; a.video.remove(); a.video = null; }
    a.videoTex?.dispose();
    a.videoTex = null;
    a.copyFrame = null;
    a.stream = null;
  }

  private paintLabel(a: Actor) {
    const s = a.spec;
    const el = a.label;
    el.style.display = s.name ? '' : 'none';
    el.classList.toggle('dim', !!s.dim);
    el.classList.toggle('crowded', this.spec.mode === 'ring' && this.spec.actors.length >= 5);
    el.classList.toggle('glow', !!s.glow);
    el.classList.toggle('speaking', s.anim === 'talk');
    el.classList.toggle('locked', s.tag === 'VOTED');
    const bubble = el.children[0] as HTMLElement;
    const pill = el.children[1] as HTMLElement;
    const badge = pill.children[0] as HTMLElement;
    const nm = pill.children[1] as HTMLElement;
    if (bubble.textContent !== (s.bubble ?? '')) { bubble.textContent = s.bubble ?? ''; if (s.bubble) { bubble.classList.remove('pop'); void bubble.offsetWidth; bubble.classList.add('pop'); } }
    bubble.style.display = s.bubble ? '' : 'none';
    badge.textContent = s.tag ?? '';
    badge.style.display = s.tag ? '' : 'none';
    badge.className = `badge ${s.tagKind ?? 'gold'}`;
    nm.textContent = s.name ?? '';
    pill.style.setProperty('--c', colorOf(s.look.color).hex);
  }

  private dropActor(a: Actor) {
    this.releaseVideo(a);
    this.scene.remove(a.ch.root);
    a.ch.dispose();
    a.label.remove();
  }

  private beamTex(): THREE.CanvasTexture {
    if (this.beamAlphaTex) return this.beamAlphaTex;
    const c = document.createElement('canvas');
    c.width = 4; c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 128, 0, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.48)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 128);
    this.beamAlphaTex = new THREE.CanvasTexture(c);
    return this.beamAlphaTex;
  }

  private makePodium() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.74, 0.22, 36), toy('#ffffff'));
    base.position.y = -0.11;
    base.receiveShadow = true;
    base.castShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 10, 40), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff', emissiveIntensity: 0.5, roughness: 0.4 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.03;
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1, 28), toy('#b79bff'));
    riser.castShadow = true;
    riser.receiveShadow = true;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 0.7, 3.1, 36, 1, true),
      new THREE.MeshBasicMaterial({ map: this.beamTex(), color: '#ffffff', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    beam.position.y = 1.52;
    beam.visible = false;
    g.add(base, ring, riser, beam);
    this.scene.add(g);
    return g;
  }

  private assignPodiums() {
    const need = this.spec.mode === 'ring' || this.spec.mode === 'solo';
    let i = 0;
    for (const a of this.actors.values()) {
      if (!need) { a.podium = null; continue; }
      const p = (this.podiumPool[i] ??= this.makePodium());
      i++;
      p.visible = true;
      p.position.set(a.slot.x, a.slot.y, a.slot.z);
      p.scale.setScalar(a.slot.scale);
      const ring = p.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const col = colorOf(a.spec.look.color).hex;
      ring.material.color.set(col);
      ring.material.emissive.set(col);
      const riser = p.children[2];
      const hgt = Math.max(0, a.slot.y - 0.22);
      riser.visible = hgt > 0.01;
      riser.scale.y = hgt || 1;
      riser.position.y = -0.22 - hgt / 2;
      a.podium = p;
    }
    for (; i < this.podiumPool.length; i++) this.podiumPool[i].visible = false;
  }

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const q = settingsStore.get().quality;
    const coarse = matchMedia('(pointer: coarse)').matches;
    const dpr = q === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, q === 'high' ? 2.5 : coarse ? 1.75 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    const wasTall = this.tall;
    this.w = w;
    this.h = h;
    this.camera.aspect = w / h;
    if (wasTall !== this.tall || this.spec.mode !== 'ambient') this.apply(this.spec);
  };

  private onVis = () => {
    if (document.hidden) cancelAnimationFrame(this.raf);
    else { this.clock.update(); this.loop(); }
  };

  private onDown = (e: PointerEvent) => { this.drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false }; };
  private onMove = (e: PointerEvent) => {
    this.pointer.set((e.clientX / this.w) * 2 - 1, -(e.clientY / this.h) * 2 + 1);
    if (this.drag) {
      const dx = e.clientX - this.drag.x;
      if (Math.abs(dx) > 4) this.drag.moved = true;
      if (this.spec.mode === 'solo' && this.drag.moved) {
        this.soloVel = dx * 0.012;
        this.soloYaw += this.soloVel;
        this.drag.x = e.clientX;
      }
    }
  };
  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    if (this.spec.shot || !d || d.moved || e.timeStamp - d.t > 700) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX / this.w) * 2 - 1, -(e.clientY / this.h) * 2 + 1), this.camera);
    const hits = ray.intersectObjects([...this.actors.values()].map((a) => a.hit), false);
    const id = hits[0]?.object.userData.id as string | undefined;
    if (!id) return;
    if (this.spec.mode === 'home' || this.spec.mode === 'solo') {
      const tricks: Anim[] = ['spin', 'dance', 'celebrate', 'wave'];
      const trick = tricks[this.trickIndex++ % tricks.length];
      this.react(id, trick, trick === 'spin' ? .83 : 1.75);
    } else this.actors.get(id)?.ch.hop(3);
    this.onBoing();
    this.spec.onTap?.(id);
  };

  private v = new THREE.Vector3();
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.clock.update();
    const dt = Math.min(0.05, this.clock.getDelta());
    this.t += dt;
    const t = this.t;
    const { mode } = this.spec;

    if (faceCam.version !== this.localVersion) { this.localVersion = faceCam.version; this.localTex.needsUpdate = true; }
    for (const a of this.actors.values()) a.copyFrame?.();

    // camera
    const reduced = this.reduced;
    if (mode === 'ambient') {
      const a = reduced ? .4 : t * 0.06 + 0.4;
      this.goalPos.set(Math.sin(a) * 13, 5.2, Math.cos(a) * 13 + 1);
      this.goalTarget.set(0, 1.4, -0.5);
    }
    // gentle drifting camera on the menus only; in a game the view holds still so name tags don't wobble
    const sway = reduced || mode === 'ring' ? 0 : 1;
    this.camPos.lerp(this.goalPos, damp(4.2, dt));
    this.camTarget.lerp(this.goalTarget, damp(4.8, dt));
    const shot = this.spec.shot;
    const subject = shot ? this.actors.get(shot.subject)?.pos : undefined;
    const lens=this.camPos.clone(), target=this.camTarget.clone();
    const composition=this.frameNow.clone();
    this.show.update(shot, !!this.spec.voting && !reduced, dt,t,shot || this.spec.voting ? Array.from(this.actors.values(), a=>a.pos):[],subject,lens,target,composition,this.tall,shot?.lit?this.actors.get(shot.lit)?.pos:undefined);
    this.camera.position.copy(lens);
    this.camera.position.x += (Math.sin(t * 0.35) * 0.12 + this.pointer.x * 0.18) * sway;
    this.camera.position.y += (Math.cos(t * 0.28) * 0.06 + this.pointer.y * 0.08) * sway;
    this.camera.lookAt(target);
    const fr = this.spec.frame ? (this.tall ? this.spec.frame.tall : this.spec.frame.wide) : [0.5, 0.5];
    this.frameNow.x += (fr[0] - this.frameNow.x) * damp(4.5, dt);
    const box = mode === 'ring' && (this.tall || this.actors.size > 5) ? this.spec.box : undefined;
    const frameY = box ? (box.top + box.bottom) / 2 : fr[1];
    this.frameNow.y += (frameY - this.frameNow.y) * damp(4.5, dt);
    this.camera.setViewOffset(this.w, this.h, (0.5 - composition.x) * this.w, (0.5 - composition.y) * this.h, this.w, this.h);

    if (mode === 'solo' && !this.drag) { this.soloYaw += this.soloVel; this.soloVel *= 0.92; }

    // Keep attention on the current speaker without turning faces away from the player.
    const focus = this.spec.focus && this.actors.get(this.spec.focus);
    const speaker = focus && focus.spec.anim === 'talk' ? focus : null;
    for (const a of this.actors.values()) {
      const ch = a.ch;
      const s = a.slot;
      this.v.set(s.x, s.y, s.z).sub(a.pos);
      const dist = this.v.length();
      let anim: Anim = a.spec.anim ?? 'idle';
      let yawGoal = s.yaw;
      if (dist > 0.04) {
        const stepLen = Math.min(dist, 3.4 * dt);
        a.pos.addScaledVector(this.v.normalize(), stepLen);
        yawGoal = Math.atan2(this.v.x, this.v.z);
        anim = 'walk';
      } else {
        if (a.react) { if (t < a.react.until) anim = a.react.anim; else a.react = null; }
        const to = a.spec.faceTo ? this.actors.get(a.spec.faceTo) : null;
        if (to && to !== a) yawGoal = Math.atan2(to.pos.x - a.pos.x, to.pos.z - a.pos.z) * 0.75 + s.yaw * 0.25;
        if (mode === 'solo') yawGoal = this.soloYaw;
      }
      const isSubject=shot?.subject===a.spec.id;
      if (shot && this.show.age>=8.05) {
        if (isSubject) {
          yawGoal=0;
          if (shot.caught) anim=this.show.age<9.3?'shock':this.show.age<10.72?'nervous':this.show.age<13.04?'flail':'dizzy';
        } else if (subject) {
          yawGoal=THREE.MathUtils.clamp((subject.x-a.pos.x)*.6,-1,1);
          if (this.show.age>=10.72) anim=this.show.age<13.04?'shock':'laugh';
        }
      }
      ch.anim = anim;
      ch.lookYaw = !reduced && mode === 'home' ? THREE.MathUtils.clamp(this.pointer.x * 0.36 - s.x * 0.055, -0.34, 0.34) : 0;
      if (speaker && speaker !== a && anim === 'idle' && !reduced) {
        ch.lookYaw = THREE.MathUtils.clamp((speaker.pos.x - a.pos.x) * .22, -.52, .52);
      }
      let dy = yawGoal - a.yaw;
      if (mode !== 'solo') dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.yaw += dy * damp(mode === 'solo' ? 14 : 8, dt);
      ch.root.position.copy(a.pos);
      ch.root.rotation.set(0,a.yaw,0);
      const sc = ch.root.scale.x + (s.scale - ch.root.scale.x) * damp(9, dt);
      ch.root.scale.setScalar(sc);
      if(isSubject && shot?.caught) this.show.perform(ch.root);
      ch.update(dt, reduced);
      ch.airborne(!!isSubject && this.show.lift>0);
      const hidden=!!shot && this.show.age>=8.05;
      a.label.style.visibility=hidden?'hidden':'visible';
      if (a.podium) {
        const ring = a.podium.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
        const beam = a.podium.children[3] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined;
        const col = a.spec.glowColor ?? (a.spec.glow ? '#ffcf28' : '#7a5cff');
        ring.material.color.set(a.spec.glowColor ?? '#ffffff');
        ring.material.emissive.set(col);
        ring.material.emissiveIntensity = a.spec.glowColor
          ? 3.4 + Math.sin(t * 7) * 0.8
          : a.spec.glow ? 1.6 + Math.sin(t * 6) * 0.8 : 0.35;
        if (beam) {
          beam.visible = !!a.spec.glowColor;
          if (a.spec.glowColor) {
            beam.material.color.set(a.spec.glowColor);
            beam.material.opacity = 0.52 + Math.sin(t * 7) * 0.12;
          }
        }
        if (mode === 'solo') a.podium.rotation.y = a.yaw;
      }
      // name tag
      if (a.spec.name) {
        const emote=a.label.querySelector<HTMLElement>('.reaction');
        if(emote) {
          if(!a.react) emote.remove();
          else {
            this.v.copy(a.pos);this.v.y+=2.16*sc;this.v.project(this.camera);
            const upper=(1-this.v.y)*.5*this.h;
            this.v.copy(a.pos).project(this.camera);
            emote.style.bottom=Math.min((1-this.v.y)*.5*this.h-upper,(1-this.v.y)*.5*this.h-(this.tall?142:83))+'px';
          }
        }
        this.v.copy(a.pos);
        if (!this.spec.namesBelow) this.v.y += 1.98 * sc + (a.spec.look.hat !== 'none' ? 0.3 : 0.05);
        this.v.project(this.camera);
        const x = (this.v.x * 0.5 + 0.5) * this.w;
        const y = (-this.v.y * 0.5 + 0.5) * this.h;
        if (a.label.classList.contains('crowded')) {
          const spacing = this.tall ? 1.18 : 1.78;
          const depth = a.pos.distanceTo(this.camera.position);
          a.label.style.width = Math.max(this.tall ? 64 : 96, Math.floor(spacing * this.h / (2 * TAN * depth)) - 6) + 'px';
        } else if (a.label.style.width) a.label.style.width = '';
        const anchorY = this.spec.namesBelow ? '4px' : '-100%';
        a.label.style.transform = `translate(-50%,${anchorY}) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
        a.label.style.opacity = this.v.z < 1 ? '' : '0';
      }
    }

    // keep the space behind the title clear on the home screen
    this.world.props.visible = mode === 'ambient';
    this.world.arches.position.z = mode === 'home' && this.tall ? -4 : 0;
    this.world.foregroundClouds.visible = mode !== 'ring';
    this.world.orb.visible = mode === 'ambient';
    for (const w of [...this.world.windmills, ...this.world.islets]) w.visible = mode === 'ambient';
    this.world.update(reduced ? 0 : t, reduced ? 0 : dt);
    this.renderer.render(this.scene, this.camera);
  };

  /** Synchronously renders the current 3D stage into a 2D canvas snapshot for share cards. */
  captureSnapshot(): HTMLCanvasElement | null {
    try {
      this.renderer.render(this.scene, this.camera);
      const w = this.canvas.width;
      const h = this.canvas.height;
      if (!w || !h) return null;
      const snap = document.createElement('canvas');
      snap.width = w;
      snap.height = h;
      const ctx = snap.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(this.canvas, 0, 0);
      return snap;
    } catch {
      return null;
    }
  }
}
