import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { CAMPUS_BUILDINGS, type CampusBuilding } from '@chivago/core';

import { CampusJourney, campusDistanceMetres, estimatedWalkMinutes } from '../src/screens/map/campus-journey.tsx';
import { mount } from './interact.ts';

const origin = { lat: 14.0368811, lng: 100.7262043, accuracyM: 10 };

describe('campus journey estimate', () => {
  test('same point is zero metres and a one-minute displayed walk', () => {
    const point = CAMPUS_BUILDINGS[0]!;
    assert.equal(campusDistanceMetres(point, point), 0);
    assert.equal(estimatedWalkMinutes(point, point), 1);
  });

  test('rounds up so the estimate never promises less time', () => {
    const point: CampusBuilding = {
      ...CAMPUS_BUILDINGS[0]!,
      lat: origin.lat + 0.00674,
      lng: origin.lng,
    };
    const metres = campusDistanceMetres(origin, point);
    assert.ok(metres > 740 && metres < 760, `unexpected distance ${metres}`);
    assert.equal(estimatedWalkMinutes(origin, point), 10);
  });
});

describe('CampusJourney', () => {
  test('searches mapped buildings and selects a destination', async () => {
    let selected: CampusBuilding | null = null;
    const ui = mount(h(CampusJourney, {
      buildings: CAMPUS_BUILDINGS,
      here: origin,
      target: selected,
      onTarget: (building: CampusBuilding | null) => { selected = building; },
    }));

    assert.match(ui.text(), /Where can I go in the time I have/);
    await ui.type('engineering', /Search campus destination/);
    assert.match(ui.text(), /Faculty of Engineering/);
    await ui.press(/Show Faculty of Engineering/);
    assert.equal(selected?.id, 'rmutt-eng');
    ui.unmount();
  });

  test('does not prompt for location and explains the no-location state', () => {
    const ui = mount(h(CampusJourney, {
      buildings: CAMPUS_BUILDINGS,
      here: null,
      target: null,
      onTarget: () => {},
    }));
    assert.match(ui.text(), /The map still works without location/);
    assert.doesNotMatch(ui.text(), /Allow location|Request location/);
    ui.unmount();
  });
});
