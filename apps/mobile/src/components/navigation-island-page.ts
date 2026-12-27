/**
 * The page the navigator runs on, on the island: the same Blender island as
 * "Map 3D", with a camera that walks behind somebody.
 *
 * It knows metres and nothing else. Degrees, zooms and languages stay on the
 * app's side (`navigation-island.ts`), and what arrives here is a line, a
 * place to stand and where to look from.
 *
 * WHY IT IS A SECOND PAGE and not a mode of the first: the Map tab's camera
 * goes round the island and names what is on it; this one stays behind a
 * traveller, turns with them, and has a road to show. What the two share -
 * the files, the ground, when to draw - is `island-page.ts`.
 *
 * THIS IS A PROGRAM IN A STRING: no backticks and no stray dollar-brace below.
 */

import { color } from '@chivago/tokens';

import { islandFiles } from './island-model.ts';
import { ISLAND_PACE, ISLAND_RIBBON, islandBoot, islandRest, islandStage } from './island-page.ts';

/** How near and how far the camera may be, in metres. */
export const NAV_CAMERA = {
  /** Nearer than this the photograph under the roads is only smears. */
  nearest: 420,
  /** The whole island, and the mainland pier a trip may be planned from. */
  farthest: 60_000,
  /** Height above the horizon when the whole way is shown. */
  fitTilt: 56,
};

const STYLE = `
  :root{--foot:6px}
  html,body{margin:0;padding:0;height:100%;width:100%;overflow:hidden;background:${color.brand};
    font-family:'Noto Sans Thai','Leelawadee UI',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
  canvas{display:block;touch-action:none}
  #labels{position:absolute;inset:0;pointer-events:none;overflow:hidden}
  #labels>*{position:absolute;left:0;top:0;visibility:hidden;will-change:transform}
  .name{height:26px;padding:0 10px;border-radius:999px;background:rgba(255,255,255,.94);color:#13242e;
    font-size:13px;font-weight:700;line-height:26px;white-space:nowrap;box-shadow:0 1px 5px rgba(0,0,0,.3)}
  .dot{box-sizing:border-box;width:12px;height:12px;border-radius:999px;background:${color.brand};
    border:2.5px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.45)}
  .end{box-sizing:border-box;width:34px;height:34px;border-radius:999px;border:3px solid #fff;text-align:center;
    font-size:15px;font-weight:800;line-height:28px;box-shadow:0 2px 7px rgba(0,0,0,.4)}
  .end.origin{background:#1565C0;color:#fff}
  .end.destination{background:${color.gold};color:#4A3210}
  /* The coast, the roads and every building's outline are theirs, and the licence asks for this. */
  #credit{position:absolute;left:12px;bottom:var(--foot);color:#fff;font-size:10px;font-weight:500;
    text-shadow:0 1px 3px rgba(0,0,0,.7);pointer-events:none}
  #fail{position:absolute;inset:0;display:none;align-items:center;justify-content:center;
    color:#fff;font-size:13px;text-align:center;padding:0 24px}
`;

/** Where the camera is, and how it gets anywhere. */
const CAMERA_CODE = `
const FOV = 32;
const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 20, 90000);
const DEG = Math.PI / 180;
/* What the camera looks at, from how far, and the spot on the screen where that point sits. */
let view = { x: 0, z: 0, bearing: 0, distance: 6000, tilt: ${NAV_CAMERA.fitTilt}, midX: 0, midY: 0 };
let groundAt = () => 0;
let island = null;
/* The last thing the app asked the camera for, to be asked again when the screen changes shape. */
let last = null;
const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const spanOfPixel = 2 * Math.tan(FOV * DEG / 2);
const perPxAt = (distance) => spanOfPixel * distance / window.innerHeight;
const reach = (distance) => Math.min(${NAV_CAMERA.farthest}, Math.max(${NAV_CAMERA.nearest}, distance));
const middle = (p) => ({ midX: (p.left + window.innerWidth - p.right) / 2, midY: (p.top + window.innerHeight - p.bottom) / 2 });

/*
  A HILL BETWEEN THE CAMERA AND THE TRAVELLER lifts the camera over it. The
  island is steep and a camera that stays low goes straight through the shrine
  hill, with nothing on the screen but the inside of a mountain.
*/
function clearOf(v, y) {
  const back = Math.cos(v.tilt * DEG) * v.distance, sin = Math.sin(v.bearing * DEG), cos = Math.cos(v.bearing * DEG);
  let tilt = v.tilt;
  for (let i = 1; i <= 16; i += 1) {
    const s = back * i / 16;
    const over = groundAt(v.x - sin * s, v.z + cos * s) + 14 - y;
    if (over > 0) tilt = Math.max(tilt, Math.atan2(over, s) / DEG);
  }
  return Math.min(88, tilt);
}
function place(v) {
  const w = window.innerWidth, h = window.innerHeight;
  camera.setViewOffset(w, h, w / 2 - v.midX, h / 2 - v.midY, w, h);
  const y = groundAt(v.x, v.z), tilt = clearOf(v, y) * DEG, b = v.bearing * DEG;
  const back = Math.cos(tilt) * v.distance;
  camera.position.set(v.x - Math.sin(b) * back, y + Math.sin(tilt) * v.distance, v.z + Math.cos(b) * back);
  camera.lookAt(v.x, y, v.z);
  camera.updateMatrixWorld();
}

/* Two things move: the camera, and the traveller's mark. Each glides from where it is. */
const glides = { view: null, me: null };
let flight = null;
const halfTurn = (from, to) => ((to - from + 540) % 360 + 360) % 360 - 180;
function glide(what, from, to, ms, even) {
  if (still || !(ms > 0)) { glides[what] = null; Object.assign(from, to); } else {
    const by = {};
    for (const k in to) by[k] = k === 'bearing' ? halfTurn(from[k], to[k]) : to[k] - from[k];
    glides[what] = { it: from, start: { ...from }, by, ms, even, t0: performance.now() };
  }
  flight = glides.view || glides.me;
  ask();
}
/*
  A walk is one steady movement cut into fixes a second apart, so the place
  moves evenly; how far and which way to look ease in and out.
*/
function fly() {
  for (const what in glides) {
    const g = glides[what];
    if (!g) continue;
    const t = Math.min(1, (performance.now() - g.t0) / g.ms), soft = t * t * (3 - 2 * t);
    for (const k in g.by) g.it[k] = g.start[k] + g.by[k] * (g.even && (k === 'x' || k === 'z') ? t : soft);
    if (t >= 1) glides[what] = null;
  }
  flight = glides.view || glides.me;
}

function follow(m, ms) {
  last = m;
  glide('view', view, {
    x: m.x, z: m.z, bearing: m.bearing, tilt: m.tilt, distance: reach(m.perPx * window.innerHeight / spanOfPixel), ...middle(m.padding),
  }, ms, true);
}
/* The nearest the camera can be with every corner inside what the app leaves free. */
function fit(m, ms) {
  last = m;
  if (!m.corners.length) return;
  const xs = m.corners.map((c) => c[0]), zs = m.corners.map((c) => c[1]);
  const p = m.padding, room = { w: window.innerWidth - p.left - p.right, h: Math.max(80, window.innerHeight - p.top - p.bottom) };
  const v = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, bearing: 0, tilt: ${NAV_CAMERA.fitTilt}, distance: 0, ...middle(p) };
  const seen = (distance) => {
    v.distance = distance;
    place(v);
    const at = m.corners.map((c) => onScreen(new THREE.Vector3(c[0], groundAt(c[0], c[1]), c[1])));
    return { l: Math.min(...at.map((q) => q.x)), r: Math.max(...at.map((q) => q.x)), t: Math.min(...at.map((q) => q.y)), b: Math.max(...at.map((q) => q.y)) };
  };
  for (let round = 0; round < 3; round += 1) {
    let lo = ${NAV_CAMERA.nearest}, hi = ${NAV_CAMERA.farthest};
    for (let i = 0; i < 18; i += 1) {
      const mid = (lo + hi) / 2, b = seen(mid);
      if (b.r - b.l <= room.w && b.b - b.t <= room.h) hi = mid; else lo = mid;
    }
    /* A tilted box is not centred where its middle is: the near half is the bigger half. */
    const b = seen(hi), px = perPxAt(hi);
    v.x += ((b.l + b.r) / 2 - v.midX) * px;
    v.z += ((b.t + b.b) / 2 - v.midY) * px / Math.sin(v.tilt * DEG);
  }
  /* A little air, so the ends are never cut by the edge; and never so near that a short way is a smear. */
  v.distance = Math.max(700, reach(v.distance * 1.08));
  glide('view', view, v, ms, false);
}
function onScreen(world) {
  const v = world.project(camera);
  return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, z: v.z };
}
`;

/** Leaves and grit, for the photograph seen from walking distance. */
const GROUND_CODE = `
/*
  THE PHOTOGRAPH HAS 1.7 M TO A DOT, and a walker's camera is near enough to see
  every one of them as a blur. No sharper picture would fit on a phone, so what
  is missing is made up: a small tile of leaf-sized light and shade is laid
  over it, twice at two sizes so that it never seems to repeat. It averages to
  nothing, so from further off it is gone by itself and the photograph is as
  it was. More of it on the green, where there are leaves; little on a road.
*/
function leafTile() {
  const SIZE = 256, tile = document.createElement('canvas');
  tile.width = tile.height = SIZE;
  const ink = tile.getContext('2d');
  ink.fillStyle = 'rgb(128,128,128)';
  ink.fillRect(0, 0, SIZE, SIZE);
  /* The same leaves every time: a picture that differs from yesterday's is a bug nobody can find. */
  let seed = 20261;
  const any = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 2400; i += 1) {
    const x = any() * SIZE, y = any() * SIZE, r = 2 + any() * 5, lean = any() * Math.PI, bright = i % 2 ? 255 : 0;
    ink.fillStyle = 'rgba(' + bright + ',' + bright + ',' + bright + ',' + (0.12 + any() * 0.3).toFixed(2) + ')';
    for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) {
      if (x + dx < -9 || x + dx > SIZE + 9 || y + dy < -9 || y + dy > SIZE + 9) continue;
      ink.beginPath();
      ink.ellipse(x + dx, y + dy, r, r * 0.6, lean, 0, Math.PI * 2);
      ink.fill();
    }
  }
  const texture = new THREE.CanvasTexture(tile);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return texture;
}
function addLeaves(material) {
  const leaves = { value: leafTile() }, under = String.fromCharCode(10);
  const after = (code, line, more) => code.replace(line, line + under + more);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.leaves = leaves;
    shader.vertexShader = after(after(shader.vertexShader, '#include <common>', 'varying vec2 spot;'),
      '#include <begin_vertex>', 'spot = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = after(after(shader.fragmentShader, '#include <common>', 'uniform sampler2D leaves; varying vec2 spot;'),
      '#include <map_fragment>', [
        'float leaf = texture2D(leaves, spot / 46.0).r + texture2D(leaves, spot.yx / 19.0 + 0.37).r - 1.0;',
        'float green = smoothstep(0.0, 0.03, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));',
        'diffuseColor.rgb *= max(0.0, 1.0 + leaf * (0.35 + 1.0 * green));',
      ].join(' '));
  };
}
`;

/** The road, the traveller and the places: everything that stands on the ground. */
const THINGS_CODE = `
/*
  A LINE ON THE GROUND WHOSE WIDTH IS A NUMBER, not a shape: the way is as many
  pixels wide close to as from afar, and nothing is rebuilt to keep it so. It
  is also pulled a few metres towards the eye along its own line of sight,
  which moves it nowhere on the screen and keeps a bump from biting into it.
*/
const LINE_VERTEX = [
  'attribute vec2 side; uniform float wide; uniform float pull; varying float away;',
  'void main() {',
  '  vec4 v = viewMatrix * vec4(position.x + side.x * wide, position.y, position.z + side.y * wide, 1.0);',
  '  away = length(v.xyz);',
  '  v.xyz *= 1.0 - min(0.5, pull / away);',
  '  gl_Position = projectionMatrix * v;',
  '}',
].join(' ');
const LINE_FRAGMENT = [
  'uniform vec3 paint; uniform float alpha; uniform float gone; varying float away;',
  'void main() {',
  '  float a = alpha * (1.0 - smoothstep(gone * 0.5, gone, away));',
  '  if (a < 0.01) discard;',
  '  gl_FragColor = linearToOutputTexel(vec4(paint, a));',
  '}',
].join(' ');
const lineColour = (paint, alpha, over, more) => new THREE.ShaderMaterial({
  uniforms: { paint: { value: new THREE.Color(paint) }, alpha: { value: alpha }, wide: { value: 1 }, pull: { value: 10 }, gone: { value: 1e9 }, ...more },
  vertexShader: LINE_VERTEX, fragmentShader: LINE_FRAGMENT,
  transparent: true, depthWrite: false, depthTest: !over, side: THREE.DoubleSide,
});
/* Every line in one piece. Corners keep their width, and the ends go a little past, so that roads meet. */
function band(lines) {
  const pos = [], side = [], index = [];
  for (const { line, half } of lines) {
    const first = pos.length / 3;
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
      const one = (q, r) => { const dx = r[0] - q[0], dz = r[2] - q[2], n = Math.hypot(dx, dz) || 1; return [dx / n, dz / n]; };
      const t = one(a, b), leg = i ? one(a, p) : one(p, b);
      const wide = half / Math.max(0.5, t[0] * leg[0] + t[1] * leg[1]);
      const past = i === 0 ? -half * 0.7 : i === line.length - 1 ? half * 0.7 : 0;
      for (const s of [-1, 1]) {
        pos.push(p[0], p[1], p[2]);
        side.push(-t[1] * wide * s + t[0] * past, t[0] * wide * s + t[1] * past);
      }
      const k = first + i * 2;
      if (i) index.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('side', new THREE.Float32BufferAttribute(side, 2));
  geo.setIndex(index);
  return geo;
}
${ISLAND_RIBBON}
const layer = (material, order) => {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.renderOrder = order;
  /* Moved by the graphics chip, so three cannot tell where it is and must not guess it is out of sight. */
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
};
const reshape = (mesh, geo) => { mesh.geometry.dispose(); mesh.geometry = geo; mesh.visible = Boolean(geo.getIndex().count); };

const roadEdge = layer(lineColour(0x6e6a5e, 0.55, false, { gone: { value: 1500 }, pull: { value: 6 } }), 1);
const road = layer(lineColour(0xe9e3d3, 1, false, { gone: { value: 1500 }, pull: { value: 7 } }), 2);

/* What a hill or a roof hides is still drawn, faintly: a way that vanishes is no use to somebody on it. */
const WAY = { hidden: 0.38, edge: 7.6, core: 5 };
/* A whole island's worth of way is read by its shape, so from afar it is drawn finer. */
const slim = (px) => 1 - 0.36 * Math.min(1, Math.max(0, (px - 0.9) / 1.6));
const way = [
  { mesh: layer(lineColour(0xf26430, WAY.hidden, true), 4), px: WAY.core },
  { mesh: layer(lineColour(0xffffff, 1, false, { pull: { value: 12 } }), 5), px: WAY.edge },
  { mesh: layer(lineColour(0xf26430, 1, false, { pull: { value: 13 } }), 6), px: WAY.core },
];
const walked = [
  { mesh: layer(lineColour(0xffffff, 0.75, false, { pull: { value: 11 } }), 3), px: WAY.edge - 1 },
  { mesh: layer(lineColour(0x8fa3ae, 1, false, { pull: { value: 11.5 } }), 3.5), px: WAY.core - 0.5 },
];
const laid = (points) => band(points.length > 1 ? [{ half: 1, line: alongGround(points, 1.5) }] : []);

/* The turns: a white bead on the way at each one. */
const bead = new THREE.CircleGeometry(1, 20);
bead.rotateX(-Math.PI / 2);
const flat = (paint, order, alpha) => new THREE.MeshBasicMaterial({ color: paint, depthTest: false, transparent: true, opacity: alpha === undefined ? 1 : alpha });
const beadRim = flat(0xb5431a), beadFace = flat(0xffffff);
let beads = [];
function drawBeads(spots) {
  for (const b of beads) scene.remove(b);
  beads = spots.map((q) => {
    const group = new THREE.Group();
    [[beadRim, 1.35, 7], [beadFace, 1, 8]].forEach(([material, size, order]) => {
      const m = new THREE.Mesh(bead, material);
      m.scale.setScalar(size);
      m.renderOrder = order;
      group.add(m);
    });
    group.position.set(q.x, groundAt(q.x, q.z) + 2, q.z);
    scene.add(group);
    return group;
  });
}

/* The traveller: an arrow on a white disc, the way they are heading, never hidden by anything. */
const me = { x: 0, z: 0, bearing: 0, ring: 0 };
let meShown = false;
const mark = new THREE.Group();
const onMark = (geo, material, order, lift) => {
  const m = new THREE.Mesh(geo, material);
  m.renderOrder = order;
  m.position.y = lift;
  mark.add(m);
  return m;
};
const arrow = new THREE.Shape();
arrow.moveTo(0, 0.86); arrow.lineTo(0.64, -0.6); arrow.lineTo(0, -0.26); arrow.lineTo(-0.64, -0.6); arrow.closePath();
const arrowGeo = new THREE.ShapeGeometry(arrow);
arrowGeo.rotateX(-Math.PI / 2);
onMark(bead, flat(0x0b2a3c, 0, 0.28), 10, 0).scale.setScalar(1.16);
onMark(bead, flat(0xffffff), 11, 0);
onMark(arrowGeo, flat(0x1565c0), 12, 0);
mark.visible = false;
const unsure = new THREE.Mesh(bead, flat(0x1565c0, 0, 0.22));
unsure.renderOrder = 9;
unsure.visible = false;
scene.add(mark, unsure);

/* Names and the two ends are HTML over the picture: Thai loses its tone marks in a texture. */
const labels = document.getElementById('labels');
const element = (className, text) => {
  const el = document.createElement('div');
  el.className = className;
  if (text) el.textContent = text;
  labels.appendChild(el);
  return el;
};
let ends = [];
function drawEnds(list) {
  for (const e of ends) e.el.remove();
  ends = list.map((q) => ({ kind: q.kind, x: q.x, z: q.z, el: element('end ' + q.kind, q.kind === 'origin' ? 'A' : 'B') }));
}
/* Where the model says each landmark stands, and what the app calls it. */
const stands = new Map();
let places = [];
function drawNames(list) {
  for (const p of places) { p.el.remove(); p.dot.remove(); }
  places = list.flatMap(({ id, name }) => {
    const at = stands.get(id);
    return at ? [{ at, el: element('name', name), dot: element('dot'), width: 0 }] : [];
  });
}
`;

const PAINT_CODE = `
const put = (el, x, y) => { el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)'; };
const show = (el, on) => { const now = on ? 'visible' : 'hidden'; if (el.style.visibility !== now) el.style.visibility = now; };

/* The nearest thing to the traveller is the thing worth naming, and no name covers another, an end, or the arrow. */
function paintNames() {
  const w = window.innerWidth, h = window.innerHeight, taken = [];
  const free = (box) => !taken.some((q) => Math.abs(q.x - box.x) < (q.w + box.w) / 2 && Math.abs(q.y - box.y) < (q.h + box.h) / 2);
  const mine = meShown ? onScreen(new THREE.Vector3(me.x, groundAt(me.x, me.z), me.z)) : null;
  if (mine) taken.push({ x: mine.x, y: mine.y, w: 56, h: 48 });
  for (const e of [...ends].sort((a, b) => (b.kind === 'destination') - (a.kind === 'destination'))) {
    const s = onScreen(new THREE.Vector3(e.x, groundAt(e.x, e.z), e.z));
    /* Standing at A, a traveller needs the arrow, not a disc over it. */
    const on = s.z < 1 && !(e.kind === 'origin' && mine && Math.hypot(s.x - mine.x, s.y - mine.y) < 46);
    show(e.el, on);
    if (!on) continue;
    put(e.el, s.x, s.y);
    taken.push({ x: s.x, y: s.y, w: 38, h: 38 });
  }
  /* From afar there is room for a few, and they are the ones people come for: the app's own order. */
  const from = meShown ? me : view, afar = perPxAt(view.distance) > 5;
  const away = (p) => Math.hypot(p.at.x - from.x, p.at.z - from.z);
  const isEnd = (p) => ends.find((e) => e.kind === 'destination' && Math.hypot(e.x - p.at.x, e.z - p.at.z) < 130);
  let room = afar ? 6 : places.length;
  for (const p of [...places].sort((a, b) => Boolean(isEnd(b)) - Boolean(isEnd(a)) || (afar ? 0 : away(a) - away(b)))) {
    const s = onScreen(p.at.clone());
    if (!p.width) p.width = p.el.offsetWidth;
    /* At the way's own end the name goes with the letter, above it. */
    const end = isEnd(p);
    const q = end ? onScreen(new THREE.Vector3(end.x, groundAt(end.x, end.z), end.z)) : s;
    const box = { x: q.x, y: q.y - (end ? 34 : 23), w: p.width + 8, h: 30 };
    const on = room > 0 && s.z < 1 && box.x - p.width / 2 > 6 && box.x + p.width / 2 < w - 6 && box.y > 16 && box.y < h && free(box);
    show(p.el, on);
    show(p.dot, on && !end);
    if (!on) continue;
    room -= 1;
    taken.push(box);
    put(p.el, box.x, box.y);
    put(p.dot, s.x, s.y);
  }
}

/*
  A WALK IS FOUR PIXELS A SECOND. Drawing that sixty times would warm the phone
  all the way to the beach for movements nobody can see, so a frame that would
  look like the last one is not drawn.
*/
let shown = null;
function sameAsShown() {
  if (!shown || !flight || shown.sharp !== sharp) return false;
  const px = perPxAt(view.distance) * 0.34;
  return Math.hypot(view.x - shown.x, view.z - shown.z) < px && Math.hypot(me.x - shown.mx, me.z - shown.mz) < px
    && Math.abs(halfTurn(view.bearing, shown.bearing)) < 0.06 && Math.abs(halfTurn(me.bearing, shown.turn)) < 0.6
    && Math.abs(view.distance / shown.distance - 1) < 0.0006 && Math.abs(view.tilt - shown.tilt) < 0.05
    && Math.abs(view.midY - shown.midY) < 0.4;
}
function paint() {
  if (sameAsShown()) return;
  shown = { ...view, mx: me.x, mz: me.z, turn: me.bearing, sharp };
  place(view);
  const px = perPxAt(view.distance);
  for (const { mesh, px: half } of [...way, ...walked]) mesh.material.uniforms.wide.value = half * px * slim(px);
  for (const b of beads) { b.visible = px < 4; b.scale.setScalar(px * 4.6 * slim(px)); }
  mark.visible = meShown;
  unsure.visible = meShown && me.ring > px * 26;
  if (meShown) {
    const y = groundAt(me.x, me.z) + 2;
    mark.position.set(me.x, y, me.z);
    mark.rotation.y = -me.bearing * DEG;
    mark.scale.setScalar(px * 25);
    unsure.position.set(me.x, y, me.z);
    unsure.scale.setScalar(Math.max(0.01, me.ring));
  }
  renderer.render(scene, camera);
  paintNames();
}
`;

const HANDS_CODE = `
/*
  ONE FINGER MOVES THE MAP, TWO BRING IT CLOSER AND TURN IT. The first real
  movement tells the app, which stops steering until it is asked back.
*/
const SLOP = 6;
const touching = new Map();
let hold = null, told = false;
const grip = () => {
  const p = [...touching.values()];
  if (!p.length) return null;
  const two = p.length > 1 ? p.slice(0, 2) : [p[0], p[0]];
  return {
    x: (two[0].x + two[1].x) / 2, y: (two[0].y + two[1].y) / 2, fingers: p.length,
    apart: Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y), turn: Math.atan2(two[1].y - two[0].y, two[1].x - two[0].x) / DEG,
  };
};
const takeHold = (moved) => { const g = grip(); hold = g && { ...g, view: { ...view }, moved }; };
function takeOver() {
  glides.view = null;
  flight = glides.me;
  last = null;
  if (!told) { told = true; post({ type: 'moved' }); }
}
const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  if (!touching.size) told = false;
  touching.set(e.pointerId, { x: e.clientX, y: e.clientY });
  takeHold(touching.size > 1);
});
canvas.addEventListener('pointermove', (e) => {
  if (!touching.has(e.pointerId) || !hold) return;
  touching.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const g = grip();
  if (!hold.moved && Math.hypot(g.x - hold.x, g.y - hold.y) < SLOP) return;
  if (!hold.moved) hold = { ...g, view: { ...view }, moved: true };
  takeOver();
  const was = hold.view;
  if (g.fingers > 1 && g.apart > 0 && hold.apart > 0) {
    view.distance = reach(was.distance * hold.apart / g.apart);
    view.bearing = was.bearing - halfTurn(hold.turn, g.turn);
  }
  /* The ground stays under the finger: longer up the screen, where it lies away from the eye. */
  const px = perPxAt(view.distance), across = -(g.x - hold.x) * px, up = (g.y - hold.y) * px / Math.sin(view.tilt * DEG);
  const b = view.bearing * DEG;
  view.x = Math.max(edge[0], Math.min(edge[2], was.x + across * Math.cos(b) + up * Math.sin(b)));
  view.z = Math.max(edge[1], Math.min(edge[3], was.z + across * Math.sin(b) - up * Math.cos(b)));
  ask();
});
/* Where a line of sight meets the ground: down it in short steps, then the last step cut finer. */
function groundUnder(x, y) {
  place(view);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(x / window.innerWidth * 2 - 1, 1 - y / window.innerHeight * 2), camera);
  const at = (s) => ray.ray.at(s, new THREE.Vector3());
  const under = (p) => p.y <= groundAt(p.x, p.z);
  for (let s = 0; s < 40000; s += Math.max(12, s * 0.01)) {
    if (!under(at(s))) continue;
    let lo = Math.max(0, s - Math.max(12, s * 0.011)), hi = s;
    for (let i = 0; i < 12; i += 1) { const mid = (lo + hi) / 2; if (under(at(mid))) hi = mid; else lo = mid; }
    return at(hi);
  }
  return null;
}
const lift = (e) => {
  if (!touching.has(e.pointerId)) return;
  touching.delete(e.pointerId);
  const tapped = hold && !hold.moved && !touching.size && e.type === 'pointerup';
  takeHold(true);
  if (!tapped || !island) return;
  /* A finger on a name means the place, not the hillside behind the letters. */
  const named = places.find((p) => p.el.style.visibility === 'visible' && inside(p.el, e.clientX, e.clientY));
  const spot = named ? named.at : groundUnder(e.clientX, e.clientY);
  if (spot) post({ type: 'press', x: spot.x, z: spot.z });
};
const inside = (el, x, y) => { const r = el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom + 14; };
for (const what of ['pointerup', 'pointercancel']) window.addEventListener(what, lift);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!touching.size) told = false;
  takeOver();
  view.distance = reach(view.distance * Math.exp(e.deltaY * 0.0012));
  ask();
}, { passive: false });

const freshFrame = () => { shown = null; ask(); };
document.addEventListener('visibilitychange', freshFrame);
/* A phone takes the graphics chip away from a page in the background, and gives it back empty. */
canvas.addEventListener('webglcontextrestored', freshFrame);
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  /* Setting off makes the map taller while the camera is on its way down: it goes on flying, to the new middle. */
  const left = glides.view ? Math.max(0, glides.view.t0 + glides.view.ms - performance.now()) : 0;
  if (last) (last.type === 'fit' ? fit : follow)(last, left);
  freshFrame();
});
`;

const HEARD_CODE = `
/* How far a finger may carry the map: the island, and the way if it starts beyond it. */
let edge = [-3000, -5000, 3000, 5000];
const heard = {
  route(m) {
    for (const { mesh } of way) reshape(mesh, laid(m.ahead));
    for (const { mesh } of walked) reshape(mesh, laid(m.behind));
    drawBeads(m.marks.filter((q) => q.kind === 'maneuver'));
    drawEnds(m.marks.filter((q) => q.kind !== 'maneuver'));
    for (const [x, z] of m.ahead) edge = [Math.min(edge[0], x), Math.min(edge[1], z), Math.max(edge[2], x), Math.max(edge[3], z)];
  },
  me(m) {
    me.ring = m.ring;
    /* The first fix is not a journey from the middle of the island. */
    glide('me', me, { x: m.x, z: m.z, bearing: m.bearing }, meShown ? 900 : 0, true);
    meShown = true;
  },
  /* Setting off is a flight down from the whole way to the traveller, not a cut. */
  camera(m) { foot(m.padding); follow(m, m.ms || (last ? 1300 : 0)); },
  fit(m) { foot(m.padding); fit(m, 700); },
  zoom(m) { last = null; glide('view', view, { distance: reach(view.distance * Math.pow(2, -m.by)) }, 260, false); },
  clear() { heard.route({ ahead: [], behind: [], marks: [] }); meShown = false; },
  names(m) { drawNames(m.names); },
  roads(m) {
    const lines = m.roads.map((r) => ({ half: r.half, line: alongGround(r.line, 0.8) }));
    reshape(road, band(lines));
    reshape(roadEdge, band(lines.map((r) => ({ half: r.half + 0.7, line: r.line }))));
  },
};
/* Above the app's own card when one stands over the map, and down in the corner when none does. */
const foot = (p) => document.documentElement.style.setProperty('--foot', (p.bottom > 100 ? p.bottom + 8 : 6) + 'px');
window.addEventListener('message', (e) => {
  let m = null;
  try { m = JSON.parse(typeof e.data === 'string' ? e.data : ''); } catch (err) { return; }
  if (!m || !island || !Object.prototype.hasOwnProperty.call(heard, m.type)) return;
  heard[m.type](m);
  freshFrame();
});
`;

export function navigationPage(island: string, base: string): string {
  const files = islandFiles(island, base);
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${STYLE}</style>
</head><body>
<div id="labels"></div>
<div id="credit">© OpenStreetMap contributors</div>
<div id="fail"></div>
<script>
${islandBoot(files)}</script>
<script type="module">
${islandStage(base)}
${CAMERA_CODE}
${GROUND_CODE}
${THINGS_CODE}
${ISLAND_PACE}
${PAINT_CODE}
${HANDS_CODE}
${HEARD_CODE}
${islandRest(files)}
/* Started before this module was even fetched. */
window.__started = true;
window.__island.then(async ([bin, blob, list]) => {
  const { meshes: [land], picture, deep } = readGlb(bin);
  const texture = await readPicture(blob);
  layPicture(land, picture);
  land.material.map = texture;
  addLeaves(land.material);
  const sea = makeSea(texture, picture, deep);
  scene.add(land, sea);
  groundAt = heightTable(land, picture);
  island = land;
  view = { ...view, midX: window.innerWidth / 2, midY: window.innerHeight / 2 };
  for (const a of list) stands.set(a.id, new THREE.Vector3(a.x, a.y + 4, a.z));
  post({ type: 'ready' });
  ask();
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__drawn = true; addTheRest(land, sea, picture); }));
}).catch((e) => {
  window.__forget('${files.land}');
  window.__forget('${files.small}');
  fail(String(e && e.message ? e.message : e));
});
</script>
</body></html>`;
}
