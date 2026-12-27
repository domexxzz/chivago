/**
 * What every page that draws the island has in common.
 *
 * TWO PAGES SHOW KO SICHANG: the Map tab's (`IslandDiorama.tsx`), which is
 * looked at, and the navigator's (`navigation-island-page.ts`), which is
 * walked with. They have different cameras and different things standing on
 * the ground, and exactly one island: the same files, fetched and kept the
 * same way, drawn only when something changes and lightened the same way on a
 * phone that cannot keep up. That sameness is this file.
 *
 * Every piece here is program text for a page, so the rules of
 * `island-model.ts` hold: no backticks and no stray dollar-brace inside.
 */

import { ISLAND_FETCH, ISLAND_MODEL, type islandFiles } from './island-model.ts';

type Files = ReturnType<typeof islandFiles>;

/**
 * three.js, from our own origin.
 *
 * IT CAME FROM A CDN AND THAT WAS THE REST OF THE WAIT. 675 KB over a fresh
 * DNS lookup and TLS handshake to a host that is not ours, before a single
 * byte of island. Served from here it rides the connection the app already
 * has open, and the version in the filename lets it be cached for a year.
 *
 * GLTFLOADER IS GONE, which is another 107 KB. It reads a format this
 * repository also WRITES (`scripts/island-blender/pack.py`), and forty lines
 * of `island-model.ts` read that; the general-purpose loader was carrying
 * animation, skinning, cameras, materials and a dozen extensions for a file
 * that has none.
 */
const VENDOR = '/vendor/three-0.170.0.min.js';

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

/** The classic script that starts the downloads, and speaks up when nothing else can. */
export const islandBoot = (files: Files): string => `  /*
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
  /* And signal that gives out half way: a download can hang for minutes without failing. */
  setTimeout(function () {
    if (!window.__drawn) window.__say({ type: 'error', why: 'the island did not arrive in 30 seconds' });
  }, 30000);
  ${ISLAND_FETCH}
  window.__island = Promise.all([
    window.__get('${files.land}').then(function (r) { return r.arrayBuffer(); }),
    window.__get('${files.small}').then(function (r) { return r.blob(); }),
    window.__get('${files.anchors}')
      .then(function (r) { return r.json(); })
      .catch(function () { window.__forget('${files.anchors}'); return []; }),
  ]);
`;

/** The module's first lines: three, the way out to the app, the renderer and the island's own reader. */
export const islandStage = (base: string): string => `import * as THREE from '${base}${VENDOR}';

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
/* As sharp as is worth drawing. While the island moves it may be less: see draw. */
const SHARP = Math.min(2, window.devicePixelRatio || 1);
renderer.setPixelRatio(SHARP);
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
/* NO BACKTICKS IN HERE: this whole program is a template literal in the
   .tsx that builds it, and one in a comment ends the string early. */
${ISLAND_MODEL}
/* Past the far edge of the water, where a low camera can just see. */
scene.background = new THREE.Color(HAZE);
`;

/** A line laid along the ground, and the ribbon that shows it. */
export const ISLAND_RIBBON = `/* Short enough steps that the ribbon follows a slope instead of cutting through it. */
const STEP = 14;
/* No straight piece on the island is this long. One from the mainland is, and there is no ground under it to follow. */
const MOST_STEPS = 400;
function alongGround(points, lift = 8) {
  const out = [];
  points.forEach((b, i) => {
    const a = points[i - 1];
    const n = a ? Math.min(MOST_STEPS, Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP))) : 1;
    for (let k = a ? 1 : 0; k <= (a ? n : 0); k += 1) {
      const t = k / n, x = a ? a[0] + (b[0] - a[0]) * t : b[0], z = a ? a[1] + (b[1] - a[1]) * t : b[1];
      out.push([x, groundAt(x, z) + lift, z]);
    }
  });
  return out;
}
function ribbon(line, half) {
  const pos = [], index = [];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * half, nz = (dx / len) * half;
    pos.push(p[0] - nx, p[1], p[2] - nz, p[0] + nx, p[1], p[2] + nz);
    if (i) index.push(i * 2 - 2, i * 2, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2 - 1);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}
`;

/**
 * When a picture is drawn, and how sharp. The page around it supplies
 * `flight` and `fly` (the camera on its way somewhere) and `paint`.
 */
export const ISLAND_PACE = `/*
  DRAWN WHEN SOMETHING CHANGED, and not otherwise. It was drawn sixty times a
  second for as long as the page was open, with nobody touching it: that is a
  warm phone and a flat battery on an island with few sockets. Whatever can
  change the picture asks for one, and a flight asks for the next itself.
*/
let asked = false;
function ask() {
  if (asked || !island) return;
  asked = true;
  requestAnimationFrame(draw);
}
/*
  SMOOTH FIRST, SHARP A MOMENT LATER. A phone that cannot keep up while the
  island moves is given fewer pixels to fill until it stops, and then one
  frame at full sharpness. Nobody reads a name in the middle of a turn.
*/
let moving = SHARP, sharp = SHARP, late = 0, fine = 0, patience = 120, rest = 0;
function sharpen(to) {
  if (to === sharp) return;
  sharp = to;
  renderer.setPixelRatio(to);
}
/*
  LATE is how long the screen took to be ready again after a picture, never how
  long since the last one: a slow finger asks seldom, and that is not a slow
  phone. 40 ms leaves alone a phone that saves its battery by drawing thirty a
  second; a whole second is a page that was put away and brought back.
*/
function pace(gap) {
  if (gap > 1000) return;
  if (gap > 40) { late += 1; fine = 0; } else { fine += 1; late = Math.max(0, late - 1); }
  if (late > 8 && moving > 1) { moving = Math.max(1, moving - 0.5); late = 0; patience *= 2; }
  if (fine > patience && moving < SHARP) { moving = Math.min(SHARP, moving + 0.5); fine = 0; }
}
function draw(now) {
  asked = false;
  requestAnimationFrame((next) => pace(next - now));
  sharpen(moving);
  clearTimeout(rest);
  if (moving < SHARP) rest = setTimeout(() => { sharpen(SHARP); paint(); }, 220);
  fly();
  paint();
  if (flight) ask();
}
`;

/** The buildings and the sharp picture, once the island is on the screen. */
export const islandRest = (files: Files): string => `/* The buildings, then the sharp picture: each arrives on an island that is already there, and may fail alone. */
async function addTheRest(land, sea, picture) {
  try {
    const { meshes } = readGlb(await (await window.__get('${files.things}')).arrayBuffer());
    scene.add(...meshes);
    tick('things');
    ask();
  } catch (e) { window.__forget('${files.things}'); tick('no things: ' + e.message); }
  if (!roomForMore()) return;
  try {
    const sharper = await readPicture(await (await window.__get('${files.full}')).blob());
    const old = land.material.map;
    land.material.map = sharper;
    sea.material.uniforms.map.value = sharper;
    old.dispose();
    tick('full');
    ask();
  } catch (e) { window.__forget('${files.full}'); tick('no full: ' + e.message); }
}
`;
