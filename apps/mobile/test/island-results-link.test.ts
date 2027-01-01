/** The button from a traveller's own impact to the island's page on the server. */
import { strict as assert } from 'node:assert';
import { afterEach, describe, mock, test } from 'node:test';
import { createElement as h } from 'react';
import { Linking } from 'react-native';

import { islandResultsUrl } from '../src/components/IslandResultsLink.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { ImpactScreen } from '../src/screens/ImpactScreen.tsx';
import { mountScreen, refuses, server } from './interact.ts';

const routes = {
  'GET /impact/me': [],
  'GET /impact/community': { year: 2027, metrics: [] },
  'GET /impact/trees': { pending: 0, planted: 0, lines: [] },
  'GET /wellness/balance': { total: null, days: 0, components: [], note: { en: 'Not yet', th: 'ยังไม่พอ' } },
};
const props = { onToast: () => {}, refreshKey: 0 };

describe('the way to the island’s results', () => {
  afterEach(() => { __setLocaleForTests('en'); delete process.env.EXPO_PUBLIC_DEMO; mock.restoreAll(); });

  test('the page has two languages, and Chinese reads the English one', () => {
    assert.equal(islandResultsUrl('th', 'https://x.test'), 'https://x.test/results/th');
    assert.equal(islandResultsUrl('en', 'https://x.test'), 'https://x.test/results/en');
    assert.equal(islandResultsUrl('zh', 'https://x.test'), 'https://x.test/results/en');
  });

  test('pressing it opens that page, in the language the app is in', async () => {
    __setLocaleForTests('th');
    const opened = mock.method(Linking, 'openURL', async () => true);
    const net = server(routes);
    try {
      const ui = await mountScreen(h(ImpactScreen, props));
      await ui.pressText(/ดูผลของเกาะสีชัง/);
      assert.match(String(opened.mock.calls[0]?.arguments[0]), /\/results\/th$/);
      ui.unmount();
    } finally { net.restore(); }
  });

  test('it is there even when the community totals did not load', async () => {
    const net = server({ ...routes, 'GET /impact/community': refuses('INTERNAL', 'no') });
    try {
      const ui = await mountScreen(h(ImpactScreen, props));
      assert.match(ui.text(), /What was done on Koh Sichang/);
      ui.unmount();
    } finally { net.restore(); }
  });

  test('the demo with no server behind it does not offer a dead link', async () => {
    process.env.EXPO_PUBLIC_DEMO = '1';
    const net = server(routes);
    try {
      const ui = await mountScreen(h(ImpactScreen, props));
      assert.doesNotMatch(ui.text(), /What was done on Koh Sichang/);
      ui.unmount();
    } finally { net.restore(); }
  });
});
