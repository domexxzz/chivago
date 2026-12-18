/** Music from Epidemic Sound: named on a clip, chosen on the camera page, fetched through our server, and reported when it leaves the app. */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { act, createElement as h } from 'react';

import type { MakeRig, Rig } from '../src/clips/studio/rig.ts';
import { soundPickKey, type MusicTrack, type SoundPick } from '../src/clips/studio/sound-pick.ts';
import type { StudioTools } from '../src/components/clips/studio/ClipStudio.tsx';
import { ShareSheet } from '../src/components/clips/ShareSheet.tsx';
import { ClipsScreen } from '../src/screens/ClipsScreen.tsx';
import { clip } from './clip-fixtures.ts';
import { composer } from './composer-rig.ts';
import { mount, mountScreen, refuses, server, settle } from './interact.ts';

const HOP: MusicTrack = { id: 'trk-1', title: 'Island Hop', artist: 'Ana Sol', cover: null, seconds: 95 };
const SHELF = { on: true, collections: [{ id: 'c1', name: 'Beach Days', tracks: [HOP] }] };
const undo: (() => void)[] = [];
afterEach(() => { while (undo.length) undo.pop()!(); });

describe('on a clip', () => {
  test('a clip filmed to a track names it and who made it, says where it is from, and one press goes to film to it', async () => {
    const net = server({ 'GET /community/clips': { clips: [clip({ id: 'danced', sound: 'es:trk-1', music: HOP })], next: null } });
    undo.push(net.restore);
    const used: string[] = [];
    const onUseSound = (pick: SoundPick, from: string) => { used.push(`${soundPickKey(pick)} from ${from}`); };
    const ui = await mountScreen(h(ClipsScreen, { onBack: () => {}, onCreate: () => {}, onToast: () => {}, onOpenPlace: () => {}, onUseSound }));
    assert.match(ui.text(), /Island Hop Ana Sol Use this sound/);
    assert.doesNotMatch(ui.text(), /Original sound/);
    await ui.press('Music: Island Hop by Ana Sol');
    assert.match(ui.text(), /Music from Epidemic Sound/);
    await ui.press('Use this sound');
    assert.deepEqual(used, ['es:trk-1 from danced']);
    ui.unmount();
  });
});

describe('on the camera page', () => {
  let playing = 0;
  class FakeSpeaker {
    state = 'suspended';
    destination = {};
    resume = async () => {};
    suspend = async () => {};
    decodeAudioData = async () => {
      const samples = Float32Array.from({ length: 64 }, (_, i) => Math.sin(i) * 0.4);
      return { duration: 95, numberOfChannels: 1, length: samples.length, getChannelData: () => samples };
    };
    createBufferSource = () => ({ connect: () => {}, disconnect: () => {}, start: () => { playing += 1; }, stop: () => { playing -= 1; } });
  }
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, writable: true, value: FakeSpeaker });
  beforeEach(() => { playing = 0; });

  /** The files asked for, with the device key each was asked with. `answer` is what our server says to each. */
  const arrive = async (routes: Parameters<typeof server>[0], answer: () => Response = () => new Response('ID3 the music')) => {
    const net = server({ 'POST /community/posts': clip({ id: 'new' }), ...routes });
    const api = globalThis.fetch;
    const files: { id: string; key: string | null }[] = [];
    globalThis.fetch = (async (input: string, init?: RequestInit) => {
      const id = /\/community\/music\/([^/?]+)\/audio$/.exec(String(input))?.[1];
      if (!id) return api(input, init);
      files.push({ id, key: (init?.headers as Record<string, string> | undefined)?.['x-chivago-device-key'] ?? null });
      return answer();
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
    const ui = mount(composer({ sound: null, tools }));
    await act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); });
    await ui.press('Add sound');
    await settle();
    return { ui, files, filmed: () => did };
  };

  test('switched on, the panel lists the music by collection, and one press fetches a track through our server, plays it and keeps it', async () => {
    const { ui, files, filmed } = await arrive({ 'GET /community/music': SHELF });
    assert.match(ui.text(), /Music from Epidemic Sound Beach Days Island Hop Ana Sol · 1:35/);
    await ui.press('Island Hop');
    await settle();
    assert.deepEqual(files.map(({ id }) => id), ['trk-1']);
    assert.equal(playing, 1, 'it was not played as it was chosen');
    await ui.press('Close');
    assert.ok(ui.find('Sound: Island Hop · Ana Sol'));
    await ui.press('Start filming');
    assert.deepEqual(filmed(), ['film to es:trk-1']);
    ui.unmount();
  });

  test('switched off, or when the music does not come, the panel has what it always had', async () => {
    for (const answer of [{ on: false, collections: [] }, refuses('INTERNAL_ERROR', 'Something went wrong.')]) {
      const { ui } = await arrive({ 'GET /community/music': answer });
      assert.doesNotMatch(ui.text(), /Epidemic Sound/);
      assert.match(ui.text(), /Viral around the world/);
      ui.unmount();
      undo.pop()!();
    }
  });

  test('music that cannot be had today says so, and not that the connection is to blame', async () => {
    const refused = () => new Response(JSON.stringify({ ok: false, code: 'MUSIC_UNAVAILABLE', error: 'no' }), { status: 429 });
    const { ui, filmed } = await arrive({ 'GET /community/music': SHELF }, refused);
    await ui.press('Island Hop');
    await settle();
    assert.match(ui.text(), /That music is not available right now/);
    assert.doesNotMatch(ui.text(), /Check your connection/);
    await ui.press('Close');
    await ui.press('Start filming');
    assert.deepEqual(filmed(), ['film to nothing']);
    ui.unmount();
  });
});

describe('leaving the app', () => {
  /** The clip's own file for the panel to hand out, and every report it makes. */
  function serve() {
    const before = globalThis.fetch;
    const reports: unknown[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/music-export')) {
        reports.push(JSON.parse(String(init?.body)));
        return Response.json({ ok: true, data: { reported: true } });
      }
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'video/mp4' } });
    }) as never;
    undo.push(() => { globalThis.fetch = before; });
    return reports;
  }
  function lend(name: string, value: unknown) {
    const had = Object.getOwnPropertyDescriptor(navigator, name);
    Object.defineProperty(navigator, name, { value, configurable: true });
    undo.push(() => { if (had) Object.defineProperty(navigator, name, had); else delete (navigator as never as Record<string, unknown>)[name]; });
  }
  const open = (over: Parameters<typeof clip>[0]) =>
    mountScreen(h(ShareSheet, { clip: clip(over), onShared: () => {}, onToast: () => {}, onClose: () => {} }));

  test('their own clip with a track in it, handed to another app, is reported as having gone there', async () => {
    const reports = serve();
    lend('canShare', () => true);
    lend('share', async () => {});
    const ui = await open({ mine: true, sound: 'es:trk-1', music: HOP });
    await settle();
    await ui.press('Share the clip');
    await settle();
    assert.deepEqual(reports, [{ platform: 'OTHER' }]);
    ui.unmount();
  });

  test('their own clip with no track in it is not reported', async () => {
    const reports = serve();
    lend('canShare', () => true);
    lend('share', async () => {});
    const ui = await open({ mine: true });
    await settle();
    await ui.press('Share the clip');
    await settle();
    assert.deepEqual(reports, []);
    ui.unmount();
  });
});
