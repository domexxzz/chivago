/**
 * How ChangChang's own shape is bent, wherever the character is drawn.
 *
 * Home's card and the room both use this, so the two are one animal: the same
 * joints, the same lids, the same follow-through. What differs between them is
 * the light, and that stays with each scene.
 */

import * as THREE from 'three';
import { ARM, EYE_A, EYE_B, EYE_RADIUS, HEAD, SPINE, TAIL } from './rig.ts';

/**
 * The blink, drawn rather than moved.
 *
 * There is no eyelid in this model and no eyeball either - the eyes are
 * painted into the base colour map. So the lid is a line swept down across
 * the two eye spheres in OBJECT space, repainting what it passes as fur and
 * leaving a lash line at its edge. Object space and not UV: the atlas is
 * thousands of photogrammetry patches, so a rectangle of UV is not a region
 * of face, while a sphere in object space is exactly one.
 *
 * `vRestPos` is the vertex's position BEFORE skinning, so the eyes stay
 * where they are on the face however far the head has turned.
 *
 * The lid runs from 1.12 to -0.12 rather than 1 to 0, so that with the eyes
 * open the sweep is entirely above the eye and cannot tint the top of it,
 * and with them shut it is entirely below and nothing is left peeking.
 */
const BLINK_VERTEX = 'varying vec3 vRestPos;\n';
const BLINK_FRAGMENT = /* glsl */`
varying vec3 vRestPos;
uniform float uBlink;
uniform vec3 uEyeA;
uniform vec3 uEyeB;
uniform float uEyeRadius;
uniform vec3 uLid;
uniform vec3 uLash;
`;
const BLINK_BODY = /* glsl */`
{
  float dA = distance(vRestPos, uEyeA);
  float dB = distance(vRestPos, uEyeB);
  vec3 centre = dA < dB ? uEyeA : uEyeB;
  float inEye = 1.0 - smoothstep(uEyeRadius * 0.55, uEyeRadius, min(dA, dB));
  if (inEye > 0.001 && uBlink > 0.001) {
    float h = (vRestPos.y - (centre.y - uEyeRadius)) / (2.0 * uEyeRadius);
    float lid = mix(1.12, -0.12, uBlink);
    float covered = smoothstep(lid - 0.07, lid + 0.03, h) * inEye;
    diffuseColor.rgb = mix(diffuseColor.rgb, uLid, covered);
    float lash = (1.0 - smoothstep(0.0, 0.05, abs(h - lid))) * inEye;
    diffuseColor.rgb = mix(diffuseColor.rgb, uLash, lash * 0.85);
  }
}
`;

/**
 * The skinning, as a patch on three's standard vertex shader.
 *
 * Two bones, one float of weight each, and a rotation about each bone's
 * pivot. It goes in the shader and not in JavaScript because the alternative
 * is rewriting 155,527 positions and normals on the CPU every frame, which
 * is several milliseconds of a sixteen-millisecond budget to do work the GPU
 * does for nothing.
 *
 * THE ARM TURNS ABOUT Z AND THE TAIL ABOUT Y, which is not arbitrary. The arm
 * is raised out to the side, so a wave tips the hand side to side across the
 * viewer's eye - that is a turn about the axis pointing at the camera. The
 * tail hangs behind, so a wag sweeps it left and right about the upright.
 *
 * Normals are rotated too. Leaving them is the classic skinning bug: the mesh
 * moves and the shading stays behind, so a waving arm lights as though it
 * never left its old position.
 */
const SKIN_HEAD = /* glsl */`
attribute float aArm;
attribute float aTail;
attribute float aHead;
attribute float aSpine;
uniform float uArm;
uniform float uArmOut;
uniform float uTail;
uniform float uSpine;
uniform vec3 uHeadTurn;
uniform vec3 uArmPivot;
uniform vec3 uTailPivot;
uniform vec3 uHeadPivot;
uniform vec3 uSpinePivot;

vec3 chivagoSpinX(vec3 p, vec3 pivot, float a) {
  vec3 q = p - pivot;
  float c = cos(a); float s = sin(a);
  return pivot + vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c);
}
vec3 chivagoSpinY(vec3 p, vec3 pivot, float a) {
  vec3 q = p - pivot;
  float c = cos(a); float s = sin(a);
  return pivot + vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c);
}
vec3 chivagoSpinZ(vec3 p, vec3 pivot, float a) {
  vec3 q = p - pivot;
  float c = cos(a); float s = sin(a);
  return pivot + vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z);
}

/* The arm: the swing, then the reach toward the viewer. Two axes, so the
   hand travels round rather than along.

   The second angle is named reach and not out, because out is a storage
   qualifier in GLSL: a parameter called that compiles to nothing, the
   material's program fails to link, and the whole mascot disappears while
   its shadow - an unpatched mesh - carries on being drawn underneath. */
vec3 chivagoArm(vec3 p, vec3 pivot, float swing, float reach, float w) {
  vec3 r = chivagoSpinZ(p, pivot, swing * w);
  return chivagoSpinY(r, pivot, reach * w);
}

/* Yaw, then pitch, then roll - the order a head moves in. */
vec3 chivagoHead(vec3 p, vec3 pivot, vec3 turn, float w) {
  vec3 r = chivagoSpinY(p, pivot, turn.x * w);
  r = chivagoSpinX(r, pivot, turn.y * w);
  return chivagoSpinZ(r, pivot, turn.z * w);
}
`;

/** Every angle the shader reads. One set per character, shared by all its materials. */
export interface MascotDrive {
  arm: { value: number };
  armOut: { value: number };
  tail: { value: number };
  spine: { value: number };
  blink: { value: number };
  /** Yaw, pitch, roll in one vector, so the shader takes one uniform. */
  head: { value: THREE.Vector3 };
}

export const newDrive = (): MascotDrive => ({
  arm: { value: 0 }, armOut: { value: 0 }, tail: { value: 0 }, spine: { value: 0 }, blink: { value: 0 },
  head: { value: new THREE.Vector3(0, 0, 0) },
});

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

const BEND = `
               transformed = chivagoArm(transformed, uArmPivot, uArm, uArmOut, aArm);
               transformed = chivagoSpinY(transformed, uTailPivot, uTail * aTail);
               transformed = chivagoHead(transformed, uHeadPivot, uHeadTurn, aHead);
               /* LAST, and that is what makes it their parent: the limbs pose
                  about their own joints first, then the whole posed upper
                  body swings over the hips. */
               transformed = chivagoSpinZ(transformed, uSpinePivot, uSpine * aSpine);`;

function joints(shader: Shader, drive: MascotDrive): void {
  shader.uniforms.uArm = drive.arm;
  shader.uniforms.uArmOut = drive.armOut;
  shader.uniforms.uTail = drive.tail;
  shader.uniforms.uHeadTurn = drive.head;
  shader.uniforms.uSpine = drive.spine;
  shader.uniforms.uArmPivot = { value: new THREE.Vector3(...ARM.pivot) };
  shader.uniforms.uTailPivot = { value: new THREE.Vector3(...TAIL.pivot) };
  shader.uniforms.uHeadPivot = { value: new THREE.Vector3(...HEAD.pivot) };
  shader.uniforms.uSpinePivot = { value: new THREE.Vector3(0, SPINE.hip, 0) };
}

/** The coat: bent at the joints, normals and all, with lids that close. */
export function bendCoat(shader: Shader, drive: MascotDrive): void {
  joints(shader, drive);
  shader.uniforms.uBlink = drive.blink;
  shader.uniforms.uEyeA = { value: new THREE.Vector3(...EYE_A) };
  shader.uniforms.uEyeB = { value: new THREE.Vector3(...EYE_B) };
  shader.uniforms.uEyeRadius = { value: EYE_RADIUS };
  // Linear, because `diffuseColor` is linear by this point in the
  // shader: the map is decoded from sRGB before anything reads it.
  // Constants and not a texture sample, because an offset UV in a
  // shattered atlas lands somewhere else on the animal entirely.
  shader.uniforms.uLid = { value: new THREE.Color(0.86, 0.83, 0.8) };
  shader.uniforms.uLash = { value: new THREE.Color(0.1, 0.07, 0.06) };

  shader.vertexShader = (BLINK_VERTEX + SKIN_HEAD + shader.vertexShader)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n               vRestPos = position;${BEND}`)
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
               objectNormal = chivagoArm(objectNormal, vec3(0.0), uArm, uArmOut, aArm);
               objectNormal = chivagoSpinY(objectNormal, vec3(0.0), uTail * aTail);
               objectNormal = chivagoHead(objectNormal, vec3(0.0), uHeadTurn, aHead);
               objectNormal = chivagoSpinZ(objectNormal, vec3(0.0), uSpine * aSpine);`,
    );
  shader.fragmentShader = (BLINK_FRAGMENT + shader.fragmentShader)
    .replace('#include <map_fragment>', `#include <map_fragment>\n${BLINK_BODY}`);
}

/** The same bend for the picture a light takes of the coat. Without it a waving arm throws a hanging arm's shadow. */
export function bendShadow(shader: Shader, drive: MascotDrive): void {
  joints(shader, drive);
  shader.vertexShader = (SKIN_HEAD + shader.vertexShader)
    .replace('#include <begin_vertex>', `#include <begin_vertex>${BEND}`);
}
