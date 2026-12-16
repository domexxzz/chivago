import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import type { Refusal } from './camera.ts';
import { makeRig, type Rig } from './rig.ts';

/* A browser made of nothing: enough of one to see which camera and which microphone are still on. */

class Track extends EventTarget {
  readyState = 'live';
  kind: string;
  constructor(kind: string) { super(); this.kind = kind; }
  stop(): void { this.readyState = 'ended'; }
  getSettings() { return { facingMode: 'environment' }; }
}
class Stream {
  tracks: Track[];
  constructor(tracks: Track[] = []) { this.tracks = tracks; }
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks.filter((t) => t.kind === 'video'); }
  getAudioTracks() { return this.tracks.filter((t) => t.kind === 'audio'); }
}
class Canvas extends EventTarget {
  width = 300; height = 150; gone = false;
  /** How many times a picture has been drawn on it. */
  times = 0;
  captureStream() { return new Stream([handed(new Track('video'), drawn)]); }
  getContext() {
    const told: Record<string, unknown> = {
      isContextLost: () => this.gone, getShaderParameter: () => true, getProgramParameter: () => true, getExtension: () => null, getAttribLocation: () => 0,
      drawArrays: () => { this.times += 1; },
    };
    return new Proxy(told, { get: (own, name) => own[name as string] ?? (() => ({})) });
  }
}

/** Keeps its last picture when the camera behind it stops, and has none of a new one until that begins. */
class Video {
  muted = false; readyState = 0; videoWidth = 1280; videoHeight = 720; slow = false;
  #from: unknown = null;
  get srcObject() { return this.#from; }
  set srcObject(from: unknown) { this.#from = from; this.readyState = 0; }
  async play() { if (!this.slow) this.readyState = 4; }
}

let cameras: Track[] = [];
let mics: Track[] = [];
let drawn: Track[] = [];
/** What has been asked for and not yet answered. Null while everything is answered at once. */
let questions: (() => void)[] | null = null;
const handed = (track: Track, pile: Track[]): Track => { pile.push(track); return track; };
const on = (pile: Track[]) => pile.filter((t) => t.readyState === 'live').length;
const settle = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
/** The screen is shown a few times over. */
const frames = async () => { for (let i = 0; i < 4; i += 1) await new Promise((done) => { setImmediate(done); }); };

const put = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
const NAMES = ['navigator', 'document', 'MediaRecorder', 'MediaStream', 'HTMLCanvasElement', 'requestAnimationFrame', 'cancelAnimationFrame'];
let before: [string, PropertyDescriptor | undefined][] = [];

beforeEach(() => {
  before = NAMES.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  [cameras, mics, drawn, questions] = [[], [], [], null];
  put('navigator', {
    mediaDevices: {
      getUserMedia: async (want: { video?: object; audio?: boolean }) => {
        if (questions) await new Promise<void>((answer) => { questions!.push(answer); });
        return new Stream([...(want.video ? [handed(new Track('video'), cameras)] : []), ...(want.audio ? [handed(new Track('audio'), mics)] : [])]);
      },
    },
  });
  put('document', {});
  put('MediaStream', Stream);
  put('HTMLCanvasElement', Canvas);
  put('MediaRecorder', class { static isTypeSupported() { return true; } constructor() { throw new Error('this phone will not'); } });
  put('requestAnimationFrame', (draw: () => void) => setImmediate(draw));
  put('cancelAnimationFrame', (due: NodeJS.Immediate) => clearImmediate(due));
});
afterEach(() => {
  for (const [name, was] of before) { if (was) Object.defineProperty(globalThis, name, was); else Reflect.deleteProperty(globalThis, name); }
  mock.restoreAll();
});

function stand() {
  const canvas = new Canvas();
  const lost: Refusal[] = [];
  const video = new Video();
  const rig = makeRig({ canvas: canvas as unknown as HTMLCanvasElement, video: video as unknown as HTMLVideoElement, onLost: (why) => lost.push(why) });
  assert.ok(rig, 'it would not film at all');
  return { rig: rig as Rig, canvas, video, lost };
}

describe('the microphone', () => {
  test('answered after they changed their mind, is put straight down again', async () => {
    const { rig } = stand();
    await rig.open('environment', false);
    questions = [];
    const late = rig.listen(true);
    await rig.listen(false);
    questions.forEach((answer) => answer());
    assert.equal(await late, false);
    assert.equal(mics.length, 1);
    assert.equal(on(mics), 0, 'it was left listening');
    rig.close();
  });

  test('asked for twice, is held once, and leaving lets go of it', async () => {
    const { rig } = stand();
    await rig.open('environment', false);
    questions = [];
    const asked = [rig.listen(true), rig.listen(false), rig.listen(true)];
    questions.forEach((answer) => answer());
    assert.equal((await Promise.all(asked)).at(-1), true);
    assert.equal(on(mics), 1);
    rig.close();
    assert.equal(on(mics), 0);
    assert.equal(on(cameras), 0);
  });
});

describe('the camera', () => {
  test('answered after they left, is turned off at once', async () => {
    const { rig } = stand();
    questions = [];
    const late = rig.open('environment', true);
    rig.close();
    questions.forEach((answer) => answer());
    assert.deepEqual(await late, { is: 'stale' });
    assert.equal(on(cameras) + on(mics), 0);
  });

  test('turned round twice in a hurry, leaves one on', async () => {
    const { rig } = stand();
    await rig.open('environment', true);
    const turns = [rig.open('user', true), rig.open('environment', true)];
    assert.deepEqual((await Promise.all(turns)).map((o) => o.is), ['stale', 'on']);
    assert.equal(on(cameras), 1);
    assert.equal(on(mics), 1, 'the microphone is kept through a turn');
    rig.close();
  });

  test('leaves its last picture standing until the other one has sent its first', async () => {
    const { rig, canvas, video } = stand();
    await rig.open('environment', false);
    questions = [];
    video.slow = true;
    const opening = rig.open('user', false);
    let ready = false;
    void opening.then(() => { ready = true; });
    const before = canvas.times;
    await frames();
    assert.equal(canvas.times, before, 'a camera that had been turned off was drawn again');
    questions.forEach((answer) => answer());
    await frames();
    assert.equal(ready, false, 'it was said to be on with nothing to show');
    video.readyState = 4;
    assert.equal((await opening).is, 'on');
    assert.ok(canvas.times > before);
    rig.close();
  });

  test('that never sends a picture is not waited for for ever', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { rig, video } = stand();
    video.slow = true;
    const opening = rig.open('environment', false);
    await settle();
    mock.timers.tick(1500);
    assert.equal((await opening).is, 'on');
    rig.close();
    mock.timers.reset();
  });

  test('taken by another app, says so, and only once it was not us', async () => {
    const { rig, lost } = stand();
    await rig.open('environment', false);
    cameras[0]!.dispatchEvent(new Event('ended'));
    assert.deepEqual(lost, ['busy']);
    rig.shut();
    cameras[0]!.dispatchEvent(new Event('ended'));
    assert.deepEqual(lost, ['busy']);
    rig.close();
  });
});

describe('what the picture is drawn with', () => {
  test('is asked for back when the phone takes it, and waited for', async () => {
    const { rig, canvas, lost } = stand();
    canvas.gone = true;
    const gone = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(gone);
    assert.ok(gone.defaultPrevented, 'without this it never comes back');
    assert.deepEqual(lost, ['blank']);
    const opening = rig.open('environment', false);
    await settle();
    canvas.gone = false;
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    assert.equal((await opening).is, 'on');
    rig.close();
  });

  test('that does not come back is a refusal, not a black clip', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    mock.method(console, 'warn', () => {});
    const { rig, canvas } = stand();
    canvas.gone = true;
    const opening = rig.open('environment', true);
    await settle();
    mock.timers.tick(2000);
    assert.deepEqual(await opening, { is: 'refused', why: 'blank' });
    assert.equal(on(cameras) + on(mics), 0);
    rig.close();
    mock.timers.reset();
  });
});

test('a phone that will not record leaves nothing running behind it', async () => {
  const { rig } = stand();
  await rig.open('environment', false);
  assert.throws(() => rig.film(null, false), /will not/);
  assert.equal(drawn.length, 1);
  assert.equal(on(drawn), 0);
  rig.close();
});
