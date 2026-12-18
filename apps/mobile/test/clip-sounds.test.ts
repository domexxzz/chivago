/** Filming to the sound of somebody's clip: from the clip itself, and from the sounds most filmed to. */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { act, createElement as h } from 'react';
import { SONGS } from '@chivago/core';

import type { MakeRig, Rig } from '../src/clips/studio/rig.ts';
import { soundPickKey, type ClipSound, type SoundPick } from '../src/clips/studio/sound-pick.ts';
import type { StudioTools } from '../src/components/clips/studio/ClipStudio.tsx';
import { ClipsScreen } from '../src/screens/ClipsScreen.tsx';
import { clip } from './clip-fixtures.ts';
import { composer } from './composer-rig.ts';
import { mount, mountScreen, refuses, server, settle, type Mounted } from './interact.ts';

const SONG = SONGS[0]!;
const ANA: ClipSound = { clipId: 'hers', by: 'Ana', media: '/community/media/hers' };
const DAO: ClipSound = { clipId: 'first', by: 'Dao', media: '/community/media/first' };
const undo: (() => void)[] = [];
afterEach(() => { while (undo.length) undo.pop()!(); });

describe('on a clip', () => {
  const watch = async (over: Parameters<typeof clip>[0]) => {
    const net = server({ 'GET /community/clips': { clips: [clip(over)], next: null } });
    undo.push(net.restore);
    const used: string[] = [];
    const onUseSound = (pick: SoundPick, from: string) => { used.push(`${soundPickKey(pick)} from ${from}`); };
    const ui = await mountScreen(h(ClipsScreen, { onBack: () => {}, onCreate: () => {}, onToast: () => {}, onOpenPlace: () => {}, onUseSound }));
    return { ui, used };
  };

  test('a clip with its own sound offers it, named for whoever filmed it, and one press goes to film to it', async () => {
    const { ui, used } = await watch({ id: 'hers', originalSound: ANA });
    assert.match(ui.text(), /Original sound Ana Use this sound/);
    await ui.press('Use this sound: Original sound · Ana');
    assert.deepEqual(used, ['clip:hers from hers']);
    ui.unmount();
  });

  test('a clip filmed to somebody else\'s sound offers that one, and its panel says what it is', async () => {
    const { ui, used } = await watch({ id: 'mine', sound: 'clip:first', originalSound: DAO });
    assert.match(ui.text(), /Original sound Dao/);
    await ui.press('Original sound by Dao');
    assert.match(ui.text(), /Anybody can film a Spark of their own to it/);
    await ui.press('Use this sound');
    assert.deepEqual(used, ['clip:first from mine']);
    ui.unmount();
  });

  test('a song of ours is named as the song, and a photo or a sound taken down offers nothing', async () => {
    const sung = await watch({ sound: SONG.key, originalSound: null });
    assert.match(sung.ui.text(), /Monkeys Spinning Monkeys/);
    assert.doesNotMatch(sung.ui.text(), /Original sound/);
    sung.ui.unmount();
    const gone = await watch({ sound: 'clip:gone', originalSound: null });
    assert.doesNotMatch(gone.ui.text(), /Original sound|Use this sound/);
    gone.ui.unmount();
  });

  test('a clip can be reported for somebody else\'s song or film in it', async () => {
    const net = server({
      'GET /community/clips': { clips: [clip({ id: 'one', originalSound: ANA })], next: null },
      'POST /community/posts/one/report': { reported: true },
    });
    undo.push(net.restore);
    const ui = await mountScreen(h(ClipsScreen, { onBack: () => {}, onCreate: () => {}, onToast: () => {}, onOpenPlace: () => {} }));
    await ui.press('More');
    await ui.press('Report');
    await ui.press(/song or film/);
    assert.deepEqual(net.calls.find((c) => c.path === '/community/posts/one/report')?.body, { reason: 'copyright' });
    ui.unmount();
  });
});

describe('on the camera page', () => {
  let playing = 0;
  /** Decodes the bytes it is given as the name of what was fetched. "quiet" has nothing in it to hear, and "broken" cannot be read. */
  class FakeSpeaker {
    state = 'suspended';
    destination = {};
    resume = async () => {};
    suspend = async () => {};
    decodeAudioData = async (bytes: ArrayBuffer) => {
      const name = new TextDecoder().decode(bytes);
      if (name === 'broken') throw new DOMException('Unable to decode audio data', 'EncodingError');
      const samples = name === 'quiet' ? new Float32Array(64) : Float32Array.from({ length: 64 }, (_, i) => Math.sin(i) * 0.4);
      return { duration: 62, name, numberOfChannels: 1, length: samples.length, getChannelData: () => samples };
    };
    createBufferSource = () => ({ connect: () => {}, disconnect: () => {}, start: () => { playing += 1; }, stop: () => { playing -= 1; } });
  }
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, writable: true, value: FakeSpeaker });

  /** Every file asked for, by the clip it is the file of, and the way to let it come. */
  let files: Record<string, { come: () => void; fail: () => void }> = {};
  beforeEach(() => { files = {}; playing = 0; });

  const arrive = async (sound: SoundPick | null, routes: Parameters<typeof server>[0] = {}) => {
    const net = server({ 'POST /community/posts': clip({ id: 'new' }), ...routes });
    const api = globalThis.fetch;
    globalThis.fetch = ((input: string, init?: RequestInit) => {
      const id = /\/community\/media\/([^/?]+)$/.exec(String(input))?.[1];
      if (!id) return api(input, init);
      return new Promise((done, refuse) => {
        files[id] = {
          come: () => done({ ok: true, arrayBuffer: async () => new TextEncoder().encode(id).buffer } as Response),
          fail: () => refuse(new TypeError('offline')),
        };
        init?.signal?.addEventListener('abort', () => refuse(new DOMException('given up on', 'AbortError')));
      });
    }) as typeof fetch;
    undo.push(() => { globalThis.fetch = api; net.restore(); });
    const did: string[] = [];
    const rig = {
      open: async () => ({ is: 'on', facing: 'environment', torch: false }),
      listen: async (on: boolean) => on,
      film: (heard: { key: string } | null) => { did.push(`film to ${heard?.key ?? 'nothing'}`); },
      finish: async () => new Blob(['film'], { type: 'video/mp4' }), stills: () => [],
      ...Object.fromEntries(['shut', 'look', 'resize', 'wake', 'hold', 'drop', 'close'].map((name) => [name, () => {}])),
    } as unknown as Rig;
    const tools: StudioTools = { able: true, makeRig: (() => rig) as MakeRig, cameras: async () => 1, drawCard: async () => new Blob() };
    const ui = mount(composer({ sound, tools }));
    await act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); });
    return { ui, net, filmed: () => did };
  };

  const filmFor = async (ui: Mounted, ms: number) => {
    let now = performance.now();
    const clock = mock.method(performance, 'now', () => now);
    undo.push(() => clock.mock.restore());
    await ui.press('Start filming');
    now += ms;
    await act(async () => { await new Promise((done) => setTimeout(done, 120)); });
    await ui.press('Use this clip');
    await settle();
  };

  test('the sound of the clip they came from is fetched from that clip, named above the picture, and goes up as its sound', async () => {
    const { ui, net, filmed } = await arrive({ clip: DAO });
    assert.deepEqual(Object.keys(files), ['first']);
    files.first!.come();
    await settle();
    assert.ok(ui.find('Sound: Original sound · Dao'));
    await filmFor(ui, 4000);
    await ui.pressText(/^Post$/);
    await settle();
    assert.deepEqual(filmed(), ['film to clip:first']);
    assert.equal((net.calls.find((call) => call.method === 'POST')?.body as { sound?: string }).sound, 'clip:first');
    ui.unmount();
  });

  test('a clip with nothing in it to hear is said to have no sound, and the camera films without one', async () => {
    const { ui, filmed } = await arrive({ clip: { clipId: 'quiet', by: 'Ek', media: '/community/media/quiet' } });
    files.quiet!.come();
    await settle();
    assert.match(ui.text(), /That Spark has no sound to film to/);
    await ui.press('Start filming');
    assert.deepEqual(filmed(), ['film to nothing']);
    ui.unmount();
  });

  test('a clip whose sound this phone cannot read is said to have no sound, not to need a better connection', async () => {
    const { ui } = await arrive({ clip: { clipId: 'broken', by: 'Ek', media: '/community/media/broken' } });
    files.broken!.come();
    await settle();
    assert.match(ui.text(), /That Spark has no sound to film to/);
    assert.doesNotMatch(ui.text(), /did not load/);
    ui.unmount();
  });

  test('a clip whose sound was taken down before it went up says so in the corner, and is not offered again', async () => {
    const { ui } = await arrive({ clip: DAO }, {
      'POST /community/posts': refuses('SOUND_UNAVAILABLE', 'The sound in this clip has been taken down, so the clip cannot be posted.'),
    });
    files.first!.come();
    await settle();
    await filmFor(ui, 4000);
    await ui.pressText(/^Post$/);
    await settle();
    await ui.press('Not posted. Tap to see why');
    assert.match(ui.text(), /The sound in this clip has been taken down/);
    assert.equal(ui.find('Try again'), undefined);
    ui.unmount();
  });

  test('the sound panel lists the sounds most filmed to, and one press fetches it, plays it and keeps it', async () => {
    const { ui, filmed } = await arrive(null, {
      'GET /community/sounds': { sounds: [{ clipId: 'first', by: 'Dao', media: '/community/media/first', cover: null, uses: 12 }] },
    });
    await ui.press('Add sound');
    await settle();
    assert.match(ui.text(), /Popular on ChivarGo Original sound · Dao 12 Sparks/);
    await ui.press('Original sound · Dao');
    files.first!.come();
    await settle();
    assert.equal(playing, 1, 'it was not played as it was chosen');
    await ui.press('Close');
    assert.ok(ui.find('Sound: Original sound · Dao'));
    await ui.press('Start filming');
    assert.deepEqual(filmed(), ['film to clip:first']);
    ui.unmount();
  });

  test('when there are none, or the list does not come, the panel has what it always had', async () => {
    for (const answer of [{ sounds: [] }, refuses('INTERNAL_ERROR', 'Something went wrong.')]) {
      const { ui } = await arrive(null, { 'GET /community/sounds': answer });
      await ui.press('Add sound');
      await settle();
      assert.doesNotMatch(ui.text(), /Popular on ChivarGo/);
      assert.match(ui.text(), /Viral around the world/);
      ui.unmount();
      undo.pop()!();
    }
  });
});
