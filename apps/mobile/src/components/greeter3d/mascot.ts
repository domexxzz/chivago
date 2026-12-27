/**
 * ChangChang as an object a scene can hold: loaded, dressed, and moved.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { widthFor } from './choreography.ts';
import { bakeQuantisedMesh } from './dequantize.ts';
import { bendCoat, bendShadow, newDrive } from './mascot-shader.ts';
import { performer, type Moment, type Performer } from './performer.ts';
import { weightBuffers } from './rig.ts';

export interface Mascot {
  /** Stands on y = 0, one unit tall. Empty until it has loaded. */
  body: THREE.Group;
  performer: Performer;
  ready(): boolean;
  /** Nobody is waiting any more: a model still on its way is thrown away when it lands. */
  leave(): void;
  /** Moves every joint to where it should be now, and says what the pose is. */
  step(now: number, watch: number): Moment;
}

interface Asked {
  uri: string;
  still: boolean;
  /** More for the coat's shader, after its own: what this scene's light needs. */
  coat?: (shader: Parameters<THREE.Material['onBeforeCompile']>[0]) => void;
  /** True where a light throws its shadow, which costs drawing it twice. */
  shadows?: boolean;
  onReady: () => void;
  onFail: () => void;
}

export function mascot({ uri, still, coat, shadows = false, onReady, onFail }: Asked): Mascot {
  const body = new THREE.Group();
  const drive = newDrive();
  const acting = performer(still, performance.now());
  let loaded = false;
  let gone = false;

  const dress = (mesh: THREE.Mesh) => {
    // Before anything reads a position: the detailed build is quantised.
    bakeQuantisedMesh(mesh);
    const material = mesh.material as THREE.MeshStandardMaterial;
    /*
      TWO BAKES, TWO MATERIALS, AND ONLY ONE OF THEM WANTS TO BE TOLD
      ANYTHING.

      The small build carries COLOR_0 and no maps, and three only reads
      vertex colour when the material is told to; its roughness has to
      be set here because there is nothing else to set it.

      The detailed build carries all three maps, and every line above
      would have quietly destroyed them: `roughness` multiplies the
      roughness map rather than replacing it, so 0.72 would have made
      the whole animal uniformly damp, and `metalness = 0` would have
      cancelled the metal channel that makes the camera a camera. When
      there are maps, the right amount of interference is none.
    */
    material.vertexColors = !!mesh.geometry.attributes.color;
    if (!material.map) {
      material.roughness = 0.72;
      material.metalness = 0;
    }

    // The weights, computed once, here, from the positions this mesh
    // actually has. `rig.ts` has the measurements behind the radii.
    const { arm, tail, head, spine } = weightBuffers(mesh.geometry.attributes.position.array as ArrayLike<number>);
    mesh.geometry.setAttribute('aArm', new THREE.BufferAttribute(arm, 1));
    mesh.geometry.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
    mesh.geometry.setAttribute('aHead', new THREE.BufferAttribute(head, 1));
    mesh.geometry.setAttribute('aSpine', new THREE.BufferAttribute(spine, 1));

    material.onBeforeCompile = (shader) => { bendCoat(shader, drive); coat?.(shader); };
    material.needsUpdate = true;
    if (!shadows) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const seenByTheSun = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    seenByTheSun.onBeforeCompile = (shader) => bendShadow(shader, drive);
    mesh.customDepthMaterial = seenByTheSun;
  };

  // The detailed build ships EXT_meshopt_compression (quantised, 7.8 MB ->
  // 3.2 MB) so phones can afford it; without the decoder it will not load.
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(
    uri,
    (gltf) => {
      if (gone) { discard(gltf.scene); return; }
      gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) dress(o as THREE.Mesh); });
      // The bake stands the model on y=0, centred, exactly one unit tall,
      // so nothing here has to measure it.
      body.add(gltf.scene);
      loaded = true;
      onReady();
    },
    undefined,
    () => { if (!gone) onFail(); },
  );

  return {
    body,
    performer: acting,
    ready: () => loaded,
    leave() { gone = true; },
    step(now, watch) {
      const m = acting.at(now, watch);
      drive.arm.value = m.arm;
      drive.armOut.value = m.armOut;
      drive.tail.value = m.tail;
      drive.spine.value = m.spine;
      drive.blink.value = m.blink;
      drive.head.value.set(m.yaw, m.pitch, m.roll);
      const { pose } = m;
      body.position.set(pose.drift, pose.lift, 0);
      // Pivoting at the feet, which is where a standing body bends from.
      body.scale.set(widthFor(pose.squash), pose.squash, widthFor(pose.squash));
      body.rotation.z = pose.lean;
      // A quarter of the pointer, and chased slowly: the body is the part
      // that gives in last.
      const wantedYaw = pose.turn + (still ? 0 : watch) * 0.25;
      body.rotation.y += (wantedYaw - body.rotation.y) * 0.08;
      return m;
    },
  };
}

/** Everything under `root` handed back to the graphics card. */
export function discard(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    mesh.customDepthMaterial?.dispose();
    for (const material of mesh.material ? [mesh.material].flat() : []) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}

/**
 * A SOFT SHADOW, because the hard one was most of what made ChangChang look
 * pasted on.
 *
 * This was a flat disc at a single opacity: a grey ellipse with a crisp
 * edge, which is a sticker's drop shadow and not light. Real contact
 * shadow is dark and tight where the feet meet the ground and fades to
 * nothing a short way out, so the texture below is a radial gradient
 * painted once into a canvas - dense in the middle, gone at the rim -
 * and the disc samples it.
 *
 * `ink` is the ground's own dark. A neutral shadow on a coloured ground
 * reads as dirt.
 */
export function contactShadow(ink: string, size: number, dense: number) {
  const pixels = 128;
  const pad = document.createElement('canvas');
  pad.width = pixels;
  pad.height = pixels;
  const brush = pad.getContext('2d')!;
  const gradient = brush.createRadialGradient(pixels / 2, pixels / 2, 0, pixels / 2, pixels / 2, pixels / 2);
  gradient.addColorStop(0, `rgba(${ink}, ${dense})`);
  gradient.addColorStop(0.45, `rgba(${ink}, ${dense * 0.53})`);
  gradient.addColorStop(1, `rgba(${ink}, 0)`);
  brush.fillStyle = gradient;
  brush.fillRect(0, 0, pixels, pixels);
  const texture = new THREE.CanvasTexture(pad);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 1 });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
  disc.rotation.x = -Math.PI / 2;
  return {
    disc,
    /**
     * The shadow does the work a shadow does: it says how high off the
     * ground the body is. It shrinks and fades as the mascot rises, which
     * is the only cue in the scene that distinguishes a jump from the
     * same body simply drawn larger.
     *
     * Squashed in LOCAL Y, not z: the plane is rotated flat, so its own y is
     * the world's z. Scaling z here would stretch the plane along its own
     * normal and do nothing at all, which is a quiet way to spend an afternoon.
     */
    under(lift: number, drift: number) {
      const height = Math.max(0, lift);
      const spread = Math.max(0.5, 1 - height * 1.4);
      disc.scale.set(spread, spread * 0.62, 1);
      material.opacity = Math.max(0.25, 1 - height * 1.8);
      disc.position.x = drift;
    },
  };
}
