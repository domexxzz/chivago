import { strict as assert } from 'node:assert';
import { afterEach, describe, mock, test } from 'node:test';
import { createElement as h } from 'react';
import { StyleSheet } from 'react-native';

import { api, type CommunityPost, type NewCommunityPost } from '../src/api/client.ts';
import type { Picked } from '../src/clips/picked.ts';
import type { ClipSource } from '../src/clips/prepare.ts';
import { ClipUploadProvider, useClipUploads, type ClipJob, type ClipUploads } from '../src/clips/uploads.tsx';
import { THROUGH } from '../src/components/clips/layers.ts';
import { CORNER_TOP, UploadCorner } from '../src/components/clips/UploadCorner.tsx';
import { clip } from './clip-fixtures.ts';
import { mount, settle } from './interact.ts';

afterEach(() => { mock.restoreAll(); });

/** A promise somebody else decides when to keep. */
const gate = <T = void>() => {
  let open!: (value: T) => void;
  const shut = new Promise<T>((done) => { open = done; });
  return { shut, open };
};

const film = (over: Partial<ClipSource> = {}): ClipSource => ({
  duration: 12, width: 720, height: 1280, hasSound: true,
  strip: async () => [], frame: async () => new Blob(['cover'], { type: 'image/jpeg' }),
  make: async () => ({ file: new Blob(['made'], { type: 'video/mp4' }), soundLost: false }), close: () => {}, ...over,
});

const beach: Picked = {
  kind: 'video', uri: 'blob:beach', name: 'beach.mp4', type: 'video/mp4',
  file: new File([new Uint8Array(8)], 'beach.mp4', { type: 'video/mp4' }), duration: 12, size: 8, sound: null,
};
const pier: Picked = { ...beach, kind: 'image', uri: 'blob:pier', name: 'pier.jpg', type: 'image/jpeg', file: undefined, duration: null };

const job = (over: Partial<ClipJob> = {}, source: ClipSource | null = film()): ClipJob => ({
  work: { picked: beach, source, trim: { start: 0, end: 12 }, muted: false, coverAt: 1, video: null },
  body: 'First light', placeId: undefined, sound: null, thumb: 'data:image/jpeg;base64,AAAA', release: () => {},
  ...over,
});

type Send = (post: NewCommunityPost, onSent?: (part: number) => void) => ReturnType<typeof api.createCommunityPost>;
const answers = (send: Send) => mock.method(api, 'createCommunityPost', send);
const posted = (id = 'new-1') => ({ ok: true as const, data: clip({ id }) });

const rig = (props: { doneMs?: number; onOpen?: (post: CommunityPost, file: Blob | null) => void } = {}) => {
  let uploads!: ClipUploads;
  const Grab = () => { uploads = useClipUploads(); return null; };
  const ui = mount(h(ClipUploadProvider, { doneMs: props.doneMs }, h(Grab), h(UploadCorner, { onOpen: props.onOpen ?? (() => {}) })));
  return { ui, uploads: () => uploads };
};

const corner = (ui: ReturnType<typeof rig>['ui']) => ui.find(/Spark|Posted|Not posted|sound could not be kept/);

describe('a clip on its way up', () => {
  test('sits small in the top left corner, under the page\'s own header, and lets every other tap through', async () => {
    const making = gate();
    const { ui, uploads } = rig();
    answers(async () => posted());
    uploads().start(job({}, film({ make: async () => { await making.shut; return { file: new Blob(['made']), soundLost: false }; } })));
    await settle();
    const layer = ui.root.findAll((n) => Array.isArray(n.props.style) && n.props.style.includes(THROUGH))[0];
    assert.ok(layer, 'the layer around it takes no taps of its own');
    const place = StyleSheet.flatten(layer.props.style);
    assert.equal(place.position, 'absolute');
    assert.equal(place.top, CORNER_TOP);
    assert.ok(Number(place.left) <= 16);
    const sized = corner(ui)!.findAll((n) => typeof StyleSheet.flatten(n.props.style)?.width === 'number');
    const picture = StyleSheet.flatten(sized[0]!.props.style);
    assert.ok(Number(picture.width) <= 64 && Number(picture.height) <= 80, 'no bigger than a thumb');
    assert.doesNotMatch(ui.text(), /Keep this page open/, 'nothing covers the screen');
    making.open();
    await settle();
    ui.unmount();
  });

  test('making it smaller fills the first half of the ring, and going up the second', async () => {
    const made = gate();
    const sent = gate<Awaited<ReturnType<Send>>>();
    let report: (part: number) => void = () => {};
    const { ui, uploads } = rig();
    answers(async (_post, onSent) => { report = onSent ?? report; return sent.shut; });
    uploads().start(job({}, film({ make: async ({ onProgress }) => { onProgress(0.5); await made.shut; return { file: new Blob(['made']), soundLost: false }; } })));
    await settle();
    assert.match(corner(ui)!.props.accessibilityLabel, /25%/);
    made.open();
    await settle();
    report(0.5);
    await settle();
    assert.match(corner(ui)!.props.accessibilityLabel, /75%/);
    report(1);
    await settle();
    assert.match(corner(ui)!.props.accessibilityLabel, /99%/, 'not full until the server has said yes');
    sent.open(posted());
    await settle();
    assert.match(ui.text(), /Posted/);
    ui.unmount();
  });

  test('posted before its covers were drawn, it takes its picture from the cover it was made with', async () => {
    class Reader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(blob: Blob) {
        void blob.text().then((text) => { this.result = `data:${blob.type};base64,${btoa(text)}`; this.onload?.(); });
      }
    }
    const page = globalThis as { FileReader?: unknown };
    const before = page.FileReader;
    page.FileReader = Reader;
    try {
      const made = gate();
      const sent = gate<Awaited<ReturnType<Send>>>();
      const { ui, uploads } = rig();
      answers(async () => sent.shut);
      const pictures = () => corner(ui)!.findAll((n) => typeof n.props.source?.uri === 'string').map((n) => n.props.source.uri as string);
      uploads().start(job({ thumb: null }, film({
        frame: async () => new Blob(['cover'], { type: 'image/jpeg' }),
        make: async () => { await made.shut; return { file: new Blob(['made']), soundLost: false }; },
      })));
      await settle();
      assert.deepEqual(pictures(), [], 'nothing to show while it is made');
      made.open();
      await settle();
      assert.deepEqual(pictures(), [`data:image/jpeg;base64,${btoa('cover')}`]);
      sent.open(posted());
      await settle();
      assert.equal(pictures().length, 1, 'still there once it is up');
      ui.unmount();
    } finally {
      page.FileReader = before;
    }
  });

  test('a photo has nothing to make, so all of the ring is the sending', async () => {
    const sent = gate<Awaited<ReturnType<Send>>>();
    let report: (part: number) => void = () => {};
    const { ui, uploads } = rig();
    answers(async (_post, onSent) => { report = onSent ?? report; return sent.shut; });
    uploads().start(job({ work: { picked: pier, source: null, trim: null, muted: false, coverAt: 0, video: null } }, null));
    await settle();
    report(0.4);
    await settle();
    assert.match(corner(ui)!.props.accessibilityLabel, /40%/);
    sent.open(posted());
    await settle();
    ui.unmount();
  });

  test('tapping it while it is made smaller can stop it: nothing is sent and what it held open is let go', async () => {
    let released = 0;
    const { ui, uploads } = rig();
    const send = answers(async () => posted());
    uploads().start(job({ release: () => { released += 1; } }, film({
      make: ({ signal }) => new Promise((_done, fail) => { signal.addEventListener('abort', () => fail(new Error('stopped'))); }),
    })));
    await settle();
    await ui.press(/Posting your Spark/);
    assert.match(ui.text(), /use the rest of the app/);
    await ui.pressText(/^Stop posting$/);
    await settle();
    assert.equal(corner(ui), undefined);
    assert.equal(send.mock.callCount(), 0);
    assert.equal(released, 1);
    ui.unmount();
  });

  test('stopping one that needs no cutting still stops it, though the making finishes anyway', async () => {
    let released = 0;
    const { ui, uploads } = rig();
    const send = answers(async () => posted());
    uploads().start(job({ release: () => { released += 1; }, work: { picked: beach, source: null, trim: null, muted: false, coverAt: 0, video: null } }, null));
    uploads().stop();
    await settle();
    assert.equal(send.mock.callCount(), 0, 'a stopped clip is never sent');
    assert.equal(corner(ui), undefined);
    assert.equal(released, 1);
    ui.unmount();
  });

  test('a sheet opened while it is made stays open as it goes up and when it is refused, and closes once it is up', async () => {
    const made = gate();
    const refused = gate<Awaited<ReturnType<Send>>>();
    const accepted = gate<Awaited<ReturnType<Send>>>();
    let asked = 0;
    const { ui, uploads } = rig();
    answers(async () => {
      asked += 1;
      return asked === 1 ? refused.shut : accepted.shut;
    });
    uploads().start(job({}, film({ make: async () => { await made.shut; return { file: new Blob(['made']), soundLost: false }; } })));
    await settle();
    await ui.press(/Posting your Spark/);
    assert.match(ui.text(), /Making your Spark smaller/);
    made.open();
    await settle();
    assert.match(ui.text(), /Uploading your Spark/);
    assert.match(ui.text(), /use the rest of the app/, 'the sheet is still open while it goes up');
    refused.open({ ok: false as const, code: 'COMMUNITY_QUOTA', error: 'You can post 20 photos and clips a day.' });
    await settle();
    assert.match(ui.text(), /20 photos and clips/, 'the refusal shows in the open sheet');
    await ui.pressText(/^Try again$/);
    await settle();
    await ui.press(/Posting your Spark/);
    assert.match(ui.text(), /use the rest of the app/);
    accepted.open(posted());
    await settle();
    assert.doesNotMatch(ui.text(), /use the rest of the app|Try again/, 'once it is up the sheet has gone');
    assert.match(ui.text(), /Posted/);
    ui.unmount();
  });

  test('a refusal stays in the corner, and trying again sends the same words, made once', async () => {
    let makes = 0;
    let asked = 0;
    const { ui, uploads } = rig();
    const send = answers(async () => {
      asked += 1;
      return asked === 1 ? { ok: false as const, code: 'COMMUNITY_QUOTA', error: 'You can post 20 photos and clips a day.' } : posted();
    });
    uploads().start(job({ body: 'Beach clean-up #brief' }, film({ make: async () => { makes += 1; return { file: new Blob(['made']), soundLost: false }; } })));
    await settle();
    assert.match(ui.text(), /Not posted/);
    await ui.press(/Not posted/);
    assert.match(ui.text(), /20 photos and clips/);
    await ui.pressText(/^Try again$/);
    await settle();
    assert.equal(send.mock.callCount(), 2);
    assert.equal(send.mock.calls[1]!.arguments[0].body, 'Beach clean-up #brief');
    assert.equal(makes, 1, 'what was made is sent again, not made again');
    assert.match(ui.text(), /Posted/);
    ui.unmount();
  });

  test('a clip that could not be made smaller says so, and trying again makes it again', async () => {
    let makes = 0;
    const { ui, uploads } = rig();
    answers(async () => posted());
    uploads().start(job({ work: { picked: beach, source: film({ make: async () => { makes += 1; throw new Error('encoder'); } }), trim: { start: 3, end: 12 }, muted: false, coverAt: 3, video: null } }));
    await settle();
    await ui.press(/Not posted/);
    assert.match(ui.text(), /could not be made smaller/);
    await ui.pressText(/^Try again$/);
    await settle();
    assert.equal(makes, 2);
    ui.unmount();
  });

  test('when the sound is lost it asks at once, and posting it silent names no song', async () => {
    const { ui, uploads } = rig();
    const send = answers(async () => posted());
    uploads().start(job({ sound: 'pier-song' }, film({ make: async () => ({ file: new Blob(['quiet']), soundLost: true }) })));
    await settle();
    assert.match(ui.text(), /The sound could not be kept/);
    assert.equal(send.mock.callCount(), 0, 'nothing goes up before they choose');
    await ui.pressText(/^Post it silent$/);
    await settle();
    assert.equal(send.mock.calls[0]!.arguments[0].sound, null);
    assert.match(ui.text(), /Posted/);
    ui.unmount();
  });

  test('closing that question keeps it waiting in the corner, and not posting lets it go', async () => {
    let released = 0;
    const { ui, uploads } = rig();
    const send = answers(async () => posted());
    uploads().start(job({ release: () => { released += 1; } }, film({ make: async () => ({ file: new Blob(['quiet']), soundLost: true }) })));
    await settle();
    await ui.press('Close');
    assert.doesNotMatch(ui.text(), /Post it silent/);
    assert.ok(corner(ui), 'still there, waiting');
    await ui.press(corner(ui)!.props.accessibilityLabel);
    await ui.pressText(/^Don't post$/);
    await settle();
    assert.equal(corner(ui), undefined);
    assert.equal(send.mock.callCount(), 0);
    assert.equal(released, 1);
    ui.unmount();
  });

  test('once it is up, tapping it opens the clip with the file made here', async () => {
    const opened: [string, string | null][] = [];
    const { ui, uploads } = rig({ onOpen: (post, file) => { opened.push([post.id, file ? 'file' : null]); } });
    answers(async () => posted('new-7'));
    uploads().start(job());
    await settle();
    await ui.press(/Posted/);
    assert.deepEqual(opened, [['new-7', 'file']]);
    assert.equal(corner(ui), undefined);
    ui.unmount();
  });

  test('once it is up, it goes by itself after a while', async () => {
    const { ui, uploads } = rig({ doneMs: 20 });
    answers(async () => posted());
    uploads().start(job());
    await settle();
    assert.match(ui.text(), /Posted/);
    await new Promise((done) => setTimeout(done, 40));
    await settle();
    assert.equal(corner(ui), undefined);
    ui.unmount();
  });

  test('one at a time: another does not start while the first is going up', async () => {
    const sent = gate<Awaited<ReturnType<Send>>>();
    const { ui, uploads } = rig();
    const send = answers(async () => sent.shut);
    assert.equal(uploads().start(job()), true);
    await settle();
    assert.equal(uploads().start(job({ body: 'second' })), false);
    sent.open(posted());
    await settle();
    assert.equal(send.mock.callCount(), 1);
    assert.equal(uploads().start(job({ body: 'third' })), true, 'a posted one does not hold up the next');
    await settle();
    ui.unmount();
  });

  test('leaving the page while it is going up is asked about first', async () => {
    const page = globalThis as unknown as { addEventListener?: unknown; removeEventListener?: unknown };
    const had = { add: page.addEventListener, remove: page.removeEventListener };
    const listening = new Set<unknown>();
    page.addEventListener = (name: string, fn: unknown) => { if (name === 'beforeunload') listening.add(fn); };
    page.removeEventListener = (name: string, fn: unknown) => { if (name === 'beforeunload') listening.delete(fn); };
    try {
      const sent = gate<Awaited<ReturnType<Send>>>();
      const { ui, uploads } = rig();
      answers(async () => sent.shut);
      assert.equal(listening.size, 0);
      uploads().start(job());
      await settle();
      assert.equal(listening.size, 1);
      const event = { preventDefault: mock.fn(), returnValue: undefined as unknown };
      (Array.from(listening)[0] as (e: typeof event) => void)(event);
      assert.equal(event.preventDefault.mock.callCount(), 1);
      sent.open(posted());
      await settle();
      assert.equal(listening.size, 0, 'nothing to lose once it is up');
      ui.unmount();
      const refused = rig();
      answers(async () => ({ ok: false as const, code: 'COMMUNITY_QUOTA', error: 'You can post 20 photos and clips a day.' }));
      refused.uploads().start(job());
      await settle();
      assert.match(refused.ui.text(), /Not posted/);
      assert.equal(listening.size, 0, 'a refused one waiting in the corner has nothing on its way to lose');
      refused.ui.unmount();
    } finally {
      page.addEventListener = had.add;
      page.removeEventListener = had.remove;
    }
  });
});
