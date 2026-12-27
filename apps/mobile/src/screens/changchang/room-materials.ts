/**
 * What the 3D room's surfaces are made of: photographs that are already lit.
 *
 * Nothing here is shaded again. Blender worked out the sun, the bounce off the
 * floor and the shade under the shelf, and the phone only has to show it. The
 * one light worked out live is the one that cannot be photographed beforehand:
 * the shadow ChangChang throws, and the sun on ChangChang.
 */

import * as THREE from 'three';
import { ROOM } from './room-numbers.ts';
import { surfaceOf, type LayerName } from './room-view.ts';

/** Shared by everything that moves in the breeze. */
export interface Breeze { value: number }

const PICTURE_VERTEX = /* glsl */`
attribute float aSway;
uniform float uTime;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  // Two breaths out of step, so it never comes round to where it began.
  float gust = sin(uTime * 0.9 + p.y * 2.1 + p.x * 3.0) + 0.45 * sin(uTime * 2.3 + p.x * 9.0 + p.y * 4.0);
  p.x += aSway * gust;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

/* The picture as it is: decoding and encoding it again would only round it. Its colour is already multiplied by its
   cover, so an edge blends with what is behind it and not with black. */
const PICTURE_FRAGMENT = /* glsl */`
uniform sampler2D uPicture;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(uPicture, vUv); }`;

const SEA_FRAGMENT = /* glsl */`
uniform sampler2D uPicture;
uniform float uTime;
uniform float uWaterline;
varying vec2 vUv;
void main() {
  float under = clamp((uWaterline - vUv.y) / uWaterline, 0.0, 1.0);
  float ripple = sin(vUv.y * 260.0 / (0.35 + under) + uTime * 1.7) + sin(vUv.y * 410.0 - uTime * 1.1 + vUv.x * 30.0);
  vec2 at = vUv + vec2(ripple * 0.0016 * under, ripple * 0.0007 * under);
  vec4 c = texture2D(uPicture, at);
  gl_FragColor = vec4(c.rgb + 0.035 * under * max(0.0, ripple - 1.35), 1.0);
}`;

/**
 * Drawn in order and never depth-tested: every layer already knows what it is
 * in front of. Not `transparent`, because three draws those after everything
 * solid, and that would put the walls over ChangChang.
 */
const laid = {
  depthTest: false, depthWrite: false, transparent: false, toneMapped: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

const picture = (map: THREE.Texture, time: Breeze) => new THREE.ShaderMaterial({
  ...laid, vertexShader: PICTURE_VERTEX, fragmentShader: PICTURE_FRAGMENT, uniforms: { uPicture: { value: map }, uTime: time },
});

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, order: number): THREE.Mesh {
  if (!geometry.getAttribute('aSway')) {
    geometry.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count), 1));
  }
  const m = new THREE.Mesh(geometry, material);
  m.renderOrder = order;
  m.frustumCulled = false;
  return m;
}

/** An upright rectangle facing the door. */
export function upright({ left, right, low, high, z }: { left: number; right: number; low: number; high: number; z: number }): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(right - left, high - low).translate((left + right) / 2, (low + high) / 2, z);
}

/** How far the breeze moves a point of the room: leaf tips, the hem of the curtain, the woven fish. */
function swayOf(name: LayerName, x: number, y: number): number {
  if (name === 'near') return x < -0.98 && y < 1.9 ? 0.0035 * Math.min(1, (1.9 - y) / 1.4) * (y > 0.8 && y < 1.02 ? 0.3 : 1) : 0;
  if (name !== 'front') return 0;
  if (y < 1.2) return 0.011 * Math.max(0, y - 0.3) ** 1.3;
  // Hung from the ceiling, so what is lower swings wider. The lamp is heavier than the fish.
  return (x > -0.2 ? 0.0022 : 0.012) * Math.max(0, 2.1 - y);
}

function geometryOf(name: LayerName): THREE.BufferGeometry {
  const { positions, uvs, indices } = surfaceOf(name);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  const sway = Float32Array.from({ length: positions.length / 3 }, (_, i) => swayOf(name, positions[i * 3]!, positions[i * 3 + 1]!));
  g.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
  return g;
}

export const layerMesh = (name: LayerName, map: THREE.Texture, time: Breeze, order: number): THREE.Mesh =>
  mesh(geometryOf(name), picture(map, time), order);

export function seaMesh(map: THREE.Texture, time: Breeze, order: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    ...laid, blending: THREE.NoBlending, vertexShader: PICTURE_VERTEX, fragmentShader: SEA_FRAGMENT,
    uniforms: { uPicture: { value: map }, uTime: time, uWaterline: { value: ROOM.sea.waterline } },
  });
  return mesh(upright(ROOM.sea), material, order);
}

export const cardMesh = (rect: Parameters<typeof upright>[0], map: THREE.Texture, time: Breeze, order: number): THREE.Mesh =>
  mesh(upright(rect), picture(map, time), order);

/**
 * Where ChangChang's shadow falls on a layer: over the very shape its picture
 * is laid on, so it climbs the skirting and bends over the cushion.
 *
 * It takes away exactly the sun that was photographed there and nothing else,
 * so it is dark across a sunny board, and gone where the board was in shade
 * already. That is what `sunlit` is: how much of each spot's colour is the
 * sun's doing. A coral cushion goes a deeper coral in the shade and not grey,
 * which is why the wall is multiplied and nothing black is laid on it.
 */
export function shadowCatcher(name: LayerName, layer: THREE.Texture, sunlit: THREE.Texture, order: number): THREE.Mesh {
  const [left, right, low, high] = ROOM.spread;
  const material = new THREE.ShadowMaterial({ ...laid, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunlit = { value: sunlit };
    shader.uniforms.uLayer = { value: layer };
    shader.uniforms.uEye = { value: new THREE.Vector3(...ROOM.eye) };
    shader.uniforms.uSpread = { value: new THREE.Vector4(left, low, right - left, high - low) };
    shader.vertexShader = `varying vec3 vRoom;\nvarying vec2 vLayer;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = (modelMatrix * vec4(position, 1.0)).xyz;\nvLayer = uv;');
    shader.fragmentShader = `varying vec3 vRoom;\nvarying vec2 vLayer;\nuniform sampler2D uSunlit;\nuniform sampler2D uLayer;\nuniform vec3 uEye;\nuniform vec4 uSpread;\n${shader.fragmentShader}`
      .replace(/gl_FragColor = vec4\([^;]*;/, `
        vec2 seen = uEye.xy + (vRoom.xy - uEye.xy) * uEye.z / (uEye.z - vRoom.z);
        vec3 sun = texture2D(uSunlit, (seen - uSpread.xy) / uSpread.zw).rgb;
        gl_FragColor = vec4(1.0 - sun * (1.0 - getShadowMask()) * texture2D(uLayer, vLayer).a, 1.0);`)
      .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
  };
  const shape = geometryOf(name);
  // three.js divides by the length of a normal here, and a missing one has none.
  shape.computeVertexNormals();
  const m = mesh(shape, material, order);
  m.receiveShadow = true;
  return m;
}

const PLAIN_FILM = /vec3 AgXToneMapping\([^]*?\n}/;
/** Middle grey, where the film's curve turns, on the scale three.js counts light in: 0 to 1 over 16.5 stops. */
const MIDDLE_GREY = (10 / 16.5).toFixed(5);
const QUARTER_STOP = (0.25 / 16.5).toFixed(5);

/**
 * The film the room was photographed on. three.js has the same film with the
 * contrast left out, and on that ChangChang came out paler than their own room.
 * Measured against Blender's over 4,000 colours: 10 parts in 255 off as it
 * comes, 3 with these two numbers.
 */
export const roomFilm = (): string => (THREE.ShaderChunk.tonemapping_pars_fragment.match(PLAIN_FILM)?.[0] ?? '')
  .replace('AgXToneMapping', 'roomFilm')
  .replace('color = clamp( color, 0.0, 1.0 );', `color = clamp( ${MIDDLE_GREY} + ( color - ${MIDDLE_GREY} - ${QUARTER_STOP} ) * 1.2, 0.0, 1.0 );`);

/** The sun as it reaches ChangChang: through two windows, past their bars, with a palm outside. */
export function dappleSun(dapple: THREE.Texture) {
  const { right, up, centre, size } = ROOM.light;
  return (shader: Parameters<THREE.Material['onBeforeCompile']>[0]) => {
    shader.uniforms.uDapple = { value: dapple };
    shader.uniforms.uAcross = { value: new THREE.Vector3(...right) };
    shader.uniforms.uAbove = { value: new THREE.Vector3(...up) };
    shader.uniforms.uMiddle = { value: new THREE.Vector3(...centre) };
    shader.vertexShader = `varying vec3 vRoom;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRoom = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = `varying vec3 vRoom;\nuniform sampler2D uDapple;\nuniform vec3 uAcross;\nuniform vec3 uAbove;\nuniform vec3 uMiddle;\n${roomFilm()}\n${shader.fragmentShader}`
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = roomFilm(gl_FragColor.rgb);')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        `getDirectionalLightInfo( directionalLight, directLight );
        vec3 fromMiddle = vRoom - uMiddle;
        directLight.color *= texture2D(uDapple, vec2(dot(fromMiddle, uAcross), dot(fromMiddle, uAbove)) / ${size.toFixed(2)} + 0.5).r;`,
      ));
  };
}

/** Dust in the sunbeam: a few specks, seen only where the light is. */
export function dust(time: Breeze, sharp: number): THREE.Points {
  const count = 34;
  const seed = Float32Array.from({ length: count * 3 }, (_, i) => (Math.sin((i + 1) * 78.233) * 43758.5453) % 1).map(Math.abs);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  const material = new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uTime: time, uSharp: { value: sharp } },
    vertexShader: /* glsl */`
uniform float uTime;
uniform float uSharp;
varying float vLit;
void main() {
  vec3 s = position;
  vec3 p = vec3(mix(-0.95, 0.75, fract(s.x + uTime * 0.006 * (0.4 + s.y))), mix(0.1, 1.45, fract(s.y - uTime * 0.008 * (0.3 + s.z))), mix(-0.9, 0.5, s.z));
  p.x += 0.03 * sin(uTime * 0.5 + s.z * 40.0);
  // The beam comes down from the left: bright along it, nothing outside it.
  float off = p.y - (1.15 - 0.42 * (p.x + 0.95));
  vLit = (1.0 - smoothstep(0.12, 0.42, abs(off))) * (0.45 + 0.55 * sin(uTime * (0.6 + s.x) + s.y * 30.0));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSharp * (1.3 + 2.1 * s.x);
}`,
    fragmentShader: /* glsl */`
varying float vLit;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * max(0.0, vLit) * 0.42 * (1.0 - smoothstep(0.2, 1.0, d)), 1.0);
}`,
  });
  const p = new THREE.Points(g, material);
  p.frustumCulled = false;
  return p;
}
