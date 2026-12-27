/** The warning on Home: a few words over the picture, and never fewer than the truth needs. */
import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { HomeScreen } from '../src/screens/HomeScreen.tsx';
import { Hero } from '../src/screens/home/hero.tsx';
import { WeatherNotice } from '../src/components/WeatherNotice.tsx';
import { __setLocaleForTests } from '../src/i18n/locale.ts';
import { __setAreaForTests } from '../src/state/area.ts';
import { mountScreen, offline, server } from './interact.ts';

const noop = () => {};
const props = {
  onOpenMap: noop, onOpenQuests: noop, onOpenQuest: noop, onOpenWallet: noop,
  onOpenImpact: noop, onOpenConcierge: noop, onOpenSafety: noop, onOpenParty: noop, onOpenProfile: noop,
  now: new Date('2026-12-27T15:00:00Z'),
};
/** Word for word what TMD answered on 27 December 2026. Its own "until" field says a day less than its title. */
const REAL = {
  title: 'อากาศหนาวเย็นบริเวณประเทศไทยตอนบน และคลื่นลมแรงบริเวณอ่าวไทย (มีผลกระทบจนถึงวันที่ 29 ธันวาคม 2569) ฉบับที่ 8 (369/2569)',
  headline: null, announcedAt: '2026-12-27T16:19:08.000Z', effectiveFrom: null,
  effectiveUntil: '2026-12-28T06:00:00.000Z', url: 'https://tmd.go.th/warning.pdf', source: 'TMD',
};
const sky = {
  provenance: 'live', observedAt: '2026-12-27T15:00:00.000Z', source: 'TMD', provider: 'tmd-station', readingKind: 'observation',
  waveHeightM: 0.48, wavePeriodS: 2.85, tempC: 24.7, rainMm: 0, windKn: 4, weatherCode: 0,
  officialAlertStatus: 'active', officialAlerts: [REAL],
};

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; __setLocaleForTests('en'); __setAreaForTests('samui'); });

/** Home on the island in a language, and what its notice says. */
async function home(locale: 'en' | 'th' | 'zh', weather: unknown, area: 'koh-sichang' | 'rmutt' = 'koh-sichang') {
  __setLocaleForTests(locale);
  __setAreaForTests(area);
  restore = server({ '/places': [], '/quests': { quests: [], progress: {} }, [`/areas/${area}/weather`]: weather }).restore;
  const ui = await mountScreen(h(HomeScreen, props));
  const words = ui.root.findAllByType(WeatherNotice).flatMap((n) => n.findAll((c) => typeof c.props.children === 'string'))
    .map((n) => String(n.props.children).replace(/[\u200b\u2060]/g, ''));
  return { ui, words: [...new Set(words)] };
}

describe('a warning is said in a few words', () => {
  test('what, until when and what else, in three languages', async () => {
    for (const [locale, words] of [
      ['th', ['คลื่นลมแรงบริเวณอ่าวไทย', 'ถึง 29 ธ.ค. · อากาศหนาวเย็น (ไทยตอนบน)']],
      ['en', ['Rough seas in the Gulf of Thailand', 'Until 29 Dec · Cold weather (upper Thailand)']],
      ['zh', ['泰国湾风大浪高', '至12月29日 · 天气寒冷（泰国北半部）']],
    ] as const) {
      const { ui, words: said } = await home(locale, sky);
      assert.deepEqual(said, words, locale);
      ui.unmount(); restore?.();
    }
  });

  test('a reader who hears it still gets the whole notice, and a press opens it', async () => {
    const { ui } = await home('th', sky);
    const spoken = ui.labels().find((l) => l.startsWith('ประกาศเตือน'));
    assert.ok(spoken?.includes(REAL.title), 'the official words are nowhere to be heard');
    assert.match(spoken!, /ถึง 29 ธ\.ค\./, 'what is read is not what is heard');
    await ui.press(/^ประกาศเตือน/);
    assert.ok(ui.text().includes('ฉบับที่ 8 (369/2569)'), 'the full notice is not behind the press');
    ui.unmount();
  });

  test('a single danger says whose words these are', async () => {
    const { ui, words } = await home('en', { ...sky, officialAlerts: [{ ...REAL, title: 'คลื่นลมแรงบริเวณอ่าวไทย' }] });
    assert.deepEqual(words, ['Rough seas in the Gulf of Thailand', 'TMD']);
    ui.unmount();
  });

  test('one that cannot be shortened keeps its own words, or says it is in Thai', async () => {
    const tide = { ...sky, officialAlerts: [{ ...REAL, title: 'คลื่นลมแรงบริเวณอ่าวไทย และน้ำทะเลหนุนสูง ฉบับที่ 2 (4/2570)' }] };
    const th = await home('th', tide);
    assert.deepEqual(th.words, ['คลื่นลมแรงบริเวณอ่าวไทย และน้ำทะเลหนุนสูง', 'กรมอุตุฯ']);
    th.ui.unmount(); restore?.();
    const en = await home('en', tide);
    assert.deepEqual(en.words, ['Official weather warning', 'The notice is in Thai · TMD']);
    en.ui.unmount();
  });

  test('a warning does not hide that the weather itself could not be read', async () => {
    const { ui, words } = await home('en', { ...sky, observedAt: null, tempC: null, waveHeightM: null, wavePeriodS: null, rainMm: null, windKn: null, weatherCode: null });
    assert.match(words[1] ?? '', /weather not read/i);
    ui.unmount();
  });
});

describe('not knowing is said too', () => {
  test('which of the two could not be checked, and what to do before a boat', async () => {
    const unchecked = await home('en', { ...sky, officialAlertStatus: 'unavailable', officialAlerts: [] });
    assert.deepEqual(unchecked.words, ['Cannot check for warnings right now', 'Check official notices and ask the boat']);
    unchecked.ui.unmount(); restore?.();
    const down = await home('en', offline());
    assert.deepEqual(down.words, ['Cannot check the weather or warnings right now', 'Check official notices and ask the boat']);
    down.ui.unmount();
  });

  test('a campus is not told about boats', async () => {
    const { ui, words } = await home('en', offline(), 'rmutt');
    assert.deepEqual(words, ['Cannot check the weather or warnings right now']);
    ui.unmount();
  });

  test('a quiet day says nothing', async () => {
    const { ui, words } = await home('en', { ...sky, officialAlertStatus: 'none', officialAlerts: [] });
    assert.deepEqual(words, []);
    ui.unmount();
  });
});

test('it lies on the picture, not above it', async () => {
  const { ui } = await home('th', sky);
  assert.equal(ui.root.findByType(Hero).findAllByType(WeatherNotice).length, 1);
  assert.equal(ui.root.findAllByType(WeatherNotice).length, 1);
  ui.unmount();
});
