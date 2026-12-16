import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { ClipComposerScreen } from '../src/screens/ClipComposerScreen.tsx';
import { clip } from './clip-fixtures.ts';
import { mountScreen, offline, refuses, server, settle } from './interact.ts';
import { control, resetControl } from './stubs/native.mjs';

/** Asking what to call somebody, once, before their first clip goes up as "Traveller". */

const unnamed = { userId: 'u_line', accountType: 'traveller', businessName: null, fullName: null, displayName: null, email: null, phone: null, devices: [] };
const ASKS = /What should people call you/;

const kept = new Map<string, string>();
const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
let restore: (() => void) | null = null;
beforeEach(() => {
  kept.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } },
  });
  control.camera = {
    canceled: false,
    assets: [{ uri: 'blob:beach', type: 'video', mimeType: 'video/mp4', fileName: 'beach.mp4', duration: 12, width: 720, height: 1280, file: new File([new Uint8Array(8)], 'beach.mp4', { type: 'video/mp4' }) }],
  } as never;
});
afterEach(() => {
  restore?.(); restore = null; resetControl();
  if (was) Object.defineProperty(globalThis, 'localStorage', was);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

const readyToPost = async (routes: Record<string, unknown> = {}, props: object = {}) => {
  const net = server({ 'GET /account': unnamed, 'POST /community/posts': clip({ id: 'new-1' }), ...routes });
  restore = net.restore;
  const went: string[] = [];
  const ui = await mountScreen(h(ClipComposerScreen, {
    onBack: () => {}, onPosted: (p: { id: string }) => went.push(p.id), onToast: () => {}, onWatch: () => {}, onIdeas: () => {}, ...props,
  }));
  await ui.press('Choose a clip or photo');
  await settle();
  const press = async (words: RegExp) => { await ui.pressText(words); await settle(); };
  const sent = () => net.calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.path}`);
  return { net, ui, went, press, sent };
};

describe('the name on a first clip', () => {
  test('Post asks for a name, saves it, then posts', async () => {
    const { ui, net, went, press, sent } = await readyToPost({ 'PUT /account/name': { displayName: 'Dome' } });
    assert.doesNotMatch(ui.text(), ASKS, 'asked before there was anything to post');
    await press(/^Post$/);
    assert.match(ui.text(), ASKS);
    assert.deepEqual(sent(), [], 'posted before the question was answered');
    await ui.type('  Dome ', 'Display name');
    await press(/^Use this name and post$/);
    assert.deepEqual(sent(), ['PUT /account/name', 'POST /community/posts']);
    assert.deepEqual(net.calls.find((c) => c.method === 'PUT')?.body, { name: 'Dome' });
    assert.deepEqual(went, ['new-1']);
    ui.unmount();
  });

  test('skipping posts straight away, and it is never asked again', async () => {
    const first = await readyToPost();
    await first.press(/^Post$/);
    await first.press(/^Post without a name$/);
    assert.deepEqual(first.sent(), ['POST /community/posts']);
    assert.deepEqual(first.went, ['new-1']);
    first.ui.unmount(); restore?.();

    const second = await readyToPost();
    await second.press(/^Post$/);
    assert.doesNotMatch(second.ui.text(), ASKS);
    assert.deepEqual(second.went, ['new-1']);
    second.ui.unmount();
  });

  test('somebody else signing in on the same phone is asked for theirs', async () => {
    const first = await readyToPost();
    await first.press(/^Post$/);
    await first.press(/^Post without a name$/);
    first.ui.unmount(); restore?.();

    const { ui, press } = await readyToPost({ 'GET /account': { ...unnamed, userId: 'u_other' } });
    await press(/^Post$/);
    assert.match(ui.text(), ASKS);
    ui.unmount();
  });

  test('closing the question goes back to the clip, posts nothing and settles nothing', async () => {
    const { ui, press, sent } = await readyToPost();
    await press(/^Post$/);
    await ui.press('Close');
    await settle();
    assert.doesNotMatch(ui.text(), ASKS);
    assert.deepEqual(sent(), []);
    await press(/^Post$/);
    assert.match(ui.text(), ASKS);
    ui.unmount();
  });

  test('leaving while the name is being saved keeps the name and posts nothing', async () => {
    let answer: (value: unknown) => void = () => {};
    const { ui, press, sent } = await readyToPost({ 'PUT /account/name': () => new Promise((done) => { answer = done; }) });
    await press(/^Post$/);
    await ui.type('Dome', 'Display name');
    await press(/^Use this name and post$/);
    ui.unmount();
    answer({ displayName: 'Dome' });
    await settle();
    assert.deepEqual(sent(), ['PUT /account/name']);
  });

  test('a name that could not be saved says why, and the clip waits', async () => {
    const { ui, press, sent } = await readyToPost({ 'PUT /account/name': refuses('NAME_INVALID', 'no') });
    await press(/^Post$/);
    await ui.type('Dome', 'Display name');
    await press(/^Use this name and post$/);
    assert.match(ui.text(), /Enter a valid name/);
    assert.deepEqual(sent(), ['PUT /account/name']);
    ui.unmount();
  });

  test('there is nothing to save until a name has been typed', async () => {
    const { ui, press } = await readyToPost();
    await press(/^Post$/);
    const isOff = () => ui.root.findAll((n) => n.props.label === 'Use this name and post')[0]?.props.disabled;
    assert.equal(isOff(), true);
    await ui.type(' a ', 'Display name');
    assert.equal(isOff(), true);
    await ui.type('โดม', 'Display name');
    assert.equal(isOff(), false);
    ui.unmount();
  });

  test('nobody with a name, no guest, and nobody whose account could not be read is asked', async () => {
    for (const [routes, props] of [
      [{ 'GET /account': { ...unnamed, displayName: 'Ana' } }, {}],
      [{}, { guest: true }],
      [{ 'GET /account': offline() }, {}],
      // A server from before this had the field.
      [{ 'GET /account': { ...unnamed, displayName: undefined } }, {}],
    ] as const) {
      const { ui, press, went } = await readyToPost(routes, props);
      await press(/^Post$/);
      assert.doesNotMatch(ui.text(), ASKS);
      assert.deepEqual(went, ['new-1']);
      ui.unmount(); restore?.();
    }
  });
});
