/**
 * ChangChang's room with its depth back.
 *
 * WEB ONLY, loaded after the screen has painted; `RoomScene.tsx` owns that
 * switch and keeps the flat room underneath until this one has drawn itself.
 * The walls, the shelf and the palm are lit photographs hung at their real
 * distance (`room-view.ts`). ChangChang is the one live thing among them, lit
 * by a picture of this same room and by the sun through its own windows, and
 * throws a shadow on the floor the photographs were taken of.
 */

import React from 'react';
import * as THREE from 'three';
import type { ChangChangKeepsake, KeepsakeKind } from '@chivago/core';
import { photoUri } from '../../api/photos.ts';
import type { ClipName } from '../../components/greeter3d/choreography.ts';
import { contactShadow, discard, mascot, type Mascot } from '../../components/greeter3d/mascot.ts';
import { follow } from './room-hand.ts';
import { KEEPSAKE_PICTURES, ROOM_PICTURES } from './room-pictures.ts';
import { cardMesh, dappleSun, dust, layerMesh, seaMesh, shadowCatcher, type Breeze } from './room-materials.ts';
import { ROOM } from './room-numbers.ts';
import { OUTSIDE, REST_EYE, ROOM_ASPECT, clampEye, eyeAt, frustumFrom, rockAt, slotRect, type Vec3 } from './room-view.ts';

/** Finer than this is paid for in battery and seen by nobody. */
const SHARPEST = 2.5;
/** Slower than this on average and the picture is made coarser rather than left to stutter. */
const SLOW_FRAME_MS = 40;
const FRAMES_JUDGED = 45;
/** No picture was asked for in this long: the page was hidden, and that says nothing about the phone. */
const AWAY_MS = 250;
/** A 120 Hz screen gets every second frame, and a 60 or 90 Hz one gets them all. */
const SHORTEST_FRAME_MS = 10;

type Name = keyof typeof ROOM_PICTURES;
type Pictures = Record<Name, THREE.Texture> & { kept: THREE.Texture[] };

const ALWAYS: Name[] = ['sea', 'shell', 'cushion', 'near', 'front'];
const FOR_EGG: Name[] = ['nest', 'egg', 'rim'];
/** Read by the light and never looked at, so their colours are left as they are. */
const FOR_LIGHT: Name[] = ['sunlit', 'dapple', 'around'];

async function fetchPictures(isEgg: boolean, kinds: readonly KeepsakeKind[], sharpen: number): Promise<Pictures> {
  const loader = new THREE.TextureLoader();
  const load = async (path: string, seen: boolean) => {
    const t = await loader.loadAsync(photoUri(path));
    // Shown exactly as it is, already multiplied by its own cover; see PICTURE_FRAGMENT.
    t.premultiplyAlpha = seen;
    t.anisotropy = sharpen;
    return t;
  };
  const names = [...ALWAYS, ...(isEgg ? FOR_EGG : FOR_LIGHT)];
  const [room, kept] = await Promise.all([
    Promise.all(names.map((n) => load(ROOM_PICTURES[n], !FOR_LIGHT.includes(n)))),
    Promise.all(kinds.map((k) => load(KEEPSAKE_PICTURES[k], true))),
  ]);
  return { ...Object.fromEntries(names.map((n, i) => [n, room[i]!])), kept } as Pictures;
}

/** The walls and everything standing by them, back to front. */
function furnish(scene: THREE.Scene, p: Pictures, breeze: Breeze, sharp: number, shadows: boolean): void {
  scene.add(
    seaMesh(p.sea, breeze, -90),
    layerMesh('shell', p.shell, breeze, -80),
    ...(shadows ? [shadowCatcher('shell', p.shell, p.sunlit, -78)] : []),
    layerMesh('cushion', p.cushion, breeze, -70),
    ...(shadows ? [shadowCatcher('cushion', p.cushion, p.sunlit, -68)] : []),
    layerMesh('near', p.near, breeze, -60),
    ...p.kept.map((t, i) => cardMesh(slotRect(i), t, breeze, -50 + i)),
    layerMesh('front', p.front, breeze, -30),
    dust(breeze, sharp),
  );
}

/** The egg in its nest. Leans about where it touches the cloth. */
function layEgg(scene: THREE.Scene, p: Pictures, breeze: Breeze) {
  const egg = layerMesh('egg', p.egg, breeze, -19);
  const [x, y, z] = [ROOM.stand[0], ROOM.stand[1] + 0.1, ROOM.stand[2]];
  egg.geometry.translate(-x, -y, -z);
  egg.position.set(x, y, z);
  scene.add(layerMesh('nest', p.nest, breeze, -20), egg, layerMesh('rim', p.rim, breeze, -18));
  return egg;
}

function lightChangChang(scene: THREE.Scene, renderer: THREE.WebGLRenderer, around: THREE.Texture) {
  around.colorSpace = THREE.SRGBColorSpace;
  around.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = pmrem.fromEquirectangular(around);
  pmrem.dispose();
  scene.environment = room.texture;
  scene.environmentIntensity = ROOM.light.brightest;

  const [r, g, b] = ROOM.light.colour;
  const sun = new THREE.DirectionalLight(new THREE.Color(r, g, b), ROOM.light.strength);
  const middle = new THREE.Vector3(...ROOM.light.centre);
  sun.target.position.copy(middle);
  sun.position.copy(middle).addScaledVector(new THREE.Vector3(...ROOM.light.way), -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.012;
  Object.assign(sun.shadow.camera, { left: -1.05, right: 1.05, top: 1.05, bottom: -1.05, near: 1, far: 9 });
  scene.add(sun, sun.target);
  return () => { room.dispose(); sun.shadow.dispose(); };
}

interface Asked {
  width: number;
  keepsakes: readonly ChangChangKeepsake[];
  /** How tall the resident is in the room's own measure; null while it is an egg. */
  stands: number | null;
  modelUri: string;
  /** Reduce-motion: nothing moves unless a finger moves it. */
  still: boolean;
  /** True once the room has drawn itself, false if it stops being able to. */
  onLive: (live: boolean) => void;
  onPerform?: (clip: ClipName) => void;
}

/** The canvas, and the camera that stands where Blender's stood. */
function makeCanvas(host: HTMLElement, width: number, shadows: boolean) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SHARPEST));
  renderer.setClearColor(OUTSIDE);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = ROOM.light.exposure;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { display: 'block', touchAction: 'pan-y', cursor: 'pointer' });
  host.appendChild(canvas);
  const resize = (to: number) => renderer.setSize(to, Math.round(to * ROOM_ASPECT));
  resize(width);

  const camera = new THREE.PerspectiveCamera();
  const look = ([x, y, z]: Vec3) => {
    const f = frustumFrom([x, y, z], 0.5);
    camera.position.set(x, y, z);
    camera.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, 0.5, 30);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  };
  return { renderer, canvas, camera, look, resize };
}

/** Makes the picture coarser on a phone that cannot keep up, instead of letting it stutter. */
function pace(renderer: THREE.WebGLRenderer) {
  let frames = 0;
  let since = 0;
  let last = 0;
  /** Before each picture and not after it: changing how fine it is wipes the canvas. */
  return (now: number) => {
    if (now - last > AWAY_MS) frames = 0;
    last = now;
    if (frames === 0) since = now;
    frames += 1;
    if (frames <= FRAMES_JUDGED) return;
    const sharp = renderer.getPixelRatio();
    if ((now - since) / FRAMES_JUDGED > SLOW_FRAME_MS && sharp > 1) renderer.setPixelRatio(Math.max(1, sharp * 0.7));
    frames = 0;
  };
}

interface Room {
  resize: (width: number) => void;
  leave: () => void;
}

interface Lives {
  /** Moves whoever lives here, `ms` into the visit. */
  step: (now: number, ms: number, watch: number) => void;
  tap: (now: number) => void;
}

function eggLives(scene: THREE.Scene, p: Pictures, breeze: Breeze): Lives {
  const egg = layEgg(scene, p, breeze);
  let touchedAt: number | null = null;
  return {
    step(now, ms) { egg.rotation.z = rockAt(ms, touchedAt === null ? null : now - touchedAt); },
    tap(now) { touchedAt = now; },
  };
}

function changChangLives(scene: THREE.Scene, resident: Mascot, stands: number, onPerform?: (clip: ClipName) => void): Lives {
  const shadow = contactShadow('52, 30, 14', 1.15, 0.62);
  shadow.disc.position.y = 0.004;
  (shadow.disc.material as THREE.Material).toneMapped = false;
  const ground = new THREE.Group();
  ground.position.set(...ROOM.stand);
  ground.scale.setScalar(stands);
  ground.add(resident.body, shadow.disc);
  scene.add(ground);
  return {
    step(now, _ms, watch) {
      const { pose } = resident.step(now, watch);
      shadow.under(pose.lift, pose.drift);
    },
    tap(now) {
      const clip = resident.performer.tap(now);
      if (clip) onPerform?.(clip);
    },
  };
}

type Stage = ReturnType<typeof makeCanvas> & { scene: THREE.Scene; breeze: Breeze; still: boolean };

interface Running {
  stop: () => void;
  /** The canvas was wiped: draw even if nothing has moved. */
  redraw: () => void;
}

/** Draws the room until told to stop. */
function live({ renderer, canvas, camera, look, scene, breeze, still }: Stage, resident: Lives): Running {
  let frame = 0;
  let onscreen = true;
  const watcher = new IntersectionObserver(([entry]) => { onscreen = !!entry?.isIntersecting; });
  watcher.observe(canvas);
  const hand = follow(canvas, () => { if (!still) resident.tap(performance.now()); });
  const keepUp = pace(renderer);
  const began = performance.now();
  let before = began;
  let drawnFrom: Vec3 | null = null;

  const draw = (now: number) => {
    const pull = hand.step(now, Math.min(0.1, Math.max(0, now - before) / 1000));
    before = now;
    const ms = Math.max(0, now - began);
    const eye = still ? clampEye([REST_EYE[0] + pull.x, REST_EYE[1] + pull.y, REST_EYE[2]]) : eyeAt(ms, pull.x, pull.y);
    // With motion reduced only a finger changes anything, so the same picture is not drawn over and over.
    if (still && drawnFrom && Math.hypot(eye[0] - drawnFrom[0], eye[1] - drawnFrom[1]) < 1e-4) return;
    drawnFrom = eye;
    look(eye);
    if (!still) breeze.value = ms / 1000;
    resident.step(now, still ? 0 : ms, pull.watch);
    renderer.render(scene, camera);
  };
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (!onscreen || now - before < SHORTEST_FRAME_MS) return;
    if (!still) keepUp(now);
    draw(now);
  };
  // One straight away: a throttled page may be slow to grant the first frame, and an empty canvas must never be shown.
  draw(began);
  frame = requestAnimationFrame(loop);
  return {
    stop() { cancelAnimationFrame(frame); watcher.disconnect(); hand.stop(); },
    redraw() { drawnFrom = null; draw(performance.now()); },
  };
}

/** Builds the room in `host`. */
function open(host: HTMLElement, kinds: readonly KeepsakeKind[], asked: Omit<Asked, 'keepsakes'> & { onRestored: () => void }): Room {
  const { stands, still, onLive, onRestored } = asked;
  const stage: Stage = { ...makeCanvas(host, asked.width, stands !== null), scene: new THREE.Scene(), breeze: { value: 0 }, still };
  const { renderer, canvas, scene, breeze } = stage;
  const undo: (() => void)[] = [];
  let running: Running | null = null;
  let alive = true;
  const close = () => {
    alive = false;
    for (const step of undo.splice(0)) step();
  };
  const show = (resident: Lives) => {
    running = live(stage, resident);
    undo.push(running.stop);
    onLive(true);
  };
  // The graphics card was taken away. The flat room is still underneath, and this one is built again if it comes back.
  const lost = (e: Event) => { e.preventDefault(); close(); onLive(false); };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  fetchPictures(stands === null, kinds, Math.min(4, renderer.capabilities.getMaxAnisotropy())).then((p) => {
    const { kept, ...room } = p;
    const dropPictures = () => { for (const t of [...Object.values(room), ...kept]) t.dispose(); };
    if (!alive) { dropPictures(); return; }
    undo.push(dropPictures);
    furnish(scene, p, breeze, renderer.getPixelRatio(), stands !== null);
    if (stands === null) { show(eggLives(scene, p, breeze)); return; }
    const lightsOut = lightChangChang(scene, renderer, p.around);
    const resident = mascot({
      uri: asked.modelUri, still, shadows: true, coat: dappleSun(p.dapple),
      onReady: () => {
        if (!alive) return;
        // Greets as it comes into view, which is what somebody opening this door came for.
        if (!still) resident.performer.play('greet', performance.now() + 900);
        show(changChangLives(scene, resident, stands, asked.onPerform));
      },
      // The flat room underneath already has ChangChang in it, so there is nothing to say.
      onFail: close,
    });
    undo.push(lightsOut, () => resident.leave());
  }).catch(close);

  return {
    resize(to) { stage.resize(to); running?.redraw(); },
    leave() {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      close();
      onLive(false);
      discard(scene);
      renderer.dispose();
      // Given back now and not whenever it is tidied up: a browser only has so many.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

export function Room3D({ keepsakes, width, stands, modelUri, still, onLive, onPerform }: Asked) {
  const host = React.useRef<HTMLDivElement | null>(null);
  const room = React.useRef<Room | null>(null);
  const kinds = keepsakes.map((k) => k.kind).join();
  const wide = React.useRef(width);
  const [visit, setVisit] = React.useState(0);
  const onRestored = React.useCallback(() => setVisit((n) => n + 1), []);

  // Before the room is built, so that it is built at this width. After that, turning the phone only stretches the
  // canvas: a width is never a reason to build it again.
  React.useEffect(() => { wide.current = width; room.current?.resize(width); }, [width]);
  React.useEffect(() => {
    if (!host.current) return undefined;
    try {
      room.current = open(host.current, kinds ? kinds.split(',') as KeepsakeKind[] : [], { width: wide.current, stands, modelUri, still, onLive, onPerform, onRestored });
    } catch {
      // No WebGL on this machine. The flat room is on screen and stays there.
      onLive(false);
    }
    return () => { room.current?.leave(); room.current = null; };
  }, [kinds, stands, modelUri, still, onLive, onPerform, onRestored, visit]);

  return <div ref={host} style={{ width, height: Math.round(width * ROOM_ASPECT) }} />;
}
