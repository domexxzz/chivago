import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { keyAction } from '../src/clips/use-clip-keys.ts';
import { joined } from '../src/clips/use-clip-feed.ts';
import { TabBar } from '../src/components/TabBar.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { ClipsScreen, pageWidth } from '../src/screens/ClipsScreen.tsx';
import { mount, mountScreen, offline, refuses, server, settle } from './interact.ts';
import { clip } from './clip-fixtures.ts';

let restore: (() => void) | null = null;
let undoPhone: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; undoPhone?.(); undoPhone = null; __setLocaleForTests('en'); });

const open = async (routes: Record<string, unknown>, props: Partial<Parameters<typeof ClipsScreen>[0]> = {}) => {
  const net = server(routes);
  restore = net.restore;
  const said: string[] = [];
  const went: string[] = [];
  const ui = await mountScreen(h(ClipsScreen, {
    onBack: () => went.push('back'), onCreate: () => went.push('create'),
    onToast: (m: string) => said.push(m), onOpenPlace: (id: string, from: string) => went.push(`place:${id} from ${from}`), ...props,
  }));
  return { net, ui, said, went };
};

const one = clip({ id: 'one', body: 'Sunrise #kohsichang', place: { id: 'pier', name: { en: 'Pier', th: 'ท่าเรือ', zh: '码头' } } });
const two = clip({ id: 'two', body: 'Squid lunch', author: { id: 'bo', displayName: 'Bo', accountType: 'traveller', profilePhotoUrl: null } });

/** A phone whose share sheet takes a file, and what it was given. */
function lendPhone(): File[] {
  const given: File[] = [];
  const lent = { canShare: () => true, share: async ({ files }: { files: File[] }) => { given.push(...files); } };
  const had = Object.keys(lent).map((name) => [name, Object.getOwnPropertyDescriptor(navigator, name)] as const);
  for (const [name, value] of Object.entries(lent)) Object.defineProperty(navigator, name, { configurable: true, value });
  undoPhone = () => {
    for (const [name, was] of had) { if (was) Object.defineProperty(navigator, name, was); else delete (navigator as never as Record<string, unknown>)[name]; }
  };
  return given;
}

describe('a clip that has just been posted', () => {
  const mine = clip({ id: 'new', mine: true, body: 'Squid boats' });
  const routes = {
    'GET /community/clips': { clips: [one], next: null },
    'GET /community/clips/new': mine,
    'POST /community/posts/new/share': { shareCount: 1 },
    'GET /community/posts/new/instagram-story': { account: null, story: null },
  };
  const film = () => new Blob(['film'], { type: 'video/mp4' });
  const posted = async (over: Partial<Parameters<typeof ClipsScreen>[0]> = {}) => {
    const offered: string[] = [];
    const page = await open(routes, { startId: 'new', justPosted: { id: 'new', file: film() }, onOffered: () => offered.push('offered'), ...over });
    await settle();
    return { ...page, offered };
  };

  test('the way into a story opens by itself, with the file already in hand', async () => {
    const given = lendPhone();
    const { ui, net, offered } = await posted();
    assert.match(ui.text(), /Posted\. Share it too\?/);
    await ui.press('Share the clip');
    assert.equal(await given[0]!.text(), 'film');
    assert.equal(ui.find('Share the clip'), undefined, 'the panel should close once the clip has been sent');
    assert.ok(net.calls.some((c) => c.path.endsWith('/new/share')));
    assert.deepEqual(net.missing, [], 'the clip was fetched again');
    assert.deepEqual(offered, ['offered'], 'the app has to know, or Back from a place would open it again');
    ui.unmount();
  });

  test('closed, it stays closed, and Share opens the panel it always did', async () => {
    const given = lendPhone();
    const { ui } = await posted();
    await ui.press('Close');
    assert.equal(ui.find('Share the clip'), undefined);
    await ui.press('Share 0');
    assert.doesNotMatch(ui.text(), /Posted/);
    await settle();
    await ui.press('Share the clip');
    assert.equal(given.length, 1);
    ui.unmount();
  });

  test('where the phone has no sheet to open, the clip is simply shown', async () => {
    const { ui, offered } = await posted();
    assert.match(ui.text(), /Squid boats/);
    assert.equal(ui.find('Save the file'), undefined, 'a computer was asked to save a file nobody wanted');
    assert.deepEqual(offered, ['offered']);
    ui.unmount();
  });

  test('a clip opened from a link is shown without it', async () => {
    lendPhone();
    const { ui } = await posted({ justPosted: null });
    assert.match(ui.text(), /Squid boats/);
    assert.equal(ui.find('Share the clip'), undefined);
    ui.unmount();
  });
});

describe('watching clips', () => {
  test('a clip shows who made it, what they said and where, and its place is a door', async () => {
    const { ui, went, net } = await open({ 'GET /community/clips': { clips: [one, two], next: null } });
    assert.match(ui.text(), /Ana.*Sunrise.*#kohsichang.*Pier/);
    await ui.press('Open Pier');
    assert.deepEqual(went, ['place:pier from one']);
    assert.deepEqual(net.missing, []);
    ui.unmount();
  });

  test('a like shows at once and is taken back when the server refuses', async () => {
    let answer: (value: unknown) => void = () => {};
    const { ui, said } = await open({
      'GET /community/clips': { clips: [one], next: null },
      'POST /community/posts/one/like': () => new Promise((done) => { answer = done; }),
    });
    await ui.press('Like 4');
    assert.ok(ui.find('Unlike 5'), 'the heart did not wait for the server');
    answer(refuses('RATE_LIMITED', 'Slow down.'));
    await settle();
    assert.ok(ui.find('Like 4'), 'a refused like stayed on screen');
    assert.equal(said.length, 1);
    ui.unmount();
  });

  test('Share opens the ways out, and a copied link is counted as one', async () => {
    const copied: string[] = [];
    const had = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (words: string) => { copied.push(words); } } });
    const { ui, said, net } = await open({
      'GET /community/clips': { clips: [one], next: null },
      'POST /community/posts/one/share': { shareCount: 1 },
    });
    await ui.press('Share 0');
    await ui.press('Copy link');
    if (had) Object.defineProperty(navigator, 'clipboard', had); else delete (navigator as never as Record<string, unknown>).clipboard;
    assert.match(copied[0]!, /\?clip=one$/);
    assert.deepEqual(said, ['Link copied.']);
    assert.ok(net.calls.some((c) => c.path.endsWith('/one/share')));
    assert.ok(ui.find('Share 1'), 'the count did not move');
    assert.equal(ui.find('Copy link'), undefined, 'the sheet stayed open');
    ui.unmount();
  });

  test('taking back a refused like leaves alone what was saved meanwhile, and a second press waits its turn', async () => {
    let answer: (value: unknown) => void = () => {};
    const { ui, net } = await open({
      'GET /community/clips': { clips: [one], next: null },
      'POST /community/posts/one/like': () => new Promise((done) => { answer = done; }),
      'POST /community/posts/one/save': { saved: true },
    });
    await ui.press('Like 4');
    await ui.press('Unlike 5');
    assert.equal(net.calls.filter((c) => c.path.endsWith('/like')).length, 1, 'two presses asked twice, and the route is a toggle');
    await ui.press('Save');
    answer(refuses('RATE_LIMITED', 'Slow down.'));
    await settle();
    assert.ok(ui.find('Like 4'));
    assert.ok(ui.find('Remove from saved'), 'a refused like also took back the save');
    ui.unmount();
  });

  test('a page that arrives after the tab was changed is not put in the new list', async () => {
    let answer: (value: unknown) => void = () => {};
    const { ui } = await open({
      'GET /community/clips': { clips: [one], next: 'cursor-1' },
      'GET /community/clips?tab=latest&before=cursor-1': () => new Promise((done) => { answer = done; }),
      'GET /community/clips?tab=following': { clips: [clip({ id: 'followed', body: 'Night market' })], next: null },
    });
    await settle();
    await ui.press('Following');
    await settle();
    answer({ clips: [two], next: null });
    await settle();
    assert.match(ui.text(), /Night market/);
    assert.doesNotMatch(ui.text(), /Squid/, 'the newest list leaked into the followed one');
    ui.unmount();
  });

  test('following somebody marks every clip of theirs', async () => {
    const { ui } = await open({
      'GET /community/clips': { clips: [one, clip({ id: 'three' })], next: null },
      'POST /community/authors/ana/follow': { following: true, followerCount: 1 },
    });
    await ui.press('Follow');
    assert.equal(ui.find('Follow'), undefined, 'one of their clips still offers to follow them');
    ui.unmount();
  });

  test('saving, commenting and opening the comments reach the server', async () => {
    const { ui, net } = await open({
      'GET /community/clips': { clips: [one], next: null },
      'POST /community/posts/one/save': { saved: true },
      'POST /community/posts/one/comments': { id: 'c1', body: 'Where is this?', createdAt: '2026-12-01T00:00:00.000Z', author: two.author },
    });
    await ui.press('Save');
    assert.ok(ui.find('Remove from saved'));
    await ui.press(/^Comments/);
    assert.match(ui.text(), /No comments yet/);
    await ui.type('Where is this?', 'Write a comment');
    await ui.press('Send comment');
    assert.match(ui.text(), /Comments \(1\).*Where is this\?/);
    assert.deepEqual(net.missing, []);
    ui.unmount();
  });

  test('my own clip can be deleted, after being asked, and not reported or followed', async () => {
    const { ui, net } = await open({
      'GET /community/clips': { clips: [clip({ id: 'mine', mine: true }), two], next: null },
      'DELETE /community/posts/mine': { deleted: true },
    });
    await ui.press('More');
    assert.equal(ui.find('Report'), undefined);
    await ui.press('Delete');
    assert.equal(net.calls.some((c) => c.method === 'DELETE'), false, 'one press deleted it');
    await ui.pressText(/^Delete$/);
    assert.ok(net.calls.some((c) => c.method === 'DELETE' && c.path === '/community/posts/mine'));
    assert.doesNotMatch(ui.text(), /Ana/);
    ui.unmount();
  });

  test('somebody else\'s clip can be reported with a reason, and is gone from the screen', async () => {
    const { ui, net } = await open({
      'GET /community/clips': { clips: [one, two], next: null },
      'POST /community/posts/one/report': { reported: true },
    });
    await ui.press('More');
    assert.equal(ui.find('Delete'), undefined);
    await ui.press('Report');
    await ui.press(/did not agree/);
    const sent = net.calls.find((c) => c.path === '/community/posts/one/report');
    assert.deepEqual(sent?.body, { reason: 'privacy' });
    assert.doesNotMatch(ui.text(), /Sunrise/);
    ui.unmount();
  });

  test('a shared link opens on its clip, with the newest behind it and no clip twice', async () => {
    const { ui, net } = await open(
      { 'GET /community/clips/two': two, 'GET /community/clips': { clips: [one, two], next: null } },
      { startId: 'two' },
    );
    const said = ui.text();
    assert.ok(said.indexOf('Squid') < said.indexOf('Sunrise'));
    assert.equal(said.split('Squid').length, 2);
    assert.deepEqual(net.missing, []);
    ui.unmount();
  });

  test('a link to a deleted clip says so and shows the newest', async () => {
    const { ui, said } = await open(
      { 'GET /community/clips/gone': refuses('NOT_FOUND', 'gone'), 'GET /community/clips': { clips: [one], next: null } },
      { startId: 'gone' },
    );
    assert.deepEqual(said, ['That Spark is no longer here.']);
    assert.match(ui.text(), /Sunrise/);
    ui.unmount();
  });

  test('each empty list says why, and offers the composer', async () => {
    const { ui, went, net } = await open({ 'GET /community/clips': { clips: [], next: null } });
    assert.match(ui.text(), /No Sparks yet/);
    await ui.press('Following');
    await settle();
    assert.match(ui.text(), /Nobody here yet/);
    await ui.press('Saved');
    await settle();
    assert.match(ui.text(), /Only you can see this list/);
    assert.ok(net.calls.some((c) => c.path === '/community/clips?tab=saved'));
    await ui.pressText(/Post a Spark/);
    assert.deepEqual(went, ['create']);
    ui.unmount();
  });

  for (const [locale, following] of [['en', 'Following'], ['th', 'ติดตาม'], ['zh', '关注']] as const) {
    test(`what is posted has one name, on the page and on the bar under it (${locale})`, async () => {
      __setLocaleForTests(locale);
      const bar = mount(h(TabBar, { active: 'home', onChange: () => {}, onOpenLocalPicks: () => {}, clips: { posting: true, onPress: () => {} }, raised: true }));
      const { ui, went } = await open({ 'GET /community/clips': { clips: [], next: null } });
      const post = bar.labels().find((label) => /Spark/.test(label));
      assert.ok(post, 'the bar does not say Spark');
      await ui.press(post);
      assert.deepEqual(went, ['create'], 'the button on the page is called something else');
      assert.doesNotMatch(ui.text(), /\bclips?\b|คลิป|短片/i);
      await ui.press(following);
      await settle();
      assert.doesNotMatch(ui.text(), /\bclips?\b|คลิป|短片/i);
      bar.unmount();
      ui.unmount();
    });
  }

  test('offline says it did not load, and tries again', async () => {
    let up = false;
    const { ui } = await open({ 'GET /community/clips': () => (up ? { clips: [one], next: null } : offline()) });
    assert.match(ui.text(), /did not load/);
    up = true;
    await ui.pressText(/Try again/);
    await settle();
    assert.match(ui.text(), /Sunrise/);
    ui.unmount();
  });

  test('near the end the next page is asked for once, from where this one stopped', async () => {
    const { ui, net } = await open({
      'GET /community/clips': { clips: [one], next: 'cursor-1' },
      'GET /community/clips?tab=latest&before=cursor-1': { clips: [one, two], next: null },
    });
    await settle();
    assert.equal(net.calls.filter((c) => c.path.includes('before=cursor-1')).length, 1);
    assert.match(ui.text(), /Squid/);
    ui.unmount();
  });

  test('a refused follow is taken back on the person\'s page too, and a long wall goes on', async () => {
    const { ui } = await open({
      'GET /community/clips': { clips: [one], next: null },
      'GET /community/authors/ana': { author: one.author, clipCount: 31, followerCount: 12, followingCount: 3, following: false, mine: false },
      'GET /community/clips?author=ana&limit=30': { clips: [one], next: 'wall-2' },
      'GET /community/clips?author=ana&limit=30&before=wall-2': { clips: [clip({ id: 'old', body: 'First ever' })], next: null },
      'POST /community/authors/ana/follow': refuses('RATE_LIMITED', 'Slow down.'),
    });
    await ui.press('Sparks by Ana');
    await settle();
    await ui.pressText(/^Follow$/);
    await settle();
    assert.match(ui.text(), /12.*Followers/, 'a refused follow is still counted');
    await ui.pressText(/Show more/);
    await settle();
    assert.ok(ui.find('Open Spark First ever'));
    ui.unmount();
  });

  test('a person\'s page counts their posts and opens their clips', async () => {
    const { ui, net } = await open({
      'GET /community/clips': { clips: [one, two], next: null },
      'GET /community/authors/ana': { author: one.author, clipCount: 1, followerCount: 12, followingCount: 3, following: false, mine: false },
      'GET /community/clips?author=ana&limit=30': { clips: [one], next: null },
      'GET /community/clips?author=ana': { clips: [one], next: null },
      'GET /community/clips/one': one,
    });
    await ui.press('Sparks by Ana');
    await settle();
    assert.match(ui.text(), /12.*Followers/);
    await ui.press('Open Spark Sunrise #kohsichang');
    await settle();
    assert.doesNotMatch(ui.text(), /Squid/, 'somebody else\'s clip is in this person\'s list');
    assert.deepEqual(net.missing, []);
    ui.unmount();
  });
});

describe('the layers over a clip', () => {
  test('the clips end where the bar begins: the page keeps its foot clear by as much as runs under it', async () => {
    const { ui } = await open({ 'GET /community/clips': { clips: [one], next: null } }, { footUnder: 38, footClear: 24 });
    const pages = ui.root.findAll((n) => typeof n.type === 'string' && n.props.style?.backgroundColor !== undefined);
    assert.equal(Number.parseFloat(String(pages[0]!.props.style.paddingBottom)), 38);
    ui.unmount();
  });

  test('let a tap through, which on the web only a compiled style does', () => {
    // An inline `box-none` is not CSS. The layer then takes every tap, and no
    // test that calls `onPress` itself can notice: a browser had to.
    const src = new URL('../src/', import.meta.url);
    const files = [
      ...readdirSync(new URL('components/clips/', src), { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.tsx?$/.test(name)).map((name) => `components/clips/${name.replaceAll('\\', '/')}`),
      'screens/ClipsScreen.tsx', 'screens/ClipComposerScreen.tsx',
    ];
    const inline = files.filter((name) => /pointerEvents: 'box-none'/.test(readFileSync(new URL(name, src), 'utf8')));
    assert.deepEqual(inline, ['components/clips/layers.ts']);
  });
});

describe('the keys and the list', () => {
  const key = (name: string, target: object | null = null, extra = {}) =>
    keyAction({ key: name, ctrlKey: false, metaKey: false, altKey: false, target: target as EventTarget | null, ...extra });

  test('arrows and letters move, and typing a comment is left alone', () => {
    assert.equal(key('ArrowDown'), 'next');
    assert.equal(key('K'), 'previous');
    assert.equal(key('m', { tagName: 'TEXTAREA' }), null);
    assert.equal(key('l', null, { ctrlKey: true }), null);
    assert.equal(key(' ', { tagName: 'BUTTON' }), null, 'Space belongs to the focused button');
    assert.equal(key('q'), null);
  });

  test('a page that overlaps the last one adds only what is new', () => {
    assert.deepEqual(joined([one], [one, two]).map((c) => c.id), ['one', 'two']);
  });

  test('a wide screen gets a column, and a phone on its side the whole width', () => {
    assert.equal(pageWidth({ width: 1010, height: 720 }), 405);
    assert.equal(pageWidth({ width: 667, height: 250 }), 667, 'a column here is thinner than its own row of marks');
    assert.equal(pageWidth({ width: 375, height: 690 }), 375);
  });
});
