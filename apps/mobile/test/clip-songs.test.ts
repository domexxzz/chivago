/** Filming to a song of ours: hearing it, posting with it, and saying whose it is. */

import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { act, createElement as h, useReducer } from 'react';
import { Linking, ScrollView } from 'react-native';
import { SONGS, songCredit, songOf } from '@chivago/core';

import type { MakeRig, Rig } from '../src/clips/studio/rig.ts';
import { FIRST_SETTINGS, type Settings } from '../src/clips/studio/settings.ts';
import { useSongs } from '../src/clips/studio/use-songs.ts';
import { ShareSheet } from '../src/components/clips/ShareSheet.tsx';
import { SoundSheet } from '../src/components/clips/studio/SoundSheet.tsx';
import type { StudioTools } from '../src/components/clips/studio/ClipStudio.tsx';
import { ClipComposerScreen } from '../src/screens/ClipComposerScreen.tsx';
import { ClipsScreen } from '../src/screens/ClipsScreen.tsx';
import { clip } from './clip-fixtures.ts';
import { mount, mountScreen, server, settle } from './interact.ts';

const SONG = SONGS[0]!;
const OTHER = SONGS[1]!;
/** One that asks for nothing, not even to have its maker named. */
const GIVEN = songOf('chopin-nocturne')!;

/** What is heard, by the name of the file it was read from. */
let playing: string[] = [];
const undo: (() => void)[] = [];
const lend = (on: object, name: string, value: unknown) => {
  const had = Object.getOwnPropertyDescriptor(on, name);
  Object.defineProperty(on, name, { configurable: true, writable: true, value });
  undo.push(() => { if (had) Object.defineProperty(on, name, had); else Reflect.deleteProperty(on, name); });
};

class FakeSpeaker {
  state = 'running';
  destination = {};
  resume = async () => {};
  suspend = async () => {};
  decodeAudioData = async (bytes: ArrayBuffer) => {
    const name = new TextDecoder().decode(bytes);
    if (name.startsWith('<')) throw new Error('not a sound');
    return { duration: 62, name };
  };
  createBufferSource() {
    const source = {
      buffer: null as { name: string } | null, loop: false, connect: () => {}, disconnect: () => {},
      start: () => { playing = [...playing, source.buffer!.name]; },
      stop: () => { playing = playing.filter((name) => name !== source.buffer!.name); },
    };
    return source;
  }
}
// One for the whole file, as the app keeps one for as long as it is open.
Object.defineProperty(globalThis, 'AudioContext', { configurable: true, writable: true, value: FakeSpeaker });

type Answer = { ok: boolean; arrayBuffer: () => Promise<ArrayBuffer> };
const file = (name: string, ok = true): Answer => ({ ok, arrayBuffer: async () => new TextEncoder().encode(name).buffer as ArrayBuffer });
/** The song files, in front of whatever else is being answered. `late` holds one back until it is called. */
function songFiles(answer: (key: string) => Answer | Promise<Answer> = file) {
  const asked: string[] = [];
  const before = globalThis.fetch;
  lend(globalThis, 'fetch', (async (input: string, init?: RequestInit) => {
    const key = /\/media\/songs\/(.+)\.mp3$/.exec(String(input))?.[1];
    if (!key) return before(input, init);
    asked.push(key);
    return answer(key);
  }) as unknown as typeof fetch);
  return asked;
}

beforeEach(() => { playing = []; });
afterEach(() => { while (undo.length) undo.pop()!(); });

async function sheet(settings: Partial<Settings> = {}) {
  const set = { now: { ...FIRST_SETTINGS, ...settings } as Settings };
  // The page behind it, which keeps the settings and gets the songs.
  const Page = () => {
    const [, again] = useReducer((n: number) => n + 1, 0);
    const onSet = (change: Partial<Settings>) => { set.now = { ...set.now, ...change }; again(); };
    return h(SoundSheet, { settings: set.now, songs: useSongs((sound) => onSet({ sound })), onSet, onClose: () => {} });
  };
  return { ui: mount(h(Page)), set };
}

describe('choosing a song', () => {
  test('every song is offered with something to do to it, and whose they are is said there', async () => {
    const asked = songFiles();
    const { ui } = await sheet();
    for (const song of SONGS) {
      assert.ok(ui.find(song.title), song.title);
      assert.ok(ui.text().includes(song.idea.en), song.idea.en);
    }
    for (const { artist, site, licence } of SONGS) assert.ok(ui.text().includes(`${artist} (${site}) ${licence.short}`), `${artist} is not said to be under ${licence.short}`);
    assert.deepEqual(asked, [], 'songs nobody asked for were fetched');
    ui.unmount();
  });

  test('a song is fetched when it is pressed, then heard and chosen, and stops when the panel closes', async () => {
    let arrive = () => {};
    songFiles((key) => new Promise((done) => { arrive = () => done(file(key)); }));
    const { ui, set } = await sheet();
    await ui.press(SONG.title);
    assert.match(ui.text(), /Getting the song/);
    assert.equal(set.now.sound, null);
    arrive();
    await settle();
    assert.equal(set.now.sound?.key, SONG.key);
    assert.deepEqual(playing, [SONG.key]);
    assert.doesNotMatch(ui.text(), /Getting the song/);
    ui.unmount();
    assert.deepEqual(playing, []);
  });

  test('of two pressed one after the other the last is the one, whichever comes first', async () => {
    const arrive: Record<string, () => void> = {};
    songFiles((key) => new Promise((done) => { arrive[key] = () => done(file(key)); }));
    const { ui, set } = await sheet();
    await ui.press(SONG.title);
    await ui.press(OTHER.title);
    arrive[OTHER.key]!();
    await settle();
    arrive[SONG.key]!();
    await settle();
    assert.equal(set.now.sound?.key, OTHER.key);
    assert.deepEqual(playing, [OTHER.key]);
    await ui.press('Only what the microphone hears');
    assert.equal(set.now.sound, null);
    assert.deepEqual(playing, []);
    ui.unmount();
  });

  test('one being heard stops when they go to another app, and is still the one chosen', async () => {
    songFiles();
    const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    lend(globalThis, 'document', page);
    const { ui, set } = await sheet();
    await ui.press(SONG.title);
    await settle();
    assert.deepEqual(playing, [SONG.key]);
    page.visibilityState = 'hidden';
    act(() => { page.dispatchEvent(new Event('visibilitychange')); });
    assert.deepEqual(playing, []);
    assert.equal(set.now.sound?.key, SONG.key);
    ui.unmount();
  });

  test('one on its way when the page is left, or when another sound is chosen, is not heard', async () => {
    let arrive = () => {};
    songFiles((key) => new Promise((done) => { arrive = () => done(file(key)); }));
    const { ui, set } = await sheet();
    await ui.press(SONG.title);
    await ui.press('Only what the microphone hears');
    arrive();
    await settle();
    assert.equal(set.now.sound, null);
    await ui.press(SONG.title);
    ui.unmount();
    arrive();
    await settle();
    assert.equal(set.now.sound, null);
    assert.deepEqual(playing, []);
  });

  test('one on its way does not take the place of a file gone back to, or moved along', async () => {
    const mine = { key: 'file:mine', name: { en: 'mine.mp3', th: 'mine.mp3', zh: 'mine.mp3' }, heard: { duration: 62, name: 'mine' } as unknown as AudioBuffer, from: 0 };
    for (const back of ['mine.mp3', 'Begin five seconds later']) {
      let arrive = () => {};
      songFiles((key) => new Promise((done) => { arrive = () => done(file(key)); }));
      const { ui, set } = await sheet({ sound: mine });
      await ui.press(SONG.title);
      await ui.press(back);
      arrive();
      await settle();
      assert.equal(set.now.sound?.key, 'file:mine', back);
      assert.deepEqual(playing, ['mine'], back);
      ui.unmount();
    }
  });

  test('getting one, and failing to, are read out and stay in sight however far down the list is', async () => {
    let fail = () => {};
    songFiles(() => new Promise((_, refuse) => { fail = () => refuse(new TypeError('offline')); }));
    const { ui } = await sheet();
    const readOut = () => ui.renderer.root.findAll((node) => node.props['aria-live'] === 'polite' && typeof node.type === 'string')
      .filter((node) => { for (let up = node.parent; up; up = up.parent) if (up.type === ScrollView) return false; return true; })
      .flatMap((node) => node.findAll((inner) => typeof inner.props.children === 'string').map((inner) => inner.props.children as string)).join(' ');
    assert.equal(readOut(), '');
    await ui.press(SONG.title);
    assert.match(readOut(), /Getting the song/);
    fail();
    await settle();
    assert.match(readOut(), /did not load/);
    assert.doesNotMatch(readOut(), /Getting the song/);
    ui.unmount();
  });

  test('one that does not come says so, keeps what was chosen before, and can be pressed again', async () => {
    for (const broken of [async () => { throw new TypeError('offline'); }, () => file('x', false), () => file('<html>')]) {
      let works = false;
      songFiles((key) => (works ? file(key) : broken()));
      const { ui, set } = await sheet();
      await ui.press(SONG.title);
      await settle();
      assert.match(ui.text(), /The song did not load/);
      assert.equal(set.now.sound, null);
      works = true;
      await ui.press(SONG.title);
      await settle();
      assert.doesNotMatch(ui.text(), /did not load/);
      assert.equal(set.now.sound?.key, SONG.key);
      ui.unmount();
    }
  });

  test('the files are there, small enough to wait for, and no others are sent along', () => {
    const at = new URL('../public/media/songs/', import.meta.url);
    const there = readdirSync(at).filter((name) => name.endsWith('.mp3'));
    assert.deepEqual(there.sort(), SONGS.map(({ key }) => `${key}.mp3`).sort());
    const words = readFileSync(new URL('README.md', at), 'utf8');
    for (const song of SONGS) {
      const { length } = readFileSync(new URL(`${song.key}.mp3`, at));
      assert.ok(length > 200_000 && length < 1_100_000, `${song.key} is ${length} bytes`);
      assert.ok(words.includes(song.title) && words.includes(song.page), `${song.key} is not in the README`);
    }
  });
});

describe('a clip filmed to a song', () => {
  const film = async (routes: Record<string, unknown>) => {
    const net = server(routes);
    undo.push(net.restore);
    songFiles();
    const rig = {
      open: async () => ({ is: 'on', facing: 'environment', torch: false }), listen: async () => true, finish: async () => new Blob(['film'], { type: 'video/mp4' }),
      stills: () => [], ...Object.fromEntries(['shut', 'look', 'resize', 'wake', 'film', 'hold', 'drop', 'close'].map((name) => [name, () => {}])),
    } as unknown as Rig;
    const tools: StudioTools = { able: true, makeRig: (() => rig) as MakeRig, cameras: async () => 1, drawCard: async () => new Blob() };
    const ui = await mountScreen(h(ClipComposerScreen, { tools, onBack: () => {}, onPosted: () => {}, onToast: () => {}, onWatch: () => {}, onIdeas: () => {} }));
    return { ui, net };
  };
  /** Film for as long as a clip has to be, with whatever is chosen, and post it. */
  const filmAndPost = async (song: string | null) => {
    const { ui, net } = await film({ 'POST /community/posts': clip({ id: 'new' }) });
    if (song) {
      await ui.press('Add sound');
      await ui.press(song);
      await settle();
      await ui.press('Close');
    }
    let now = performance.now();
    lend(performance, 'now', () => now);
    await ui.press('Start filming');
    now += 4000;
    await act(async () => { await new Promise((done) => setTimeout(done, 120)); });
    await ui.press('Use this clip');
    await settle();
    await ui.pressText(/^Post$/);
    await settle();
    const sent = net.calls.find((call) => call.method === 'POST')?.body as Record<string, unknown>;
    ui.unmount();
    return sent;
  };

  test('goes up with the song it was filmed to, and one filmed to anything else with none', async () => {
    assert.equal((await filmAndPost(SONG.title)).sound, SONG.key);
    while (undo.length) undo.pop()!();
    assert.equal('sound' in (await filmAndPost(null)), false);
  });

  const watch = async (over: Parameters<typeof clip>[0]) => {
    const net = server({ 'GET /community/clips': { clips: [clip(over)], next: null } });
    undo.push(net.restore);
    return mountScreen(h(ClipsScreen, { onBack: () => {}, onCreate: () => {}, onToast: () => {}, onOpenPlace: () => {} }));
  };

  test('names the song and who made it, and a press says under which licence and where to find both', async () => {
    const ui = await watch({ sound: SONG.key });
    assert.match(ui.text(), /Monkeys Spinning Monkeys Kevin MacLeod/);
    await ui.press('Song: Monkeys Spinning Monkeys by Kevin MacLeod');
    assert.match(ui.text(), /CC BY 4\.0/);
    assert.ok(ui.find('Read the licence') && ui.find('The whole song on incompetech.com'));
    ui.unmount();
  });

  test('names the licence of that song, and not of the others', async () => {
    const opened: string[] = [];
    lend(Linking, 'openURL', async (url: string) => { opened.push(url); });
    const ui = await watch({ sound: GIVEN.key });
    await ui.press(`Song: ${GIVEN.title} by ${GIVEN.artist}`);
    assert.match(ui.text(), /Used under CC0 1\.0/);
    await ui.press('Read the licence');
    await ui.press(`The whole song on ${GIVEN.site}`);
    assert.deepEqual(opened, [GIVEN.licence.url, GIVEN.page]);
    ui.unmount();
  });

  test('says nothing about a song when there is none, or an older server does not mention it', async () => {
    for (const sound of [null, undefined, 'gone']) {
      const ui = await watch({ sound } as Parameters<typeof clip>[0]);
      assert.equal(ui.labels().some((label) => label.startsWith('Song:')), false);
      ui.unmount();
    }
  });

  test('taken to another app by whoever made it, has the credit ready to paste', async () => {
    const copied: string[] = [];
    lend(globalThis, 'navigator', { clipboard: { writeText: async (words: string) => { copied.push(words); } } });
    const share = (over: Parameters<typeof clip>[0]) => mount(h(ShareSheet, { clip: clip(over), onShared: () => { throw new Error('it was not shared'); }, onToast: (said) => copied.push(said), onClose: () => {} }));
    const mine = share({ mine: true, sound: SONG.key });
    await mine.press('Copy the song credit');
    await settle();
    assert.equal(copied[0], songCredit(songOf(SONG.key)!));
    assert.match(copied[1]!, /credit/i);
    mine.unmount();
    const named = share({ mine: true, sound: SONG.key });
    assert.match(named.text(), /as long as Kevin MacLeod is named/);
    named.unmount();
    const given = share({ mine: true, sound: GIVEN.key });
    assert.doesNotMatch(given.text(), /as long as/);
    await given.press('Copy the song credit');
    await settle();
    assert.ok(copied.includes(songCredit(GIVEN)));
    given.unmount();
    const theirs = share({ mine: false, sound: SONG.key });
    assert.equal(theirs.find('Copy the song credit'), undefined);
    theirs.unmount();
  });
});
