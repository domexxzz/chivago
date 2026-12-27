/**
 * ChangChang, alive, on the web. The island's greeter in three dimensions.
 *
 * A MODEL FILE, WHICH `creature3d/Creature3D.tsx` REFUSES, AND WHY THAT IS
 * NOT A CONTRADICTION. That file's rule is "no model file, for the same
 * reason the SVG marks have no photograph: a downloaded monkey carries
 * somebody's licence and somebody's idea of a monkey". Both halves of that
 * are about REAL ANIMALS drawn by STRANGERS - a licence this project cannot
 * show, and a claim about wildlife it cannot check. Neither applies here:
 * ChangChang is this project's own character, made for this project, and is
 * not a species. The primitives rule guards the five companions and the
 * seventy-seven emblems, and it still does. See `packages/core/greeters.ts`
 * for the line between the three lists.
 *
 * WHAT IS IN THE FILE. 39,726 triangles, no textures, colour on the vertices.
 * The source bake was 7.1 million triangles and a fragmented 4K atlas -
 * `scripts/mascot-bake/reduce.mjs` explains why the atlas had to go before
 * the mesh could be simplified at all, and is the pipeline that did it.
 *
 * WEB ONLY, loaded AFTER the screen has painted, like the companion's room
 * and for the same reason: three.js plus the model is most of a megabyte, and
 * what somebody looks at while it arrives must be the mascot, not a space
 * where the mascot will be. `GreeterScene.tsx` owns that switch; this file is
 * only ever reached once the decision has been made.
 */

import React from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Greeter } from '@chivago/core';
import { dayArc, hourFrom } from '../island-clock.ts';
import type { ClipName } from './choreography.ts';
import { contactShadow, discard, mascot } from './mascot.ts';
import { LOOK_YAW } from './performer.ts';

/** The light at that hour, as the rest of the island already reckons it. */
function lightingFor(hour: number) {
  const { day, arc, golden } = dayArc(hour);
  return {
    /*
      A GREETER IS NEVER SHOWN IN THE DARK. The companion's room dims at
      night because the room is the island and the island does get dark. This
      is a character on a white card, and a mascot lit the way a beach is lit
      at ten at night reads as a rendering fault, not as nightfall - measured
      on this card at 22:00, where white fur came out grey-blue. Night here
      is a COOLER light, barely a dimmer one.
    */
    key: day ? 1.5 + arc * 1.3 : 1.6,
    ambient: day ? 1.4 + arc * 0.5 : 1.7,
    /*
      The night key is a LAMP, not the moon. A cool white key drains the blue
      out of the coat and the bag - the pattern that is most of why the
      detailed build is worth its size - and leaves a grey animal that looks
      switched off. The island's own lights are warm, the comment above says
      a greeter is never shown in the dark, and warm light is the half of
      "friendly" that costs nothing. The cool stays in the fill, where it
      separates the silhouette without touching the colours.
    */
    warm: new THREE.Color(day ? mixHex('#ffffff', '#ffd9a8', golden) : '#ffeedd'),
    sky: day ? new THREE.Color('#dff1f7').lerp(new THREE.Color('#ffe7c4'), golden) : new THREE.Color('#dde7f3'),
    ground: day ? new THREE.Color('#cfe3d8') : new THREE.Color('#a8b4c4'),
  };
}

const mixHex = (a: string, b: string, k: number) => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - k) + ((pb >> shift) & 255) * k);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

export function Greeter3D({
  greeter, modelUri, height, label, still, onTap,
}: {
  greeter: Greeter;
  /** Already resolved for this platform by the caller; this file never guesses. */
  modelUri: string;
  height: number;
  label: string;
  /** Reduce-motion. Still means still: the pose holds and nothing loops. */
  still: boolean;
  onTap?: (clip: ClipName) => void;
}) {
  const host = React.useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    const el = host.current;
    if (!el) return undefined;

    const hour = hourFrom(window.location.search) ?? new Date().getHours();
    const light = lightingFor(hour);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth || 320, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    /*
      Tone mapping, which this scene went without and should not have.
      Untouched, three clips anything over white and a lit white animal in a
      bright scene loses its whole face to a flat blown-out patch. ACES rolls
      the highlights off instead, which is what keeps the fur reading as fur
      where the key light lands on it.
    */
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', label);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = `${height}px`;
    renderer.domElement.style.touchAction = 'pan-y';
    // Always a pointer: a tap always does something now, whether or not the
    // card passed a handler of its own.
    renderer.domElement.style.cursor = 'pointer';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    /*
      IMAGE-BASED LIGHTING, which is most of the difference between a
      character and a toy made of shiny plastic.

      Two directional lights give a surface exactly two highlights: two hard
      dots, in the same place on every material, however the roughness map
      says that part should behave. An environment lights it from everywhere
      at once, so a glossy camera body picks up a broad soft reflection while
      the fur beside it stays matte - the map finally gets to mean something.

      `RoomEnvironment` rather than a downloaded HDRI: it is generated in
      code from three's own examples, so there is no image to license, host
      or wait for, and it is the neutral soft-box every product render uses.
    */
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    pmrem.dispose();

    // Dialled back now the environment carries the base: these shape the
    // light rather than supplying all of it.
    scene.add(new THREE.HemisphereLight(light.sky, light.ground, light.ambient * 0.5));
    const key = new THREE.DirectionalLight(light.warm, light.key * 0.75);
    key.position.set(2.2, 3.4, 2.6);
    scene.add(key);
    // Tinted to the shore he now stands on, so the light on him belongs to
    // the same picture as the ground under him.
    const fill = new THREE.DirectionalLight(0xd8f1f7, 0.38);
    fill.position.set(-2.4, 1.2, -1.8);
    scene.add(fill);

    const camera = new THREE.PerspectiveCamera(32, (el.clientWidth || 320) / height, 0.1, 40);
    // Closer than it was: he sat small in a wide band with dead space either
    // side, and empty frame is its own kind of floating.
    camera.position.set(0, 0.58, 1.95);
    camera.lookAt(0, 0.5, 0);

    // Tinted toward the shore it sits on rather than grey, and strong enough
    // to be seen on sunlit sand.
    const shadow = contactShadow('26, 62, 76', 1.25, 0.6);
    shadow.disc.position.y = 0.002;
    shadow.under(0, 0);
    scene.add(shadow.disc);

    let alive = true;
    let frame = 0;
    let pointerYaw = 0;

    const draw = (now: number) => {
      if (resident.ready()) {
        const { pose } = resident.step(now, pointerYaw);
        shadow.under(pose.lift, pose.drift);
      }
      renderer.render(scene, camera);
      if (alive) frame = requestAnimationFrame(draw);
    };

    const onPointerMove = (e: PointerEvent) => {
      const box = renderer.domElement.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width - 0.5;
      pointerYaw = Math.max(-LOOK_YAW, Math.min(LOOK_YAW, x * LOOK_YAW * 2));
    };
    const onLeave = () => { pointerYaw = 0; };
    const onClick = () => {
      const clip = resident.performer.tap(performance.now());
      // Which one, so the card can let it speak only when it is greeting.
      if (clip) onTap?.(clip);
    };

    const resident = mascot({
      uri: modelUri,
      still,
      onReady: () => {
        // One frame drawn straight away, before any loop. A background tab,
        // a throttled host or anything else that is slow to grant the first
        // animation frame would otherwise show an empty canvas over the
        // portrait, which is worse than either on its own.
        renderer.render(scene, camera);
        renderer.domElement.addEventListener('pointermove', onPointerMove);
        renderer.domElement.addEventListener('pointerleave', onLeave);
        renderer.domElement.addEventListener('click', onClick);
        // It says hello when it arrives. The one performance that needs no
        // prompting is the one the card is for.
        if (!still) resident.performer.play('greet', performance.now() + 350);
        frame = requestAnimationFrame(draw);
      },
      // A greeter that will not load is not an error worth showing anybody:
      // the painted portrait is already on screen behind this.
      onFail: () => { if (alive) setFailed(true); },
    });
    scene.add(resident.body);

    const onResize = () => {
      const w = el.clientWidth || 320;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', onResize);

    return () => {
      alive = false;
      resident.leave();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      renderer.domElement.removeEventListener('click', onClick);
      discard(scene);
      // The generated environment is a render target's texture and is not
      // reached by the traversal above; without this every remount of the
      // card leaks one cube map.
      environment.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, [greeter.key, modelUri, height, label, still, onTap]);

  // Nothing of its own to show: the portrait underneath stays visible.
  if (failed) return null;

  return <div ref={host} style={{ width: '100%', height }} />;
}
