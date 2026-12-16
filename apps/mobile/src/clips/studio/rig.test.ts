import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import type { Refusal } from './camera.ts';
import { makeRig, type Rig } from './rig.ts';
import { playInto, speaker, type Sound } from './sounds.ts';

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
const NAMES = ['AudioContext', 'navigator', 'document', 'MediaRecorder', 'MediaStream', 'HTMLCanvasElement', 'requestAnimationFrame', 'cancelAnimationFrame'];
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

describe('the song somebody films to, on an iPhone switched to silent', () => {
  /** Where in the song each one playing out loud began. */
  let playing: number[] = [];
  class Speaker {
    state = 'running'; destination = {};
    async resume() {}
    async suspend() {}
    createMediaStreamDestination() { return { stream: new Stream([new Track('audio')]) }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createBufferSource() {
      const outs: unknown[] = [];
      let began = 0;
      return {
        connect: (out: unknown) => { outs.push(out); }, disconnect() {},
        start: (_: number, at: number) => { began = at; if (outs.includes(this.destination)) playing = [...playing, at]; },
        stop: () => { playing = playing.filter((at) => at !== began); },
      };
    }
  }
  class Recorder extends EventTarget {
    static isTypeSupported() { return true; }
    state = 'inactive'; mimeType = 'video/mp4';
    start() { this.state = 'recording'; }
    pause() { this.state = 'paused'; }
    resume() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.dispatchEvent(Object.assign(new Event('dataavailable'), { data: new Blob(['film']) }));
      this.dispatchEvent(new Event('stop'));
    }
  }
  /** As Safari has it: told that the page only plays, it ends every microphone, and lends none. */
  const session = {
    now: 'auto',
    get type() { return this.now; },
    set type(to: string) { this.now = to; if (to === 'playback') mics.forEach((mic) => mic.stop()); },
  };
  /** A song comes out of a silent phone when the page has said that it plays, or while it is listening. */
  const isHeard = () => playing.length > 0 && (session.type === 'playback' || on(mics) > 0);
  const song = { key: 'sneaky-snitch', heard: { duration: 62 }, from: 0 } as unknown as Sound;
  /** Pressed in the panel, which plays it before the page has thought about the microphone. */
  const press = () => playInto(song, [speaker().destination]);

  beforeEach(() => {
    playing = [];
    session.now = 'auto';
    put('AudioContext', Speaker);
    put('MediaRecorder', Recorder);
    const { mediaDevices } = navigator;
    const ask = mediaDevices.getUserMedia.bind(mediaDevices);
    put('navigator', {
      audioSession: session,
      mediaDevices: { getUserMedia: async (want: MediaStreamConstraints) => {
        const lent = await ask(want);
        if (session.type === 'playback') lent.getAudioTracks().forEach((mic) => mic.stop());
        return lent;
      } },
    });
  });

  test('is heard from the first moment of the clip to its last, and goes on where it was after a rest', async () => {
    let now = 1000;
    mock.method(performance, 'now', () => now);
    const { rig } = stand();
    await rig.open('environment', false);
    rig.film(song, false);
    assert.ok(isHeard(), 'nobody filming could hear it');
    assert.deepEqual(playing, [0]);
    now += 4000;
    rig.hold();
    assert.deepEqual(playing, []);
    now += 9000;
    rig.film(song, false);
    assert.ok(isHeard(), 'it was not heard after the rest');
    assert.deepEqual(playing, [4]);
    await rig.finish();
    assert.deepEqual(playing, []);
    rig.close();
    assert.equal(session.type, 'auto', 'the phone was not given its sound back');
  });

  test('is heard with the microphone on as well, which is not taken away for it', async () => {
    const { rig } = stand();
    await rig.open('environment', true);
    press()();
    rig.film(song, true);
    assert.ok(isHeard());
    assert.equal(on(mics), 1, 'the voice was lost');
    rig.close();
  });

  test('is heard as it is chosen, as soon as the microphone it makes needless is put down', async () => {
    const { rig } = stand();
    await rig.open('environment', true);
    const stop = press();
    assert.equal(on(mics), 1, 'the microphone was taken before anybody said to');
    await rig.listen(false);
    assert.ok(isHeard());
    stop();
    rig.close();
  });

  test('does not stand in the way of a microphone asked for after it, or of one that comes with the other camera', async () => {
    const { rig } = stand();
    await rig.open('environment', false);
    press()();
    assert.equal(await rig.listen(true), true);
    assert.equal(on(mics), 1);
    await rig.listen(false);
    assert.equal((await rig.open('user', true)).is, 'on');
    assert.equal(on(mics), 1);
    rig.close();
  });

  test('gives the phone its sound back when they go to another app, and is heard again when they come back to finish', async () => {
    const { rig } = stand();
    await rig.open('environment', false);
    rig.film(song, false);
    rig.hold();
    rig.shut();
    assert.equal(session.type, 'auto');
    await rig.open('environment', false);
    rig.film(song, false);
    assert.ok(isHeard());
    rig.close();
  });

  test('does not cost them the camera when the phone will not be told', async () => {
    mock.method(console, 'warn', () => {});
    const { rig } = stand();
    await rig.open('environment', false);
    Object.defineProperty(navigator, 'audioSession', { value: { get type() { return 'auto'; }, set type(_: string) { throw new Error('no'); } } });
    press()();
    assert.equal((await rig.open('user', true)).is, 'on');
    assert.equal(on(mics), 1);
    rig.close();
  });

  test('is heard when the microphone was refused', async () => {
    const { rig } = stand();
    await rig.open('environment', false);
    mock.method(console, 'warn', () => {});
    mock.method(navigator.mediaDevices, 'getUserMedia', async () => { throw new DOMException('no', 'NotAllowedError'); });
    assert.equal(await rig.listen(true), false);
    rig.film(song, true);
    assert.ok(isHeard());
    rig.close();
  });
});
