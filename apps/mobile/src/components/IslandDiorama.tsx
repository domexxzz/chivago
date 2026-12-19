/**
 * Ko Sichang as a diorama, inside a WebView — and a thing you can walk with.
 *
 * WHY A WEBVIEW, FOR THE REASON `WebTerrainMap.tsx` IS ONE. Expo Go takes no
 * native module, so WebGL on a phone otherwise means expo-gl and a
 * development build: the same wall that kept MapLibre's native binding off
 * phones. `three` is already a dependency and already draws Chivar Bot on the
 * web; a browser inside a browser puts the same drawing on a phone with no
 * change to how this project is built. On the web it is an iframe.
 *
 * WHAT MAKES IT A MAP RATHER THAN A PICTURE. A drawn island with no scale and
 * no north is a poster: somebody looking at it can admire the shape and still
 * not know which way to walk. So it carries the four things a map owes a
 * person on the ground — where they are, which way north is, how far a
 * hundred metres is, and the line to where they asked to go. The roads under
 * all of it are the island's real ones, from OpenStreetMap.
 *
 * THE PAGE IS BUILT ONCE. Position changes arrive as messages, not as a new
 * page: rebuilding the HTML would reload the model and throw away the camera
 * every time the phone moved a metre.
 *
 * AN OPAQUE ORIGIN, so every URL is absolute. A WebView handed bare HTML has
 * nothing to resolve `/islands/...` against - documented in
 * `WebTerrainMap.tsx`, and otherwise the next hour of somebody's life.
 *
 * LABELS ARE HTML over the canvas, never text in the scene: Thai loses its
 * vowel and tone marks to a texture atlas, and a DOM label is a thumb-sized
 * tap target for free. docs/76 §labels.
 */

import * as React from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { color, space } from '@chivago/tokens';

import { API_BASE } from '../api/client.ts';
import { Body } from './Type.tsx';
import { coastalDriftExpired, coastalDriftExpiresIn } from './coastal-drift.ts';
import { t } from '../i18n/locale.ts';
import { toIsland } from './island-metres.ts';
import type { IslandPin, IslandQuestPin } from './island-pins.ts';

export { metresPerDegree, toIsland } from './island-metres.ts';

/**
 * three.js, from our own origin.
 *
 * IT CAME FROM A CDN AND THAT WAS THE REST OF THE WAIT. 675 KB over a fresh
 * DNS lookup and TLS handshake to a host that is not ours, before a single
 * byte of island. Served from here it rides the connection the app already
 * has open, and the version in the filename lets it be cached for a year.
 *
 * GLTFLOADER IS GONE, which is another 107 KB. It reads a format this
 * repository also WRITES (`scripts/island-terrain.mjs`), and the file it has
 * to read is one mesh with two attributes and no indices. Thirty lines below
 * do it; the general-purpose loader was carrying animation, skinning,
 * cameras, materials and a dozen extensions for a file that has none.
 */
const VENDOR = '/vendor/three-0.170.0.min.js';

/** docs/76 §camera: constrained, never free. */
export const CAMERA = {
  yaw: 8, yawRange: 35, pitch: 46, pitchMin: 24, pitchMax: 60,
  /*
    HOW CLOSE A PERSON MAY COME. docs/76 asked for 1.2 km at the near end and
    that is kept. The far end is not a number here: it is whatever distance
    frames the whole island, measured from the model when it loads (6,872 m
    for Ko Sichang, whose mesh is 2,871 by 5,976 m). There is nothing to see
    further out than the whole island, and a second island of another size
    would need a different number, which is exactly the kind of number that
    goes stale in a constant.
  */
  zoomMin: 1200,
};

/**
 * The drift sidecar, as `scripts/island-drift.mjs` writes it.
 *
 * `calibrated` and `seeding` are carried rather than dropped: they are the
 * difference between "these shores are exposed" and "there is litter here",
 * and only one of those is a thing this data may be used to say.
 */
export interface DriftFile {
  window: number;
  issued: string | null;
  calibrated: boolean | null;
  seeding: string | null;
  max: number;
  segments: { id: number; count: number; path: [number, number][] }[];
}

export interface DriftMessage {
  type: 'drift';
  max: number;
  segments: { count: number; path: [number, number][] }[];
  title: string;
  note: string;
}

/**
 * What the island page is told about the drift band.
 *
 * AN EXPIRED RUN DRAWS NOTHING, here as on the Map screen: a run is a
 * statement about one tide and one wind, and past its window it describes a
 * different sea. An empty band is how the page is told to drop the mesh and
 * hide the button, so the same message also takes back a run that was
 * current when it was sent.
 */
export function dioramaDriftMessage(
  drift: DriftFile | null, island: string, now: number = Date.now(),
): DriftMessage {
  if (!drift?.segments?.length || coastalDriftExpired(drift, now)) {
    return { type: 'drift', max: 0, segments: [], title: '', note: '' };
  }
  const segments = drift.segments
    .map((seg) => ({
      count: seg.count,
      path: seg.path
        .map(([lng, lat]) => toIsland(island, lng, lat))
        .filter((q): q is [number, number] => q !== null),
    }))
    .filter((seg) => seg.path.length > 1);
  /*
    THE SENTENCE IS PART OF THE DATA, not a caption somebody may forget to
    update. "calibrated: false" and a uniform seeding with no observed
    debris are carried in the file, and they are what makes the honest
    wording the only wording available here.
  */
  const issued = (drift.issued ?? '').slice(0, 16).replace('T', ' ');
  return {
    type: 'drift',
    max: drift.max,
    segments,
    title: t({
      en: `Where drifting things land first · ${drift.window}h`,
      th: `ฝั่งที่ของลอยจะถึงก่อน · ${drift.window} ชม.`,
      zh: `漂流物最先靠岸处 · ${drift.window}小时`,
    }),
    note: t({
      en: `Model, not a litter count. Uncalibrated. Issued ${issued}`,
      th: `เป็นแบบจำลอง ไม่ใช่การนับขยะ ยังไม่สอบเทียบ · ออก ${issued}`,
      zh: `模型推算，非垃圾计数，未经校准 · ${issued}`,
    }),
  };
}

export interface IslandDioramaProps {
  island?: string;
  height: number;
  /** Where the phone says it is. Drawn as a standing marker. */
  here?: { lat: number; lng: number } | null;
  /** The route the map is already showing, as [lng, lat] pairs. */
  route?: [number, number][] | null;
  /** The names on the island: places, or quests, never both. */
  pins: readonly (IslandPin | IslandQuestPin)[];
  kind: 'places' | 'quests';
  /** The pin whose card is open. The island turns to it. */
  selectedId?: string | null;
  /** A name was tapped, or - with null - the water was, or the whole island asked for. */
  onSelect?: (id: string | null) => void;
  /** Screen covered by the app's own bar and sheet, which nothing here may sit under. */
  inset?: { top: number; bottom: number };
  /** The button that draws the drift band. Off on the tab, which has its own chip for it. */
  showDrift?: boolean;
  /** The island could not be drawn, so something else has to be. */
  onFail?: () => void;
}

/**
 * Where the island's own files are asked for.
 *
 * `/islands/` and `/vendor/` are static assets served beside the web build in
 * every deployment, so ON THE WEB the page needs no host at all - a relative
 * path resolves against whatever origin served the page, which is right for
 * the live site and right for the demo without either knowing its own name.
 *
 * ON NATIVE there is no origin to be relative to: the WebView is handed bare
 * HTML with no document url, so only an absolute host will do, and that is
 * the API.
 *
 * This was `API_BASE` for both. The public demo is built with
 * EXPO_PUBLIC_API_URL=http://localhost:8787 - its in-process server answers
 * the APP's calls from a snapshot - and the island page is not the app: it
 * runs in an iframe of its own, whose requests that server never sees. So the
 * demo asked the VISITOR'S OWN MACHINE for a megabyte of island, and the link
 * a judge opens had never once shown the island to anybody.
 */
export const pageBase = (os: string, apiBase: string): string => (os === 'web' ? '' : apiBase);

export function dioramaPage(island: string, base: string): string {
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
  :root{--top:0px;--bottom:0px}
  html,body{margin:0;padding:0;height:100%;width:100%;overflow:hidden;background:${color.brand};
    font-family:'Noto Sans Thai','Leelawadee UI',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
  canvas{display:block;touch-action:none}
  #labels{position:absolute;inset:0;pointer-events:none}
  /*
    A REAL BUTTON, 36 px to look at and 44 to press: the ring around it is part
    of the target, so a thumb that lands on the edge of a name still opens it.
  */
  .lab{position:absolute;transform:translate(-50%,-100%);pointer-events:auto;cursor:pointer;
    box-sizing:border-box;height:36px;padding:0 13px;border:0;border-radius:999px;margin:0;
    background:#fff;color:#13242e;font:inherit;font-size:14px;font-weight:700;line-height:36px;
    box-shadow:0 2px 6px rgba(0,0,0,.28);white-space:nowrap;-webkit-tap-highlight-color:transparent}
  .lab::before{content:'';position:absolute;inset:-4px}
  .lab.on{background:${color.brandDeep};color:#fff;z-index:2}
  /*
    LEADERS ARE SVG, not divs. A div leader can only be a vertical bar, which
    is why the first version could only ever push names straight down - and on
    an island whose places cluster, straight down marches them off the land.
    A line can point anywhere, so the name can go wherever there is room.
    #leads sits BEFORE #labels, so each pill covers the end of its own line.
  */
  /* Sized in words: an svg given only inset:0 stays 300x150, and every line below that was cut off. */
  #leads{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  #leads line{stroke:#fff;stroke-width:2.5}
  /*
    THE DOT IS THE PLACE. The pill is only its name, and a name that has been
    nudged aside to stay readable no longer says where anything is. The dot
    never moves, the leader joins the two, and together they can be trusted.
  */
  .dot{position:absolute;box-sizing:border-box;width:16px;height:16px;border-radius:999px;transform:translate(-50%,-50%);
    background:${color.brand};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);pointer-events:none}
  .dot.on{width:24px;height:24px;border-width:4px;background:${color.brandDeep};z-index:2}
  .dot.spot{width:12px;height:12px;border-width:2px}
  /* Quests are another colour as well as another view, so neither is mistaken for the other. */
  body.quests .dot{background:#C2410C}
  body.quests .lab.on{background:#9A3412}
  /* North, and how far a hundred metres is. A drawn island owes both. */
  #rose{position:absolute;left:12px;top:calc(var(--top) + 12px);width:46px;height:46px;border-radius:999px;
    background:rgba(255,255,255,.92);box-shadow:0 2px 6px rgba(0,0,0,.2)}
  #rose svg{display:block}
  #scale{position:absolute;left:68px;bottom:calc(var(--bottom) + 12px);color:#fff;font-size:11px;font-weight:600;
    text-shadow:0 1px 3px rgba(0,0,0,.5)}
  #scale .bar{height:3px;background:#fff;border-radius:2px;margin-bottom:3px;
    box-shadow:0 1px 3px rgba(0,0,0,.4)}
  /*
    PINCH IS INVISIBLE. This map lives in a 320 px band inside a page that
    scrolls, where a two-finger gesture is neither obvious nor comfortable,
    so the two things it does are also buttons. They are the reason zoom can
    be found at all, and the only way to work it with one hand on a phone.
  */
  /*
    ONE CONTROL THAT IS ALSO THE LEGEND. A band of colour along a coast says
    nothing on its own, and a legend somebody has to go and find says very
    little more. The button that turns the drift on carries the sentence
    describing what it is, so the claim and the thing claimed arrive together.
  */
  /*
    BOTTOM LEFT, ABOVE THE SCALE. It was top right, where the app floats a
    weather card over the first thirty pixels of this page and cut the
    control's first line in half - which is only visible from outside the
    iframe, so the page could never have known.
  */
  #drift{position:absolute;left:68px;bottom:calc(var(--bottom) + 40px);max-width:60%;border:0;cursor:pointer;
    border-radius:14px;padding:7px 11px;text-align:left;font:inherit;
    background:rgba(255,255,255,.92);box-shadow:0 2px 6px rgba(0,0,0,.2);
    color:#13242e;font-size:12px;font-weight:600;line-height:1.35;
    -webkit-tap-highlight-color:transparent}
  #drift small{display:block;font-weight:500;font-size:11px;color:#4E6B7A;margin-top:2px}
  /* The control wears the high end of the ramp, so the button and the band
     are visibly the same statement rather than two unrelated decorations. */
  #drift[aria-pressed="true"]{background:#A21CAF;color:#fff}
  #drift[aria-pressed="true"] small{color:#F5D0FE}
  /* On the left: the right edge is where Chivar Bot floats, over whatever is there. */
  #zoom{position:absolute;left:12px;bottom:calc(var(--bottom) + 12px);display:flex;flex-direction:column;gap:6px}
  #zoom button{width:44px;height:44px;border:0;border-radius:999px;cursor:pointer;
    background:rgba(255,255,255,.92);box-shadow:0 2px 6px rgba(0,0,0,.2);
    color:#13242e;font-size:22px;font-weight:600;line-height:1;padding:0;
    display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}
  #zoom button[hidden]{display:none}
  #zoom button:disabled{opacity:.4;cursor:default}
  #fail{position:absolute;inset:0;display:none;align-items:center;justify-content:center;
    color:#fff;font-size:13px;text-align:center;padding:0 24px}
</style>
</head><body>
<svg id="leads"></svg>
<div id="labels"></div>
<button id="drift" type="button" aria-pressed="false"></button>
<div id="zoom">
  <button id="whole" type="button" aria-label="Whole island" hidden>⤢</button>
  <button id="zoomIn" type="button" aria-label="Zoom in">+</button>
  <button id="zoomOut" type="button" aria-label="Zoom out">−</button>
</div>
<div id="rose"><svg width="46" height="46" viewBox="0 0 46 46">
  <g id="needle" transform="translate(23,23)">
    <polygon points="0,-15 5,3 0,0 -5,3" fill="#C4452B"></polygon>
    <polygon points="0,15 5,-3 0,0 -5,-3" fill="#9AA3A8"></polygon>
  </g>
  <text x="23" y="11" text-anchor="middle" font-size="9" font-weight="700" fill="#13242e">N</text>
</svg></div>
<div id="scale"><div class="bar" style="width:60px"></div><span id="scaleText">—</span></div>
<div id="fail"></div>
<script>
  /*
    THE ISLAND STARTS DOWNLOADING BEFORE three DOES, and this is worth more
    than either file's size.

    A module import blocks the module body, so the page was doing this in
    series: fetch 675 KB of three, parse it, and only then ask for the 602 KB
    island. Two downloads that have nothing to say to each other were waiting
    for one another - on a phone that is the difference between one wait and
    two. This is a classic script on purpose: it runs the moment the parser
    reaches it, while the module below is still being fetched.
  */
  window.__t0 = Date.now();
  /*
    A WATCHDOG, because the failure that cost today could not speak.

    If the module script itself is refused - a CORS header missing, a file
    404, a parse error - none of the code below ever runs, so none of it can
    say so. The page just waits. This is the only line guaranteed to execute,
    so it is the one that has to notice the silence.
  */
  window.__say = function (m) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); return; } catch (e) {}
    try { window.parent.postMessage(JSON.stringify(m), '*'); } catch (e) {}
  };
  window.addEventListener('error', function (e) {
    window.__say({ type: 'error', why: 'script: ' + (e.message || 'failed to load') });
  }, true);
  setTimeout(function () {
    if (!window.__started) {
      window.__say({ type: 'error', why: 'the island did not start in 10 seconds' });
    }
  }, 10000);
  window.__island = Promise.all([
    fetch('${base}/islands/${island}.glb').then(function (r) {
      if (!r.ok) throw new Error('glb ' + r.status);
      return r.arrayBuffer();
    }),
    fetch('${base}/islands/${island}.anchors.json')
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; }),
  ]);
</script>
<script type="module">
import * as THREE from '${base}${VENDOR}';

/*
  WHERE THE TIME GOES, reported rather than guessed.

  Three rounds of this were spent making files smaller on the theory that
  size was the wait. It helped, and the answer stayed "still slow", because
  nothing here can open a browser and nobody could see which leg was long.
  The page times its own four legs and says so; the overlay shows them while
  it waits. A number from the phone that is slow beats an hour of reasoning
  about a phone that is not here.
*/
const tick = (what) => post({ type: 'tick', what, ms: Date.now() - window.__t0 });
const post = (m) => {
  try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); return; } catch (e) {}
  try { window.parent.postMessage(JSON.stringify(m), '*'); } catch (e) {}
};
const fail = (why) => {
  const el = document.getElementById('fail');
  el.style.display = 'flex';
  el.textContent = why;
  post({ type: 'error', why });
};

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
/*
  THE SKY IS NOT THE SEA. Both were the brand blue, the same flat value, so
  NO BACKTICKS IN HERE: this whole program is a template literal in the
  .tsx that builds it, and one in a comment ends the string early.
  there was no horizon: the island sat on a single sheet of colour like a
  sticker. The sky keeps the brand; the water is drawn below.
*/
scene.background = new THREE.Color('${color.brand}');

/* docs/76 §light: one warm sun, a cool sky, the sea bouncing up. */
const az = 135 * Math.PI / 180, el = 48 * Math.PI / 180;
const sun = new THREE.DirectionalLight(0xfff0d2, 2.0);
sun.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(5000);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xa8c8e8, 0x3e8fc4, 1.05));

/*
  THE SEA IS NOT ONE COLOUR, and it was: a 60,000-unit plane of flat brand
  blue under a background of the same flat brand blue, in an unlit material.
  Real water round an island goes pale over the shelf and dark as it drops
  away, and that shading is most of what tells an eye the island is IN
  something rather than ON something.

  Drawn on a canvas rather than fetched: this runs in a WebView with an
  opaque origin (see the CORS note in public/_headers), the page already
  costs 649 KB of island, and a radial gradient is four stops of arithmetic.
  The island is about 6,000 units across on a 60,000-unit plane, so it
  covers the middle tenth - which is why the pale water is spent inside the
  first stop and the rest of the plane goes deep.

  Unlit still, as it was: the gradient IS the shading, and letting
  the sun fall on a flat plane as well would put a bright smear across one
  half of it.
*/
const seaTexture = (() => {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grd = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grd.addColorStop(0, '#2ba3d6');
  grd.addColorStop(0.08, '${color.brand}');
  grd.addColorStop(0.3, '#0a5b8c');
  grd.addColorStop(1, '#063e63');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();

const sea = new THREE.Mesh(
  new THREE.PlaneGeometry(60000, 60000),
  new THREE.MeshBasicMaterial({ map: seaTexture }),
);
sea.rotation.x = -Math.PI / 2;
sea.position.y = -2;
scene.add(sea);

const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 10, 80000);
const target = new THREE.Vector3();
/* The middle of the island, and what the app covers of this page. */
const home = new THREE.Vector3();
let inset = { top: 0, bottom: 0 };
/* Where the camera is being taken, when a name was tapped. */
let flight = null;
/* Pixels between the island's middle and its model's, at the whole-island view. */
let lean = { x: 0, y: 0 };
let yaw = ${CAMERA.yaw}, pitch = ${CAMERA.pitch}, distance = 1;
const yaw0 = ${CAMERA.yaw};
/* Set from the model once it is measured; until then there is nothing to zoom. */
let near = ${CAMERA.zoomMin}, far = 1;
const zoomIn = document.getElementById('zoomIn');
const zoomOut = document.getElementById('zoomOut');
const whole = document.getElementById('whole');
const isWhole = () => distance >= far * 0.97;
function dolly(to) {
  const next = Math.min(far, Math.max(near, to));
  /* Backing off brings the island back to the middle, however far it was moved. */
  if (next > distance && far > distance) target.lerp(home, (next - distance) / (far - distance));
  distance = next;
  whole.hidden = isWhole();
  /*
    A control that cannot do anything says so. Both ends of this range are
    reachable in a few taps, and a + that keeps looking live at the closest
    the island has to offer is a small lie told repeatedly.
  */
  zoomIn.disabled = distance <= near + 1;
  zoomOut.disabled = distance >= far - 1;
}

/*
  THE FREE PART OF THE SCREEN IS THE SCREEN. The app lays a bar over the top
  of this page and a sheet over the bottom, and the island was centred as if
  neither were there - so its south end and both zoom buttons were under the
  sheet. The view is shifted to the middle of what can be seen.
*/
const freeMiddle = () => (inset.top + window.innerHeight - inset.bottom) / 2;
function shift(leanBy) {
  const w = window.innerWidth, h = window.innerHeight;
  camera.setViewOffset(w, h, lean.x * leanBy, lean.y * leanBy + (h / 2 - freeMiddle()), w, h);
}
function place() {
  shift(far > near ? Math.max(0, (distance - near) / (far - near)) : 1);
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
  camera.position.set(
    target.x + Math.sin(y) * Math.cos(p) * distance,
    target.y + Math.sin(p) * distance,
    target.z + Math.cos(y) * Math.cos(p) * distance,
  );
  camera.lookAt(target);
}

/*
  As close as the whole island allows, measured from its own outline: the
  distance is whatever makes it fill the free part of the screen.
*/
let outline = [];
/* Names hold still during a gesture; after one, each may move back beside its own dot. */
const resettle = () => { for (const a of pins) a.spot = null; };
function frameIsland() {
  if (!outline.length) return;
  const wasWhole = isWhole();
  const held = { yaw, pitch, distance, at: target.clone() };
  yaw = ${CAMERA.yaw}; pitch = ${CAMERA.pitch}; target.copy(home); lean = { x: 0, y: 0 };
  const w = window.innerWidth, h = window.innerHeight;
  const room = { w: w - 24, h: Math.max(120, h - inset.top - inset.bottom - 36) };
  const boundsAt = (d) => {
    distance = d; place(); camera.updateMatrixWorld();
    const b = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
    for (const p of outline) {
      const v = p.clone().project(camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      b.l = Math.min(b.l, x); b.r = Math.max(b.r, x); b.t = Math.min(b.t, y); b.b = Math.max(b.b, y);
    }
    return b;
  };
  let lo = 3000, hi = 60000;
  for (let i = 0; i < 18; i += 1) {
    const mid = (lo + hi) / 2, b = boundsAt(mid);
    if (b.r - b.l <= room.w && b.b - b.t <= room.h) hi = mid; else lo = mid;
  }
  const b = boundsAt(hi);
  far = hi;
  lean = { x: (b.l + b.r) / 2 - w / 2, y: (b.t + b.b) / 2 - freeMiddle() };
  yaw = held.yaw; pitch = held.pitch; target.copy(held.at); distance = held.distance;
  dolly(wasWhole ? far : held.distance);
  /* On its way out when the sheet changed height: out is somewhere else now. */
  if (flight && flight.whole) flight.distance = far;
  resettle();
}

/* The ground under a point, read off the model rather than guessed. */
const ray = new THREE.Raycaster();
const DOWN = new THREE.Vector3(0, -1, 0);
let island = null;
function groundAt(x, z, fallback = 0) {
  if (!island) return fallback;
  ray.set(new THREE.Vector3(x, 4000, z), DOWN);
  const hit = ray.intersectObject(island, true)[0];
  return hit ? hit.point.y : fallback;
}

/* Where the phone says it is: a post with a disc, so it reads from above. */
const hereGroup = new THREE.Group();
hereGroup.visible = false;
const hereColour = new THREE.MeshBasicMaterial({ color: 0x0077b6 });
const post1 = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 90, 8), hereColour);
post1.position.y = 45;
const head = new THREE.Mesh(new THREE.SphereGeometry(14, 12, 10), hereColour);
head.position.y = 100;
const ring = new THREE.Mesh(
  new THREE.RingGeometry(26, 36, 24),
  new THREE.MeshBasicMaterial({ color: 0x0077b6, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 3;
hereGroup.add(post1, head, ring);
scene.add(hereGroup);

/* The route, as a ribbon just above the ground it follows. */
let routeMesh = null;
function drawRoute(points) {
  if (routeMesh) { scene.remove(routeMesh); routeMesh.geometry.dispose(); routeMesh = null; }
  if (!points || points.length < 2) return;
  const half = 9;
  const pos = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i], b = points[i + 1];
    const ay = groundAt(a[0], a[1]) + 6, by = groundAt(b[0], b[1]) + 6;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * half, nz = (dx / len) * half;
    const p1 = [a[0] - nx, ay, a[1] - nz], p2 = [b[0] - nx, by, b[1] - nz];
    const p3 = [b[0] + nx, by, b[1] + nz], p4 = [a[0] + nx, ay, a[1] + nz];
    pos.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  routeMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0xf26430, side: THREE.DoubleSide, transparent: true, opacity: 0.95,
  }));
  scene.add(routeMesh);
}

/*
  WHERE THINGS ADRIFT WOULD COME ASHORE FIRST - and nothing more than that.

  Forty-three segments of about 430 m, each coloured by how many of the
  model's particles first touched land there. The model seeds a uniform grid
  offshore with no observed debris, and reports itself uncalibrated, so this
  is a shape of exposure, not a count of rubbish on a beach. The segments
  nothing reached are drawn faintly rather than left out, because a shore the
  model says is clear is an answer too, and a band that only appears where the
  number is high looks like evidence of the thing it cannot measure.
*/
let driftMesh = null;
const driftColour = (t) => {
  /*
    Fuchsia, after indigo failed for a reason worth writing down.

    The first choice was indigo, picked by reasoning about meaning: the route
    is orange, red reads as danger, and this dataset cannot support an alarm.
    All true, and all beside the point - THE BAND IS DRAWN ON THE SEA, and the
    sea is blue. A blue-violet line on blue water is very nearly nothing at
    all, which is what it looked like. Fuchsia is the colour here because it
    is none of the three things already on screen: not the blue water, not the
    green hill, not the orange route. It reads as a layer somebody added,
    which is exactly what it is, and it is not a hazard colour.

    THE ALPHA CARRIES MOST OF THE SIGNAL, not the hue. Twenty-one of the
    forty-three segments were reached by nothing, and at a flat opacity those
    twenty-one were the loudest thing on the coast - a pale ring all the way
    round the island that looked like surf, and buried the four shores the
    model actually points at. They are still drawn, because a shore the model
    says is clear is an answer; they are drawn as a whisper.
  */
  const lo = [0.961, 0.816, 0.996], hi = [0.753, 0.149, 0.827];
  return [
    lo[0] + (hi[0] - lo[0]) * t,
    lo[1] + (hi[1] - lo[1]) * t,
    lo[2] + (hi[2] - lo[2]) * t,
    0.2 + 0.72 * t,
  ];
};
function drawDrift(segments, max) {
  if (driftMesh) { scene.remove(driftMesh); driftMesh.geometry.dispose(); driftMesh = null; }
  if (!segments || !segments.length) return;
  const pos = [], col = [], half = 46;
  for (const seg of segments) {
    const path = seg.path;
    if (!path || path.length < 2) continue;
    const t = max > 0 ? Math.min(1, seg.count / max) : 0;
    const c = driftColour(t);
    for (let i = 0; i + 1 < path.length; i += 1) {
      const a = path[i], b = path[i + 1];
      /* Just above the water, not on the hill behind it. */
      const ay = Math.max(groundAt(a[0], a[1]), 0) + 5;
      const by = Math.max(groundAt(b[0], b[1]), 0) + 5;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * half, nz = (dx / len) * half;
      pos.push(
        a[0] - nx, ay, a[1] - nz, b[0] - nx, by, b[1] - nz, b[0] + nx, by, b[1] + nz,
        a[0] - nx, ay, a[1] - nz, b[0] + nx, by, b[1] + nz, a[0] + nx, ay, a[1] + nz,
      );
      for (let k = 0; k < 6; k += 1) col.push(c[0], c[1], c[2], c[3]);
    }
  }
  if (!pos.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  /* Four components: three.js reads an alpha channel off a vec4 colour. */
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  driftMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false,
  }));
  driftMesh.visible = false;
  scene.add(driftMesh);
}

/* Landmarks the model was built with, by id: their height is the roof, not the ground. */
const built = new Map();
let pins = [];
let chosen = null;
/* How many names the whole island carries. Closer in, as many as fit. */
const NAMES_FROM_AFAR = 8;
const labels = document.getElementById('labels');
const leads = document.getElementById('leads');
const needle = document.getElementById('needle');
const scaleBar = document.querySelector('#scale .bar');
const scaleText = document.getElementById('scaleText');

/* A scale bar earns its place only if it is honest at the current camera. */
function updateScale() {
  const a = new THREE.Vector3(target.x, target.y, target.z).project(camera);
  const b = new THREE.Vector3(target.x + 100, target.y, target.z).project(camera);
  const pxPer100 = Math.abs(b.x - a.x) * window.innerWidth * 0.5;
  if (!isFinite(pxPer100) || pxPer100 <= 0) return;
  const steps = [50, 100, 200, 500, 1000];
  let metres = steps[0];
  for (const s of steps) if ((pxPer100 / 100) * s < 120) metres = s;
  scaleBar.style.width = Math.round((pxPer100 / 100) * metres) + 'px';
  scaleText.textContent = metres >= 1000 ? (metres / 1000) + ' km' : metres + ' m';
}

/* Towards the tapped name, a little each frame; at once for anyone who asked for no motion. */
const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function fly() {
  if (!flight) return;
  const k = still ? 1 : 0.16;
  target.lerp(flight.at, k);
  distance += (flight.distance - distance) * k;
  if (Math.abs(flight.distance - distance) < 4 && target.distanceTo(flight.at) < 4) {
    target.copy(flight.at); distance = flight.distance; flight = null;
    resettle();
  }
  zoomIn.disabled = distance <= near + 1;
  zoomOut.disabled = distance >= far - 1;
  whole.hidden = isWhole();
}

function draw() {
  fly();
  place();
  renderer.render(scene, camera);
  needle.setAttribute('transform', 'translate(23,23) rotate(' + (-yaw) + ')');
  updateScale();

  const top = inset.top + 4, foot = window.innerHeight - inset.bottom - 4;
  const at = (world) => {
    const v = world.clone().project(camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, z: v.z };
  };
  const visible = (s) => s.z < 1 && s.x > 8 && s.x < window.innerWidth - 8 && s.y > top && s.y < foot;

  /*
    THE APP'S ORDER DECIDES WHO IS NAMED. It was the seven nearest the camera,
    which on a tilted island is the seven furthest south: the pier everybody
    lands at and the shrine on the hill were never among them.
  */
  const shown = pins
    .map((a) => ({ a, ...at(a.world) }))
    .filter(visible)
    .sort((m, n) => (n.a.id === chosen) - (m.a.id === chosen))
    .slice(0, isWhole() ? NAMES_FROM_AFAR : pins.length);

  /*
    HIDDEN WITH visibility, NOT display. A display:none element measures 0
    wide, and the spacing below needs every pill's real width.
  */
  for (const a of pins) {
    for (const e of [a.el, a.lead, a.dot, ...a.spots.map((q) => q.dot)]) e.style.visibility = 'hidden';
  }

  const placed = [];
  const H = 36;
  /*
    WHERE A NAME MAY GO, nearest first: over its dot, beside it, under it,
    then a step further each way. Offsets are to the middle of the pill's foot.
  */
  const spotsFor = (w) => {
    const side = w / 2 + 14;
    return [
      [0, -14], [side, 18], [-side, 18], [0, 50],
      [side, -18], [-side, -18], [side, 54], [-side, 54],
      [0, -54], [0, 90], [side, -58], [-side, -58], [side, 94], [-side, 94],
      [side + 40, 18], [-side - 40, 18], [0, -94], [0, 130],
    ];
  };
  for (const s of shown) {
    const w = s.a.el.offsetWidth || 110;
    const fits = (spot) => {
      const cx = s.x + spot[0], cy = s.y + spot[1];
      if (cx - w / 2 < 6 || cx + w / 2 > window.innerWidth - 6 || cy - H < top || cy > foot) return false;
      if (placed.some((q) => Math.abs(q.x - cx) < (q.w + w) / 2 + 8 && Math.abs(q.y - cy) < H + 8)) return false;
      /* A name may cover sea or hillside. It may not cover another name's place. */
      return !shown.some((q) => Math.abs(q.x - cx) < w / 2 + 9 && q.y > cy - H - 9 && q.y < cy + 9);
    };
    /* The spot it already has comes first, so names hold still while the island turns. */
    const spot = [...(s.a.spot ? [s.a.spot] : []), ...spotsFor(w)].find(fits) || null;
    s.a.spot = spot;
    /*
      NO ROOM IS AN ANSWER. A dot without a name is a question the map will
      not answer, and a name on top of another is worse. Both wait until
      somebody comes closer; every place is in the list under the map.
    */
    if (!spot) continue;
    const x = s.x + spot[0], y = s.y + spot[1];
    placed.push({ x, y, w });
    const put = (e, px, py) => { e.style.visibility = 'visible'; e.style.left = px + 'px'; e.style.top = py + 'px'; };
    put(s.a.dot, s.x, s.y);
    put(s.a.el, x, y);
    for (const q of s.a.spots) { const p = at(q.world); if (visible(p)) put(q.dot, p.x, p.y); }
    s.a.lead.style.visibility = 'visible';
    s.a.lead.setAttribute('x1', s.x);
    s.a.lead.setAttribute('y1', s.y);
    s.a.lead.setAttribute('x2', x);
    s.a.lead.setAttribute('y2', y - H / 2);
  }
  requestAnimationFrame(draw);
}

let dragging = null;
/* Movement under this many pixels is a tap, not a drag. */
const SLOP = 6;
const down = (x, y) => { flight = null; dragging = { x, y, yaw, pitch, at: target.clone(), moved: false }; };
const box = new THREE.Box3();
const turn = (to) => Math.max(yaw0 - ${CAMERA.yawRange}, Math.min(yaw0 + ${CAMERA.yawRange}, to));
const move = (x, y) => {
  if (!dragging) return;
  const dx = x - dragging.x, dy = y - dragging.y;
  if (!dragging.moved && Math.hypot(dx, dy) < SLOP) return;
  dragging.moved = true;
  if (isWhole()) {
    yaw = turn(dragging.yaw - dx * 0.22);
    pitch = Math.max(${CAMERA.pitchMin}, Math.min(${CAMERA.pitchMax}, dragging.pitch + dy * 0.16));
    return;
  }
  /* The ground stays under the finger: metres to a pixel at this distance, longer up the slope. */
  const perPx = 2 * Math.tan(camera.fov * Math.PI / 360) * distance / window.innerHeight;
  const a = yaw * Math.PI / 180, up = dy * perPx / Math.sin(pitch * Math.PI / 180), across = -dx * perPx;
  target.x = Math.max(box.min.x, Math.min(box.max.x, dragging.at.x + across * Math.cos(a) - up * Math.sin(a)));
  target.z = Math.max(box.min.z, Math.min(box.max.z, dragging.at.z - across * Math.sin(a) - up * Math.cos(a)));
};
const up = () => {
  /* The water was tapped: put the open card away. */
  if (dragging && !dragging.moved && chosen) post({ type: 'select', id: null });
  dragging = null;
};

/*
  ONE FINGER MOVES THE MAP, TWO BRING IT CLOSER AND TURN IT.

  One finger only ever turned the island, which is not what a finger does on
  any other map, and it meant the camera could close in on the middle and
  nowhere else. With the whole island showing there is nowhere to move to, so
  there one finger still turns it.

  Pointer events carry mouse, pen and every finger down the same path, so
  both gestures are decided by how many are on the glass rather than by
  guessing at the device. The map of live pointers is the whole of that
  decision.
*/
const touching = new Map();
let pinching = null;
const spread = () => {
  const two = [...touching.values()];
  return Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y);
};
const twist = () => {
  const two = [...touching.values()];
  return Math.atan2(two[1].y - two[0].y, two[1].x - two[0].x) * 180 / Math.PI;
};

renderer.domElement.addEventListener('pointerdown', (e) => {
  touching.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touching.size === 2) {
    /* A second finger ends the turn it interrupted rather than fighting it. */
    dragging = null;
    flight = null;
    pinching = { spread: spread(), distance, twist: twist(), yaw };
  } else if (touching.size === 1) {
    down(e.clientX, e.clientY);
  }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!touching.has(e.pointerId)) return;
  touching.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touching.size === 2 && pinching) {
    const now = spread();
    /* Fingers apart means closer in, which is why the ratio is this way up. */
    if (now > 0) dolly(pinching.distance * (pinching.spread / now));
    const by = ((twist() - pinching.twist + 540) % 360) - 180;
    yaw = turn(pinching.yaw + by);
  } else if (touching.size === 1) {
    move(e.clientX, e.clientY);
  }
});
const lift = (e) => {
  touching.delete(e.pointerId);
  if (touching.size < 2) pinching = null;
  if (touching.size === 1) {
    /*
      ONE FINGER LEFT AFTER A PINCH starts a NEW turn from where it is.
      Without this the drag still holds the yaw and the position it was given
      before the pinch, and the island jumps the moment the other finger
      leaves - which is the most common way a two-gesture map feels broken.
    */
    const rest = [...touching.values()][0];
    down(rest.x, rest.y);
    dragging.moved = true;
  }
  if (touching.size === 0) { up(); resettle(); }
};
renderer.domElement.addEventListener('pointerup', lift);
renderer.domElement.addEventListener('pointercancel', (e) => { if (dragging) dragging.moved = true; lift(e); });
/* A pointer that leaves the canvas still ends, or the island keeps turning. */
window.addEventListener('pointerup', lift);

/* A trackpad or a wheel, for everyone not on a phone. */
renderer.domElement.addEventListener('wheel', (e) => {
  e.preventDefault();
  flight = null;
  dolly(distance * Math.exp(e.deltaY * 0.0012));
}, { passive: false });

/* And the buttons, a third of the way in or out per press. */
zoomIn.addEventListener('click', () => { flight = null; dolly(distance * 0.7); resettle(); });
zoomOut.addEventListener('click', () => { flight = null; dolly(distance / 0.7); resettle(); });
whole.addEventListener('click', () => {
  flight = { at: home.clone(), distance: far, whole: true };
  if (chosen) post({ type: 'select', id: null });
});
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  frameIsland();
});

/*
  The page is built once and told things afterwards. Rebuilding the HTML to
  move a dot would reload a megabyte of island and throw away whatever angle
  somebody had turned it to.
*/
let pending = { here: null, route: null, pins: null, drift: null };
const mark = (a) => { a.el.classList.toggle('on', a.id === chosen); a.dot.classList.toggle('on', a.id === chosen); };
const driftBtn = document.getElementById('drift');
let driftOn = false;
let driftOffered = false;
const paintDrift = () => {
  driftBtn.setAttribute('aria-pressed', String(driftOn));
  if (driftMesh) driftMesh.visible = driftOn;
};
driftBtn.addEventListener('click', () => { driftOn = !driftOn; paintDrift(); });
driftBtn.style.display = 'none';
window.__chivago = {
  setHere(x, z) {
    if (x === null || x === undefined) { hereGroup.visible = false; return; }
    pending.here = [x, z];
    hereGroup.position.set(x, groundAt(x, z), z);
    hereGroup.visible = true;
  },
  setRoute(points) { pending.route = points; drawRoute(points); },
  setDrift(segments, max, title, note) {
    pending.drift = { segments, max, title, note };
    drawDrift(segments, max);
    driftBtn.style.display = driftOffered && segments && segments.length ? 'block' : 'none';
    driftBtn.innerHTML = '';
    driftBtn.appendChild(document.createTextNode(title));
    const small = document.createElement('small');
    small.textContent = note;
    driftBtn.appendChild(small);
    paintDrift();
  },
  /*
    The names, from the app: it has them in the reader's language and knows
    which of them it can open. Everything named here can be pressed.
  */
  setPins(list, kind) {
    pending.pins = { list, kind };
    if (!island) return;
    for (const a of pins) for (const e of [a.el, a.lead, a.dot, ...a.spots.map((q) => q.dot)]) e.remove();
    document.body.classList.toggle('quests', kind === 'quests');
    const addDot = (extra) => {
      const dot = document.createElement('div');
      dot.className = 'dot' + extra;
      labels.appendChild(dot);
      return dot;
    };
    const standing = (x, z) => new THREE.Vector3(x, Math.max(groundAt(x, z), 0) + 40, z);
    pins = list.map((p) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'lab';
      el.textContent = p.name;
      el.addEventListener('click', () => post({ type: 'select', id: p.id }));
      const lead = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      leads.appendChild(lead);
      const spots = p.spots && p.spots.length > 1
        ? p.spots.map((q) => ({ world: standing(q[0], q[1]), dot: addDot(' spot') })) : [];
      const a = { id: p.id, el, lead, dot: addDot(''), spots, spot: null,
        world: (kind === 'places' && built.get(p.id)) || standing(p.x, p.z) };
      labels.appendChild(el);
      mark(a);
      return a;
    });
  },
  /* A name was chosen, here or in the list: go to it. Let go of it, and stay put. */
  setSelected(id) {
    chosen = id || null;
    for (const a of pins) mark(a);
    const a = pins.find((p) => p.id === chosen);
    if (a) flight = { at: a.world.clone(), distance: Math.max(near, Math.min(distance, far * 0.4)) };
  },
  setFrame(m) {
    inset = { top: m.top || 0, bottom: m.bottom || 0 };
    document.documentElement.style.setProperty('--top', inset.top + 'px');
    document.documentElement.style.setProperty('--bottom', inset.bottom + 'px');
    zoomIn.setAttribute('aria-label', m.words.zoomIn);
    zoomOut.setAttribute('aria-label', m.words.zoomOut);
    whole.setAttribute('aria-label', m.words.whole);
    driftOffered = Boolean(m.drift);
    if (pending.drift) window.__chivago.setDrift(pending.drift.segments, pending.drift.max, pending.drift.title, pending.drift.note);
    frameIsland();
  },
};
window.addEventListener('message', (e) => {
  let m = null;
  try { m = JSON.parse(typeof e.data === 'string' ? e.data : ''); } catch (err) { return; }
  if (!m) return;
  if (m.type === 'here') window.__chivago.setHere(m.x, m.z);
  if (m.type === 'route') window.__chivago.setRoute(m.points);
  if (m.type === 'pins') window.__chivago.setPins(m.pins, m.kind);
  if (m.type === 'selected') window.__chivago.setSelected(m.id);
  if (m.type === 'frame') window.__chivago.setFrame(m);
  if (m.type === 'drift') window.__chivago.setDrift(m.segments, m.max, m.title, m.note);
});

/*
  The whole of the glTF this page needs to understand.

  One mesh, POSITION and COLOR_0, no indices - because that is what
  scripts/island-terrain.mjs writes it. A file that fails these expectations
  should throw here rather than be half-read.
*/
function parseIsland(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
  const jsonLength = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLength)));
  const binStart = 20 + jsonLength + 8;
  const primitive = json.meshes[0].primitives[0];
  const read = (name) => {
    const accessor = json.accessors[primitive.attributes[name]];
    const view = json.bufferViews[accessor.bufferView];
    const offset = binStart + (view.byteOffset || 0);
    const items = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
    const count = accessor.count * items;
    if (accessor.componentType === 5126) {
      return new THREE.BufferAttribute(new Float32Array(buf, offset, count), items);
    }
    if (accessor.componentType === 5121) {
      return new THREE.BufferAttribute(new Uint8Array(buf, offset, count), items, Boolean(accessor.normalized));
    }
    throw new Error('componentType ' + accessor.componentType);
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', read('POSITION'));
  if (primitive.attributes.COLOR_0 !== undefined) geometry.setAttribute('color', read('COLOR_0'));
  /*
    Recomputed rather than shipped: the mesh is unindexed, so this returns
    exactly the flat normals that used to be in the file - 451 KB of them.
  */
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}

/* Started before this module was even fetched. */
window.__started = true;
tick('three');
window.__island.then(([bin, list]) => new Promise((resolve) => {
  tick('island');
  {
    const mesh = parseIsland(bin);
    scene.add(mesh);
    island = mesh;
    const gltf = { scene: mesh };

    box.setFromObject(gltf.scene);
    box.getCenter(home);
    target.copy(home);
    /* A couple of thousand of its corners are outline enough to frame it by; fewer missed the southern tip. */
    const corners = mesh.geometry.getAttribute('position');
    const step = Math.max(1, Math.floor(corners.count / 2400));
    for (let i = 0; i < corners.count; i += step) outline.push(new THREE.Vector3().fromBufferAttribute(corners, i));
    distance = far;
    frameIsland();
    for (const a of list) built.set(a.id, new THREE.Vector3(a.x, a.y + 40, a.z));
    /* Anything that arrived while the island was still loading. */
    if (pending.here) window.__chivago.setHere(pending.here[0], pending.here[1]);
    if (pending.route) window.__chivago.setRoute(pending.route);
    if (pending.pins) window.__chivago.setPins(pending.pins.list, pending.pins.kind);
    if (pending.drift) window.__chivago.setDrift(pending.drift.segments, pending.drift.max, pending.drift.title, pending.drift.note);
    tick('built');
    post({ type: 'ready', labels: list.length });
    draw();
    requestAnimationFrame(() => tick('drawn'));
    resolve();
  }
})).catch((e) => fail(String(e && e.message ? e.message : e)));
</script>
</body></html>`;
}

export function IslandDiorama({ island = 'koh-sichang', height, here, route, pins, kind, selectedId = null, onSelect, inset, showDrift = false, onFail }: IslandDioramaProps) {
  const [ready, setReady] = React.useState(false);
  const [ticks, setTicks] = React.useState<{ what: string; ms: number }[]>([]);
  /*
    WHY THE REASON IS KEPT HERE and not only inside the page: the failure that
    cost today happened BEFORE the page's own code ran, so the page had no way
    to draw its own error. Marking the view "ready" hid the spinner and left a
    blank blue rectangle - a silence, which is what we are trying to stop
    shipping. The reason is held on this side, where something can always say
    it.
  */
  const [failure, setFailure] = React.useState<string | null>(null);
  const web = React.useRef<WebView>(null);
  const frame = React.useRef<HTMLIFrameElement | null>(null);
  /*
    THE ISLAND'S FILES COME FROM THE APP'S OWN ORIGIN, NOT THE API'S.

    `/islands/` and `/vendor/` are static assets served beside the web build
    in every deployment, so on the web the page needs no host at all - a
    relative path resolves against whatever origin served the page, which is
    the only value that is right for the live site AND for the demo.

    Measured on the public demo, 17 November: it is built with
    EXPO_PUBLIC_API_URL=http://localhost:8787, so API_BASE was that, and the
    page asked the VISITOR'S OWN MACHINE for a megabyte of island. Nothing
    answered, no canvas was ever created, and the demo has never shown the
    island to anyone. The demo's in-process server answers the APP's fetches;
    it cannot answer this page's, which run inside an iframe of their own.

    On native there is no origin to be relative to - the WebView is handed
    bare HTML - so there it still needs the absolute host, which is the API.
  */
  const base = pageBase(Platform.OS, API_BASE);
  const html = React.useMemo(() => dioramaPage(island, base), [island, base]);

  const send = React.useCallback((message: Record<string, unknown>) => {
    const payload = JSON.stringify(message);
    if (Platform.OS === 'web') {
      frame.current?.contentWindow?.postMessage(payload, '*');
      return;
    }
    web.current?.injectJavaScript(`window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify(payload)}}));true;`);
  }, []);

  const handle = React.useCallback((raw: string) => {
    type Note = { type?: string; id?: string | null; what?: string; ms?: number; why?: string };
    let message: Note | null = null;
    try { message = JSON.parse(raw) as Note; } catch { return; }
    if (message?.type === 'tick' && message.what && typeof message.ms === 'number') {
      setTicks((seen) => [...seen, { what: message.what as string, ms: message.ms as number }]);
    }
    if (message?.type === 'error') { setFailure(message.why ?? 'unknown'); onFail?.(); }
    if (message?.type === 'ready' || message?.type === 'error') setReady(true);
    if (message?.type === 'select') onSelect?.(message.id ?? null);
  }, [onSelect, onFail]);

  React.useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const listener = (event: MessageEvent) => {
      // Its own page only: the full-screen island is a second frame over this one.
      if (event.source !== frame.current?.contentWindow) return;
      if (typeof event.data === 'string') handle(event.data);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [handle]);

  /* Position and route are pushed in, never rebuilt into the page. */
  React.useEffect(() => {
    if (!ready) return;
    const point = here ? toIsland(island, here.lng, here.lat) : null;
    send(point ? { type: 'here', x: point[0], z: point[1] } : { type: 'here', x: null });
  }, [ready, here, island, send]);

  /*
    THE DRIFT MODEL, FETCHED HERE RATHER THAN IN THE PAGE, because the file is
    published in longitude and latitude - the coordinates its source wrote and
    the only ones it can be checked against - and `toIsland` lives on this
    side. The anchors sidecar is the other way round for the opposite reason.

    It is optional in every direction: an island with no drift file simply has
    no band, and the button that turns it on is not drawn at all.
  */
  const [drift, setDrift] = React.useState<DriftFile | null>(null);
  React.useEffect(() => {
    let alive = true;
    const where = `${pageBase(Platform.OS, API_BASE)}/islands/${island}.drift.json`;
    fetch(where)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setDrift(j as DriftFile | null); })
      /* A missing or broken drift file must never cost anybody the island. */
      .catch(() => { if (alive) setDrift(null); });
    return () => { alive = false; };
  }, [island]);

  /*
    Sent once, then taken back on time. The page keeps whatever band it was
    last given, so a run that was current when the island opened would stay
    drawn after its window closed; the timer re-sends the message at the
    deadline, when it comes out empty.
  */
  React.useEffect(() => {
    if (!ready || !drift) return;
    send({ ...dioramaDriftMessage(drift, island) });
    const left = coastalDriftExpiresIn(drift);
    if (left === null) return;
    const timer = setTimeout(() => send({ ...dioramaDriftMessage(drift, island) }), left + 1);
    return () => clearTimeout(timer);
  }, [ready, drift, island, send]);

  /*
    Compared by CONTENT, as a string: the parent makes a fresh array every
    render, and re-sending the same pins would rebuild every name on the map.
    Pins before the selection, so the page knows the pin it is asked to find.
  */
  const pinKey = JSON.stringify({ type: 'pins', kind, pins });
  React.useEffect(() => {
    if (ready) send(JSON.parse(pinKey) as Record<string, unknown>);
  }, [ready, pinKey, send]);
  React.useEffect(() => {
    if (ready) send({ type: 'selected', id: selectedId });
  }, [ready, selectedId, kind, send]);

  const frameKey = JSON.stringify({
    type: 'frame', top: inset?.top ?? 0, bottom: inset?.bottom ?? 0, drift: showDrift,
    words: {
      zoomIn: t({ en: 'Zoom in', th: 'ซูมเข้า', zh: '放大' }),
      zoomOut: t({ en: 'Zoom out', th: 'ซูมออก', zh: '缩小' }),
      whole: t({ en: 'Whole island', th: 'ดูทั้งเกาะ', zh: '查看全岛' }),
    },
  });
  React.useEffect(() => {
    if (ready) send(JSON.parse(frameKey) as Record<string, unknown>);
  }, [ready, frameKey, send]);

  React.useEffect(() => {
    if (!ready) return;
    const points = (route ?? [])
      .map(([lng, lat]) => toIsland(island, lng, lat))
      .filter((p): p is [number, number] => p !== null);
    send({ type: 'route', points: points.length > 1 ? points : null });
  }, [ready, route, island, send]);

  return (
    <View style={{ height, borderRadius: 18, overflow: 'hidden', backgroundColor: color.brand }}>
      {Platform.OS === 'web'
        ? React.createElement('iframe', {
            ref: frame,
            srcDoc: html,
            title: 'Ko Sichang',
            style: { border: 0, width: '100%', height: '100%' },
          })
        : (
          // `<WebView<object>` - see WebTerrainMap.tsx: the library's default
          // type argument makes every prop `never`.
          <WebView<object>
            ref={web}
            originWhitelist={['*']}
            source={{ html }}
            onMessage={(event: WebViewMessageEvent) => handle(event.nativeEvent.data)}
            style={{ backgroundColor: color.brand }}
            javaScriptEnabled
            domStorageEnabled={false}
            allowsInlineMediaPlayback
          />
        )}
      {ready ? null : (
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: space.s2 }}>
          <ActivityIndicator color="#ffffff" />
          <Body colour="#ffffff">
            {t({ en: 'Building the island…', th: 'กำลังสร้างเกาะ…', zh: '正在生成岛屿…' })}
          </Body>
          {ticks.length ? (
            <Body size={13} colour="#D9F3FA">
              {ticks.map((entry) => `${entry.what} ${(entry.ms / 1000).toFixed(1)}s`).join(' · ')}
            </Body>
          ) : null}
        </View>
      )}
      {failure ? (
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: space.s2, padding: space.s4, backgroundColor: color.brand }}>
          <Body colour="#ffffff">
            {t({
              en: 'The island could not be drawn.',
              th: 'สร้างเกาะไม่สำเร็จ',
              zh: '岛屿无法生成。',
            })}
          </Body>
          <Body size={13} colour="#D9F3FA">{failure}</Body>
          <Body size={13} colour="#D9F3FA">
            {t({
              en: 'The flat map still works - tap Map above.',
              th: 'แผนที่ปกติยังใช้ได้ กด “แผนที่” ด้านบน',
              zh: '平面地图仍可使用，请点击上方“地图”。',
            })}
          </Body>
        </View>
      ) : null}
    </View>
  );
}
