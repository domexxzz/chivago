import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { islandDateKey } from '@chivago/core';

/**
 * Hiring a whole boat over HTTP: one boat sold as seats and as a whole,
 * through the routes a phone calls. The rules are in
 * `boat-charter-service.test.ts`; what is checked here is that each refusal
 * reaches the phone as its own code.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
process.env.CHIVAGO_HOST_SECRET = 'test-host-secret-for-boat-charter-routes';
const { app } = await import('./server-node.ts');

type Answer = { status: number; code?: string; data?: any };
type Person = Record<string, string>;

const send = async (path: string, method: string, headers: Person, body?: unknown): Promise<Answer> => {
  const res = await app.request(path, {
    method, headers: { ...headers, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json() as object) };
};
const register = async (suffix: string, accountType: 'operator' | 'traveller'): Promise<Person> => {
  const made = await send('/auth/register', 'POST', {}, {
    fullName: `Hire ${suffix}`, email: `hire${suffix}@example.com`, phone: `0830000${suffix}`,
    password: 'password123', accountType, businessName: accountType === 'operator' ? `เรือ ${suffix}` : undefined,
  });
  assert.equal(made.status, 200, JSON.stringify(made));
  return { 'x-chivago-device-key': made.data.deviceKey as string };
};

/* Tomorrow, so no run of this file is ever after the sailing. */
const DAY = islandDateKey(new Date(Date.now() + 24 * 60 * 60 * 1000));
const FORM = {
  name: 'เรือเหมาทดสอบ', fromPierId: 'pier-ko-loy', toPierId: 'pier-tha-lang',
  timesOut: '10:00, 14:00', timesBack: '10:00', seats: 8, fareThb: 300, promptPay: '0812345678',
  kind: 'speedboat', minutesEach: 15, wholeBoatThb: 1800,
};

test('one boat is sold as seats or as a whole, and never both', async () => {
  const owner = await register('901', 'operator');
  const [anna, ben] = [await register('902', 'traveller'), await register('903', 'traveller')];
  const saved = await send('/boat-desk/boat', 'PUT', owner, FORM);
  const boat = saved.data.boat as { id: string; updatedAt: string };
  await send(`/internal/boats/${boat.id}/decide`, 'POST', { 'x-host-secret': process.env.CHIVAGO_HOST_SECRET! },
    { decision: 'verify', updatedAt: boat.updatedAt });

  const hire = (who: Person, over: object = {}) => send(`/boats/${boat.id}/charter`, 'POST', who, {
    direction: 'out', departDate: DAY, departTime: '10:00', people: 4, expectedThb: 1800, ...over,
  });
  const seat = (who: Person, way: 'out' | 'back', departTime = '10:00') =>
    send(`/boats/boat-${boat.id}-${way}/holds`, 'POST', who, { departDate: DAY, departTime, seats: 1, pay: 'cash' });

  // An older page that names no way and no price is refused, not guessed at.
  assert.equal((await hire(anna, { direction: undefined })).code, 'CHARTER_NOT_A_SAILING');
  assert.equal((await hire(anna, { expectedThb: 900 })).code, 'CHARTER_PRICE_CHANGED');

  // A body that is JSON but not an object is a bad ask, not a broken server.
  assert.equal((await send(`/boats/${boat.id}/charter`, 'POST', anna, null)).status, 400);
  assert.equal((await send('/boat-desk/charter/x', 'POST', owner, null)).status, 400);
  assert.equal((await send('/boat-desk/charter/x/cancel', 'POST', owner, null)).status, 404);

  const asked = await hire(anna);
  assert.equal(asked.status, 200, JSON.stringify(asked));
  const id = asked.data.id as string;
  assert.equal((await send(`/boat-desk/charter/${id}`, 'POST', owner, { accept: true })).data.status, 'accepted');

  // Seats and the whole boat are the same places aboard.
  const refused = await seat(ben, 'out');
  assert.deepEqual([refused.status, refused.code], [409, 'SAILING_HIRED']);
  assert.equal((await seat(ben, 'back')).status, 200, 'the 10:00 from the other pier is another sailing');

  // The other way round: seats first, and the hire is refused.
  assert.equal((await seat(ben, 'out', '14:00')).status, 200);
  assert.equal((await hire(anna, { departTime: '14:00' })).code, 'CHARTER_SEATS_BOOKED');

  // Calling it off is the boat's to do, with a reason, and the traveller reads it.
  assert.equal((await send(`/boat-desk/charter/${id}/cancel`, 'POST', ben, { because: 'x' })).status, 404);
  assert.equal((await send(`/boat-desk/charter/${id}/cancel`, 'POST', owner, {})).code, 'CHARTER_NEEDS_REASON');
  assert.equal((await send(`/boat-desk/charter/${id}/cancel`, 'POST', owner, { because: 'คลื่นแรง' })).data.status, 'cancelled');
  const mine = await send('/boats/charter', 'GET', anna);
  assert.deepEqual(mine.data.requests.map((r: any) => [r.status, r.cancelledBy, r.decidedBecause]), [['cancelled', 'owner', 'คลื่นแรง']]);
  assert.equal((await seat(ben, 'out')).status, 200, 'and its seats are for sale again');
});
