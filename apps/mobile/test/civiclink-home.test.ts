/** CivicLink home puts civic action ahead of the tourism shell. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { CivicLinkHomeScreen } from '../src/screens/CivicLinkHomeScreen.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { mountScreen } from './interact.ts';

const noop = () => {};

test('Thai CivicLink home exposes report, cases, map, services and SOS without tourism copy', async () => {
  __setLocaleForTests('th');
  const ui = await mountScreen(h(CivicLinkHomeScreen, {
    onOpenMap: noop, onOpenReport: noop, onOpenCases: noop,
    onOpenServices: noop, onOpenBuildings: noop, onOpenSafety: noop,
  }));
  const copy = ui.text();
  assert.match(copy, /แจ้งปัญหาในมหาวิทยาลัย/);
  assert.match(copy, /ติดตามเรื่องของฉัน/);
  assert.match(copy, /แผนที่มหาวิทยาลัย/);
  assert.match(copy, /Campus SOS/);
  assert.doesNotMatch(copy, /Discover\. Travel|Healthy Score|ORDER FOOD/);
  ui.unmount();
  __setLocaleForTests('en');
});
