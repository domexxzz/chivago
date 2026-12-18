import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { act } from 'react';

import { pickedFrom, tooMuch } from '../src/clips/picked.ts';
import { preparePost, type ClipWork } from '../src/clips/post-clip.ts';
import { ClipCancelled, type ClipSource } from '../src/clips/prepare.ts';
import { placesNamed } from '../src/components/clips/PlaceSheet.tsx';
import { clip } from './clip-fixtures.ts';
import { composer, type RigProps } from './composer-rig.ts';
import { mount, mountScreen, refuses, server, settle } from './interact.ts';
import { control, resetControl } from './stubs/native.mjs';

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; resetControl(); });

const mp4 = (bytes = 8) => new File([new Uint8Array(bytes)], 'beach.mp4', { type: 'video/mp4' });
const asset = (over: object = {}) => ({
  canceled: false,
  assets: [{ uri: 'blob:beach', type: 'video', mimeType: 'video/mp4', fileName: 'beach.mp4', duration: 12, width: 720, height: 1280, file: mp4(), ...over }],
});

const open = async (routes: Record<string, unknown>, props: RigProps = {}) => {
  const net = server(routes);
  restore = net.restore;
  const said: string[] = [];
  const went: string[] = [];
  const ui = await mountScreen(composer({
    onBack: () => { went.push('back'); }, onSent: () => { went.push('sent'); },
    onToast: (m: string) => { said.push(m); }, onWatch: () => { went.push('watch'); }, onIdeas: () => { went.push('ideas'); }, ...props,
  }));
  return { net, ui, said, went };
};

const posts = (net: Awaited<ReturnType<typeof open>>['net']) => net.calls.filter((c) => c.method === 'POST');

/** Read from the button, not by pressing it: the helper calls `onPress` whether or not it is disabled. */
const postIsOff = (ui: Awaited<ReturnType<typeof open>>['ui']): boolean =>
  ui.root.findAll((node) => node.props.label === 'Post')[0]?.props.disabled === true;

describe('posting a clip', () => {
  test('choosing a clip, describing it and posting sends the file, the words and the place', async () => {
    control.camera = asset() as never;
    const { ui, net, went } = await open({
      'GET /places': [{ id: 'pier', name: { en: 'Old Pier', th: 'ท่าเรือเก่า', zh: '老码头' }, lat: 9.5357, lng: 100.0617 }],
      'POST /community/posts': clip({ id: 'new-1' }),
    });
    await ui.press('Choose a clip or photo');
    await settle();
    assert.match(ui.text(), /New Spark/);
    await ui.type('First light', 'Caption');
    await ui.press('#food');
    await ui.press('Add a place');
    await settle();
    if (ui.find('Old Pier')) await ui.press('Old Pier');
    await ui.pressText(/^Post$/);
    await settle();
    const sent = net.calls.find((c) => c.method === 'POST')?.body as Record<string, unknown>;
    assert.equal(sent.body, 'First light #food');
    assert.equal((sent.file as File).type, 'video/mp4');
    assert.deepEqual(went, ['sent']);
    assert.equal(ui.find('Caption'), undefined, 'the composer went as soon as it was handed over');
    assert.match(ui.text(), /Posted/);
    assert.deepEqual(net.missing, []);
    ui.unmount();
  });

  test('what goes on to a story is the photo made here, and never the one the phone took', async () => {
    const handed: (Blob | null)[] = [];
    const post = async () => {
      control.camera = asset({ type: 'image', mimeType: 'image/jpeg', fileName: 'pier.jpg', duration: null, file: new File(['taken at 13.15, 100.81'], 'pier.jpg', { type: 'image/jpeg' }) }) as never;
      const { ui } = await open({ 'POST /community/posts': clip({ id: 'new-1' }) }, { onOpen: (_post, file) => { handed.push(file); } });
      await ui.press('Choose a clip or photo');
      await settle();
      await ui.pressText(/^Post$/);
      await settle();
      await ui.press(/^Posted/);
      ui.unmount();
      restore?.();
    };
    const page = globalThis as unknown as Record<string, unknown>;
    const had = { document: page.document, createImageBitmap: page.createImageBitmap };
    page.createImageBitmap = async () => ({ width: 1080, height: 1920, close: () => {} });
    page.document = { addEventListener: () => {}, removeEventListener: () => {}, ...(had.document as object | undefined), createElement: () => ({ getContext: () => ({ drawImage: () => {} }), toBlob: (done: (made: Blob) => void) => done(new Blob(['drawn again'], { type: 'image/jpeg' })) }) };
    try { await post(); } finally { Object.assign(page, had); }
    await post();
    assert.equal(await handed[0]!.text(), 'drawn again');
    assert.equal(handed[1], null);
  });

  test('a refusal is said in the corner, and trying again sends everything that was written', async () => {
    control.camera = asset() as never;
    const { ui, net } = await open({ 'POST /community/posts': refuses('COMMUNITY_QUOTA', 'limit') }, { initialCaption: 'Beach clean-up #brief' });
    await ui.press('Choose a clip or photo');
    await settle();
    await ui.pressText(/^Post$/);
    await settle();
    assert.match(ui.text(), /Not posted/);
    await ui.press(/^Not posted/);
    assert.match(ui.text(), /20 photos and clips/);
    await ui.pressText(/^Try again$/);
    await settle();
    assert.deepEqual(posts(net).map((c) => (c.body as Record<string, unknown>).body), ['Beach clean-up #brief', 'Beach clean-up #brief']);
    ui.unmount();
  });

  test('while one is going up, the composer says so and posts no other', async () => {
    control.camera = asset() as never;
    let answer: (value: unknown) => void = () => {};
    const { ui, net } = await open({ 'POST /community/posts': () => new Promise((done) => { answer = done; }) }, { stay: true });
    await ui.press('Choose a clip or photo');
    await settle();
    await ui.pressText(/^Post$/);
    await settle();
    assert.equal(postIsOff(ui), true);
    assert.match(ui.text(), /still going up/);
    await ui.pressText(/^Post$/);
    await settle();
    assert.equal(posts(net).length, 1);
    answer(clip({ id: 'new-1' }));
    await settle();
    assert.equal(postIsOff(ui), false, 'a posted one does not hold up the next');
    ui.unmount();
  });

  test('a refused one waiting in the corner is named as waiting there, not as still going up', async () => {
    control.camera = asset() as never;
    const { ui } = await open({ 'POST /community/posts': refuses('COMMUNITY_QUOTA', 'You can post 20 photos and clips a day.') }, { stay: true });
    await ui.press('Choose a clip or photo');
    await settle();
    await ui.pressText(/^Post$/);
    await settle();
    assert.equal(postIsOff(ui), true, 'still one at a time');
    assert.match(ui.text(), /waiting in the top corner/);
    assert.doesNotMatch(ui.text(), /still going up/);
    ui.unmount();
  });

  test('Post leaves the composer at once, and the clip goes on up from the corner', async () => {
    control.camera = asset() as never;
    let answer: (value: unknown) => void = () => {};
    const { ui, went, said } = await open({ 'POST /community/posts': () => new Promise((done) => { answer = done; }) });
    await ui.press('Choose a clip or photo');
    await settle();
    await ui.pressText(/^Post$/);
    await settle();
    assert.deepEqual(went, ['sent']);
    assert.equal(ui.find('Caption'), undefined);
    assert.ok(ui.find(/^Posting your Spark/), 'small, in the corner, while it goes up');
    answer(clip({ id: 'new-1' }));
    await settle();
    assert.match(ui.text(), /Posted/);
    assert.deepEqual(said, [], 'the corner says it, so nothing else has to');
    ui.unmount();
  });

  test('a long clip is refused in words when the browser cannot cut it, and cannot be posted', async () => {
    control.camera = asset({ duration: 95 }) as never;
    const { ui, net } = await open({});
    await ui.press('Choose a clip or photo');
    await settle();
    assert.match(ui.text(), /Choose one of a minute or less/);
    assert.equal(postIsOff(ui), true);
    await ui.pressText(/^Post$/);
    assert.equal(net.calls.some((c) => c.method === 'POST'), false);
    ui.unmount();
  });

  test('a file that neither opens for cutting nor plays is refused before it is sent', async () => {
    control.camera = asset() as never;
    const { ui } = await open({});
    await ui.press('Choose a clip or photo');
    await settle();
    assert.equal(postIsOff(ui), false);
    const [player] = ui.root.findAll((node) => node.type === ('video' as never));
    await act(async () => { player?.props.onError(); });
    assert.match(ui.text(), /could not be opened/);
    assert.doesNotMatch(ui.text(), /all of it is posted/);
    assert.equal(postIsOff(ui), true);
    ui.unmount();
  });

  test('changing your mind in the picker stays where you were, and a refused permission says so', async () => {
    const { ui, said } = await open({});
    await ui.press('Choose a clip or photo');
    assert.ok(ui.find('Choose a clip or photo'));
    assert.equal(ui.find('Caption'), undefined, 'it went on with no file');
    control.permission = { granted: false, status: 'denied' };
    await ui.press('Choose a clip or photo');
    assert.match(said[0] ?? '', /Allow access/);
    ui.unmount();
  });

  test('a guest is told their clip stays on the device, before filming and before posting', async () => {
    control.camera = asset() as never;
    const { ui } = await open({}, { guest: true });
    assert.match(ui.text(), /stays on this device/);
    await ui.press('Choose a clip or photo');
    await settle();
    assert.match(ui.text(), /stays on this device/);
    assert.match(ui.text(), /Ask the people in it first/);
    ui.unmount();
  });
});

describe('what is sent', () => {
  const picked = pickedFrom(asset().assets[0] as never, 1);
  const source = (over: Partial<ClipSource> = {}): ClipSource => ({
    duration: 12, width: 720, height: 1280, hasSound: true,
    strip: async () => [], frame: async () => new Blob(['cover'], { type: 'image/jpeg' }),
    make: async () => ({ file: new Blob(['made'], { type: 'video/mp4' }), soundLost: false }), close: () => {}, ...over,
  });
  const work = (over: Partial<ClipWork> = {}): ClipWork => ({
    picked, source: source(), trim: { start: 0, end: 12 }, muted: false, coverAt: 1, video: null,
    onProgress: () => {}, signal: new AbortController().signal, ...over,
  });

  test('the cut clip goes with its cover, and a lost sound is reported', async () => {
    const made = await preparePost(work({ source: source({ make: async () => ({ file: new Blob(['made']), soundLost: true }) }) }));
    assert.ok('media' in made);
    assert.equal(await (made.media.file as Blob).text(), 'made');
    assert.equal(made.ours, made.media.file, 'the file made here can go on to a story');
    assert.equal(made.cover?.type, 'image/jpeg');
    assert.equal(made.soundLost, true);
  });

  test('a cover over the server\'s limit is left off rather than losing the post', async () => {
    const made = await preparePost(work({ source: source({ frame: async () => new Blob([new Uint8Array(1024 * 1024 + 1)]) }) }));
    assert.ok('media' in made);
    assert.equal(made.cover, null);
  });

  const breaks = source({ make: async () => { throw new Error('encoder'); } });

  test('a failed conversion never sends the part somebody cut off, or the sound they turned off', async () => {
    assert.deepEqual(await preparePost(work({ source: breaks, trim: { start: 3, end: 12 } })), { refused: 'failed' });
    assert.deepEqual(await preparePost(work({ source: breaks, muted: true })), { refused: 'failed' });
  });

  test('a failed conversion of a whole clip sends the file itself', async () => {
    const made = await preparePost(work({ source: breaks }));
    assert.ok('media' in made);
    assert.equal(made.media.name, 'beach.mp4');
    assert.equal(made.ours, null, "a phone's own file says where it was filmed, so it is not passed on");
  });

  test('cancelling is not a failure', async () => {
    const stopped = source({ make: async () => { throw new ClipCancelled(); } });
    assert.deepEqual(await preparePost(work({ source: stopped })), { refused: 'cancelled' });
  });

  test('an untouched file is held to a minute and 25 MB, and a phone\'s 60.2 seconds is a minute', () => {
    assert.equal(tooMuch({ duration: 60.2, size: 1 }), null);
    assert.equal(tooMuch({ duration: 61, size: 1 }), 'long');
    assert.equal(tooMuch({ duration: 5, size: 26 * 1024 * 1024 }), 'large');
    assert.equal(tooMuch({ duration: null, size: null }), null);
  });

  test('a phone says thousandths of a second and a browser says seconds', () => {
    assert.equal(pickedFrom({ ...asset({ duration: 12_000 }).assets[0] } as never, 1000).duration, 12);
    assert.equal(pickedFrom({ ...asset({ type: undefined, mimeType: 'image/heic', duration: null }).assets[0] } as never).kind, 'image');
  });
});

describe('finding a place', () => {
  const places = [{ id: 'a', name: { en: 'Old Pier', th: 'ท่าเรือเก่า', zh: '老码头' } }, { id: 'b', name: { en: 'Cave', th: 'ถ้ำ', zh: '洞穴' } }];
  test('in any language, and everything when nothing is typed', () => {
    assert.deepEqual(placesNamed(places, 'ท่าเรือ').map((p) => p.id), ['a']);
    assert.deepEqual(placesNamed(places, 'CAVE').map((p) => p.id), ['b']);
    assert.equal(placesNamed(places, ' ').length, 2);
  });
});
