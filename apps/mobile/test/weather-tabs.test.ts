/** The four buttons under the weather card: each opens its own figures, for now and for the hours ahead. */
import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { createElement as h } from 'react';

import { SeaAndSkyCard } from '../src/components/SeaAndSky.tsx';
import { WeatherCategoryPanel } from '../src/components/WeatherCategoryPanel.tsx';
import { WeatherHourStrip } from '../src/components/WeatherHourStrip.tsx';
import { WeatherTempCurve } from '../src/components/WeatherTempCurve.tsx';
import { __setLocaleForTests, type Locale } from '../src/i18n/locale.ts';
import { mountScreen, server } from './interact.ts';

const NOW = Date.parse('2026-12-28T01:15:00+07:00');
const strikes = (n: number) => new Date(Date.parse('2026-12-28T01:00:00+07:00') + n * 3_600_000).toISOString();
/** One hour a row, from 01:00: wave, wind, temperature, rain, chance, sky. */
const ROWS: [number, number, number, number, number, number][] = [
  [0.48, 10, 22.4, 0, 0, 0], [0.5, 9.6, 21.8, 0, 0, 1], [0.6, 9.1, 21.1, 0, 5, 1], [0.7, 12.4, 20.7, 0, 10, 2],
  [0.9, 15.2, 20.2, 0.4, 40, 3], [0.8, 14, 19.8, 1.1, 65, 61], [0.6, 9, 19.6, 0, 30, 3], [0.5, 8.5, 20.5, 0, 10, 3],
  [0.4, 7.9, 22, 0, 5, 1], [0.4, 6.7, 23.7, 0, 0, 1], [0.4, 7, 25.4, 0, 0, 1], [0.4, 8.3, 26.4, 0, 0, 3], [0.3, 9.1, 27.2, 0, 0, 3],
];
const hours = ROWS.map(([waveHeightM, windKn, tempC, rainMm, rainChancePct, weatherCode], i) =>
  ({ at: strikes(i), waveHeightM, windKn, tempC, rainMm, rainChancePct, weatherCode }));
const reading = {
  provenance: 'live', observedAt: '2026-12-27T18:15:00.000Z', source: 'x', provider: 'open-meteo', readingKind: 'forecast',
  waveHeightM: 0.48, wavePeriodS: 2.8, tempC: 22.8, rainMm: 0, windKn: 10, weatherCode: 1,
  officialAlertStatus: 'none', officialAlerts: [], hours,
};

let restore: (() => void) | null = null;
beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: NOW }); });
afterEach(() => { mock.timers.reset(); restore?.(); restore = null; __setLocaleForTests('en'); });

const clean = (s: string) => s.replace(/[\u200b\u2060]/g, '');

/** The card with its details open, and what the panel under the buttons says. */
async function opened(weather: unknown, locale: Locale = 'en', area: 'koh-sichang' | 'rmutt' = 'koh-sichang') {
  __setLocaleForTests(locale);
  restore = server({ [`/areas/${area}/weather`]: weather }).restore;
  const ui = await mountScreen(h(SeaAndSkyCard, { area }));
  await ui.pressText({ en: /View data details/, th: /ดูรายละเอียด/, zh: /查看数据详情/ }[locale]);
  const words = () => {
    const found = ui.root.findByType(WeatherCategoryPanel).findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string');
    return clean(found.map((n) => String(n.props.children)).join(' | '));
  };
  return { ui, words };
}

describe('pressing one of the four buttons', () => {
  test('changes the figures, not only the button', async () => {
    const { ui, words } = await opened(reading);
    const said = [words()];
    for (const name of [/^Temp/, /^Weather/, /^Rain/]) { await ui.press(name); said.push(words()); }
    assert.equal(new Set(said).size, 4, said.join('\n'));
    ui.unmount();
  });

  test('says which one is pressed, to somebody who cannot see its colour', async () => {
    const { ui } = await opened(reading);
    const pressed = () => ui.root.findAll((n) => typeof n.type !== 'string' && typeof n.props.onPress === 'function' && n.props['aria-pressed'] === true)
      .map((n) => clean(String(n.props.accessibilityLabel)));
    assert.match([...new Set(pressed())].join('|'), /^Waves[^|]*$/);
    await ui.press(/^Rain/);
    assert.match([...new Set(pressed())].join('|'), /^Rain[^|]*$/);
    ui.unmount();
  });

  test('waves: now, the highest ahead and when, and the strongest wind', async () => {
    const { ui, words } = await opened(reading);
    assert.match(words(), /Waves now \| 0\.5 m \| Wave period 2\.8 s · Wind 10 kn/);
    assert.match(words(), /Highest 0\.9 m around 05:00/);
    assert.match(words(), /Strongest wind 15 kn around 05:00/);
    ui.unmount();
  });

  test('temperature: now, the warmest and the coolest', async () => {
    const { ui, words } = await opened(reading);
    await ui.press(/^Temp/);
    assert.match(words(), /Temperature now \| 22\.8°C/);
    assert.match(words(), /Warmest 27°C around 13:00/);
    assert.match(words(), /Coolest 20°C around 05:00/);
    ui.unmount();
  });

  test('sky: now, and the rain that is coming before any mere change of cloud', async () => {
    const { ui, words } = await opened(reading);
    await ui.press(/^Weather/);
    assert.match(words(), /Sky now \| Partly cloudy/);
    assert.match(words(), /Rain around 06:00/);
    ui.unmount();
  });

  test('sky: a storm does not hide the rain that starts before it, and a change of cloud is called one', async () => {
    const codes = (list: number[]) => ({ ...reading, hours: hours.map((row, i) => ({ ...row, weatherCode: list[i] ?? 1 })) });
    const storm = await opened(codes([1, 1, 1, 61, 95]));
    await storm.ui.press(/^Weather/);
    assert.match(storm.words(), /Rain around 04:00 \| Thunderstorm around 05:00/);
    storm.ui.unmount(); restore?.();
    const cloud = await opened(codes([1, 1, 3]), 'th');
    await cloud.ui.press(/^อากาศ/);
    assert.match(cloud.words(), /เปลี่ยนเป็นเมฆมาก ราว 03:00 น\./);
    cloud.ui.unmount(); restore?.();
    const still = await opened(codes([]));
    await still.ui.press(/^Weather/);
    assert.match(still.words(), /Partly cloudy in every hour of it/);
    still.ui.unmount();
  });

  test('rain: now, the highest chance and how much', async () => {
    const { ui, words } = await opened(reading);
    await ui.press(/^Rain/);
    assert.match(words(), /Rain now \| 0 mm \| No rain right now/);
    assert.match(words(), /Highest chance of rain 65% around 06:00/);
    assert.match(words(), /About 1\.5 mm in all/);
    ui.unmount();
  });

  test('all of it in Thai and in Chinese', async () => {
    const th = await opened(reading, 'th');
    assert.match(th.words(), /คลื่นตอนนี้ \| 0\.5 ม\. \| คาบคลื่น 2\.8 วินาที · ลม 10 นอต/);
    assert.match(th.words(), /พยากรณ์ 12 ชั่วโมงข้างหน้า/);
    assert.match(th.words(), /สูงสุด 0\.9 ม\. ราว 05:00 น\./);
    await th.ui.press(/^ฝน/);
    assert.match(th.words(), /โอกาสฝนสูงสุด 65% ราว 06:00 น\./);
    th.ui.unmount(); restore?.();
    const zh = await opened(reading, 'zh');
    assert.match(zh.words(), /当前浪高 \| 0\.5 米/);
    assert.match(zh.words(), /最高 0\.9 米，约 05:00/);
    assert.doesNotMatch(zh.words().replace('Open-Meteo', ''), /[a-z]{2,}|[ก-๙]/i, 'nothing left in another language');
    zh.ui.unmount();
  });
});

describe('the small figures above the buttons', () => {
  const station = { ...reading, provider: 'tmd-station', readingKind: 'observation', windKn: 12, windDirectionDeg: 60, relativeHumidityPct: 59 };
  type Ui = Awaited<ReturnType<typeof opened>>['ui'];
  const textsIn = (node: Ui['root']) => node
    .findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string')
    .map((n) => clean(String(n.props.children)));

  test('the wind keeps its direction on a line of its own: beside the speed it was cut to "12 kn ·…"', async () => {
    for (const [locale, speed, direction] of [['en', '12 kn', 'Direction 60°'], ['th', '12 นอต', 'ทิศ 60°'], ['zh', '12 节', '风向 60°']] as const) {
      const { ui } = await opened(station, locale);
      const words = textsIn(ui.root);
      assert.ok(words.includes(speed), `${locale}: ${words.join(' | ')}`);
      assert.ok(words.includes(direction), `${locale}: ${words.join(' | ')}`);
      ui.unmount(); restore?.();
    }
  });

  test('a wind from due north is 0°, and is said', async () => {
    const { ui } = await opened({ ...station, windDirectionDeg: 0 });
    assert.ok(textsIn(ui.root).includes('Direction 0°'));
    ui.unmount();
  });

  test('no direction, no line for one', async () => {
    const { ui } = await opened({ ...station, windDirectionDeg: null });
    assert.doesNotMatch(ui.text(), /Direction/);
    ui.unmount();
  });

  test('a figure, its name and the card\'s title go to a second line on a narrow phone, and are never cut to one', async () => {
    const { ui } = await opened(station, 'th');
    const held = ui.root.findAll((n) => n.props.numberOfLines === 1).flatMap(textsIn);
    for (const words of ['2.8 วินาที', 'คาบคลื่น', '12 นอต', 'อากาศและทะเลวันนี้']) {
      assert.ok(textsIn(ui.root).includes(words), words);
      assert.ok(!held.includes(words), `${words} is held to one line`);
    }
    ui.unmount();
  });

  test('the tiles share the row while two fit, and take all of it when only one does', async () => {
    const { ui } = await opened(station);
    const tiles = ui.root.findAll((n) => typeof n.type === 'string' && n.props.style?.flexBasis === '40%');
    assert.equal(tiles.length, 5);
    for (const { props: { style } } of tiles) {
      assert.equal(style.flexGrow, 1);
      assert.equal(style.minWidth, '78px');
      assert.equal(style.width, undefined);
    }
    ui.unmount();
  });

  test('a title on two lines keeps the Thai word for today in one piece', async () => {
    const { ui } = await opened(station, 'th');
    const titles = ui.root.findAll((n) => typeof n.type === 'string' && clean(String(n.props.children)) === 'อากาศและทะเลวันนี้');
    assert.ok(titles.some((n) => String(n.props.children).includes('วัน\u2060นี้')));
    ui.unmount();
  });
});

describe('the hours ahead', () => {
  test('start after now, one an hour, and are called a forecast with the name of whose', async () => {
    const { ui, words } = await opened(reading);
    assert.match(words(), /Forecast for the next 12 hours/);
    assert.match(words(), /Open-Meteo/);
    const spoken = [...new Set(ui.labels().filter((l) => /^\d\d:00/.test(l)))];
    assert.equal(spoken.length, 12);
    assert.equal(spoken[0], '02:00, 0.5 m, Wind 10 kn');
    assert.equal(spoken.at(-1), '13:00, 0.3 m, Wind 9 kn');
    ui.unmount();
  });

  test('a station’s reading keeps the forecast called a forecast', async () => {
    const { ui, words } = await opened({ ...reading, provider: 'tmd-station', readingKind: 'observation' });
    assert.match(ui.text(), /OBSERVED/);
    assert.match(words(), /Forecast for the next 12 hours/);
    ui.unmount();
  });

  test('no hours, or an answer from an older server: now is still there, and the gap is said', async () => {
    for (const gone of [{ ...reading, hours: [] }, { ...reading, hours: undefined }]) {
      const { ui, words } = await opened(gone);
      assert.match(words(), /Waves now \| 0\.5 m/);
      assert.match(words(), /No hour-by-hour forecast right now/);
      assert.doesNotMatch(words(), /Highest|next/);
      ui.unmount(); restore?.();
    }
  });

  test('a sea that sent no hours does not borrow the sky’s', async () => {
    const { ui, words } = await opened({ ...reading, hours: hours.map((row) => ({ ...row, waveHeightM: null })) });
    assert.match(words(), /No hour-by-hour forecast right now/);
    await ui.press(/^Temp/);
    assert.match(words(), /Warmest 27°C/);
    ui.unmount();
  });

  test('a forecast with no rain in it says so, and never as a promise about the sky', async () => {
    const { ui, words } = await opened({ ...reading, hours: hours.map((row) => ({ ...row, rainMm: 0, rainChancePct: 0 })) });
    await ui.press(/^Rain/);
    assert.match(words(), /This forecast has no rain in it/);
    ui.unmount();
  });

  test('fewer hours left are counted as they are', async () => {
    const { ui, words } = await opened({ ...reading, hours: hours.slice(0, 4) });
    assert.match(words(), /Forecast for the next 3 hours/);
    ui.unmount();
  });
});

describe('each button draws its hours its own way', () => {
  type Ui = Awaited<ReturnType<typeof opened>>['ui'];
  const strip = (ui: Ui) => ui.root.findByType(WeatherHourStrip);
  const named = (ui: Ui, testID: string) => strip(ui).findAll((n) => typeof n.type !== 'string' && n.props.testID === testID);
  const drawn = (ui: Ui) => named(ui, 'hour-bar').map((n) => Object.assign({}, ...[n.props.style].flat()) as { backgroundColor: string; height: number });
  const fills = (ui: Ui) => drawn(ui).map((bar) => bar.backgroundColor);
  const heights = (ui: Ui) => drawn(ui).map((bar) => bar.height);

  test('waves and rain in bars of their own colours, the air in a line, the sky in pictures', async () => {
    const { ui } = await opened(reading);
    const waves = new Set(fills(ui));
    await ui.press(/^Rain/);
    const rain = new Set(fills(ui));
    assert.ok(waves.size > 3 && rain.size > 3, 'one colour for every hour says nothing');
    assert.ok([...waves].every((colour) => !rain.has(colour)));
    await ui.press(/^Temp/);
    assert.equal(fills(ui).length, 0);
    assert.equal(strip(ui).findAllByType(WeatherTempCurve).length, 1);
    await ui.press(/^Weather/);
    assert.equal(fills(ui).length + strip(ui).findAllByType(WeatherTempCurve).length, 0);
    ui.unmount();
  });

  test('two hours that print the same figure are the same bar: one height, one colour', async () => {
    const { ui } = await opened({ ...reading, hours: hours.map((row, i) => ({ ...row, waveHeightM: i % 2 ? 0.46 : 0.54 })) });
    assert.equal(new Set(fills(ui)).size, 1);
    assert.deepEqual([...new Set(heights(ui))], [28], 'half a metre is half of the metre a bar is measured by');
    ui.unmount();
  });

  test('a bar is as tall as its figure: against a metre, or the highest wave when that is more', async () => {
    const sea = (metresHigh: number[]) => ({ ...reading, hours: hours.slice(0, 4).map((row, i) => ({ ...row, waveHeightM: metresHigh[i]! })) });
    const low = await opened(sea([0, 0.2, 0.5, 0]));
    assert.deepEqual(heights(low.ui), [11, 28], 'a flat sea is an empty measure');
    assert.equal(named(low.ui, 'hour-track').length, 3);
    low.ui.unmount(); restore?.();
    const high = await opened(sea([0, 1, 2, 0.5]));
    assert.deepEqual(heights(high.ui), [28, 56, 14]);
    high.ui.unmount();
  });

  test('the wind has a tag where it was given, and no scale when it never was', async () => {
    const { ui, words } = await opened({ ...reading, hours: hours.map((row, i) => (i === 3 ? { ...row, windKn: null } : row)) });
    assert.equal(named(ui, 'wind-tag').length, 11);
    assert.match(words(), /30\+ kn$/);
    ui.unmount(); restore?.();
    const still = await opened({ ...reading, hours: hours.map((row) => ({ ...row, windKn: null })) });
    assert.equal(named(still.ui, 'wind-tag').length, 0);
    assert.match(still.words(), /2\+ m$/);
    still.ui.unmount();
  });

  test('rain that came with no chance is told by its depth, on a scale of its own', async () => {
    const wet = [0, 0, 1.4, 5, 0.2];
    const { ui, words } = await opened({ ...reading, hours: hours.slice(0, 5).map((row, i) => ({ ...row, rainChancePct: null, rainMm: wet[i]! })) });
    await ui.press(/^Rain/);
    assert.deepEqual(heights(ui), [16, 56, 6]);
    assert.match(words(), /1\.4 mm/);
    assert.match(words(), /Rain \| 0 \| 5 \| 10\+ mm$/);
    assert.doesNotMatch(words(), /%/);
    ui.unmount();
  });

  test('an hour with no chance of rain is an empty measure, and one nobody gave a chance for is none', async () => {
    const dry = hours.map((row, i) => ({ ...row, rainMm: 0, rainChancePct: i === 5 ? 40 : i === 6 ? null : 0 }));
    const { ui } = await opened({ ...reading, hours: dry });
    await ui.press(/^Rain/);
    assert.equal(named(ui, 'hour-bar').length, 1);
    assert.equal(named(ui, 'hour-track').length, 11);
    ui.unmount();
  });

  test('what the colours stand for is printed under them, in the reader’s language', async () => {
    for (const [locale, sea, air, wet] of [
      ['en', /Waves \| 0 \| 1 \| 2\+ m \| Wind \| 0 \| 15 \| 30\+ kn$/, /Temperature \| 10° \| 20° \| 30° \| 40°$/, /Chance of rain \| 0% \| 50% \| 100%$/],
      ['th', /คลื่น \| 0 \| 1 \| 2\+ ม\. \| ลม \| 0 \| 15 \| 30\+ นอต$/, /อุณหภูมิ \| 10° \| 20° \| 30° \| 40°$/, /โอกาสฝน \| 0% \| 50% \| 100%$/],
    ] as const) {
      const { ui, words } = await opened(reading, locale);
      assert.match(words(), sea);
      await ui.press(/^(Temp|อุณหภูมิ)/);
      assert.match(words(), air);
      await ui.press(/^(Rain|ฝน)/);
      assert.match(words(), wet);
      ui.unmount(); restore?.();
    }
  });

  test('the line of the air breaks where an hour is missing', async () => {
    const lines = (ui: Ui) => new Set(strip(ui).findAll((n) => typeof n.props.d === 'string' && n.props.fill === 'none').map((n) => n.props.d)).size;
    const { ui } = await opened(reading);
    await ui.press(/^Temp/);
    assert.equal(lines(ui), 1);
    ui.unmount(); restore?.();
    const gap = await opened({ ...reading, hours: hours.map((row, i) => (i === 6 ? { ...row, tempC: null } : row)) });
    await gap.ui.press(/^Temp/);
    assert.equal(lines(gap.ui), 2);
    gap.ui.unmount();
  });
});

describe('what it must not say', () => {
  test('“now” of a reading that is not', async () => {
    const { ui, words } = await opened({ ...reading, provenance: 'stale', observedAt: '2026-12-27T16:00:00.000Z' });
    assert.match(words(), /Waves at 23:00 \| 0\.5 m/);
    await ui.press(/^Rain/);
    assert.match(words(), /Rain at 23:00 \| 0 mm/);
    assert.doesNotMatch(words(), /right now/);
    ui.unmount();
  });

  test('a station\'s reading as if it were taken now: it reports every three hours', async () => {
    const station = { ...reading, provider: 'tmd-station', readingKind: 'observation', observedAt: '2026-12-27T15:00:00.000Z', tempC: 24.7, windKn: 4 };
    const { ui, words } = await opened(station);
    assert.match(words(), /Waves now \| 0\.5 m \| Wave period 2\.8 s · Wind 4 kn at 22:00/, 'the wave is the model\'s for now, the wind the station\'s');
    await ui.press(/^Temp/);
    assert.match(words(), /Temperature at 22:00 \| 24\.7°C/);
    await ui.press(/^Weather/);
    assert.match(words(), /Sky now \| Partly cloudy/);
    ui.unmount(); restore?.();
    const old = await opened({ ...station, provenance: 'stale' });
    assert.match(old.words(), /Waves, last read \| 0\.5 m/, 'nor the wave as read when the station looked');
    old.ui.unmount();
  });

  test('fewer hours than the strip reaches, when some in the middle are missing', async () => {
    const gaps = { ...reading, hours: hours.map((row, i) => (i > 2 && i < 6 ? { ...row, waveHeightM: null } : row)) };
    const { ui, words } = await opened(gaps);
    assert.match(words(), /Forecast for the next 12 hours/);
    ui.unmount(); restore?.();
    const one = await opened({ ...reading, hours: hours.slice(0, 2) });
    assert.match(one.words(), /Forecast for the next hour/);
    one.ui.unmount();
  });

  test('a total of the rain when some of it was not given', async () => {
    const { ui, words } = await opened({ ...reading, hours: hours.map((row, i) => (i === 4 ? { ...row, rainMm: null } : row)) });
    await ui.press(/^Rain/);
    assert.match(words(), /Highest chance of rain 65%/);
    assert.doesNotMatch(words(), /in all/);
    ui.unmount();
  });

  test('anything about the sea on a campus', async () => {
    const inland = { ...reading, waveHeightM: null, wavePeriodS: null, hours: hours.map((row) => ({ ...row, waveHeightM: null })) };
    const { ui, words } = await opened(inland, 'en', 'rmutt');
    assert.match(words(), /Temperature now/, 'the first button the reading can fill');
    for (const name of [/^Temp/, /^Weather/, /^Rain/]) {
      await ui.press(name);
      assert.doesNotMatch(ui.text(), /\bwaves?\b|\bsea\b/i);
    }
    ui.unmount();
  });

  test('that the sea is calm or safe: the figures, and the notices beside them', async () => {
    for (const locale of ['en', 'th', 'zh'] as const) {
      const { ui, words } = await opened(reading, locale);
      for (const name of [/^(Waves|คลื่น|浪)/, /^(Temp|อุณหภูมิ|气温)/, /^(Weather|อากาศ|天气)/, /^(Rain|ฝน|降雨)/]) {
        await ui.press(name);
        assert.doesNotMatch(words(), /calm|safe|smooth|ปลอดภัย|สงบ|平静|安全/i);
      }
      ui.unmount(); restore?.();
    }
  });
});
