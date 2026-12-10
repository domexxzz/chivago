/** CivicLink's report path and the four-stage follow-up the proposal promises. */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import type { CampusCareCase } from '@chivago/core';

import { CampusCareCasesScreen, CampusCareReportScreen } from '../src/screens/CampusCareScreen.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { mountScreen, server, settle } from './interact.ts';

const noop = () => {};
let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; __setLocaleForTests('en'); });

const item: CampusCareCase = {
  id: 'care-1', number: 'RMUTT-CARE-20261210-0001', area: 'rmutt', category: 'facility',
  title: 'Corridor light is out', description: 'The corridor is dark after sunset.', location: 'Building 13, floor 4',
  status: 'assigned', assignee: 'Electrical team', submittedAt: '2026-12-10T01:00:00.000Z',
  updatedAt: '2026-12-10T02:00:00.000Z', targetAt: '2026-12-11T01:00:00.000Z',
  photoUrl: null,
  events: [
    { action: 'submitted', at: '2026-12-10T01:00:00.000Z', actor: 'reporter', note: '' },
    { action: 'assigned', at: '2026-12-10T01:20:00.000Z', actor: 'desk', note: 'Electrical team' },
    { action: 'started', at: '2026-12-10T02:00:00.000Z', actor: 'desk', note: 'Technician is on site.' },
  ],
};

describe('Campus Care report', () => {
  test('a building chosen on the map is already filled in', async () => {
    const ui = await mountScreen(h(CampusCareReportScreen, { initialLocation: 'Building 13', onSubmitted: noop, onOpenCases: noop }));
    const field = ui.root.findAll((node) => node.props.accessibilityLabel === '2 · Where is it?')[0];
    assert.equal(field?.props.value, 'Building 13');
    assert.match(ui.text(), /Pilot targets await university approval/);
    ui.unmount();
  });
});

describe('My Campus Care cases', () => {
  test('shows accepted and work-started as separate evidence-backed stages', async () => {
    const s = server({ '/campus/care': { cases: [item] } } as never);
    restore = s.restore;
    const ui = await mountScreen(h(CampusCareCasesScreen, { onOpenReport: noop, highlightCaseId: item.id }));
    await settle();
    assert.match(ui.text(), /Sent/);
    assert.match(ui.text(), /Accepted/);
    assert.match(ui.text(), /In progress/);
    assert.match(ui.text(), /Completed/);
    assert.match(ui.text(), /Responsible: Electrical team/);
    assert.match(ui.text(), /Pilot target/);
    assert.match(ui.text(), /CIVIC CONTRIBUTION/);
    assert.match(ui.text(), /does not award points/);
    ui.unmount();
  });
});
