import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { facebookLink } from '../src/clips/share.ts';
import { makeStory, shareStory, storyWay } from '../src/clips/story.ts';
import { pictureBox } from '../src/clips/story-card.ts';
import { ShareSheet } from '../src/components/clips/ShareSheet.tsx';
import { clip } from './clip-fixtures.ts';
import { mountScreen, settle } from './interact.ts';

const undo: (() => void)[] = [];
afterEach(() => { while (undo.length > 0) undo.pop()!(); });

/** Give `navigator` something this Node does not have, for one test. */
function lend(name: string, value: unknown) {
  const had = Object.getOwnPropertyDescriptor(navigator, name);
  Object.defineProperty(navigator, name, { value, configurable: true });
  undo.push(() => { if (had) Object.defineProperty(navigator, name, had); else delete (navigator as never as Record<string, unknown>)[name]; });
}

/** Enough of a page to click a download link on. */
function lendDocument(onSave: (name: string) => void) {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const link = { href: '', download: '', remove: () => {}, click: () => onSave(link.download) };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { ...(had?.value as object | undefined), createElement: () => link, body: { append: () => {} } } });
  undo.push(() => { if (had) Object.defineProperty(globalThis, 'document', had); else delete (globalThis as never as Record<string, unknown>).document; });
}

function serve(type: string, status = 200) {
  const before = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => { asked.push(String(url)); return new Response(new Uint8Array([1, 2, 3]), { status, headers: { 'content-type': type } }); }) as never;
  undo.push(() => { globalThis.fetch = before; });
  return asked;
}

const never = new AbortController().signal;
const cardOf = async () => new Blob(['card'], { type: 'image/jpeg' });
const noCard = async () => { throw new Error('a card was drawn for a file that could go as it is'); };
const mp4 = new File(['x'], 'x.mp4', { type: 'video/mp4' });

describe('what is put in a story', () => {
  test('your own clip goes as the clip, with a name an app will take', async () => {
    const asked = serve('video/mp4');
    const story = await makeStory(clip({ mine: true }), never, noCard);
    assert.equal(story.what, 'clip');
    assert.equal(story.file.type, 'video/mp4');
    assert.match(story.file.name, /\.mp4$/);
    assert.match(asked[0]!, /\/community\/media\/clip-1$/);
  });

  test('your own photo goes as the photo', async () => {
    serve('image/jpeg');
    const story = await makeStory(clip({ mine: true, media: { kind: 'image', url: '/community/media/clip-1', cover: null } }), never, noCard);
    assert.equal(story.what, 'photo');
    assert.match(story.file.name, /\.jpg$/);
  });

  test("somebody else's goes as a card with their name on it, and their file is never fetched", async () => {
    const asked = serve('video/mp4');
    const story = await makeStory(clip({ mine: false }), never, cardOf);
    assert.equal(story.what, 'card');
    assert.equal(story.file.type, 'image/jpeg');
    assert.deepEqual(asked, []);
  });

  test('a recording the story apps do not read goes as a card', async () => {
    serve('video/webm');
    assert.equal((await makeStory(clip({ mine: true }), never, cardOf)).what, 'card');
  });

  test('a clip that has just gone up is not fetched again to be shared', async () => {
    const asked = serve('video/mp4');
    const inHand = new Blob(['film'], { type: 'video/mp4' });
    const story = await makeStory(clip({ mine: true }), never, noCard, inHand);
    assert.equal(story.what, 'clip');
    assert.equal(await story.file.text(), 'film');
    assert.equal(story.file.name, 'chivargo-clip.mp4');
    assert.deepEqual(asked, []);
  });

  test("a file in hand never stands in for somebody else's clip", async () => {
    const story = await makeStory(clip({ mine: false }), never, cardOf, new Blob(['film'], { type: 'video/mp4' }));
    assert.equal(story.what, 'card');
  });

  test('a file that is gone is an error and not an empty story', async () => {
    serve('application/json', 404);
    await assert.rejects(makeStory(clip({ mine: true }), never, cardOf));
  });
});

describe('how it gets there', () => {
  test("the phone's own sheet where it takes files, and a saved file where it does not", () => {
    assert.equal(storyWay(mp4), 'save');
    lend('share', async () => {});
    lend('canShare', (data: { files?: File[] }) => data.files?.[0]?.type === 'video/mp4');
    assert.equal(storyWay(mp4), 'sheet');
    assert.equal(storyWay(new File(['x'], 'x.bin', { type: 'application/x' })), 'save');
  });

  test('the file goes alone: words or a link beside it turn it into a message', async () => {
    const sent: unknown[] = [];
    lend('share', async (data: unknown) => { sent.push(data); });
    assert.equal(await shareStory(mp4), 'sent');
    assert.deepEqual(sent, [{ files: [mp4] }]);
  });

  test('closing the sheet is not a failure, and being refused one is', async () => {
    lend('share', async () => { throw Object.assign(new Error('no'), { name: 'AbortError' }); });
    assert.equal(await shareStory(mp4), 'cancelled');
    lend('share', async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); });
    assert.equal(await shareStory(mp4), 'failed');
  });

  test('Facebook is given the address of the clip', () => {
    const url = new URL(facebookLink('one'));
    assert.equal(url.hostname, 'www.facebook.com');
    assert.match(url.searchParams.get('u')!, /^https:\/\/.*\/\?clip=one$/);
  });
});

describe('the picture on the card', () => {
  const size = { width: 1080, height: 1920 };
  test('an upright one fills it and a wide one is shown whole', () => {
    assert.deepEqual(pictureBox({ width: 720, height: 1280 }, size), { x: 0, y: 0, width: 1080, height: 1920 });
    const wide = pictureBox({ width: 1600, height: 900 }, size);
    assert.equal(wide.width, 1080);
    assert.equal(wide.x, 0);
    assert.ok(wide.height < 620 && wide.y > 400);
  });
});

describe('the share sheet', () => {
  const open = async (over: Parameters<typeof clip>[0], props: Partial<Parameters<typeof ShareSheet>[0]> = {}) => {
    const went: string[] = [];
    const said: string[] = [];
    const ui = await mountScreen(h(ShareSheet, {
      clip: clip(over), onShared: () => went.push('counted'), onToast: (m: string) => said.push(m), onClose: () => went.push('closed'), ...props,
    }));
    return { ui, went, said };
  };

  test('one press hands the waiting file to the phone, and it is counted once it was sent', async () => {
    serve('video/mp4');
    const sent: { files: File[] }[] = [];
    lend('canShare', () => true);
    lend('share', async (data: { files: File[] }) => { sent.push(data); });
    const { ui, went } = await open({ mine: true });
    await settle();
    await ui.press('Share to your story');
    assert.equal(sent[0]!.files[0]!.type, 'video/mp4');
    assert.deepEqual(went, ['counted', 'closed']);
    ui.unmount();
  });

  test('a sheet the phone will not open leaves the file to be saved', async () => {
    serve('video/mp4');
    lend('canShare', () => true);
    lend('share', async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); });
    const { ui, went } = await open({ mine: true });
    await settle();
    await ui.press('Share to your story');
    assert.ok(ui.find('Save the file'));
    assert.deepEqual(went, []);
    ui.unmount();
  });

  test('a second press while the phone is still opening its sheet does nothing', async () => {
    serve('video/mp4');
    let asked = 0;
    let finish = () => {};
    lend('canShare', () => true);
    lend('share', () => { asked += 1; return new Promise<void>((done) => { finish = done; }); });
    const { ui, went } = await open({ mine: true });
    await settle();
    await ui.press('Share to your story');
    await ui.press('Share to your story');
    assert.equal(asked, 1);
    assert.equal(ui.find('Save the file'), undefined);
    finish();
    await settle();
    assert.deepEqual(went, ['counted', 'closed']);
    ui.unmount();
  });

  test('saving closes the sheet, says what to do next, and is not counted as shared', async () => {
    serve('video/mp4');
    const saved: string[] = [];
    lendDocument((name) => saved.push(name));
    const { ui, went, said } = await open({ mine: true });
    await settle();
    await ui.press('Save the file');
    assert.deepEqual(saved, ['chivargo-clip.mp4']);
    assert.deepEqual(went, ['closed']);
    assert.match(said[0]!, /Instagram or Facebook/);
    ui.unmount();
  });

  test('a file that did not load can be asked for again', async () => {
    serve('application/json', 500);
    const { ui } = await open({ mine: true });
    await settle();
    serve('video/mp4');
    await ui.press('Try again');
    await settle();
    assert.ok(ui.find('Save the file'));
    ui.unmount();
  });

  test('a clip kept only in this browser can go to a story, and has no link to offer', async () => {
    serve('video/mp4');
    const { ui } = await open({ mine: true, media: { kind: 'video', url: 'blob:http://here/1', cover: null } });
    await settle();
    assert.ok(ui.find('Save the file'));
    assert.equal(ui.find('Copy link'), undefined);
    assert.equal(ui.find('Post the link on Facebook'), undefined);
    ui.unmount();
  });
});
