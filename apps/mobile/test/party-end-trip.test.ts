import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, mock, test } from 'node:test';
import { createElement as h } from 'react';
import { act } from 'react-test-renderer';

import { PARTY_DOES_NOT, summarise } from '@chivago/core';
import { PartyScreen } from '../src/screens/PartyScreen.tsx';
import { mountScreen, offline, refuses, scrolledDown, server, settle, type Mounted } from './interact.ts';
import { control } from './stubs/native.mjs';
import { __setLocaleForTests } from '../src/i18n/locale.ts';

/**
 * Ending a trip.
 *
 * The button asked through the platform's own dialog, which is an empty
 * function in the browser build: no question, no request, nothing in the log.
 * Its owner cannot leave either, so somebody alone in their own party could
 * not take up an invitation to anybody else's.
 */

const noop = () => {};
const props = { onBack: noop, onToast: noop, onFind: noop };

const member = (userId: string, you: boolean) =>
  ({ userId, displayName: userId, missionsVerified: 0, greenEarned: 0, provinces: [] as string[], you });
const solo = { party: null, summary: summarise([]), doesNot: PARTY_DOES_NOT };
/** `u1` owns it; `you` is whose phone this is. */
const trip = (you: 'u1' | 'u2') => ({
  party: { id: 'pty_1', name: 'Songkran trip', createdBy: 'u1', createdAt: '2026-12-24T02:00:00.000Z' },
  summary: summarise(['u1', 'u2'].map((id) => member(id, id === you)) as never),
  doesNot: PARTY_DOES_NOT,
});
const summary = {
  partyId: 'pty_1', partyName: 'Songkran trip', startedAt: '2026-12-24T02:00:00.000Z', endedAt: '2026-12-24T09:00:00.000Z',
  memberCount: 2, messageCount: 3, itinerary: [{ placeId: 'pier', name: { en: 'Old pier', th: 'ท่าเรือเก่า' }, position: 0 }],
  distanceTravelledM: 1_240,
};

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; mock.timers.reset(); __setLocaleForTests('en'); });

/** A phone scrolled down to the button, in a party that is going on until somebody ends it. */
async function open(you: 'u1' | 'u2', extra: Record<string, unknown> = {}, more: Record<string, unknown> = {}) {
  const state = { going: true };
  const s = server({
    'GET /party': () => (state.going ? trip(you) : solo),
    'GET /party/live': () => (state.going ? { members: [], meetingPoint: null } : refuses('NO_PARTY', 'Join a party first.')),
    'GET /party/itinerary': { items: [] },
    'POST /party/finish': () => { state.going = false; return { summary }; },
    ...extra,
  });
  restore = s.restore;
  const { options, atTop } = scrolledDown();
  const ui = await mountScreen(h(PartyScreen, { ...props, ...more }), options);
  const sent = (path: string) => s.calls.filter((call) => `${call.method} ${call.path}` === path).length;
  return { ui, state, atTop, sent };
}

/** What a screen reader says by itself, without anybody going to look for it. */
const aloud = (ui: Mounted) => ui.root
  .findAll((node) => typeof node.type === 'string' && node.props.role === 'alert')
  .flatMap((node) => node.findAll((inner) => typeof inner.type === 'string' && typeof inner.children[0] === 'string'))
  .map((node) => node.children.join(''))
  .join(' ');

/** The button on the page, then the one in the question: they say the same, and the question is drawn last. */
const pressEndTrip = (ui: Mounted) => ui.pressText(/^End trip$/);

describe('ending a trip', () => {
  test('THE QUESTION IS ON THE PAGE, AND NOTHING IS SENT UNTIL IT IS ANSWERED', async () => {
    const { ui, sent } = await open('u1');
    await ui.press('Activity');
    await pressEndTrip(ui);
    assert.match(ui.text(), /End this trip\?/);
    assert.match(ui.text(), /closes for everyone and cannot be reopened/);
    assert.equal(sent('POST /party/finish'), 0);

    await ui.press('Cancel');
    assert.doesNotMatch(ui.text(), /End this trip\?/);
    assert.equal(sent('POST /party/finish'), 0);
    ui.unmount();
  });

  test('answering ends it once, and the summary is what they see next', async () => {
    const { ui, atTop, sent } = await open('u1');
    assert.equal(atTop(), false);
    await ui.press('Activity');
    await pressEndTrip(ui);
    const yes = ui.root.findAll((node) => node.props.accessibilityLabel === 'End trip' && typeof node.props.onPress === 'function').at(-1)!;
    // Twice in one frame, before the button has had a chance to look busy.
    await act(async () => { yes.props.onPress(); yes.props.onPress(); });
    await settle();
    assert.equal(sent('POST /party/finish'), 1);

    const said = ui.text();
    assert.doesNotMatch(said, /End this trip\?/);
    assert.match(said, /Trip summary “Songkran trip” has ended\. 2 MEMBERS 1 PLACES 1\.2 KM/);
    assert.ok(said.indexOf('Trip summary') < said.indexOf('Create or join a travel party'), 'the summary is below everything else');
    assert.equal(atTop(), true, 'the page stayed where the button was');
    ui.unmount();
  });

  test('the old page is gone at once, even while the network is still slow to say so', async () => {
    // A closed question hands the keyboard back to the button that asked it, and the browser scrolls there.
    const answers = [trip('u1'), new Promise(() => {})];
    const { ui, atTop } = await open('u1', { 'GET /party': () => answers.shift() });
    await ui.press('Activity');
    await pressEndTrip(ui);
    await pressEndTrip(ui);
    await settle();
    assert.doesNotMatch(ui.text(), /Who is here|End trip/);
    assert.match(ui.text(), /Create or join a travel party/);
    assert.equal(atTop(), true);
    ui.unmount();
  });

  test('a refusal is said in the question, which stays open to try again', async () => {
    let tries = 0;
    const { ui, sent } = await open('u1', {
      'POST /party/finish': () => { tries += 1; return tries === 1 ? refuses('END_FAILED', 'a raw server sentence') : { summary }; },
    });
    await ui.press('Activity');
    await pressEndTrip(ui);
    await pressEndTrip(ui);
    await settle();
    // The words for this code used to talk about a quest.
    assert.match(aloud(ui), /The trip could not be ended\. Try again\./);
    assert.match(ui.text(), /End this trip\?/);

    await pressEndTrip(ui);
    await settle();
    assert.equal(sent('POST /party/finish'), 2);
    assert.match(ui.text(), /Trip summary/);
    ui.unmount();
  });

  test('an owner who was invited elsewhere is told to end this one, and can then join', async () => {
    const { ui, atTop } = await open('u1', {}, { initialInviteCode: 'H4X9TR' });
    assert.match(ui.text(), /You are already in “Songkran trip”/);
    assert.match(ui.text(), /H4X9TR is for another party, press End trip under Activity first, or make somebody else the owner/);
    await ui.press('Activity');
    await pressEndTrip(ui);
    await pressEndTrip(ui);
    await settle();
    assert.match(ui.text(), /A FRIEND INVITED YOU TO A PARTY/);
    assert.equal(atTop(), true);
    ui.unmount();
  });

  test('a member is not offered it, and is still told to leave', async () => {
    const { ui } = await open('u2', {}, { initialInviteCode: 'H4X9TR' });
    assert.match(ui.text(), /H4X9TR is for another party, leave this one first/);
    await ui.press('Activity');
    assert.doesNotMatch(ui.text(), /End trip/);
    ui.unmount();
  });

  test('the ended party does not come back while the next one is still on its way', async () => {
    let arrive: (answer: unknown) => void = () => {};
    // The first answer is all this phone ever hears about the old one: the next is lost, and the third is slow.
    const answers: unknown[] = [trip('u1'), offline(), new Promise((resolve) => { arrive = resolve; })];
    const { ui } = await open('u1', {
      'GET /party': () => answers.shift(),
      'POST /party/finish': { summary },
      'POST /party/join': { party: { id: 'pty_2', name: 'Loy Krathong' } },
    });
    await ui.press('Activity');
    await pressEndTrip(ui);
    await pressEndTrip(ui);
    await settle();
    await ui.type('K7M2QP', 'Group code');
    await ui.press('Join that group');
    await settle();
    assert.doesNotMatch(ui.text(), /Who is here|Leave this group/);

    const next = trip('u2');
    await act(async () => { arrive({ ...next, party: { ...next.party, id: 'pty_2', name: 'Loy Krathong' } }); });
    await settle();
    assert.match(ui.text(), /Loy Krathong/);
    assert.match(ui.text(), /Who is here/);
    ui.unmount();
  });

  test('the summary goes once they start travelling with somebody again', async () => {
    const { ui, state } = await open('u1', {
      'POST /party/join': () => { state.going = true; return { party: { id: 'pty_1', name: 'Songkran trip' } }; },
    });
    await ui.press('Activity');
    await pressEndTrip(ui);
    await pressEndTrip(ui);
    await settle();
    await ui.type('K7M2QP', 'Group code');
    await ui.press('Join that group');
    await settle();
    assert.match(ui.text(), /Who is here/);
    assert.doesNotMatch(ui.text(), /Trip summary/);
    ui.unmount();
  });
});

describe('a friend whose trip was ended on somebody else’s phone', () => {
  const poll = async () => { await act(async () => { mock.timers.tick(5_000); }); await settle(); await settle(); };

  test('is not left on the page of a party that is gone', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    const { ui, state, atTop, sent } = await open('u2', { 'GET /party/summaries/pty_1': { summary } });
    state.going = false;
    await poll();
    assert.match(ui.text(), /Trip summary “Songkran trip” has ended\./);
    assert.match(ui.text(), /Create or join a travel party/);
    assert.equal(atTop(), true);
    assert.equal(sent('GET /party/summaries/pty_1'), 1);
    ui.unmount();
  });

  test('a signal that drops just then costs them neither the way out nor the summary', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    let signal = false;
    const { ui, state, sent } = await open('u2', { 'GET /party/summaries/pty_1': () => (signal ? { summary } : offline()) });
    state.going = false;
    await poll();
    signal = true;
    await poll();
    assert.match(ui.text(), /Trip summary/);
    assert.doesNotMatch(ui.text(), /Who is here/);
    assert.equal(sent('GET /party/summaries/pty_1'), 2);
    ui.unmount();
  });

  test('is told so aloud, and their phone stops sharing where it is', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    control.tasks.add('chivago-party-location');
    const { ui, state } = await open('u2', { 'GET /party/summaries/pty_1': { summary } });
    state.going = false;
    await poll();
    assert.match(aloud(ui), /“Songkran trip” has ended/);
    assert.equal(control.tasks.has('chivago-party-location'), false);
    ui.unmount();
  });

  test('and somebody who left from another phone is not shown a summary of a trip still going on', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    const { ui, state } = await open('u2', { 'GET /party/summaries/pty_1': { summary: null } });
    state.going = false;
    await poll();
    assert.match(ui.text(), /Create or join a travel party/);
    assert.doesNotMatch(ui.text(), /Trip summary/);
    ui.unmount();
  });

  test('somebody who leaves can come back to the same party', async () => {
    const { ui, state } = await open('u2', {
      'POST /party/leave': () => { state.going = false; return { left: true }; },
      'POST /party/join': () => { state.going = true; return { party: { id: 'pty_1', name: 'Songkran trip' } }; },
    });
    await ui.pressText(/^Leave this group$/);
    await settle();
    assert.doesNotMatch(ui.text(), /Who is here/);
    await ui.type('K7M2QP', 'Group code');
    await ui.press('Join that group');
    await settle();
    assert.match(ui.text(), /Who is here/);
    ui.unmount();
  });

  test('a visitor’s copy never had a live party, and does not ask what became of it over and over', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    const { ui, sent } = await open('u1', { 'GET /party/live': refuses('NO_PARTY', 'Join a party first.') });
    await poll();
    await poll();
    assert.equal(sent('GET /party/summaries/pty_1'), 0);
    assert.equal(sent('GET /party'), 1);
    ui.unmount();
  });
});

test('nothing in the app asks through the platform’s own dialog, which a browser never shows', () => {
  const src = new URL('../src/', import.meta.url);
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name));
  assert.ok(files.length > 100, 'the sources were not found');
  const asking = ['../App.tsx', ...files.map((name) => `../src/${name.replaceAll('\\', '/')}`)]
    .filter((name) => /\bAlert\.(alert|prompt)\(/.test(readFileSync(new URL(name, import.meta.url), 'utf8')));
  assert.deepEqual(asking, []);
});
