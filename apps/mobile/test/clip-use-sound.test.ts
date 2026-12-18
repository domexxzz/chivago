/** Watching a clip, pressing "Use this sound", and filming one of your own to the same song. */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { act, createElement as h } from 'react';
import { SONGS, type Song } from '@chivago/core';

import type { MakeRig, Rig } from '../src/clips/studio/rig.ts';
import { soundPickKey, type SoundPick } from '../src/clips/studio/sound-pick.ts';
import type { StudioTools } from '../src/components/clips/studio/ClipStudio.tsx';
import { ClipsScreen } from '../src/screens/ClipsScreen.tsx';
import { clip } from './clip-fixtures.ts';
import { composer } from './composer-rig.ts';
import { mount, mountScreen, server, settle, type Mounted } from './interact.ts';

const SONG = SONGS[0]!;
const OTHER = SONGS[1]!;
const undo: (() => void)[] = [];
afterEach(() => { while (undo.length) undo.pop()!(); });

describe('on a clip', () => {
  const watch = async (over: Parameters<typeof clip>[0], able = true) => {
    const net = server({ 'GET /community/clips': { clips: [clip(over)], next: null } });
    undo.push(net.restore);
    const used: string[] = [];
    const onUseSound = able ? (pick: SoundPick, from: string) => { used.push(`${soundPickKey(pick)} from ${from}`); } : undefined;
    const ui = await mountScreen(h(ClipsScreen, { onBack: () => {}, onCreate: () => {}, onToast: () => {}, onOpenPlace: () => {}, onUseSound }));
    return { ui, used };
  };

  test('the button is beside the song, and one press goes to film with it', async () => {
    const { ui, used } = await watch({ id: 'hers', sound: SONG.key });
    assert.match(ui.text(), /Monkeys Spinning Monkeys Kevin MacLeod Use this sound/);
    await ui.press(`Use this sound: ${SONG.title}`);
    assert.deepEqual(used, [`${SONG.key} from hers`]);
    ui.unmount();
  });

  test('it is in the panel about the song as well, for whoever went there to see what it is', async () => {
    const { ui, used } = await watch({ id: 'hers', sound: SONG.key });
    await ui.press(`Song: ${SONG.title} by ${SONG.artist}`);
    await ui.press('Use this sound');
    assert.deepEqual(used, [`${SONG.key} from hers`]);
    ui.unmount();
  });

  test('a clip with no song has none, and neither has an app that cannot film to one', async () => {
    const quiet = await watch({ sound: null });
    assert.doesNotMatch(quiet.ui.text(), /Use this sound/);
    quiet.ui.unmount();
    const unable = await watch({ sound: SONG.key }, false);
    assert.doesNotMatch(unable.ui.text(), /Use this sound/);
    await unable.ui.press(`Song: ${SONG.title} by ${SONG.artist}`);
    assert.doesNotMatch(unable.ui.text(), /Use this sound/);
    unable.ui.unmount();
  });
});

describe('on the camera page', () => {
  /** How many times the speaker was woken, which a phone allows only in a press. And what is playing. */
  let woken = 0;
  let playing = 0;
  class FakeSpeaker {
    state = 'suspended';
    destination = {};
    resume = async () => { woken += 1; };
    suspend = async () => {};
    decodeAudioData = async (bytes: ArrayBuffer) => ({ duration: 62, name: new TextDecoder().decode(bytes) });
    createBufferSource = () => ({ connect: () => {}, disconnect: () => {}, start: () => { playing += 1; }, stop: () => { playing -= 1; } });
  }
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, writable: true, value: FakeSpeaker });

  /** What is already under way gets a little further, with no clock running. */
  const turns = () => act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); });

  /** Every song asked for, and the way to let each one come or fail. */
  let files: Record<string, { come: () => void; fail: () => void }> = {};
  beforeEach(() => { files = {}; woken = 0; playing = 0; });

  const arrive = async (song: Song | null) => {
    const net = server({ 'POST /community/posts': clip({ id: 'new' }) });
    const api = globalThis.fetch;
    globalThis.fetch = ((input: string, init?: RequestInit) => {
      const key = /\/media\/songs\/(.+)\.mp3$/.exec(String(input))?.[1];
      if (!key) return api(input, init);
      return new Promise((done, refuse) => {
        files[key] = {
          come: () => done({ ok: true, arrayBuffer: async () => new TextEncoder().encode(key).buffer } as Response),
          fail: () => refuse(new TypeError('offline')),
        };
        init?.signal?.addEventListener('abort', () => refuse(new DOMException('given up on', 'AbortError')));
      });
    }) as typeof fetch;
    undo.push(() => { globalThis.fetch = api; net.restore(); });
    const did: string[] = [];
    let held = false;
    const rig = {
      open: async (_: string, mic: boolean) => { did.push(mic ? 'asked for the microphone' : 'camera only'); held = mic; return { is: 'on', facing: 'environment', torch: false }; },
      listen: async (on: boolean) => {
        if (on !== held) did.push(on ? 'asked for the microphone' : 'let the microphone go');
        held = on;
        return on;
      },
      film: (sound: { key: string } | null) => { did.push(`film to ${sound?.key ?? 'nothing'}`); },
      finish: async () => new Blob(['film'], { type: 'video/mp4' }), stills: () => [],
      ...Object.fromEntries(['shut', 'look', 'resize', 'wake', 'hold', 'drop', 'close'].map((name) => [name, () => {}])),
    } as unknown as Rig;
    const tools: StudioTools = { able: true, makeRig: (() => rig) as MakeRig, cameras: async () => 1, drawCard: async () => new Blob() };
    const said: string[] = [];
    const ui = mount(composer({ sound: song ? { song } : null, tools, onToast: (words) => { said.push(words); } }));
    await turns();
    const filmed = () => did.filter((what) => what.startsWith('film'));
    return { ui, net, did, said, filmed };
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

  test('the song is fetched on the way in, named above the picture, and goes up with the clip', async () => {
    const { ui, net, did, filmed } = await arrive(SONG);
    assert.deepEqual(Object.keys(files), [SONG.key]);
    const readOut = () => ui.renderer.root.findAll((node) => node.props['aria-live'] === 'polite' && typeof node.type === 'string')
      .flatMap((node) => node.findAll((inner) => typeof inner.props.children === 'string').map((inner) => inner.props.children as string)).join(' ');
    assert.ok(ui.find('Getting the sound…'), 'nothing says it is on its way');
    assert.match(readOut(), /Getting the sound/);
    files[SONG.key]!.come();
    await settle();
    assert.ok(ui.find(`Sound: ${SONG.title}`));
    assert.match(readOut(), /Sound: Monkeys Spinning Monkeys/);
    assert.deepEqual(did, ['camera only'], 'a song needs no microphone');
    assert.deepEqual([woken, playing], [0, 0], 'it was played before anybody pressed anything');
    await filmFor(ui, 4000);
    await ui.pressText(/^Post$/);
    await settle();
    assert.deepEqual(filmed(), [`film to ${SONG.key}`]);
    assert.equal((net.calls.find((call) => call.method === 'POST')?.body as { sound?: string }).sound, SONG.key);
    ui.unmount();
  });

  test('filming waits for it: a clip begun without it would be posted as if it were in it', async () => {
    const { ui, filmed } = await arrive(SONG);
    await ui.press('Start filming');
    assert.deepEqual(filmed(), []);
    assert.match(ui.text(), /Press again in a moment/);
    files[SONG.key]!.come();
    await settle();
    await ui.press('Start filming');
    assert.deepEqual(filmed(), [`film to ${SONG.key}`]);
    ui.unmount();
  });

  test('a photo has no sound in it, and waits for nothing', async () => {
    const { ui } = await arrive(SONG);
    await ui.press('Photo');
    await ui.press('Take a photo');
    assert.doesNotMatch(ui.text(), /Press again in a moment/);
    ui.unmount();
  });

  test('one that does not come is said over the picture and in the panel, and the camera is then as it is from any other door', async () => {
    const { ui, did, said, filmed } = await arrive(SONG);
    files[SONG.key]!.fail();
    await settle();
    assert.match(ui.text(), /The sound did not load\. Press Add sound/);
    assert.deepEqual(said, [], 'a toast lies over the button that films');
    await ui.press('Add sound');
    assert.match(ui.text(), /Check your connection and press it again/);
    await ui.press('Only what the microphone hears');
    assert.doesNotMatch(ui.text(), /Check your connection/);
    await ui.press('Close');
    assert.deepEqual(did, ['camera only', 'asked for the microphone']);
    await ui.press('Start filming');
    assert.deepEqual(filmed(), ['film to nothing']);
    ui.unmount();
  });

  test('one that never answers is given up on', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    undo.push(() => mock.timers.reset());
    const { ui } = await arrive(SONG);
    await act(async () => { mock.timers.tick(29_000); });
    await turns();
    assert.ok(ui.find('Getting the sound…'));
    await act(async () => { mock.timers.tick(2_000); });
    await turns();
    assert.match(ui.text(), /did not load/);
    assert.ok(ui.find('Add sound'));
    ui.unmount();
  });

  test('another choice in the panel gives up on it, and the panel shows which one is on its way', async () => {
    const { ui } = await arrive(SONG);
    await ui.press('Getting the sound…');
    assert.match(ui.text(), /Monkeys Spinning Monkeys Getting the sound…/);
    await ui.press(OTHER.title);
    files[OTHER.key]!.come();
    await settle();
    files[SONG.key]!.come();
    await settle();
    await ui.press('Close');
    assert.ok(ui.find(`Sound: ${OTHER.title}`));
    assert.doesNotMatch(ui.text(), /did not load/);
    ui.unmount();
  });

  test('the last one chosen is the one, though the panel closed before it came, and it is not played to nobody', async () => {
    const { ui } = await arrive(SONG);
    await ui.press('Getting the sound…');
    await ui.press(OTHER.title);
    await ui.press('Close');
    files[SONG.key]!.come();
    await settle();
    assert.ok(ui.find('Getting the sound…'), 'the first one took its place');
    files[OTHER.key]!.come();
    await settle();
    assert.ok(ui.find(`Sound: ${OTHER.title}`));
    assert.equal(playing, 0);
    ui.unmount();
  });

  test('that it did not come is not said again to somebody who has filmed without it', async () => {
    const { ui } = await arrive(SONG);
    files[SONG.key]!.fail();
    await settle();
    await filmFor(ui, 4000);
    await ui.press('Back');
    assert.ok(ui.find('Add sound'));
    assert.doesNotMatch(ui.text(), /did not load/);
    ui.unmount();
  });

  test('a song on its way does not let go of a microphone that was already lent, which would have to be asked for again', async () => {
    const { ui, did } = await arrive(null);
    await ui.press('Add sound');
    await ui.press(SONG.title);
    files[SONG.key]!.fail();
    await settle();
    assert.deepEqual(did, ['asked for the microphone']);
    await ui.press(SONG.title);
    files[SONG.key]!.come();
    await settle();
    assert.deepEqual(did, ['asked for the microphone', 'let the microphone go']);
    ui.unmount();
  });

  test('from any other door nothing is fetched', async () => {
    const { ui } = await arrive(null);
    assert.deepEqual(files, {});
    assert.ok(ui.find('Add sound'));
    ui.unmount();
  });
});
