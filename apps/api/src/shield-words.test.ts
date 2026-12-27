/**
 * What the safety screen says ChivarGo does.
 *
 * It said an interpreter was on call, that payment QR codes had been verified,
 * and that a traveller's position was shared with their contacts. Nothing in
 * this server does the first two, and the app's own SOS button is a simulation.
 * On the one screen somebody opens when something is wrong, that is a reason
 * not to pick up the phone.
 */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { answer, NOTIFICATIONS } from '@chivago/core';
import { sosLivePage } from './console/sos-live.ts';
import { getShield } from './repo.ts';
import type { PublicAlertView } from './sos-service.ts';

const service = (key: string) => getShield().find((s) => s.key === key)!;
const words = (key: string) => Object.values(service(key).note).join(' | ');

describe('the safety services', () => {
  test('what does not exist is not open yet, whoever asks', () => {
    for (const key of ['tracking', 'antiScam', 'language']) {
      assert.equal(service(key).state, 'off', key);
    }
  });

  test('no interpreter is promised, in any language', () => {
    const { en, th, zh } = service('language').note;
    assert.match(en, /^No interpreter yet/);
    assert.match(th, /^ยังไม่มีล่าม/);
    assert.match(zh ?? '', /^暂无口译员/);
  });

  test('no QR code is called verified, and the traveller is told what to check instead', () => {
    assert.doesNotMatch(words('antiScam'), /\d|verified|ตรวจสอบร้านค้า QR แล้ว|已验证/);
    assert.match(service('antiScam').note.en, /does not check payment QR codes yet.*name your bank shows/);
  });

  test('live tracking says the SOS button is a simulation', () => {
    assert.match(service('tracking').note.en, /cannot send a real SOS yet/);
    assert.match(service('tracking').note.en, /simulation/);
    assert.match(service('tracking').note.th, /จำลอง/);
    assert.match(service('tracking').note.zh ?? '', /演示/);
  });

  test('help is a number to call, not something the app sends', () => {
    assert.match(words('emergency'), /1669/);
    assert.match(service('emergency').note.en, /cannot send an ambulance/);
  });

  test('the night routes are real, and still say what was not surveyed', () => {
    assert.equal(service('safePath').state, 'on');
    assert.match(service('safePath').note.en, /not surveyed yet/);
  });

  test('every line is written in all three languages', () => {
    for (const s of getShield()) {
      for (const said of [s.label, s.note]) assert.ok(said.en && said.th && said.zh, s.key);
    }
  });
});

describe('the same promise, made elsewhere', () => {
  test('asked for help, the concierge gives the numbers and does not say a position is being shared', () => {
    for (const cry of ['help', 'ช่วยด้วย', '救命']) {
      const { intent, text } = answer(cry, { places: [], quests: [] });
      assert.equal(intent, 'emergency', cry);
      assert.match(text, /1669/);
      assert.doesNotMatch(text, /shares your live location|จะแชร์ตำแหน่ง|分享实时位置/, cry);
      assert.match(text, /say where you are|บอกปลายสายว่าคุณอยู่ที่ไหน|告诉接线员你的位置/, cry);
    }
  });

  test('somebody having the alert is not somebody being with you, or knowing where you are', () => {
    const { title, body } = NOTIFICATIONS.sos_acknowledged;
    assert.doesNotMatch(`${title.en} ${title.zh}`, /with you|陪着你/);
    assert.doesNotMatch(`${body.en} ${body.th} ${body.zh}`, /and your live location|เห็นตำแหน่ง|实时位置/);
  });

  test('the family’s page names the island’s hospital only for somebody on the island', () => {
    const view = (lat: number | null, lng: number | null): PublicAlertView => ({
      live: true, name: 'John', status: 'dispatching', lat, lng, locationLabel: '', firedAt: '2026-12-27T00:00:00.000Z',
      lastPositionAt: null, acknowledgedBy: null, nearestHospital: 'Koh Sichang Hospital', note: null,
    } as PublicAlertView);
    assert.match(sosLivePage(view(13.161443, 100.810441)), /Koh Sichang Hospital/);
    for (const [lat, lng] of [[9.5357, 100.0617], [13.1205, 100.9205], [null, null]] as const) {
      const page = sosLivePage(view(lat, lng));
      assert.doesNotMatch(page, /Koh Sichang Hospital/);
      assert.match(page, /1669/);
    }
  });
});
