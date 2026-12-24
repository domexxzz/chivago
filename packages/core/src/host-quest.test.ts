import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import {
  HOST_QUEST_MAX_REWARD, HOST_QUEST_MAX_SEATS, hostQuestProblems, isHostQuestArea, mostItCanPay,
  questEventArrivable, questEventState, questIsOn, soonestFirst, type HostQuestInput,
} from './host-quest.ts';
import type { Quest } from './types.ts';

const NOW = new Date('2026-12-01T02:00:00Z');
const good: HostQuestInput = {
  area: 'rmutt',
  nameEn: 'Plant a tree', nameTh: 'ปลูกต้นไม้', whereEn: 'Rajamangala Park', whereTh: 'สวนราชมงคล',
  aboutEn: '', aboutTh: '',
  minutes: 90, rewardPoints: 80, rewardCurrency: 'green',
  lat: 14.0334, lng: 100.7251, radiusM: 120, seats: 20,
  startsAt: '2026-12-04T09:00:00+07:00', endsAt: '2026-12-04T12:00:00+07:00',
};
const wrong = (change: Partial<HostQuestInput>) =>
  hostQuestProblems({ ...good, ...change }, NOW).map((p) => p.en).join(' ');

describe('what an activity must say before anybody reviews it', () => {
  test('a complete one has nothing wrong with it', () => {
    assert.deepEqual(hostQuestProblems(good, NOW), []);
  });

  test('a university or Ko Sichang, and nowhere else', () => {
    assert.equal(isHostQuestArea('rmutt'), true);
    assert.equal(isHostQuestArea('koh-sichang'), true);
    assert.equal(isHostQuestArea('samui'), false, 'nobody runs anything there');
    assert.match(wrong({ area: 'samui' }), /Koh Sichang/);
    assert.match(wrong({ area: 'nowhere' }), /Koh Sichang/);
  });

  test('on the island, at a point on the island', () => {
    assert.deepEqual(hostQuestProblems({ ...good, area: 'koh-sichang', lat: 13.1449, lng: 100.8066 }, NOW), []);
    assert.match(wrong({ area: 'koh-sichang' }), /outside this area/, 'a campus is not on it');
    assert.match(wrong({ area: 'koh-sichang', lat: 13.1737, lng: 100.9310 }), /outside this area/, 'nor is Si Racha town');
  });

  test('a description is optional, and in both languages or neither', () => {
    assert.equal(wrong({ aboutEn: 'Bring gloves.', aboutTh: 'นำถุงมือมาด้วย' }), '');
    assert.match(wrong({ aboutTh: 'นำถุงมือมาด้วย' }), /English description/);
    assert.match(wrong({ aboutEn: 'Bring gloves.' }), /Thai description/);
    assert.match(wrong({ aboutEn: 'x'.repeat(301), aboutTh: 'นำถุงมือมาด้วย' }), /English description/);
  });

  test('both languages, and neither blank', () => {
    assert.match(wrong({ nameTh: '  ' }), /Thai name/);
    assert.match(wrong({ whereEn: 'x' }), /English meeting point/);
    assert.match(wrong({ nameEn: 'x'.repeat(81) }), /English name/);
  });

  test('a reward and the seats both have a ceiling', () => {
    assert.match(wrong({ rewardPoints: HOST_QUEST_MAX_REWARD + 1 }), /Points/);
    assert.match(wrong({ rewardPoints: -1 }), /Points/);
    assert.match(wrong({ rewardPoints: 1.5 }), /Points/);
    assert.match(wrong({ seats: 0 }), /Seats/);
    assert.match(wrong({ seats: HOST_QUEST_MAX_SEATS + 1 }), /Seats/);
    assert.match(wrong({ rewardCurrency: 'gold' }), /Green or Trip/);
    assert.equal(mostItCanPay(good), 1600);
  });

  test('the meeting point is in the area it names', () => {
    assert.match(wrong({ lat: 13.16, lng: 100.81 }), /outside this area/);
    assert.match(wrong({ lat: Number.NaN }), /outside this area/);
    assert.match(wrong({ radiusM: 5000 }), /radius/);
  });

  test('it starts before it ends, has not ended, and is not a season', () => {
    assert.match(wrong({ endsAt: good.startsAt }), /end after/);
    assert.match(wrong({ startsAt: 'soon' }), /start and an end/);
    assert.match(wrong({ startsAt: '2026-11-01T09:00:00+07:00', endsAt: '2026-11-01T12:00:00+07:00' }), /already ended/);
    assert.match(wrong({ endsAt: '2027-01-04T12:00:00+07:00' }), /14 days/);
  });
});

describe('what somebody deciding whether to go is told', () => {
  const event = { startsAt: good.startsAt, endsAt: good.endsAt, seats: 20, taken: 5, closed: false };
  const at = (iso: string) => new Date(iso);

  test('open, full, ended and closed', () => {
    assert.equal(questEventState(event, NOW), 'open');
    assert.equal(questEventState({ ...event, taken: 20 }, NOW), 'full');
    assert.equal(questEventState(event, at(good.endsAt)), 'ended');
    assert.equal(questEventState({ ...event, closed: true }, NOW), 'closed');
  });

  test('check-in opens half an hour early and stops at the end', () => {
    assert.equal(questEventArrivable(event, at('2026-12-04T08:29:00+07:00')), false);
    assert.equal(questEventArrivable(event, at('2026-12-04T08:30:00+07:00')), true);
    assert.equal(questEventArrivable(event, at('2026-12-04T11:59:00+07:00')), true);
    assert.equal(questEventArrivable(event, at('2026-12-04T12:00:00+07:00')), false);
  });
});

describe('today, and this weekend', () => {
  const on = (startsAt: string, endsAt: string, kind: 'today' | 'weekend' = 'today') =>
    ({ kind, event: { startsAt, endsAt, seats: 5, taken: 0, closed: false } });
  // A Thursday, a little after midnight in Thailand and still Wednesday in UTC.
  const thursday = new Date('2026-12-24T00:30:00+07:00');

  test('a dated activity is on when its dates say so, whatever it was filed under', () => {
    const today = on('2026-12-24T09:00:00+07:00', '2026-12-24T12:00:00+07:00', 'weekend');
    const nextWeek = on('2026-12-31T09:00:00+07:00', '2026-12-31T12:00:00+07:00');
    assert.equal(questIsOn(today, 'today', thursday), true);
    assert.equal(questIsOn(today, 'weekend', thursday), false);
    assert.equal(questIsOn(nextWeek, 'today', thursday), false);
  });

  test('the weekend is the Saturday and Sunday coming, or the one it is now', () => {
    const saturday = on('2026-12-26T09:00:00+07:00', '2026-12-26T12:00:00+07:00');
    const weekAfter = on('2027-01-02T09:00:00+07:00', '2027-01-02T12:00:00+07:00');
    const sunday = new Date('2026-12-27T08:00:00+07:00');
    assert.equal(questIsOn(saturday, 'weekend', thursday), true);
    assert.equal(questIsOn(weekAfter, 'weekend', thursday), false);
    assert.equal(questIsOn(weekAfter, 'weekend', sunday), false);
    assert.equal(questIsOn(on('2026-12-27T09:00:00+07:00', '2026-12-27T12:00:00+07:00'), 'weekend', sunday), true);
  });

  test('one that runs for days is on every one of them', () => {
    const week = on('2026-12-22T09:00:00+07:00', '2026-12-29T17:00:00+07:00');
    assert.equal(questIsOn(week, 'today', thursday), true);
    assert.equal(questIsOn(week, 'weekend', thursday), true);
  });

  test('a quest without dates stays where the seed put it', () => {
    assert.equal(questIsOn({ kind: 'weekend' }, 'weekend', thursday), true);
    assert.equal(questIsOn({ kind: 'weekend' }, 'today', thursday), false);
  });
});

test('the dated ones of a list, soonest first', () => {
  const on = (id: string, day: number) => ({
    id, event: { startsAt: `2026-12-${day}T02:00:00.000Z`, endsAt: `2026-12-${day}T05:00:00.000Z`, seats: 5, taken: 0, closed: false },
  });
  const list: (Pick<Quest, 'event'> & { id: string })[] = [on('later', 28), { id: 'no date' }, on('sooner', 26)];
  assert.deepEqual(soonestFirst(list).map((q) => q.id), ['sooner', 'later']);
});
