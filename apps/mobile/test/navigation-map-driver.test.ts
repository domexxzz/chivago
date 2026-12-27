/**
 * Who holds the camera while somebody is being shown the way.
 *
 * Found on a phone-size screen: pressing + in the middle of a trip let go of
 * the traveller AND asked for the whole route, so "closer" became "as far as
 * it goes"; and dragging the map did the same under the finger that was
 * dragging it. A bigger picture is not a wish to stop being followed, and a
 * map somebody has moved stays where they put it.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createElement as h, useState } from 'react';
import { act } from 'react-test-renderer';

import type { MapCommand } from '../src/components/navigation-bridge.ts';
import { CLOSEST_ZOOM, FARTHEST_ZOOM, useMapDriver, type MapDriver } from '../src/navigation/use-map-driver.ts';
import type { NavStatus } from '../src/navigation/machine.ts';
import { mount } from './interact.ts';

const HERE = { lat: 13.1541, lng: 100.8113 };
const THERE = { lat: 13.1441, lng: 100.8069 };
const LINE: [number, number][] = [[HERE.lng, HERE.lat], [THERE.lng, THERE.lat]];

/**
 * The driver on a pretend trip, writing down everything it tells the map.
 * The trip is React state, as the real one is: a status read from a variable
 * changes without a render, and React then throws the effects away.
 */
function trip(first: NavStatus = 'navigating') {
  const sent: MapCommand[] = [];
  const map = { current: { send: (command: MapCommand) => { sent.push(command); } } };
  let driver!: MapDriver;
  let status!: NavStatus;
  let set!: (next: NavStatus) => void;
  let step!: () => void;
  const Probe = () => {
    [status, set] = useState<NavStatus>(first);
    const [fix, setFix] = useState({ ...HERE, accuracyM: 8, headingDeg: 0, speedMps: 1.2, at: 0 });
    step = () => setFix((was) => ({ ...was, lat: was.lat - 0.0001, at: was.at + 1000 }));
    driver = useMapDriver({
      map,
      nav: {
        status, route: null, progress: null, fix: fix as never,
        releaseCamera: () => set(status === 'navigating' ? 'overview' : status),
      },
      previewLine: LINE, origin: HERE, destination: THERE,
      previewPanelHeight: 380, width: 375, height: 812,
    });
    return null;
  };
  mount(h(Probe));
  const doing = async (what: () => void) => { sent.length = 0; await act(async () => { what(); }); };
  return {
    sent, status: () => status, isMovedByHand: () => driver.isMovedByHand,
    does: (what: (d: MapDriver) => void) => doing(() => what(driver)),
    move: () => doing(() => step()),
    become: (next: NavStatus) => doing(() => set(next)),
    last: (type: MapCommand['type']) => [...sent].reverse().find((c) => c.type === type),
  };
}
const zoomOf = (command: MapCommand | undefined) => (command as { zoom: number }).zoom;

describe('a trip under way', () => {
  test('+ COMES CLOSER AND KEEPS FOLLOWING', async () => {
    const t = trip();
    const before = zoomOf(t.last('CAMERA'));
    await t.does((d) => d.zoom(-1));
    assert.equal(t.status(), 'navigating', 'still the traveller’s camera');
    assert.equal(t.last('FIT'), undefined, 'and nobody asked for the whole route');
    assert.ok(zoomOf(t.last('CAMERA')) < before);
    await t.does((d) => d.zoom(1));
    assert.equal(zoomOf(t.last('CAMERA')), before);
  });

  test('there is an end to it both ways, and one press comes back from it', async () => {
    const t = trip();
    for (let i = 0; i < 12; i += 1) await t.does((d) => d.zoom(1));
    await t.does((d) => d.zoom(-1));
    const nearlyClosest = zoomOf(t.last('CAMERA'));
    assert.ok(nearlyClosest < CLOSEST_ZOOM, 'twelve presses in are not twelve presses to undo');
    for (let i = 0; i < 12; i += 1) await t.does((d) => d.zoom(-1));
    await t.does((d) => d.zoom(1));
    assert.ok(zoomOf(t.last('CAMERA')) > FARTHEST_ZOOM);
  });

  test('A MAP MOVED BY HAND STAYS WHERE IT WAS PUT', async () => {
    const t = trip();
    await t.does((d) => d.onUserMovedMap());
    assert.equal(t.status(), 'overview');
    assert.equal(t.last('FIT'), undefined);
    assert.equal(t.last('CAMERA'), undefined);
  });

  test('the overview button shows the whole way, even after a drag', async () => {
    const t = trip();
    await t.does((d) => d.onUserMovedMap());
    await t.become('navigating');
    assert.ok(t.last('CAMERA'), 'followed again');
    await t.does((d) => d.showWhole());
    assert.ok(t.last('FIT'));
  });

  test('a press that cannot go any closer does not hurry the next fix', async () => {
    const t = trip();
    for (let i = 0; i < 12; i += 1) await t.does((d) => d.zoom(1));
    await t.move();
    assert.equal((t.last('CAMERA') as { duration: number }).duration, 900);
  });

  test('the overview button is not already pressed on a map somebody dragged, and works from there', async () => {
    const t = trip();
    await t.does((d) => d.onUserMovedMap());
    assert.equal(t.isMovedByHand(), true);
    await t.does((d) => d.showWhole());
    assert.equal(t.isMovedByHand(), false);
    assert.ok(t.last('FIT'), 'the whole way, without being followed first');
  });

  test('a map that takes over from one moved by hand is shown the way', async () => {
    const t = trip();
    await t.does((d) => d.onUserMovedMap());
    await t.does((d) => d.onMapReady());
    assert.ok(t.last('FIT'), 'it opened wherever it was built');
  });

  test('a moved map still turns to the end of the trip', async () => {
    const t = trip();
    await t.does((d) => d.onUserMovedMap());
    await t.become('arrived');
    assert.ok(t.last('FIT'));
  });
});

describe('before setting off', () => {
  test('the way is framed, and + is one step on the map itself', async () => {
    const t = trip('preview');
    assert.ok(t.last('FIT'));
    await t.does((d) => d.zoom(1));
    assert.deepEqual(t.sent, [{ type: 'ZOOM', delta: 1 }]);
  });

  test('dragging the preview does not pull it back from the finger', async () => {
    const t = trip('preview');
    await t.does((d) => d.onUserMovedMap());
    assert.equal(t.last('FIT'), undefined);
  });

  test('a map that reports ready again is told everything again', async () => {
    const t = trip('preview');
    await t.does((d) => d.onMapReady());
    assert.ok(t.last('SET_ROUTE') && t.last('FIT') && t.last('UPDATE_POSITION'));
  });
});
