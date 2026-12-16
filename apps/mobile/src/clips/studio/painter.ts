/**
 * The camera's picture, drawn with a look on it.
 *
 * ONE CANVAS FOR ALL OF IT. What is on the screen, what is filmed and what a
 * photo is taken from are the same drawing, so nobody posts something other
 * than what they saw. It is done by the phone's graphics chip, because thirty
 * pictures a second with a face softened in them is more than a phone's
 * processor can do by hand.
 *
 * THE SKIN IS SOFTENED AND NEVER LIGHTENED. Small unevenness is averaged where
 * the colour is a skin's, whatever its tone, and the colour itself is left.
 */

import { PLAIN, WARP_NUMBER, type Look } from './effects.ts';
import { coverCrop } from './frame.ts';

export interface View { look: Look; softness: number; zoom: number }
export const PLAIN_VIEW: View = { look: PLAIN, softness: 0, zoom: 1 };

export interface Size { w: number; h: number }

export interface Painter {
  /** Draw what the camera sees now. False, and nothing drawn, until it has seen something. */
  paint(view: View): boolean;
  /** How big the canvas is. */
  resize(size: Size): void;
  /** The same moment once for each look, as separate pictures. Not while filming: it changes the canvas's size. */
  stills(size: Size, views: readonly View[]): HTMLCanvasElement[];
  /**
   * Is there something to draw with? A phone takes it back from a page that
   * has been behind another app, and gives it again a moment after it is asked.
   */
  ready(): Promise<boolean>;
  close(): void;
}

const CORNERS = `
attribute vec2 at;
varying vec2 v;
void main() {
  v = vec2(at.x, 1.0 - at.y);
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

/** `v` is where on the picture, from the top left. `tone` is saturation, contrast, lift, vignette. `more` is grain, softness, seconds. */
const COLOURS = `
precision highp float;
varying vec2 v;
uniform sampler2D pic;
uniform vec4 crop;
uniform vec3 gain;
uniform vec4 tone;
uniform vec3 more;
uniform int warp;
const vec3 LUMA = vec3(0.299, 0.587, 0.114);

vec2 bent(vec2 p) {
  if (warp == 1) return vec2(min(p.x, 1.0 - p.x), p.y);
  if (warp == 2) return p + 0.011 * vec2(sin(p.y * 24.0 + more.z * 2.4), cos(p.x * 17.0 + more.z * 1.9));
  if (warp == 3) return fract(p * 2.0);
  if (warp == 4) {
    vec2 c = p * 2.0 - 1.0;
    float r = length(c * vec2(0.5625, 1.0));
    return (c * min(1.0, 0.58 + 0.42 * r * r) + 1.0) * 0.5;
  }
  return p;
}

vec3 seen(vec2 p) { return texture2D(pic, crop.xy + clamp(p, 0.002, 0.998) * crop.zw).rgb; }

float skin(vec3 c) {
  float cb = 0.5 - 0.169 * c.r - 0.331 * c.g + 0.5 * c.b;
  float cr = 0.5 + 0.5 * c.r - 0.419 * c.g - 0.081 * c.b;
  return smoothstep(0.51, 0.54, cr) * (1.0 - smoothstep(0.68, 0.73, cr))
    * smoothstep(0.27, 0.32, cb) * (1.0 - smoothstep(0.49, 0.52, cb));
}

/* Neighbours are averaged only with neighbours like themselves, so an eye or the edge of a jaw stays sharp. */
vec3 softened(vec2 p) {
  vec3 here = seen(p);
  float on = more.y * skin(here);
  if (on < 0.02) return here;
  vec3 sum = here;
  float weight = 1.0;
  for (int i = 0; i < 16; i++) {
    float turn = float(i) * 2.39996;
    float reach = 0.0035 + 0.0075 * sqrt(float(i) / 16.0);
    vec3 near = seen(p + reach * vec2(cos(turn), sin(turn) * 0.5625));
    float like = 1.0 - smoothstep(0.04, 0.2, abs(dot(near - here, LUMA)));
    sum += near * like;
    weight += like;
  }
  return mix(here, sum / weight, on);
}

void main() {
  vec3 c = softened(bent(v)) * gain;
  c = mix(vec3(dot(c, LUMA)), c, tone.x);
  c = (c - 0.5) * tone.y + 0.5 + tone.z;
  c *= 1.0 - tone.w * smoothstep(0.32, 0.78, length(v - 0.5));
  float grain = fract(sin(dot(v * 913.0 + fract(more.z) * 71.0, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(clamp(c + (grain - 0.5) * more.x, 0.0, 1.0), 1.0);
}`;

function compiled(gl: WebGLRenderingContext, kind: number, words: string): WebGLShader {
  const shader = gl.createShader(kind);
  if (!shader) throw new Error('the graphics chip would not take a program');
  gl.shaderSource(shader, words);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'the program did not compile');
  return shader;
}

function linked(gl: WebGLRenderingContext): WebGLProgram {
  const program = gl.createProgram();
  if (!program) throw new Error('the graphics chip would not take a program');
  gl.attachShader(program, compiled(gl, gl.VERTEX_SHADER, CORNERS));
  gl.attachShader(program, compiled(gl, gl.FRAGMENT_SHADER, COLOURS));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'the program did not link');
  return program;
}

/** One triangle larger than the canvas, and one picture on it. */
function prepare(gl: WebGLRenderingContext, program: WebGLProgram): void {
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'at');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
}

/** Everything the graphics chip is told once, and again if it has forgotten. */
function setUp(gl: WebGLRenderingContext) {
  const program = linked(gl);
  prepare(gl, program);
  const place = (name: string) => gl.getUniformLocation(program, name);
  return { crop: place('crop'), gain: place('gain'), tone: place('tone'), more: place('more'), warp: place('warp') };
}

const BACK_WITHIN_MS = 2000;

/** Null where the browser has no graphics to lend. The phone's own camera is offered instead. */
export function createPainter(canvas: HTMLCanvasElement, video: HTMLVideoElement): Painter | null {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  let places = setUp(gl);
  // Unless this is said, a browser that took the graphics back never returns them.
  const taken = (event: Event): void => event.preventDefault();
  const returned = (): void => { places = setUp(gl); };
  canvas.addEventListener('webglcontextlost', taken);
  canvas.addEventListener('webglcontextrestored', returned);

  const paint = ({ look, softness, zoom }: View): boolean => {
    if (video.readyState < 2 || video.videoWidth === 0 || gl.isContextLost()) return false;
    const part = coverCrop({ w: video.videoWidth, h: video.videoHeight }, { w: canvas.width, h: canvas.height }, zoom);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
    gl.uniform4f(places.crop, part.x, part.y, part.w, part.h);
    gl.uniform3f(places.gain, ...look.gain);
    gl.uniform4f(places.tone, look.saturation, look.contrast, look.lift, look.vignette);
    gl.uniform3f(places.more, look.grain, softness, (performance.now() / 1000) % 1000);
    gl.uniform1i(places.warp, WARP_NUMBER[look.warp]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };
  const resize = ({ w, h }: Size): void => {
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  };

  return {
    paint,
    resize,
    stills(size, views) {
      const before = { w: canvas.width, h: canvas.height };
      resize(size);
      const pictures = views.map((view) => {
        paint(view);
        // Copied at once: a canvas like this one is wiped as soon as the browser has shown it.
        const copy = document.createElement('canvas');
        copy.width = size.w;
        copy.height = size.h;
        copy.getContext('2d')?.drawImage(canvas, 0, 0);
        return copy;
      });
      resize(before);
      return pictures;
    },
    ready: () => new Promise((done) => {
      if (!gl.isContextLost()) { done(true); return; }
      const timer = setTimeout(() => done(!gl.isContextLost()), BACK_WITHIN_MS);
      canvas.addEventListener('webglcontextrestored', () => { clearTimeout(timer); done(true); }, { once: true });
    }),
    close() {
      canvas.removeEventListener('webglcontextlost', taken);
      canvas.removeEventListener('webglcontextrestored', returned);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
