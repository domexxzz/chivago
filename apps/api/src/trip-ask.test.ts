import { strict as assert } from 'node:assert';
import { before, beforeEach, describe, test } from 'node:test';

/**
 * One press, two requests: the seats and the question about a bed are both
 * written or neither is, and each still meets every check of its own door.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';

const { BOAT_CROSSINGS, islandDateKey } = await import('@chivago/core');
const { app, db } = await import('./server-node.ts');
const { addListing, InvalidInquiry, declineInquiry, travellerInquiries } = await import('./inquiry-service.ts');
const { askTrip, bundlesFor } = await import('./trip-bundle-service.ts');
const { cancelHold, holdSeats, holdsFor } = await import('./boat-service.ts');

const NOW = new Date('2027-01-10T03:00:00.000Z'); // 10:00 on the island
const SAILS = '2027-01-19';
const FERRY = BOAT_CROSSINGS.find((c) => c.toPierId === 'pier-tha-lang')!;
const HOME = BOAT_CROSSINGS.find((c) => c.fromPierId === 'pier-tha-lang')!;
const times = (c: typeof FERRY) => (c.departures.kind === 'stated' ? c.departures.sailings.map((s) => s.at) : []);
const AT = times(FERRY).at(-1)!;

const listing = (kind: 'stay' | 'experience') => addListing(db, {
  operatorId: 'op-ask', kind, titleEn: 'Sichang View', titleTh: 'สีชังวิว', whereLabel: 'Tha Lang', fromTHB: null, licenceNo: null,
}, NOW).id;

let n = 0;
let ana = '';
let room = '';
before(() => db.prepare("INSERT INTO hosts (id,name,type) VALUES ('op-ask','Sichang View','company')").run());
beforeEach(() => {
  ana = `ana-${n += 1}`;
  db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(ana, ana, NOW.toISOString());
  room = listing('stay');
});

const boat = (over = {}) => ({ crossingId: FERRY.id, departDate: SAILS, departTime: AT, seats: 2, ...over });
const bed = (over = {}) => ({ listingId: room, forDate: SAILS, partySize: 2, message: 'A room for two?', ...over });
const nothingWritten = () => {
  assert.deepEqual(holdsFor(db, ana), [], 'seats were left held');
  assert.deepEqual(travellerInquiries(db, ana), [], 'a question was left open');
  assert.deepEqual(bundlesFor(db, ana, NOW), []);
};
const refusal = (b: Parameters<typeof askTrip>[1]['boat'], s = bed(), now = NOW) => {
  const result = askTrip(db, { userId: ana, boat: b, stay: s }, now);
  assert.equal(result.tied, null);
  return result.refused!.because;
};

describe('one press asks both', () => {
  test('seats, a question and the tie are all there afterwards', () => {
    const result = askTrip(db, { userId: ana, boat: boat(), stay: bed() }, NOW);
    assert.ok(result.tied);
    assert.equal(result.tied.state, 'both');
    assert.match(result.says.en, /not a booking/);
    assert.equal(holdsFor(db, ana)[0]!.seats, 2);
    assert.equal(travellerInquiries(db, ana)[0]!.message, 'A room for two?');
    assert.equal(bundlesFor(db, ana, NOW).length, 1);
  });

  test('seats already asked for are used, not asked for twice', () => {
    const held = holdSeats(db, { userId: ana, ...boat(), now: NOW }).hold!;
    const result = askTrip(db, { userId: ana, boat: { holdId: held.id }, stay: bed() }, NOW);
    assert.equal(result.tied?.holdId, held.id);
    assert.equal(holdsFor(db, ana).length, 1);
  });

  test('the halves stay apart afterwards: a decline keeps the seats', () => {
    const { tied } = askTrip(db, { userId: ana, boat: boat(), stay: bed() }, NOW);
    declineInquiry(db, { operatorId: 'op-ask', inquiryId: tied!.inquiryId, answer: 'Full' } as never, NOW);
    const [after] = bundlesFor(db, ana, NOW);
    assert.equal(after!.state, 'boat-only');
    assert.equal(holdsFor(db, ana)[0]!.status, 'open');
  });
});

describe('a refusal on either side writes nothing', () => {
  test('a question with no words takes the seats back with it', () => {
    assert.throws(() => askTrip(db, { userId: ana, boat: boat(), stay: bed({ message: ' ' }) }, NOW), InvalidInquiry);
    nothingWritten();
  });
  test('a property that is not taking questions', () => {
    assert.throws(() => askTrip(db, { userId: ana, boat: boat(), stay: bed({ listingId: 'nobody' }) }, NOW), InvalidInquiry);
    nothingWritten();
  });
  test('a tour is not a bed', () => {
    assert.equal(refusal(boat(), bed({ listingId: listing('experience') })), 'not-a-stay');
    nothingWritten();
  });
  test('a room for the night before the boat', () => {
    assert.equal(refusal(boat(), bed({ forDate: '2027-01-18' })), 'stay-before-sailing');
    nothingWritten();
  });
  test('a sailing nobody stated', () => {
    assert.equal(refusal(boat({ departTime: '03:33' })), 'unknown-sailing');
    nothingWritten();
  });
  test('the boat home does not take anybody to a room on the island', () => {
    assert.equal(refusal(boat({ crossingId: HOME.id, departTime: times(HOME)[0] })), 'not-to-island');
    nothingWritten();
    const held = holdSeats(db, {
      userId: ana, crossingId: HOME.id, departDate: SAILS, departTime: times(HOME)[0]!, seats: 1, now: NOW,
    }).hold!;
    assert.equal(refusal({ holdId: held.id }), 'not-to-island');
  });
  test('a boat that already left today', () => {
    const late = new Date('2027-01-19T16:59:00.000Z'); // 23:59
    assert.equal(refusal(boat(), bed(), late), 'left');
    nothingWritten();
    const held = holdSeats(db, { userId: ana, ...boat(), now: NOW }).hold!;
    assert.equal(refusal({ holdId: held.id }, bed(), late), 'left', 'seats held earlier are on the same boat');
  });
  test('somebody else’s seats are unknown, and stay theirs alone', () => {
    const other = `${ana}-b`;
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?,?,?)').run(other, other, NOW.toISOString());
    const held = holdSeats(db, { userId: other, ...boat(), now: NOW }).hold!;
    assert.equal(refusal({ holdId: held.id }), 'unknown-hold');
    nothingWritten();
  });
  test('seats given back cannot start a trip', () => {
    const held = holdSeats(db, { userId: ana, ...boat(), now: NOW }).hold!;
    cancelHold(db, { userId: ana, holdId: held.id, now: NOW });
    assert.equal(refusal({ holdId: held.id }), 'boat-ended');
    assert.deepEqual(travellerInquiries(db, ana), []);
  });
  test('pressing twice asks once', () => {
    askTrip(db, { userId: ana, boat: boat(), stay: bed() }, NOW);
    assert.equal(refusal(boat()), 'already-held');
    assert.equal(travellerInquiries(db, ana).length, 1);
  });
});

describe('over the wire', () => {
  const post = (body: unknown, key?: string) => app.request('/trip-packages/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(key ? { 'x-chivago-device-key': key } : {}) },
    body: JSON.stringify(body),
  });
  const read = async (res: Response) => (await res.json()) as { ok: boolean; code?: string; data?: any; problems?: string[] };
  const tomorrow = islandDateKey(new Date(Date.now() + 86_400_000));
  let key = '';
  before(async () => {
    const res = await app.request('/devices', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label: 'trip-asker' }),
    });
    key = (await read(res)).data.deviceKey;
  });

  test('a signed-out caller is refused', async () => {
    assert.equal((await post({ boat: boat(), stay: bed() })).status, 401);
  });
  test('bodies that say nothing are bad requests, not crashes', async () => {
    for (const body of [null, 'x', [], {}, { boat: boat() }, { boat: [], stay: bed() }, { boat: boat({ seats: '2' }), stay: bed() }]) {
      assert.equal((await post(body, key)).status, 400, JSON.stringify(body));
    }
  });
  test('each refusal keeps its own code', async () => {
    const bad = await read(await post({ boat: boat({ departDate: tomorrow }), stay: bed({ forDate: tomorrow, message: '' }) }, key));
    assert.equal(bad.code, 'INVALID_INQUIRY');
    assert.deepEqual(bad.problems, ['message']);
    const ok = await read(await post({ boat: boat({ departDate: tomorrow }), stay: bed({ forDate: tomorrow }) }, key));
    assert.equal(ok.ok, true, ok.code);
    assert.equal(ok.data.tied.state, 'both');
    assert.match(ok.data.tied.halves.stay.en, /Waiting for Sichang View/);
    const again = await read(await post({ boat: boat({ departDate: tomorrow }), stay: bed({ forDate: tomorrow }) }, key));
    assert.equal(again.code, 'ALREADY_HELD');
    const tied = await read(await post({ boat: { holdId: ok.data.tied.holdId }, stay: bed({ forDate: tomorrow }) }, key));
    assert.equal(tied.code, 'ALREADY_TIED');
  });
});
